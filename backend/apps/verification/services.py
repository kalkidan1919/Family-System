import os
import re
import uuid
from typing import Iterable, Tuple
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import log_audit_event
from apps.media_storage.object_store import (
    delete_storage_object,
    get_active_storage_bucket_label,
    is_object_storage_enabled,
    put_storage_object,
)
from apps.notifications.models import Notification
from apps.notifications.services import create_notification, notify_platform_super_admins
from apps.verification.models import VerificationDocumentFile, VerificationSubmission

MAX_VERIFICATION_FILE_BYTES = 10 * 1024 * 1024  # 10 MB per supporting document
MAX_FILES_PER_SUBMISSION = 5


def detect_verification_file_type(header: bytes) -> Tuple[str, str] | Tuple[None, None]:
    """Strictly identifies allowed verification document types via magic bytes (PDF, PNG, JPEG, WEBP)."""
    if header.startswith(b'%PDF-'):
        return 'pdf', 'application/pdf'
    if header.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'png', 'image/png'
    if header.startswith(b'\xff\xd8\xff'):
        return 'jpg', 'image/jpeg'
    if len(header) >= 12 and header[:4] == b'RIFF' and header[8:12] == b'WEBP':
        return 'webp', 'image/webp'
    return None, None


def get_verification_bucket() -> str | None:
    explicit = (os.getenv('S3_VERIFICATION_BUCKET_NAME') or getattr(settings, 'S3_VERIFICATION_BUCKET_NAME', '') or '').strip()
    if explicit:
        return explicit
    return None


def _recompute_user_identity_status(user: User) -> str:
    """Computes canonical non-PII user verification badge from latest non-withdrawn USER_IDENTITY submissions."""
    latest_verified = VerificationSubmission.objects.filter(
        submitted_by=user,
        subject_type=VerificationSubmission.SubjectType.USER_IDENTITY,
        status=VerificationSubmission.Status.VERIFIED,
    ).exists()
    if latest_verified:
        new_status = 'VERIFIED'
    else:
        latest = (
            VerificationSubmission.objects.filter(
                submitted_by=user,
                subject_type=VerificationSubmission.SubjectType.USER_IDENTITY,
            )
            .exclude(status=VerificationSubmission.Status.WITHDRAWN)
            .order_by('-created_at')
            .first()
        )
        new_status = latest.status if latest else 'UNVERIFIED'

    if user.identity_verification_status != new_status:
        user.identity_verification_status = new_status
        user.save(update_fields=['identity_verification_status', 'updated_at'])
    return new_status


def create_verification_submission(
    *,
    user: User,
    subject_type: str,
    document_type: str,
    files: Iterable,
    side_labels: list[str] | None = None,
    issuing_country: str = 'Ethiopia',
    document_number_last4: str = '',
    submission_note: str = '',
    family=None,
    target_person=None,
    succession_request=None,
    request=None,
) -> VerificationSubmission:
    file_list = [f for f in (files or []) if f]
    if not file_list:
        raise ValueError("Please attach at least one official supporting document (PDF, JPG, PNG, or WebP).")
    if len(file_list) > MAX_FILES_PER_SUBMISSION:
        raise ValueError(f"You can upload up to {MAX_FILES_PER_SUBMISSION} files per submission.")

    validated_files = []
    for idx, f in enumerate(file_list):
        if int(getattr(f, 'size', 0) or 0) <= 0:
            raise ValueError("Uploaded document file is empty.")
        if int(getattr(f, 'size', 0) or 0) > MAX_VERIFICATION_FILE_BYTES:
            raise ValueError("Each verification document must be 10 MB or smaller.")

        header = f.read(16)
        f.seek(0)
        ext, mime = detect_verification_file_type(header)
        if not ext or not mime:
            raise ValueError("Unsupported file format. Only real PDF, JPG, PNG, and WebP files are accepted.")

        raw_name = os.path.basename(getattr(f, 'name', f'document.{ext}'))
        safe_name = re.sub(r'[^A-Za-z0-9._-]', '_', raw_name)[:200] or f'document.{ext}'
        side = (
            side_labels[idx]
            if side_labels and idx < len(side_labels) and side_labels[idx] in dict(VerificationDocumentFile.SideLabel.choices)
            else VerificationDocumentFile.SideLabel.FULL_DOCUMENT
        )
        validated_files.append((f, ext, mime, safe_name, side))

    cleaned_last4 = re.sub(r'[^A-Za-z0-9]', '', (document_number_last4 or '').strip())[-4:]

    uploaded_keys: list[str] = []
    try:
        with transaction.atomic():
            submission = VerificationSubmission.objects.create(
                submitted_by=user,
                family=family,
                target_person=target_person,
                succession_request=succession_request,
                subject_type=subject_type,
                document_type=document_type,
                status=VerificationSubmission.Status.PENDING,
                issuing_country=(issuing_country or 'Ethiopia').strip()[:100] or 'Ethiopia',
                document_number_last4=cleaned_last4,
                submission_note=(submission_note or '').strip()[:1500],
            )

            bucket_override = get_verification_bucket()
            bucket_label = bucket_override or (
                settings.S3_BUCKET_NAME if is_object_storage_enabled() else get_active_storage_bucket_label()
            )

            for f, ext, mime, safe_name, side in validated_files:
                key = f"verification_private/{submission.id}/{uuid.uuid4()}.{ext}"
                checksum, actual_bytes = put_storage_object(key, f, content_type=mime)
                uploaded_keys.append(key)
                VerificationDocumentFile.objects.create(
                    submission=submission,
                    side_label=side,
                    storage_key=key,
                    storage_bucket=bucket_label,
                    original_filename=safe_name,
                    mime_type=mime,
                    file_size_bytes=actual_bytes,
                    checksum_sha256=checksum,
                )

            if subject_type == VerificationSubmission.SubjectType.USER_IDENTITY:
                _recompute_user_identity_status(user)

            log_audit_event(
                action=AuditLog.ActionCategory.VERIFICATION_SUBMITTED,
                target_type='VerificationSubmission',
                target_id=str(submission.id),
                target_label=f"{subject_type}:{document_type}",
                actor=user,
                details={
                    'subject_type': subject_type,
                    'document_type': document_type,
                    'file_count': len(validated_files),
                    'family_id': str(family.id) if family else None,
                },
                request=request,
            )
    except Exception:
        for k in uploaded_keys:
            delete_storage_object(k)
        raise

    notify_platform_super_admins(
        title="New Identity / Document Verification Submission",
        description=f"{user.full_name} ({user.email}) submitted {document_type.replace('_', ' ')} for review.",
        category=Notification.Category.VERIFICATION,
        actor=user,
        family=family,
        action_url="/admin/verifications",
    )
    return submission


