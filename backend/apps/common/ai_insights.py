import hashlib
import json
import logging
from typing import Any, Dict, List, Optional
import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)


class AIInsightsError(Exception):
    """Base error for AI Analytics Assistant calls."""
    code = "AI_INSIGHTS_ERROR"
    status_code = 503


class AIProviderNotConfigured(AIInsightsError):
    code = "AI_PROVIDER_NOT_CONFIGURED"
    status_code = 503


class AIProviderUnavailable(AIInsightsError):
    code = "AI_PROVIDER_UNAVAILABLE"
    status_code = 503


class AIValidationError(AIInsightsError):
    code = "VALIDATION_ERROR"
    status_code = 400


def get_active_ai_provider() -> Optional[str]:
    """Determines the active configured backend AI provider without leaking credentials."""
    explicit = (getattr(settings, 'AI_PROVIDER', '') or '').strip().lower()
    has_gemini = bool((getattr(settings, 'GEMINI_API_KEY', '') or '').strip())
    has_openai = bool((getattr(settings, 'OPENAI_API_KEY', '') or '').strip())

    if explicit == 'gemini' and has_gemini:
        return 'gemini'
    if explicit == 'openai' and has_openai:
        return 'openai'
    if not explicit:
        if has_gemini:
            return 'gemini'
        if has_openai:
            return 'openai'
    return None


def _sanitize_history(history: Any) -> List[Dict[str, str]]:
    """Normalizes at most the last 6 conversation turns into safe role/content pairs."""
    if not isinstance(history, list):
        return []
    cleaned: List[Dict[str, str]] = []
    for item in history[-6:]:
        if not isinstance(item, dict):
            continue
        role = str(item.get('role') or '').strip().lower()
        if role not in ('user', 'assistant', 'model'):
            continue
        text = str(item.get('content') or '').strip()
        if not text:
            continue
        cleaned.append({
            'role': 'assistant' if role in ('assistant', 'model') else 'user',
            'content': text[:1500],
        })
    return cleaned


def _build_system_instruction(scope_label: str) -> str:
    if scope_label == 'platform_admin':
        domain_rules = (
            "You are the KinKeep Super Admin Analytics Assistant analyzing authorized platform-wide operational metrics. "
            "Never assume or invent private family tree details, personal records, or figures absent from the supplied JSON. "
            "Keep ETB and USD currency figures strictly separate."
        )
    else:
        domain_rules = (
            "You are the KinKeep Family Workspace Analytics Assistant analyzing metrics exclusively for the currently selected family workspace. "
            "Respect Ethiopian family naming and lineage structure. Missing parent links or undocumented generations mean incomplete documentation, NOT incorrect family data. "
            "Always distinguish clearly between confirmed genealogy relationships, unverified relationship claims, and pending tree proposals."
        )
    return (
        f"{domain_rules} "
        "Base every number, trend, and comparison strictly on the provided JSON analytics context. "
        "If the supplied data is insufficient or a metric is zero/unavailable for a question, explicitly say so instead of guessing. "
        "Be clear, structured, concise, and helpful."
    )


def _call_gemini(
    system_prompt: str,
    context_json: str,
    history: List[Dict[str, str]],
    question: str,
) -> Dict[str, Any]:
    api_key = getattr(settings, 'GEMINI_API_KEY', '').strip()
    model = getattr(settings, 'GEMINI_MODEL', 'gemini-2.5-flash').strip() or 'gemini-2.5-flash'
    timeout = int(getattr(settings, 'AI_TIMEOUT_SECONDS', 20))
    max_tokens = int(getattr(settings, 'AI_MAX_OUTPUT_TOKENS', 900))

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    contents = [
        {
            "role": "user",
            "parts": [{"text": f"AUTHORIZED ANALYTICS CONTEXT (JSON):\n{context_json}"}],
        },
        {
            "role": "model",
            "parts": [{"text": "Understood. I will answer strictly from this authorized analytics data."}],
        },
    ]
    for turn in history:
        contents.append({
            "role": "model" if turn['role'] == 'assistant' else "user",
            "parts": [{"text": turn['content']}],
        })
    contents.append({
        "role": "user",
        "parts": [{"text": question}],
    })

    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {
            "temperature": 0.2,
            "maxOutputTokens": max_tokens,
        },
    }

    try:
        resp = requests.post(
            url,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            json=payload,
            timeout=timeout,
        )
    except requests.RequestException as exc:
        logger.warning("Gemini request failed: %s", exc.__class__.__name__)
        raise AIProviderUnavailable("AI analytics service is temporarily unreachable. Please try again shortly.") from exc

    if resp.status_code >= 400:
        logger.warning("Gemini returned HTTP %s", resp.status_code)
        raise AIProviderUnavailable("AI analytics service returned an error response. Please try again shortly.")

    try:
        body = resp.json()
        candidates = body.get("candidates") or []
        parts = (candidates[0].get("content") or {}).get("parts") or [] if candidates else []
        answer = "\n".join(str(p.get("text") or "") for p in parts if p.get("text")).strip()
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise AIProviderUnavailable("Received an unreadable response from the AI analytics provider.") from exc

    if not answer:
        raise AIProviderUnavailable("AI analytics provider returned an empty response.")

    return {"answer": answer, "provider": "gemini", "model": model}


