from django.db import transaction
from django.db.models import Max
from django.utils import timezone
from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import log_audit_event
from apps.families.models import (
    Family, FamilyInvitation, FamilyRole, FamilyMembership,
    FamilyStewardshipRecord, StewardshipNomination, SuccessionActivationRequest,
)
from apps.families.permissions import STEWARD_ROLE_CODES, is_steward_equivalent
from apps.families.services import ensure_system_roles_exist
from apps.notifications.models import Notification
from apps.notifications.services import create_notification


def ensure_founder_stewardship_initialized(family: Family) -> FamilyStewardshipRecord:
    """
    Ensures the Family Space records its Original Founder as Generation 1 Steward
    and sets current_steward if unset (backfilling legacy workspaces safely).
    """
    ensure_system_roles_exist()
    if not family.current_steward_id:
        family.current_steward = family.created_by
        family.save(update_fields=['current_steward'])

    founder_record = FamilyStewardshipRecord.objects.filter(
        family=family, is_original_founder=True
    ).first()
    if not founder_record:
        founder_record = FamilyStewardshipRecord.objects.create(
            family=family,
            steward=family.created_by,
            generation_number=1,
            role_title='Original Founder & Generation 1 Steward',
            status=FamilyStewardshipRecord.StewardshipStatus.ACTIVE,
            is_original_founder=True,
            activated_at=family.created_at,
            notes='Established the Family Space.',
        )
    return founder_record


def _validate_primary_nomination_slots(family: Family, nominator: User, is_backup: bool) -> int:
    """Validates non-conflicting primary nominations and computes next generation number."""
    if not is_backup:
        existing_pending = StewardshipNomination.objects.filter(
            family=family,
            is_backup=False,
            status=StewardshipNomination.NominationStatus.PENDING,
        ).exists()
        if existing_pending:
            raise ValueError(
                "A primary successor nomination is already awaiting a response. "
                "Wait for acceptance or revoke it first."
            )

        nominator_already_nominated = StewardshipNomination.objects.filter(
            family=family,
            nominator=nominator,
            is_backup=False,
            status__in=[
                StewardshipNomination.NominationStatus.PENDING,
                StewardshipNomination.NominationStatus.ACCEPTED,
            ],
        ).exists()
        if nominator_already_nominated:
            raise ValueError("You have already designated a primary next-generation successor.")

    max_gen = FamilyStewardshipRecord.objects.filter(family=family).aggregate(
        m=Max('generation_number')
    )['m'] or 1
    return max_gen + 1


@transaction.atomic
def nominate_successor(
    *,
    family: Family,
    nominator_membership: FamilyMembership,
    nominee_membership_id: str,
    kinship_relation: str = 'Child',
    message: str = '',
    is_backup: bool = False,
    request=None,
) -> StewardshipNomination:
    """Option A: Nominates an active member of the Family Space from Family Legacy."""
    ensure_founder_stewardship_initialized(family)
    if not is_steward_equivalent(nominator_membership):
        raise PermissionError("Only the Family Owner or an accepted Family Legacy Steward can nominate a successor.")

    nominee_membership = FamilyMembership.objects.filter(
        id=nominee_membership_id,
        family=family,
        status=FamilyMembership.MembershipStatus.ACTIVE,
    ).select_related('user', 'role').first()

    if not nominee_membership:
        raise ValueError("Selected nominee is not an active member of this Family Space.")

    nominator = nominator_membership.user
    nominee = nominee_membership.user
    if nominee.id == nominator.id:
        raise ValueError("You cannot nominate yourself as your own successor.")

    if nominee_membership.role.code in STEWARD_ROLE_CODES:
        raise ValueError(f"{nominee.full_name} already holds Family Legacy Steward privileges.")

    next_generation = _validate_primary_nomination_slots(family, nominator, is_backup)

    nomination = StewardshipNomination.objects.create(
        family=family,
        nominator=nominator,
        nominee=nominee,
        nominee_email=nominee.email,
        nominee_name=nominee.full_name,
        generation_number=next_generation,
        is_backup=is_backup,
        kinship_relation=(kinship_relation or 'Child').strip(),
        message=(message or '').strip(),
        status=StewardshipNomination.NominationStatus.PENDING,
    )

    create_notification(
        family=family,
        recipient=nominee,
        actor=nominator,
        category=Notification.Category.LEGACY_NOMINATION,
        title=f"Nominated as Generation {next_generation} Family Legacy Steward",
        description=(
            f"{nominator.full_name} nominated you to serve as the Generation {next_generation} "
            f"Family Legacy Steward of {family.name}. Review and accept or decline in Family Legacy."
        ),
        action_url=f"/{family.slug}/legacy",
    )

    log_audit_event(
        action=AuditLog.ActionCategory.STEWARDSHIP_NOMINATED,
        target_type='Family',
        target_id=str(family.id),
        target_label=family.name,
        actor=nominator,
        details={
            'nomination_id': str(nomination.id),
            'nominee_email': nominee.email,
            'generation_number': next_generation,
            'kinship_relation': nomination.kinship_relation,
            'source': 'family_legacy',
        },
        request=request,
    )

    return nomination


