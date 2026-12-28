import os
import re
import uuid
from django.conf import settings
from django.http import FileResponse, Http404
from django.utils import timezone
from django.db.models import Q
from rest_framework import status, permissions
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.views import APIView
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema

from apps.families.permissions import (
    IsFamilyMember, IsFamilyAdmin, has_family_permission, is_family_manager,
)
from apps.families.models import Family, FamilyRole
from apps.common.responses import success_response
from apps.memories.models import Memory, Album, AlbumMemoryLink
from apps.memories.serializers import (
    MemorySerializer, CreateMemorySerializer,
    AlbumSerializer, CreateAlbumSerializer,
    AddMemoryToAlbumSerializer, ModerationActionSerializer
)


class MemoryListView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(responses={200: MemorySerializer(many=True)})
    def get(self, request, id=None, slug=None):
        """Lists active published memories in the family vault."""
        family = request.family
        queryset = Memory.objects.filter(
            family=family, status=Memory.MemoryStatus.PUBLISHED
        )

        media_type = request.query_params.get('type')
        if media_type:
            queryset = queryset.filter(media_type=media_type.upper())

        event_param = request.query_params.get('event_id') or request.query_params.get('event')
        if event_param:
            try:
                event_uuid = uuid.UUID(str(event_param))
                queryset = queryset.filter(event_id=event_uuid)
            except (ValueError, TypeError):
                queryset = queryset.filter(event__slug=str(event_param))

        person_id = request.query_params.get('person_id')
        if person_id:
            queryset = queryset.filter(linked_persons__id=person_id)

        search = request.query_params.get('search')
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) |
                Q(description__icontains=search) |
                Q(location_name__icontains=search)
            )

        serializer = MemorySerializer(queryset.distinct(), many=True, context={'request': request})
        return success_response(data=serializer.data)

    @extend_schema(request=CreateMemorySerializer, responses={201: MemorySerializer})
    def post(self, request, id=None, slug=None):
        """Creates a memory item in the family vault."""
        if not has_family_permission(request.family_membership, 'memories.upload'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Your role cannot add memories to the vault."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        serializer = CreateMemorySerializer(data=request.data, context={'family': family})
        serializer.is_valid(raise_exception=True)

        memory = serializer.save(
            family=family,
            created_by=request.user,
            status=Memory.MemoryStatus.PUBLISHED,
            moderation_status=Memory.ModerationStatus.APPROVED
        )

        return success_response(
            data=MemorySerializer(memory, context={'request': request}).data,
            message=f"Memory '{memory.title}' added to vault.",
            status_code=status.HTTP_201_CREATED
        )


class MemoryDetailView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, memory_id, id=None, slug=None):
        """Retrieves single memory details (restricting unpublished/trashed memories to moderators/uploader)."""
        family = request.family
        memory = Memory.objects.filter(id=memory_id, family=family).first()
        if not memory:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Memory not found."}}, status=status.HTTP_404_NOT_FOUND)

        can_moderate = is_family_manager(request.family_membership) or has_family_permission(
            request.family_membership, 'memories.moderate'
        )
        if memory.status != Memory.MemoryStatus.PUBLISHED and not can_moderate and memory.created_by_id != request.user.id:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Memory not found."}}, status=status.HTTP_404_NOT_FOUND)

        return success_response(data=MemorySerializer(memory, context={'request': request}).data)

    def patch(self, request, memory_id, id=None, slug=None):
        """Updates memory metadata (title, description, tags, approximate date)."""
        family = request.family
        memory = Memory.objects.filter(id=memory_id, family=family).first()
        if not memory:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Memory not found."}}, status=status.HTTP_404_NOT_FOUND)

        if not (is_family_manager(request.family_membership) or memory.created_by_id == request.user.id):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the uploader or a family manager can update this memory."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = CreateMemorySerializer(memory, data=request.data, partial=True, context={'family': family})
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()

        return success_response(data=MemorySerializer(updated, context={'request': request}).data, message="Memory updated.")

    def delete(self, request, memory_id, id=None, slug=None):
        """Moves a memory to trash."""
        family = request.family
        memory = Memory.objects.filter(id=memory_id, family=family).first()
        if not memory:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Memory not found."}}, status=status.HTTP_404_NOT_FOUND)

        if not (is_family_manager(request.family_membership) or memory.created_by_id == request.user.id):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the uploader or a family manager can delete this memory."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        memory.status = Memory.MemoryStatus.TRASHED
        memory.trashed_at = timezone.now()
        memory.save(update_fields=['status', 'trashed_at'])

        return success_response(message="Memory moved to trash.")


