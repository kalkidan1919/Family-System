import os
import re
import uuid
import requests
from django.conf import settings
from django.http import FileResponse, Http404
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.views import APIView
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema

from apps.families.models import Family
from apps.families.permissions import (
    IsFamilyMember, has_family_permission, is_family_manager,
)
from apps.common.responses import success_response
from apps.events.models import Event, EventGuest, EventGuestbookEntry
from apps.events.serializers import (
    EventSerializer, CreateEventSerializer,
    EventGuestSerializer, EventGuestbookEntrySerializer
)


SAFE_EVENT_COVER_RE = re.compile(r'^[a-f0-9-]+\.(png|jpe?g|jfif|webp|gif|heic|avif)$', re.IGNORECASE)


def _resolve_family_event(family, event_id):
    """Look up an event within a family by either UUID or slug without raising UUID ValidationError."""
    qs = Event.objects.select_related('created_by').filter(family=family)
    try:
        uid = uuid.UUID(str(event_id))
        return qs.filter(id=uid).first()
    except (ValueError, TypeError):
        return qs.filter(slug=str(event_id)).first()


class EventListView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(responses={200: EventSerializer(many=True)})
    def get(self, request, id=None, slug=None):
        """Lists family events with status and type filters."""
        family = request.family
        queryset = Event.objects.select_related('created_by').filter(family=family)

        status_param = request.query_params.get('status')
        if status_param:
            queryset = queryset.filter(status=status_param.upper())

        event_type = request.query_params.get('type')
        if event_type:
            queryset = queryset.filter(event_type=event_type.upper())

        search = request.query_params.get('search')
        if search:
            from django.db.models import Q
            queryset = queryset.filter(
                Q(title__icontains=search) |
                Q(title_amharic__icontains=search) |
                Q(location_name__icontains=search) |
                Q(location_city__icontains=search) |
                Q(description__icontains=search)
            )

        serializer = EventSerializer(queryset, many=True)
        return success_response(data=serializer.data)

    @extend_schema(request=CreateEventSerializer, responses={201: EventSerializer})
    def post(self, request, id=None, slug=None):
        """Creates a new family event with the authenticated creator automatically set as host."""
        if not has_family_permission(request.family_membership, 'events.manage'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Your role cannot create family events."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        serializer = CreateEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        event = serializer.save(family=family, created_by=request.user)
        from apps.notifications.models import Notification
        from apps.notifications.services import notify_family_members
        notify_family_members(
            family=family,
            title=f"New Family Event: {event.title}",
            description=f"{request.user.full_name or request.user.email} scheduled an event in {family.name}.",
            category=Notification.Category.EVENT,
            actor=request.user,
            action_url=f"/{family.slug}/events",
            exclude_user_id=request.user.id,
        )
        return success_response(
            data=EventSerializer(event).data,
            message=f"Event '{event.title}' created.",
            status_code=status.HTTP_201_CREATED
        )


class EventDetailView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, event_id, id=None, slug=None):
        """Retrieves full details for an event."""
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}},
                status=status.HTTP_404_NOT_FOUND
            )
        return success_response(data=EventSerializer(event).data)

    def patch(self, request, event_id, id=None, slug=None):
        """Updates event details."""
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}},
                status=status.HTTP_404_NOT_FOUND
            )

        if not (is_family_manager(request.family_membership) or event.created_by_id == request.user.id):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the host or a family manager can update this event."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = CreateEventSerializer(event, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()

        return success_response(data=EventSerializer(updated).data, message="Event updated.")

    def delete(self, request, event_id, id=None, slug=None):
        """Deletes an event."""
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}},
                status=status.HTTP_404_NOT_FOUND
            )

        if not (is_family_manager(request.family_membership) or event.created_by_id == request.user.id):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the host or a family manager can delete this event."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        event.delete()
        return success_response(message="Event removed.")


class EventGuestListView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, event_id, id=None, slug=None):
        """Lists registered guests and their RSVP status."""
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}}, status=status.HTTP_404_NOT_FOUND)

        guests = event.guests.all()
        return success_response(data=EventGuestSerializer(guests, many=True).data)

    def post(self, request, event_id, id=None, slug=None):
        """Adds or updates a guest RSVP on the event invitation list."""
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}}, status=status.HTTP_404_NOT_FOUND)

        email = (request.data.get('email') or '').strip()
        if email:
            existing = EventGuest.objects.filter(event=event, email__iexact=email).first()
            if existing:
                rsvp_status = (request.data.get('rsvp_status') or existing.rsvp_status).upper()
                existing.rsvp_status = rsvp_status
                existing.responded_at = timezone.now()
                if request.data.get('full_name'):
                    existing.full_name = request.data['full_name']
                if 'party_size' in request.data:
                    existing.party_size = int(request.data['party_size'])
                existing.save()
                return success_response(data=EventGuestSerializer(existing).data, message="RSVP updated.")

        serializer = EventGuestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        extra = {}
        if serializer.validated_data.get('rsvp_status') and serializer.validated_data['rsvp_status'] != EventGuest.RSVPStatus.PENDING:
            extra['responded_at'] = timezone.now()
        guest = serializer.save(event=event, **extra)
        return success_response(data=EventGuestSerializer(guest).data, message="Guest added to event roster.", status_code=status.HTTP_201_CREATED)


