import uuid
from django.db import models
from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext_lazy as _


class AuditLog(models.Model):
    """
    Immutable audit log for all security-sensitive administrative actions.
    Tracks user suspensions, workspace lockouts, plan updates, and platform configuration changes.
    """
    class ActionCategory(models.TextChoices):
        USER_SUSPEND = 'USER_SUSPEND', _('User Suspended')
        USER_ACTIVATE = 'USER_ACTIVATE', _('User Activated')
        USER_NOTICE = 'USER_NOTICE', _('Administrative Notice Sent')
        WORKSPACE_STATUS_CHANGE = 'WORKSPACE_STATUS_CHANGE', _('Workspace Status Altered')
        PLAN_UPDATE = 'PLAN_UPDATE', _('Subscription Plan Modified')
        PLAN_CREATE = 'PLAN_CREATE', _('New Subscription Plan Created')
        SETTINGS_UPDATE = 'SETTINGS_UPDATE', _('Platform Setting Updated')
        SUPPORT_RESOLVED = 'SUPPORT_RESOLVED', _('Support Ticket Resolved')
        PAYMENT_RECONCILED = 'PAYMENT_RECONCILED', _('Manual Payment Reconciliation')
        STEWARDSHIP_NOMINATED = 'STEWARDSHIP_NOMINATED', _('Stewardship Nominated')
        STEWARDSHIP_ACCEPTED = 'STEWARDSHIP_ACCEPTED', _('Stewardship Nomination Accepted')
        STEWARDSHIP_DECLINED = 'STEWARDSHIP_DECLINED', _('Stewardship Nomination Declined')
        STEWARDSHIP_REVOKED = 'STEWARDSHIP_REVOKED', _('Stewardship Nomination Revoked')
        SUCCESSION_REQUESTED = 'SUCCESSION_REQUESTED', _('Succession Continuity Requested')
        SUCCESSION_CONFIRMED = 'SUCCESSION_CONFIRMED', _('Succession Continuity Confirmed')
        SUCCESSION_ACTIVATED = 'SUCCESSION_ACTIVATED', _('Succession Activated')
        TREE_PERSON_ADDED = 'TREE_PERSON_ADDED', _('Tree Person Added')
        TREE_RELATIONSHIP_ADDED = 'TREE_RELATIONSHIP_ADDED', _('Tree Relationship Added')
        TREE_PROPOSAL_SUBMITTED = 'TREE_PROPOSAL_SUBMITTED', _('Tree Proposal Submitted')
        TREE_PROPOSAL_APPROVED = 'TREE_PROPOSAL_APPROVED', _('Tree Proposal Approved')
        TREE_PROPOSAL_REJECTED = 'TREE_PROPOSAL_REJECTED', _('Tree Proposal Rejected')
        PERSON_ACCOUNT_LINKED = 'PERSON_ACCOUNT_LINKED', _('Person Profile Linked to Account')
        CROSS_SPACE_LINK_REQUESTED = 'CROSS_SPACE_LINK_REQUESTED', _('Cross-Space Identity Link Requested')
        CROSS_SPACE_LINK_APPROVED = 'CROSS_SPACE_LINK_APPROVED', _('Cross-Space Identity Link Approved')
        CROSS_SPACE_LINK_REJECTED = 'CROSS_SPACE_LINK_REJECTED', _('Cross-Space Identity Link Rejected')
        CROSS_SPACE_LINK_REVOKED = 'CROSS_SPACE_LINK_REVOKED', _('Cross-Space Identity Link Revoked')
        VERIFICATION_SUBMITTED = 'VERIFICATION_SUBMITTED', _('Verification Document Submitted')
        VERIFICATION_DOC_VIEWED = 'VERIFICATION_DOC_VIEWED', _('Verification Document Viewed')
        VERIFICATION_APPROVED = 'VERIFICATION_APPROVED', _('Verification Approved')
        VERIFICATION_REJECTED = 'VERIFICATION_REJECTED', _('Verification Rejected')
        MEMBER_ROLE_UPDATED = 'MEMBER_ROLE_UPDATED', _('Family Member Role Updated')
        MEMBER_REMOVED = 'MEMBER_REMOVED', _('Family Member Removed')
        AUTH_LOGIN_SUCCESS = 'AUTH_LOGIN_SUCCESS', _('Authentication Login Succeeded')
        AUTH_LOGIN_FAILED = 'AUTH_LOGIN_FAILED', _('Authentication Login Failed')
        AUTH_LOGIN_LOCKED = 'AUTH_LOGIN_LOCKED', _('Authentication Temporarily Locked')
        AUTH_PASSWORD_CHANGED = 'AUTH_PASSWORD_CHANGED', _('Password Changed')
        AUTH_PASSWORD_RESET = 'AUTH_PASSWORD_RESET', _('Password Reset Completed')
        AUTH_2FA_ENABLED = 'AUTH_2FA_ENABLED', _('Two-Factor Authentication Enabled')
        AUTH_2FA_DISABLED = 'AUTH_2FA_DISABLED', _('Two-Factor Authentication Disabled')
        ADMIN_ROLE_CHANGED = 'ADMIN_ROLE_CHANGED', _('Platform Staff Role Changed')
        PAYMENT_WEBHOOK_REJECTED = 'PAYMENT_WEBHOOK_REJECTED', _('Payment Webhook Signature Rejected')

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='audit_logs'
    )
    actor_email = models.EmailField(max_length=320, blank=True, default='')

    action = models.CharField(max_length=50, choices=ActionCategory.choices, db_index=True)
    target_type = models.CharField(max_length=50, db_index=True) # e.g. User, Family, Plan, Setting
    target_id = models.CharField(max_length=100, db_index=True)
    target_label = models.CharField(max_length=255, blank=True, default='')

    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True, default='')
    details = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = 'audit_logs'
        ordering = ['-created_at']

    def __str__(self):
        actor_name = self.actor_email or (self.actor.email if self.actor else 'System')
        return f"[{self.created_at.strftime('%Y-%m-%d %H:%M')}] {actor_name} -> {self.action} on {self.target_type}:{self.target_label}"
