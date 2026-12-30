import logging
import os
import secrets
import hashlib
from datetime import timedelta
from urllib.parse import quote
import requests
from django.conf import settings
from django.utils import timezone
from django.utils.html import escape
from django.db import transaction
from apps.families.models import Family, FamilyRole, FamilyMembership, FamilyInvitation
from apps.accounts.models import User
from apps.accounts.services import _deliver_email
from apps.accounts.sms import deliver_sms

logger = logging.getLogger(__name__)

def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode('utf-8')).hexdigest()

def ensure_system_roles_exist():
    """Seeds the fundamental system roles if they don't already exist."""
    roles_data = [
        (FamilyRole.SystemRole.OWNER, 'Family Owner', 'Original founder workspace lifecycle, subscription, and permissions.'),
        (FamilyRole.SystemRole.LEGACY_STEWARD, 'Family Legacy Steward', 'Generational successor with full creator-equivalent workspace, billing, and succession permissions.'),
        (FamilyRole.SystemRole.ADMIN, 'Family Administrator', 'Manages membership, approves submissions, updates settings.'),
        (FamilyRole.SystemRole.EDITOR, 'Family Editor', 'Creates and edits tree persons, stories, timeline, and memories.'),
        (FamilyRole.SystemRole.REVIEWER, 'Family Reviewer', 'Reviews pending submissions, guest uploads, and proposed tree changes.'),
        (FamilyRole.SystemRole.VIEWER, 'Family Viewer', 'Read-only access to published family records.'),
    ]
    for code, name, desc in roles_data:
        FamilyRole.objects.get_or_create(
            code=code,
            defaults={'name': name, 'description': desc, 'is_system': True}
        )

@transaction.atomic
def create_family_workspace(
    creator: User,
    name: str,
    description: str = "",
    origin_city: str = "",
    origin_country: str = "Ethiopia",
    slug: str = "",
    privacy_level: str = "",
    cover_image_url: str = "",
) -> Family:
    """Creates a new family workspace and sets the creator as Family Owner and Generation 1 Steward."""
    ensure_system_roles_exist()
    owner_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.OWNER)

    clean_slug = (slug or "").strip()
    if clean_slug and Family.objects.filter(slug=clean_slug).exists():
        clean_slug = ""

    normalized_privacy = (privacy_level or "PRIVATE").strip().upper()
    if normalized_privacy == "MEMBERS_ONLY":
        normalized_privacy = "PRIVATE"
    if normalized_privacy not in ("PRIVATE", "RESTRICTED", "STRICT_PRIVATE"):
        normalized_privacy = "PRIVATE"

    settings_data = {
        "privacy": normalized_privacy,
        "approval_mode": "ADMIN_APPROVAL",
        "mask_minors": True,
        "allow_guest_uploads": normalized_privacy != "STRICT_PRIVATE",
        "require_reviewer_approval": True,
        "allow_cross_space_linking": False,
        "allow_cross_space_discovery": normalized_privacy == "RESTRICTED",
        "language_mode": "AMHARIC_ENGLISH",
    }

    family = Family.objects.create(
        name=name,
        slug=clean_slug or '',
        description=description,
        origin_city=origin_city,
        origin_country="Ethiopia",
        cover_image_url=(cover_image_url or "").strip(),
        settings=settings_data,
        created_by=creator,
        current_steward=creator,
    )

    FamilyMembership.objects.create(
        family=family,
        user=creator,
        role=owner_role,
        nickname="Owner",
        status=FamilyMembership.MembershipStatus.ACTIVE
    )

    from apps.families.legacy_services import ensure_founder_stewardship_initialized
    ensure_founder_stewardship_initialized(family)

    from apps.messaging.services import ensure_default_family_chat_group
    ensure_default_family_chat_group(family, actor=creator)

    return family

