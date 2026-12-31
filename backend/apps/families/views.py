import os
import re
import uuid
from datetime import timedelta
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.http import Http404
from django.utils import timezone
from rest_framework import status, permissions
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from drf_spectacular.utils import extend_schema, OpenApiResponse
from apps.common.responses import success_response
from apps.accounts.services import EmailDeliveryError
from apps.families.models import Family, FamilyMembership, FamilyRole, FamilyInvitation, FamilyJoinRequest
from apps.families.permissions import (
    IsFamilyMember, IsFamilyAdmin, IsFamilyOwner, IsNonPlatformAdminUser,
    IsFamilyMemberDirectoryAllowed, get_membership_permission_codes,
    has_family_permission, is_steward_equivalent,
)
from apps.families.serializers import (
    FamilySerializer, FamilyMembershipSerializer, CreateFamilySerializer,
    UpdateFamilySerializer, InviteMemberSerializer, UpdateMemberRoleSerializer,
    InvitationDetailSerializer, FamilyInvitationListSerializer, FamilyJoinRequestSerializer,
)
from apps.families.services import (
    create_family_workspace, create_family_invitation, resend_family_invitation,
    send_family_invitation_email, send_invitation_sms, accept_family_invitation,
    accept_family_invitation_with_profile, hash_token,
    InvitationEmailMismatchError, ensure_system_roles_exist,
)
from apps.notifications.models import Notification
from apps.notifications.services import create_notification
from apps.audit.models import AuditLog

SAFE_FAMILY_COVER_RE = re.compile(r'^[0-9a-fA-F-]{36}\.(png|jpg|jpeg|webp)$')

class FamilyListCreateView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsNonPlatformAdminUser]

    @extend_schema(responses={200: FamilySerializer(many=True)})
    def get(self, request):
        """Lists all family workspaces the authenticated user belongs to."""
        memberships = FamilyMembership.objects.filter(
            user=request.user,
            status=FamilyMembership.MembershipStatus.ACTIVE
        ).select_related('family', 'role')

        payload = []
        for m in memberships:
            fam_data = FamilySerializer(m.family).data
            fam_data['my_role'] = m.role.name
            fam_data['my_role_code'] = m.role.code
            fam_data['my_can_view_dashboard'] = has_family_permission(m, 'dashboard.view')
            payload.append(fam_data)
        return success_response(data=payload)

    @extend_schema(request=CreateFamilySerializer, responses={201: FamilySerializer})
    def post(self, request):
        """Creates a new family workspace. Creator automatically becomes Family Owner."""
        serializer = CreateFamilySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        family = create_family_workspace(
            creator=request.user,
            name=serializer.validated_data['name'],
            description=serializer.validated_data.get('description', ''),
            origin_city=serializer.validated_data.get('origin_city', ''),
            origin_country=serializer.validated_data.get('origin_country', 'Ethiopia'),
            slug=serializer.validated_data.get('slug', ''),
            privacy_level=serializer.validated_data.get('privacy_level', 'PRIVATE'),
            cover_image_url=serializer.validated_data.get('cover_image_url', ''),
        )
        return success_response(
            data=FamilySerializer(family).data,
            message="Family workspace created successfully.",
            status_code=status.HTTP_201_CREATED
        )

def build_member_access_payload(membership: FamilyMembership) -> dict:
    perms = get_membership_permission_codes(membership)
    is_creator_equivalent = is_steward_equivalent(membership)
    is_founder = membership.user_id == membership.family.created_by_id
    return {
        "role_code": membership.role.code,
        "role_name": membership.role.name,
        "is_owner": is_creator_equivalent,
        "is_steward": is_creator_equivalent,
        "is_original_founder": is_founder,
        "can_view_dashboard": is_creator_equivalent or ('dashboard.view' in perms),
        "can_manage_billing": is_creator_equivalent or ('billing.manage' in perms),
        "can_view_members": 'members.view' in perms,
        "can_manage_members": 'members.manage' in perms,
        "can_manage_settings": 'settings.manage' in perms,
        "can_manage_legacy": is_creator_equivalent or ('legacy.manage' in perms),
        "language_mode": (membership.family.settings or {}).get("language_mode", "AMHARIC_ENGLISH"),
        "permission_overrides": getattr(membership, 'permission_overrides', None) or {},
        "permissions": sorted(perms),
    }


def build_subscription_status_summary(family: Family) -> dict:
    """Returns non-billing read-only subscription status for shared workspace visibility."""
    subscription = getattr(family, 'subscription', None)
    if subscription:
        return {
            "plan_name": subscription.plan.name,
            "plan_slug": subscription.plan.slug,
            "status": subscription.status,
            "is_active_subscription": subscription.is_active_subscription,
        }
    from apps.subscriptions.models import Plan
    free_plan = Plan.objects.filter(slug='free-heritage').first()
    return {
        "plan_name": free_plan.name if free_plan else "Free Heritage",
        "plan_slug": free_plan.slug if free_plan else "free-heritage",
        "status": "ACTIVE",
        "is_active_subscription": True,
    }


