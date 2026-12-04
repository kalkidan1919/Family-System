from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.common.responses import success_response
from apps.families.legacy_services import (
    corroborate_succession_request,
    ensure_founder_stewardship_initialized,
    nominate_successor,
    request_or_activate_succession,
    respond_to_nomination,
    revoke_nomination,
)
from apps.families.models import (
    FamilyInvitation,
    FamilyMembership,
    FamilyStewardshipRecord,
    StewardshipNomination,
    SuccessionActivationRequest,
)
from apps.families.permissions import (
    IsFamilyMember,
    IsFamilySteward,
    STEWARD_ROLE_CODES,
    is_steward_equivalent,
)


def _error(code: str, message: str, status_code: int) -> Response:
    return Response(
        {"success": False, "error": {"code": code, "message": message}},
        status=status_code,
    )


def _serialize_user(user) -> dict | None:
    if not user:
        return None
    return {
        "id": str(user.id),
        "full_name": user.full_name,
        "email": user.email,
    }


def _display_nomination_status(status_code: str) -> str:
    labels = {
        StewardshipNomination.NominationStatus.PENDING: "Pending",
        StewardshipNomination.NominationStatus.ACCEPTED: "Accepted",
        StewardshipNomination.NominationStatus.DECLINED: "Declined",
        StewardshipNomination.NominationStatus.REVOKED: "Revoked",
        StewardshipNomination.NominationStatus.SUCCEEDED: "Activated",
    }
    return labels.get(status_code, status_code)


