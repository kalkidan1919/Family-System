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


def _extract_provider_error_summary(resp: requests.Response, api_key: str) -> str:
    """Safely extracts provider HTTP status and error reason without ever exposing secrets."""
    try:
        err_obj = (resp.json() or {}).get("error") or {}
        err_status = str(err_obj.get("status") or "").strip()
        err_msg = str(err_obj.get("message") or "").strip()
    except ValueError:
        err_status = ""
        err_msg = (resp.text or "").strip()[:200]

    if api_key and err_msg:
        err_msg = err_msg.replace(api_key, "[REDACTED]")
    err_msg = err_msg[:220]
    code_part = f"HTTP {resp.status_code}" + (f" {err_status}" if err_status else "")
    return f"{code_part}: {err_msg}" if err_msg else code_part


def _discover_gemini_models(api_key: str, timeout: int) -> List[str]:
    """Queries Gemini ListModels as a fallback if all static model names return 404."""
    try:
        resp = requests.get(
            "https://generativelanguage.googleapis.com/v1beta/models",
            headers={"x-goog-api-key": api_key},
            timeout=min(timeout, 10),
        )
        if resp.status_code >= 400:
            return []
        models = (resp.json() or {}).get("models") or []
        discovered: List[str] = []
        for m in models:
            methods = m.get("supportedGenerationMethods") or []
            name = str(m.get("name") or "")
            if "generateContent" in methods and name.startswith("models/"):
                short = name.split("/", 1)[1]
                if "gemini" in short.lower() and "embedding" not in short.lower():
                    discovered.append(short)
        return discovered[:4]
    except requests.RequestException:
        return []


def _call_gemini(
    system_prompt: str,
    context_json: str,
    history: List[Dict[str, str]],
    question: str,
    *,
    context_label: str = "AUTHORIZED ANALYTICS CONTEXT (JSON)",
    ack_text: str = "Understood. I will answer strictly from this authorized analytics data.",
    temperature: float = 0.2,
) -> Dict[str, Any]:
    api_key = getattr(settings, 'GEMINI_API_KEY', '').strip()
    configured_model = getattr(settings, 'GEMINI_MODEL', 'gemini-2.5-flash').strip() or 'gemini-2.5-flash'
    timeout = int(getattr(settings, 'AI_TIMEOUT_SECONDS', 20))
    max_tokens = max(int(getattr(settings, 'AI_MAX_OUTPUT_TOKENS', 900)), 1000)

    contents = [
        {
            "role": "user",
            "parts": [{"text": f"{context_label}:\n{context_json}"}],
        },
        {
            "role": "model",
            "parts": [{"text": ack_text}],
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

    last_error_summary = ""
    tried: set[str] = set()
    discovered_added = False

    idx = 0
    while idx < len(candidates_order):
        model = candidates_order[idx]
        idx += 1
        if model in tried:
            continue
        tried.add(model)

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        gen_cfg: Dict[str, Any] = {
            "temperature": temperature,
            "maxOutputTokens": max_tokens,
        }
        if model.startswith("gemini-2.5"):
            gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}

        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": contents,
            "generationConfig": gen_cfg,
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
            last_error_summary = _extract_provider_error_summary(resp, api_key)
            logger.warning("Gemini model %s returned %s", model, last_error_summary)
            # Retry with fallback/discovered models for transient capacity/quota/model-not-found errors
            if resp.status_code in (404, 429, 500, 502, 503, 504) or (resp.status_code == 400 and "model" in last_error_summary.lower()):
                if not discovered_added and resp.status_code in (404, 503):
                    discovered_added = True
                    for d_model in _discover_gemini_models(api_key, timeout):
                        if d_model not in candidates_order:
                            candidates_order.append(d_model)
                continue
            raise AIProviderUnavailable(
                f"Gemini analytics error ({last_error_summary}). Please verify GEMINI_API_KEY and billing/quota settings."
            )

        try:
            body = resp.json()
            candidates = body.get("candidates") or []
            parts = (candidates[0].get("content") or {}).get("parts") or [] if candidates else []
            answer = "\n".join(str(p.get("text") or "") for p in parts if p.get("text")).strip()
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise AIProviderUnavailable("Received an unreadable response from the AI analytics provider.") from exc

        if not answer:
            last_error_summary = f"HTTP 200 empty content from {model}"
            continue

        return {"answer": answer, "provider": "gemini", "model": model}

    raise AIProviderUnavailable(
        f"Gemini analytics service is currently unavailable ({last_error_summary or 'all candidate models rejected the request'})."
    )


def _call_openai(
    system_prompt: str,
    context_json: str,
    history: List[Dict[str, str]],
    question: str,
    *,
    context_label: str = "AUTHORIZED ANALYTICS CONTEXT (JSON)",
    ack_text: str = "Understood. I will answer strictly from this authorized analytics data.",
    temperature: float = 0.2,
) -> Dict[str, Any]:
    api_key = getattr(settings, 'OPENAI_API_KEY', '').strip()
    model = getattr(settings, 'OPENAI_MODEL', 'gpt-4o-mini').strip() or 'gpt-4o-mini'
    timeout = int(getattr(settings, 'AI_TIMEOUT_SECONDS', 20))
    max_tokens = int(getattr(settings, 'AI_MAX_OUTPUT_TOKENS', 900))

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"{context_label}:\n{context_json}"},
        {"role": "assistant", "content": ack_text},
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
                "temperature": temperature,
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


