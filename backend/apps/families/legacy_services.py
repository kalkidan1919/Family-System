from django.db import transaction
from django.db.models import Max
from django.utils import timezone
from apps.audit.models import AuditLog
from apps.audit.services import log_audit_event
from apps.families.models import (
    Family, FamilyRole, FamilyMembership,
    FamilyStewardshipRecord, StewardshipNomination, SuccessionActivationRequest,
    FamilyBranch, FamilyBranchAdmin,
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
    """Nominates an active member of the Family Space as next-generation Family Legacy Steward."""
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

    # Prevent multiple conflicting active pending nominations
    if not is_backup:
        existing_pending = StewardshipNomination.objects.filter(
            family=family,
            is_backup=False,
            status=StewardshipNomination.NominationStatus.PENDING,
        ).exists()
        if existing_pending:
            raise ValueError("A primary successor nomination is already awaiting a response. Wait for acceptance or revoke it first.")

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
    next_generation = max_gen + 1

    nomination = StewardshipNomination.objects.create(
        family=family,
        nominator=nominator,
        nominee=nominee,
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
        },
        request=request,
    )

    return nomination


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
    ).select_related('nominator', 'nominee').first()

    if not nomination:
        raise ValueError("Pending stewardship nomination not found.")

    if nomination.nominee_id != user.id:
        raise PermissionError("Only the nominated relative can accept or decline this nomination.")

    now = timezone.now()
    nomination.responded_at = now

    if not accept:
        nomination.status = StewardshipNomination.NominationStatus.DECLINED
        nomination.save(update_fields=['status', 'responded_at'])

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
    nomination.save(update_fields=['status', 'accepted_at', 'responded_at'])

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

    log_audit_event(
        action=AuditLog.ActionCategory.STEWARDSHIP_REVOKED,
        target_type='Family',
        target_id=str(family.id),
        target_label=family.name,
        actor=actor,
        details={'nomination_id': str(nomination.id), 'nominee_email': nomination.nominee.email},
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


@transaction.atomic
def request_or_activate_succession(
    *,
    family: Family,
    nomination_id: str,
    actor,
    reason: str,
    verification_note: str = '',
    request=None,
) -> tuple[SuccessionActivationRequest, bool]:
    """
    Executes immediate succession when initiated voluntarily by the current steward,
    or creates a pending verification request requiring corroboration for absence/passing claims.
    Returns (SuccessionActivationRequest, activated_immediately: bool).
    """
    ensure_founder_stewardship_initialized(family)
    nomination = StewardshipNomination.objects.filter(
        id=nomination_id,
        family=family,
        status=StewardshipNomination.NominationStatus.ACCEPTED,
    ).select_related('nominee', 'nominator').first()

    if not nomination:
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

    if not (verification_note or '').strip():
        raise ValueError("Please provide a verification explanation before submitting a continuity request.")

    already_pending = SuccessionActivationRequest.objects.filter(
        family=family,
        nomination=nomination,
        status=SuccessionActivationRequest.RequestStatus.PENDING_VERIFICATION,
    ).exists()
    if already_pending:
        raise ValueError("A continuity succession request is already pending verification.")

    req = SuccessionActivationRequest.objects.create(
        family=family,
        nomination=nomination,
        requested_by=actor,
        reason=reason,
        verification_note=verification_note.strip(),
        status=SuccessionActivationRequest.RequestStatus.PENDING_VERIFICATION,
    )

    # Notify current steward and other family admins/members for verification/corroboration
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
            title="Succession Continuity Verification Required",
            description=(
                f"{actor.full_name} requested continuity succession ({req.get_reason_display()}) "
                f"for {family.name}. Review and corroborate or object in Family Legacy."
            ),
            action_url=f"/{family.slug}/legacy",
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
        },
        request=request,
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

    # Corroboration check: if another admin/steward exists outside steward/requester, require admin/steward;
    # otherwise allow another active family member to corroborate continuity cleanly.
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
def create_family_branch(*, family: Family, actor, name: str, description: str = '', request=None) -> FamilyBranch:
    clean_name = (name or '').strip()
    if not clean_name:
        raise ValueError("Branch name is required.")
    if FamilyBranch.objects.filter(family=family, name__iexact=clean_name).exists():
        raise ValueError("A branch with this name already exists in this Family Space.")

    branch = FamilyBranch.objects.create(
        family=family,
        name=clean_name,
        description=(description or '').strip(),
        created_by=actor,
    )
    log_audit_event(
        action=AuditLog.ActionCategory.BRANCH_CREATED,
        target_type='FamilyBranch',
        target_id=str(branch.id),
        target_label=branch.name,
        actor=actor,
        details={'family_id': str(family.id)},
        request=request,
    )
    return branch


@transaction.atomic
def assign_branch_admin(*, family: Family, branch_id: str, membership_id: str, actor, request=None) -> FamilyBranchAdmin:
    ensure_system_roles_exist()
    branch = FamilyBranch.objects.filter(id=branch_id, family=family).first()
    if not branch:
        raise ValueError("Family branch not found.")

    membership = FamilyMembership.objects.filter(
        id=membership_id,
        family=family,
        status=FamilyMembership.MembershipStatus.ACTIVE,
    ).select_related('user', 'role').first()
    if not membership:
        raise ValueError("Target member not found in this Family Space.")

    if membership.role.code not in (
        FamilyRole.SystemRole.OWNER,
        FamilyRole.SystemRole.LEGACY_STEWARD,
        FamilyRole.SystemRole.ADMIN,
        FamilyRole.SystemRole.BRANCH_ADMIN,
    ):
        branch_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.BRANCH_ADMIN)
        membership.role = branch_role
        membership.save(update_fields=['role'])

    assignment, _ = FamilyBranchAdmin.objects.get_or_create(
        branch=branch,
        membership=membership,
        defaults={'assigned_by': actor},
    )

    log_audit_event(
        action=AuditLog.ActionCategory.BRANCH_ADMIN_ASSIGNED,
        target_type='FamilyBranch',
        target_id=str(branch.id),
        target_label=branch.name,
        actor=actor,
        details={'assigned_member': membership.user.email, 'family_id': str(family.id)},
        request=request,
    )
    return assignment


@transaction.atomic
def update_family_branch(
    *,
    family: Family,
    branch_id: str,
    actor_membership: FamilyMembership,
    name: str | None = None,
    description: str | None = None,
) -> FamilyBranch:
    branch = FamilyBranch.objects.filter(id=branch_id, family=family).first()
    if not branch:
        raise ValueError("Family branch not found.")

    is_full_admin = actor_membership.role.code in {
        FamilyRole.SystemRole.OWNER,
        FamilyRole.SystemRole.LEGACY_STEWARD,
        FamilyRole.SystemRole.ADMIN,
    }
    is_assigned_branch_admin = FamilyBranchAdmin.objects.filter(
        branch=branch,
        membership=actor_membership,
    ).exists()

    if not (is_full_admin or is_assigned_branch_admin):
        raise PermissionError("You only have permission to manage branches specifically assigned to you.")

    if name is not None and name.strip():
        branch.name = name.strip()
    if description is not None:
        branch.description = description.strip()
    branch.save()
    return branch
