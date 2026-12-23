import uuid
from django.conf import settings
from django.db import models
from django.utils import timezone
from apps.families.models import Family


class Notification(models.Model):
    """In-app notification scoped to a recipient within a family workspace."""

    class Category(models.TextChoices):
        LEGACY_NOMINATION = 'LEGACY_NOMINATION', 'Legacy Nomination'
        LEGACY_SUCCESSION = 'LEGACY_SUCCESSION', 'Legacy Succession'
        TREE = 'TREE', 'Tree Update'
        STORY = 'STORY', 'Story & Audio'
        MEMORY = 'MEMORY', 'Memory Vault'
        INVITE = 'INVITE', 'Invitation'
        EVENT = 'EVENT', 'Family Event'
        PAYMENT = 'PAYMENT', 'Billing & Payments'
        STORAGE = 'STORAGE', 'Storage Quota'
        VERIFICATION = 'VERIFICATION', 'Identity & Record Verification'
        PLATFORM_NOTICE = 'PLATFORM_NOTICE', 'Platform Notice'
        SUPPORT = 'SUPPORT', 'Support Update'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    family = models.ForeignKey(
        Family, on_delete=models.CASCADE, related_name='notifications', null=True, blank=True
    )
    notice_id = models.UUIDField(null=True, blank=True, db_index=True)
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notifications'
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='triggered_notifications',
    )
    category = models.CharField(max_length=30, choices=Category.choices, default=Category.LEGACY_NOMINATION)
    title = models.CharField(max_length=200)
    description = models.TextField()
    action_url = models.CharField(max_length=255, blank=True, default='')
    is_read = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = 'family_notifications'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['family', 'recipient', 'is_read'], name='idx_notif_fam_recip_read'),
        ]

    def __str__(self):
        return f"{self.title} -> {self.recipient.email}"
