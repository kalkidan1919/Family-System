from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import status, permissions
from rest_framework.views import APIView
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema, OpenApiResponse
from apps.common.responses import success_response
from apps.accounts.services import EmailDeliveryError
from apps.families.models import Family, FamilyMembership, FamilyRole, FamilyInvitation
from apps.families.permissions import (
    IsFamilyMember, IsFamilyAdmin, IsFamilyOwner, IsNonPlatformAdminUser,
    IsFamilyMemberDirectoryAllowed, get_membership_permission_codes,
    is_steward_equivalent,
)
from apps.families.serializers import (
    FamilySerializer, FamilyMembershipSerializer, CreateFamilySerializer,
    UpdateFamilySerializer, InviteMemberSerializer, UpdateMemberRoleSerializer,
    InvitationDetailSerializer, FamilyInvitationListSerializer,
)
from apps.families.services import (
    create_family_workspace, create_family_invitation, resend_family_invitation,
    send_family_invitation_email, accept_family_invitation, hash_token,
    InvitationEmailMismatchError,
)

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
            privacy_level=serializer.validated_data.get('privacy_level', ''),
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
        "can_manage_billing": is_creator_equivalent or ('billing.manage' in perms),
        "can_view_members": 'members.view' in perms,
        "can_manage_members": 'members.manage' in perms,
        "can_manage_settings": 'settings.manage' in perms,
        "can_manage_legacy": is_creator_equivalent or ('legacy.manage' in perms),
        "language_mode": (membership.family.settings or {}).get("language_mode", "AMHARIC_ENGLISH"),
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
            family.origin_country = vdata['origin_country']
        if 'settings' in vdata:
            merged_settings = dict(family.settings or {})
            merged_settings.update(vdata['settings'])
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
            {"success": False, "error": {"code": "EMAIL_DELIVERY_FAILED", "message": str(exc)}},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    return success_response(
        data={
            "invitation_id": invitation.id,
            "email": invitation.email,
            "role": invitation.role.name,
            "invitation_token": raw_token,
            "invitation_url": f"{frontend_url}/invitations/{raw_token}",
            "steward_nomination_id": str(nomination.id) if nomination else None,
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
                {"success": False, "error": {"code": "EMAIL_DELIVERY_FAILED", "message": str(exc)}},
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
        """Updates a member's role or nickname."""
        membership = FamilyMembership.objects.filter(id=member_id, family=request.family).first()
        if not membership:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Member not found."}}, status=status.HTTP_404_NOT_FOUND)

        if is_steward_equivalent(membership) and not is_steward_equivalent(request.family_membership):
            return Response({"success": False, "error": {"code": "FORBIDDEN", "message": "Cannot modify Owner or Family Legacy Steward role."}}, status=status.HTTP_403_FORBIDDEN)

        serializer = UpdateMemberRoleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        target_role_code = serializer.validated_data['role']
        if target_role_code in {FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.LEGACY_STEWARD}:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Use the Family Legacy nomination workflow to designate a Family Legacy Steward."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        new_role = FamilyRole.objects.get(code=target_role_code)
        membership.role = new_role
        if 'nickname' in serializer.validated_data:
            membership.nickname = serializer.validated_data['nickname']
        membership.save()

        return success_response(data=FamilyMembershipSerializer(membership).data, message="Member role updated.")

    def delete(self, request, member_id, id=None, slug=None):
        """Removes a member from the workspace."""
        membership = FamilyMembership.objects.filter(id=member_id, family=request.family).first()
        if not membership:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Member not found."}}, status=status.HTTP_404_NOT_FOUND)

        if is_steward_equivalent(membership):
            return Response({"success": False, "error": {"code": "FORBIDDEN", "message": "Family Owner or Legacy Steward cannot be removed."}}, status=status.HTTP_403_FORBIDDEN)

        membership.status = FamilyMembership.MembershipStatus.LEFT
        membership.save(update_fields=['status'])
        return success_response(message="Member removed from family workspace.")

class InvitationInspectView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request, token):
        """Publicly verifies an invitation token and returns family title & role preview."""
        token_h = hash_token(token)
        invitation = FamilyInvitation.objects.filter(
            token_hash=token_h,
            status=FamilyInvitation.InvitationStatus.PENDING
        ).select_related('family', 'role', 'invited_by').first()

        if not invitation or not invitation.is_valid:
            return Response({"success": False, "error": {"code": "INVALID_TOKEN", "message": "This invitation link is invalid or has expired."}}, status=status.HTTP_404_NOT_FOUND)

        return success_response(data=InvitationDetailSerializer(invitation).data)

class InvitationAcceptView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsNonPlatformAdminUser]

    def post(self, request, token):
        """Authenticated acceptance of an invitation token."""
        try:
            membership = accept_family_invitation(token, request.user)
        except InvitationEmailMismatchError as e:
            return Response({"success": False, "error": {"code": "INVITATION_EMAIL_MISMATCH", "message": str(e)}}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as e:
            return Response({"success": False, "error": {"code": "INVALID_INVITATION", "message": str(e)}}, status=status.HTTP_400_BAD_REQUEST)

        return success_response(
            data={"family_slug": membership.family.slug, "family_name": membership.family.name},
            message=f"Welcome to the {membership.family.name} family workspace!"
        )

class InvitationDeclineView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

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

        return success_response(data={
            "family_id": family.id,
            "family_name": family.name,
            "family_slug": family.slug,
            "origin_city": family.origin_city,
            "origin_country": family.origin_country,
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
        """Scoped workspace search across confirmed Persons, Stories, Memories, and Events."""
        from django.db.models import Q
        from apps.genealogy.services import search_family_persons
        from apps.heritage.models import Story
        from apps.memories.models import Memory
        from apps.events.models import Event

        family = request.family
        query = (request.query_params.get('q') or request.query_params.get('search') or '').strip()
        if not query:
            return success_response(data={"persons": [], "stories": [], "memories": [], "events": []})

        persons = search_family_persons(family.id, query)[:8]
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
            "persons": [
                {
                    "id": str(p.id),
                    "full_name": p.full_name,
                    "amharic_name": p.amharic_name,
                    "birth_year": p.birth_year,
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

