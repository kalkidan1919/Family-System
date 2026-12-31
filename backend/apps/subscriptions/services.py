from decimal import Decimal
from typing import Dict, Any
from django.db.models import Sum, Count
from apps.families.models import Family
from apps.media_storage.models import MediaAsset
from apps.subscriptions.models import Plan, FamilySubscription


DEFAULT_STORAGE_LIMIT_BYTES = 5 * 1024 * 1024 * 1024 # 5 GB


def compute_paid_period(family: Family, plan: Plan, now):
    """
    Returns (period_start, period_end) for a newly paid plan. Renewing the same plan early
    extends the running period so no paid days are lost; switching plans starts today.
    """
    # Row lock (callers run inside transaction.atomic) so two renewals cannot overwrite each other
    current = FamilySubscription.objects.select_for_update().filter(family=family).first()
    if current and current.plan_id == plan.id and current.is_active_subscription:
        return current.current_period_start, current.current_period_end + plan.period_length
    return now, now + plan.period_length


def seed_default_plans():
    """
    Populates default subscription plans in PostgreSQL if not already present.
    """
    plans_data = [
        {
            "name": "Free Heritage",
            "slug": "free-heritage",
            "tagline": "Living memory preservation for small immediate households.",
            "description": "Essential genealogy tree, oral story recording, and photo memory archive.",
            "price_etb": Decimal('0.00'),
            "price_usd": Decimal('0.00'),
            "billing_interval": Plan.BillingInterval.MONTHLY,
            "storage_limit_bytes": 1 * 1024 * 1024 * 1024, # 1 GB
            "member_limit": 5,
            "badge": "Free Forever",
            "sort_order": 1,
            "features": {
                "genealogy_tree": True,
                "audio_recording": True,
                "qr_uploads": False,
                "high_res_export": False,
                "priority_support": False
            }
        },
        {
            "name": "Family Roots",
            "slug": "family-roots",
            "tagline": "Our most popular tier for extended Ethiopian families across the diaspora.",
            "description": "Unlimited event QR guest uploads, audio memoirs, 25GB storage, and full timeline continuum.",
            "price_etb": Decimal('350.00'),
            "price_usd": Decimal('5.00'),
            "billing_interval": Plan.BillingInterval.MONTHLY,
            "storage_limit_bytes": 25 * 1024 * 1024 * 1024, # 25 GB
            "member_limit": 25,
            "badge": "Most Popular",
            "sort_order": 2,
            "features": {
                "genealogy_tree": True,
                "audio_recording": True,
                "qr_uploads": True,
                "high_res_export": True,
                "priority_support": False
            }
        },
        {
            "name": "Dynasty Legacy",
            "slug": "dynasty-legacy",
            "tagline": "Full archival preservation for large clans and multi-generational lineages.",
            "description": "100GB vault storage, 100 members, 4K video streams, high-res heritage book exports.",
            "price_etb": Decimal('850.00'),
            "price_usd": Decimal('12.00'),
            "billing_interval": Plan.BillingInterval.MONTHLY,
            "storage_limit_bytes": 100 * 1024 * 1024 * 1024, # 100 GB
            "member_limit": 100,
            "badge": "Clan Archive",
            "sort_order": 3,
            "features": {
                "genealogy_tree": True,
                "audio_recording": True,
                "qr_uploads": True,
                "high_res_export": True,
                "priority_support": True
            }
        },
        {
            "name": "Ancestral Archive",
            "slug": "ancestral-archive",
            "tagline": "Enterprise institutional storage for historical houses and global family federations.",
            "description": "1TB storage capacity, 500 members, dedicated account manager, priority archiving.",
            "price_etb": Decimal('1800.00'),
            "price_usd": Decimal('25.00'),
            "billing_interval": Plan.BillingInterval.MONTHLY,
            "storage_limit_bytes": 1024 * 1024 * 1024 * 1024, # 1 TB
            "member_limit": 500,
            "badge": "Enterprise",
            "sort_order": 4,
            "features": {
                "genealogy_tree": True,
                "audio_recording": True,
                "qr_uploads": True,
                "high_res_export": True,
                "priority_support": True,
                "dedicated_archivist": True
            }
        }
    ]

    for p in plans_data:
        Plan.objects.update_or_create(slug=p['slug'], defaults=p)