class MemoryTrashView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Lists memories currently in the trash (moderators or uploader only)."""
        family = request.family
        trashed = Memory.objects.filter(family=family, status=Memory.MemoryStatus.TRASHED)
        can_moderate = is_family_manager(request.family_membership) or has_family_permission(
            request.family_membership, 'memories.moderate'
        )
        if not can_moderate:
            trashed = trashed.filter(created_by=request.user)
        return success_response(data=MemorySerializer(trashed, many=True, context={'request': request}).data)

    def post(self, request, memory_id=None, action=None, id=None, slug=None):
        """Restores or permanently deletes a trashed memory, or purges all trashed items."""
        family = request.family
        req_action = (action or request.data.get('action') or '').lower()

        if memory_id is None and req_action == 'purge_all':
            if not is_family_manager(request.family_membership):
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "Admin authorization required to permanently purge."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
            trashed_qs = Memory.objects.filter(family=family, status=Memory.MemoryStatus.TRASHED)
            trashed_items = list(trashed_qs.values('id', 'media_asset_id', 'media_url'))
            asset_ids = {row['media_asset_id'] for row in trashed_items if row['media_asset_id']}
            trashed_urls = [row['media_url'] for row in trashed_items if row['media_url']]

            from apps.media_storage.models import MediaAsset
            from apps.media_storage.services import delete_media_asset_and_file
            if trashed_urls:
                extra_asset_ids = MediaAsset.objects.filter(
                    family=family,
                    public_url__in=trashed_urls,
                ).values_list('id', flat=True)
                asset_ids.update(extra_asset_ids)

            trashed_qs.delete()

            for aid in asset_ids:
                asset = MediaAsset.objects.filter(id=aid, family=family).first()
                if asset and not asset.memories.exists():
                    delete_media_asset_and_file(asset)

            return success_response(message="Archive trash permanently emptied.")

        memory = Memory.objects.filter(id=memory_id, family=family, status=Memory.MemoryStatus.TRASHED).first()
        if not memory:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Item not in trash."}}, status=status.HTTP_404_NOT_FOUND)

        if req_action == 'restore':
            if not (is_family_manager(request.family_membership) or memory.created_by_id == request.user.id):
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the uploader or a family manager can restore this memory."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
            memory.status = Memory.MemoryStatus.PUBLISHED
            memory.trashed_at = None
            memory.save(update_fields=['status', 'trashed_at'])
            return success_response(message="Memory restored to vault.")

        elif req_action == 'purge':
            if not is_family_manager(request.family_membership):
                return Response({"success": False, "error": {"code": "FORBIDDEN", "message": "Admin authorization required to permanently purge."}}, status=status.HTTP_403_FORBIDDEN)

            asset = memory.media_asset
            memory.delete()
            if asset and not asset.memories.exists():
                from apps.media_storage.services import delete_media_asset_and_file
                delete_media_asset_and_file(asset)
            return success_response(message="Memory permanently deleted.")

        return Response({"success": False, "error": {"code": "BAD_REQUEST", "message": "Use 'restore', 'purge', or 'purge_all'."}}, status=status.HTTP_400_BAD_REQUEST)


SAFE_MEMORY_MEDIA_RE = re.compile(
    r'^[0-9a-f-]{36}\.(png|jpe?g|jfif|webp|gif|heic|heif|avif|pdf|mp3|wav|ogg|m4a|aac|mp4|mov|webm)$',
    re.IGNORECASE,
)

MEMORY_EXT_MEDIA_TYPE = {
    'png': Memory.MediaType.IMAGE,
    'jpg': Memory.MediaType.IMAGE,
    'jpeg': Memory.MediaType.IMAGE,
    'jfif': Memory.MediaType.IMAGE,
    'webp': Memory.MediaType.IMAGE,
    'gif': Memory.MediaType.IMAGE,
    'heic': Memory.MediaType.IMAGE,
    'heif': Memory.MediaType.IMAGE,
    'avif': Memory.MediaType.IMAGE,
    'pdf': Memory.MediaType.DOCUMENT,
    'mp3': Memory.MediaType.AUDIO,
    'wav': Memory.MediaType.AUDIO,
    'ogg': Memory.MediaType.AUDIO,
    'm4a': Memory.MediaType.AUDIO,
    'aac': Memory.MediaType.AUDIO,
    'mp4': Memory.MediaType.VIDEO,
    'mov': Memory.MediaType.VIDEO,
    'webm': Memory.MediaType.VIDEO,
}

MEMORY_MIME_TO_EXT = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/pjpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'image/avif': 'avif',
    'application/pdf': 'pdf',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/aac': 'aac',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
}


def _infer_memory_ext(file_obj) -> str:
    ext = os.path.splitext(getattr(file_obj, 'name', '') or '')[1].lower().lstrip('.')
    if ext in MEMORY_EXT_MEDIA_TYPE:
        return ext
    mime = (getattr(file_obj, 'content_type', '') or '').split(';')[0].strip().lower()
    if mime in MEMORY_MIME_TO_EXT:
        return MEMORY_MIME_TO_EXT[mime]
    # Fallback magic-byte inspection for extensionless mobile camera blobs
    try:
        header = file_obj.read(16)
        if hasattr(file_obj, 'seek'):
            file_obj.seek(0)
        if header.startswith(b'\x89PNG\r\n\x1a\n'):
            return 'png'
        if header.startswith(b'\xff\xd8\xff'):
            return 'jpg'
        if len(header) >= 12 and header[:4] == b'RIFF' and header[8:12] == b'WEBP':
            return 'webp'
        if header.startswith((b'GIF87a', b'GIF89a')):
            return 'gif'
        if header.startswith(b'%PDF-'):
            return 'pdf'
        if len(header) >= 12 and header[4:8] == b'ftyp':
            brand = header[8:12].lower()
            if brand in (b'heic', b'heix', b'mif1', b'msf1'):
                return 'heic'
            if brand in (b'avif', b'avis'):
                return 'avif'
    except Exception:
        if hasattr(file_obj, 'seek'):
            file_obj.seek(0)
    return ''


def store_memory_media_file(
    family: Family,
    file_obj,
    user=None,
    requested_type: str = '',
    is_quarantined: bool = False,
):
    """
    Validates magic bytes, blocks executable/SVG/HTML uploads, checks quota, stores an uploaded
    memory file under MEDIA_ROOT/memories/<family.id>/, and records a MediaAsset ledger entry.
    """
    from django.db import transaction
    from apps.media_storage.models import MediaAsset
    from apps.media_storage.services import (
        MAX_FILE_SIZES, check_family_storage_quota, inspect_uploaded_binary,
    )
    from apps.media_storage.object_store import (
        delete_storage_object, get_active_storage_bucket_label, put_storage_object, sign_media_url,
    )

    if not file_obj:
        raise ValueError("Media file is required.")

    ext, canonical_mime, inferred_type = inspect_uploaded_binary(
        file_obj,
        requested_type=requested_type,
    )
    req_upper = (requested_type or '').upper()
    media_type = req_upper if req_upper in dict(Memory.MediaType.choices) else inferred_type
    max_allowed = MAX_FILE_SIZES.get(media_type, 50 * 1024 * 1024)
    if file_obj.size > max_allowed:
        max_mb = max_allowed // (1024 * 1024)
        raise ValueError(f"{media_type.title()} file must be under {max_mb} MB.")

    filename = f"{uuid.uuid4()}.{ext}"
    storage_key = f"memories/{family.id}/{filename}"
    media_url = f"/api/v1/families/by-slug/{family.slug}/memories/media/{filename}/"
    thumbnail_url = media_url if inferred_type == Memory.MediaType.IMAGE else ""

    with transaction.atomic():
        locked_family = Family.objects.select_for_update().get(pk=family.pk)
        quota_ok, quota_err = check_family_storage_quota(locked_family, file_obj.size)
        if not quota_ok:
            raise ValueError(quota_err)

        checksum_hex, actual_bytes = put_storage_object(storage_key, file_obj, content_type=canonical_mime)
        try:
            if actual_bytes != file_obj.size:
                quota_ok_after, quota_err_after = check_family_storage_quota(locked_family, actual_bytes)
                if not quota_ok_after:
                    raise ValueError(quota_err_after)
        except Exception:
            delete_storage_object(storage_key)
            raise

        asset = MediaAsset.objects.create(
            family=locked_family,
            uploaded_by=user,
            media_type=media_type,
            file_name=(getattr(file_obj, 'name', filename) or filename)[:255],
            mime_type=canonical_mime[:120],
            file_size_bytes=actual_bytes,
            storage_key=storage_key,
            storage_bucket=get_active_storage_bucket_label(),
            public_url=media_url,
            thumbnail_url=thumbnail_url,
            checksum_sha256=checksum_hex,
            processing_status=MediaAsset.ProcessingStatus.READY,
            is_quarantined=is_quarantined,
        )

    from apps.media_storage.services import emit_storage_threshold_notifications
    emit_storage_threshold_notifications(family, actor=user)

    signed_media_url = sign_media_url(media_url)
    signed_thumb_url = sign_media_url(thumbnail_url) if thumbnail_url else ""

    return {
        "media_asset_id": str(asset.id),
        "url": signed_media_url,
        "thumbnail_url": signed_thumb_url,
        "filename": filename,
        "original_name": file_obj.name,
        "media_type": media_type,
        "file_size_bytes": actual_bytes,
    }


class MemoryMediaUploadView(APIView):
    permission_classes = [IsFamilyMember]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, id=None, slug=None):
        """Uploads a real memory file (photo, PDF document, audio, or video) to family media storage with quota tracking."""
        if not has_family_permission(request.family_membership, 'memories.upload'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Your role cannot upload files to the memory vault."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        file_obj = request.FILES.get('file')
        if not file_obj:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Media file is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            data = store_memory_media_file(
                family=request.family,
                file_obj=file_obj,
                user=request.user,
                requested_type=request.data.get('media_type', ''),
            )
        except ValueError as exc:
            msg = str(exc)
            code = "STORAGE_QUOTA_EXCEEDED" if "quota" in msg.lower() else "VALIDATION_ERROR"
            return Response(
                {"success": False, "error": {"code": code, "message": msg}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return success_response(data=data, status_code=status.HTTP_201_CREATED)


class MemoryMediaServeView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, filename, id=None, slug=None):
        """Serves an uploaded family memory file only to authorized family members or signed URLs."""
        if not SAFE_MEMORY_MEDIA_RE.match(filename):
            raise Http404("Invalid filename.")

        family = (
            Family.objects.filter(slug=slug).first()
            if slug
            else Family.objects.filter(id=id).first()
        )
        if not family:
            raise Http404("Family not found.")

        from apps.families.models import FamilyMembership
        from apps.media_storage.models import MediaAsset
        from apps.media_storage.object_store import is_authorized_family_media_request, open_storage_response

        if not is_authorized_family_media_request(request, family):
            return Response(
                {"success": False, "error": {"code": "UNAUTHORIZED", "message": "Authentication required to access private family media."}},
                status=status.HTTP_401_UNAUTHORIZED if not request.user.is_authenticated else status.HTTP_403_FORBIDDEN,
            )

        storage_key = f"memories/{family.id}/{filename}"
        asset = MediaAsset.objects.filter(family=family, storage_key=storage_key).first()

        is_moderator = False
        if request.user.is_authenticated:
            membership = FamilyMembership.objects.filter(
                family=family, user=request.user, status=FamilyMembership.MembershipStatus.ACTIVE
            ).select_related('role').first()
            if membership:
                is_moderator = is_family_manager(membership) or has_family_permission(membership, 'memories.moderate')

        if not is_moderator:
            if asset and asset.is_quarantined:
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "Pending or quarantined media requires moderator approval."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
            if asset and asset.memories.filter(
                status__in=[Memory.MemoryStatus.PENDING_REVIEW, Memory.MemoryStatus.REJECTED, Memory.MemoryStatus.TRASHED]
            ).exists() and not asset.memories.filter(status=Memory.MemoryStatus.PUBLISHED).exists():
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "This media item is not published."}},
                    status=status.HTTP_403_FORBIDDEN,
                )

        resolved_mime = None
        if asset and asset.mime_type and asset.mime_type != 'application/octet-stream':
            resolved_mime = asset.mime_type.split(';')[0].strip()
        elif asset and asset.media_type == MediaAsset.MediaType.AUDIO and filename.lower().endswith('.webm'):
            resolved_mime = 'audio/webm'

        return open_storage_response(
            storage_key,
            content_type=resolved_mime,
            range_header=request.headers.get('Range'),
            is_private=True,
        )


class ModerationQueueView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Lists unapproved guest uploads waiting for family review, optionally filtered by event_id/slug."""
        if not (is_family_manager(request.family_membership) or has_family_permission(request.family_membership, 'memories.moderate')):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Reviewer or admin authorization required for moderation queue."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        pending_memories = Memory.objects.filter(
            family=family, moderation_status=Memory.ModerationStatus.PENDING
        ).select_related('event', 'guest_session', 'created_by').order_by('-created_at')

        event_param = request.query_params.get('event_id') or request.query_params.get('event')
        if event_param:
            try:
                event_uuid = uuid.UUID(str(event_param))
                pending_memories = pending_memories.filter(event_id=event_uuid)
            except (ValueError, TypeError):
                pending_memories = pending_memories.filter(event__slug=str(event_param))

        return success_response(data=MemorySerializer(pending_memories, many=True).data)

    @extend_schema(request=ModerationActionSerializer)
    def post(self, request, memory_id, id=None, slug=None):
        """Approves, flags, or rejects a pending guest upload."""
        if not (is_family_manager(request.family_membership) or has_family_permission(request.family_membership, 'memories.moderate')):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Reviewer or admin authorization required to moderate uploads."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        memory = Memory.objects.filter(id=memory_id, family=family).first()
        if not memory:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Memory not found."}}, status=status.HTTP_404_NOT_FOUND)

        serializer = ModerationActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        action = serializer.validated_data['action']
        notes = serializer.validated_data.get('notes', '')

        if action == 'APPROVE':
            memory.moderation_status = Memory.ModerationStatus.APPROVED
            memory.status = Memory.MemoryStatus.PUBLISHED
            if memory.media_asset:
                memory.media_asset.is_quarantined = False
                memory.media_asset.save(update_fields=['is_quarantined'])
            msg = "Memory approved and published to family vault."
        elif action == 'REJECT':
            memory.moderation_status = Memory.ModerationStatus.REJECTED
            memory.status = Memory.MemoryStatus.TRASHED
            msg = "Memory rejected."
        else:
            memory.moderation_status = Memory.ModerationStatus.FLAGGED
            msg = "Memory flagged for discussion."

        memory.moderation_notes = notes
        memory.save(update_fields=['moderation_status', 'status', 'moderation_notes'])

        return success_response(data=MemorySerializer(memory).data, message=msg)


