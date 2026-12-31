import json
from django.db import transaction
from django.db.models import Q
from django.http import Http404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import permissions, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.responses import success_response
from apps.families.models import Family, FamilyMembership
from apps.families.permissions import (
    IsFamilyMember,
    is_family_manager,
    is_steward_equivalent,
)
from apps.media_storage.models import MediaAsset
from apps.media_storage.object_store import (
    is_authorized_family_media_request,
    open_storage_response,
)
from apps.media_storage.services import (
    delete_media_asset_and_file,
    inspect_uploaded_binary,
    save_uploaded_media_file,
)


def _save_group_avatar_asset(family: Family, file_obj, user) -> MediaAsset:
    """Validates an uploaded group avatar is a real image binary before saving to object storage."""
    inspect_uploaded_binary(file_obj, allowed_categories=(MediaAsset.MediaType.IMAGE,))
    return save_uploaded_media_file(family=family, file_obj=file_obj, user=user)
from apps.messaging.models import FamilyChatGroup, FamilyChatMember, FamilyChatMessage
from apps.messaging.serializers import (
    FamilyChatGroupSerializer,
    FamilyChatMemberSerializer,
    FamilyChatMessageSerializer,
    user_avatar_url,
)
from apps.messaging.services import (
    create_family_chat_group,
    ensure_default_family_chat_group,
    get_or_create_direct_chat_group,
    is_group_admin_user,
)


def _get_active_family_group(family: Family, group_id):
    return FamilyChatGroup.objects.filter(
        id=group_id,
        family=family,
        is_active=True,
    ).select_related('created_by').first()


def _get_group_membership(group: FamilyChatGroup, user):
    return FamilyChatMember.objects.filter(group=group, user=user).first()


def _can_admin_group(group: FamilyChatGroup, family_membership: FamilyMembership, user) -> bool:
    return (
        group.created_by_id == getattr(user, 'id', None)
        or is_group_admin_user(group, user)
        or is_steward_equivalent(family_membership)
    )


def _build_family_roster_payload(family: Family) -> list[dict]:
    memberships = FamilyMembership.objects.filter(
        family=family,
        status=FamilyMembership.MembershipStatus.ACTIVE,
    ).select_related('user', 'user__profile', 'role').order_by('joined_at')
    return [
        {
            'user_id': str(m.user_id),
            'full_name': m.user.full_name or m.user.email,
            'email': m.user.email,
            'avatar_url': user_avatar_url(m.user),
            'family_role': m.role.name,
            'family_role_code': m.role.code,
        }
        for m in memberships
    ]


def _build_family_role_map(family: Family) -> dict[str, str]:
    return {
        str(m.user_id): m.role.name
        for m in FamilyMembership.objects.filter(
            family=family,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        ).select_related('role')
    }


def _build_dm_other_map(groups, current_user_id) -> dict[str, FamilyChatMember]:
    dm_ids = [g.id for g in groups if g.is_direct]
    if not dm_ids:
        return {}
    dm_members = (
        FamilyChatMember.objects.filter(group_id__in=dm_ids)
        .select_related('user', 'user__profile')
        .all()
    )
    out: dict[str, FamilyChatMember] = {}
    for m in dm_members:
        gid = str(m.group_id)
        if m.user_id != current_user_id:
            out[gid] = m
        elif gid not in out:
            out[gid] = m
    return out


def _parse_member_ids(request_data) -> list[str]:
    if hasattr(request_data, 'getlist'):
        raw_list = request_data.getlist('member_ids')
        if len(raw_list) == 1 and isinstance(raw_list[0], str) and raw_list[0].strip().startswith('['):
            try:
                parsed = json.loads(raw_list[0])
                if isinstance(parsed, list):
                    return [str(x) for x in parsed if x]
            except ValueError:
                pass
        if raw_list:
            return [str(x) for x in raw_list if x]
    raw = request_data.get('member_ids') or []
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(x) for x in parsed if x]
        except ValueError:
            return [x.strip() for x in raw.split(',') if x.strip()]
    if isinstance(raw, list):
        return [str(x) for x in raw if x]
    return []


