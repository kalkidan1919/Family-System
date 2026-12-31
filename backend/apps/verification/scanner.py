import base64
import json
import logging
import re
from typing import Any, Dict, List

import requests
from django.conf import settings

from apps.common.ai_insights import _discover_gemini_models, _extract_provider_error_summary
from apps.verification.services import MAX_VERIFICATION_FILE_BYTES, detect_verification_file_type

logger = logging.getLogger(__name__)

VALID_DOC_TYPES = {
    'BIRTH_CERTIFICATE',
    'MARRIAGE_CERTIFICATE',
    'NATIONAL_ID_FAYDA',
    'KEBELE_ID',
    'PASSPORT',
    'DEATH_CERTIFICATE',
    'OTHER_OFFICIAL',
}


def _parse_json_object(raw_text: str) -> Dict[str, Any]:
    text = (raw_text or '').strip()
    if text.startswith('```'):
        text = re.sub(r'^```(?:json)?\s*', '', text, flags=re.IGNORECASE)
        text = re.sub(r'\s*```$', '', text)
        text = text.strip()
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    match = re.search(r'\{[\s\S]*\}', text)
    if match:
        parsed = json.loads(match.group(0))
        if isinstance(parsed, dict):
            return parsed
    raise ValueError("No valid JSON object in scanner output.")