def review_verification_submission(
    *,
    submission_id,
    reviewer: User,
    decision: str,
    rejection_reason: str = '',
    review_notes: str = '',
    request=None,
) -> VerificationSubmission:
    norm = (decision or '').strip().upper()
    if norm not in (VerificationSubmission.Status.VERIFIED, VerificationSubmission.Status.REJECTED):
        raise ValueError("Decision must be 'VERIFIED' or 'REJECTED'.")
    if norm == VerificationSubmission.Status.REJECTED and len((rejection_reason or '').strip()) < 5:
        raise ValueError("Please provide a clear rejection reason (at least 5 characters).")

    with transaction.atomic():
        submission = (
            VerificationSubmission.objects.select_for_update(of=('self',))
            .select_related('submitted_by', 'family')
            .filter(id=submission_id)
            .first()
        )
        if not submission:
            raise LookupError("Verification submission not found.")
        if submission.submitted_by_id == reviewer.id:
            raise PermissionError("Reviewers cannot approve or reject their own verification submission.")
        if submission.status == VerificationSubmission.Status.WITHDRAWN:
            raise ValueError("Cannot review a withdrawn verification submission.")

        submission.status = norm
        submission.reviewed_by = reviewer
        submission.reviewed_at = timezone.now()
        submission.rejection_reason = (rejection_reason or '').strip() if norm == VerificationSubmission.Status.REJECTED else ''
        submission.review_notes = (review_notes or '').strip()
        submission.save(
            update_fields=[
                'status', 'reviewed_by', 'reviewed_at', 'rejection_reason', 'review_notes', 'updated_at'
            ]
        )

        if submission.subject_type == VerificationSubmission.SubjectType.USER_IDENTITY:
            _recompute_user_identity_status(submission.submitted_by)

        log_audit_event(
            action=(
                AuditLog.ActionCategory.VERIFICATION_APPROVED
                if norm == VerificationSubmission.Status.VERIFIED
                else AuditLog.ActionCategory.VERIFICATION_REJECTED
            ),
            target_type='VerificationSubmission',
            target_id=str(submission.id),
            target_label=f"{submission.submitted_by.email} ({submission.document_type})",
            actor=reviewer,
            details={'decision': norm, 'rejection_reason': submission.rejection_reason},
            request=request,
        )

    create_notification(
        family=submission.family,
        recipient=submission.submitted_by,
        actor=reviewer,
        category=Notification.Category.VERIFICATION,
        title=(
            "Verification Approved"
            if norm == VerificationSubmission.Status.VERIFIED
            else "Verification Submission Needs Attention"
        ),
        description=(
            f"Your {submission.document_type.replace('_', ' ').title()} submission has been verified."
            if norm == VerificationSubmission.Status.VERIFIED
            else f"Your {submission.document_type.replace('_', ' ').title()} submission was rejected: {submission.rejection_reason}"
        ),
        action_url="/profile",
    )
    return submission


def withdraw_verification_submission(*, submission: VerificationSubmission, user: User) -> None:
    if submission.submitted_by_id != user.id:
        raise PermissionError("Only the submitter can withdraw this verification submission.")
    if submission.status == VerificationSubmission.Status.VERIFIED:
        raise ValueError("Verified records cannot be withdrawn by the user.")

    file_keys = list(submission.files.values_list('storage_key', flat=True))
    with transaction.atomic():
        submission.status = VerificationSubmission.Status.WITHDRAWN
        submission.save(update_fields=['status', 'updated_at'])
        submission.files.all().delete()
        if submission.subject_type == VerificationSubmission.SubjectType.USER_IDENTITY:
            _recompute_user_identity_status(user)

    for k in file_keys:
        delete_storage_object(k)