class FamilyLegacyOverviewView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, *args, **kwargs):
        family = request.family
        membership = request.family_membership
        ensure_founder_stewardship_initialized(family)

        records = FamilyStewardshipRecord.objects.filter(family=family).select_related(
            'steward', 'nominated_by'
        ).order_by('generation_number', 'created_at')

        current_steward_user = family.current_steward or family.created_by
        active_record = records.filter(
            status=FamilyStewardshipRecord.StewardshipStatus.ACTIVE
        ).last()

        nominations = StewardshipNomination.objects.filter(family=family).select_related(
            'nominator', 'nominee', 'invitation'
        ).order_by('-created_at')

        succession_reqs = SuccessionActivationRequest.objects.filter(
            family=family
        ).select_related(
            'requested_by', 'corroborated_by', 'nomination__nominee'
        ).order_by('-created_at')[:10]

        can_nominate = is_steward_equivalent(membership)
        eligible_candidates = []
        if can_nominate:
            candidates = FamilyMembership.objects.filter(
                family=family,
                status=FamilyMembership.MembershipStatus.ACTIVE,
            ).exclude(user=request.user).exclude(
                role__code__in=STEWARD_ROLE_CODES
            ).select_related('user', 'role').order_by('user__full_name')
            eligible_candidates = [
                {
                    "membership_id": str(m.id),
                    "user_id": str(m.user_id),
                    "full_name": m.user.full_name,
                    "email": m.user.email,
                    "role_code": m.role.code,
                    "role_name": m.role.name,
                    "nickname": m.nickname or "",
                }
                for m in candidates
            ]

        return success_response(
            data={
                "family_id": str(family.id),
                "family_name": family.name,
                "family_slug": family.slug,
                "original_founder": _serialize_user(family.created_by),
                "current_steward": {
                    **_serialize_user(current_steward_user),
                    "generation_number": active_record.generation_number if active_record else 1,
                    "role_title": active_record.role_title if active_record else "Original Founder & Generation 1 Steward",
                    "activated_at": active_record.activated_at.isoformat() if (active_record and active_record.activated_at) else None,
                },
                "caller": {
                    "user_id": str(request.user.id),
                    "role_code": membership.role.code,
                    "role_name": membership.role.name,
                    "is_steward_equivalent": can_nominate,
                    "is_current_steward": request.user.id == current_steward_user.id,
                    "is_original_founder": request.user.id == family.created_by_id,
                },
                "nominations": [
                    {
                        "id": str(n.id),
                        "generation_number": n.generation_number,
                        "kinship_relation": n.kinship_relation,
                        "message": n.message,
                        "status": n.status,
                        "status_label": _display_nomination_status(n.status),
                        "is_backup": n.is_backup,
                        "awaiting_invitation_acceptance": bool(
                            n.invitation_id
                            and n.invitation.status != FamilyInvitation.InvitationStatus.ACCEPTED
                        ),
                        "nominator": _serialize_user(n.nominator),
                        "nominee": _serialize_user(n.nominee)
                        or {
                            "id": "",
                            "full_name": n.nominee_name or n.nominee_email,
                            "email": n.nominee_email,
                        },
                        "is_caller_nominee": (
                            n.nominee_id == request.user.id
                            and not (
                                n.invitation_id
                                and n.invitation.status != FamilyInvitation.InvitationStatus.ACCEPTED
                            )
                        ),
                        "is_caller_nominator": n.nominator_id == request.user.id,
                        "created_at": n.created_at.isoformat(),
                        "accepted_at": n.accepted_at.isoformat() if n.accepted_at else None,
                    }
                    for n in nominations
                ],
                "stewardship_history": [
                    {
                        "id": str(r.id),
                        "generation_number": r.generation_number,
                        "role_title": r.role_title,
                        "status": r.status,
                        "is_original_founder": r.is_original_founder,
                        "steward": _serialize_user(r.steward),
                        "nominated_by": _serialize_user(r.nominated_by),
                        "nominated_at": r.nominated_at.isoformat() if r.nominated_at else None,
                        "accepted_at": r.accepted_at.isoformat() if r.accepted_at else None,
                        "activated_at": r.activated_at.isoformat() if r.activated_at else None,
                        "ended_at": r.ended_at.isoformat() if r.ended_at else None,
                        "notes": r.notes,
                    }
                    for r in records
                ],
                "succession_requests": [
                    {
                        "id": str(sr.id),
                        "nomination_id": str(sr.nomination_id),
                        "generation_number": sr.nomination.generation_number,
                        "reason": sr.reason,
                        "reason_display": sr.get_reason_display(),
                        "verification_note": sr.verification_note,
                        "supporting_evidence": sr.supporting_evidence,
                        "evidence_reference": sr.evidence_reference,
                        "request_platform_review": sr.request_platform_review,
                        "reviewed_by_platform_admin": sr.reviewed_by_platform_admin,
                        "review_decision_note": sr.review_decision_note,
                        "status": sr.status,
                        "requested_by": _serialize_user(sr.requested_by),
                        "nominee": _serialize_user(sr.nomination.nominee),
                        "corroborated_by": _serialize_user(sr.corroborated_by),
                        "can_caller_corroborate": (
                            sr.status == SuccessionActivationRequest.RequestStatus.PENDING_VERIFICATION
                            and sr.requested_by_id != request.user.id
                        ),
                        "created_at": sr.created_at.isoformat(),
                        "activated_at": sr.activated_at.isoformat() if sr.activated_at else None,
                    }
                    for sr in succession_reqs
                ],
                "eligible_candidates": eligible_candidates,
            }
        )