class ChatGroupListCreateView(APIView):
    permission_classes = [IsFamilyMember]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, id=None, slug=None):
        """
        Lists common/custom family chat groups & DMs the caller belongs to plus any discoverable PUBLIC groups
        in the family workspace. Everyone in the family can create groups.
        """
        family = request.family
        ensure_default_family_chat_group(family, actor=request.user)

        my_memberships = FamilyChatMember.objects.filter(
            group__family=family,
            group__is_active=True,
            user=request.user,
        ).select_related('group', 'group__created_by', 'group__avatar_media')

        my_member_map = {str(m.group_id): m for m in my_memberships}
        groups = [m.group for m in my_memberships]

        public_unjoined = FamilyChatGroup.objects.filter(
            family=family,
            is_active=True,
            is_direct=False,
            visibility=FamilyChatGroup.Visibility.PUBLIC,
        ).exclude(id__in=[g.id for g in groups]).select_related('created_by', 'avatar_media')
        groups.extend(list(public_unjoined))
        groups.sort(
            key=lambda g: (
                not bool(getattr(my_member_map.get(str(g.id)), 'is_pinned', False)),
                not g.is_default,
                str(g.id) not in my_member_map,
                -(g.updated_at.timestamp() if g.updated_at else 0),
            )
        )

        can_create_group = True
        role_map = _build_family_role_map(family)
        dm_other_map = _build_dm_other_map(groups, request.user.id)

        serializer = FamilyChatGroupSerializer(
            groups,
            many=True,
            context={
                'request': request,
                'family': family,
                'my_member_map': my_member_map,
                'family_role_map': role_map,
                'dm_other_map': dm_other_map,
            },
        )
        return success_response(
            data={
                'groups': serializer.data,
                'can_create_group': can_create_group,
                'family_roster': _build_family_roster_payload(family),
                'current_user_id': str(request.user.id),
            }
        )

    def post(self, request, id=None, slug=None):
        """Creates a new public or private family chat group and assigns the creator as Group Admin."""
        family = request.family

        name = str(request.data.get('name') or '').strip()
        if not name:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Group name is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(name) > 120:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Group name cannot exceed 120 characters."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        description = str(request.data.get('description') or '').strip()[:500]
        visibility = str(request.data.get('visibility') or FamilyChatGroup.Visibility.PUBLIC).strip().upper()
        if visibility not in (FamilyChatGroup.Visibility.PUBLIC, FamilyChatGroup.Visibility.PRIVATE):
            visibility = FamilyChatGroup.Visibility.PUBLIC

        member_ids = _parse_member_ids(request.data)
        avatar_file = request.FILES.get('avatar') or request.FILES.get('image')
        avatar_asset = None
        if avatar_file:
            try:
                avatar_asset = _save_group_avatar_asset(family, avatar_file, request.user)
            except ValueError as exc:
                err_msg = str(exc)
                err_code = "STORAGE_QUOTA_EXCEEDED" if "quota exceeded" in err_msg.lower() else "VALIDATION_ERROR"
                return Response(
                    {"success": False, "error": {"code": err_code, "message": err_msg}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        group = create_family_chat_group(
            family=family,
            creator=request.user,
            name=name,
            description=description,
            visibility=visibility,
            initial_user_ids=member_ids,
            avatar_media=avatar_asset,
        )
        my_m = _get_group_membership(group, request.user)
        return success_response(
            data=FamilyChatGroupSerializer(
                group,
                context={'request': request, 'family': family, 'my_member_map': {str(group.id): my_m}},
            ).data,
            message=f"Group '{group.name}' created.",
            status_code=status.HTTP_201_CREATED,
        )


class ChatGroupDetailView(APIView):
    permission_classes = [IsFamilyMember]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, group_id, id=None, slug=None):
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        my_m = _get_group_membership(group, request.user)
        if not my_m:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "You are not a member of this group chat."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        role_map = _build_family_role_map(request.family)
        members_qs = group.members.select_related('user', 'user__profile').all()
        dm_other_map = _build_dm_other_map([group], request.user.id)
        return success_response(
            data={
                'group': FamilyChatGroupSerializer(
                    group,
                    context={
                        'request': request,
                        'family': request.family,
                        'my_member_map': {str(group.id): my_m},
                        'family_role_map': role_map,
                        'dm_other_map': dm_other_map,
                    },
                ).data,
                'members': FamilyChatMemberSerializer(
                    members_qs,
                    many=True,
                    context={'family_role_map': role_map},
                ).data,
            }
        )

    def patch(self, request, group_id, id=None, slug=None):
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if group.is_direct:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Direct message conversations do not have editable group settings."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not _can_admin_group(group, request.family_membership, request.user):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only a Group Admin can update group settings."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        update_fields = []
        if 'name' in request.data:
            name = str(request.data.get('name') or '').strip()
            if not name:
                return Response(
                    {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Group name cannot be empty."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            group.name = name[:120]
            update_fields.append('name')

        if 'description' in request.data:
            group.description = str(request.data.get('description') or '').strip()[:500]
            update_fields.append('description')

        if 'visibility' in request.data and not group.is_default:
            vis = str(request.data.get('visibility') or '').strip().upper()
            if vis in (FamilyChatGroup.Visibility.PUBLIC, FamilyChatGroup.Visibility.PRIVATE):
                group.visibility = vis
                update_fields.append('visibility')

        avatar_file = request.FILES.get('avatar') or request.FILES.get('image')
        remove_avatar = str(request.data.get('remove_avatar') or '').lower() in ('1', 'true', 'yes')
        old_avatar = group.avatar_media if (avatar_file or remove_avatar) else None

        if avatar_file:
            try:
                new_avatar = _save_group_avatar_asset(request.family, avatar_file, request.user)
            except ValueError as exc:
                err_msg = str(exc)
                err_code = "STORAGE_QUOTA_EXCEEDED" if "quota exceeded" in err_msg.lower() else "VALIDATION_ERROR"
                return Response(
                    {"success": False, "error": {"code": err_code, "message": err_msg}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            group.avatar_media = new_avatar
            update_fields.append('avatar_media')
        elif remove_avatar and group.avatar_media_id:
            group.avatar_media = None
            update_fields.append('avatar_media')

        if update_fields:
            group.save(update_fields=update_fields + ['updated_at'])
            if old_avatar and old_avatar.id != group.avatar_media_id:
                delete_media_asset_and_file(old_avatar)

        my_m = _get_group_membership(group, request.user)
        return success_response(
            data=FamilyChatGroupSerializer(
                group,
                context={'request': request, 'family': request.family, 'my_member_map': {str(group.id): my_m} if my_m else {}},
            ).data,
            message="Group updated.",
        )

    def delete(self, request, group_id, id=None, slug=None):
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not _can_admin_group(group, request.family_membership, request.user):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only a Group Admin can delete this group."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        if group.is_default or group.is_direct:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "This conversation cannot be deleted."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        group.is_active = False
        group.save(update_fields=['is_active', 'updated_at'])
        return success_response(message="Group archived.")


class ChatGroupMemberManageView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, group_id, id=None, slug=None):
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not _get_group_membership(group, request.user):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "You are not a member of this group chat."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        role_map = {
            str(m.user_id): m.role.name
            for m in FamilyMembership.objects.filter(
                family=request.family,
                status=FamilyMembership.MembershipStatus.ACTIVE,
            ).select_related('role')
        }
        return success_response(
            data=FamilyChatMemberSerializer(
                group.members.select_related('user').all(),
                many=True,
                context={'family_role_map': role_map},
            ).data
        )

    def post(self, request, group_id, id=None, slug=None):
        """
        Adds an active relative from this family into the group chat.
        - PUBLIC groups allow any existing member (or active workspace member) to add relatives.
        - PRIVATE groups allow only the group creator / Group Admin to add members.
        """
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        is_public = group.visibility == FamilyChatGroup.Visibility.PUBLIC
        caller_in_group = _get_group_membership(group, request.user) is not None
        if not _can_admin_group(group, request.family_membership, request.user):
            if not (is_public and caller_in_group):
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the Group Creator / Admin can add members to a private group."}},
                    status=status.HTTP_403_FORBIDDEN,
                )

        user_id = request.data.get('user_id')
        if not user_id:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "user_id is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        target_membership = FamilyMembership.objects.filter(
            family=request.family,
            user_id=user_id,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        ).select_related('user', 'role').first()
        if not target_membership:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "User is not an active member of this family workspace."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        role = str(request.data.get('role') or FamilyChatMember.MemberRole.MEMBER).upper()
        if role not in (FamilyChatMember.MemberRole.ADMIN, FamilyChatMember.MemberRole.MEMBER):
            role = FamilyChatMember.MemberRole.MEMBER

        member, created = FamilyChatMember.objects.get_or_create(
            group=group,
            user=target_membership.user,
            defaults={'role': role, 'added_by': request.user},
        )
        if not created:
            return Response(
                {"success": False, "error": {"code": "ALREADY_MEMBER", "message": "Relative is already in this group chat."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return success_response(
            data=FamilyChatMemberSerializer(
                member,
                context={'family_role_map': {str(target_membership.user_id): target_membership.role.name}},
            ).data,
            message=f"{target_membership.user.full_name or target_membership.user.email} added to {group.name}.",
            status_code=status.HTTP_201_CREATED,
        )


class ChatGroupMemberDetailView(APIView):
    permission_classes = [IsFamilyMember]

    def patch(self, request, group_id, member_id, id=None, slug=None):
        """Promotes or demotes a group member's admin status (Group Admin only)."""
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not _can_admin_group(group, request.family_membership, request.user):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only a Group Admin can update member roles."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        member = FamilyChatMember.objects.filter(id=member_id, group=group).select_related('user').first()
        if not member:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Group member not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        new_role = str(request.data.get('role') or '').upper()
        if new_role not in (FamilyChatMember.MemberRole.ADMIN, FamilyChatMember.MemberRole.MEMBER):
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Role must be ADMIN or MEMBER."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (
            member.role == FamilyChatMember.MemberRole.ADMIN
            and new_role == FamilyChatMember.MemberRole.MEMBER
            and FamilyChatMember.objects.filter(group=group, role=FamilyChatMember.MemberRole.ADMIN).count() <= 1
        ):
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "A group must keep at least one Group Admin."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        member.role = new_role
        member.save(update_fields=['role'])
        return success_response(
            data=FamilyChatMemberSerializer(member).data,
            message="Group member role updated.",
        )

    def delete(self, request, group_id, member_id, id=None, slug=None):
        """Removes a member from the group chat (Group Admin or self leaving when not sole admin)."""
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        member = FamilyChatMember.objects.filter(id=member_id, group=group).select_related('user').first()
        if not member:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Group member not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        is_self = member.user_id == request.user.id
        if not is_self and not _can_admin_group(group, request.family_membership, request.user):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only a Group Admin can remove relatives from this group."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        if (
            member.role == FamilyChatMember.MemberRole.ADMIN
            and FamilyChatMember.objects.filter(group=group, role=FamilyChatMember.MemberRole.ADMIN).count() <= 1
        ):
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Assign another Group Admin before removing the last Group Admin."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        removed_name = member.user.full_name or member.user.email
        member.delete()
        return success_response(message=f"{removed_name} removed from {group.name}.")


class ChatMessageListCreateView(APIView):
    permission_classes = [IsFamilyMember]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, group_id, id=None, slug=None):
        """Lists messages in the group chat (chronological) and marks caller's read receipt."""
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        my_m = _get_group_membership(group, request.user)
        if not my_m:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "You are not a member of this group chat."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        qs = group.messages.filter(is_deleted=False).select_related(
            'sender', 'media_asset', 'reply_to', 'reply_to__sender'
        )
        q = (request.query_params.get('q') or '').strip()
        if q:
            qs = qs.filter(Q(text__icontains=q) | Q(attachment_name__icontains=q))

        after_raw = (request.query_params.get('after') or '').strip()
        if after_raw:
            dt = parse_datetime(after_raw)
            if dt is not None:
                qs = qs.filter(created_at__gt=dt)

        messages_list = list(qs.order_by('-created_at')[:120])
        messages_list.reverse()

        prev_read_iso = my_m.last_read_at.isoformat() if my_m.last_read_at else None
        my_m.last_read_at = timezone.now()
        my_m.save(update_fields=['last_read_at'])

        chat_role_map = {
            str(m.user_id): m.role
            for m in group.members.all()
        }
        serializer = FamilyChatMessageSerializer(
            messages_list,
            many=True,
            context={'request': request, 'family': request.family, 'chat_role_map': chat_role_map},
        )
        return Response(
            {
                "success": True,
                "message": "Operation completed successfully.",
                "data": serializer.data,
                "meta": {"previous_last_read_at": prev_read_iso},
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request, group_id, id=None, slug=None):
        """Sends a text message and/or attachment into the group chat."""
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        my_m = _get_group_membership(group, request.user)
        if not my_m:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only group members can send messages."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        text = str(request.data.get('text') or '').strip()
        file_obj = request.FILES.get('file') or request.FILES.get('attachment')
        if not text and not file_obj:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Write a message or attach a file to send."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(text) > 4000:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Message cannot exceed 4000 characters."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reply_to = None
        reply_to_id = request.data.get('reply_to_id')
        if reply_to_id:
            reply_to = FamilyChatMessage.objects.filter(
                id=reply_to_id, group=group, is_deleted=False
            ).first()

        media_asset = None
        attachment_name = ''
        attachment_type = FamilyChatMessage.AttachmentType.NONE
        attachment_mime = ''
        attachment_size = 0

        if file_obj:
            try:
                media_asset = save_uploaded_media_file(
                    family=request.family,
                    file_obj=file_obj,
                    user=request.user,
                )
            except ValueError as exc:
                err_msg = str(exc)
                err_code = "STORAGE_QUOTA_EXCEEDED" if "quota exceeded" in err_msg.lower() else "VALIDATION_ERROR"
                return Response(
                    {"success": False, "error": {"code": err_code, "message": err_msg}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            attachment_name = media_asset.file_name
            attachment_type = media_asset.media_type
            attachment_mime = media_asset.mime_type
            attachment_size = media_asset.file_size_bytes

        with transaction.atomic():
            msg = FamilyChatMessage.objects.create(
                group=group,
                sender=request.user,
                text=text,
                media_asset=media_asset,
                attachment_name=attachment_name,
                attachment_type=attachment_type,
                attachment_mime=attachment_mime,
                attachment_size=attachment_size,
                reply_to=reply_to,
            )
            my_m.last_read_at = msg.created_at
            my_m.save(update_fields=['last_read_at'])
            group.updated_at = timezone.now()
            group.save(update_fields=['updated_at'])

        chat_role_map = {str(m.user_id): m.role for m in group.members.all()}
        return success_response(
            data=FamilyChatMessageSerializer(
                msg,
                context={'request': request, 'family': request.family, 'chat_role_map': chat_role_map},
            ).data,
            message="Message sent.",
            status_code=status.HTTP_201_CREATED,
        )


class ChatMessageDetailView(APIView):
    permission_classes = [IsFamilyMember]

    def patch(self, request, group_id, message_id, id=None, slug=None):
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        msg = FamilyChatMessage.objects.filter(
            id=message_id, group=group, is_deleted=False
        ).select_related('sender', 'media_asset').first()
        if not msg:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Message not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if msg.sender_id != request.user.id:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the sender can edit a message."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        new_text = str(request.data.get('text') or '').strip()
        if not new_text and not msg.media_asset_id:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Message text cannot be empty."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        msg.text = new_text[:4000]
        msg.edited_at = timezone.now()
        msg.save(update_fields=['text', 'edited_at'])
        chat_role_map = {str(m.user_id): m.role for m in group.members.all()}
        return success_response(
            data=FamilyChatMessageSerializer(
                msg,
                context={'request': request, 'family': request.family, 'chat_role_map': chat_role_map},
            ).data,
            message="Message updated.",
        )

    def delete(self, request, group_id, message_id, id=None, slug=None):
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        msg = FamilyChatMessage.objects.filter(
            id=message_id, group=group, is_deleted=False
        ).select_related('media_asset').first()
        if not msg:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Message not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if msg.sender_id != request.user.id and not _can_admin_group(group, request.family_membership, request.user):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the sender or a Group Admin can delete this message."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        with transaction.atomic():
            asset = msg.media_asset
            msg.is_deleted = True
            msg.text = ''
            msg.media_asset = None
            msg.save(update_fields=['is_deleted', 'text', 'media_asset'])
            if asset:
                delete_media_asset_and_file(asset)

        return success_response(message="Message deleted.")


class ChatGroupJoinView(APIView):
    """Allows any active family workspace member to join a PUBLIC group chat."""
    permission_classes = [IsFamilyMember]

    def post(self, request, group_id, id=None, slug=None):
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if group.visibility != FamilyChatGroup.Visibility.PUBLIC:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "This group is private. Ask the group admin to add you."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        FamilyChatMember.objects.get_or_create(
            group=group,
            user=request.user,
            defaults={'role': FamilyChatMember.MemberRole.MEMBER, 'added_by': request.user},
        )
        my_m = _get_group_membership(group, request.user)
        return success_response(
            data=FamilyChatGroupSerializer(
                group,
                context={'request': request, 'my_member_map': {str(group.id): my_m}},
            ).data,
            message=f"Joined {group.name}.",
        )


class ChatMessageReactView(APIView):
    """Toggles an emoji reaction for the authenticated group member on a message."""
    permission_classes = [IsFamilyMember]

    def post(self, request, group_id, message_id, id=None, slug=None):
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not _get_group_membership(group, request.user):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only group members can react to messages."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        msg = FamilyChatMessage.objects.filter(
            id=message_id, group=group, is_deleted=False
        ).first()
        if not msg:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Message not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        emoji = str(request.data.get('emoji') or '').strip()[:12]
        if not emoji:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Emoji is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        uid = str(request.user.id)
        reactions = dict(msg.reactions or {})
        users = list(reactions.get(emoji) or [])
        if uid in users:
            users = [u for u in users if u != uid]
        else:
            users.append(uid)
        if users:
            reactions[emoji] = users
        else:
            reactions.pop(emoji, None)
        msg.reactions = reactions
        msg.save(update_fields=['reactions'])

        chat_role_map = {str(m.user_id): m.role for m in group.members.all()}
        return success_response(
            data=FamilyChatMessageSerializer(
                msg,
                context={'request': request, 'family': request.family, 'chat_role_map': chat_role_map},
            ).data,
        )


class ChatMessagePinView(APIView):
    """Toggles pinned state on a group chat message (Group members in public groups, Group Admin in private)."""
    permission_classes = [IsFamilyMember]

    def post(self, request, group_id, message_id, id=None, slug=None):
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        my_m = _get_group_membership(group, request.user)
        if not my_m:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only group members can view or pin messages."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        if group.visibility == FamilyChatGroup.Visibility.PRIVATE and not _can_admin_group(group, request.family_membership, request.user):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only a Group Admin can pin messages in a private group."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        msg = FamilyChatMessage.objects.filter(
            id=message_id, group=group, is_deleted=False
        ).first()
        if not msg:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Message not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        msg.is_pinned = not msg.is_pinned
        msg.save(update_fields=['is_pinned'])
        chat_role_map = {str(m.user_id): m.role for m in group.members.all()}
        return success_response(
            data=FamilyChatMessageSerializer(
                msg,
                context={'request': request, 'family': request.family, 'chat_role_map': chat_role_map},
            ).data,
            message="Message pinned." if msg.is_pinned else "Message unpinned.",
        )


class ChatMediaServeView(APIView):
    """
    Streams shared group chat attachments after checking family membership or signed ?sig= URL token.
    Allows browser <img> and <audio> elements to load chat media safely across environments.
    """
    permission_classes = [permissions.AllowAny]

    def get(self, request, asset_id, id=None, slug=None):
        family = (
            Family.objects.filter(slug=slug).first()
            if slug
            else Family.objects.filter(id=id).first()
        )
        if not family or not is_authorized_family_media_request(request, family):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Not authorized to view this attachment."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        msg = FamilyChatMessage.objects.filter(
            group__family=family,
            media_asset_id=asset_id,
            is_deleted=False,
        ).select_related('media_asset', 'group').first()
        if not msg or not msg.media_asset:
            raise Http404("Chat attachment not found.")

        if request.user and getattr(request.user, 'is_authenticated', False):
            if not FamilyChatMember.objects.filter(group=msg.group, user=request.user).exists():
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "Only members of this group chat can view its attachments."}},
                    status=status.HTTP_403_FORBIDDEN,
                )

        asset: MediaAsset = msg.media_asset
        return open_storage_response(
            asset.storage_key,
            content_type=asset.mime_type or 'application/octet-stream',
            range_header=request.headers.get('Range'),
            is_private=True,
            bucket_name=asset.storage_bucket if asset.storage_bucket != 'local-media-vault' else None,
        )


