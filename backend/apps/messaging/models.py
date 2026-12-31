import uuid
from django.conf import settings
from django.db import models
from django.utils.translation import gettext_lazy as _


class FamilyChatGroup(models.Model):
    """
    Telegram-style common group chat inside a Family Workspace.
    Workspace creators automatically become ADMIN of the default Family Circle group.
    """
    class Visibility(models.TextChoices):
        PUBLIC = 'PUBLIC', _('Public')
        PRIVATE = 'PRIVATE', _('Private')

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    family = models.ForeignKey(
        'families.Family',
        on_delete=models.CASCADE,
        related_name='chat_groups',
    )
    name = models.CharField(max_length=120, default='Family Circle')
    description = models.TextField(blank=True, default='')
    visibility = models.CharField(
        max_length=15,
        choices=Visibility.choices,
        default=Visibility.PUBLIC,
        db_index=True,
    )
    is_default = models.BooleanField(default=False)
    is_direct = models.BooleanField(default=False, db_index=True)
    dm_pair_key = models.CharField(max_length=80, blank=True, default='', db_index=True)
    avatar_media = models.ForeignKey(
        'media_storage.MediaAsset',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='chat_group_avatars',
    )
    is_active = models.BooleanField(default=True, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name='created_chat_groups',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'family_chat_groups'
        ordering = ['-is_default', 'created_at']

    def __str__(self):
        return f"{self.family.name} · {self.name}"


class FamilyChatMember(models.Model):
    class MemberRole(models.TextChoices):
        ADMIN = 'ADMIN', _('Group Admin')
        MEMBER = 'MEMBER', _('Member')

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(
        FamilyChatGroup,
        on_delete=models.CASCADE,
        related_name='members',
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='chat_memberships',
    )
    role = models.CharField(
        max_length=20,
        choices=MemberRole.choices,
        default=MemberRole.MEMBER,
    )
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='+',
    )
    joined_at = models.DateTimeField(auto_now_add=True)
    last_read_at = models.DateTimeField(null=True, blank=True)
    is_pinned = models.BooleanField(default=False)
    is_muted = models.BooleanField(default=False)
    is_archived = models.BooleanField(default=False)

    class Meta:
        db_table = 'family_chat_members'
        ordering = ['joined_at']
        constraints = [
            models.UniqueConstraint(
                fields=['group', 'user'],
                name='uniq_family_chat_group_user',
            )
        ]

    def __str__(self):
        return f"{self.user_id} in {self.group_id} ({self.role})"


class FamilyChatMessage(models.Model):
    class AttachmentType(models.TextChoices):
        NONE = 'NONE', _('None')
        IMAGE = 'IMAGE', _('Image')
        VIDEO = 'VIDEO', _('Video')
        AUDIO = 'AUDIO', _('Audio')
        DOCUMENT = 'DOCUMENT', _('Document')

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(
        FamilyChatGroup,
        on_delete=models.CASCADE,
        related_name='messages',
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name='sent_chat_messages',
    )
    text = models.TextField(blank=True, default='')
    media_asset = models.ForeignKey(
        'media_storage.MediaAsset',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='chat_messages',
    )
    attachment_name = models.CharField(max_length=255, blank=True, default='')
    attachment_type = models.CharField(
        max_length=20,
        choices=AttachmentType.choices,
        default=AttachmentType.NONE,
    )
    attachment_mime = models.CharField(max_length=120, blank=True, default='')
    attachment_size = models.BigIntegerField(default=0)
    reply_to = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='replies',
    )
    is_pinned = models.BooleanField(default=False, db_index=True)
    reactions = models.JSONField(default=dict, blank=True)
    is_deleted = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    edited_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'family_chat_messages'
        ordering = ['created_at']

    def __str__(self):
        return f"Msg {self.id} in {self.group_id}"