@transaction.atomic
def nominate_successor_from_invitation(
    *,
    family: Family,
    nominator_membership: FamilyMembership,
    invitation: FamilyInvitation,
    invitee_name: str = '',
    kinship_relation: str = 'Child',
    message: str = '',
    request=None,
) -> StewardshipNomination:
    """
    Option B: Creates a pending successor nomination attached to a member invitation.
    The invited person must accept the family invitation before accepting/declining the nomination.
    """
    ensure_founder_stewardship_initialized(family)
    if not is_steward_equivalent(nominator_membership):
        raise PermissionError("Only the Family Owner or an accepted Family Legacy Steward can nominate a successor.")

    nominator = nominator_membership.user
    normalized_email = (invitation.email or '').strip().lower()
    if normalized_email == nominator.email.strip().lower():
        raise ValueError("You cannot nominate yourself as your own successor.")

    next_generation = _validate_primary_nomination_slots(family, nominator, is_backup=False)
    existing_user = User.objects.filter(email__iexact=normalized_email, deleted_at__isnull=True).first()

    nomination = StewardshipNomination.objects.create(
        family=family,
        nominator=nominator,
        nominee=existing_user,
        invitation=invitation,
        nominee_email=normalized_email,
        nominee_name=(invitee_name or (existing_user.full_name if existing_user else '')).strip(),
        generation_number=next_generation,
        is_backup=False,
        kinship_relation=(kinship_relation or 'Child').strip(),
        message=(message or '').strip(),
        status=StewardshipNomination.NominationStatus.PENDING,
    )

    log_audit_event(
        action=AuditLog.ActionCategory.STEWARDSHIP_NOMINATED,
        target_type='Family',
        target_id=str(family.id),
        target_label=family.name,
        actor=nominator,
        details={
            'nomination_id': str(nomination.id),
            'nominee_email': normalized_email,
            'invitation_id': str(invitation.id),
            'generation_number': next_generation,
            'source': 'member_invitation',
        },
        request=request,
    )
    return nomination


@transaction.atomic
def attach_invited_user_to_pending_nomination(*, invitation: FamilyInvitation, user: User) -> None:
    """
    Links a newly joined/registered user to any pending steward nomination created during invitation
    and dispatches their in-app notification to review and accept/decline.
    """
    nomination = StewardshipNomination.objects.filter(
        family=invitation.family,
        invitation=invitation,
        status=StewardshipNomination.NominationStatus.PENDING,
    ).select_related('nominator').first()

    if not nomination:
        return

    nomination.nominee = user
    if not nomination.nominee_name:
        nomination.nominee_name = user.full_name
    nomination.save(update_fields=['nominee', 'nominee_name'])

    create_notification(
        family=invitation.family,
        recipient=user,
        actor=nomination.nominator,
        category=Notification.Category.LEGACY_NOMINATION,
        title=f"Nominated as Generation {nomination.generation_number} Family Legacy Steward",
        description=(
            f"{nomination.nominator.full_name} nominated you as the next-generation Family Legacy Steward "
            f"for {invitation.family.name}. Open Family Legacy to accept or decline."
        ),
        action_url=f"/{invitation.family.slug}/legacy",
    )