def create_family_invitation(
    family: Family,
    inviter: User,
    email: str,
    role_code: str,
    phone_number: str = '',
    invitee_name: str = '',
    kinship_relation: str = '',
    kinship_focal_person_id=None,
    personal_message: str = '',
) -> tuple[FamilyInvitation, str]:
    """Generates an invitation with an expiring SHA-256 hashed token."""
    ensure_system_roles_exist()
    normalized_email = email.strip().lower()

    if FamilyMembership.objects.filter(
        family=family,
        user__email=normalized_email,
        status=FamilyMembership.MembershipStatus.ACTIVE,
    ).exists():
        raise ValueError("This person is already an active member of this family workspace.")

    focal_person = None
    if kinship_focal_person_id:
        from apps.genealogy.models import Person
        focal_person = Person.objects.filter(id=kinship_focal_person_id, family=family).first()
        if not focal_person:
            raise ValueError("Selected relationship reference person does not belong to this family space.")

    role = FamilyRole.objects.get(code=role_code)

    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_token(raw_token)
    expires_at = timezone.now() + timedelta(days=7)

    # Invalidate previous pending invitations (and any linked pending steward nominations)
    previous_pending = FamilyInvitation.objects.filter(
        family=family,
        email=normalized_email,
        status=FamilyInvitation.InvitationStatus.PENDING
    )
    from apps.families.models import StewardshipNomination
    StewardshipNomination.objects.filter(
        invitation__in=previous_pending,
        status=StewardshipNomination.NominationStatus.PENDING,
    ).update(status=StewardshipNomination.NominationStatus.REVOKED, responded_at=timezone.now())
    previous_pending.update(status=FamilyInvitation.InvitationStatus.REVOKED)

    invitation = FamilyInvitation.objects.create(
        family=family,
        email=normalized_email,
        phone_number=(phone_number or '').strip(),
        invitee_name=(invitee_name or '').strip(),
        kinship_relation=(kinship_relation or '').strip(),
        kinship_focal_person=focal_person,
        personal_message=(personal_message or '').strip(),
        role=role,
        token_hash=token_hash,
        invited_by=inviter,
        expires_at=expires_at,
    )

    existing_invitee = User.objects.filter(
        email=normalized_email,
        deleted_at__isnull=True,
        status=User.AccountStatus.ACTIVE,
    ).first()
    if existing_invitee and existing_invitee.id != getattr(inviter, 'id', None):
        from apps.notifications.models import Notification
        from apps.notifications.services import create_notification
        create_notification(
            family=family,
            recipient=existing_invitee,
            actor=inviter,
            category=Notification.Category.INVITE,
            title=f"Invitation to Join {family.name}",
            description=f"{inviter.full_name or inviter.email} invited you as {role.name}. Check your invitation email to accept.",
            action_url="/families",
        )

    return invitation, raw_token


def resend_family_invitation(family: Family, invitation_id) -> tuple[FamilyInvitation, str]:
    """Regenerates the cryptographic token and extends expiration for a pending invitation."""
    invitation = FamilyInvitation.objects.filter(
        id=invitation_id,
        family=family,
        status=FamilyInvitation.InvitationStatus.PENDING,
    ).select_related('family', 'role', 'invited_by').first()

    if not invitation:
        raise ValueError("Pending invitation not found.")

    raw_token = secrets.token_urlsafe(32)
    invitation.token_hash = hash_token(raw_token)
    invitation.expires_at = timezone.now() + timedelta(days=7)
    invitation.save(update_fields=['token_hash', 'expires_at'])
    return invitation, raw_token


