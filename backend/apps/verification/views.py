from rest_framework import permissions, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.audit.models import AuditLog
from apps.audit.services import log_audit_event
from apps.common.responses import success_response
from apps.families.models import Family, FamilyMembership, SuccessionActivationRequest
from apps.genealogy.models import Person
from apps.media_storage.object_store import open_private_storage_response
from apps.platform_admin.permissions import IsPlatformSuperAdmin
from apps.verification.models import VerificationDocumentFile, VerificationSubmission
from apps.verification.serializers import VerificationSubmissionSerializer
from apps.verification.services import (
    create_verification_submission,
    get_verification_bucket,
    review_verification_submission,
    withdraw_verification_submission,
)
from apps.verification.scanner import scan_identity_document


def _err(code: str, message: str, http_status: int):
    return Response({"success": False, "error": {"code": code, "message": message}}, status=http_status)


class VerificationSubmissionListCreateView(APIView):
    """Allows any authenticated user to view ONLY their own verification submissions or submit optional documents."""
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    throttle_scope = 'auth_sensitive'

    def get(self, request):
        subs = (
            VerificationSubmission.objects.filter(submitted_by=request.user)
            .exclude(status=VerificationSubmission.Status.WITHDRAWN)
            .prefetch_related('files')
            .select_related('family', 'target_person', 'reviewed_by')
            .order_by('-created_at')
        )
        return success_response(
            data=VerificationSubmissionSerializer(subs, many=True, context={'admin_view': False}).data
        )

    def post(self, request):
        subject_type = (request.data.get('subject_type') or VerificationSubmission.SubjectType.USER_IDENTITY).strip().upper()
        if subject_type not in dict(VerificationSubmission.SubjectType.choices):
            return _err("VALIDATION_ERROR", "Invalid verification subject_type.", status.HTTP_400_BAD_REQUEST)

        document_type = (request.data.get('document_type') or '').strip().upper()
        if document_type not in dict(VerificationSubmission.DocumentType.choices):
            return _err("VALIDATION_ERROR", "Please select a valid official document_type.", status.HTTP_400_BAD_REQUEST)

        family = None
        raw_family_id = (request.data.get('family_id') or '').strip()
        raw_family_slug = (request.data.get('family_slug') or '').strip()
        if raw_family_id or raw_family_slug:
            family = (
                Family.objects.filter(id=raw_family_id).first()
                if raw_family_id
                else Family.objects.filter(slug=raw_family_slug).first()
            )
            if not family or not FamilyMembership.objects.filter(
                family=family, user=request.user, status=FamilyMembership.MembershipStatus.ACTIVE
            ).exists():
                return _err("FORBIDDEN", "You can only link verification records to your own active family workspace.", status.HTTP_403_FORBIDDEN)

        target_person = None
        raw_person_id = (request.data.get('target_person_id') or '').strip()
        if raw_person_id:
            target_person = Person.objects.filter(id=raw_person_id).first()
            if not target_person:
                return _err("VALIDATION_ERROR", "Target person was not found.", status.HTTP_400_BAD_REQUEST)
            if family and target_person.family_id != family.id:
                return _err("VALIDATION_ERROR", "Target person does not match the selected family.", status.HTTP_400_BAD_REQUEST)
            if not FamilyMembership.objects.filter(
                family_id=target_person.family_id,
                user=request.user,
                status=FamilyMembership.MembershipStatus.ACTIVE,
            ).exists():
                return _err("FORBIDDEN", "You can only link verification records to your own active family workspace.", status.HTTP_403_FORBIDDEN)
            if not family:
                family = target_person.family

        succession_request = None
        raw_succ_id = (request.data.get('succession_request_id') or '').strip()
        if raw_succ_id:
            succession_request = SuccessionActivationRequest.objects.filter(id=raw_succ_id).first()
            if not succession_request or not FamilyMembership.objects.filter(
                family=succession_request.family, user=request.user, status=FamilyMembership.MembershipStatus.ACTIVE
            ).exists():
                return _err("FORBIDDEN", "Invalid succession request linkage.", status.HTTP_403_FORBIDDEN)

        files = request.FILES.getlist('files') or request.FILES.getlist('file')
        side_labels = request.data.getlist('side_labels') if hasattr(request.data, 'getlist') else []

        try:
            submission = create_verification_submission(
                user=request.user,
                subject_type=subject_type,
                document_type=document_type,
                files=files,
                side_labels=side_labels,
                issuing_country=request.data.get('issuing_country') or 'Ethiopia',
                document_number_last4=request.data.get('document_number_last4') or '',
                submission_note=request.data.get('submission_note') or '',
                family=family,
                target_person=target_person,
                succession_request=succession_request,
                request=request,
            )
        except ValueError as exc:
            return _err("VALIDATION_ERROR", str(exc), status.HTTP_400_BAD_REQUEST)

        return success_response(
            data=VerificationSubmissionSerializer(submission, context={'admin_view': False}).data,
            message="Verification document uploaded safely and queued for review (status: Pending).",
            status_code=status.HTTP_201_CREATED,
        )


