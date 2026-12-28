import secrets
import hashlib
from datetime import timedelta
from urllib.parse import quote
from django.conf import settings
from django.utils import timezone
from django.utils.html import escape
from django.db import transaction
from apps.families.models import Family, FamilyRole, FamilyMembership, FamilyInvitation
from apps.accounts.models import User
from apps.accounts.services import _deliver_email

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
    """Sends a real family workspace invitation email with a secure acceptance link."""
    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    invitation_link = f"{frontend_url}/invitations/{quote(raw_token)}"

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
    subject = f"{inviter_name} invited you to join {family_name} on KinKeep"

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
        f"{inviter_name} has invited you to join the \"{family_name}\" family space on KinKeep as {role_name}.\n\n"
        f"{extra_text}"
        f"Open the link below to view and accept your invitation:\n"
        f"{invitation_link}\n\n"
        f"This invitation expires in 7 days.\n"
    )

    safe_greeting = escape(greeting_name)
    safe_inviter = escape(inviter_name)
    safe_family = escape(family_name)
    safe_role = escape(role_name)
    safe_link = escape(invitation_link)
    note_html = ""
    if effective_msg:
        note_html = (
            f"<blockquote style=\"margin: 16px 0; padding: 12px 16px; background: #F6F1E9; "
            f"border-left: 3px solid #C18B58; font-style: italic; color: #343434;\">"
            f"{escape(effective_msg)}</blockquote>"
        )
    kinship_html = f"<p><strong>Kinship Relation:</strong> {escape(kinship_display)}</p>" if kinship_display else ""

    html_body = (
        f"<div style=\"font-family: Arial, sans-serif; color: #2B2B2B; max-width: 540px; margin: 0 auto; padding: 24px;\">"
        f"<h2 style=\"margin-top: 0; color: #2B2B2B;\">You're invited to {safe_family}</h2>"
        f"<p>Hello {safe_greeting},</p>"
        f"<p><strong>{safe_inviter}</strong> has invited you to join the <strong>{safe_family}</strong> "
        f"family workspace on KinKeep with the role <strong>{safe_role}</strong>.</p>"
        f"{kinship_html}"
        f"{note_html}"
        f"<p style=\"margin: 24px 0;\">"
        f"<a href=\"{safe_link}\" style=\"display: inline-block; padding: 12px 24px; background: #C18B58; "
        f"color: #FFFFFF; text-decoration: none; border-radius: 6px; font-weight: 600;\">View & Accept Invitation</a>"
        f"</p>"
        f"<p style=\"font-size: 12px; color: #7A7A7A;\">If the button does not open, copy this link: {safe_link}</p>"
        f"<p style=\"font-size: 12px; color: #7A7A7A;\">This invitation expires in 7 days.</p>"
        f"</div>"
    )

    _deliver_email(invitation.email, subject, text_body, html_body)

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

    from apps.families.legacy_services import attach_invited_user_to_pending_nomination
    attach_invited_user_to_pending_nomination(invitation=invitation, user=user)

    from apps.messaging.services import sync_user_to_default_chat_group
    sync_user_to_default_chat_group(invitation.family, user, added_by=invitation.invited_by)

    from apps.notifications.models import Notification
    from apps.notifications.services import notify_family_members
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

    return membership