class EventGuestRSVPView(APIView):
    permission_classes = [IsFamilyMember]

    def patch(self, request, event_id, guest_id, id=None, slug=None):
        """Updates RSVP response for a guest."""
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}}, status=status.HTTP_404_NOT_FOUND)

        guest = EventGuest.objects.filter(id=guest_id, event=event).first()
        if not guest:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Guest not found."}}, status=status.HTTP_404_NOT_FOUND)

        rsvp_status = request.data.get('rsvp_status')
        if rsvp_status:
            guest.rsvp_status = rsvp_status.upper()
            guest.responded_at = timezone.now()
        if 'party_size' in request.data:
            guest.party_size = int(request.data['party_size'])
        if 'dietary_notes' in request.data:
            guest.dietary_notes = request.data['dietary_notes']

        guest.save()
        return success_response(data=EventGuestSerializer(guest).data, message="RSVP updated.")


class EventGuestbookView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, event_id, id=None, slug=None):
        """Lists guestbook blessings and messages."""
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}}, status=status.HTTP_404_NOT_FOUND)

        entries = event.guestbook_entries.all()
        return success_response(data=EventGuestbookEntrySerializer(entries, many=True).data)

    def post(self, request, event_id, id=None, slug=None):
        """Leaves a message in the event guestbook."""
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}}, status=status.HTTP_404_NOT_FOUND)

        serializer = EventGuestbookEntrySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = serializer.save(event=event)

        return success_response(data=EventGuestbookEntrySerializer(entry).data, message="Message left in guestbook.", status_code=status.HTTP_201_CREATED)


class EventCoverUploadView(APIView):
    permission_classes = [IsFamilyMember]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, id=None, slug=None):
        """Uploads a cover/profile image for a family event and returns its API URL."""
        if not has_family_permission(request.family_membership, 'events.manage'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Your role cannot upload event covers."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        file_obj = request.FILES.get('file')
        if not file_obj:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Image file is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if file_obj.size > 5 * 1024 * 1024:
            return Response(
                {"success": False, "error": {"code": "FILE_TOO_LARGE", "message": "Cover image must be under 5 MB."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ext = os.path.splitext(file_obj.name)[1].lower().lstrip('.')
        if ext not in ('png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'heic', 'avif'):
            mime = (getattr(file_obj, 'content_type', '') or '').split(';')[0].strip().lower()
            ext = {
                'image/png': 'png',
                'image/jpeg': 'jpg',
                'image/jpg': 'jpg',
                'image/webp': 'webp',
                'image/gif': 'gif',
                'image/heic': 'heic',
                'image/heif': 'heic',
                'image/avif': 'avif',
            }.get(mime, '')
        if not ext:
            return Response(
                {"success": False, "error": {"code": "INVALID_FORMAT", "message": "Only PNG, JPG, WebP, GIF, HEIC, and AVIF images are supported."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from apps.media_storage.services import check_family_storage_quota
        quota_ok, quota_err = check_family_storage_quota(family, file_obj.size)
        if not quota_ok:
            return Response(
                {"success": False, "error": {"code": "STORAGE_QUOTA_EXCEEDED", "message": quota_err}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        filename = f"{uuid.uuid4()}.{ext}"
        storage_key = f"event_covers/{family.id}/{filename}"
        from apps.media_storage.object_store import put_storage_object

        content_type = getattr(file_obj, 'content_type', '') or f"image/{'jpeg' if ext == 'jpg' else ext}"
        put_storage_object(storage_key, file_obj, content_type=content_type)

        cover_url = f"/api/v1/families/by-slug/{family.slug}/events/cover/{filename}/"
        return success_response(data={"url": cover_url, "filename": filename}, status_code=status.HTTP_201_CREATED)


class EventCoverServeView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request, filename, id=None, slug=None):
        """Serves an uploaded event cover image safely by unguessable UUID filename."""
        if not SAFE_EVENT_COVER_RE.match(filename):
            raise Http404("Invalid filename.")

        family = (
            Family.objects.filter(slug=slug).first()
            if slug
            else Family.objects.filter(id=id).first()
        )
        if not family:
            raise Http404("Family not found.")

        from apps.media_storage.object_store import open_storage_response

        return open_storage_response(f"event_covers/{family.id}/{filename}")


class EventLocationSearchView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Searches real venue locations via OpenStreetMap Nominatim."""
        query = (request.query_params.get('q') or '').strip()
        if len(query) < 2:
            return success_response(data=[])

        try:
            resp = requests.get(
                "https://nominatim.openstreetmap.org/search",
                params={
                    "q": query,
                    "format": "jsonv2",
                    "addressdetails": 1,
                    "limit": 6,
                },
                headers={
                    "User-Agent": "KinKeep-Family-Platform/1.0 (https://github.com/kalkidan1919/Family-System)",
                    "Accept-Language": "en",
                },
                timeout=8,
            )
            resp.raise_for_status()
            raw_results = resp.json() if isinstance(resp.json(), list) else []
        except requests.RequestException as exc:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "LOCATION_SEARCH_UNAVAILABLE",
                        "message": f"Location search service unavailable: {exc}",
                    },
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        results = []
        for item in raw_results:
            addr = item.get('address') or {}
            city = (
                addr.get('city')
                or addr.get('town')
                or addr.get('village')
                or addr.get('state_district')
                or addr.get('state')
                or ''
            )
            country = addr.get('country') or ''
            display_name = item.get('display_name') or ''
            name = item.get('name') or (display_name.split(',')[0].strip() if display_name else query)
            results.append({
                "place_id": str(item.get('place_id', '')),
                "name": name,
                "display_name": display_name,
                "address": display_name,
                "city": city,
                "country": country,
                "latitude": item.get('lat'),
                "longitude": item.get('lon'),
            })
        return success_response(data=results)
