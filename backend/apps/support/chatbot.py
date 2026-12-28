import os
from typing import Any, Dict, List

from apps.subscriptions.models import Plan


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
        return "በKinKeep ላይ ያሉ ወቅታዊ የደንበኝነት ምዝገባ እቅዶች እነዚህ ናቸው፦\n" + "\n".join(lines) + "\n\nበኢትዮጵያ በChapa (Telebirr፣ CBE፣ ካርድ) በቀላሉ መክፈል ይችላሉ።"
    return (
        "Here are KinKeep's live subscription plans:\n"
        + "\n".join(lines)
        + "\n\nYou can upgrade anytime inside your workspace Billing page using Chapa (Telebirr, CBE, bank cards)."
    )


def answer_visitor_question(message: str, language: str = 'en') -> Dict[str, Any]:
    """
    Answers pre-registration visitor questions accurately from KinKeep's live database plans
    and implemented platform architecture in English or Amharic.
    """
    lang = 'am' if str(language).lower().startswith('am') else 'en'
    q = (message or '').strip().lower()

    suggested_en = [
        "What plans and pricing do you offer?",
        "How does Family Group Chat work?",
        "How do Events, QR & Ethiopian calendar work?",
        "Is my family space private?",
    ]
    suggested_am = [
        "እቅዶች እና ዋጋዎች ስንት ናቸው?",
        "የቤተሰብ የቡድን ውይይት እንዴት ይሠራል?",
        "ዝግጅቶች፣ QR እና የኢትዮጵያ ቀን መቁጠሪያ እንዴት ይሠራሉ?",
        "የቤተሰብ ስፍራዬ የግል እና የተጠበቀ ነው?",
    ]

    if not q:
        reply = (
            "ሰላም! እኔ የKinKeep መመሪያ ነኝ። ስለ ቤተሰብ ዛፍ፣ የድምፅ ታሪኮች፣ የቡድን ውይይት፣ ዝግጅቶች/QR፣ እቅዶች እና አጠቃቀም ማንኛውንም ጥያቄ ይጠይቁኝ!"
            if lang == 'am'
            else "Selam! I'm the KinKeep Guide. Ask me anything about KinKeep's features, pricing, Family Group Chat, Ethiopian calendar events, or how to get started!"
        )
        return {
            'reply': reply,
            'quick_actions': [
                {'label': 'ይመዝገቡ' if lang == 'am' else 'Create Free Account', 'href': '/register'},
                {'label': 'እቅዶችን ይመልከቱ' if lang == 'am' else 'View Plans', 'href': '/#pricing'},
            ],
            'suggested_prompts': suggested_am if lang == 'am' else suggested_en,
        }

    # Optional Gemini API enrichment if configured safely on backend (never breaks when absent)
    gemini_key = os.getenv('GEMINI_API_KEY', '').strip()

    # 1. Pricing / Plans / Chapa / Payment / Storage
    if any(k in q for k in ('price', 'pricing', 'plan', 'cost', 'pay', 'chapa', 'telebirr', 'storage', 'gb', 'etb', 'usd', 'free', 'ዋጋ', 'እቅድ', 'ክፍያ', 'ማከማቻ', 'ነጻ', 'ቻፓ')):
        return {
            'reply': _format_live_plans_summary(lang),
            'quick_actions': [
                {'label': 'እቅዶችን ይመልከቱ' if lang == 'am' else 'Compare Plans', 'href': '/#pricing'},
                {'label': 'በነጻ ይጀምሩ' if lang == 'am' else 'Start Free Space', 'href': '/register'},
            ],
            'suggested_prompts': suggested_am if lang == 'am' else suggested_en,
        }

    # 2. Family Group Chat / Messaging / Telegram-style communication
    if any(k in q for k in ('chat', 'message', 'messaging', 'group', 'telegram', 'ውይይት', 'መልዕክት', 'ቡድን')):
        reply = (
            "እያንዳንዱ የቤተሰብ ስፍራ እንደ Telegram ያለ የጋራ የቤተሰብ የቡድን ውይይት ('Family Circle') አለው። "
            "ስፍራውን የፈጠረው ሰው በራስ-ሰር የቡድኑ አስተዳዳሪ (Group Admin) ይሆናል፤ አዳዲስ ቡድኖችን መፍጠር፣ ዘመዶችን ማከል ወይም ማስወገድ እና መልዕክቶችን፣ ፎቶዎችን፣ ድምፅ እና ሰነዶችን ማጋራት ይችላል።"
            if lang == 'am'
            else "Every KinKeep workspace includes a Telegram-style Family Circle group chat! The person who creates the family automatically becomes the Group Admin—able to create/manage groups, add or remove relatives, and share messages, photos, voice notes, and documents in one private group."
        )
        return {
            'reply': reply,
            'quick_actions': [
                {'label': 'ባህሪያትን ይመልከቱ' if lang == 'am' else 'Explore Features', 'href': '/#features'},
                {'label': 'ስፍራ ይፍጠሩ' if lang == 'am' else 'Create Family Space', 'href': '/register'},
            ],
            'suggested_prompts': suggested_am if lang == 'am' else suggested_en,
        }

    # 3. Family Tree / Genealogy / Relationships / Ethiopian Tree
    if any(k in q for k in ('tree', 'genealogy', 'relative', 'uncle', 'aunt', 'generation', 'ዛፍ', 'ትውልድ', 'ዘመድ', 'ዝምድና')):
        reply = (
            "የKinKeep የቤተሰብ ዛፍ ያልተገደቡ ትውልዶችን ይደግፋል! ወላጆችን፣ ልጆችን፣ የትዳር አጋሮችን፣ ወንድሞች/እህቶችን፣ አጎቶችን፣ አክስቶችን እና አያቶችን በሁለቱም አቅጣጫ ማገናኘትና ዛፉን ከማንኛውም ሰው አንጻር መመልከት ይችላሉ።"
            if lang == 'am'
            else "KinKeep's interactive Family Tree supports unlimited generations with parents, children, spouses, siblings, uncles, aunts, and grandparents. You can focus the tree on any relative to view their ancestors, descendants, or the full lineage—plus optionally attach verification documents."
        )
        return {
            'reply': reply,
            'quick_actions': [
                {'label': 'የዘር ዛፍ ይጀምሩ' if lang == 'am' else 'Start Your Tree', 'href': '/register'},
            ],
            'suggested_prompts': suggested_am if lang == 'am' else suggested_en,
        }

    # 4. Events / QR / Ethiopian Calendar
    if any(k in q for k in ('event', 'qr', 'calendar', 'ethiopian', 'wedding', 'rsvp', 'ዝግጅት', 'ቀን መቁጠሪያ', 'ሠርግ')):
        reply = (
            "በKinKeep ዝግጅቶችን (ሠርግ፣ የመስቀል ስብሰባ፣ ልደት) ሲፈጥሩ የግሪጎሪያን ቀን ሲመርጡ የኢትዮጵያ ቀን በራስ-ሰር ይሰላል። "
            "እንግዶች በስልካቸው ካሜራ በመቃኘት ፎቶዎችን በቀጥታ እንዲሰቅሉ የሚታተም እና የሚወርድ እውነተኛ QR ኮድ ያገኛሉ።"
            if lang == 'am'
            else "KinKeep syncs Gregorian dates automatically with the Ethiopian calendar when creating family events. Each event generates a real, printable and downloadable QR code so relatives and wedding guests can scan and upload photos directly to your event album."
        )
        return {
            'reply': reply,
            'quick_actions': [
                {'label': 'እንዴት እንደሚሠራ ይመልከቱ' if lang == 'am' else 'See How It Works', 'href': '/#how-it-works'},
            ],
            'suggested_prompts': suggested_am if lang == 'am' else suggested_en,
        }

    # 5. Voice Stories / Heritage / Memories
    if any(k in q for k in ('voice', 'audio', 'record', 'story', 'stories', 'heritage', 'memory', 'memories', 'photo', 'ታሪክ', 'ድምፅ', 'ትዝታ', 'ፎቶ')):
        reply = (
            "የአዛውንቶችን የድምፅ ታሪኮች በቀጥታ በKinKeep ውስጥ መቅረጽ እና በማንኛውም ጊዜ መልሰው ማዳመጥ ይችላሉ። "
            "የቅርስ ታሪኮችን ማርትዕ የሚችለው የቤተሰቡ መሥራች ብቻ ሲሆን፣ ፎቶዎችና አልበሞች በግል የቤተሰብ ካዝና ውስጥ በጥንቃቄ ይቀመጣሉ።"
            if lang == 'am'
            else "You can record elder voice memoirs directly inside KinKeep and play them back anytime across devices. Story editing is protected so only the family creator can modify heritage chapters, while photos and albums stay safely stored inside your family's private vault."
        )
        return {
            'reply': reply,
            'quick_actions': [
                {'label': 'ታሪክ መቅረጽ ይጀምሩ' if lang == 'am' else 'Start Preserving Stories', 'href': '/register'},
            ],
            'suggested_prompts': suggested_am if lang == 'am' else suggested_en,
        }

    # 6. Privacy / Security / Amharic / Getting Started / Onboarding
    if any(k in q for k in ('private', 'privacy', 'security', 'safe', 'amharic', 'language', 'start', 'register', 'signup', 'join', 'google', 'otp', 'ግላዊ', 'ደህንነት', 'አማርኛ', 'መመዝገብ', 'ጀምር')):
        reply = (
            "KinKeep ሙሉ በሙሉ አማርኛ እና እንግሊዝኛ፣ እንዲሁም የብርሃን እና የጨለማ ገጽታን ይደግፋል። "
            "በኢሜይል OTP ወይም በGoogle መመዝገብ ይችላሉ። ስፍራዎን ሲፈጥሩ በግብዣ ብቻ (Private) ወይም በፍለጋ ተገኝቶ በባለቤት ፍቃድ (Discoverable) እንዲሆን መምረጥ ይችላሉ!"
            if lang == 'am'
            else "KinKeep supports full English & Amharic switching, Dark & Light modes, Email OTP & Google sign-in, and Two-Factor Authentication. Workspaces can be Private (invite-only) or Discoverable (where relatives request access and only approved members see private records)."
        )
        return {
            'reply': reply,
            'quick_actions': [
                {'label': 'መለያ ይፍጠሩ' if lang == 'am' else 'Register Free', 'href': '/register'},
                {'label': 'ግባ' if lang == 'am' else 'Sign In', 'href': '/login'},
            ],
            'suggested_prompts': suggested_am if lang == 'am' else suggested_en,
        }

    # Default comprehensive overview (+ optional Gemini fallback attempt could go here; deterministic stays instant & offline-safe)
    _ = gemini_key
    reply = (
        "KinKeep ለኢትዮጵያውያን እና ለዲያስፖራ ቤተሰቦች የተሠራ የዲጂታል ቅርስ ስፍራ ነው፦ የቤተሰብ ዛፍ፣ የአዛውንቶች የድምፅ ታሪኮች፣ የጋራ የቤተሰብ የቡድን ውይይት፣ የፎቶ ካዝና እና በኢትዮጵያዊ ቀን መቁጠሪያና QR የተመሳሰሉ ዝግጅቶችን አንድ ላይ ያቀርባል። ስለ እቅዶች፣ ውይይት ወይም አጀማመር ይጠይቁኝ!"
        if lang == 'am'
        else "KinKeep brings together your interactive multi-generation Family Tree, elder Voice Stories, a Telegram-style Family Group Chat, private Photo Vault, and Ethiopian/Gregorian Events with QR guest uploads. Ask me about plans, features, privacy, or how to begin!"
    )
    return {
        'reply': reply,
        'quick_actions': [
            {'label': 'በነጻ ይጀምሩ' if lang == 'am' else 'Get Started Free', 'href': '/register'},
            {'label': 'እቅዶችን ይመልከቱ' if lang == 'am' else 'See Pricing', 'href': '/#pricing'},
        ],
        'suggested_prompts': suggested_am if lang == 'am' else suggested_en,
    }
