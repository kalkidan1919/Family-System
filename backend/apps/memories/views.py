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

from apps.families.permissions import IsFamilyMember, IsFamilyAdmin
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

        serializer = MemorySerializer(queryset.distinct(), many=True)
        return success_response(data=serializer.data)

    @extend_schema(request=CreateMemorySerializer, responses={201: MemorySerializer})
    def post(self, request, id=None, slug=None):
        """Creates a memory item in the family vault."""
        family = request.family
        serializer = CreateMemorySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        memory = serializer.save(
            family=family,
            created_by=request.user,
            status=Memory.MemoryStatus.PUBLISHED,
            moderation_status=Memory.ModerationStatus.APPROVED
        )

        return success_response(
            data=MemorySerializer(memory).data,
            message=f"Memory '{memory.title}' added to vault.",
            status_code=status.HTTP_201_CREATED
        )


class MemoryDetailView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, memory_id, id=None, slug=None):
        """Retrieves single memory details."""
        family = request.family
        memory = Memory.objects.filter(id=memory_id, family=family).first()
        if not memory:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Memory not found."}}, status=status.HTTP_404_NOT_FOUND)

        return success_response(data=MemorySerializer(memory).data)

    def patch(self, request, memory_id, id=None, slug=None):
        """Updates memory metadata (title, description, tags, approximate date)."""
        family = request.family
        memory = Memory.objects.filter(id=memory_id, family=family).first()
        if not memory:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Memory not found."}}, status=status.HTTP_404_NOT_FOUND)

        serializer = CreateMemorySerializer(memory, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()

        return success_response(data=MemorySerializer(updated).data, message="Memory updated.")

    def delete(self, request, memory_id, id=None, slug=None):
        """Moves a memory to trash."""
        family = request.family
        memory = Memory.objects.filter(id=memory_id, family=family).first()
        if not memory:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Memory not found."}}, status=status.HTTP_404_NOT_FOUND)

        memory.status = Memory.MemoryStatus.TRASHED
        memory.trashed_at = timezone.now()
        memory.save(update_fields=['status', 'trashed_at'])

        return success_response(message="Memory moved to trash.")


class MemoryTrashView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Lists memories currently in the trash."""
        family = request.family
        trashed = Memory.objects.filter(family=family, status=Memory.MemoryStatus.TRASHED)
        return success_response(data=MemorySerializer(trashed, many=True).data)

    def post(self, request, memory_id=None, action=None, id=None, slug=None):
        """Restores or permanently deletes a trashed memory, or purges all trashed items."""
        family = request.family
        req_action = (action or request.data.get('action') or '').lower()

        if memory_id is None and req_action == 'purge_all':
            is_admin = request.family_membership.role.code in [
                FamilyRole.SystemRole.OWNER,
                FamilyRole.SystemRole.ADMIN,
            ]
            if not is_admin:
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "Admin authorization required to permanently purge."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
            Memory.objects.filter(family=family, status=Memory.MemoryStatus.TRASHED).delete()
            return success_response(message="Archive trash permanently emptied.")

        memory = Memory.objects.filter(id=memory_id, family=family, status=Memory.MemoryStatus.TRASHED).first()
        if not memory:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Item not in trash."}}, status=status.HTTP_404_NOT_FOUND)

        if req_action == 'restore':
            memory.status = Memory.MemoryStatus.PUBLISHED
            memory.trashed_at = None
            memory.save(update_fields=['status', 'trashed_at'])
            return success_response(message="Memory restored to vault.")

        elif req_action == 'purge':
            is_admin = request.family_membership.role.code in [FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.ADMIN]
            if not is_admin:
                return Response({"success": False, "error": {"code": "FORBIDDEN", "message": "Admin authorization required to permanently purge."}}, status=status.HTTP_403_FORBIDDEN)

            asset = memory.media_asset
            memory.delete()
            if asset and not asset.memories.exists():
                from apps.media_storage.services import delete_media_asset_and_file
                delete_media_asset_and_file(asset)
            return success_response(message="Memory permanently deleted.")

        return Response({"success": False, "error": {"code": "BAD_REQUEST", "message": "Use 'restore', 'purge', or 'purge_all'."}}, status=status.HTTP_400_BAD_REQUEST)


SAFE_MEMORY_MEDIA_RE = re.compile(
    r'^[0-9a-f-]{36}\.(png|jpe?g|webp|gif|pdf|mp3|wav|ogg|m4a|aac|mp4|mov|webm)$',
    re.IGNORECASE,
)

MEMORY_EXT_MEDIA_TYPE = {
    'png': Memory.MediaType.IMAGE,
    'jpg': Memory.MediaType.IMAGE,
    'jpeg': Memory.MediaType.IMAGE,
    'webp': Memory.MediaType.IMAGE,
    'gif': Memory.MediaType.IMAGE,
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


def store_memory_media_file(
    family: Family,
    file_obj,
    user=None,
    requested_type: str = '',
    is_quarantined: bool = False,
):
    """
    Validates, checks quota, stores an uploaded memory file under MEDIA_ROOT/memories/<family.id>/,
    and records a MediaAsset ledger entry. Raises ValueError on validation/quota failure.
    """
    import hashlib
    from django.db import transaction
    from apps.media_storage.models import MediaAsset
    from apps.media_storage.services import check_family_storage_quota

    if not file_obj:
        raise ValueError("Media file is required.")

    if file_obj.size > 50 * 1024 * 1024:
        raise ValueError("Media file must be under 50 MB.")

    ext = os.path.splitext(file_obj.name)[1].lower().lstrip('.')
    inferred_type = MEMORY_EXT_MEDIA_TYPE.get(ext)
    if not inferred_type:
        raise ValueError(
            "Unsupported file type. Upload PNG, JPG, WebP, GIF, PDF, MP3, WAV, OGG, M4A, AAC, MP4, MOV, or WebM."
        )

    req_upper = (requested_type or '').upper()
    media_type = req_upper if req_upper in dict(Memory.MediaType.choices) else inferred_type

    filename = f"{uuid.uuid4()}.{ext}"
    storage_key = f"memories/{family.id}/{filename}"
    dest_dir = os.path.join(str(settings.MEDIA_ROOT), 'memories', str(family.id))
    dest_path = os.path.join(dest_dir, filename)
    media_url = f"/api/v1/families/by-slug/{family.slug}/memories/media/{filename}/"
    thumbnail_url = media_url if inferred_type == Memory.MediaType.IMAGE else ""
    mime_type = getattr(file_obj, 'content_type', '') or 'application/octet-stream'

    with transaction.atomic():
        locked_family = Family.objects.select_for_update().get(pk=family.pk)
        quota_ok, quota_err = check_family_storage_quota(locked_family, file_obj.size)
        if not quota_ok:
            raise ValueError(quota_err)

        os.makedirs(dest_dir, exist_ok=True)
        hasher = hashlib.sha256()
        actual_bytes = 0
        try:
            with open(dest_path, 'wb+') as dest:
                for chunk in file_obj.chunks():
                    dest.write(chunk)
                    hasher.update(chunk)
                    actual_bytes += len(chunk)
            if actual_bytes != file_obj.size:
                quota_ok_after, quota_err_after = check_family_storage_quota(locked_family, actual_bytes)
                if not quota_ok_after:
                    raise ValueError(quota_err_after)
        except Exception:
            if os.path.isfile(dest_path):
                try:
                    os.remove(dest_path)
                except OSError:
                    pass
            raise

        asset = MediaAsset.objects.create(
            family=locked_family,
            uploaded_by=user,
            media_type=media_type,
            file_name=file_obj.name[:255],
            mime_type=mime_type[:120],
            file_size_bytes=actual_bytes,
            storage_key=storage_key,
            storage_bucket='local-media-vault',
            public_url=media_url,
            thumbnail_url=thumbnail_url,
            checksum_sha256=hasher.hexdigest(),
            processing_status=MediaAsset.ProcessingStatus.READY,
            is_quarantined=is_quarantined,
        )

    return {
        "media_asset_id": str(asset.id),
        "url": media_url,
        "thumbnail_url": thumbnail_url,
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
        """Serves an uploaded family memory file safely by unguessable UUID filename."""
        if not SAFE_MEMORY_MEDIA_RE.match(filename):
            raise Http404("Invalid filename.")

        family = (
            Family.objects.filter(slug=slug).first()
            if slug
            else Family.objects.filter(id=id).first()
        )
        if not family:
            raise Http404("Family not found.")

        file_path = os.path.join(str(settings.MEDIA_ROOT), 'memories', str(family.id), filename)
        if not os.path.isfile(file_path):
            raise Http404("Media file not found.")
        return FileResponse(open(file_path, 'rb'))


class ModerationQueueView(APIView):
    permission_classes = [IsFamilyAdmin]

    def get(self, request, id=None, slug=None):
        """Lists unapproved guest uploads waiting for family review, optionally filtered by event_id/slug."""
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
        family = request.family
        serializer = CreateAlbumSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        album = serializer.save(family=family, created_by=request.user)
        return success_response(
            data=AlbumSerializer(album).data,
            message=f"Album '{album.title}' created.",
            status_code=status.HTTP_201_CREATED
        )


class AlbumDetailView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, album_id, id=None, slug=None):
        """Retrieves album and all associated memories in order."""
        family = request.family
        album = Album.objects.filter(
            Q(id=album_id) | Q(slug=album_id), family=family
        ).first()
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
        album = Album.objects.filter(
            Q(id=album_id) | Q(slug=album_id), family=family
        ).first()
        if not album:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Album not found."}}, status=status.HTTP_404_NOT_FOUND)

        serializer = CreateAlbumSerializer(album, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()

        return success_response(data=AlbumSerializer(updated).data, message="Album updated.")

    def delete(self, request, album_id, id=None, slug=None):
        """Deletes album without deleting underlying memories."""
        family = request.family
        album = Album.objects.filter(
            Q(id=album_id) | Q(slug=album_id), family=family
        ).first()
        if not album:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Album not found."}}, status=status.HTTP_404_NOT_FOUND)

        album.delete()
        return success_response(message="Album deleted (memories preserved in vault).")


class AlbumAddMemoriesView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(request=AddMemoryToAlbumSerializer)
    def post(self, request, album_id, id=None, slug=None):
        """Adds existing memories to an album without duplicating media files."""
        family = request.family
        album = Album.objects.filter(
            Q(id=album_id) | Q(slug=album_id), family=family
        ).first()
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