def cancel_pending_nomination_for_invitation(
    invitation: FamilyInvitation,
    *,
    status_value: str = StewardshipNomination.NominationStatus.REVOKED,
) -> None:
    """Revokes or declines any linked pending nomination if its family invitation is revoked or declined."""
    StewardshipNomination.objects.filter(
        invitation=invitation,
        status=StewardshipNomination.NominationStatus.PENDING,
    ).update(status=status_value, responded_at=timezone.now())


@transaction.atomic
def respond_to_nomination(
    *,
    family: Family,
    nomination_id: str,
    user,
    accept: bool,
    request=None,
) -> StewardshipNomination:
    """Allows the designated nominee to explicitly accept or decline stewardship."""
    ensure_founder_stewardship_initialized(family)
    nomination = StewardshipNomination.objects.filter(
        id=nomination_id,
        family=family,
        status=StewardshipNomination.NominationStatus.PENDING,
    ).select_related('nominator', 'nominee', 'invitation').first()

    if not nomination:
        raise ValueError("Pending stewardship nomination not found.")

    if nomination.invitation_id and nomination.invitation.status != FamilyInvitation.InvitationStatus.ACCEPTED:
        raise ValueError("Please accept the family invitation before responding to this steward nomination.")

    is_nominee = (nomination.nominee_id == user.id) or (
        nomination.nominee_id is None
        and nomination.nominee_email.strip().lower() == (user.email or '').strip().lower()
    )
    if not is_nominee:
        raise PermissionError("Only the nominated relative can accept or decline this nomination.")

    if not nomination.nominee_id:
        nomination.nominee = user

    now = timezone.now()
    nomination.responded_at = now

    if not accept:
        nomination.status = StewardshipNomination.NominationStatus.DECLINED
        nomination.save(update_fields=['nominee', 'status', 'responded_at'])

        create_notification(
            family=family,
            recipient=nomination.nominator,
            actor=user,
            category=Notification.Category.LEGACY_NOMINATION,
            title="Stewardship Nomination Declined",
            description=f"{user.full_name} declined the Generation {nomination.generation_number} steward nomination for {family.name}.",
            action_url=f"/{family.slug}/legacy",
        )
        log_audit_event(
            action=AuditLog.ActionCategory.STEWARDSHIP_DECLINED,
            target_type='Family',
            target_id=str(family.id),
            target_label=family.name,
            actor=user,
            details={'nomination_id': str(nomination.id), 'generation_number': nomination.generation_number},
            request=request,
        )
        return nomination

    # Explicit acceptance: grant FAMILY_LEGACY_STEWARD role without removing nominator privileges
    membership = FamilyMembership.objects.filter(
        family=family,
        user=user,
        status=FamilyMembership.MembershipStatus.ACTIVE,
    ).first()
    if not membership:
        raise ValueError("Your active membership in this Family Space is required to accept.")

    steward_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.LEGACY_STEWARD)
    membership.role = steward_role
    membership.save(update_fields=['role'])

    nomination.status = StewardshipNomination.NominationStatus.ACCEPTED
    nomination.accepted_at = now
    nomination.save(update_fields=['nominee', 'status', 'accepted_at', 'responded_at'])

    FamilyStewardshipRecord.objects.create(
        family=family,
        steward=user,
        generation_number=nomination.generation_number,
        role_title=f"Generation {nomination.generation_number} Legacy Steward",
        status=FamilyStewardshipRecord.StewardshipStatus.ACCEPTED_SUCCESSOR,
        is_original_founder=False,
        nominated_by=nomination.nominator,
        nominated_at=nomination.created_at,
        accepted_at=now,
        notes=f"Kinship: {nomination.kinship_relation}" if nomination.kinship_relation else '',
    )

    create_notification(
        family=family,
        recipient=nomination.nominator,
        actor=user,
        category=Notification.Category.LEGACY_NOMINATION,
        title="Stewardship Nomination Accepted",
        description=(
            f"{user.full_name} accepted the Generation {nomination.generation_number} "
            f"Family Legacy Steward nomination for {family.name}."
        ),
        action_url=f"/{family.slug}/legacy",
    )

    log_audit_event(
        action=AuditLog.ActionCategory.STEWARDSHIP_ACCEPTED,
        target_type='Family',
        target_id=str(family.id),
        target_label=family.name,
        actor=user,
        details={
            'nomination_id': str(nomination.id),
            'generation_number': nomination.generation_number,
            'role_granted': FamilyRole.SystemRole.LEGACY_STEWARD,
        },
        request=request,
    )
    return nomination