def _build_visitor_system_instruction(language: str) -> str:
    lang_note = (
        "Respond strictly in natural, warm, respectful Amharic (አማርኛ / Ethiopic script), keeping clear product terms like KinKeep, QR, Chapa, Telebirr, Stripe, GB, ETB, or USD readable."
        if language == "am"
        else "Respond in warm, natural, conversational English (unless the user explicitly writes in Amharic script, in which case reply fluently in Amharic)."
    )
    return (
        "You are the official KinKeep Guide AI helping pre-registration visitors and families understand everything about KinKeep. "
        f"{lang_note} "
        "Handle diverse question types flexibly: conversational greetings ('hi', 'hello', 'selam', 'ሰላም'), casual check-ins ('how are you'), thank-yous, step-by-step how-tos, plan/price comparisons, diaspora use cases, privacy/security questions, technical onboarding help, and follow-up questions referencing earlier turns. For pure greetings or small talk, respond warmly and briefly like a friendly human host before offering help. "
        "Base every factual claim, price, storage quota, and capability strictly on the supplied KINKEEP PLATFORM KNOWLEDGE JSON context (which contains live PostgreSQL subscription plans and exact implemented features). "
        "Do not invent unbuilt features, hidden discounts, or private family data. If a visitor asks something outside KinKeep or something marked Coming Soon, explain honestly and redirect politely to how KinKeep helps. Keep answers clear, well-structured, and concise (2-6 sentences or neat bullets). "
        "Return ONLY valid JSON matching this schema with no markdown outside JSON: "
        '{"reply": "<helpful conversational answer>", "action_keys": ["register"|"pricing"|"features"|"kinship"|"qr_vault"|"how_it_works"|"login"|"support"], "suggested_prompts": ["<2-3 natural follow-up questions relevant to what the user just asked>"]}.'
    )


def ask_visitor_ai(
    *,
    context_payload: Dict[str, Any],
    question: str,
    language: str = "en",
    history: Any = None,
    cache_ttl_seconds: int = 120,
) -> Dict[str, Any]:
    """
    Executes a public pre-registration KinKeep Guide prompt via Gemini or OpenAI.
    Raises AIProviderNotConfigured or AIProviderUnavailable on failure so callers can degrade cleanly.
    """
    clean_question = (question or "").strip()
    if not clean_question:
        raise AIValidationError("Please enter a question.")
    if len(clean_question) > 600:
        raise AIValidationError("Questions must be 600 characters or fewer.")

    provider = get_active_ai_provider()
    if not provider:
        raise AIProviderNotConfigured("No AI API key configured.")

    lang = "am" if str(language).lower().startswith("am") else "en"
    clean_history = _sanitize_history(history)
    context_json = json.dumps(context_payload, sort_keys=True, default=str)

    cache_key = None
    if not clean_history:
        digest = hashlib.sha256(
            f"visitor:{provider}:{lang}:{context_json}:{clean_question.lower()}".encode("utf-8")
        ).hexdigest()
        cache_key = f"kinkeep:visitor_ai:{digest}"
        cached = cache.get(cache_key)
        if cached:
            return {**cached, "cached": True}

    system_prompt = _build_visitor_system_instruction(lang)
    call_kwargs = {
        "context_label": "KINKEEP PLATFORM KNOWLEDGE (JSON)",
        "ack_text": "Understood. I will answer pre-registration visitors accurately using this verified KinKeep knowledge base and live pricing.",
        "temperature": 0.35,
    }
    if provider == "gemini":
        result = _call_gemini(system_prompt, context_json, clean_history, clean_question, **call_kwargs)
    else:
        result = _call_openai(system_prompt, context_json, clean_history, clean_question, **call_kwargs)

    response_data = {
        "answer": result["answer"],
        "provider": result["provider"],
        "model": result["model"],
        "cached": False,
    }
    if cache_key:
        cache.set(cache_key, response_data, timeout=cache_ttl_seconds)
    return response_data