class AlbumListView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(responses={200: AlbumSerializer(many=True)})
    def get(self, request, id=None, slug=None):
        """Lists family albums."""
        family = request.family
        albums = Album.objects.filter(family=family)
        return success_response(data=AlbumSerializer(albums, many=True).data)

    @extend_schema(request=CreateAlbumSerializer, responses={201: AlbumSerializer})
    def post(self, request, id=None, slug=None):
        """Creates a new album without duplicating memory files."""
        if not has_family_permission(request.family_membership, 'memories.upload'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Your role cannot create albums."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        serializer = CreateAlbumSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        album = serializer.save(family=family, created_by=request.user)
        return success_response(
            data=AlbumSerializer(album).data,
            message=f"Album '{album.title}' created.",
            status_code=status.HTTP_201_CREATED
        )


def _resolve_family_album(family, album_id):
    """Look up an album within a family by either UUID or slug without raising UUID ValidationError."""
    qs = Album.objects.filter(family=family)
    try:
        uid = uuid.UUID(str(album_id))
        return qs.filter(id=uid).first()
    except (ValueError, TypeError):
        return qs.filter(slug=str(album_id)).first()


class AlbumDetailView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, album_id, id=None, slug=None):
        """Retrieves album and all associated memories in order."""
        family = request.family
        album = _resolve_family_album(family, album_id)
        if not album:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Album not found."}}, status=status.HTTP_404_NOT_FOUND)

        links = AlbumMemoryLink.objects.filter(
            album=album, memory__status=Memory.MemoryStatus.PUBLISHED
        ).select_related('memory').order_by('order')

        memories = [link.memory for link in links]
        data = AlbumSerializer(album).data
        data['memories'] = MemorySerializer(memories, many=True).data

        return success_response(data=data)

    def patch(self, request, album_id, id=None, slug=None):
        """Updates album title or description."""
        family = request.family
        album = _resolve_family_album(family, album_id)
        if not album:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Album not found."}}, status=status.HTTP_404_NOT_FOUND)

        if not (is_family_manager(request.family_membership) or album.created_by_id == request.user.id):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the creator or a family manager can update this album."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = CreateAlbumSerializer(album, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()

        return success_response(data=AlbumSerializer(updated).data, message="Album updated.")

    def delete(self, request, album_id, id=None, slug=None):
        """Deletes album without deleting underlying memories."""
        family = request.family
        album = _resolve_family_album(family, album_id)
        if not album:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Album not found."}}, status=status.HTTP_404_NOT_FOUND)

        if not (is_family_manager(request.family_membership) or album.created_by_id == request.user.id):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the creator or a family manager can delete this album."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        album.delete()
        return success_response(message="Album deleted (memories preserved in vault).")


class AlbumAddMemoriesView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(request=AddMemoryToAlbumSerializer)
    def post(self, request, album_id, id=None, slug=None):
        """Adds existing memories to an album without duplicating media files."""
        if not has_family_permission(request.family_membership, 'memories.upload'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Your role cannot organize album memories."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        album = _resolve_family_album(family, album_id)
        if not album:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Album not found."}}, status=status.HTTP_404_NOT_FOUND)

        serializer = AddMemoryToAlbumSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        memory_ids = serializer.validated_data['memory_ids']
        valid_mems = Memory.objects.filter(id__in=memory_ids, family=family)

        current_max = AlbumMemoryLink.objects.filter(album=album).count()
        added_count = 0

        for idx, m in enumerate(valid_mems):
            _, created = AlbumMemoryLink.objects.get_or_create(
                album=album, memory=m, defaults={'order': current_max + idx}
            )
            if created:
                added_count += 1

        return success_response(
            message=f"{added_count} memories added to album '{album.title}'."
        )