@transaction.atomic
def revoke_nomination(*, family: Family, nomination_id: str, actor, request=None) -> StewardshipNomination:
    nomination = StewardshipNomination.objects.filter(
        id=nomination_id,
        family=family,
        status=StewardshipNomination.NominationStatus.PENDING,
    ).select_related('nominee').first()
    if not nomination:
        raise ValueError("Pending nomination not found.")

    nomination.status = StewardshipNomination.NominationStatus.REVOKED
    nomination.responded_at = timezone.now()
    nomination.save(update_fields=['status', 'responded_at'])

    if nomination.nominee:
        create_notification(
            family=family,
            recipient=nomination.nominee,
            actor=actor,
            category=Notification.Category.LEGACY_NOMINATION,
            title="Stewardship Nomination Revoked",
            description=f"{actor.full_name} revoked the pending Generation {nomination.generation_number} steward nomination for {family.name}.",
            action_url=f"/{family.slug}/legacy",
        )

    log_audit_event(
        action=AuditLog.ActionCategory.STEWARDSHIP_REVOKED,
        target_type='Family',
        target_id=str(family.id),
        target_label=family.name,
        actor=actor,
        details={
            'nomination_id': str(nomination.id),
            'nominee_email': nomination.nominee.email if nomination.nominee else nomination.nominee_email,
        },
        request=request,
    )
    return nomination


@transaction.atomic
def _finalize_succession_activation(
    *,
    family: Family,
    nomination: StewardshipNomination,
    actor,
    succession_req: SuccessionActivationRequest | None = None,
    request=None,
) -> Family:
    now = timezone.now()

    # Preserve all historical stewards (never overwrite/delete earlier records)
    FamilyStewardshipRecord.objects.filter(
        family=family,
        status=FamilyStewardshipRecord.StewardshipStatus.ACTIVE,
    ).update(
        status=FamilyStewardshipRecord.StewardshipStatus.HISTORICAL,
        ended_at=now,
    )

    successor_record = FamilyStewardshipRecord.objects.filter(
        family=family,
        steward=nomination.nominee,
        generation_number=nomination.generation_number,
    ).first()
    if successor_record:
        successor_record.status = FamilyStewardshipRecord.StewardshipStatus.ACTIVE
        successor_record.activated_at = now
        successor_record.save(update_fields=['status', 'activated_at'])
    else:
        FamilyStewardshipRecord.objects.create(
            family=family,
            steward=nomination.nominee,
            generation_number=nomination.generation_number,
            role_title=f"Generation {nomination.generation_number} Legacy Steward",
            status=FamilyStewardshipRecord.StewardshipStatus.ACTIVE,
            is_original_founder=False,
            nominated_by=nomination.nominator,
            nominated_at=nomination.created_at,
            accepted_at=nomination.accepted_at or now,
            activated_at=now,
        )

    # Guarantee activated successor retains full creator-equivalent role
    steward_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.LEGACY_STEWARD)
    FamilyMembership.objects.filter(
        family=family,
        user=nomination.nominee,
        status=FamilyMembership.MembershipStatus.ACTIVE,
    ).update(role=steward_role)

    previous_steward_email = family.current_steward.email if family.current_steward else family.created_by.email
    family.current_steward = nomination.nominee
    family.save(update_fields=['current_steward'])

    nomination.status = StewardshipNomination.NominationStatus.SUCCEEDED
    nomination.save(update_fields=['status'])

    if succession_req:
        succession_req.status = SuccessionActivationRequest.RequestStatus.ACTIVATED
        succession_req.activated_at = now
        succession_req.save(update_fields=['status', 'activated_at'])

    log_audit_event(
        action=AuditLog.ActionCategory.SUCCESSION_ACTIVATED,
        target_type='Family',
        target_id=str(family.id),
        target_label=family.name,
        actor=actor,
        details={
            'nomination_id': str(nomination.id),
            'previous_steward': previous_steward_email,
            'new_steward': nomination.nominee.email,
            'generation_number': nomination.generation_number,
            'original_founder': family.created_by.email,
        },
        request=request,
    )
    return family


