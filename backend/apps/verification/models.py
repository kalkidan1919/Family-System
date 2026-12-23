import uuid
from django.conf import settings
from django.db import models
from django.utils.translation import gettext_lazy as _
from apps.common.models import TimestampedModel, UUIDModel
from apps.families.models import Family


class VerificationSubmission(UUIDModel, TimestampedModel):
    """
    Optional official identity and family record verification submission.
    Completely isolated from workspace media vaults and never auto-trusted on upload.
    """

    class SubjectType(models.TextChoices):
        USER_IDENTITY = 'USER_IDENTITY', _('User Identity')
        GENEALOGY_RECORD = 'GENEALOGY_RECORD', _('Genealogy / Relationship Record')
        SUCCESSION_EVIDENCE = 'SUCCESSION_EVIDENCE', _('Succession Continuity Evidence')

    class DocumentType(models.TextChoices):
        NATIONAL_ID_FAYDA = 'NATIONAL_ID_FAYDA', _('National ID / Fayda')
        PASSPORT = 'PASSPORT', _('Passport')
        KEBELE_ID = 'KEBELE_ID', _('Kebele ID')
        BIRTH_CERTIFICATE = 'BIRTH_CERTIFICATE', _('Birth Certificate')
        MARRIAGE_CERTIFICATE = 'MARRIAGE_CERTIFICATE', _('Marriage Certificate')
        DEATH_CERTIFICATE = 'DEATH_CERTIFICATE', _('Death Certificate')
        COURT_OR_MEDICAL_RECORD = 'COURT_OR_MEDICAL_RECORD', _('Court / Medical Record')
        OTHER_OFFICIAL = 'OTHER_OFFICIAL', _('Other Official Document')

    class Status(models.TextChoices):
        PENDING = 'PENDING', _('Pending Review')
        VERIFIED = 'VERIFIED', _('Verified')
        REJECTED = 'REJECTED', _('Rejected')
        WITHDRAWN = 'WITHDRAWN', _('Withdrawn')

    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='verification_submissions',
    )
    family = models.ForeignKey(
        Family,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='verification_submissions',
    )
    target_person = models.ForeignKey(
        'genealogy.Person',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='verification_submissions',
    )
    succession_request = models.ForeignKey(
        'families.SuccessionActivationRequest',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='verification_submissions',
    )

    subject_type = models.CharField(
        max_length=32,
        choices=SubjectType.choices,
        default=SubjectType.USER_IDENTITY,
        db_index=True,
    )
    document_type = models.CharField(
        max_length=36,
        choices=DocumentType.choices,
        db_index=True,
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )

    issuing_country = models.CharField(max_length=100, default='Ethiopia')
    document_number_last4 = models.CharField(max_length=8, blank=True, default='')
    submission_note = models.TextField(blank=True, default='')

    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='reviewed_verifications',
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.TextField(blank=True, default='')
    review_notes = models.TextField(blank=True, default='')

    class Meta:
        db_table = 'verification_submissions'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['submitted_by', 'status']),
            models.Index(fields=['status', 'subject_type']),
        ]


class VerificationDocumentFile(UUIDModel, TimestampedModel):
    """Encrypted/private supporting document file stored outside family media vaults."""

    class SideLabel(models.TextChoices):
        FULL_DOCUMENT = 'FULL_DOCUMENT', _('Full Document')
        FRONT = 'FRONT', _('Front Side')
        BACK = 'BACK', _('Back Side')
        SUPPORTING_PAGE = 'SUPPORTING_PAGE', _('Supporting Page')

    submission = models.ForeignKey(
        VerificationSubmission,
        on_delete=models.CASCADE,
        related_name='files',
    )
    side_label = models.CharField(
        max_length=24,
        choices=SideLabel.choices,
        default=SideLabel.FULL_DOCUMENT,
    )
    storage_key = models.CharField(max_length=500, unique=True)
    storage_bucket = models.CharField(max_length=150, blank=True, default='local-media-vault')
    original_filename = models.CharField(max_length=255)
    mime_type = models.CharField(max_length=120)
    file_size_bytes = models.BigIntegerField()
    checksum_sha256 = models.CharField(max_length=64, blank=True, default='')

    class Meta:
        db_table = 'verification_document_files'
        ordering = ['created_at']
