from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.models import AuditLog
from apps.audit.services import log_audit_event
from apps.common.responses import success_response
from apps.families.models import Family, FamilyMembership, FamilyRole
from apps.families.permissions import IsFamilyAdmin, IsFamilyMember, STEWARD_ROLE_CODES
from apps.genealogy.models import CrossSpacePersonLink, Person
from apps.notifications.models import Notification
from apps.notifications.services import create_notification

CROSS_SPACE_MANAGER_ROLES = STEWARD_ROLE_CODES | {FamilyRole.SystemRole.ADMIN}


def _cross_space_linking_enabled(family: Family) -> bool:
    return bool((family.settings or {}).get('allow_cross_space_linking', False))


def _notify_space_managers(family: Family, actor, title: str, description: str):
    managers = FamilyMembership.objects.filter(
        family=family,
        status=FamilyMembership.MembershipStatus.ACTIVE,
        role__code__in=list(CROSS_SPACE_MANAGER_ROLES),
    ).exclude(user=actor).select_related('user')
    for m in managers:
        create_notification(
            family=family,
            recipient=m.user,
            actor=actor,
            category=Notification.Category.TREE,
            title=title,
            description=description,
            action_url=f"/{family.slug}/tree/proposals",
        )


def _serialize_minimal_person(person: Person) -> dict:
    """Returns strictly non-sensitive identity attributes (masking living minor birth years)."""
    import datetime as _dt
    byear = person.birth_year or (person.birth_date.year if person.birth_date else None)
    is_minor = bool(
        person.is_living
        and (
            person.privacy_level == Person.PrivacyLevel.RESTRICTED_MINORS
            or (byear is not None and (_dt.date.today().year - int(byear)) < 18)
        )
    )
    return {
        "id": str(person.id),
        "full_name": person.full_name,
        "gender": person.gender,
        "is_living": person.is_living,
        "birth_year": None if is_minor else byear,
    }


def _serialize_minimal_family(family: Family) -> dict:
    return {
        "id": str(family.id),
        "name": family.name,
        "slug": family.slug,
        "allow_cross_space_linking": _cross_space_linking_enabled(family),
    }


def serialize_cross_space_link(link: CrossSpacePersonLink, viewer_family: Family = None, viewer_membership: FamilyMembership = None) -> dict:
    is_manager = bool(viewer_membership and viewer_membership.role.code in CROSS_SPACE_MANAGER_ROLES)
    viewer_side = None
    if viewer_family:
        if viewer_family.id == link.family_a_id:
            viewer_side = 'A'
        elif viewer_family.id == link.family_b_id:
            viewer_side = 'B'

    approved_a = link.approved_by_a_id is not None
    approved_b = link.approved_by_b_id is not None
    viewer_id = viewer_membership.user_id if viewer_membership else None

    if viewer_side == 'A':
        my_approved = approved_a
        other_approver_id = link.approved_by_b_id
    elif viewer_side == 'B':
        my_approved = approved_b
        other_approver_id = link.approved_by_a_id
    else:
        my_approved = False
        other_approver_id = None

    both_enabled = _cross_space_linking_enabled(link.family_a) and _cross_space_linking_enabled(link.family_b)
    can_approve = bool(
        link.status == CrossSpacePersonLink.LinkStatus.PENDING
        and is_manager
        and viewer_side in ('A', 'B')
        and not my_approved
        and other_approver_id != viewer_id
        and both_enabled
    )

    return {
        "id": str(link.id),
        "status": link.status,
        "canonical_pair_key": link.canonical_pair_key,
        "person_a": _serialize_minimal_person(link.person_a),
        "family_a": _serialize_minimal_family(link.family_a),
        "person_b": _serialize_minimal_person(link.person_b),
        "family_b": _serialize_minimal_family(link.family_b),
        "approved_a": approved_a,
        "approved_at_a": link.approved_at_a.isoformat() if link.approved_at_a else None,
        "approved_by_a_name": link.approved_by_a.full_name if link.approved_by_a else None,
        "approved_b": approved_b,
        "approved_at_b": link.approved_at_b.isoformat() if link.approved_at_b else None,
        "approved_by_b_name": link.approved_by_b.full_name if link.approved_by_b else None,
        "requested_by_name": link.requested_by.full_name if link.requested_by else None,
        "verification_note": link.verification_note,
        "viewer_side": viewer_side,
        "is_caller_manager": is_manager,
        "can_caller_approve": can_approve,
        "can_caller_reject": bool(link.status == CrossSpacePersonLink.LinkStatus.PENDING and is_manager and viewer_side),
        "can_caller_revoke": bool(link.status == CrossSpacePersonLink.LinkStatus.APPROVED and is_manager and viewer_side),
        "both_spaces_linking_enabled": both_enabled,
        "created_at": link.created_at.isoformat(),
        "updated_at": link.updated_at.isoformat(),
    }


