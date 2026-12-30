from rest_framework import serializers
from apps.families.models import FamilyMembership
from apps.media_storage.object_store import sign_media_url
from apps.messaging.models import FamilyChatGroup, FamilyChatMember, FamilyChatMessage


class FamilyChatMemberSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source='user.id', read_only=True)
    full_name = serializers.CharField(source='user.full_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    avatar_url = serializers.SerializerMethodField()
    family_role = serializers.SerializerMethodField()

    class Meta:
        model = FamilyChatMember
        fields = [
            'id',
            'user_id',
            'full_name',
            'email',
            'avatar_url',
            'role',
            'family_role',
            'joined_at',
        ]

    def get_avatar_url(self, obj):
        return ''

    def get_family_role(self, obj):
        fam_map = self.context.get('family_role_map')
        if fam_map is not None:
            return fam_map.get(str(obj.user_id), '')
        m = FamilyMembership.objects.filter(
            family=obj.group.family,
            user=obj.user,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        ).select_related('role').first()
        return m.role.name if m else ''


class FamilyChatMessageSerializer(serializers.ModelSerializer):
    sender_id = serializers.UUIDField(source='sender.id', read_only=True, allow_null=True)
    sender_name = serializers.SerializerMethodField()
    sender_role = serializers.SerializerMethodField()
    attachment_url = serializers.SerializerMethodField()
    reply_preview = serializers.SerializerMethodField()

    class Meta:
        model = FamilyChatMessage
        fields = [
            'id',
            'group_id',
            'sender_id',
            'sender_name',
            'sender_role',
            'text',
            'attachment_url',
            'attachment_name',
            'attachment_type',
            'attachment_mime',
            'attachment_size',
            'reply_to_id',
            'reply_preview',
            'is_pinned',
            'reactions',
            'is_deleted',
            'created_at',
            'edited_at',
        ]

    def get_sender_name(self, obj):
        if not obj.sender:
            return 'Former Member'
        return obj.sender.full_name or obj.sender.email

    def get_sender_role(self, obj):
        if not obj.sender_id:
            return 'MEMBER'
        role_map = self.context.get('chat_role_map') or {}
        return role_map.get(str(obj.sender_id), 'MEMBER')

    def get_attachment_url(self, obj):
        if obj.is_deleted or not obj.media_asset_id:
            return ''
        family = self.context.get('family') or obj.group.family
        raw = f"/api/v1/families/by-slug/{family.slug}/chat/media/{obj.media_asset_id}/"
        return sign_media_url(raw)

    def get_reply_preview(self, obj):
        if not obj.reply_to_id or not obj.reply_to:
            return None
        target = obj.reply_to
        if target.is_deleted:
            return {
                'id': str(target.id),
                'sender_name': target.sender.full_name if target.sender else 'Member',
                'text': 'Message deleted',
            }
        snippet = (target.text or '').strip()
        if not snippet and target.attachment_name:
            snippet = f"[{target.attachment_type}] {target.attachment_name}"
        return {
            'id': str(target.id),
            'sender_name': (target.sender.full_name or target.sender.email) if target.sender else 'Member',
            'text': snippet[:120],
        }


class FamilyChatGroupSerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField()
    my_role = serializers.SerializerMethodField()
    is_group_admin = serializers.SerializerMethodField()
    is_joined = serializers.SerializerMethodField()
    can_add_members = serializers.SerializerMethodField()
    member_count = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()

    class Meta:
        model = FamilyChatGroup
        fields = [
            'id',
            'name',
            'description',
            'visibility',
            'is_default',
            'created_by_id',
            'created_by_name',
            'my_role',
            'is_group_admin',
            'is_joined',
            'can_add_members',
            'member_count',
            'unread_count',
            'last_message',
            'created_at',
            'updated_at',
        ]

    def get_created_by_name(self, obj):
        return (obj.created_by.full_name or obj.created_by.email) if obj.created_by else ''

    def _my_membership(self, obj):
        my_map = self.context.get('my_member_map') or {}
        return my_map.get(str(obj.id))

    def get_my_role(self, obj):
        m = self._my_membership(obj)
        return m.role if m else 'MEMBER'

    def get_is_group_admin(self, obj):
        m = self._my_membership(obj)
        request = self.context.get('request')
        uid = getattr(getattr(request, 'user', None), 'id', None) if request else None
        return bool((m and m.role == FamilyChatMember.MemberRole.ADMIN) or (uid and obj.created_by_id == uid))

    def get_is_joined(self, obj):
        return bool(self._my_membership(obj))

    def get_can_add_members(self, obj):
        if obj.visibility == FamilyChatGroup.Visibility.PUBLIC:
            return True
        return self.get_is_group_admin(obj)

    def get_member_count(self, obj):
        return obj.members.count()

    def get_unread_count(self, obj):
        m = self._my_membership(obj)
        if not m:
            return 0
        qs = obj.messages.filter(is_deleted=False)
        if m.last_read_at:
            qs = qs.filter(created_at__gt=m.last_read_at)
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            qs = qs.exclude(sender=request.user)
        return qs.count()

    def get_last_message(self, obj):
        msg = obj.messages.filter(is_deleted=False).select_related('sender').order_by('-created_at').first()
        if not msg:
            return None
        preview = (msg.text or '').strip()
        if not preview and msg.attachment_name:
            preview = f"[{msg.attachment_type}] {msg.attachment_name}"
        return {
            'id': str(msg.id),
            'sender_name': (msg.sender.full_name or msg.sender.email) if msg.sender else 'Member',
            'text': preview[:100],
            'created_at': msg.created_at.isoformat(),
        }
