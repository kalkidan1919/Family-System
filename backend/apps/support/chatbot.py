import json
import logging
import re
from typing import Any, Dict, List

from apps.common.ai_insights import AIInsightsError, ask_visitor_ai, get_active_ai_provider
from apps.subscriptions.models import Plan

logger = logging.getLogger(__name__)

_ETHIOPIC_RE = re.compile(r'[\u1200-\u137F]')

ACTION_ROUTE_MAP: Dict[str, Dict[str, Dict[str, str]]] = {
    'register': {'en': {'label': 'Start Free Space', 'href': '/register'}, 'am': {'label': 'በነጻ ይጀምሩ', 'href': '/register'}},
    'pricing': {'en': {'label': 'Compare Plans', 'href': '/#pricing'}, 'am': {'label': 'እቅዶችን ይመልከቱ', 'href': '/#pricing'}},
    'features': {'en': {'label': 'Explore Features', 'href': '/#features'}, 'am': {'label': 'ባህሪያትን ይመልከቱ', 'href': '/#features'}},
    'kinship': {'en': {'label': 'Interactive Tree', 'href': '/#kinship-graph'}, 'am': {'label': 'የዝምድና ዛፍ ይመልከቱ', 'href': '/#kinship-graph'}},
    'qr_vault': {'en': {'label': 'QR Scan Vault', 'href': '/#qr-vault'}, 'am': {'label': 'የQR ካዝና ይመልከቱ', 'href': '/#qr-vault'}},
    'how_it_works': {'en': {'label': 'See How It Works', 'href': '/#how-it-works'}, 'am': {'label': 'እንዴት እንደሚሠራ ይመልከቱ', 'href': '/#how-it-works'}},
    'login': {'en': {'label': 'Sign In', 'href': '/login'}, 'am': {'label': 'ግባ', 'href': '/login'}},
    'support': {'en': {'label': 'Help & Support', 'href': '/support'}, 'am': {'label': 'እገዛ እና ድጋፍ', 'href': '/support'}},
}


def _suggested_defaults(lang: str) -> List[str]:
    if lang == 'am':
        return [
            "እቅዶች እና ዋጋዎች ስንት ናቸው?",
            "የቤተሰብ የቡድን ውይይት እንዴት ይሠራል?",
            "ዝግጅቶች፣ QR እና የኢትዮጵያ ቀን መቁጠሪያ እንዴት ይሠራሉ?",
            "የቤተሰብ ስፍራዬ የግል እና የተጠበቀ ነው?",
        ]
    return [
        "What plans and pricing do you offer?",
        "How does Family Group Chat work?",
        "How do Events, QR & Ethiopian calendar work?",
        "Is my family space private?",
    ]


def _resolve_quick_actions(action_keys: Any, lang: str, fallback_keys: List[str] | None = None) -> List[Dict[str, str]]:
    keys: List[str] = []
    if isinstance(action_keys, list):
        for k in action_keys:
            clean = str(k or '').strip().lower()
            if clean in ACTION_ROUTE_MAP and clean not in keys:
                keys.append(clean)
    if not keys:
        keys = fallback_keys or ['register', 'pricing']
    return [ACTION_ROUTE_MAP[k][lang] for k in keys[:3] if k in ACTION_ROUTE_MAP]