def send_family_invitation_email(
    invitation: FamilyInvitation,
    raw_token: str,
    invitee_name: str = '',
    kinship: str = '',
    personal_message: str = '',
) -> None:
    """Sends a real family workspace invitation email with Accept, Decline, and Visit Adera links."""
    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    encoded_token = quote(raw_token)
    invitation_link = f"{frontend_url}/invitations/{encoded_token}"
    accept_link = f"{invitation_link}?action=accept"
    decline_link = f"{invitation_link}?action=decline"

    inviter_name = invitation.invited_by.full_name if invitation.invited_by else "A family member"
    family_name = invitation.family.name
    role_name = invitation.role.name
    effective_name = (invitee_name or invitation.invitee_name or '').strip()
    effective_kinship = (kinship or invitation.kinship_relation or '').strip()
    effective_msg = (personal_message or invitation.personal_message or '').strip()
    focal_name = (
        invitation.kinship_focal_person.full_name
        if getattr(invitation, 'kinship_focal_person_id', None)
        else ''
    )

    greeting_name = effective_name or "there"
    subject = f"{inviter_name} invited you to join {family_name} on Adera"

    kinship_display = ''
    if effective_kinship:
        kinship_display = (
            f"{effective_kinship} (relative to {focal_name})"
            if focal_name
            else effective_kinship
        )

    extra_lines = []
    if kinship_display:
        extra_lines.append(f"Kinship Relation: {kinship_display}")
    if effective_msg:
        extra_lines.append(f"Personal Note: \"{effective_msg}\"")
    extra_text = ("\n".join(extra_lines) + "\n\n") if extra_lines else ""

    text_body = (
        f"Hello {greeting_name},\n\n"
        f"{inviter_name} has invited you to join the \"{family_name}\" family space on Adera as {role_name}.\n\n"
        f"{extra_text}"
        f"Accept Invitation (registers or signs you in, then opens your relative profile form):\n"
        f"{accept_link}\n\n"
        f"Decline Invitation:\n"
        f"{decline_link}\n\n"
        f"Visit Adera Website:\n"
        f"{frontend_url}\n\n"
        f"Or review the full invitation link: {invitation_link}\n"
        f"This invitation expires in 7 days.\n"
    )

    safe_greeting = escape(greeting_name)
    safe_inviter = escape(inviter_name)
    safe_family = escape(family_name)
    safe_role = escape(role_name)
    safe_link = escape(invitation_link)
    safe_accept = escape(accept_link)
    safe_decline = escape(decline_link)
    safe_home = escape(frontend_url)
    note_html = ""
    if effective_msg:
        note_html = (
            f"<blockquote style=\"margin: 16px 0; padding: 12px 16px; background: #F6F1E9; "
            f"border-left: 3px solid #C18B58; font-style: italic; color: #343434;\">"
            f"{escape(effective_msg)}</blockquote>"
        )
    kinship_html = f"<p><strong>Kinship Relation:</strong> {escape(kinship_display)}</p>" if kinship_display else ""

    html_body = (
        f"<div style=\"font-family: Arial, sans-serif; color: #2B2B2B; max-width: 560px; margin: 0 auto; padding: 24px;\">"
        f"<h2 style=\"margin-top: 0; color: #2B2B2B;\">You're invited to {safe_family}</h2>"
        f"<p>Hello {safe_greeting},</p>"
        f"<p><strong>{safe_inviter}</strong> has invited you to join the <strong>{safe_family}</strong> "
        f"family workspace on Adera with the role <strong>{safe_role}</strong>.</p>"
        f"{kinship_html}"
        f"{note_html}"
        f"<div style=\"margin: 24px 0;\">"
        f"<a href=\"{safe_accept}\" style=\"display: inline-block; padding: 12px 22px; background: #C18B58; "
        f"color: #FFFFFF; text-decoration: none; border-radius: 6px; font-weight: 600; margin-right: 10px;\">Accept Invitation</a>"
        f"<a href=\"{safe_decline}\" style=\"display: inline-block; padding: 11px 18px; border: 1px solid #D5C9B8; "
        f"color: #7A3E3E; text-decoration: none; border-radius: 6px; font-weight: 600; margin-right: 10px;\">Decline</a>"
        f"<a href=\"{safe_home}\" style=\"display: inline-block; padding: 11px 18px; background: #F6F1E9; "
        f"color: #2B2B2B; text-decoration: none; border-radius: 6px; font-weight: 600;\">Visit Adera</a>"
        f"</div>"
        f"<p style=\"font-size: 12px; color: #7A7A7A;\">Invitation link: <a href=\"{safe_link}\" style=\"color: #C18B58;\">{safe_link}</a></p>"
        f"<p style=\"font-size: 12px; color: #7A7A7A;\">This invitation expires in 7 days.</p>"
        f"</div>"
    )

    _deliver_email(invitation.email, subject, text_body, html_body)