SENSITIVE_CONTINUITY_REASONS = {
    SuccessionActivationRequest.Reason.INCAPACITATED,
    SuccessionActivationRequest.Reason.DECEASED,
}


@transaction.atomic
def request_or_activate_succession(
    *,
    family: Family,
    nomination_id: str,
    actor,
    reason: str,
    verification_note: str = '',
    supporting_evidence: str = '',
    evidence_reference: str = '',
    request_platform_review=None,
    request=None,
) -> tuple[SuccessionActivationRequest, bool]:
    """
    Executes immediate voluntary succession when initiated by the current steward,
    supports independent unavailable-steward continuity activation for the accepted successor
    (with optional platform admin review), and enforces supporting evidence plus non-automatic
    verification safeguards for sensitive incapacity/death claims without requiring a minimum
    number of family members or third-member corroboration.
    Returns (SuccessionActivationRequest, activated_immediately: bool).
    """
    ensure_founder_stewardship_initialized(family)
    nomination = StewardshipNomination.objects.filter(
        id=nomination_id,
        family=family,
        status=StewardshipNomination.NominationStatus.ACCEPTED,
    ).select_related('nominee', 'nominator').first()

    if not nomination or not nomination.nominee:
        raise ValueError("Accepted successor nomination not found.")

    current_steward = family.current_steward or family.created_by
    is_current_steward = (actor.id == current_steward.id) or (actor.id == family.created_by_id)

    if reason == SuccessionActivationRequest.Reason.VOLUNTARY:
        if not is_current_steward:
            raise PermissionError("Only the current Family Legacy Steward can initiate a voluntary leadership handover.")
        req = SuccessionActivationRequest.objects.create(
            family=family,
            nomination=nomination,
            requested_by=actor,
            reason=reason,
            verification_note=verification_note or "Voluntary transfer by current steward.",
            corroborated_by=actor,
            corroborated_at=timezone.now(),
        )
        _finalize_succession_activation(
            family=family, nomination=nomination, actor=actor, succession_req=req, request=request
        )
        return req, True

    # Non-voluntary continuity claim (UNAVAILABLE / INCAPACITATED / DECEASED)
    if nomination.nominee_id != actor.id:
        raise PermissionError("Only the accepted successor can submit a continuity succession request.")

    clean_note = (verification_note or '').strip()
    if not clean_note:
        raise ValueError("Please provide a verification explanation before submitting a continuity request.")

    clean_evidence = (supporting_evidence or '').strip()
    clean_reference = (evidence_reference or '').strip()
    is_sensitive = reason in SENSITIVE_CONTINUITY_REASONS

    if is_sensitive and not (clean_evidence or clean_reference):
        raise ValueError(
            "Sensitive incapacity or passing claims require supporting evidence "
            "(for example: document reference, official notice details, or medical/family verification details)."
        )

    already_pending = SuccessionActivationRequest.objects.filter(
        family=family,
        nomination=nomination,
        status=SuccessionActivationRequest.RequestStatus.PENDING_VERIFICATION,
    ).exists()
    if already_pending:
        raise ValueError("A continuity succession request is already pending verification.")

    if request_platform_review is None:
        platform_review_requested = is_sensitive
    else:
        platform_review_requested = bool(request_platform_review)

    # Sensitive claims (INCAPACITATED / DECEASED) must never auto-approve without review.
    requires_review_gate = is_sensitive or platform_review_requested

    req = SuccessionActivationRequest.objects.create(
        family=family,
        nomination=nomination,
        requested_by=actor,
        reason=reason,
        verification_note=clean_note,
        supporting_evidence=clean_evidence,
        evidence_reference=clean_reference,
        request_platform_review=platform_review_requested,
        status=SuccessionActivationRequest.RequestStatus.PENDING_VERIFICATION,
    )

    log_audit_event(
        action=AuditLog.ActionCategory.SUCCESSION_REQUESTED,
        target_type='Family',
        target_id=str(family.id),
        target_label=family.name,
        actor=actor,
        details={
            'request_id': str(req.id),
            'reason': reason,
            'nominee': nomination.nominee.email,
            'has_supporting_evidence': bool(clean_evidence or clean_reference),
            'request_platform_review': platform_review_requested,
        },
        request=request,
    )

    if not requires_review_gate:
        # Independent UNAVAILABLE continuity (works even in a 2-member family):
        # Alert current steward in audit & notifications, then activate cleanly.
        if current_steward.id != actor.id:
            create_notification(
                family=family,
                recipient=current_steward,
                actor=actor,
                category=Notification.Category.LEGACY_SUCCESSION,
                title="Continuity Succession Activated",
                description=(
                    f"{actor.full_name} activated Generation {nomination.generation_number} continuity succession "
                    f"({req.get_reason_display()}) for {family.name}. Explanation: {clean_note}"
                ),
                action_url=f"/{family.slug}/legacy",
            )
        _finalize_succession_activation(
            family=family,
            nomination=nomination,
            actor=actor,
            succession_req=req,
            request=request,
        )
        return req, True

    # Notify current steward and any other active members (optional oversight; never mandatory for 2-member families)
    reviewers = FamilyMembership.objects.filter(
        family=family,
        status=FamilyMembership.MembershipStatus.ACTIVE,
    ).exclude(user=actor).select_related('user')
    for m in reviewers:
        create_notification(
            family=family,
            recipient=m.user,
            actor=actor,
            category=Notification.Category.LEGACY_SUCCESSION,
            title="Succession Continuity Verification Pending",
            description=(
                f"{actor.full_name} submitted a continuity succession claim ({req.get_reason_display()}) "
                f"for {family.name}."
            ),
            action_url=f"/{family.slug}/legacy",
        )

    return req, False