def _normalize_extracted(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Sanitizes and normalizes extracted identity/vital-record fields for auto-filling."""
    if not isinstance(payload, dict):
        return {}

    def _clean_str(key: str, max_len: int = 120) -> str:
        val = str(payload.get(key) or '').strip()
        if val.lower() in ('null', 'none', 'n/a', 'unknown'):
            return ''
        return val[:max_len]

    first_name = _clean_str('first_name', 100)
    father_name = _clean_str('father_name', 100)
    grandfather_name = _clean_str('grandfather_name', 100)
    amharic_name = _clean_str('amharic_name', 150)
    birth_place = _clean_str('birth_place', 200)

    full_name = _clean_str('full_name', 250)
    if full_name and not first_name:
        parts = [p for p in full_name.split() if p]
        if len(parts) >= 1:
            first_name = parts[0][:100]
        if len(parts) >= 2 and not father_name:
            father_name = parts[1][:100]
        if len(parts) >= 3 and not grandfather_name:
            grandfather_name = " ".join(parts[2:])[:100]

    raw_gender = _clean_str('gender', 20).upper()
    if raw_gender in ('M', 'MALE'):
        gender = 'MALE'
    elif raw_gender in ('F', 'FEMALE'):
        gender = 'FEMALE'
    else:
        gender = ''

    raw_date = _clean_str('birth_date', 20)
    birth_date = raw_date if re.match(r'^\d{4}-\d{2}-\d{2}$', raw_date) else ''

    birth_year = ''
    raw_year = payload.get('birth_year')
    if raw_year is not None and str(raw_year).strip().isdigit():
        yr_int = int(str(raw_year).strip())
        if 1850 <= yr_int <= 2100:
            birth_year = str(yr_int)
    elif birth_date:
        birth_year = birth_date[:4]

    raw_last4 = re.sub(r'[^A-Za-z0-9]', '', _clean_str('document_number_last4', 40))
    doc_last4 = raw_last4[-4:] if raw_last4 else ''

    raw_doc_type = _clean_str('detected_document_type', 40).upper()
    detected_doc_type = raw_doc_type if raw_doc_type in VALID_DOC_TYPES else ''

    cleaned: Dict[str, Any] = {}
    if first_name:
        cleaned['first_name'] = first_name
    if father_name:
        cleaned['father_name'] = father_name
    if grandfather_name:
        cleaned['grandfather_name'] = grandfather_name
    if amharic_name:
        cleaned['amharic_name'] = amharic_name
    if gender:
        cleaned['gender'] = gender
    if birth_date:
        cleaned['birth_date'] = birth_date
    if birth_year:
        cleaned['birth_year'] = birth_year
    if birth_place:
        cleaned['birth_place'] = birth_place
    if doc_last4:
        cleaned['document_number_last4'] = doc_last4
    if detected_doc_type:
        cleaned['detected_document_type'] = detected_doc_type
    return cleaned


def _scan_with_gemini(api_key: str, mime: str, b64_data: str, prompt: str, timeout: int) -> tuple[Dict[str, Any] | None, str]:
    configured_model = (getattr(settings, 'GEMINI_MODEL', 'gemini-2.5-flash') or 'gemini-2.5-flash').strip()
    candidates_order: List[str] = []
    for m in (
        configured_model,
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-flash-lite-latest',
        'gemini-2.0-flash',
        'gemini-2.0-flash-lite',
    ):
        if m and m not in candidates_order:
            candidates_order.append(m)

    tried: set[str] = set()
    discovered_added = False
    last_error = ""
    idx = 0

    while idx < len(candidates_order):
        model_name = candidates_order[idx]
        idx += 1
        if model_name in tried:
            continue
        tried.add(model_name)

        gen_cfg: Dict[str, Any] = {
            "temperature": 0.1,
            "maxOutputTokens": 1000,
        }
        # Crucial on Gemini 2.5 models so hidden thinking doesn't exhaust output tokens
        if model_name.startswith("gemini-2.5"):
            gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}

        payload = {
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {"text": prompt},
                        {"inline_data": {"mime_type": mime, "data": b64_data}},
                    ],
                }
            ],
            "generationConfig": gen_cfg,
        }

        try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
            resp = requests.post(
                url,
                headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
                json=payload,
                timeout=timeout,
            )
            if resp.status_code >= 400:
                last_error = _extract_provider_error_summary(resp, api_key)
                logger.warning("Document scan Gemini model %s returned %s", model_name, last_error)
                if not discovered_added and resp.status_code in (404, 503):
                    discovered_added = True
                    for d_model in _discover_gemini_models(api_key, timeout):
                        if d_model not in candidates_order:
                            candidates_order.append(d_model)
                continue

            data = resp.json() or {}
            candidates = data.get("candidates") or []
            if not candidates:
                last_error = f"HTTP 200 no candidates from {model_name}"
                continue
            parts = ((candidates[0].get("content") or {}).get("parts")) or []
            raw_text = "".join(str(p.get("text") or "") for p in parts).strip()
            if not raw_text:
                last_error = f"HTTP 200 empty text from {model_name}"
                continue

            parsed = _parse_json_object(raw_text)
            return _normalize_extracted(parsed), ""
        except Exception as exc:
            last_error = str(exc)
            logger.warning("Document scan attempt failed on Gemini model %s: %s", model_name, exc)
            continue

    return None, last_error


def _scan_with_openai(api_key: str, mime: str, b64_data: str, prompt: str, timeout: int) -> tuple[Dict[str, Any] | None, str]:
    if not mime.startswith("image/"):
        return None, "OpenAI fallback supports image uploads (PNG/JPG/WebP)."
    model = (getattr(settings, 'OPENAI_MODEL', 'gpt-4o-mini') or 'gpt-4o-mini').strip()
    try:
        resp = requests.post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "model": model,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": prompt},
                            {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64_data}"}},
                        ],
                    }
                ],
                "temperature": 0.1,
                "max_tokens": 800,
            },
            timeout=timeout,
        )
        if resp.status_code >= 400:
            return None, f"OpenAI HTTP {resp.status_code}"
        data = resp.json() or {}
        raw_text = str(data["choices"][0]["message"]["content"] or "").strip()
        parsed = _parse_json_object(raw_text)
        return _normalize_extracted(parsed), ""
    except Exception as exc:
        logger.warning("OpenAI document scan failed: %s", exc)
        return None, str(exc)


def scan_identity_document(uploaded_file, hint_document_type: str = '') -> Dict[str, Any]:
    """
    Validates magic bytes of an uploaded National ID, Passport, Birth Certificate, or Kebele ID
    and extracts profile fields using Gemini (or OpenAI) multimodal vision when configured.
    Never exposes or persists raw document content; returns structured extracted fields or graceful fallback.
    """
    if not uploaded_file:
        raise ValueError("Please upload a document file (PDF, JPG, PNG, or WebP) to scan.")

    size = int(getattr(uploaded_file, 'size', 0) or 0)
    if size <= 0:
        raise ValueError("Uploaded document file is empty.")
    if size > MAX_VERIFICATION_FILE_BYTES:
        raise ValueError("Document must be 10 MB or smaller.")

    header = uploaded_file.read(16)
    uploaded_file.seek(0)
    ext, mime = detect_verification_file_type(header)
    if not ext or not mime:
        raise ValueError("Unsupported format. Please upload a real PDF, JPG, PNG, or WebP file.")

    raw_bytes = uploaded_file.read()
    uploaded_file.seek(0)

    gemini_key = (getattr(settings, 'GEMINI_API_KEY', '') or '').strip()
    openai_key = (getattr(settings, 'OPENAI_API_KEY', '') or '').strip()
    if not gemini_key and not openai_key:
        return {
            "scanned": False,
            "extracted": {},
            "message": "Document attached securely. Automatic OCR scan is not configured on the server; please review or enter your details below.",
        }

    timeout = int(getattr(settings, 'AI_TIMEOUT_SECONDS', 20) or 20)
    prompt = (
        "Extract person identity details visible in this Ethiopian or international official document "
        f"(hint type: {hint_document_type or 'Official ID / Vital Certificate'}). "
        "Return ONLY a JSON object with exact keys: "
        "first_name, father_name, grandfather_name, amharic_name, gender (MALE or FEMALE or empty string), "
        "birth_date (YYYY-MM-DD in Gregorian if visible, else empty string), "
        "birth_year (4-digit year if visible, else empty string), "
        "birth_place (city/town/region/country if visible, else empty string), "
        "document_number_last4 (ONLY the last 4 characters of ID/passport/certificate number, never full ID), "
        "detected_document_type (one of: BIRTH_CERTIFICATE, MARRIAGE_CERTIFICATE, NATIONAL_ID_FAYDA, KEBELE_ID, PASSPORT, DEATH_CERTIFICATE, OTHER_OFFICIAL). "
        "If any field is not clearly readable, leave it as an empty string. Never guess or invent values."
    )

    b64_data = base64.b64encode(raw_bytes).decode('ascii')
    last_error = ""

    if gemini_key:
        extracted, last_error = _scan_with_gemini(gemini_key, mime, b64_data, prompt, timeout)
        if extracted is not None:
            return {
                "scanned": True,
                "extracted": extracted,
                "message": (
                    f"Scanned {len(extracted)} field(s) from your document and filled the form below. Please review and complete any remaining fields."
                    if extracted
                    else "Document verified as readable, but no text fields could be confidently extracted. Please enter your details below."
                ),
            }

    if openai_key:
        extracted, openai_err = _scan_with_openai(openai_key, mime, b64_data, prompt, timeout)
        if extracted is not None:
            return {
                "scanned": True,
                "extracted": extracted,
                "message": (
                    f"Scanned {len(extracted)} field(s) from your document and filled the form below. Please review and complete any remaining fields."
                    if extracted
                    else "Document verified as readable, but no text fields could be confidently extracted. Please enter your details below."
                ),
            }
        last_error = openai_err or last_error

    safe_reason = f" ({last_error[:120]})" if last_error else ""
    return {
        "scanned": False,
        "extracted": {},
        "message": f"Document attached securely, but automatic text scan was unavailable right now{safe_reason}. Please enter or confirm your details below.",
    }
