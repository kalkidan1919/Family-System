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
from apps.events.services import (
    EmailDeliveryError, hash_rsvp_token, issue_and_send_event_guest_invite,
)
from apps.events.utils import gregorian_to_ethiopian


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

        serializer = EventSerializer(queryset, many=True, context={'request': request})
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
            data=EventSerializer(event, context={'request': request}).data,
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
        return success_response(data=EventSerializer(event, context={'request': request}).data)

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

        old_cover = event.cover_image_url or ''
        serializer = CreateEventSerializer(event, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()

        new_cover = updated.cover_image_url or ''
        if old_cover and new_cover != old_cover and '/events/cover/' in old_cover:
            from apps.media_storage.services import delete_storage_asset_by_url
            delete_storage_asset_by_url(request.family, old_cover, expected_prefix='event_covers')

        return success_response(data=EventSerializer(updated, context={'request': request}).data, message="Event updated.")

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

        old_cover = event.cover_image_url or ''
        event.delete()
        if old_cover and '/events/cover/' in old_cover:
            from apps.media_storage.services import delete_storage_asset_by_url
            delete_storage_asset_by_url(request.family, old_cover, expected_prefix='event_covers')
        return success_response(message="Event removed.")


class EventGuestListView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, event_id, id=None, slug=None):
        """Lists registered guests and their RSVP status (redacting guest PII for ordinary viewers)."""
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}}, status=status.HTTP_404_NOT_FOUND)

        include_guest_pii = (
            has_family_permission(request.family_membership, 'events.manage')
            or has_family_permission(request.family_membership, 'members.view')
            or event.created_by_id == request.user.id
        )
        guests = event.guests.all()
        return success_response(
            data=EventGuestSerializer(guests, many=True, context={'include_guest_pii': include_guest_pii}).data
        )

    def post(self, request, event_id, id=None, slug=None):
        """Adds or updates a guest RSVP on the event invitation list, optionally sending an email invite."""
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}}, status=status.HTTP_404_NOT_FOUND)

        send_invite = request.data.get('send_invite') in (True, 'true', 'True', 1, '1')
        email = (request.data.get('email') or '').strip()
        personal_message = (request.data.get('personal_message') or '').strip()

        if send_invite:
            is_host_or_manager = (
                has_family_permission(request.family_membership, 'events.manage')
                or event.created_by_id == request.user.id
            )
            if not is_host_or_manager:
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "Only event hosts or managers can send email invitations."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
            if not email or '@' not in email:
                return Response(
                    {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "A valid guest email address is required to send an invitation."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        is_host_or_manager = (
            has_family_permission(request.family_membership, 'events.manage')
            or event.created_by_id == request.user.id
        )
        if not is_host_or_manager:
            user_email = (request.user.email or '').strip().lower()
            if email and email.lower() != user_email:
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "You can only update your own RSVP or manage guests with event permissions."}},
                    status=status.HTTP_403_FORBIDDEN,
                )

        guest = None
        created = False
        if email:
            existing = EventGuest.objects.filter(event=event, email__iexact=email).first()
            if existing:
                if send_invite:
                    if request.data.get('full_name'):
                        existing.full_name = str(request.data['full_name']).strip()
                    if 'party_size' in request.data:
                        existing.party_size = max(1, min(20, int(request.data['party_size'] or 1)))
                    if personal_message:
                        existing.personal_message = personal_message[:500]
                    existing.save()
                    guest = existing
                else:
                    rsvp_status = str(request.data.get('rsvp_status') or existing.rsvp_status).strip().upper()
                    if rsvp_status not in EventGuest.RSVPStatus.values:
                        return Response(
                            {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Invalid RSVP status."}},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    existing.rsvp_status = rsvp_status
                    existing.responded_at = timezone.now()
                    if request.data.get('full_name'):
                        existing.full_name = str(request.data['full_name']).strip() or existing.full_name
                    if 'party_size' in request.data:
                        try:
                            existing.party_size = max(1, min(20, int(request.data['party_size'])))
                        except (TypeError, ValueError):
                            return Response(
                                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Party size must be a whole number between 1 and 20."}},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                    existing.save()
                    return success_response(data=EventGuestSerializer(existing).data, message="RSVP updated.")

        if guest is None:
            payload = dict(request.data)
            if send_invite and not payload.get('rsvp_status'):
                payload['rsvp_status'] = EventGuest.RSVPStatus.PENDING
            serializer = EventGuestSerializer(data=payload)
            serializer.is_valid(raise_exception=True)

            extra = {}
            if not send_invite and serializer.validated_data.get('rsvp_status') and serializer.validated_data['rsvp_status'] != EventGuest.RSVPStatus.PENDING:
                extra['responded_at'] = timezone.now()
            guest = serializer.save(event=event, **extra)
            created = True

        if send_invite:
            try:
                issue_and_send_event_guest_invite(
                    guest,
                    inviter=request.user,
                    personal_message=personal_message,
                )
            except ValueError as exc:
                return Response(
                    {"success": False, "error": {"code": "VALIDATION_ERROR", "message": str(exc)}, "data": EventGuestSerializer(guest).data},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            except EmailDeliveryError as exc:
                return Response(
                    {"success": False, "error": {"code": "EMAIL_DELIVERY_FAILED", "message": exc.public_message}, "data": EventGuestSerializer(guest).data},
                    status=status.HTTP_502_BAD_GATEWAY,
                )
            sms_info = getattr(guest, '_sms_status', None)
            msg = f"Invitation email sent to {guest.email}."
            if sms_info and sms_info.get('sent'):
                msg = f"Invitation email and SMSEthiopia SMS sent to {guest.email} ({sms_info.get('msisdn')})."
            elif sms_info and (guest.phone_number or '').strip():
                detail = sms_info.get('error') or "SMSETHIOPIA_API_KEY not configured on server"
                msg = f"Invitation email sent to {guest.email}. SMS not delivered ({detail})."
            return success_response(
                data=EventGuestSerializer(guest).data,
                message=msg,
                status_code=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
            )

        return success_response(data=EventGuestSerializer(guest).data, message="Guest added to event roster.", status_code=status.HTTP_201_CREATED)


class EventGuestSendInviteView(APIView):
    """Sends or resends an event RSVP email invitation to an existing guest."""
    permission_classes = [IsFamilyMember]

    def post(self, request, event_id, guest_id, id=None, slug=None):
        event = _resolve_family_event(request.family, event_id)
        if not event:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Event not found."}}, status=status.HTTP_404_NOT_FOUND)

        is_host_or_manager = (
            has_family_permission(request.family_membership, 'events.manage')
            or event.created_by_id == request.user.id
        )
        if not is_host_or_manager:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only event hosts or managers can send email invitations."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        guest = EventGuest.objects.filter(id=guest_id, event=event).first()
        if not guest:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Guest not found."}}, status=status.HTTP_404_NOT_FOUND)

        is_host_or_manager = (
            has_family_permission(request.family_membership, 'events.manage')
            or event.created_by_id == request.user.id
        )
        if not is_host_or_manager and (guest.email or '').strip().lower() != (request.user.email or '').strip().lower():
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "You can only modify your own RSVP."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not (guest.email or '').strip():
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Guest does not have an email address."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        personal_message = request.data.get('personal_message', None)
        try:
            issue_and_send_event_guest_invite(guest, inviter=request.user, personal_message=personal_message)
        except EmailDeliveryError as exc:
            return Response(
                {"success": False, "error": {"code": "EMAIL_DELIVERY_FAILED", "message": exc.public_message}, "data": EventGuestSerializer(guest).data},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        sms_info = getattr(guest, '_sms_status', None)
        msg = f"Invitation email sent to {guest.email}."
        if sms_info and sms_info.get('sent'):
            msg = f"Invitation email and SMSEthiopia SMS sent to {guest.email} ({sms_info.get('msisdn')})."
        elif sms_info and (guest.phone_number or '').strip():
            detail = sms_info.get('error') or "SMSETHIOPIA_API_KEY not configured on server"
            msg = f"Invitation email sent to {guest.email}. SMS not delivered ({detail})."

        return success_response(
            data=EventGuestSerializer(guest).data,
            message=msg,
        )


def _serialize_public_rsvp_payload(guest: EventGuest):
    event = guest.event
    et = gregorian_to_ethiopian(event.start_datetime) if event.start_datetime else {}
    return {
        "guest": {
            "id": str(guest.id),
            "full_name": guest.full_name,
            "email": guest.email,
            "rsvp_status": guest.rsvp_status,
            "party_size": guest.party_size,
            "dietary_notes": guest.dietary_notes,
            "personal_message": guest.personal_message,
            "responded_at": guest.responded_at,
        },
        "event": {
            "id": str(event.id),
            "title": event.title,
            "title_amharic": event.title_amharic,
            "event_type": event.event_type,
            "start_datetime": event.start_datetime,
            "end_datetime": event.end_datetime,
            "ethiopian_date": event.ethiopian_date or et.get('formatted_amharic', ''),
            "ethiopian_date_english": et.get('formatted_english', ''),
            "location_name": event.location_name,
            "location_address": event.location_address,
            "location_city": event.location_city,
            "location_country": event.location_country,
            "location_latitude": str(event.location_latitude) if event.location_latitude is not None else None,
            "location_longitude": str(event.location_longitude) if event.location_longitude is not None else None,
            "description": event.description,
            "family_name": event.family.name,
            "host_name": (event.created_by.full_name or "Family Host") if event.created_by else "Family Host",
        },
    }


class PublicEventRsvpView(APIView):
    """Public token-authenticated view for an invited guest to inspect an event invitation."""
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'public_guest'

    def get(self, request, token):
        token_hash = hash_rsvp_token(token)
        guest = (
            EventGuest.objects.select_related('event', 'event__family', 'event__created_by')
            .filter(rsvp_token_hash=token_hash)
            .first()
        )
        if not guest or not token_hash:
            return Response(
                {"success": False, "error": {"code": "INVALID_INVITATION", "message": "This event invitation link is invalid or no longer active."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        return success_response(data=_serialize_public_rsvp_payload(guest))


class PublicEventRsvpRespondView(APIView):
    """Public token-authenticated endpoint allowing an invited guest to accept or decline."""
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'public_guest'

    def post(self, request, token):
        token_hash = hash_rsvp_token(token)
        guest = (
            EventGuest.objects.select_related('event', 'event__family', 'event__created_by')
            .filter(rsvp_token_hash=token_hash)
            .first()
        )
        if not guest or not token_hash:
            return Response(
                {"success": False, "error": {"code": "INVALID_INVITATION", "message": "This event invitation link is invalid or no longer active."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        rsvp_status = str(request.data.get('rsvp_status') or '').strip().upper()
        if rsvp_status not in (
            EventGuest.RSVPStatus.ATTENDING,
            EventGuest.RSVPStatus.DECLINED,
            EventGuest.RSVPStatus.TENTATIVE,
        ):
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Choose ATTENDING, TENTATIVE, or DECLINED."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        guest.rsvp_status = rsvp_status
        guest.responded_at = timezone.now()
        # Only the event host/manager may assign or increase party_size; guests cannot raise their seat count.
        if 'dietary_notes' in request.data:
            guest.dietary_notes = str(request.data['dietary_notes'] or '')[:300]
        guest.save()

        event = guest.event
        if event.created_by:
            from apps.notifications.models import Notification
            from apps.accounts.sms import deliver_sms
            status_label = (
                "is coming (Attending)" if rsvp_status == EventGuest.RSVPStatus.ATTENDING
                else "declined (Not Coming)" if rsvp_status == EventGuest.RSVPStatus.DECLINED
                else "replied Maybe"
            )
            Notification.objects.create(
                family=event.family,
                recipient=event.created_by,
                category=Notification.Category.EVENT,
                title=f"Event RSVP: {guest.full_name}",
                description=f"{guest.full_name} {status_label} for \"{event.title}\" (party of {guest.party_size}).",
                action_url=f"/{event.family.slug}/events/{event.slug or event.id}/attendance",
            )
            if (event.created_by.phone_number or '').strip():
                host_label = (event.created_by.full_name or '').strip() or "there"
                deliver_sms(
                    event.created_by.phone_number,
                    f"Selam {host_label}, {guest.full_name} {status_label} for \"{event.title}\" on Adera.",
                )

        return success_response(
            data=_serialize_public_rsvp_payload(guest),
            message="Your RSVP response has been recorded.",
        )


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

        is_host_or_manager = (
            has_family_permission(request.family_membership, 'events.manage')
            or event.created_by_id == request.user.id
        )
        if not is_host_or_manager and (guest.email or '').strip().lower() != (request.user.email or '').strip().lower():
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "You can only modify your own RSVP."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        rsvp_status = request.data.get('rsvp_status')
        if rsvp_status:
            normalized_status = str(rsvp_status).strip().upper()
            if normalized_status not in EventGuest.RSVPStatus.values:
                return Response(
                    {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Invalid RSVP status."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            guest.rsvp_status = normalized_status
            guest.responded_at = timezone.now()
        if 'party_size' in request.data:
            try:
                guest.party_size = max(1, min(20, int(request.data['party_size'])))
            except (TypeError, ValueError):
                return Response(
                    {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Party size must be a whole number between 1 and 20."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        if 'dietary_notes' in request.data:
            guest.dietary_notes = str(request.data['dietary_notes'] or '')[:255]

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

        from django.db import transaction
        from apps.families.models import Family
        from apps.media_storage.models import MediaAsset
        from apps.media_storage.services import check_family_storage_quota, inspect_uploaded_binary, record_cover_photo_asset
        from apps.media_storage.object_store import put_storage_object, delete_storage_object, sign_media_url

        try:
            ext, content_type, _ = inspect_uploaded_binary(
                file_obj,
                allowed_categories=(MediaAsset.MediaType.IMAGE,),
                max_bytes_override=5 * 1024 * 1024,
            )
        except ValueError as exc:
            msg = str(exc)
            code = "FILE_TOO_LARGE" if "size exceeds" in msg.lower() else "INVALID_FORMAT"
            return Response({"success": False, "error": {"code": code, "message": msg}}, status=status.HTTP_400_BAD_REQUEST)

        filename = f"{uuid.uuid4()}.{ext}"
        storage_key = f"event_covers/{family.id}/{filename}"
        cover_url = f"/api/v1/families/by-slug/{family.slug}/events/cover/{filename}/"

        with transaction.atomic():
            locked_family = Family.objects.select_for_update().get(id=family.id)
            quota_ok, quota_err = check_family_storage_quota(locked_family, file_obj.size)
            if not quota_ok:
                return Response(
                    {"success": False, "error": {"code": "STORAGE_QUOTA_EXCEEDED", "message": quota_err}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            checksum_hex, actual_bytes = put_storage_object(storage_key, file_obj, content_type=content_type)
            quota_ok_after, quota_err_after = check_family_storage_quota(locked_family, actual_bytes)
            if not quota_ok_after:
                delete_storage_object(storage_key)
                return Response(
                    {"success": False, "error": {"code": "STORAGE_QUOTA_EXCEEDED", "message": quota_err_after}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            record_cover_photo_asset(
                family=locked_family,
                storage_key=storage_key,
                filename=filename,
                mime_type=content_type,
                file_size_bytes=actual_bytes,
                checksum_sha256=checksum_hex,
                public_url=cover_url,
                user=request.user,
            )

        return success_response(data={"url": sign_media_url(cover_url), "filename": filename}, status_code=status.HTTP_201_CREATED)


class EventCoverServeView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, filename, id=None, slug=None):
        """Serves an uploaded event cover image only to authorized family members or signed URLs."""
        if not SAFE_EVENT_COVER_RE.match(filename):
            raise Http404("Invalid filename.")

        family = (
            Family.objects.filter(slug=slug).first()
            if slug
            else Family.objects.filter(id=id).first()
        )
        if not family:
            raise Http404("Family not found.")

        from apps.media_storage.object_store import is_authorized_family_media_request, open_storage_response
        if not is_authorized_family_media_request(request, family):
            return Response(
                {"success": False, "error": {"code": "UNAUTHORIZED", "message": "Authentication required to access family media."}},
                status=status.HTTP_401_UNAUTHORIZED if not request.user.is_authenticated else status.HTTP_403_FORBIDDEN,
            )

        return open_storage_response(f"event_covers/{family.id}/{filename}", is_private=True)


from apps.common.locations import ETHIOPIAN_CITY_COORDS, search_nominatim_places


class EventLocationSearchView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Searches real venue locations via OpenStreetMap Nominatim with Ethiopia prioritization."""
        query = (request.query_params.get('q') or '').strip()
        if len(query) < 2:
            return success_response(data=[])

        results, exc = search_nominatim_places(query, ethiopia_only=False, http_get=requests.get)
        if exc is not None:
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

        return success_response(data=results)
