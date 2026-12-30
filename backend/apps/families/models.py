import uuid
from django.db import models
from django.utils.text import slugify
from django.utils import timezone
from apps.common.models import UUIDModel, TimestampedModel
from apps.accounts.models import User

class Family(UUIDModel, TimestampedModel):
    """
    Fundamental multi-tenant boundary for Adera.
    All genealogy records, stories, timeline events, events, and memories are scoped by family_id.
    """
    class FamilyStatus(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Active'
        LOCKED_STORAGE_FULL = 'LOCKED_STORAGE_FULL', 'Storage Full'
        SUSPENDED = 'SUSPENDED', 'Suspended'
        ARCHIVED = 'ARCHIVED', 'Archived'

    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=120, unique=True, db_index=True)
    description = models.TextField(blank=True, null=True)
    origin_city = models.CharField(max_length=120, blank=True, null=True)
    origin_country = models.CharField(max_length=100, default='Ethiopia')
    cover_media_id = models.UUIDField(null=True, blank=True)
    cover_image_url = models.CharField(max_length=500, blank=True, default='')
    created_by = models.ForeignKey(User, on_delete=models.RESTRICT, related_name='created_families')
    current_steward = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name='stewarded_families'
    )
    status = models.CharField(
        max_length=20,
        choices=FamilyStatus.choices,
        default=FamilyStatus.ACTIVE,
        db_index=True
    )
    settings = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = 'families'
        verbose_name = 'Family Workspace'
        verbose_name_plural = 'Family Workspaces'

    def __str__(self):
        return f"{self.name} ({self.slug})"

    def save(self, *args, **kwargs):
        if not self.slug:
            base_slug = slugify(self.name) or 'family'
            unique_slug = base_slug
            counter = 1
            while Family.objects.filter(slug=unique_slug).exclude(id=self.id).exists():
                unique_slug = f"{base_slug}-{counter}"
                counter += 1
            self.slug = unique_slug
        
        if not self.settings:
            self.settings = {
                "privacy": "PRIVATE",
                "approval_mode": "ADMIN_APPROVAL",
                "mask_minors": True,
                "allow_guest_uploads": True,
                "require_reviewer_approval": True,
                "allow_cross_space_linking": False,
                "allow_cross_space_discovery": False,
            }
        else:
            merged = dict(self.settings)
            privacy_val = str(merged.get("privacy") or "PRIVATE").upper()
            if privacy_val not in ("PRIVATE", "RESTRICTED", "STRICT_PRIVATE", "MEMBERS_ONLY"):
                privacy_val = "PRIVATE"
            merged["privacy"] = privacy_val
            merged.setdefault("approval_mode", "ADMIN_APPROVAL")
            merged.setdefault("mask_minors", True)
            merged.setdefault("allow_guest_uploads", True)
            merged.setdefault("require_reviewer_approval", True)
            merged.setdefault("allow_cross_space_linking", False)
            merged.setdefault("allow_cross_space_discovery", privacy_val == "RESTRICTED")
            if privacy_val == "STRICT_PRIVATE":
                merged["approval_mode"] = "ADMIN_APPROVAL"
                merged["mask_minors"] = True
                merged["allow_cross_space_linking"] = False
                merged["allow_cross_space_discovery"] = False
            elif privacy_val in ("PRIVATE", "MEMBERS_ONLY"):
                merged["allow_cross_space_discovery"] = False
            self.settings = merged
        super().save(*args, **kwargs)

class FamilyRole(UUIDModel):
    """System and custom roles within a family workspace."""
    class SystemRole(models.TextChoices):
        OWNER = 'FAMILY_OWNER', 'Family Owner'
        LEGACY_STEWARD = 'FAMILY_LEGACY_STEWARD', 'Family Legacy Steward'
        ADMIN = 'FAMILY_ADMIN', 'Family Administrator'
        EDITOR = 'FAMILY_EDITOR', 'Family Editor'
        REVIEWER = 'FAMILY_REVIEWER', 'Family Reviewer'
        VIEWER = 'FAMILY_VIEWER', 'Family Viewer'

    code = models.CharField(max_length=50, unique=True, db_index=True)
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True, null=True)
    is_system = models.BooleanField(default=True)

    class Meta:
        db_table = 'family_roles'

    def __str__(self):
        return self.name

class Permission(UUIDModel):
    """Granular platform and family permissions."""
    code = models.CharField(max_length=80, unique=True, db_index=True)
    name = models.CharField(max_length=120)
    module = models.CharField(max_length=50)

    class Meta:
        db_table = 'permissions'

    def __str__(self):
        return f"{self.module}.{self.code}"