def send_invitation_sms(invitation: FamilyInvitation, raw_token: str = '') -> dict:
    """
    Formats and optionally dispatches an SMS notice telling the invited relative to check their email.
    Supports SMSEthiopia (SMSETHIOPIA_API_KEY), AfroMessage, or generic webhook.
    """
    phone = (invitation.phone_number or '').strip()
    inviter_name = (invitation.invited_by.full_name or invitation.invited_by.email) if invitation.invited_by else "Your family"
    invitee_name = (invitation.invitee_name or '').strip() or "there"
    sms_text = (
        f"Selam {invitee_name}, {inviter_name} invited you to join the \"{invitation.family.name}\" "
        f"family workspace on Adera. Please check your email ({invitation.email}) to review and accept the invitation."
    )
    if not phone:
        return {"sent": False, "channel": "none", "sms_text": sms_text}

    return deliver_sms(phone, sms_text)

class InvitationEmailMismatchError(ValueError):
    """Raised when the signed-in user's email does not match the invitation's recipient email."""


@transaction.atomic
def accept_family_invitation(raw_token: str, user: User) -> FamilyMembership:
    """Consumes an invitation token and adds user to the family workspace."""
    token_hash = hash_token(raw_token)
    now = timezone.now()

    invitation = FamilyInvitation.objects.filter(
        token_hash=token_hash,
        status=FamilyInvitation.InvitationStatus.PENDING,
        expires_at__gt=now
    ).select_related('family', 'role').first()

    if not invitation:
        raise ValueError("Invalid, revoked, or expired invitation token.")

    if (user.email or "").strip().lower() != (invitation.email or "").strip().lower():
        raise InvitationEmailMismatchError(
            f"This invitation was sent to {invitation.email}, but you are currently signed in as {user.email}. "
            f"Please switch accounts to {invitation.email} and accept again."
        )

    # Check if user is already an active member
    membership = FamilyMembership.objects.filter(family=invitation.family, user=user).first()
    if membership:
        if membership.status == FamilyMembership.MembershipStatus.ACTIVE:
            invitation.status = FamilyInvitation.InvitationStatus.ACCEPTED
            invitation.save(update_fields=['status'])
            return membership
        else:
            membership.status = FamilyMembership.MembershipStatus.ACTIVE
            membership.role = invitation.role
            membership.save(update_fields=['status', 'role'])
    else:
        membership = FamilyMembership.objects.create(
            family=invitation.family,
            user=user,
            role=invitation.role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

    invitation.status = FamilyInvitation.InvitationStatus.ACCEPTED
    invitation.save(update_fields=['status'])

    if invitation.phone_number and not (user.phone_number or '').strip():
        candidate_phone = invitation.phone_number.strip()[:32]
        if candidate_phone and not User.objects.filter(phone_number=candidate_phone).exclude(id=user.id).exists():
            user.phone_number = candidate_phone
            user.save(update_fields=['phone_number'])

    from apps.families.legacy_services import attach_invited_user_to_pending_nomination
    attach_invited_user_to_pending_nomination(invitation=invitation, user=user)

    from apps.messaging.services import sync_user_to_default_chat_group
    sync_user_to_default_chat_group(invitation.family, user, added_by=invitation.invited_by)

    from apps.notifications.models import Notification
    from apps.notifications.services import create_notification, notify_family_members
    notify_family_members(
        family=invitation.family,
        title="New Family Member Joined",
        description=f"{user.full_name or user.email} accepted the invitation and joined {invitation.family.name} as {invitation.role.name}.",
        category=Notification.Category.INVITE,
        actor=user,
        action_url=f"/{invitation.family.slug}/members",
        role_codes=[FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.ADMIN, FamilyRole.SystemRole.LEGACY_STEWARD],
        exclude_user_id=user.id,
    )

    if invitation.invited_by and invitation.invited_by_id != user.id and (invitation.invited_by.phone_number or '').strip():
        try:
            inviter_label = (invitation.invited_by.full_name or '').strip() or "there"
            member_label = (user.full_name or user.email or "Your relative").strip()
            deliver_sms(
                invitation.invited_by.phone_number,
                f"Selam {inviter_label}, {member_label} accepted your invitation and joined the \"{invitation.family.name}\" family workspace on Adera.",
            )
        except Exception as exc:
            logger.warning("Acceptance SMS dispatch skipped for inviter %s: %s", invitation.invited_by_id, exc)

    return membership


def detect_profile_mismatches(submitted_person: dict, matched_person) -> list[dict]:
    """
    Compares key fields submitted by an invited member against an existing Family Tree Person.
    Returns structured mismatches when both sides have non-empty values that differ.
    """
    if not matched_person or not isinstance(submitted_person, dict):
        return []

    checks = [
        ('first_name', 'First Name'),
        ('father_name', "Father's Name"),
        ('grandfather_name', "Grandfather's Name"),
        ('amharic_name', 'Amharic Name'),
        ('gender', 'Gender'),
        ('birth_date', 'Birth Date'),
        ('birth_year', 'Birth Year'),
        ('birth_place', 'Birth Place'),
    ]
    mismatches = []
    for field_key, label in checks:
        raw_sub = submitted_person.get(field_key)
        raw_tree = getattr(matched_person, field_key, None)
        sub_val = str(raw_sub).strip() if raw_sub not in (None, '') else ''
        tree_val = str(raw_tree).strip() if raw_tree not in (None, '') else ''
        if field_key == 'gender':
            if sub_val.upper() in ('', 'UNKNOWN') or tree_val.upper() in ('', 'UNKNOWN'):
                continue
            if sub_val.upper() != tree_val.upper():
                mismatches.append({
                    'field': field_key,
                    'label': label,
                    'tree_value': tree_val,
                    'invited_value': sub_val,
                })
        elif sub_val and tree_val and sub_val.lower() != tree_val.lower():
            mismatches.append({
                'field': field_key,
                'label': label,
                'tree_value': tree_val,
                'invited_value': sub_val,
            })
    return mismatches


def build_matched_person_snapshot(matched_person) -> dict:
    if not matched_person:
        return {}
    return {
        'id': str(matched_person.id),
        'full_name': matched_person.full_name,
        'first_name': matched_person.first_name or '',
        'father_name': matched_person.father_name or '',
        'grandfather_name': matched_person.grandfather_name or '',
        'amharic_name': matched_person.amharic_name or '',
        'gender': matched_person.gender or 'UNKNOWN',
        'birth_date': matched_person.birth_date.isoformat() if matched_person.birth_date else '',
        'birth_year': matched_person.birth_year or '',
        'birth_place': matched_person.birth_place or '',
    }


@transaction.atomic
def accept_family_invitation_with_profile(
    raw_token: str,
    user: User,
    profile_data: dict | None = None,
) -> tuple[FamilyMembership, dict]:
    """
    Accepts a family invitation and optionally processes the invited member's relative profile:
    - Runs duplicate matching against existing Family Tree persons.
    - If a likely match exists (score >= 55), creates a MERGE_SUGGESTION proposal for Family Tree review.
    - Otherwise, automatically creates the Person in the Family Tree, links their User account,
      and applies any requested relationship link.
    """
    membership = accept_family_invitation(raw_token, user)
    family = membership.family

    raw_profile = dict(profile_data or {})
    first_name = (raw_profile.get('first_name') or '').strip()
    if not first_name:
        return membership, {"tree_outcome": "NONE"}

    import datetime as _dt
    from apps.genealogy.models import Person, PersonAccountLink, PendingTreeChange
    from apps.genealogy.serializers import CreatePersonSerializer
    from apps.genealogy.services import detect_potential_duplicates, recompute_family_generations
    from apps.genealogy.views import _apply_bundled_relationships, _json_safe, _validate_bundled_relationships
    from apps.notifications.models import Notification
    from apps.notifications.services import create_notification, notify_family_members

    # Derive birth_year cleanly from birth_date when omitted
    birth_year = raw_profile.get('birth_year')
    birth_date = raw_profile.get('birth_date') or None
    if isinstance(birth_year, str):
        birth_year = int(birth_year) if birth_year.strip().isdigit() else None
    if birth_date and not birth_year:
        try:
            birth_year = _dt.date.fromisoformat(str(birth_date)[:10]).year
        except ValueError:
            birth_date = None

    person_input = {
        'first_name': first_name,
        'father_name': (raw_profile.get('father_name') or '').strip(),
        'grandfather_name': (raw_profile.get('grandfather_name') or '').strip(),
        'amharic_name': (raw_profile.get('amharic_name') or '').strip(),
        'aliases': (raw_profile.get('aliases') or '').strip(),
        'nickname': (raw_profile.get('nickname') or '').strip(),
        'maiden_name': (raw_profile.get('maiden_name') or '').strip(),
        'gender': (raw_profile.get('gender') or 'UNKNOWN').upper(),
        'is_living': raw_profile.get('is_living', True),
        'birth_date': birth_date,
        'birth_year': birth_year,
        'birth_date_is_approximate': bool(raw_profile.get('birth_date_is_approximate', False)),
        'birth_place': (raw_profile.get('birth_place') or '').strip(),
        'cultural_titles': (raw_profile.get('cultural_titles') or '').strip(),
        'biography': (raw_profile.get('biography') or '').strip(),
        'avatar_url': (raw_profile.get('avatar_url') or '').strip(),
    }

    p_ser = CreatePersonSerializer(data=person_input)
    p_ser.is_valid(raise_exception=True)

    raw_rels = raw_profile.get('relationships') or []
    if not raw_rels and raw_profile.get('relative_id') and raw_profile.get('relation_kind'):
        raw_rels = [{
            'relative_id': raw_profile.get('relative_id'),
            'relation_kind': str(raw_profile.get('relation_kind')).upper(),
            'relationship_type': (raw_profile.get('relationship_type') or '').upper(),
            'lineage_side': (raw_profile.get('lineage_side') or '').upper(),
            'explanation': (raw_profile.get('explanation') or '').strip(),
        }]

    normalized_rels = _validate_bundled_relationships(family, raw_rels) if raw_rels else []

    parent_ids = [
        str(r['relative_id'])
        for r in normalized_rels
        if r.get('relation_kind') == 'CHILD_OF' and r.get('relative_id')
    ]
    dup_query = dict(p_ser.validated_data)
    if parent_ids:
        dup_query['parent_ids'] = parent_ids

    candidates = detect_potential_duplicates(dup_query, family.id)
    strong_matches = [c for c in candidates if int(c.get('confidence_score') or 0) >= 55]

    if strong_matches:
        top = strong_matches[0]
        matched_person = Person.objects.filter(id=top['id'], family=family).first()
        mismatches = detect_profile_mismatches(p_ser.validated_data, matched_person)
        has_mismatches = len(mismatches) > 0
        proposal = PendingTreeChange.objects.create(
            family=family,
            proposed_by=user,
            change_type=PendingTreeChange.ChangeType.MERGE_SUGGESTION,
            target_person=matched_person,
            payload=_json_safe({
                "source": "INVITATION",
                "matched_person_id": str(top['id']),
                "matched_person_name": top.get('full_name', ''),
                "matched_person_snapshot": build_matched_person_snapshot(matched_person),
                "confidence_score": top.get('confidence_score', 0),
                "match_reasons": top.get('match_reasons', []),
                "mismatches": mismatches,
                "has_mismatches": has_mismatches,
                "submitted_person": p_ser.validated_data,
                "submitted_relationships": normalized_rels,
                "submitted_user_id": str(user.id),
                "submitted_user_name": user.full_name or user.email,
                "submitted_user_email": user.email,
            }),
            status=PendingTreeChange.Status.PENDING,
        )
        submitted_label = f"{first_name} {person_input.get('father_name', '')}".strip() or (user.full_name or user.email)
        mismatch_summary = "; ".join(
            f"{m['label']}: tree '{m['tree_value']}' vs submitted '{m['invited_value']}'"
            for m in mismatches[:4]
        )

        # Notify Admins / Stewards / Owners
        notify_family_members(
            family=family,
            title="Tree Profile Mismatch Requires Review" if has_mismatches else "Tree Match Suggested for New Member",
            description=(
                f"{submitted_label} joined and matched tree relative {top.get('full_name', '')} ({top.get('confidence_score', 0)}% match), "
                + (
                    f"with field mismatches ({mismatch_summary}). Review or await member correction before approving."
                    if has_mismatches
                    else "Awaiting Admin/Steward approval to merge into the Family Tree."
                )
            ),
            category=Notification.Category.TREE,
            actor=user,
            action_url=f"/{family.slug}/tree/proposals",
            role_codes=[FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.ADMIN, FamilyRole.SystemRole.LEGACY_STEWARD],
            exclude_user_id=user.id,
        )

        # Notify the invited person themselves (especially on mismatches so they can rewrite/confirm)
        create_notification(
            family=family,
            recipient=user,
            actor=user,
            category=Notification.Category.TREE,
            title="Tree Information Mismatch — Review & Confirm" if has_mismatches else "Tree Profile Submitted for Approval",
            description=(
                f"Your submitted details matched existing relative {top.get('full_name', '')} with differences ({mismatch_summary}). "
                "Please review or rewrite your details if needed; your Admin/Steward must approve before updating the Family Tree."
                if has_mismatches
                else f"Your submitted details matched {top.get('full_name', '')} and were sent to your Family Admin/Steward for approval."
            ),
            action_url=f"/{family.slug}/tree/proposals",
        )

        # Also notify any account linked to the existing matched_person (so both people see mismatch)
        if has_mismatches and matched_person:
            linked_accounts = PersonAccountLink.objects.filter(
                family=family, person=matched_person
            ).exclude(user=user).select_related('user')
            for link in linked_accounts:
                create_notification(
                    family=family,
                    recipient=link.user,
                    actor=user,
                    category=Notification.Category.TREE,
                    title="Tree Profile Information Mismatch",
                    description=(
                        f"{submitted_label} joined and matched your tree profile ({matched_person.full_name}), "
                        f"with mismatched fields ({mismatch_summary}). Admin/Steward approval is pending."
                    ),
                    action_url=f"/{family.slug}/tree/proposals",
                )
                if (link.user.phone_number or '').strip():
                    try:
                        deliver_sms(
                            link.user.phone_number,
                            f"Selam {link.user.full_name or 'there'}, {submitted_label}'s submitted profile had differences with {matched_person.full_name} in {family.name}. Check your Adera notifications.",
                        )
                    except Exception:
                        pass

        if has_mismatches and (user.phone_number or '').strip():
            try:
                deliver_sms(
                    user.phone_number,
                    f"Selam {user.full_name or first_name}, some details you submitted in {family.name} differed from the existing family tree record. Check your Adera notifications to review or rewrite them.",
                )
            except Exception:
                pass

        return membership, {
            "tree_outcome": "MERGE_SUGGESTED",
            "merge_proposal_id": str(proposal.id),
            "matched_person_id": str(top['id']),
            "matched_person_name": top.get('full_name', ''),
            "confidence_score": top.get('confidence_score', 0),
            "match_reasons": top.get('match_reasons', []),
            "has_mismatches": has_mismatches,
            "mismatches": mismatches,
        }

    # No existing duplicate match -> queue for Admin / Steward approval before entering the tree
    proposal = PendingTreeChange.objects.create(
        family=family,
        proposed_by=user,
        change_type=PendingTreeChange.ChangeType.ADD_PERSON,
        target_person=None,
        payload=_json_safe({
            "source": "INVITATION",
            "person": p_ser.validated_data,
            "relationships": normalized_rels,
            "link_to_my_account": True,
            "submitted_user_id": str(user.id),
            "submitted_user_name": user.full_name or user.email,
            "submitted_user_email": user.email,
        }),
        status=PendingTreeChange.Status.PENDING,
    )
    submitted_name = f"{first_name} {person_input.get('father_name', '')}".strip() or first_name
    notify_family_members(
        family=family,
        title="New Invited Member Tree Profile Awaiting Approval",
        description=f"{user.full_name or user.email} accepted the invitation and submitted profile details for {submitted_name}. Review and approve to add them to the Family Tree.",
        category=Notification.Category.TREE,
        actor=user,
        action_url=f"/{family.slug}/tree/proposals",
        role_codes=[FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.ADMIN, FamilyRole.SystemRole.LEGACY_STEWARD],
        exclude_user_id=user.id,
    )
    create_notification(
        family=family,
        recipient=user,
        actor=user,
        category=Notification.Category.TREE,
        title="Tree Profile Submitted for Approval",
        description=f"Your profile ({submitted_name}) was sent to your Family Admin/Steward for review before entering the {family.name} tree.",
        action_url=f"/{family.slug}/tree/proposals",
    )

    return membership, {
        "tree_outcome": "PENDING_APPROVAL",
        "proposal_id": str(proposal.id),
        "person_name": submitted_name,
    }