class ChatDirectMessageStartView(APIView):
    """Starts or resumes a 1-on-1 private Direct Message conversation with another workspace relative."""
    permission_classes = [IsFamilyMember]

    def post(self, request, id=None, slug=None):
        user_id = request.data.get('user_id')
        if not user_id:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "user_id is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if str(user_id) == str(request.user.id):
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Select another family member to message."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        target_membership = FamilyMembership.objects.filter(
            family=request.family,
            user_id=user_id,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        ).select_related('user', 'user__profile', 'role').first()
        if not target_membership:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "User is not an active member of this family workspace."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        group = get_or_create_direct_chat_group(request.family, request.user, target_membership.user)
        my_m = _get_group_membership(group, request.user)
        role_map = _build_family_role_map(request.family)
        dm_other_map = _build_dm_other_map([group], request.user.id)
        return success_response(
            data=FamilyChatGroupSerializer(
                group,
                context={
                    'request': request,
                    'family': request.family,
                    'my_member_map': {str(group.id): my_m} if my_m else {},
                    'family_role_map': role_map,
                    'dm_other_map': dm_other_map,
                },
            ).data,
            message="Direct conversation ready.",
        )


class ChatGroupPreferenceView(APIView):
    """Updates caller's per-conversation pin, mute, and archive flags."""
    permission_classes = [IsFamilyMember]

    def patch(self, request, group_id, id=None, slug=None):
        group = _get_active_family_group(request.family, group_id)
        if not group:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Chat group not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        my_m = _get_group_membership(group, request.user)
        if not my_m:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "You are not a member of this conversation."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        update_fields = []
        for field in ('is_pinned', 'is_muted', 'is_archived'):
            if field in request.data:
                setattr(my_m, field, bool(request.data.get(field)))
                update_fields.append(field)
        if update_fields:
            my_m.save(update_fields=update_fields)

        role_map = _build_family_role_map(request.family)
        dm_other_map = _build_dm_other_map([group], request.user.id)
        return success_response(
            data=FamilyChatGroupSerializer(
                group,
                context={
                    'request': request,
                    'family': request.family,
                    'my_member_map': {str(group.id): my_m},
                    'family_role_map': role_map,
                    'dm_other_map': dm_other_map,
                },
            ).data,
            message="Conversation preferences updated.",
        )


