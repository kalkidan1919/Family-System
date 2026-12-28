import uuid
from django.conf import settings
from django.db import transaction
from django.db.models import F
from rest_framework import status, permissions
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.views import APIView
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema

from apps.families.permissions import IsFamilyMember, IsFamilyAdmin, has_family_permission
from apps.common.responses import success_response
from apps.events.models import Event
from apps.guest_uploads.models import EventQRToken
from apps.guest_uploads.serializers import (
    EventQRTokenSerializer, CreateQRTokenSerializer,
    GuestSessionInitSerializer, GuestMemoryUploadSerializer
)
from apps.guest_uploads.services import (
    generate_event_qr_token, inspect_event_qr_token,
    create_guest_upload_session, verify_guest_session
)
from apps.media_storage.services import create_media_upload_intent
from apps.memories.models import Memory


def _resolve_qr_event(family, event_id):
    qs = Event.objects.filter(family=family)
    try:
        uid = uuid.UUID(str(event_id))
        return qs.filter(id=uid).first()
    except (ValueError, TypeError):
        return qs.filter(slug=str(event_id)).first()


class EventQRTokenManageView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, event_id, id=None, slug=None):
        """Lists active QR upload tokens for an event."""
        family = request.family
        event = _resolve_qr_event(family, event_id)
        if not event:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}}, status=status.HTTP_404_NOT_FOUND)

        tokens = event.qr_tokens.all()
        return success_response(data=EventQRTokenSerializer(tokens, many=True).data)

    @extend_schema(request=CreateQRTokenSerializer)
    def post(self, request, event_id, id=None, slug=None):
        """Generates a new cryptographic QR code token for table tents / attendee posters."""
        if not has_family_permission(request.family_membership, 'events.manage'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Your role cannot generate event QR upload tokens."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        fam_settings = family.settings or {}
        if str(fam_settings.get('privacy') or '').upper() == 'STRICT_PRIVATE' or fam_settings.get('allow_guest_uploads') is False:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "FORBIDDEN",
                        "message": "Guest QR uploads are disabled by this family workspace's privacy settings.",
                    },
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        event = _resolve_qr_event(family, event_id)
        if not event:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}}, status=status.HTTP_404_NOT_FOUND)

        serializer = CreateQRTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        token_obj, raw_token = generate_event_qr_token(
            event=event,
            label=serializer.validated_data.get('label', 'Table Tent QR'),
            expires_in_days=serializer.validated_data.get('expires_in_days', 7),
            max_uploads=serializer.validated_data.get('max_uploads', 150)
        )

        frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
        return success_response(
            data={
                "id": str(token_obj.id),
                "label": token_obj.label,
                "expires_at": token_obj.expires_at.isoformat(),
                "qr_token": raw_token, # Sent once to client to generate QR code graphic
                "upload_portal_url": f"{frontend_url}/events/upload/{raw_token}",
            },
            message="QR token generated.",
            status_code=status.HTTP_201_CREATED
        )


class EventQRTokenRevokeView(APIView):
    permission_classes = [IsFamilyAdmin]

    def post(self, request, token_id, id=None, slug=None):
        """Revokes a QR token."""
        family = request.family
        token_obj = EventQRToken.objects.filter(id=token_id, family=family).first()
        if not token_obj:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Token not found."}}, status=status.HTTP_404_NOT_FOUND)

        token_obj.is_revoked = True
        token_obj.save(update_fields=['is_revoked'])
        return success_response(message="QR upload token revoked.")


class PublicQRInspectView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'public_guest'

    def get(self, request, raw_token):
        """Publicly inspects an event QR code for guests without an account."""
        try:
            event_meta = inspect_event_qr_token(raw_token)
        except ValueError as e:
            return Response(
                {"success": False, "error": {"code": "INVALID_TOKEN", "message": str(e)}},
                status=status.HTTP_400_BAD_REQUEST
            )

        return success_response(data=event_meta)


class PublicGuestSessionStartView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'public_guest'

    @extend_schema(request=GuestSessionInitSerializer)
    def post(self, request):
        """Starts an ephemeral guest upload session."""
        serializer = GuestSessionInitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        raw_token = serializer.validated_data['qr_token']
        guest_nickname = serializer.validated_data.get('guest_nickname', 'Guest Attendee')

        ip = request.META.get('REMOTE_ADDR')
        user_agent = request.META.get('HTTP_USER_AGENT', '')

        try:
            session, raw_session_token = create_guest_upload_session(
                raw_token=raw_token,
                guest_nickname=guest_nickname,
                ip_address=ip,
                user_agent=user_agent
            )
        except ValueError as e:
            return Response(
                {"success": False, "error": {"code": "INVALID_TOKEN", "message": str(e)}},
                status=status.HTTP_400_BAD_REQUEST
            )

        return success_response(
            data={
                "session_token": raw_session_token,
                "guest_nickname": session.guest_nickname,
                "event_title": session.qr_token.event.title,
                "expires_at": session.expires_at.isoformat(),
            },
            message=f"Welcome, {session.guest_nickname}!",
            status_code=status.HTTP_201_CREATED
        )