class RolePermission(models.Model):
    """Mapping of permissions assigned to roles."""
    role = models.ForeignKey(FamilyRole, on_delete=models.CASCADE, related_name='role_permissions')
    permission = models.ForeignKey(Permission, on_delete=models.CASCADE, related_name='permission_roles')

    class Meta:
        db_table = 'role_permissions'
        unique_together = ('role', 'permission')

class FamilyMembership(UUIDModel, TimestampedModel):
    """Active association mapping a User to a Family with an assigned role."""
    class MembershipStatus(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Active'
        SUSPENDED = 'SUSPENDED', 'Suspended'
        LEFT = 'LEFT', 'Left'

    family = models.ForeignKey(Family, on_delete=models.CASCADE, related_name='memberships')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='family_memberships')
    role = models.ForeignKey(FamilyRole, on_delete=models.RESTRICT, related_name='memberships')
    nickname = models.CharField(max_length=120, blank=True, null=True)
    permission_overrides = models.JSONField(default=dict, blank=True)
    status = models.CharField(
        max_length=20,
        choices=MembershipStatus.choices,
        default=MembershipStatus.ACTIVE,
        db_index=True
    )
    joined_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = 'family_memberships'
        unique_together = ('family', 'user')
        indexes = [
            models.Index(fields=['family', 'user', 'status'], name='idx_memberships_fam_user'),
        ]

    def __str__(self):
        return f"{self.user.email} in {self.family.name} as {self.role.name}"

class FamilyInvitation(UUIDModel, TimestampedModel):
    """Pending member invitation token."""
    class InvitationStatus(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        ACCEPTED = 'ACCEPTED', 'Accepted'
        REVOKED = 'REVOKED', 'Revoked'
        EXPIRED = 'EXPIRED', 'Expired'

    family = models.ForeignKey(Family, on_delete=models.CASCADE, related_name='invitations')
    email = models.EmailField(max_length=320)
    phone_number = models.CharField(max_length=32, blank=True, default='')
    invitee_name = models.CharField(max_length=200, blank=True, default='')
    kinship_relation = models.CharField(max_length=120, blank=True, default='')
    kinship_focal_person = models.ForeignKey(
        'genealogy.Person',
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='invitations_as_focal_person',
    )
    personal_message = models.TextField(blank=True, default='')
    role = models.ForeignKey(FamilyRole, on_delete=models.RESTRICT, related_name='invitations')
    token_hash = models.CharField(max_length=255, unique=True)
    invited_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='sent_invitations')
    status = models.CharField(
        max_length=20,
        choices=InvitationStatus.choices,
        default=InvitationStatus.PENDING,
        db_index=True
    )
    expires_at = models.DateTimeField()
    email_delivered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'family_invitations'

    @property
    def is_valid(self):
        return self.status == self.InvitationStatus.PENDING and self.expires_at > timezone.now()


class FamilyStewardshipRecord(UUIDModel, TimestampedModel):
    """
    Immutable generational ledger preserving every generation of Family Legacy Stewards.
    Original founder and previous stewards are never deleted or overwritten.
    """
    class StewardshipStatus(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Active Steward'
        ACCEPTED_SUCCESSOR = 'ACCEPTED_SUCCESSOR', 'Accepted Next-Gen Successor'
        HISTORICAL = 'HISTORICAL', 'Previous Generation Steward'

    family = models.ForeignKey(Family, on_delete=models.CASCADE, related_name='stewardship_records')
    steward = models.ForeignKey(User, on_delete=models.RESTRICT, related_name='stewardship_records')
    generation_number = models.PositiveIntegerField(default=1)
    role_title = models.CharField(max_length=150, default='Family Legacy Steward')
    status = models.CharField(
        max_length=25,
        choices=StewardshipStatus.choices,
        default=StewardshipStatus.ACTIVE,
        db_index=True,
    )
    is_original_founder = models.BooleanField(default=False)
    nominated_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name='stewards_nominated'
    )
    nominated_at = models.DateTimeField(null=True, blank=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    activated_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True, default='')

    class Meta:
        db_table = 'family_stewardship_records'
        ordering = ['generation_number', 'created_at']

    def __str__(self):
        return f"{self.family.name} Gen {self.generation_number}: {self.steward.full_name} ({self.status})"