def _build_visitor_knowledge_context() -> Dict[str, Any]:
    plans = list(Plan.objects.filter(is_active=True).order_by('sort_order', 'price_etb'))
    plan_rows = [
        {
            'name': p.name,
            'price_etb_monthly': float(p.price_etb),
            'price_usd_monthly': float(p.price_usd),
            'billing_interval': getattr(p, 'billing_interval', 'MONTHLY'),
            'storage_limit_gb': p.storage_limit_gb,
            'member_limit': p.member_limit,
            'badge': getattr(p, 'badge', '') or '',
            'features': p.features or {},
        }
        for p in plans
    ]

    return {
        'platform_name': 'KinKeep',
        'mission': 'Private digital family heritage, multi-generation lineage, oral voice preservation, event QR vaults, and family group chat built for Ethiopian and global diaspora families.',
        'origin_country': 'Ethiopia (Ethiopia is fixed as the family origin country; Ethiopian & Gregorian calendars are synchronized across the platform)',
        'languages_and_themes': 'Full bilingual English and Amharic (አማርኛ) switching everywhere, plus persistent Light and Dark themes.',
        'onboarding_flow_step_by_step': [
            '1. Sign up free at /register with email (verified via OTP code) or Continue with Google.',
            '2. Complete quick onboarding at /onboarding: create a new Family Workspace (with cover photo + Private or Discoverable privacy setting) OR search & request to join a discoverable family.',
            '3. Add relatives to your Family Tree, record elder voice stories, invite diaspora relatives, create synced events with QR codes, and chat in your Family Circle.',
        ],
        'live_subscription_plans': plan_rows,
        'storage_quotas_and_safety': 'Storage tracks uploaded photos, videos, audio recordings, and documents accurately per family against its active plan quota. Approaching-limit warnings notify Family Owners/Admins with upgrade or cleanup options; hitting 100% pauses new uploads cleanly without ever deleting existing memories.',
        'payments': {
            'ethiopia_etb': 'Chapa (Telebirr, CBE, local bank cards) — initiates real payment checkout, verifies transactions, and upgrades subscription storage immediately.',
            'international_usd': 'USD pricing toggle displayed alongside ETB; Stripe billing supported where enabled.',
        },
        'implemented_features': {
            'family_workspaces_and_discovery': 'Private (invite-only) OR Discoverable (searchable by relatives on Join Family; basic public preview only, join request requires Owner/Admin approval; private photos, stories, and documents never leak before approval). Custom family workspace cover image.',
            'roles_and_governance': 'Supports Owner, Admin, Legacy Steward, Contributor, and Viewer roles with per-member permissions and generational succession planning.',
            'family_tree_and_verification': 'Unlimited generations (no 7-generation cap); bidirectional parent, child, spouse, husband/wife, sibling, uncle, aunt, and grandparent links; perspective focus from any selected person (ancestors, descendants, or full tree); optional official verification documents (birth/marriage certificates) when adding members with Pending/Verified/Rejected status accessible strictly to authorized reviewers.',
            'heritage_and_voice_stories': 'Browser voice recorder captures real persistent audio files for elder memoirs with playback across refreshes and sessions; written heritage stories are linked to family/events and editable strictly by the family creator.',
            'memories_and_albums': 'Organize photos and videos into albums with moderation and recoverable trash bin.',
            'events_and_qr_vault': 'Prevents selecting past event dates, automatically calculates synchronized Ethiopian and Gregorian dates, auto-fills host from creator account, supports real venue location search & navigation, and creates downloadable/printable real QR codes so wedding or reunion guests scan with any phone camera and upload photos directly (/events/upload/<token>) without installing an app.',
            'family_group_chat': 'Telegram-style private Family Circle group chat inside every workspace; the family creator automatically becomes Group Admin and can create/manage groups, add or remove relatives, and share text, photos, voice notes, and documents.',
            'security_and_auth': 'Email OTP registration verification, Google OAuth Sign-In, optional Two-Factor Authentication (TOTP scannable QR + manual key), password reset, strict tenant isolation across workspaces.',
            'legal_documents': 'Complete bilingual Privacy Policy (/privacy) and Terms of Service (/terms) written to reflect KinKeep real architecture.',
        },
        'planned_roadmap_preview': {
            'in_workspace_ai_search_helper': 'Planned AI heritage search helper inside member workspaces is marked Coming Soon on the landing roadmap (whereas this Visitor Assistant answers questions live whenever AI keys are enabled).',
        },
        'available_navigation_actions': list(ACTION_ROUTE_MAP.keys()),
    }