class FamilyDetailView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(responses={200: FamilySerializer})
    def get(self, request, *args, **kwargs):
        """Fetches family workspace profile, configuration, and current user's role access."""
        data = FamilySerializer(request.family).data
        data['my_access'] = build_member_access_payload(request.family_membership)
        data['subscription_status'] = build_subscription_status_summary(request.family)
        return success_response(data=data)

    @extend_schema(request=UpdateFamilySerializer, responses={200: FamilySerializer})
    def patch(self, request, *args, **kwargs):
        """Updates workspace metadata and settings (requires settings.manage permission)."""
        access_payload = build_member_access_payload(request.family_membership)
        if not access_payload['can_manage_settings']:
            return Response({
                "success": False,
                "error": {"code": "FORBIDDEN", "message": "Only authorized family managers can update workspace settings."}
            }, status=status.HTTP_403_FORBIDDEN)

        serializer = UpdateFamilySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        vdata = serializer.validated_data

        family = request.family
        if 'name' in vdata:
            family.name = vdata['name'].strip() or family.name
        if 'description' in vdata:
            family.description = vdata['description']
        if 'origin_city' in vdata:
            family.origin_city = vdata['origin_city']
        if 'origin_country' in vdata:
            family.origin_country = vdata['origin_country'] or 'Ethiopia'
        if 'cover_image_url' in vdata:
            family.cover_image_url = (vdata['cover_image_url'] or '').strip()
        if 'settings' in vdata:
            merged_settings = dict(family.settings or {})
            incoming_settings = dict(vdata['settings'] or {})
            prev_privacy = str(merged_settings.get('privacy') or 'PRIVATE').upper()
            merged_settings.update(incoming_settings)
            new_privacy = str(merged_settings.get('privacy') or prev_privacy).upper()
            if new_privacy == 'MEMBERS_ONLY':
                new_privacy = 'PRIVATE'
            merged_settings['privacy'] = new_privacy
            if 'privacy' in incoming_settings and new_privacy != prev_privacy:
                if new_privacy == 'RESTRICTED' and 'allow_cross_space_discovery' not in incoming_settings:
                    merged_settings['allow_cross_space_discovery'] = True
                elif new_privacy == 'STRICT_PRIVATE':
                    merged_settings['approval_mode'] = 'ADMIN_APPROVAL'
                    merged_settings['mask_minors'] = True
                    merged_settings['allow_cross_space_linking'] = False
                    merged_settings['allow_cross_space_discovery'] = False
                elif new_privacy != 'RESTRICTED':
                    merged_settings['allow_cross_space_discovery'] = False
            family.settings = merged_settings
        if 'status' in vdata:
            if not IsFamilyOwner().has_permission(request, self):
                return Response({
                    "success": False,
                    "error": {"code": "FORBIDDEN", "message": "Only the Family Owner can change workspace archive status."}
                }, status=status.HTTP_403_FORBIDDEN)
            family.status = vdata['status']
        family.save()

        resp_data = FamilySerializer(family).data
        resp_data['my_access'] = access_payload
        resp_data['subscription_status'] = build_subscription_status_summary(family)
        return success_response(data=resp_data, message="Workspace updated successfully.")

    def delete(self, request, *args, **kwargs):
        """Permanently deletes a family workspace (Owner only)."""
        if not IsFamilyOwner().has_permission(request, self):
            return Response({
                "success": False,
                "error": {"code": "FORBIDDEN", "message": "Only the Family Owner can terminate the workspace."}
            }, status=status.HTTP_403_FORBIDDEN)

        request.family.delete()
        return success_response(message="Family workspace deleted successfully.")