class FamilyStewardNominateView(APIView):
    permission_classes = [IsFamilySteward]

    def post(self, request, *args, **kwargs):
        nominee_membership_id = request.data.get('nominee_membership_id')
        if not nominee_membership_id:
            return _error("VALIDATION_ERROR", "Please select a family member to nominate.", status.HTTP_400_BAD_REQUEST)

        try:
            nomination = nominate_successor(
                family=request.family,
                nominator_membership=request.family_membership,
                nominee_membership_id=nominee_membership_id,
                kinship_relation=request.data.get('kinship_relation', 'Child'),
                message=request.data.get('message', ''),
                is_backup=bool(request.data.get('is_backup', False)),
                request=request,
            )
        except PermissionError as exc:
            return _error("FORBIDDEN", str(exc), status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return _error("NOMINATION_INVALID", str(exc), status.HTTP_400_BAD_REQUEST)

        return success_response(
            data={
                "nomination_id": str(nomination.id),
                "generation_number": nomination.generation_number,
                "status": nomination.status,
            },
            message=f"Nomination sent to {nomination.nominee.full_name} for Generation {nomination.generation_number}.",
            status_code=status.HTTP_201_CREATED,
        )


class FamilyNominationRespondView(APIView):
    permission_classes = [IsFamilyMember]

    def post(self, request, nomination_id, *args, **kwargs):
        action = str(request.data.get('action', '')).strip().lower()
        if action not in {'accept', 'decline', 'revoke'}:
            return _error("VALIDATION_ERROR", "Action must be 'accept', 'decline', or 'revoke'.", status.HTTP_400_BAD_REQUEST)

        try:
            if action == 'revoke':
                if not is_steward_equivalent(request.family_membership):
                    return _error("FORBIDDEN", "Only an authorized steward can revoke a nomination.", status.HTTP_403_FORBIDDEN)
                nomination = revoke_nomination(
                    family=request.family,
                    nomination_id=nomination_id,
                    actor=request.user,
                    request=request,
                )
                msg = "Stewardship nomination revoked."
            else:
                nomination = respond_to_nomination(
                    family=request.family,
                    nomination_id=nomination_id,
                    user=request.user,
                    accept=(action == 'accept'),
                    request=request,
                )
                msg = (
                    f"You are now a Generation {nomination.generation_number} Family Legacy Steward with full workspace stewardship access."
                    if action == 'accept'
                    else "Stewardship nomination declined."
                )
        except PermissionError as exc:
            return _error("FORBIDDEN", str(exc), status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return _error("INVALID_NOMINATION", str(exc), status.HTTP_400_BAD_REQUEST)

        return success_response(
            data={"nomination_id": str(nomination.id), "status": nomination.status},
            message=msg,
        )


class FamilySuccessionActivateView(APIView):
    permission_classes = [IsFamilyMember]

    def post(self, request, *args, **kwargs):
        nomination_id = request.data.get('nomination_id')
        reason = str(request.data.get('reason', SuccessionActivationRequest.Reason.VOLUNTARY)).strip().upper()
        verification_note = request.data.get('verification_note', '')
        supporting_evidence = request.data.get('supporting_evidence', '')
        evidence_reference = request.data.get('evidence_reference', '')
        request_platform_review = request.data.get('request_platform_review', None)

        if not nomination_id:
            return _error("VALIDATION_ERROR", "nomination_id is required.", status.HTTP_400_BAD_REQUEST)
        if reason not in SuccessionActivationRequest.Reason.values:
            return _error("VALIDATION_ERROR", "Invalid succession reason.", status.HTTP_400_BAD_REQUEST)

        try:
            req, activated_now = request_or_activate_succession(
                family=request.family,
                nomination_id=nomination_id,
                actor=request.user,
                reason=reason,
                verification_note=verification_note,
                supporting_evidence=supporting_evidence,
                evidence_reference=evidence_reference,
                request_platform_review=request_platform_review,
                request=request,
            )
        except PermissionError as exc:
            return _error("FORBIDDEN", str(exc), status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return _error("SUCCESSION_INVALID", str(exc), status.HTTP_400_BAD_REQUEST)

        return success_response(
            data={
                "request_id": str(req.id),
                "status": req.status,
                "activated_immediately": activated_now,
                "request_platform_review": req.request_platform_review,
            },
            message=(
                "Generational stewardship succession activated cleanly."
                if activated_now
                else "Continuity succession request submitted and awaiting verification review."
            ),
        )


class FamilySuccessionCorroborateView(APIView):
    permission_classes = [IsFamilyMember]

    def post(self, request, request_id, *args, **kwargs):
        approve = request.data.get('approve', True)
        try:
            req = corroborate_succession_request(
                family=request.family,
                request_id=request_id,
                actor=request.user,
                approve=bool(approve),
                request=request,
            )
        except PermissionError as exc:
            return _error("FORBIDDEN", str(exc), status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return _error("SUCCESSION_INVALID", str(exc), status.HTTP_400_BAD_REQUEST)

        return success_response(
            data={"request_id": str(req.id), "status": req.status},
            message=(
                "Succession verified and activated."
                if req.status == SuccessionActivationRequest.RequestStatus.ACTIVATED
                else "Succession request cancelled."
            ),
        )