def _parse_ai_json_or_text(raw_text: str, lang: str) -> Dict[str, Any]:
    text = (raw_text or '').strip()
    if not text:
        return {'reply': '', 'quick_actions': _resolve_quick_actions([], lang), 'suggested_prompts': _suggested_defaults(lang)}

    cleaned = re.sub(r'^```(?:json)?\s*|\s*```$', '', text, flags=re.IGNORECASE | re.DOTALL).strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict) and str(parsed.get('reply') or '').strip():
            raw_prompts = parsed.get('suggested_prompts')
            prompts = [
                str(p).strip()[:120]
                for p in (raw_prompts if isinstance(raw_prompts, list) else [])
                if str(p).strip()
            ][:4]
            return {
                'reply': str(parsed['reply']).strip(),
                'quick_actions': _resolve_quick_actions(parsed.get('action_keys'), lang),
                'suggested_prompts': prompts or _suggested_defaults(lang),
            }
    except (ValueError, TypeError):
        pass

    return {
        'reply': text,
        'quick_actions': _resolve_quick_actions(['register', 'pricing'], lang),
        'suggested_prompts': _suggested_defaults(lang),
    }


def _format_live_plans_summary(lang: str) -> str:
    plans = list(Plan.objects.filter(is_active=True).order_by('sort_order', 'price_etb'))
    if not plans:
        if lang == 'am':
            return (
                "KinKeep ነጻ እና የሚከፈልባቸው እቅዶችን ያቀርባል፦ Free Heritage (ነጻ), Family Roots, "
                "Dynasty Legacy, እና Ancestral Archive።"
            )
        return (
            "KinKeep offers Free Heritage (0 ETB), Family Roots, Dynasty Legacy, and Ancestral Archive "
            "plans scaled by storage and family members."
        )

    lines = []
    for p in plans:
        price_etb = int(p.price_etb)
        if lang == 'am':
            price_str = "ነጻ" if price_etb == 0 else f"{price_etb:,} ETB/በወር"
            lines.append(f"• {p.name}: {price_str} · {p.storage_limit_gb} GB · እስከ {p.member_limit} አባላት")
        else:
            price_str = "Free" if price_etb == 0 else f"{price_etb:,} ETB/mo"
            lines.append(f"• {p.name}: {price_str} · {p.storage_limit_gb} GB storage · Up to {p.member_limit} members")

    if lang == 'am':
        return (
            "በKinKeep ላይ ያሉ ወቅታዊ የደንበኝነት ምዝገባ እቅዶች እነዚህ ናቸው፦\n"
            + "\n".join(lines)
            + "\n\nበኢትዮጵያ በChapa (Telebirr፣ CBE፣ ካርድ) በቀላሉ መክፈል ይችላሉ።"
        )
    return (
        "Here are KinKeep's live subscription plans:\n"
        + "\n".join(lines)
        + "\n\nYou can upgrade anytime inside your workspace Billing page using Chapa (Telebirr, CBE, bank cards)."
    )


def _matches_word(text: str, words: tuple[str, ...]) -> bool:
    return any(re.search(rf'\b{re.escape(w)}\b', text) for w in words)