class ChatMarkAllReadView(APIView):
    """Marks all joined conversations in this family workspace as read for the caller."""
    permission_classes = [IsFamilyMember]

    def post(self, request, id=None, slug=None):
        FamilyChatMember.objects.filter(
            group__family=request.family,
            group__is_active=True,
            user=request.user,
        ).update(last_read_at=timezone.now())
        return success_response(message="All family conversations marked as read.")


class ChatGroupAvatarServeView(APIView):
    """Streams a custom chat group's avatar image securely after checking authorization."""
    permission_classes = [permissions.AllowAny]

    def get(self, request, group_id, id=None, slug=None):
        family = (
            Family.objects.filter(slug=slug).first()
            if slug
            else Family.objects.filter(id=id).first()
        )
        if not family or not is_authorized_family_media_request(request, family):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Not authorized to view this group photo."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        group = FamilyChatGroup.objects.filter(
            id=group_id,
            family=family,
            is_active=True,
        ).select_related('avatar_media').first()
        if not group or not group.avatar_media:
            raise Http404("Group avatar not found.")

        asset = group.avatar_media
        return open_storage_response(
            asset.storage_key,
            content_type=asset.mime_type or 'image/jpeg',
            range_header=request.headers.get('Range'),
            is_private=True,
            bucket_name=asset.storage_bucket if asset.storage_bucket != 'local-media-vault' else None,
        )