def _call_openai(
    system_prompt: str,
    context_json: str,
    history: List[Dict[str, str]],
    question: str,
) -> Dict[str, Any]:
    api_key = getattr(settings, 'OPENAI_API_KEY', '').strip()
    model = getattr(settings, 'OPENAI_MODEL', 'gpt-4o-mini').strip() or 'gpt-4o-mini'
    timeout = int(getattr(settings, 'AI_TIMEOUT_SECONDS', 20))
    max_tokens = int(getattr(settings, 'AI_MAX_OUTPUT_TOKENS', 900))

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"AUTHORIZED ANALYTICS CONTEXT (JSON):\n{context_json}"},
        {"role": "assistant", "content": "Understood. I will answer strictly from this authorized analytics data."},
    ]
    for turn in history:
        messages.append({"role": turn['role'], "content": turn['content']})
    messages.append({"role": "user", "content": question})

    try:
        resp = requests.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            json={
                "model": model,
                "messages": messages,
                "temperature": 0.2,
                "max_tokens": max_tokens,
            },
            timeout=timeout,
        )
    except requests.RequestException as exc:
        logger.warning("OpenAI request failed: %s", exc.__class__.__name__)
        raise AIProviderUnavailable("AI analytics service is temporarily unreachable. Please try again shortly.") from exc

    if resp.status_code >= 400:
        logger.warning("OpenAI returned HTTP %s", resp.status_code)
        raise AIProviderUnavailable("AI analytics service returned an error response. Please try again shortly.")

    try:
        body = resp.json()
        answer = str(body["choices"][0]["message"]["content"] or "").strip()
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise AIProviderUnavailable("Received an unreadable response from the AI analytics provider.") from exc

    if not answer:
        raise AIProviderUnavailable("AI analytics provider returned an empty response.")

    return {"answer": answer, "provider": "openai", "model": model}


def ask_analytics_ai(
    *,
    scope_label: str,
    scope_id: str,
    context_payload: Dict[str, Any],
    question: str,
    history: Any = None,
    cache_ttl_seconds: int = 300,
) -> Dict[str, Any]:
    """
    Executes a scoped, PII-free AI analytics prompt using the configured backend AI provider.
    Raises AIProviderNotConfigured when no backend API key is set.
    """
    clean_question = (question or '').strip()
    if not clean_question:
        raise AIValidationError("Please enter a question to analyze.")
    if len(clean_question) > 1000:
        raise AIValidationError("Questions must be 1000 characters or fewer.")

    provider = get_active_ai_provider()
    if not provider:
        raise AIProviderNotConfigured(
            "AI Analytics Assistant is not configured on the backend yet. Set GEMINI_API_KEY or OPENAI_API_KEY in server environment variables."
        )

    clean_history = _sanitize_history(history)
    context_json = json.dumps(context_payload, sort_keys=True, default=str)

    # Cache single-turn or deterministic analytics prompts briefly to control provider cost
    cache_key = None
    if not clean_history:
        digest = hashlib.sha256(
            f"{provider}:{scope_label}:{scope_id}:{context_json}:{clean_question.lower()}".encode('utf-8')
        ).hexdigest()
        cache_key = f"kinkeep:ai_insights:{digest}"
        cached = cache.get(cache_key)
        if cached:
            return {**cached, "cached": True}

    system_prompt = _build_system_instruction(scope_label)
    if provider == 'gemini':
        result = _call_gemini(system_prompt, context_json, clean_history, clean_question)
    else:
        result = _call_openai(system_prompt, context_json, clean_history, clean_question)

    response_data = {
        "answer": result["answer"],
        "provider": result["provider"],
        "model": result["model"],
        "cached": False,
    }
    if cache_key:
        cache.set(cache_key, response_data, timeout=cache_ttl_seconds)
    return response_data
