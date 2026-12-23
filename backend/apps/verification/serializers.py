from rest_framework import serializers
from apps.verification.models import VerificationDocumentFile, VerificationSubmission


class VerificationDocumentFileSerializer(serializers.ModelSerializer):
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = VerificationDocumentFile
        fields = [
            'id', 'side_label', 'original_filename', 'mime_type',
            'file_size_bytes', 'created_at', 'download_url',
        ]

    def get_download_url(self, obj):
        is_admin_view = bool(self.context.get('admin_view'))
        if is_admin_view:
            return f"/api/v1/platform-admin/verifications/{obj.submission_id}/files/{obj.id}/"
        return f"/api/v1/verification/submissions/{obj.submission_id}/files/{obj.id}/"


class VerificationSubmissionSerializer(serializers.ModelSerializer):
    submitted_by_email = serializers.EmailField(source='submitted_by.email', read_only=True)
    submitted_by_name = serializers.CharField(source='submitted_by.full_name', read_only=True)
    reviewed_by_email = serializers.EmailField(source='reviewed_by.email', read_only=True, default='')
    family_name = serializers.CharField(source='family.name', read_only=True, default='')
    family_slug = serializers.CharField(source='family.slug', read_only=True, default='')
    target_person_name = serializers.CharField(source='target_person.full_name', read_only=True, default='')
    files = VerificationDocumentFileSerializer(many=True, read_only=True)

    class Meta:
        model = VerificationSubmission
        fields = [
            'id', 'subject_type', 'document_type', 'status',
            'issuing_country', 'document_number_last4', 'submission_note',
            'family_id', 'family_name', 'family_slug',
            'target_person_id', 'target_person_name',
            'succession_request_id',
            'submitted_by_id', 'submitted_by_email', 'submitted_by_name',
            'reviewed_by_email', 'reviewed_at', 'rejection_reason', 'review_notes',
            'files', 'created_at', 'updated_at',
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        # Never expose internal admin reviewer notes to regular submitters
        if not self.context.get('admin_view'):
            data.pop('review_notes', None)
        return data