def get_family_storage_summary(family: Family) -> Dict[str, Any]:
    """
    Computes real-time workspace storage usage, active member count, and plan entitlement limits.
    """
    # 1. Total bytes used in MediaAsset
    total_used_bytes = MediaAsset.objects.filter(
        family=family,
        processing_status=MediaAsset.ProcessingStatus.READY
    ).aggregate(total=Sum('file_size_bytes'))['total'] or 0

    # 2. Plan entitlements & unified storage ceiling
    from apps.media_storage.services import get_effective_storage_limit_bytes
    subscription = getattr(family, 'subscription', None)
    if subscription and subscription.is_active_subscription:
        plan = subscription.plan
        storage_limit_bytes = get_effective_storage_limit_bytes(family)
        member_limit = plan.member_limit
        plan_name = plan.name
        plan_slug = plan.slug
        status = subscription.status
        days_remaining = subscription.days_remaining
        features = plan.features
    else:
        # Default fallback to Free Heritage or default limit
        free_plan = Plan.objects.filter(slug='free-heritage').first()
        storage_limit_bytes = get_effective_storage_limit_bytes(family)
        member_limit = free_plan.member_limit if free_plan else 5
        plan_name = free_plan.name if free_plan else "Free Heritage"
        plan_slug = free_plan.slug if free_plan else "free-heritage"
        status = subscription.status if subscription else "ACTIVE"
        days_remaining = subscription.days_remaining if subscription else 365
        features = free_plan.features if free_plan else {}

    # 3. Usage percentage
    usage_percent = round((total_used_bytes / max(storage_limit_bytes, 1)) * 100, 2)
    is_storage_full = total_used_bytes >= storage_limit_bytes
    is_near_limit = usage_percent >= 80.0

    # 4. Breakdown by media type
    media_breakdown = MediaAsset.objects.filter(
        family=family,
        processing_status=MediaAsset.ProcessingStatus.READY
    ).values('media_type').annotate(
        count=Count('id'),
        size=Sum('file_size_bytes')
    )

    type_summary = {
        "IMAGE": {"count": 0, "size_bytes": 0},
        "VIDEO": {"count": 0, "size_bytes": 0},
        "AUDIO": {"count": 0, "size_bytes": 0},
        "DOCUMENT": {"count": 0, "size_bytes": 0},
    }
    for item in media_breakdown:
        mtype = item['media_type']
        if mtype in type_summary:
            type_summary[mtype] = {
                "count": item['count'],
                "size_bytes": item['size'] or 0
            }

    # 5. Member count
    active_members_count = family.memberships.filter(status='ACTIVE').count()

    return {
        "plan_name": plan_name,
        "plan_slug": plan_slug,
        "status": status,
        "days_remaining": days_remaining,
        "storage_used_bytes": total_used_bytes,
        "storage_used_mb": round(total_used_bytes / (1024 * 1024), 2),
        "storage_used_gb": round(total_used_bytes / (1024 * 1024 * 1024), 4),
        "storage_limit_bytes": storage_limit_bytes,
        "storage_limit_gb": round(storage_limit_bytes / (1024 * 1024 * 1024), 2),
        "usage_percentage": min(usage_percent, 100.0),
        "is_near_limit": is_near_limit,
        "is_storage_full": is_storage_full,
        "active_members_count": active_members_count,
        "member_limit": member_limit,
        "is_member_limit_reached": active_members_count >= member_limit,
        "media_breakdown": type_summary,
        "features": features
    }


def _pdf_escape(text: str) -> str:
    safe = (text or "").encode("latin-1", "replace").decode("latin-1")
    return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_invoice_pdf_bytes(invoice) -> bytes:
    """Generates a valid standalone PDF receipt for a family Invoice using built-in Helvetica."""
    lines = [
        ("ADERA DIGITAL HERITAGE ARCHIVE", 14, True),
        ("OFFICIAL SUBSCRIPTION INVOICE RECEIPT", 11, True),
        ("", 10, False),
        (f"Invoice Number: {invoice.invoice_number}", 10, True),
        (f"Family Workspace: {invoice.family.name} ({invoice.family.slug})", 10, False),
        (f"Status: {invoice.status}", 10, False),
        (f"Amount: {invoice.currency} {invoice.amount}", 11, True),
        (f"Issued At: {invoice.created_at.strftime('%Y-%m-%d %H:%M UTC') if invoice.created_at else ''}", 10, False),
        (f"Paid At: {invoice.paid_at.strftime('%Y-%m-%d %H:%M UTC') if invoice.paid_at else 'Pending'}", 10, False),
        (
            f"Billing Period: {invoice.billing_period_start.strftime('%Y-%m-%d')} to {invoice.billing_period_end.strftime('%Y-%m-%d')}",
            10,
            False,
        ),
        ("", 10, False),
        ("Line Items:", 10, True),
    ]
    for item in invoice.line_items or []:
        if isinstance(item, dict):
            desc = item.get("description", "Subscription Plan")
            amt = item.get("amount", invoice.amount)
            lines.append((f" - {desc}: {invoice.currency} {amt}", 10, False))

    stream_cmds = ["BT"]
    y = 750
    for text, size, bold in lines:
        font = "/F2" if bold else "/F1"
        stream_cmds.append(f"{font} {size} Tf")
        stream_cmds.append(f"1 0 0 1 54 {y} Tm")
        stream_cmds.append(f"({_pdf_escape(text)}) Tj")
        y -= size + 8
    stream_cmds.append("ET")
    stream_bytes = "\n".join(stream_cmds).encode("latin-1")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n",
        b"4 0 obj\n<< /Length " + str(len(stream_bytes)).encode("ascii") + b" >>\nstream\n" + stream_bytes + b"\nendstream\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        b"6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
    ]

    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)
    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    pdf.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    return bytes(pdf)