def _create_and_send_invitation(request):
    """Validates request payload, creates invitation, optional steward nomination, and sends real email atomically."""
    serializer = InviteMemberSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    nominate_as_steward = bool(serializer.validated_data.get('nominate_as_steward', False))

    if nominate_as_steward and not is_steward_equivalent(request.family_membership):
        return Response(
            {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the Family Owner or an accepted Family Legacy Steward can nominate a successor during invitation."}},
            status=status.HTTP_403_FORBIDDEN,
        )

    nomination = None
    try:
        with transaction.atomic():
            invitation, raw_token = create_family_invitation(
                family=request.family,
                inviter=request.user,
                email=serializer.validated_data['email'],
                role_code=serializer.validated_data['role'],
                phone_number=serializer.validated_data.get('phone_number', ''),
                invitee_name=serializer.validated_data.get('full_name', ''),
                kinship_relation=serializer.validated_data.get('kinship', ''),
                kinship_focal_person_id=serializer.validated_data.get('kinship_focal_person_id'),
                personal_message=serializer.validated_data.get('personal_message', ''),
            )
            if nominate_as_steward:
                from apps.families.legacy_services import nominate_successor_from_invitation
                nomination = nominate_successor_from_invitation(
                    family=request.family,
                    nominator_membership=request.family_membership,
                    invitation=invitation,
                    invitee_name=serializer.validated_data.get('full_name', ''),
                    kinship_relation=serializer.validated_data.get('kinship', '') or 'Child',
                    message=serializer.validated_data.get('personal_message', ''),
                    request=request,
                )
            send_family_invitation_email(
                invitation=invitation,
                raw_token=raw_token,
                invitee_name=serializer.validated_data.get('full_name', ''),
                kinship=serializer.validated_data.get('kinship', ''),
                personal_message=serializer.validated_data.get('personal_message', ''),
            )
            invitation.email_delivered_at = timezone.now()
            invitation.save(update_fields=['email_delivered_at'])
    except ValueError as exc:
        return Response(
            {"success": False, "error": {"code": "VALIDATION_ERROR", "message": str(exc)}},
            status=status.HTTP_400_BAD_REQUEST,
        )
    except EmailDeliveryError as exc:
        return Response(
            {"success": False, "error": {"code": "EMAIL_DELIVERY_FAILED", "message": exc.public_message}},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    sms_info = send_invitation_sms(invitation, raw_token=raw_token)
    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    return success_response(
        data={
            "invitation_id": invitation.id,
            "email": invitation.email,
            "phone_number": invitation.phone_number,
            "role": invitation.role.name,
            "invitation_token": raw_token,
            "invitation_url": f"{frontend_url}/invitations/{raw_token}",
            "steward_nomination_id": str(nomination.id) if nomination else None,
            "sms_status": sms_info,
        },
        message=(
            f"Invitation email and pending successor nomination sent to {invitation.email}."
            if nomination
            else f"Invitation email sent to {invitation.email}."
        )
    )


class FamilyMemberListView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(responses={200: FamilyMembershipSerializer(many=True)})
    def get(self, request, *args, **kwargs):
        """Lists active members of this family workspace (requires members.view permission)."""
        if not IsFamilyMemberDirectoryAllowed().has_permission(request, self):
            return Response({
                "success": False,
                "error": {"code": "FORBIDDEN", "message": IsFamilyMemberDirectoryAllowed.message}
            }, status=status.HTTP_403_FORBIDDEN)

        members = FamilyMembership.objects.filter(
            family=request.family,
            status=FamilyMembership.MembershipStatus.ACTIVE
        ).select_related('user', 'role')
        return success_response(data=FamilyMembershipSerializer(members, many=True).data)

    @extend_schema(request=InviteMemberSerializer)
    def post(self, request, *args, **kwargs):
        """Invites a new member by email (Admin or Owner only)."""
        if not IsFamilyAdmin().has_permission(request, self):
            return Response({
                "success": False,
                "error": {"code": "FORBIDDEN", "message": "Only administrators can invite new members."}
            }, status=status.HTTP_403_FORBIDDEN)

        return _create_and_send_invitation(request)


class FamilyInvitationListCreateView(APIView):
    permission_classes = [IsFamilyAdmin]

    @extend_schema(responses={200: FamilyInvitationListSerializer(many=True)})
    def get(self, request, *args, **kwargs):
        """Lists active pending invitations for this family workspace."""
        invitations = FamilyInvitation.objects.filter(
            family=request.family,
            status=FamilyInvitation.InvitationStatus.PENDING,
            expires_at__gt=timezone.now(),
        ).select_related('role', 'invited_by').order_by('-created_at')
        return success_response(data=FamilyInvitationListSerializer(invitations, many=True).data)

    @extend_schema(request=InviteMemberSerializer)
    def post(self, request, *args, **kwargs):
        """Creates and emails a new family invitation (Admin or Owner only)."""
        return _create_and_send_invitation(request)


class FamilyInvitationActionView(APIView):
    permission_classes = [IsFamilyAdmin]

    def post(self, request, invitation_id, *args, **kwargs):
        """Resends a pending invitation email with a fresh cryptographic token."""
        try:
            with transaction.atomic():
                invitation, raw_token = resend_family_invitation(request.family, invitation_id)
                send_family_invitation_email(invitation=invitation, raw_token=raw_token)
                invitation.email_delivered_at = timezone.now()
                invitation.save(update_fields=['email_delivered_at'])
        except ValueError as exc:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": str(exc)}},
                status=status.HTTP_404_NOT_FOUND,
            )
        except EmailDeliveryError as exc:
            return Response(
                {"success": False, "error": {"code": "EMAIL_DELIVERY_FAILED", "message": exc.public_message}},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return success_response(
            data={"invitation_id": invitation.id, "email": invitation.email},
            message=f"Invitation email resent to {invitation.email}."
        )

    def delete(self, request, invitation_id, *args, **kwargs):
        """Revokes a pending family invitation."""
        invitation = FamilyInvitation.objects.filter(
            id=invitation_id,
            family=request.family,
            status=FamilyInvitation.InvitationStatus.PENDING,
        ).first()
        if not invitation:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Pending invitation not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        invitation.status = FamilyInvitation.InvitationStatus.REVOKED
        invitation.save(update_fields=['status'])
        from apps.families.legacy_services import cancel_pending_nomination_for_invitation
        cancel_pending_nomination_for_invitation(invitation)
        return success_response(message=f"Invitation to {invitation.email} revoked.")

class FamilyMemberDetailView(APIView):
    permission_classes = [IsFamilyAdmin]

    @extend_schema(request=UpdateMemberRoleSerializer)
    def patch(self, request, member_id, id=None, slug=None):
        """Updates an active member's role or nickname."""
        membership = FamilyMembership.objects.select_related('role', 'user').filter(
            id=member_id,
            family=request.family,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        ).first()
        if not membership:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Active member not found."}}, status=status.HTTP_404_NOT_FOUND)

        if is_steward_equivalent(membership) and not is_steward_equivalent(request.family_membership):
            return Response({"success": False, "error": {"code": "FORBIDDEN", "message": "Cannot modify Owner or Family Legacy Steward role."}}, status=status.HTTP_403_FORBIDDEN)

        if (
            membership.role.code == FamilyRole.SystemRole.ADMIN
            and not is_steward_equivalent(request.family_membership)
            and membership.id != request.family_membership.id
        ):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the Family Owner or Legacy Steward can modify another Administrator's role."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = UpdateMemberRoleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        target_role_code = serializer.validated_data['role']
        if is_steward_equivalent(membership):
            if target_role_code != membership.role.code:
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "Use the Family Legacy succession workflow to step down or transfer stewardship."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
        elif target_role_code in {FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.LEGACY_STEWARD}:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Use the Family Legacy nomination workflow to designate a Family Legacy Steward."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        prev_role_code = membership.role.code
        new_role = FamilyRole.objects.get(code=target_role_code)
        membership.role = new_role
        if 'nickname' in serializer.validated_data:
            membership.nickname = serializer.validated_data['nickname']
        if 'permission_overrides' in serializer.validated_data:
            overrides = serializer.validated_data['permission_overrides']
            steward_only_codes = {'dashboard.view', 'billing.manage', 'billing.view', 'legacy.manage'}
            requested_codes = set(overrides.get('grant', [])) | set(overrides.get('revoke', []))
            if (requested_codes & steward_only_codes) and not is_steward_equivalent(request.family_membership):
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the Family Owner or Legacy Steward can grant or restrict Dashboard/Billing/Legacy personal permissions."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
            membership.permission_overrides = overrides
        membership.save()

        AuditLog.objects.create(
            actor=request.user,
            actor_email=request.user.email,
            action=AuditLog.ActionCategory.MEMBER_ROLE_UPDATED,
            target_type='FamilyMembership',
            target_id=str(membership.id),
            target_label=f"{request.family.slug}: {membership.user.email}",
            details={"previous_role": prev_role_code, "new_role": new_role.code},
        )
        if membership.user_id != request.user.id and prev_role_code != new_role.code:
            create_notification(
                family=request.family,
                recipient=membership.user,
                actor=request.user,
                category=Notification.Category.PLATFORM_NOTICE,
                title="Workspace Role Updated",
                description=f"Your role in {request.family.name} was updated to {new_role.name}.",
                action_url=f"/{request.family.slug}/members",
            )

        return success_response(data=FamilyMembershipSerializer(membership).data, message="Member role updated.")

    def delete(self, request, member_id, id=None, slug=None):
        """Removes a member from the workspace and revokes workspace access."""
        from apps.genealogy.models import PersonAccountLink

        membership = FamilyMembership.objects.select_related('role', 'user').filter(
            id=member_id,
            family=request.family,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        ).first()
        if not membership:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Active member not found."}}, status=status.HTTP_404_NOT_FOUND)

        if membership.id == request.family_membership.id:
            return Response(
                {"success": False, "error": {"code": "CANNOT_REMOVE_SELF", "message": "You cannot remove yourself from the workspace."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if is_steward_equivalent(membership):
            return Response({"success": False, "error": {"code": "FORBIDDEN", "message": "Family Owner or Legacy Steward cannot be removed."}}, status=status.HTTP_403_FORBIDDEN)

        if membership.role.code == FamilyRole.SystemRole.ADMIN and not is_steward_equivalent(request.family_membership):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the Family Owner or Legacy Steward can remove another Administrator."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        with transaction.atomic():
            membership.status = FamilyMembership.MembershipStatus.LEFT
            membership.save(update_fields=['status'])
            PersonAccountLink.objects.filter(family=request.family, user=membership.user).delete()
            AuditLog.objects.create(
                actor=request.user,
                actor_email=request.user.email,
                action=AuditLog.ActionCategory.MEMBER_REMOVED,
                target_type='FamilyMembership',
                target_id=str(membership.id),
                target_label=f"{request.family.slug}: {membership.user.email}",
                details={"removed_role": membership.role.code},
            )

        create_notification(
            family=request.family,
            recipient=membership.user,
            actor=request.user,
            category=Notification.Category.PLATFORM_NOTICE,
            title="Workspace Access Revoked",
            description=f"Your access to {request.family.name} has been revoked.",
            action_url="/families",
        )
        return success_response(message="Member removed from family workspace.")

class InvitationInspectView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'public_guest'

    def get(self, request, token):
        """Publicly verifies an invitation token and returns family title & role preview."""
        token_h = hash_token(token)
        invitation = FamilyInvitation.objects.filter(
            token_hash=token_h,
            status=FamilyInvitation.InvitationStatus.PENDING
        ).select_related('family', 'role', 'invited_by').first()

        if not invitation:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "INVALID_TOKEN",
                        "message": "This invitation link is invalid or has already been used.",
                    },
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        if not invitation.is_valid:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "EXPIRED_TOKEN",
                        "message": "This invitation has expired. Ask a family member for a new link.",
                    },
                },
                status=status.HTTP_410_GONE,
            )

        return success_response(data=InvitationDetailSerializer(invitation).data)

class InvitationAcceptView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsNonPlatformAdminUser]

    def post(self, request, token):
        """Authenticated acceptance of an invitation token with optional tree profile & duplicate check."""
        profile_data = request.data.get('profile') if isinstance(request.data, dict) else None
        if profile_data is None and isinstance(request.data, dict) and request.data.get('first_name'):
            profile_data = request.data

        try:
            membership, tree_outcome = accept_family_invitation_with_profile(
                token, request.user, profile_data=profile_data
            )
        except InvitationEmailMismatchError as e:
            return Response({"success": False, "error": {"code": "INVITATION_EMAIL_MISMATCH", "message": str(e)}}, status=status.HTTP_403_FORBIDDEN)
        except Exception as e:
            return Response({"success": False, "error": {"code": "INVALID_INVITATION", "message": str(e)}}, status=status.HTTP_400_BAD_REQUEST)

        payload = {
            "family_slug": membership.family.slug,
            "family_name": membership.family.name,
            **tree_outcome,
        }
        return success_response(
            data=payload,
            message=f"Welcome to the {membership.family.name} family workspace!"
        )