class StewardshipNomination(UUIDModel, TimestampedModel):
    """
    Tracks nomination and explicit nominee acceptance for next-generation Family Legacy Steward.
    """
    class NominationStatus(models.TextChoices):
        PENDING = 'PENDING', 'Pending Acceptance'
        ACCEPTED = 'ACCEPTED', 'Accepted (Active Co-Steward)'
        DECLINED = 'DECLINED', 'Declined'
        REVOKED = 'REVOKED', 'Revoked'
        SUCCEEDED = 'SUCCEEDED', 'Succeeded as Current Steward'

    family = models.ForeignKey(Family, on_delete=models.CASCADE, related_name='stewardship_nominations')
    nominator = models.ForeignKey(User, on_delete=models.CASCADE, related_name='sent_stewardship_nominations')
    nominee = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='received_stewardship_nominations',
    )
    invitation = models.ForeignKey(
        FamilyInvitation,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='stewardship_nominations',
    )
    nominee_email = models.EmailField(max_length=320, blank=True, default='')
    nominee_name = models.CharField(max_length=200, blank=True, default='')
    generation_number = models.PositiveIntegerField(default=2)
    is_backup = models.BooleanField(default=False)
    kinship_relation = models.CharField(max_length=100, blank=True, default='Child')
    message = models.TextField(blank=True, default='')
    status = models.CharField(
        max_length=20,
        choices=NominationStatus.choices,
        default=NominationStatus.PENDING,
        db_index=True,
    )
    accepted_at = models.DateTimeField(null=True, blank=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'family_stewardship_nominations'
        ordering = ['-created_at']

    def __str__(self):
        target = self.nominee.email if self.nominee else self.nominee_email
        return f"{self.family.name} Gen {self.generation_number} -> {target} ({self.status})"


class SuccessionActivationRequest(UUIDModel, TimestampedModel):
    """
    Continuity workflow for transferring primary Family Legacy Steward when the current
    steward voluntarily hands over leadership or becomes unavailable/incapacitated/deceased.
    Sensitive claims (incapacity or passing) require supporting evidence and verification
    without requiring a minimum family size or mandatory third-member corroboration.
    """
    class Reason(models.TextChoices):
        VOLUNTARY = 'VOLUNTARY', 'Voluntary Leadership Handover'
        UNAVAILABLE = 'UNAVAILABLE', 'Current Steward Unavailable'
        INCAPACITATED = 'INCAPACITATED', 'Current Steward Incapacitated'
        DECEASED = 'DECEASED', 'Passing of Current Steward'

    class RequestStatus(models.TextChoices):
        PENDING_VERIFICATION = 'PENDING_VERIFICATION', 'Pending Verification'
        ACTIVATED = 'ACTIVATED', 'Succession Activated'
        CANCELLED = 'CANCELLED', 'Cancelled'

    family = models.ForeignKey(Family, on_delete=models.CASCADE, related_name='succession_requests')
    nomination = models.ForeignKey(
        StewardshipNomination, on_delete=models.CASCADE, related_name='succession_requests'
    )
    requested_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='requested_successions')
    reason = models.CharField(max_length=25, choices=Reason.choices, default=Reason.VOLUNTARY)
    verification_note = models.TextField(blank=True, default='')
    supporting_evidence = models.TextField(blank=True, default='')
    evidence_reference = models.CharField(max_length=500, blank=True, default='')
    request_platform_review = models.BooleanField(default=False)
    reviewed_by_platform_admin = models.BooleanField(default=False)
    review_decision_note = models.TextField(blank=True, default='')
    status = models.CharField(
        max_length=25,
        choices=RequestStatus.choices,
        default=RequestStatus.PENDING_VERIFICATION,
        db_index=True,
    )
    corroborated_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name='corroborated_successions'
    )
    corroborated_at = models.DateTimeField(null=True, blank=True)
    activated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'family_succession_requests'
        ordering = ['-created_at']


class FamilyJoinRequest(UUIDModel, TimestampedModel):
    """
    Membership request submitted by a signed-in user for an Extended Kinship Discoverable
    (RESTRICTED) family workspace. Rejected for strictly private spaces.
    """
    class RequestStatus(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        APPROVED = 'APPROVED', 'Approved'
        DECLINED = 'DECLINED', 'Declined'

    family = models.ForeignKey(Family, on_delete=models.CASCADE, related_name='join_requests')
    requester = models.ForeignKey(User, on_delete=models.CASCADE, related_name='family_join_requests')
    kinship_note = models.CharField(max_length=150, blank=True, default='')
    message = models.TextField(blank=True, default='')
    status = models.CharField(
        max_length=20,
        choices=RequestStatus.choices,
        default=RequestStatus.PENDING,
        db_index=True,
    )
    reviewed_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name='reviewed_join_requests'
    )
    review_notes = models.TextField(blank=True, default='')
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'family_join_requests'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.requester.email} -> {self.family.slug} ({self.status})"