class VerificationSubmissionDetailView(APIView):
    """Permits ONLY the submitter to inspect metadata or withdraw a pending/rejected submission."""
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, submission_id):
        submission = VerificationSubmission.objects.filter(
            id=submission_id, submitted_by=request.user
        ).first()
        if not submission:
            return _err("NOT_FOUND", "Verification submission not found.", status.HTTP_404_NOT_FOUND)
        try:
            withdraw_verification_submission(submission=submission, user=request.user)
        except PermissionError as exc:
            return _err("FORBIDDEN", str(exc), status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return _err("VALIDATION_ERROR", str(exc), status.HTTP_400_BAD_REQUEST)
        return success_response(message="Verification submission withdrawn and document files deleted.")


class VerificationFileServeView(APIView):
    """
    Strictly restricted document file download endpoint:
    ONLY the original uploader OR a Platform Super Admin reviewer can access raw files.
    Never exposes verification documents to other family members or public users.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, submission_id, file_id):
        is_reviewer = bool(
            getattr(request.user, 'is_active', False)
            and getattr(request.user, 'deleted_at', None) is None
            and (request.user.is_staff or request.user.is_superuser)
        )
        doc_file = (
            VerificationDocumentFile.objects.select_related('submission')
            .filter(id=file_id, submission_id=submission_id)
            .first()
        )
        if not doc_file:
            return _err("NOT_FOUND", "Document file not found.", status.HTTP_404_NOT_FOUND)

        if doc_file.submission.submitted_by_id != request.user.id and not is_reviewer:
            return _err(
                "FORBIDDEN",
                "Sensitive verification documents are restricted to the submitter and authorized reviewers.",
                status.HTTP_403_FORBIDDEN,
            )

        log_audit_event(
            action=AuditLog.ActionCategory.VERIFICATION_DOC_VIEWED,
            target_type='VerificationDocumentFile',
            target_id=str(doc_file.id),
            target_label=doc_file.original_filename,
            actor=request.user,
            details={'submission_id': str(submission_id)},
            request=request,
        )

        bucket = (
            doc_file.storage_bucket
            if doc_file.storage_bucket and doc_file.storage_bucket != 'local-media-vault'
            else get_verification_bucket()
        )
        inline = request.query_params.get('inline', '').lower() in ('1', 'true')
        return open_private_storage_response(
            storage_key=doc_file.storage_key,
            content_type=doc_file.mime_type,
            filename=doc_file.original_filename,
            bucket_name=bucket,
            inline=inline,
        )


class AdminVerificationListView(APIView):
    """Platform Super Admin review queue for uploaded identity and relationship documents."""
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        qs = (
            VerificationSubmission.objects.prefetch_related('files')
            .select_related('submitted_by', 'family', 'target_person', 'reviewed_by')
            .exclude(status=VerificationSubmission.Status.WITHDRAWN)
            .order_by('-created_at')
        )
        status_param = (request.query_params.get('status') or '').strip().upper()
        if status_param and status_param != 'ALL':
            qs = qs.filter(status=status_param)
        subject_param = (request.query_params.get('subject_type') or '').strip().upper()
        if subject_param and subject_param != 'ALL':
            qs = qs.filter(subject_type=subject_param)

        return success_response(
            data=VerificationSubmissionSerializer(qs[:100], many=True, context={'admin_view': True}).data
        )


class AdminVerificationReviewView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, submission_id):
        try:
            updated = review_verification_submission(
                submission_id=submission_id,
                reviewer=request.user,
                decision=request.data.get('decision') or '',
                rejection_reason=request.data.get('rejection_reason') or '',
                review_notes=request.data.get('review_notes') or '',
                request=request,
            )
        except LookupError as exc:
            return _err("NOT_FOUND", str(exc), status.HTTP_404_NOT_FOUND)
        except PermissionError as exc:
            return _err("FORBIDDEN", str(exc), status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return _err("VALIDATION_ERROR", str(exc), status.HTTP_400_BAD_REQUEST)

        return success_response(
            data=VerificationSubmissionSerializer(updated, context={'admin_view': True}).data,
            message=f"Verification submission marked as {updated.status}.",
        )


class VerificationDocumentScanView(APIView):
    """Scans an uploaded National ID, Passport, or Birth Certificate to pre-fill form inputs."""
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    throttle_scope = 'auth_sensitive'

    def post(self, request):
        file_obj = request.FILES.get('file') or (request.FILES.getlist('files')[0] if request.FILES.getlist('files') else None)
        doc_type = (request.data.get('document_type') or '').strip().upper()
        try:
            result = scan_identity_document(file_obj, hint_document_type=doc_type)
        except ValueError as exc:
            return _err("VALIDATION_ERROR", str(exc), status.HTTP_400_BAD_REQUEST)

        return success_response(
            data=result,
            message=result.get("message") or "Document processed.",
        )