class InvitationDeclineView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'public_guest'

    def post(self, request, token):
        """Decline / reject an invitation."""
        token_h = hash_token(token)
        invitation = FamilyInvitation.objects.filter(
            token_hash=token_h,
            status=FamilyInvitation.InvitationStatus.PENDING
        ).first()

        if not invitation or not invitation.is_valid:
            return Response({"success": False, "error": {"code": "INVALID_TOKEN", "message": "This invitation link is invalid or has expired."}}, status=status.HTTP_404_NOT_FOUND)

        invitation.status = FamilyInvitation.InvitationStatus.REVOKED
        invitation.save(update_fields=['status'])
        from apps.families.legacy_services import cancel_pending_nomination_for_invitation
        from apps.families.models import StewardshipNomination
        cancel_pending_nomination_for_invitation(
            invitation,
            status_value=StewardshipNomination.NominationStatus.DECLINED,
        )
        return success_response(message="Invitation declined.")

class FamilyDashboardSummaryView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Aggregates high-level real-time metrics for the workspace dashboard."""
        from apps.events.models import Event
        from apps.genealogy.models import Person
        from apps.memories.models import Memory
        from apps.subscriptions.services import get_family_storage_summary

        family = request.family
        member_count = family.memberships.filter(status=FamilyMembership.MembershipStatus.ACTIVE).count()
        events_count = Event.objects.filter(family=family).exclude(status=Event.EventStatus.CANCELLED).count()
        memories_count = Memory.objects.filter(family=family, status=Memory.MemoryStatus.PUBLISHED).count()

        distinct_gen = (
            Person.objects.filter(family=family, generation_level__isnull=False)
            .values_list('generation_level', flat=True)
            .distinct()
            .count()
        )
        generations_count = distinct_gen or (1 if Person.objects.filter(family=family).exists() else 0)
        storage_summary = get_family_storage_summary(family)

        from apps.media_storage.object_store import sign_media_url
        return success_response(data={
            "family_id": family.id,
            "family_name": family.name,
            "family_slug": family.slug,
            "origin_city": family.origin_city,
            "origin_country": family.origin_country,
            "cover_image_url": sign_media_url(family.cover_image_url),
            "privacy": (family.settings or {}).get("privacy", "PRIVATE"),
            "member_count": member_count,
            "generations_count": generations_count,
            "memories_count": memories_count,
            "events_count": events_count,
            "storage_used_bytes": storage_summary["storage_used_bytes"],
            "storage_limit_bytes": storage_summary["storage_limit_bytes"],
            "my_access": build_member_access_payload(request.family_membership),
            "subscription_status": build_subscription_status_summary(family),
        })


class FamilyGlobalSearchView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Scoped workspace search across confirmed Persons, Stories, Memories, and Events with disambiguation."""
        from django.db.models import Q
        from apps.genealogy.services import build_person_disambiguation_map, search_family_persons
        from apps.genealogy.views import _should_mask_minors_for_viewer
        from apps.heritage.models import Story
        from apps.memories.models import Memory
        from apps.events.models import Event

        family = request.family
        query = (request.query_params.get('q') or request.query_params.get('search') or '').strip()
        if not query:
            return success_response(data={"persons": [], "stories": [], "memories": [], "events": [], "total_persons": 0})

        try:
            person_limit = max(1, min(25, int(request.query_params.get('limit') or 10)))
        except (TypeError, ValueError):
            person_limit = 10

        all_matching_persons = search_family_persons(family.id, query)
        persons = all_matching_persons[:person_limit]
        mask_minors = _should_mask_minors_for_viewer(family, request.family_membership)
        disambig_map = build_person_disambiguation_map(family.id, persons, mask_minors=mask_minors)

        stories = Story.objects.filter(family=family, status=Story.StoryStatus.PUBLISHED).filter(
            Q(title__icontains=query) | Q(title_amharic__icontains=query) | Q(narrator_name__icontains=query) | Q(summary__icontains=query)
        )[:6]
        memories = Memory.objects.filter(family=family, status=Memory.MemoryStatus.PUBLISHED).filter(
            Q(title__icontains=query) | Q(description__icontains=query) | Q(location_name__icontains=query)
        )[:6]
        events = Event.objects.filter(family=family).filter(
            Q(title__icontains=query) | Q(title_amharic__icontains=query) | Q(location_name__icontains=query) | Q(location_city__icontains=query)
        )[:6]

        return success_response(data={
            "total_persons": len(all_matching_persons),
            "persons": [
                {
                    "id": str(p.id),
                    "full_name": p.full_name,
                    "amharic_name": p.amharic_name,
                    "generation_level": p.generation_level,
                    "birth_year": disambig_map.get(str(p.id), {}).get("birth_year_display"),
                    "birth_place": disambig_map.get(str(p.id), {}).get("birth_place_display", ""),
                    "has_duplicate_name": bool(disambig_map.get(str(p.id), {}).get("has_duplicate_name")),
                    "mother_name": disambig_map.get(str(p.id), {}).get("mother_name", ""),
                    "parents_summary": disambig_map.get(str(p.id), {}).get("parents_summary", ""),
                    "spouse_summary": disambig_map.get(str(p.id), {}).get("spouse_summary", ""),
                    "disambiguation_label": disambig_map.get(str(p.id), {}).get("disambiguation_label", ""),
                    "url": f"/{family.slug}/tree/person/{p.id}",
                }
                for p in persons
            ],
            "stories": [
                {
                    "id": str(s.id),
                    "title": s.title,
                    "narrator_name": s.narrator_name,
                    "url": f"/{family.slug}/stories/{s.id}",
                }
                for s in stories
            ],
            "memories": [
                {
                    "id": str(m.id),
                    "title": m.title,
                    "media_type": m.media_type,
                    "url": f"/{family.slug}/memories/{m.id}",
                }
                for m in memories
            ],
            "events": [
                {
                    "id": str(ev.id),
                    "title": ev.title,
                    "location_name": ev.location_name,
                    "url": f"/{family.slug}/events/{ev.slug or ev.id}",
                }
                for ev in events
            ],
        })