@transaction.atomic
def corroborate_succession_request(
    *,
    family: Family,
    request_id: str,
    actor,
    approve: bool = True,
    request=None,
) -> SuccessionActivationRequest:
    ensure_founder_stewardship_initialized(family)
    req = SuccessionActivationRequest.objects.filter(
        id=request_id,
        family=family,
        status=SuccessionActivationRequest.RequestStatus.PENDING_VERIFICATION,
    ).select_related('nomination', 'nomination__nominee', 'requested_by').first()

    if not req:
        raise ValueError("Pending succession verification request not found.")

    if req.requested_by_id == actor.id:
        raise PermissionError("You cannot self-verify your own continuity succession claim.")

    actor_membership = FamilyMembership.objects.filter(
        family=family,
        user=actor,
        status=FamilyMembership.MembershipStatus.ACTIVE,
    ).select_related('role').first()
    if not actor_membership:
        raise PermissionError("Only an active family member can verify or reject a succession request.")

    current_steward = family.current_steward or family.created_by
    if not approve:
        if actor.id != current_steward.id and actor_membership.role.code not in {
            FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.ADMIN, FamilyRole.SystemRole.LEGACY_STEWARD
        }:
            raise PermissionError("Only the current steward or an administrator can cancel a continuity request.")
        req.status = SuccessionActivationRequest.RequestStatus.CANCELLED
        req.corroborated_by = actor
        req.corroborated_at = timezone.now()
        req.save(update_fields=['status', 'corroborated_by', 'corroborated_at'])
        log_audit_event(
            action=AuditLog.ActionCategory.SUCCESSION_CONFIRMED,
            target_type='Family',
            target_id=str(family.id),
            target_label=family.name,
            actor=actor,
            details={'request_id': str(req.id), 'decision': 'cancelled'},
            request=request,
        )
        return req

    other_admins_exist = FamilyMembership.objects.filter(
        family=family,
        status=FamilyMembership.MembershipStatus.ACTIVE,
        role__code__in=[
            FamilyRole.SystemRole.OWNER,
            FamilyRole.SystemRole.LEGACY_STEWARD,
            FamilyRole.SystemRole.ADMIN,
        ],
    ).exclude(user_id__in=[req.requested_by_id, current_steward.id]).exists()

    if other_admins_exist and actor.id != current_steward.id and actor_membership.role.code not in {
        FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.LEGACY_STEWARD, FamilyRole.SystemRole.ADMIN
    }:
        raise PermissionError("A family administrator or steward must corroborate this continuity request.")

    now = timezone.now()
    req.corroborated_by = actor
    req.corroborated_at = now
    req.save(update_fields=['corroborated_by', 'corroborated_at'])

    log_audit_event(
        action=AuditLog.ActionCategory.SUCCESSION_CONFIRMED,
        target_type='Family',
        target_id=str(family.id),
        target_label=family.name,
        actor=actor,
        details={'request_id': str(req.id), 'decision': 'confirmed'},
        request=request,
    )

    _finalize_succession_activation(
        family=family,
        nomination=req.nomination,
        actor=actor,
        succession_req=req,
        request=request,
    )
    return req