def _error(code: str, message: str, http_status: int):
    return Response(
        {"success": False, "error": {"code": code, "message": message}},
        status=http_status,
    )


class NetworkIdentityLinkListCreateView(APIView):
    """
    POST /api/v1/network/identity-links/ : Request a CrossSpacePersonLink between two Person profiles
                                           in two different Family Spaces the user actively belongs to.
    GET  /api/v1/network/identity-links/ : Lists links involving spaces where caller is an active member.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user_family_ids = list(
            FamilyMembership.objects.filter(
                user=request.user, status=FamilyMembership.MembershipStatus.ACTIVE
            ).values_list('family_id', flat=True)
        )
        links = CrossSpacePersonLink.objects.filter(
            Q(family_a_id__in=user_family_ids) | Q(family_b_id__in=user_family_ids)
        ).select_related('person_a', 'family_a', 'person_b', 'family_b', 'requested_by', 'approved_by_a', 'approved_by_b')
        return success_response(data=[serialize_cross_space_link(lnk) for lnk in links])

    def post(self, request):
        person_a_id = request.data.get('person_a_id')
        person_b_id = request.data.get('person_b_id')
        verification_note = str(request.data.get('verification_note', '') or '').strip()

        if not person_a_id or not person_b_id:
            return _error("VALIDATION_ERROR", "Both person_a_id and person_b_id are required.", status.HTTP_400_BAD_REQUEST)

        if str(person_a_id) == str(person_b_id):
            return _error("VALIDATION_ERROR", "Cannot link a Person profile to itself.", status.HTTP_400_BAD_REQUEST)

        # Derive Person and Family strictly from PostgreSQL (never trust frontend-supplied family IDs)
        person_a = Person.objects.select_related('family').filter(id=person_a_id).first()
        person_b = Person.objects.select_related('family').filter(id=person_b_id).first()
        if not person_a or not person_b:
            return _error("NOT_FOUND", "One or both Person profiles could not be found.", status.HTTP_404_NOT_FOUND)

        family_a = person_a.family
        family_b = person_b.family

        if family_a.id == family_b.id:
            return _error(
                "SAME_FAMILY_DISALLOWED",
                "Cross-space identity links must connect Person profiles in different Family Spaces.",
                status.HTTP_400_BAD_REQUEST,
            )

        # Verify caller has ACTIVE membership in BOTH Family Spaces
        mem_a = FamilyMembership.objects.filter(
            family=family_a, user=request.user, status=FamilyMembership.MembershipStatus.ACTIVE
        ).select_related('role').first()
        mem_b = FamilyMembership.objects.filter(
            family=family_b, user=request.user, status=FamilyMembership.MembershipStatus.ACTIVE
        ).select_related('role').first()

        if not mem_a or not mem_b:
            return _error(
                "FORBIDDEN",
                "You must be an active member of both participating Family Spaces to request a cross-space identity link.",
                status.HTTP_403_FORBIDDEN,
            )

        from apps.families.permissions import has_family_permission, is_family_manager
        if not (
            (is_family_manager(mem_a) or has_family_permission(mem_a, 'tree.cross_space_link'))
            and (is_family_manager(mem_b) or has_family_permission(mem_b, 'tree.cross_space_link'))
        ):
            return _error(
                "FORBIDDEN",
                "You need cross-space link permissions in both Family Spaces to initiate an identity link.",
                status.HTTP_403_FORBIDDEN,
            )

        # Verify both spaces have opted in via allow_cross_space_linking
        if not _cross_space_linking_enabled(family_a) or not _cross_space_linking_enabled(family_b):
            return _error(
                "CROSS_SPACE_DISABLED",
                "Both Family Spaces must enable 'allow_cross_space_linking' in Workspace Settings before requesting an identity connection.",
                status.HTTP_403_FORBIDDEN,
            )

        pair_key = CrossSpacePersonLink.build_canonical_pair_key(person_a.id, person_b.id)
        if CrossSpacePersonLink.objects.filter(
            canonical_pair_key=pair_key,
            status__in=[CrossSpacePersonLink.LinkStatus.PENDING, CrossSpacePersonLink.LinkStatus.APPROVED],
        ).exists():
            return _error(
                "DUPLICATE_LINK",
                "A pending or approved cross-space identity link already exists between these two profiles.",
                status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            link = CrossSpacePersonLink.objects.create(
                person_a=person_a,
                family_a=family_a,
                person_b=person_b,
                family_b=family_b,
                canonical_pair_key=pair_key,
                status=CrossSpacePersonLink.LinkStatus.PENDING,
                requested_by=request.user,
                verification_note=verification_note,
            )

        msg = (
            f"{request.user.full_name} requested linking {person_a.full_name} ({family_a.name}) "
            f"with {person_b.full_name} ({family_b.name}). Both spaces must approve."
        )
        _notify_space_managers(family_a, request.user, "Cross-Space Identity Link Requested", msg)
        _notify_space_managers(family_b, request.user, "Cross-Space Identity Link Requested", msg)

        log_audit_event(
            action=AuditLog.ActionCategory.CROSS_SPACE_LINK_REQUESTED,
            target_type='CrossSpacePersonLink',
            target_id=str(link.id),
            target_label=f"{person_a.full_name} ({family_a.slug}) <-> {person_b.full_name} ({family_b.slug})",
            actor=request.user,
            details={
                'link_id': str(link.id),
                'family_a': family_a.slug,
                'person_a': str(person_a.id),
                'family_b': family_b.slug,
                'person_b': str(person_b.id),
            },
            request=request,
        )

        return success_response(
            data=serialize_cross_space_link(link),
            message="Cross-space identity connection request submitted. Verification is required from both Family Spaces.",
            status_code=status.HTTP_201_CREATED,
        )


class FamilyCrossSpaceLinkListView(APIView):
    """GET /api/v1/families/by-slug/<slug>/cross-space-links/"""
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        family = request.family
        links = CrossSpacePersonLink.objects.filter(
            Q(family_a=family) | Q(family_b=family)
        ).select_related(
            'person_a', 'family_a', 'person_b', 'family_b',
            'requested_by', 'approved_by_a', 'approved_by_b',
        )
        return success_response(
            data=[
                serialize_cross_space_link(lnk, viewer_family=family, viewer_membership=request.family_membership)
                for lnk in links
            ]
        )


class FamilyCrossSpaceLinkActionView(APIView):
    """
    POST /api/v1/families/by-slug/<slug>/cross-space-links/<link_id>/approve/
    POST /api/v1/families/by-slug/<slug>/cross-space-links/<link_id>/reject/
    POST /api/v1/families/by-slug/<slug>/cross-space-links/<link_id>/revoke/
    """
    permission_classes = [IsFamilyAdmin]

    def post(self, request, link_id, action, id=None, slug=None):
        family = request.family
        act = action.lower()
        if act not in {'approve', 'reject', 'revoke'}:
            return _error("BAD_REQUEST", "Invalid action. Use 'approve', 'reject', or 'revoke'.", status.HTTP_400_BAD_REQUEST)

        link = CrossSpacePersonLink.objects.select_related(
            'person_a', 'family_a', 'person_b', 'family_b',
            'requested_by', 'approved_by_a', 'approved_by_b',
        ).filter(
            Q(family_a=family) | Q(family_b=family),
            id=link_id,
        ).first()

        if not link:
            return _error("NOT_FOUND", "Cross-space identity link not found for this Family Space.", status.HTTP_404_NOT_FOUND)

        review_note = str(request.data.get('review_note', '') or '').strip()
        on_side_a = (link.family_a_id == family.id)
        other_family = link.family_b if on_side_a else link.family_a
        now = timezone.now()

        if act == 'approve':
            if link.status != CrossSpacePersonLink.LinkStatus.PENDING:
                return _error("INVALID_STATE", "Only pending cross-space links can be approved.", status.HTTP_400_BAD_REQUEST)

            if not _cross_space_linking_enabled(link.family_a) or not _cross_space_linking_enabled(link.family_b):
                return _error(
                    "CROSS_SPACE_DISABLED",
                    "Both Family Spaces must have 'allow_cross_space_linking' enabled to approve this link.",
                    status.HTTP_403_FORBIDDEN,
                )

            if on_side_a:
                if link.approved_by_a_id is not None:
                    return _error("ALREADY_APPROVED_SIDE", f"{link.family_a.name} has already approved this connection.", status.HTTP_400_BAD_REQUEST)
                if link.approved_by_b_id == request.user.id:
                    return _error(
                        "DISTINCT_APPROVER_REQUIRED",
                        "Two-sided verification requires a distinct authorized manager from this Family Space to approve the second side.",
                        status.HTTP_403_FORBIDDEN,
                    )
                link.approved_by_a = request.user
                link.approved_at_a = now
            else:
                if link.approved_by_b_id is not None:
                    return _error("ALREADY_APPROVED_SIDE", f"{link.family_b.name} has already approved this connection.", status.HTTP_400_BAD_REQUEST)
                if link.approved_by_a_id == request.user.id:
                    return _error(
                        "DISTINCT_APPROVER_REQUIRED",
                        "Two-sided verification requires a distinct authorized manager from this Family Space to approve the second side.",
                        status.HTTP_403_FORBIDDEN,
                    )
                link.approved_by_b = request.user
                link.approved_at_b = now

            if link.approved_by_a_id and link.approved_by_b_id:
                link.status = CrossSpacePersonLink.LinkStatus.APPROVED

            link.save(update_fields=['approved_by_a', 'approved_at_a', 'approved_by_b', 'approved_at_b', 'status', 'updated_at'])

            fully_approved = (link.status == CrossSpacePersonLink.LinkStatus.APPROVED)
            if fully_approved:
                create_notification(
                    family=family,
                    recipient=link.requested_by,
                    actor=request.user,
                    category=Notification.Category.TREE,
                    title="Cross-Space Identity Link Approved",
                    description=(
                        f"Both {link.family_a.name} and {link.family_b.name} approved linking "
                        f"{link.person_a.full_name} and {link.person_b.full_name}."
                    ),
                    action_url=f"/{family.slug}/tree/proposals",
                )
            _notify_space_managers(
                other_family,
                request.user,
                "Cross-Space Identity Link Side Approved",
                f"{family.name} approved connecting {link.person_a.full_name} and {link.person_b.full_name}.",
            )
            log_audit_event(
                action=AuditLog.ActionCategory.CROSS_SPACE_LINK_APPROVED,
                target_type='CrossSpacePersonLink',
                target_id=str(link.id),
                target_label=f"{link.person_a.full_name} ({link.family_a.slug}) <-> {link.person_b.full_name} ({link.family_b.slug})",
                actor=request.user,
                details={
                    'reviewing_family': family.slug,
                    'fully_approved': fully_approved,
                    'review_note': review_note,
                },
                request=request,
            )
            return success_response(
                data=serialize_cross_space_link(link, viewer_family=family, viewer_membership=request.family_membership),
                message=(
                    "Both Family Spaces approved. Cross-space identity link is now APPROVED."
                    if fully_approved
                    else f"{family.name} approval recorded. Waiting for {other_family.name} approval."
                ),
            )

        if act == 'reject':
            if link.status != CrossSpacePersonLink.LinkStatus.PENDING:
                return _error("INVALID_STATE", "Only pending cross-space links can be rejected.", status.HTTP_400_BAD_REQUEST)
            link.status = CrossSpacePersonLink.LinkStatus.REJECTED
            if review_note:
                link.verification_note = (
                    f"{link.verification_note}\nRejection note ({family.name}): {review_note}".strip()
                )
            link.save(update_fields=['status', 'verification_note', 'updated_at'])

            create_notification(
                family=family,
                recipient=link.requested_by,
                actor=request.user,
                category=Notification.Category.TREE,
                title="Cross-Space Identity Link Rejected",
                description=f"{family.name} declined linking {link.person_a.full_name} and {link.person_b.full_name}.",
                action_url=f"/{family.slug}/tree/proposals",
            )
            _notify_space_managers(
                other_family,
                request.user,
                "Cross-Space Identity Link Rejected",
                f"{family.name} rejected connecting {link.person_a.full_name} and {link.person_b.full_name}.",
            )
            log_audit_event(
                action=AuditLog.ActionCategory.CROSS_SPACE_LINK_REJECTED,
                target_type='CrossSpacePersonLink',
                target_id=str(link.id),
                target_label=f"{link.person_a.full_name} ({link.family_a.slug}) <-> {link.person_b.full_name} ({link.family_b.slug})",
                actor=request.user,
                details={'reviewing_family': family.slug, 'review_note': review_note},
                request=request,
            )
            return success_response(
                data=serialize_cross_space_link(link, viewer_family=family, viewer_membership=request.family_membership),
                message="Cross-space identity link rejected.",
            )

        # act == 'revoke'
        if link.status != CrossSpacePersonLink.LinkStatus.APPROVED:
            return _error("INVALID_STATE", "Only approved cross-space links can be revoked.", status.HTTP_400_BAD_REQUEST)

        link.status = CrossSpacePersonLink.LinkStatus.REVOKED
        if review_note:
            link.verification_note = (
                f"{link.verification_note}\nRevocation note ({family.name}): {review_note}".strip()
            )
        link.save(update_fields=['status', 'verification_note', 'updated_at'])

        create_notification(
            family=family,
            recipient=link.requested_by,
            actor=request.user,
            category=Notification.Category.TREE,
            title="Cross-Space Identity Link Revoked",
            description=f"{family.name} revoked the cross-space link between {link.person_a.full_name} and {link.person_b.full_name}.",
            action_url=f"/{family.slug}/tree/proposals",
        )
        _notify_space_managers(
            other_family,
            request.user,
            "Cross-Space Identity Link Revoked",
            f"{family.name} revoked connecting {link.person_a.full_name} and {link.person_b.full_name}.",
        )
        log_audit_event(
            action=AuditLog.ActionCategory.CROSS_SPACE_LINK_REVOKED,
            target_type='CrossSpacePersonLink',
            target_id=str(link.id),
            target_label=f"{link.person_a.full_name} ({link.family_a.slug}) <-> {link.person_b.full_name} ({link.family_b.slug})",
            actor=request.user,
            details={'reviewing_family': family.slug, 'review_note': review_note},
            request=request,
        )
        return success_response(
            data=serialize_cross_space_link(link, viewer_family=family, viewer_membership=request.family_membership),
            message="Cross-space identity link revoked.",
        )