class FamilyCoverUploadView(APIView):
    permission_classes = [IsFamilyMember]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request, id=None, slug=None):
        """Uploads a profile/cover image for the family workspace and saves its URL."""
        access_payload = build_member_access_payload(request.family_membership)
        if not access_payload['can_manage_settings']:
            return Response({
                "success": False,
                "error": {"code": "FORBIDDEN", "message": "Only authorized family managers can update the workspace image."}
            }, status=status.HTTP_403_FORBIDDEN)

        family = request.family
        file_obj = request.FILES.get('file')
        if not file_obj:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Image file is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from apps.media_storage.models import MediaAsset
        from apps.media_storage.services import (
            check_family_storage_quota,
            delete_storage_asset_by_url,
            inspect_uploaded_binary,
            record_cover_photo_asset,
        )
        from apps.media_storage.object_store import delete_storage_object, put_storage_object, sign_media_url

        try:
            ext, content_type, _ = inspect_uploaded_binary(
                file_obj,
                allowed_categories=(MediaAsset.MediaType.IMAGE,),
                max_bytes_override=5 * 1024 * 1024,
            )
            if ext not in ('png', 'jpg', 'webp'):
                raise ValueError("Only PNG, JPG, and WebP images are supported.")
        except ValueError as exc:
            msg = str(exc)
            code = "FILE_TOO_LARGE" if "size exceeds" in msg.lower() else "INVALID_FORMAT"
            return Response(
                {"success": False, "error": {"code": code, "message": msg}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        filename = f"{uuid.uuid4()}.{ext}"
        storage_key = f"family_covers/{family.id}/{filename}"
        cover_url = f"/api/v1/families/by-slug/{family.slug}/cover/{filename}/"
        old_cover_url = family.cover_image_url or ''

        with transaction.atomic():
            locked_family = Family.objects.select_for_update().get(id=family.id)
            quota_ok, quota_err = check_family_storage_quota(locked_family, file_obj.size)
            if not quota_ok:
                return Response(
                    {"success": False, "error": {"code": "STORAGE_QUOTA_EXCEEDED", "message": quota_err}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            checksum_hex, actual_bytes = put_storage_object(storage_key, file_obj, content_type=content_type)
            quota_ok_after, quota_err_after = check_family_storage_quota(locked_family, actual_bytes)
            if not quota_ok_after:
                delete_storage_object(storage_key)
                return Response(
                    {"success": False, "error": {"code": "STORAGE_QUOTA_EXCEEDED", "message": quota_err_after}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            locked_family.cover_image_url = cover_url
            locked_family.save(update_fields=['cover_image_url', 'updated_at'])
            record_cover_photo_asset(
                family=locked_family,
                storage_key=storage_key,
                filename=filename,
                mime_type=content_type,
                file_size_bytes=actual_bytes,
                checksum_sha256=checksum_hex,
                public_url=cover_url,
                user=request.user,
            )

        if old_cover_url and old_cover_url != cover_url and '/cover/' in old_cover_url:
            delete_storage_asset_by_url(family, old_cover_url, expected_prefix='family_covers')

        signed_cover = sign_media_url(cover_url)
        return success_response(
            data={"url": signed_cover, "cover_image_url": signed_cover, "filename": filename},
            message="Family workspace image updated.",
            status_code=status.HTTP_201_CREATED,
        )

    def delete(self, request, id=None, slug=None):
        """Removes the workspace profile/cover image."""
        access_payload = build_member_access_payload(request.family_membership)
        if not access_payload['can_manage_settings']:
            return Response({
                "success": False,
                "error": {"code": "FORBIDDEN", "message": "Only authorized family managers can update the workspace image."}
            }, status=status.HTTP_403_FORBIDDEN)

        family = request.family
        old_cover_url = family.cover_image_url or ''
        family.cover_image_url = ''
        family.save(update_fields=['cover_image_url', 'updated_at'])
        if old_cover_url and '/cover/' in old_cover_url:
            from apps.media_storage.services import delete_storage_asset_by_url
            delete_storage_asset_by_url(family, old_cover_url, expected_prefix='family_covers')
        return success_response(data={"cover_image_url": ""}, message="Family workspace image removed.")


class FamilyCoverServeView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, filename, id=None, slug=None):
        """Serves an uploaded family workspace cover image only to authorized family members or signed URLs."""
        if not SAFE_FAMILY_COVER_RE.match(filename):
            raise Http404("Invalid filename.")

        family = (
            Family.objects.filter(slug=slug).first()
            if slug
            else Family.objects.filter(id=id).first()
        )
        if not family:
            raise Http404("Family not found.")

        from apps.media_storage.object_store import is_authorized_family_media_request, open_storage_response
        if not is_authorized_family_media_request(request, family):
            return Response(
                {"success": False, "error": {"code": "UNAUTHORIZED", "message": "Authentication required to access family media."}},
                status=status.HTTP_401_UNAUTHORIZED if not request.user.is_authenticated else status.HTTP_403_FORBIDDEN,
            )

        return open_storage_response(f"family_covers/{family.id}/{filename}", is_private=True)


class FamilyDiscoverView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsNonPlatformAdminUser]

    def get(self, request):
        """
        Searches ONLY Extended Kinship Discoverable (RESTRICTED) active family spaces.
        PRIVATE and STRICT_PRIVATE workspaces are never listed or discoverable here.
        """
        query = (request.query_params.get('q') or '').strip()
        qs = Family.objects.filter(status=Family.FamilyStatus.ACTIVE)
        if query:
            qs = qs.filter(
                Q(name__icontains=query) |
                Q(origin_city__icontains=query) |
                Q(slug__icontains=query)
            )

        user_member_ids = set(
            FamilyMembership.objects.filter(
                user=request.user, status=FamilyMembership.MembershipStatus.ACTIVE
            ).values_list('family_id', flat=True)
        )
        pending_req_ids = set(
            FamilyJoinRequest.objects.filter(
                requester=request.user, status=FamilyJoinRequest.RequestStatus.PENDING
            ).values_list('family_id', flat=True)
        )

        try:
            limit = max(1, min(50, int(request.query_params.get('limit') or 20)))
        except (TypeError, ValueError):
            limit = 20
        try:
            offset = max(0, int(request.query_params.get('offset') or 0))
        except (TypeError, ValueError):
            offset = 0
        paginated_mode = str(request.query_params.get('paginated') or '').lower() in ('1', 'true', 'yes')

        recent_declined_map = {}
        cutoff = timezone.now() - timedelta(hours=24)
        for req in FamilyJoinRequest.objects.filter(
            requester=request.user,
            status=FamilyJoinRequest.RequestStatus.DECLINED,
        ).order_by('-reviewed_at', '-created_at'):
            dt = req.reviewed_at or req.created_at
            if dt and dt >= cutoff and req.family_id not in recent_declined_map:
                recent_declined_map[req.family_id] = (dt + timedelta(hours=24)).isoformat()

        from apps.media_storage.object_store import sign_media_url
        discoverable = []
        for fam in qs.order_by('name'):
            privacy = str((fam.settings or {}).get('privacy') or 'PRIVATE').upper()
            if privacy != 'RESTRICTED':
                continue
            discoverable.append({
                "id": str(fam.id),
                "name": fam.name,
                "slug": fam.slug,
                "description": (fam.description or "").strip()[:240],
                "foundation_year": str((fam.settings or {}).get('foundation_year') or ''),
                "privacy": privacy,
                "origin_city": fam.origin_city or "",
                "origin_country": fam.origin_country or "Ethiopia",
                "cover_image_url": sign_media_url(fam.cover_image_url or ""),
                "member_count": fam.memberships.filter(status=FamilyMembership.MembershipStatus.ACTIVE).count(),
                "already_member": fam.id in user_member_ids,
                "has_pending_request": fam.id in pending_req_ids,
                "cooldown_until": recent_declined_map.get(fam.id),
            })

        total = len(discoverable)
        sliced = discoverable[offset:offset + limit]
        if paginated_mode:
            return success_response(data={
                "items": sliced,
                "total": total,
                "offset": offset,
                "limit": limit,
                "has_more": (offset + len(sliced)) < total,
            })
        return success_response(data=sliced)


class EthiopiaLocationSearchView(APIView):
    """Searches Ethiopian cities and towns via OpenStreetMap Nominatim for Family Space creation."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from apps.common.locations import search_nominatim_places

        query = (request.query_params.get('q') or '').strip()
        if len(query) < 2:
            return success_response(data=[])

        results, exc = search_nominatim_places(query, ethiopia_only=True)
        if exc is not None:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "LOCATION_SEARCH_UNAVAILABLE",
                        "message": f"Location search service unavailable: {exc}",
                    },
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return success_response(data=results)


class MyJoinRequestsView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsNonPlatformAdminUser]

    def get(self, request):
        """Lists the authenticated user's submitted join requests."""
        reqs = FamilyJoinRequest.objects.filter(requester=request.user).select_related('family', 'reviewed_by')
        return success_response(data=FamilyJoinRequestSerializer(reqs, many=True).data)


class FamilyJoinRequestView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsNonPlatformAdminUser]

    def get(self, request, id=None, slug=None):
        """Lists join requests for a family workspace (Admin / Owner / Steward only)."""
        family = (
            Family.objects.filter(slug=slug).first()
            if slug
            else Family.objects.filter(id=id).first()
        )
        if not family:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Family workspace not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        request.family = family
        membership = FamilyMembership.objects.filter(
            family=family, user=request.user, status=FamilyMembership.MembershipStatus.ACTIVE
        ).select_related('role').first()
        if not membership:
            return Response({"success": False, "error": {"code": "FORBIDDEN", "message": "Membership required."}}, status=status.HTTP_403_FORBIDDEN)
        request.family_membership = membership
        if not IsFamilyAdmin().has_permission(request, self):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only administrators can view join requests."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        reqs = FamilyJoinRequest.objects.filter(family=family).select_related('requester', 'reviewed_by')
        return success_response(data=FamilyJoinRequestSerializer(reqs, many=True).data)

    def post(self, request, id=None, slug=None):
        """Submits a request to join a discoverable (RESTRICTED) family workspace."""
        family = (
            Family.objects.filter(slug=slug, status=Family.FamilyStatus.ACTIVE).first()
            if slug
            else Family.objects.filter(id=id, status=Family.FamilyStatus.ACTIVE).first()
        )
        if not family:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Family workspace not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        privacy = str((family.settings or {}).get('privacy') or 'PRIVATE').upper()
        if privacy != 'RESTRICTED':
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "FORBIDDEN",
                        "message": "This family workspace is private and only accepts direct invitations.",
                    },
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if FamilyMembership.objects.filter(
            family=family, user=request.user, status=FamilyMembership.MembershipStatus.ACTIVE
        ).exists():
            return Response(
                {"success": False, "error": {"code": "ALREADY_MEMBER", "message": "You are already an active member of this family workspace."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if FamilyJoinRequest.objects.filter(
            family=family, requester=request.user, status=FamilyJoinRequest.RequestStatus.PENDING
        ).exists():
            return Response(
                {"success": False, "error": {"code": "DUPLICATE_REQUEST", "message": "You already have a pending join request for this family workspace."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        recent_decline = FamilyJoinRequest.objects.filter(
            family=family,
            requester=request.user,
            status=FamilyJoinRequest.RequestStatus.DECLINED,
        ).order_by('-reviewed_at', '-created_at').first()
        if recent_decline:
            declined_at = recent_decline.reviewed_at or recent_decline.created_at
            if declined_at and (timezone.now() - declined_at) < timedelta(hours=24):
                return Response(
                    {
                        "success": False,
                        "error": {
                            "code": "REQUEST_COOLDOWN",
                            "message": "Your previous request was declined recently. Please wait 24 hours before requesting again.",
                        },
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )

        kinship_note = str(request.data.get('kinship_note') or '').strip()[:150]
        message = str(request.data.get('message') or '').strip()[:1000]
        join_req = FamilyJoinRequest.objects.create(
            family=family,
            requester=request.user,
            kinship_note=kinship_note,
            message=message,
        )

        managers = FamilyMembership.objects.filter(
            family=family,
            status=FamilyMembership.MembershipStatus.ACTIVE,
            role__code__in=[
                FamilyRole.SystemRole.OWNER,
                FamilyRole.SystemRole.LEGACY_STEWARD,
                FamilyRole.SystemRole.ADMIN,
            ],
        ).select_related('user')
        for m in managers:
            create_notification(
                family=family,
                recipient=m.user,
                actor=request.user,
                category=Notification.Category.INVITE,
                title="New Family Join Request",
                description=f"{request.user.full_name} ({request.user.email}) requested to join {family.name}.",
                action_url=f"/{family.slug}/members",
            )

        return success_response(
            data=FamilyJoinRequestSerializer(join_req).data,
            message="Join request sent to family administrators for approval.",
            status_code=status.HTTP_201_CREATED,
        )


class FamilyJoinRequestActionView(APIView):
    permission_classes = [IsFamilyAdmin]

    def post(self, request, request_id, action, id=None, slug=None):
        """Approves or declines a pending join request (Admin / Owner / Steward)."""
        family = request.family
        join_req = FamilyJoinRequest.objects.filter(
            id=request_id,
            family=family,
            status=FamilyJoinRequest.RequestStatus.PENDING,
        ).select_related('requester').first()
        if not join_req:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Pending join request not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        act = action.lower()
        review_notes = str(request.data.get('review_notes') or '').strip()

        if act == 'approve':
            ensure_system_roles_exist()
            requested_role_code = str(request.data.get('role') or FamilyRole.SystemRole.VIEWER).strip().upper()
            allowed_roles = {
                FamilyRole.SystemRole.ADMIN,
                FamilyRole.SystemRole.EDITOR,
                FamilyRole.SystemRole.REVIEWER,
                FamilyRole.SystemRole.VIEWER,
            }
            if requested_role_code not in allowed_roles:
                requested_role_code = FamilyRole.SystemRole.VIEWER
            role_obj = FamilyRole.objects.get(code=requested_role_code)

            with transaction.atomic():
                membership, created = FamilyMembership.objects.get_or_create(
                    family=family,
                    user=join_req.requester,
                    defaults={
                        'role': role_obj,
                        'nickname': join_req.kinship_note or None,
                        'status': FamilyMembership.MembershipStatus.ACTIVE,
                    },
                )
                if not created:
                    membership.status = FamilyMembership.MembershipStatus.ACTIVE
                    membership.role = role_obj
                    membership.joined_at = timezone.now()
                    update_fields = ['status', 'role', 'joined_at']
                    if join_req.kinship_note:
                        membership.nickname = join_req.kinship_note
                        update_fields.append('nickname')
                    membership.save(update_fields=update_fields)

                join_req.status = FamilyJoinRequest.RequestStatus.APPROVED
                join_req.reviewed_by = request.user
                join_req.reviewed_at = timezone.now()
                join_req.review_notes = review_notes
                join_req.save()

            from apps.messaging.services import sync_user_to_default_chat_group
            sync_user_to_default_chat_group(family, join_req.requester, added_by=request.user)

            create_notification(
                family=family,
                recipient=join_req.requester,
                actor=request.user,
                category=Notification.Category.INVITE,
                title="Family Join Request Approved",
                description=f"Your request to join {family.name} has been approved.",
                action_url=f"/{family.slug}/dashboard",
            )
            return success_response(
                data=FamilyJoinRequestSerializer(join_req).data,
                message=f"{join_req.requester.full_name} added to {family.name}.",
            )

        if act in ('reject', 'decline'):
            join_req.status = FamilyJoinRequest.RequestStatus.DECLINED
            join_req.reviewed_by = request.user
            join_req.reviewed_at = timezone.now()
            join_req.review_notes = review_notes
            join_req.save()

            create_notification(
                family=family,
                recipient=join_req.requester,
                actor=request.user,
                category=Notification.Category.INVITE,
                title="Family Join Request Declined",
                description=f"Your request to join {family.name} was not approved.",
                action_url="/families/join",
            )
            return success_response(
                data=FamilyJoinRequestSerializer(join_req).data,
                message="Join request declined.",
            )

        return Response(
            {"success": False, "error": {"code": "BAD_REQUEST", "message": "Action must be 'approve' or 'reject'."}},
            status=status.HTTP_400_BAD_REQUEST,
        )


class FamilyAnalyticsView(APIView):
    """Real PostgreSQL analytics scoped strictly to the currently selected Family Workspace."""
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        if not has_family_permission(request.family_membership, 'dashboard.view'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Dashboard & Analytics access is restricted to the Family Legacy Steward (or explicitly permitted roles)."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        from apps.common.ai_insights import get_active_ai_provider
        from apps.families.analytics import build_family_analytics

        range_param = request.query_params.get('range', '30d')
        date_from = request.query_params.get('date_from')
        date_to = request.query_params.get('date_to')
        try:
            payload = build_family_analytics(
                family=request.family,
                range_param=range_param,
                date_from_raw=date_from,
                date_to_raw=date_to,
            )
        except ValueError as exc:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        active_provider = get_active_ai_provider()
        payload["ai_configured"] = bool(active_provider)
        payload["active_ai_provider"] = active_provider
        return success_response(data=payload)


class FamilyAnalyticsAiInsightsView(APIView):
    """Tenant-isolated AI Analytics Assistant scoped strictly to the currently selected Family Workspace."""
    permission_classes = [IsFamilyMember]
    throttle_scope = 'ai_insights'

    def post(self, request, id=None, slug=None):
        if not has_family_permission(request.family_membership, 'dashboard.view'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Dashboard AI Analytics is restricted to the Family Legacy Steward (or explicitly permitted roles)."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        from apps.common.ai_insights import AIInsightsError, ask_analytics_ai
        from apps.families.analytics import build_family_ai_context, build_family_analytics

        question = request.data.get('question', '')
        range_param = request.data.get('range') or request.query_params.get('range', '30d')
        date_from = request.data.get('date_from') or request.query_params.get('date_from')
        date_to = request.data.get('date_to') or request.query_params.get('date_to')
        history = request.data.get('history')

        try:
            analytics_payload = build_family_analytics(
                family=request.family,
                range_param=range_param,
                date_from_raw=date_from,
                date_to_raw=date_to,
            )
        except ValueError as exc:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        context_payload = build_family_ai_context(analytics_payload)
        try:
            result = ask_analytics_ai(
                scope_label='family_workspace',
                scope_id=str(request.family.id),
                context_payload=context_payload,
                question=question,
                history=history,
            )
        except AIInsightsError as exc:
            message = str(exc)
            if exc.code == "AI_PROVIDER_NOT_CONFIGURED":
                message = "The AI assistant is not available right now."
            return Response(
                {"success": False, "error": {"code": exc.code, "message": message}},
                status=exc.status_code,
            )

        return success_response(
            data={
                "answer": result["answer"],
                "provider": result["provider"],
                "model": result["model"],
                "cached": result["cached"],
                "range": analytics_payload["range"],
                "date_from": analytics_payload["date_from"],
                "date_to": analytics_payload["date_to"],
            },
            message="Family workspace AI insights generated.",
        )