@transaction.atomic
def platform_admin_review_succession_request(
    *,
    request_id: str,
    actor,
    approve: bool = True,
    review_note: str = '',
    request=None,
) -> SuccessionActivationRequest:
    """
    Allows a Platform Super Administrator (is_staff / is_superuser) to review supporting
    evidence on a pending continuity succession claim and approve or reject it.
    Enables 2-member families (Founder + Successor) to resolve death/incapacity claims
    safely without requiring additional registered family members.
    """
    if not (getattr(actor, 'is_staff', False) or getattr(actor, 'is_superuser', False)):
        raise PermissionError("Platform Administrator authorization required to review succession claims.")

    req = SuccessionActivationRequest.objects.filter(
        id=request_id,
        status=SuccessionActivationRequest.RequestStatus.PENDING_VERIFICATION,
    ).select_related('family', 'nomination', 'nomination__nominee', 'requested_by').first()

    if not req:
        raise ValueError("Pending succession verification request not found.")

    ensure_founder_stewardship_initialized(req.family)
    now = timezone.now()
    req.reviewed_by_platform_admin = True
    req.review_decision_note = (review_note or '').strip()
    req.corroborated_by = actor
    req.corroborated_at = now

    if not approve:
        req.status = SuccessionActivationRequest.RequestStatus.CANCELLED
        req.save(update_fields=[
            'status', 'reviewed_by_platform_admin', 'review_decision_note', 'corroborated_by', 'corroborated_at'
        ])
        create_notification(
            family=req.family,
            recipient=req.requested_by,
            actor=actor,
            category=Notification.Category.LEGACY_SUCCESSION,
            title="Succession Continuity Request Declined",
            description=(
                f"A KinKeep Platform Administrator declined the {req.get_reason_display()} continuity claim "
                f"for {req.family.name}."
                + (f" Note: {req.review_decision_note}" if req.review_decision_note else "")
            ),
            action_url=f"/{req.family.slug}/legacy",
        )
        log_audit_event(
            action=AuditLog.ActionCategory.SUCCESSION_CONFIRMED,
            target_type='Family',
            target_id=str(req.family.id),
            target_label=req.family.name,
            actor=actor,
            details={
                'request_id': str(req.id),
                'decision': 'rejected_by_platform_admin',
                'review_note': req.review_decision_note,
            },
            request=request,
        )
        return req

    req.save(update_fields=[
        'reviewed_by_platform_admin', 'review_decision_note', 'corroborated_by', 'corroborated_at'
    ])
    log_audit_event(
        action=AuditLog.ActionCategory.SUCCESSION_CONFIRMED,
        target_type='Family',
        target_id=str(req.family.id),
        target_label=req.family.name,
        actor=actor,
        details={
            'request_id': str(req.id),
            'decision': 'approved_by_platform_admin',
            'review_note': req.review_decision_note,
        },
        request=request,
    )
    _finalize_succession_activation(
        family=req.family,
        nomination=req.nomination,
        actor=actor,
        succession_req=req,
        request=request,
    )
    create_notification(
        family=req.family,
        recipient=req.nomination.nominee,
        actor=actor,
        category=Notification.Category.LEGACY_SUCCESSION,
        title="Succession Claim Approved & Activated",
        description=(
            f"Your Generation {req.nomination.generation_number} continuity succession claim for "
            f"{req.family.name} has been verified and activated."
        ),
        action_url=f"/{req.family.slug}/legacy",
    )
    return req
