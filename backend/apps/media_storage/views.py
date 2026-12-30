import os
from django.http import FileResponse, Http404
from rest_framework import permissions, status
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.views import APIView
from drf_spectacular.utils import extend_schema

from apps.families.models import FamilyRole
from apps.families.permissions import IsFamilyMember, has_family_permission, is_family_manager
from apps.common.responses import success_response
from apps.media_storage.models import MediaAsset
from apps.media_storage.serializers import MediaUploadIntentSerializer
from apps.media_storage.services import (
    create_media_upload_intent,
    delete_media_asset_and_file,
    resolve_local_media_path,
    save_uploaded_media_file,
)


class MediaUploadIntentView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(request=MediaUploadIntentSerializer)
    def post(self, request, id=None, slug=None):
        """Generates secure upload intent parameters, validates file specs, and checks storage quota."""
        if not has_family_permission(request.family_membership, 'memories.upload'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Your role cannot upload files to this family workspace."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        serializer = MediaUploadIntentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            intent_data = create_media_upload_intent(
                family=family,
                file_name=serializer.validated_data['file_name'],
                mime_type=serializer.validated_data['mime_type'],
                file_size_bytes=serializer.validated_data['file_size_bytes'],
                user=request.user
            )
        except ValueError as e:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": str(e)}},
                status=status.HTTP_400_BAD_REQUEST
            )

        return success_response(
            data=intent_data,
            message="Media upload intent generated.",
            status_code=status.HTTP_201_CREATED
        )


class MediaDirectUploadView(APIView):
    """
    Uploads a real binary file into the family's private local vault with strict quota enforcement.
    """
    permission_classes = [IsFamilyMember]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, id=None, slug=None):
        if not has_family_permission(request.family_membership, 'memories.upload'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Your role cannot upload files to this family workspace."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        file_obj = request.FILES.get('file')
        if not file_obj:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "File is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            asset = save_uploaded_media_file(family=family, file_obj=file_obj, user=request.user)
        except ValueError as exc:
            err_msg = str(exc)
            err_code = "STORAGE_QUOTA_EXCEEDED" if "quota exceeded" in err_msg.lower() else "VALIDATION_ERROR"
            return Response(
                {"success": False, "error": {"code": err_code, "message": err_msg}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return success_response(
            data={
                "media_asset_id": str(asset.id),
                "file_name": asset.file_name,
                "media_type": asset.media_type,
                "mime_type": asset.mime_type,
                "file_size_bytes": asset.file_size_bytes,
                "storage_key": asset.storage_key,
                "file_url": asset.public_url,
                "thumbnail_url": asset.thumbnail_url,
                "checksum_sha256": asset.checksum_sha256,
            },
            message="File uploaded and tracked in family storage.",
            status_code=status.HTTP_201_CREATED,
        )


class MediaFileServeView(APIView):
    """
    Tenant-isolated file download/view endpoint verifying active membership or valid HMAC ?sig= token.
    """
    permission_classes = [permissions.AllowAny]

    def get(self, request, asset_id, id=None, slug=None):
        from apps.families.models import Family, FamilyMembership
        from apps.families.permissions import has_family_permission, is_family_manager
        from apps.media_storage.object_store import is_authorized_family_media_request, open_storage_response

        family = (
            Family.objects.filter(slug=slug).first()
            if slug
            else Family.objects.filter(id=id).first()
        )
        if not family:
            raise Http404("Media file not found.")
        if not is_authorized_family_media_request(request, family):
            return Response(
                {"success": False, "error": {"code": "UNAUTHORIZED", "message": "Authentication required to access family media."}},
                status=status.HTTP_401_UNAUTHORIZED if not request.user.is_authenticated else status.HTTP_403_FORBIDDEN,
            )

        asset = MediaAsset.objects.filter(id=asset_id, family=family).first()
        if not asset:
            raise Http404("Media file not found.")
        can_moderate = False
        if request.user.is_authenticated:
            membership = FamilyMembership.objects.filter(
                family=family,
                user=request.user,
                status=FamilyMembership.MembershipStatus.ACTIVE,
            ).select_related('role').first()
            if membership:
                can_moderate = is_family_manager(membership) or has_family_permission(
                    membership, 'memories.moderate'
                )
        if asset.is_quarantined and not can_moderate:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Pending or quarantined media requires moderator approval."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        return open_storage_response(
            asset.storage_key,
            content_type=asset.mime_type or 'application/octet-stream',
            range_header=request.headers.get('Range'),
            is_private=True,
            bucket_name=asset.storage_bucket if asset.storage_bucket != 'local-media-vault' else None,
        )


class MediaAssetDetailView(APIView):
    """
    Deletes a MediaAsset and reclaims its storage bytes atomically.
    Allowed for the uploader or Family Owner / Legacy Steward / Family Admin.
    """
    permission_classes = [IsFamilyMember]

    def delete(self, request, asset_id, id=None, slug=None):
        asset = MediaAsset.objects.filter(id=asset_id, family=request.family).first()
        if not asset:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Media asset not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        is_admin = request.family_membership.role.code in [
            FamilyRole.SystemRole.OWNER,
            FamilyRole.SystemRole.LEGACY_STEWARD,
            FamilyRole.SystemRole.ADMIN,
        ]
        if asset.uploaded_by_id != request.user.id and not is_admin:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the uploader or a Family Admin can delete this file."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        freed_bytes = asset.file_size_bytes
        delete_media_asset_and_file(asset)
        return success_response(
            data={"deleted_asset_id": str(asset_id), "freed_bytes": freed_bytes},
            message="Media file deleted and workspace storage reclaimed.",
        )