class PublicGuestUploadView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'public_guest'
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @extend_schema(request=GuestMemoryUploadSerializer)
    def post(self, request):
        """Processes an authenticated guest upload (real multipart binary file or metadata intent) into vault/moderation."""
        from apps.memories.views import store_memory_media_file

        auth_header = request.headers.get('Authorization', '')
        session_token = request.headers.get('X-Guest-Session') or (
            auth_header.split(' ')[1] if auth_header.startswith('Bearer ') else auth_header
        )
        if not session_token:
            return Response(
                {"success": False, "error": {"code": "UNAUTHORIZED", "message": "Guest session token required."}},
                status=status.HTTP_401_UNAUTHORIZED
            )

        try:
            session = verify_guest_session(session_token)
        except ValueError as e:
            return Response(
                {"success": False, "error": {"code": "INVALID_SESSION", "message": str(e)}},
                status=status.HTTP_401_UNAUTHORIZED
            )

        event = session.qr_token.event
        if not event.enable_guest_uploads:
            return Response(
                {"success": False, "error": {"code": "GUEST_UPLOADS_DISABLED", "message": "Guest uploads are disabled for this event."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        family = session.qr_token.family
        file_obj = request.FILES.get('file')

        if file_obj:
            try:
                stored = store_memory_media_file(
                    family=family,
                    file_obj=file_obj,
                    requested_type=request.data.get('media_type', ''),
                    is_quarantined=event.require_guest_upload_moderation,
                )
            except ValueError as e:
                return Response(
                    {"success": False, "error": {"code": "UPLOAD_REJECTED", "message": str(e)}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            media_asset_id = stored['media_asset_id']
            media_type = stored['media_type']
            media_url = stored['url']
            thumbnail_url = stored['thumbnail_url']
            upload_url = stored['url']
            raw_caption = (request.data.get('caption') or '').strip()
        else:
            serializer = GuestMemoryUploadSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            try:
                intent = create_media_upload_intent(
                    family=family,
                    file_name=serializer.validated_data['file_name'],
                    mime_type=serializer.validated_data['mime_type'],
                    file_size_bytes=serializer.validated_data['file_size_bytes'],
                    is_quarantined=event.require_guest_upload_moderation
                )
            except ValueError as e:
                return Response(
                    {"success": False, "error": {"code": "UPLOAD_REJECTED", "message": str(e)}},
                    status=status.HTTP_400_BAD_REQUEST
                )
            media_asset_id = intent['media_asset_id']
            media_type = intent['media_type']
            media_url = intent['public_url']
            thumbnail_url = intent['thumbnail_url']
            upload_url = intent['upload_url']
            raw_caption = (serializer.validated_data.get('caption') or '').strip()

        # Create memory record in vault (either Published or Pending Review based on event policy)
        moderation_status = (
            Memory.ModerationStatus.PENDING if event.require_guest_upload_moderation
            else Memory.ModerationStatus.APPROVED
        )
        memory_status = (
            Memory.MemoryStatus.PENDING_REVIEW if event.require_guest_upload_moderation
            else Memory.MemoryStatus.PUBLISHED
        )

        caption = raw_caption or f"Photo by {session.guest_nickname}"
        with transaction.atomic():
            locked_qr = EventQRToken.objects.select_for_update().get(id=session.qr_token_id)
            if locked_qr.is_revoked or locked_qr.uploads_count >= locked_qr.max_uploads:
                return Response(
                    {"success": False, "error": {"code": "UPLOAD_LIMIT_REACHED", "message": "This QR code has reached its upload limit or been revoked."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
            memory = Memory.objects.create(
                family=family,
                media_asset_id=media_asset_id,
                title=caption[:100],
                description=caption,
                media_type=media_type,
                media_url=media_url,
                thumbnail_url=thumbnail_url,
                event=event,
                taken_at=event.start_datetime.date() if event.start_datetime else None,
                taken_year=event.start_datetime.year if event.start_datetime else None,
                location_name=event.location_name or '',
                status=memory_status,
                moderation_status=moderation_status,
                guest_session=session
            )
            EventQRToken.objects.filter(id=locked_qr.id).update(uploads_count=F('uploads_count') + 1)

        from apps.families.models import FamilyRole
        from apps.notifications.models import Notification
        from apps.notifications.services import notify_family_members
        notif_desc = (
            f"{session.guest_nickname} uploaded a photo to {event.title}. "
            + (
                "Open the event to approve and publish it."
                if event.require_guest_upload_moderation
                else "It is now visible in the Event Memory Stream."
            )
        )
        notify_family_members(
            family=family,
            title=f"New Guest Photo for {event.title}",
            description=notif_desc,
            category=Notification.Category.MEMORY,
            actor=None,
            action_url=f"/{family.slug}/events/{event.slug}/stream",
            role_codes=[FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.ADMIN, FamilyRole.SystemRole.LEGACY_STEWARD],
        )

        return success_response(
            data={
                "memory_id": str(memory.id),
                "upload_url": upload_url,
                "media_url": media_url,
                "status": memory.status,
                "message": "Upload queued for moderation." if event.require_guest_upload_moderation else "Upload completed!"
            },
            message="Media uploaded successfully.",
            status_code=status.HTTP_201_CREATED
        )
