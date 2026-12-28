from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any, Dict, Optional
from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone

from apps.events.models import Event, EventGuest, EventGuestbookEntry
from apps.families.models import (
    Family,
    FamilyInvitation,
    FamilyJoinRequest,
    FamilyMembership,
)
from apps.genealogy.models import (
    ParentChildRelationship,
    PartnerRelationship,
    PendingTreeChange,
    Person,
    PersonAccountLink,
    RelationshipClaim,
)
from apps.heritage.models import Story, TimelineMilestone
from apps.media_storage.models import MediaAsset
from apps.memories.models import Album, Memory
from apps.platform_admin.analytics import _in_window, _pct_change, resolve_analytics_window
from apps.subscriptions.services import get_family_storage_summary


def build_family_analytics(
    family: Family,
    range_param: str = '30d',
    date_from_raw: Optional[str] = None,
    date_to_raw: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Computes strictly tenant-isolated PostgreSQL analytics for a single Family Workspace.
    Distinguishes confirmed genealogy relationships from unverified/pending claims, and never
    treats undocumented ancestors as invalid family data.
    """
    now = timezone.now()
    window = resolve_analytics_window(range_param, date_from_raw, date_to_raw)
    start_dt = window['start_dt']
    end_dt = window['end_dt']
    prev_start_dt = window['prev_start_dt']
    prev_end_dt = window['prev_end_dt']

    # 1. Members & Invitations
    members_qs = FamilyMembership.objects.filter(family=family).select_related('user', 'role')
    total_members = members_qs.count()
    active_members = members_qs.filter(status=FamilyMembership.MembershipStatus.ACTIVE).count()
    inactive_members = members_qs.exclude(status=FamilyMembership.MembershipStatus.ACTIVE).count()

    new_members_period = _in_window(
        members_qs.filter(status=FamilyMembership.MembershipStatus.ACTIVE),
        start_dt,
        end_dt,
        field='joined_at',
    ).count()
    prev_new_members = (
        _in_window(
            members_qs.filter(status=FamilyMembership.MembershipStatus.ACTIVE),
            prev_start_dt,
            prev_end_dt,
            field='joined_at',
        ).count()
        if prev_start_dt
        else None
    )

    pending_invitations = FamilyInvitation.objects.filter(
        family=family,
        status=FamilyInvitation.InvitationStatus.PENDING,
        expires_at__gt=now,
    ).count()
    pending_join_requests = FamilyJoinRequest.objects.filter(
        family=family,
        status=FamilyJoinRequest.RequestStatus.PENDING,
    ).count()

    role_breakdown = [
        {
            "role_name": row['role__name'] or row['role__code'],
            "role_code": row['role__code'],
            "count": row['total'],
        }
        for row in members_qs.filter(status=FamilyMembership.MembershipStatus.ACTIVE)
        .values('role__code', 'role__name')
        .annotate(total=Count('id'))
        .order_by('-total')
    ]

    # Monthly Member Join Trend (last 6 months or selected range)
    trend_start = (now - timedelta(days=180)).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if start_dt and start_dt < trend_start and window['range'] != 'all':
        trend_start = start_dt.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    join_rows = (
        members_qs.filter(joined_at__gte=trend_start, joined_at__lte=end_dt)
        .annotate(month=TruncMonth('joined_at'))
        .values('month')
        .annotate(total=Count('id'))
        .order_by('month')
    )
    join_map = {r['month'].strftime('%Y-%m'): r['total'] for r in join_rows if r['month']}
    running_members = members_qs.filter(joined_at__lt=trend_start).count()
    member_growth = []
    cy, cm = trend_start.year, trend_start.month
    for _ in range(13):
        key = f"{cy:04d}-{cm:02d}"
        if key > end_dt.strftime('%Y-%m'):
            break
        running_members += join_map.get(key, 0)
        member_growth.append({
            "month": datetime(cy, cm, 1).strftime('%b'),
            "month_key": key,
            "joined": join_map.get(key, 0),
            "total_members": running_members,
        })
        cm += 1
        if cm > 12:
            cm = 1
            cy += 1

    # 2. Genealogy & Family Tree Progress (Ethiopian naming + confirmed vs unverified)
    persons_qs = Person.objects.filter(family=family)
    total_persons = persons_qs.count()
    living_persons = persons_qs.filter(is_living=True).count()
    deceased_persons = persons_qs.filter(is_living=False).count()
    persons_added_period = _in_window(persons_qs, start_dt, end_dt).count()
    persons_with_amharic_name = persons_qs.exclude(amharic_name='').count()
    persons_with_birth_info = persons_qs.filter(Q(birth_year__isnull=False) | Q(birth_date__isnull=False)).count()
    persons_with_biography = persons_qs.exclude(biography='').count()
    linked_accounts_count = PersonAccountLink.objects.filter(
        family=family,
        is_verified=True,
    ).count()

    confirmed_parent_child_count = ParentChildRelationship.objects.filter(family=family).count()
    confirmed_partner_count = PartnerRelationship.objects.filter(family=family).count()
    pending_tree_proposals = PendingTreeChange.objects.filter(
        family=family,
        status=PendingTreeChange.Status.PENDING,
    ).count()
    unverified_claims_pending = RelationshipClaim.objects.filter(
        family=family,
        status__in=[
            RelationshipClaim.Status.PENDING,
            RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS,
        ],
    ).count()
    conflicting_claims = RelationshipClaim.objects.filter(
        family=family,
        status=RelationshipClaim.Status.CONFLICT,
    ).count()

    generation_distribution = [
        {"generation": row['generation_level'], "count": row['total']}
        for row in persons_qs.filter(generation_level__isnull=False)
        .values('generation_level')
        .annotate(total=Count('id'))
        .order_by('generation_level')
    ]
    documented_generations = len(generation_distribution)

    # 3. Heritage Stories, Memories, Media & Storage
    stories_qs = Story.objects.filter(family=family)
    published_stories = stories_qs.filter(status=Story.StoryStatus.PUBLISHED).count()
    draft_stories = stories_qs.filter(status=Story.StoryStatus.DRAFT).count()
    stories_with_audio = stories_qs.exclude(audio_url='').count()
    stories_added_period = _in_window(stories_qs, start_dt, end_dt).count()
    prev_stories_added = _in_window(stories_qs, prev_start_dt, prev_end_dt).count() if prev_start_dt else None
    milestones_count = TimelineMilestone.objects.filter(family=family).count()

    memories_qs = Memory.objects.filter(family=family)
    published_memories = memories_qs.filter(status=Memory.MemoryStatus.PUBLISHED).count()
    pending_moderation_memories = memories_qs.filter(status=Memory.MemoryStatus.PENDING_REVIEW).count()
    trashed_memories = memories_qs.filter(status=Memory.MemoryStatus.TRASHED).count()
    memories_added_period = _in_window(memories_qs, start_dt, end_dt).count()
    prev_memories_added = _in_window(memories_qs, prev_start_dt, prev_end_dt).count() if prev_start_dt else None
    albums_count = Album.objects.filter(family=family).count()

    assets_qs = MediaAsset.objects.filter(family=family)
    media_type_rows = assets_qs.values('media_type').annotate(
        count=Count('id'),
        total_bytes=Sum('file_size_bytes'),
    )
    media_by_type = {
        mt: {"count": 0, "size_mb": 0.0}
        for mt in ('IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT')
    }
    for row in media_type_rows:
        mt = row['media_type']
        if mt in media_by_type:
            media_by_type[mt] = {
                "count": row['count'] or 0,
                "size_mb": round((row['total_bytes'] or 0) / (1024 * 1024), 2),
            }
    quarantined_assets = assets_qs.filter(is_quarantined=True).count()
    storage_summary = get_family_storage_summary(family)

    # 4. Events & Participation
    events_qs = Event.objects.filter(family=family)
    total_events = events_qs.exclude(status=Event.EventStatus.CANCELLED).count()
    upcoming_events = events_qs.filter(
        start_datetime__gte=now,
    ).exclude(status=Event.EventStatus.CANCELLED).count()
    events_created_period = _in_window(events_qs, start_dt, end_dt).count()

    guests_qs = EventGuest.objects.filter(event__family=family)
    rsvp_rows = dict(guests_qs.values_list('rsvp_status').annotate(total=Count('id')))
    rsvp_attending = rsvp_rows.get(EventGuest.RSVPStatus.ATTENDING, 0)
    rsvp_pending = rsvp_rows.get(EventGuest.RSVPStatus.PENDING, 0)
    rsvp_tentative = rsvp_rows.get(EventGuest.RSVPStatus.TENTATIVE, 0)
    rsvp_declined = rsvp_rows.get(EventGuest.RSVPStatus.DECLINED, 0)
    guestbook_entries_count = EventGuestbookEntry.objects.filter(event__family=family).count()

    # 5. Member Contributions (Period & All-Time, strictly inside this workspace)
    contrib_map: Dict[str, Dict[str, Any]] = {}
    for m in members_qs.filter(status=FamilyMembership.MembershipStatus.ACTIVE):
        uid = str(m.user_id)
        contrib_map[uid] = {
            "member_id": str(m.id),
            "display_name": m.user.full_name or m.nickname or "Family Member",
            "role": m.role.name,
            "stories": 0,
            "memories": 0,
            "persons_added": 0,
            "events_created": 0,
            "total": 0,
        }

    for r in _in_window(stories_qs, start_dt, end_dt).values('author_id').annotate(c=Count('id')):
        uid = str(r['author_id'] or '')
        if uid in contrib_map:
            contrib_map[uid]['stories'] += r['c']
    for r in _in_window(memories_qs, start_dt, end_dt).values('created_by_id').annotate(c=Count('id')):
        uid = str(r['created_by_id'] or '')
        if uid in contrib_map:
            contrib_map[uid]['memories'] += r['c']
    for r in _in_window(persons_qs, start_dt, end_dt).values('created_by_id').annotate(c=Count('id')):
        uid = str(r['created_by_id'] or '')
        if uid in contrib_map:
            contrib_map[uid]['persons_added'] += r['c']
    for r in _in_window(events_qs, start_dt, end_dt).values('created_by_id').annotate(c=Count('id')):
        uid = str(r['created_by_id'] or '')
        if uid in contrib_map:
            contrib_map[uid]['events_created'] += r['c']

    contributors = []
    for entry in contrib_map.values():
        entry['total'] = entry['stories'] + entry['memories'] + entry['persons_added'] + entry['events_created']
        contributors.append(entry)
    contributors.sort(key=lambda x: (-x['total'], x['display_name']))

    # 6. Recent Workspace Activities (Strictly scoped to this Family Space)
    recent_activities = []
    for st in stories_qs.order_by('-created_at')[:4]:
        recent_activities.append({
            "type": "STORY",
            "title": st.title,
            "subtitle": f"Story ({st.status.lower()})",
            "timestamp": st.created_at.isoformat(),
        })
    for mem in memories_qs.exclude(status=Memory.MemoryStatus.TRASHED).order_by('-created_at')[:4]:
        recent_activities.append({
            "type": "MEMORY",
            "title": mem.title,
            "subtitle": f"{mem.media_type.title()} memory",
            "timestamp": mem.created_at.isoformat(),
        })
    for ev in events_qs.order_by('-created_at')[:4]:
        recent_activities.append({
            "type": "EVENT",
            "title": ev.title,
            "subtitle": f"Family event ({ev.status.lower()})",
            "timestamp": ev.created_at.isoformat(),
        })
    for p in persons_qs.order_by('-created_at')[:4]:
        recent_activities.append({
            "type": "PERSON",
            "title": p.full_name,
            "subtitle": f"Recorded in Generation {p.generation_level}",
            "timestamp": p.created_at.isoformat(),
        })
    recent_activities.sort(key=lambda item: item['timestamp'], reverse=True)

    activity_total_period = (
        new_members_period
        + persons_added_period
        + stories_added_period
        + memories_added_period
        + events_created_period
    )
    prev_activity_total = (
        (prev_new_members or 0)
        + (_in_window(persons_qs, prev_start_dt, prev_end_dt).count() if prev_start_dt else 0)
        + (prev_stories_added or 0)
        + (prev_memories_added or 0)
        + (_in_window(events_qs, prev_start_dt, prev_end_dt).count() if prev_start_dt else 0)
    ) if prev_start_dt else None

    return {
        "family": {
            "id": str(family.id),
            "name": family.name,
            "slug": family.slug,
            "origin_city": family.origin_city,
            "origin_country": family.origin_country,
        },
        "range": window['range'],
        "date_from": window['date_from'],
        "date_to": window['date_to'],
        "metrics": {
            "total_members": total_members,
            "active_members": active_members,
            "inactive_members": inactive_members,
            "new_members_period": new_members_period,
            "members_growth_pct": _pct_change(new_members_period, prev_new_members),
            "pending_invitations": pending_invitations,
            "pending_join_requests": pending_join_requests,
            "total_persons": total_persons,
            "living_persons": living_persons,
            "deceased_persons": deceased_persons,
            "persons_added_period": persons_added_period,
            "persons_with_amharic_name": persons_with_amharic_name,
            "persons_with_birth_info": persons_with_birth_info,
            "persons_with_biography": persons_with_biography,
            "linked_accounts_count": linked_accounts_count,
            "documented_generations": documented_generations,
            "confirmed_parent_child_edges": confirmed_parent_child_count,
            "confirmed_partner_edges": confirmed_partner_count,
            "pending_tree_proposals": pending_tree_proposals,
            "unverified_relationship_claims": unverified_claims_pending,
            "conflicting_relationship_claims": conflicting_claims,
            "published_stories": published_stories,
            "draft_stories": draft_stories,
            "stories_with_audio": stories_with_audio,
            "stories_added_period": stories_added_period,
            "stories_growth_pct": _pct_change(stories_added_period, prev_stories_added),
            "milestones_count": milestones_count,
            "published_memories": published_memories,
            "pending_moderation_memories": pending_moderation_memories,
            "trashed_memories": trashed_memories,
            "memories_added_period": memories_added_period,
            "memories_growth_pct": _pct_change(memories_added_period, prev_memories_added),
            "albums_count": albums_count,
            "quarantined_assets": quarantined_assets,
            "storage_used_bytes": storage_summary['storage_used_bytes'],
            "storage_limit_bytes": storage_summary['storage_limit_bytes'],
            "total_events": total_events,
            "upcoming_events": upcoming_events,
            "events_created_period": events_created_period,
            "rsvp_attending": rsvp_attending,
            "rsvp_pending": rsvp_pending,
            "rsvp_tentative": rsvp_tentative,
            "rsvp_declined": rsvp_declined,
            "guestbook_entries_count": guestbook_entries_count,
            "activity_total_period": activity_total_period,
            "activity_change_pct": _pct_change(activity_total_period, prev_activity_total),
        },
        "role_breakdown": role_breakdown,
        "member_growth": member_growth,
        "generation_distribution": generation_distribution,
        "media_by_type": media_by_type,
        "contributors": contributors[:10],
        "recent_activities": recent_activities[:12],
    }


def build_family_ai_context(analytics_payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Prepares strictly aggregated, tenant-isolated workspace metrics for the AI assistant.
    Never sends member emails, phone numbers, private story bodies, or media URLs.
    """
    fam = analytics_payload.get("family") or {}
    contributors_summary = [
        {
            "role": c.get("role"),
            "stories": c.get("stories", 0),
            "memories": c.get("memories", 0),
            "persons_added": c.get("persons_added", 0),
            "events_created": c.get("events_created", 0),
            "total": c.get("total", 0),
        }
        for c in (analytics_payload.get("contributors") or [])
        if (c.get("total") or 0) > 0
    ]
    return {
        "scope": "family_workspace",
        "workspace_name": fam.get("name"),
        "origin_country": fam.get("origin_country"),
        "origin_city": fam.get("origin_city"),
        "range": analytics_payload.get("range"),
        "date_from": analytics_payload.get("date_from"),
        "date_to": analytics_payload.get("date_to"),
        "metrics": analytics_payload.get("metrics"),
        "role_breakdown": analytics_payload.get("role_breakdown"),
        "member_growth": analytics_payload.get("member_growth"),
        "generation_distribution": analytics_payload.get("generation_distribution"),
        "media_by_type": analytics_payload.get("media_by_type"),
        "anonymous_contributor_totals": contributors_summary,
    }