def _deterministic_visitor_reply(q: str, lang: str) -> Dict[str, Any]:
    suggested = _suggested_defaults(lang)

    # 0. Warm human greetings & casual small-talk
    greeting_en = ('hi', 'hello', 'hey', 'selam', 'salam', 'yo', 'hola', 'greetings', 'good morning', 'good afternoon', 'good evening')
    greeting_am = ('ሰላም', 'ታዲያስ', 'ጤና ይስጥልኝ', 'እንደምን')
    has_feature_intent = any(
        k in q
        for k in (
            'price', 'pricing', 'plan', 'cost', 'pay', 'chapa', 'telebirr', 'storage',
            'chat', 'group', 'telegram', 'tree', 'genealogy', 'relative', 'uncle', 'aunt',
            'event', 'qr', 'calendar', 'wedding', 'voice', 'audio', 'story', 'stories',
            'memory', 'memories', 'photo', 'private', 'privacy', 'security', 'register',
            'signup', 'ዋጋ', 'እቅድ', 'ክፍያ', 'ውይይት', 'ዛፍ', 'ዝግጅት', 'ታሪክ', 'ድምፅ', 'ግላዊ',
        )
    )

    if not has_feature_intent and (_matches_word(q, greeting_en) or any(w in q for w in greeting_am)):
        reply = (
            "ሰላም! እንኳን በደህና መጡ! 👋 ዛሬ እንዴት ነዎት? ስለ KinKeep—የቤተሰብ ዛፍ፣ የአዛውንቶች የድምፅ ታሪኮች፣ የQR ዝግጅቶች፣ የቡድን ውይይት ወይም እቅዶች ማንኛውንም ጥያቄ ይጠይቁኝ!"
            if lang == 'am'
            else "Selam! Hello! 👋 Great to see you here. How can I help you today? Feel free to ask about our Family Tree, Ethiopian calendar & QR events, Family Group Chat, or pricing—or ask how to get started!"
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['features', 'register'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    if not has_feature_intent and (_matches_word(q, ('how are you', 'how r u', 'whats up', "what's up")) or any(w in q for w in ('እንደምን ነህ', 'ደህና ነህ', 'ደህና ነሽ'))):
        reply = (
            "እግዚአብሔር ይመስገን፣ ደህና ነኝ! 😊 ስለ KinKeep ወይም ስለ ቤተሰብ ቅርስ ስፍራ አጀማመር ምን ልርዳዎ?"
            if lang == 'am'
            else "Doing wonderfully, thank you for asking! 😊 What would you like to explore about KinKeep today?"
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['features', 'pricing'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    if not has_feature_intent and (_matches_word(q, ('thanks', 'thank you', 'thx', 'ty', 'appreciate')) or any(w in q for w in ('አመሰግናለሁ', 'እግዚአብሔር ይስጥልኝ'))):
        reply = (
            "ምንም አይደል! በማንኛውም ጊዜ ሌላ ጥያቄ ካለዎት እዚህ ነኝ።"
            if lang == 'am'
            else "You're very welcome! Whenever you're ready, you can create a free Family Workspace or ask me anything else."
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['register', 'pricing'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    if not has_feature_intent and (_matches_word(q, ('bye', 'goodbye', 'see you', 'later')) or any(w in q for w in ('ቻው', 'ደህና ሁን', 'ደህና ሁኚ'))):
        reply = (
            "መልካም ጊዜ! KinKeepን ለመሞከር ሲዘጋጁ በደስታ እንጠብቅዎታለን። 👋"
            if lang == 'am'
            else "Take care! Whenever you're ready to start preserving your family heritage, KinKeep is right here. 👋"
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['register'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    if not has_feature_intent and (_matches_word(q, ('who are you', 'what are you', 'what can you do', 'help')) or any(w in q for w in ('ማን ነህ', 'ምን ትሠራለህ', 'እገዛ'))):
        reply = (
            "እኔ የKinKeep መመሪያ ነኝ! ስለ የቤተሰብ ዛፍ፣ የድምፅ ታሪኮች፣ የቡድን ውይይት፣ የQR ዝግጅቶች እና የደንበኝነት እቅዶች ጥያቄዎችዎን እመልሳለሁ።"
            if lang == 'am'
            else "I'm the KinKeep Guide! I can answer questions about our interactive Family Tree, elder Voice Stories, Family Circle chat, Event QR uploads, privacy, and plans before you sign up."
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['features', 'pricing'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    if any(k in q for k in ('price', 'pricing', 'plan', 'cost', 'pay', 'chapa', 'telebirr', 'storage', 'gb', 'etb', 'usd', 'free', 'ዋጋ', 'እቅድ', 'ክፍያ', 'ማከማቻ', 'ነጻ', 'ቻፓ')):
        return {
            'reply': _format_live_plans_summary(lang),
            'quick_actions': _resolve_quick_actions(['pricing', 'register'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    if any(k in q for k in ('chat', 'message', 'messaging', 'group', 'telegram', 'ውይይት', 'መልዕክት', 'ቡድን')):
        reply = (
            "እያንዳንዱ የቤተሰብ ስፍራ እንደ Telegram ያለ የጋራ የቤተሰብ የቡድን ውይይት ('Family Circle') አለው። "
            "ስፍራውን የፈጠረው ሰው በራስ-ሰር የቡድኑ አስተዳዳሪ (Group Admin) ይሆናል፤ አዳዲስ ቡድኖችን መፍጠር፣ ዘመዶችን ማከል ወይም ማስወገድ እና መልዕክቶችን፣ ፎቶዎችን፣ ድምፅ እና ሰነዶችን ማጋራት ይችላል።"
            if lang == 'am'
            else "Every KinKeep workspace includes a Telegram-style Family Circle group chat! The person who creates the family automatically becomes the Group Admin—able to create/manage groups, add or remove relatives, and share messages, photos, voice notes, and documents in one private group."
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['features', 'register'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    if any(k in q for k in ('tree', 'genealogy', 'relative', 'uncle', 'aunt', 'generation', 'kinship', 'document', 'certificate', 'ዛፍ', 'ትውልድ', 'ዘመድ', 'ዝምድና', 'አጎት', 'አክስት')):
        reply = (
            "የKinKeep የቤተሰብ ዛፍ ያልተገደቡ ትውልዶችን ይደግፋል! ወላጆችን፣ ልጆችን፣ የትዳር አጋሮችን፣ ወንድሞች/እህቶችን፣ አጎቶችን፣ አክስቶችን እና አያቶችን በሁለቱም አቅጣጫ ማገናኘትና ዛፉን ከማንኛውም ሰው አንጻር መመልከት ይችላሉ።"
            if lang == 'am'
            else "KinKeep's interactive Family Tree supports unlimited generations with parents, children, spouses, siblings, uncles, aunts, and grandparents. You can shift focus onto any relative to inspect ancestors, descendants, or the full lineage—and optionally attach birth or marriage verification documents."
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['kinship', 'register'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    if any(k in q for k in ('event', 'qr', 'calendar', 'ethiopian', 'wedding', 'rsvp', 'ዝግጅት', 'ቀን መቁጠሪያ', 'ሠርግ', 'ሰርግ')):
        reply = (
            "በKinKeep ዝግጅቶችን (ሠርግ፣ የመስቀል ስብሰባ፣ ልደት) ሲፈጥሩ የግሪጎሪያን ቀን ሲመርጡ የኢትዮጵያ ቀን በራስ-ሰር ይሰላል። "
            "እንግዶች በስልካቸው ካሜራ በመቃኘት ፎቶዎችን በቀጥታ እንዲሰቅሉ የሚታተም እና የሚወርድ እውነተኛ QR ኮድ ያገኛሉ።"
            if lang == 'am'
            else "KinKeep syncs Gregorian dates automatically with the Ethiopian calendar when creating family events. Each event generates a real, printable and downloadable QR code so relatives and wedding guests can scan and upload photos straight into your family vault without installing an app."
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['qr_vault', 'how_it_works'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    if any(k in q for k in ('voice', 'audio', 'record', 'story', 'stories', 'heritage', 'memory', 'memories', 'photo', 'ታሪክ', 'ድምፅ', 'ትዝታ', 'ፎቶ')):
        reply = (
            "የአዛውንቶችን የድምፅ ታሪኮች በቀጥታ በKinKeep ውስጥ መቅረጽ እና በማንኛውም ጊዜ መልሰው ማዳመጥ ይችላሉ። "
            "የቅርስ ታሪኮችን ማርትዕ የሚችለው የቤተሰቡ መሥራች ብቻ ሲሆን፣ ፎቶዎችና አልበሞች በግል የቤተሰብ ካዝና ውስጥ በጥንቃቄ ይቀመጣሉ።"
            if lang == 'am'
            else "You can record elder voice memoirs directly inside KinKeep and play them back anytime across devices. Story editing is restricted to the family creator, while photos and albums stay safely stored inside your family's private vault."
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['features', 'register'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    if any(k in q for k in ('private', 'privacy', 'security', 'safe', 'amharic', 'language', 'dark', 'light', 'start', 'register', 'signup', 'join', 'google', 'otp', '2fa', 'ግላዊ', 'ደህንነት', 'አማርኛ', 'መመዝገብ', 'ጀምር')):
        reply = (
            "KinKeep ሙሉ በሙሉ አማርኛ እና እንግሊዝኛ፣ እንዲሁም የብርሃን እና የጨለማ ገጽታን ይደግፋል። "
            "በኢሜይል OTP ወይም በGoogle መመዝገብ ይችላሉ። ስፍራዎን ሲፈጥሩ በግብዣ ብቻ (Private) ወይም በፍለጋ ተገኝቶ በባለቤት ፍቃድ (Discoverable) እንዲሆን መምረጥ ይችላሉ!"
            if lang == 'am'
            else "KinKeep supports full English & Amharic switching, Dark & Light modes, Email OTP & Google Sign-In, and Two-Factor Authentication. Workspaces can be Private (invite-only) or Discoverable (where relatives send join requests and private records remain hidden until approved)."
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['register', 'login'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    reply = (
        "KinKeep ለኢትዮጵያውያን እና ለዲያስፖራ ቤተሰቦች የተሠራ የዲጂታል ቅርስ ስፍራ ነው፦ የቤተሰብ ዛፍ፣ የአዛውንቶች የድምፅ ታሪኮች፣ የጋራ የቤተሰብ የቡድን ውይይት፣ የፎቶ ካዝና እና በኢትዮጵያዊ ቀን መቁጠሪያና QR የተመሳሰሉ ዝግጅቶችን አንድ ላይ ያቀርባል። ስለ እቅዶች፣ ውይይት ወይም አጀማመር ይጠይቁኝ!"
        if lang == 'am'
        else "KinKeep brings together your interactive multi-generation Family Tree, elder Voice Stories, a Telegram-style Family Group Chat, private Photo Vault, and Ethiopian/Gregorian Events with QR guest uploads. Ask me about plans, features, privacy, or how to begin!"
    )
    return {
        'reply': reply,
        'quick_actions': _resolve_quick_actions(['register', 'pricing'], lang),
        'suggested_prompts': suggested,
        'mode': 'guide',
    }


def answer_visitor_question(
    message: str,
    language: str = 'en',
    history: Any = None,
) -> Dict[str, Any]:
    """
    Answers pre-registration visitor questions using configured AI providers (Gemini/OpenAI)
    grounded in live database plans and accurate platform facts, with deterministic fallback.
    """
    clean_msg = (message or '').strip()
    has_ethiopic = bool(_ETHIOPIC_RE.search(clean_msg))
    lang = 'am' if (str(language).lower().startswith('am') or has_ethiopic) else 'en'
    suggested = _suggested_defaults(lang)

    if not clean_msg:
        reply = (
            "ሰላም! እኔ የKinKeep መመሪያ ነኝ። ስለ ቤተሰብ ዛፍ፣ የድምፅ ታሪኮች፣ የቡድን ውይይት፣ ዝግጅቶች/QR፣ እቅዶች እና አጠቃቀም ማንኛውንም ጥያቄ ይጠይቁኝ!"
            if lang == 'am'
            else "Selam! I'm the KinKeep Guide. Ask me anything about KinKeep's features, pricing, Family Group Chat, Ethiopian calendar events, or how to get started!"
        )
        return {
            'reply': reply,
            'quick_actions': _resolve_quick_actions(['register', 'pricing'], lang),
            'suggested_prompts': suggested,
            'mode': 'guide',
        }

    # Attempt real AI response (Gemini or OpenAI) when configured in backend environment
    active_provider = get_active_ai_provider()
    fallback_reason = 'not_configured'
    if active_provider:
        try:
            ai_res = ask_visitor_ai(
                context_payload=_build_visitor_knowledge_context(),
                question=clean_msg,
                language=lang,
                history=history,
            )
            parsed = _parse_ai_json_or_text(ai_res.get('answer', ''), lang)
            if parsed.get('reply'):
                return {
                    **parsed,
                    'mode': 'ai',
                    'provider': ai_res.get('provider'),
                    'model': ai_res.get('model'),
                }
            fallback_reason = 'empty_reply'
        except AIInsightsError as exc:
            fallback_reason = f"{exc.code}: {str(exc)[:120]}"
            logger.info("Visitor chatbot fell back to local guide: %s", exc.code)
        except Exception as exc:  # pragma: no cover - defensive guard for external API failures
            fallback_reason = exc.__class__.__name__
            logger.warning("Unexpected visitor AI chatbot fallback: %s", exc.__class__.__name__)

    fallback = _deterministic_visitor_reply(clean_msg.lower(), lang)
    fallback['provider_configured'] = bool(active_provider)
    fallback['fallback_reason'] = fallback_reason
    return fallback