def get_family_export_counts(family: Family) -> Dict[str, Any]:
    from apps.events.models import Event
    from apps.genealogy.models import Person
    from apps.heritage.models import Story
    from apps.memories.models import Memory, Album

    summary = get_family_storage_summary(family)
    return {
        "persons_count": Person.objects.filter(family=family).count(),
        "stories_count": Story.objects.filter(family=family).count(),
        "events_count": Event.objects.filter(family=family).count(),
        "memories_count": Memory.objects.filter(family=family, status=Memory.MemoryStatus.PUBLISHED).count(),
        "albums_count": Album.objects.filter(family=family).count(),
        "storage_used_bytes": summary["storage_used_bytes"],
        "storage_used_mb": summary["storage_used_mb"],
    }


def build_family_archive_zip(family: Family) -> bytes:
    """Exports all real family workspace records into a downloadable ZIP archive."""
    import io
    import json
    import zipfile
    from django.utils import timezone
    from apps.events.models import Event
    from apps.genealogy.models import Person
    from apps.heritage.models import Story
    from apps.memories.models import Memory, Album

    persons = list(
        Person.objects.filter(family=family).values(
            "id", "first_name", "father_name", "grandfather_name", "gender",
            "birth_year", "death_year", "is_living", "birth_place", "biography", "created_at"
        )
    )
    stories = list(
        Story.objects.filter(family=family).values(
            "id", "title", "title_amharic", "category", "era", "event_year",
            "location_name", "summary", "content", "status", "created_at"
        )
    )
    events = list(
        Event.objects.filter(family=family).values(
            "id", "title", "title_amharic", "event_type", "start_datetime", "end_datetime",
            "ethiopian_date", "location_name", "location_city", "location_country",
            "description", "status", "created_at"
        )
    )
    memories = list(
        Memory.objects.filter(family=family, status=Memory.MemoryStatus.PUBLISHED).values(
            "id", "title", "description", "media_type", "media_url",
            "taken_at", "taken_year", "location_name", "event_id", "created_at"
        )
    )
    albums = list(
        Album.objects.filter(family=family).values(
            "id", "title", "slug", "description", "cover_media_url", "created_at"
        )
    )

    manifest = {
        "exported_at": timezone.now().isoformat(),
        "family_name": family.name,
        "family_slug": family.slug,
        "counts": {
            "persons": len(persons),
            "stories": len(stories),
            "events": len(events),
            "memories": len(memories),
            "albums": len(albums),
        },
    }

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "family_profile.json",
            json.dumps(
                {
                    "id": str(family.id),
                    "name": family.name,
                    "slug": family.slug,
                    "description": family.description,
                    "origin_city": family.origin_city,
                    "origin_country": family.origin_country,
                    "settings": family.settings,
                },
                indent=2,
                default=str,
            ),
        )
        zf.writestr("export_manifest.json", json.dumps(manifest, indent=2, default=str))
        zf.writestr("persons.json", json.dumps(persons, indent=2, default=str))
        zf.writestr("stories.json", json.dumps(stories, indent=2, default=str))
        zf.writestr("events.json", json.dumps(events, indent=2, default=str))
        zf.writestr("memories.json", json.dumps(memories, indent=2, default=str))
        zf.writestr("albums.json", json.dumps(albums, indent=2, default=str))
    return buf.getvalue()
