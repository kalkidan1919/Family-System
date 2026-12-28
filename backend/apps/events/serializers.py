from django.utils import timezone
from rest_framework import serializers
from apps.events.models import Event, EventGuest, EventGuestbookEntry
from apps.events.utils import gregorian_to_ethiopian


class EventSerializer(serializers.ModelSerializer):
    guest_count = serializers.SerializerMethodField()
    attending_count = serializers.SerializerMethodField()
    declined_count = serializers.SerializerMethodField()
    tentative_count = serializers.SerializerMethodField()
    memories_count = serializers.SerializerMethodField()
    pending_memories_count = serializers.SerializerMethodField()
    guestbook_count = serializers.SerializerMethodField()
    ethiopian_date = serializers.SerializerMethodField()
    ethiopian_date_english = serializers.SerializerMethodField()
    host = serializers.SerializerMethodField()
    host_name = serializers.SerializerMethodField()
    host_email = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = [
            'id', 'family_id', 'title', 'title_amharic', 'slug', 'event_type',
            'start_datetime', 'end_datetime', 'ethiopian_date', 'ethiopian_date_english',
            'location_name', 'location_address', 'location_city', 'location_country',
            'location_latitude', 'location_longitude', 'location_place_id',
            'description', 'cover_image_url', 'live_stream_url', 'is_virtual',
            'enable_guest_uploads', 'require_guest_upload_moderation', 'status',
            'host', 'host_name', 'host_email',
            'guest_count', 'attending_count', 'declined_count', 'tentative_count',
            'memories_count', 'pending_memories_count', 'guestbook_count', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'family_id', 'slug', 'created_at', 'updated_at']

    def get_ethiopian_date(self, obj):
        if obj.ethiopian_date:
            return obj.ethiopian_date
        if obj.start_datetime:
            return gregorian_to_ethiopian(obj.start_datetime)['formatted_amharic']
        return ""

    def get_ethiopian_date_english(self, obj):
        if obj.start_datetime:
            return gregorian_to_ethiopian(obj.start_datetime)['formatted_english']
        return ""

    def get_host(self, obj):
        if not obj.created_by:
            return None
        request = self.context.get('request')
        membership = getattr(request, 'family_membership', None) if request else None
        include_email = True
        if membership:
            from apps.families.permissions import has_family_permission
            include_email = (
                has_family_permission(membership, 'members.view')
                or has_family_permission(membership, 'events.manage')
                or obj.created_by_id == getattr(request.user, 'id', None)
            )
        return {
            "id": str(obj.created_by.id),
            "full_name": obj.created_by.full_name or obj.created_by.email,
            "email": obj.created_by.email if include_email else None,
        }

    def get_host_name(self, obj):
        if obj.created_by:
            return obj.created_by.full_name or obj.created_by.email
        return ""

    def get_host_email(self, obj):
        if not obj.created_by:
            return ""
        request = self.context.get('request')
        membership = getattr(request, 'family_membership', None) if request else None
        if membership:
            from apps.families.permissions import has_family_permission
            if not (
                has_family_permission(membership, 'members.view')
                or has_family_permission(membership, 'events.manage')
                or obj.created_by_id == getattr(request.user, 'id', None)
            ):
                return ""
        return obj.created_by.email

    def to_representation(self, instance):
        from apps.media_storage.object_store import sign_media_url
        data = super().to_representation(instance)
        data['cover_image_url'] = sign_media_url(data.get('cover_image_url'))
        return data

    def get_guest_count(self, obj):
        return obj.guests.count()

    def get_attending_count(self, obj):
        return obj.guests.filter(rsvp_status=EventGuest.RSVPStatus.ATTENDING).count()

    def get_declined_count(self, obj):
        return obj.guests.filter(rsvp_status=EventGuest.RSVPStatus.DECLINED).count()

    def get_tentative_count(self, obj):
        return obj.guests.filter(rsvp_status=EventGuest.RSVPStatus.TENTATIVE).count()

    def get_memories_count(self, obj):
        return obj.linked_memories.filter(status='PUBLISHED').count()

    def get_pending_memories_count(self, obj):
        return obj.linked_memories.filter(status='PENDING_REVIEW').count()

    def get_guestbook_count(self, obj):
        return obj.guestbook_entries.count()


class CreateEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = Event
        fields = [
            'title', 'title_amharic', 'event_type', 'start_datetime', 'end_datetime',
            'ethiopian_date', 'location_name', 'location_address', 'location_city',
            'location_country', 'location_latitude', 'location_longitude', 'location_place_id',
            'description', 'cover_image_url', 'live_stream_url', 'is_virtual',
            'enable_guest_uploads', 'require_guest_upload_moderation', 'status'
        ]

    def validate_start_datetime(self, value):
        if self.instance is None and value:
            local_date = timezone.localtime(value).date() if timezone.is_aware(value) else value.date()
            if local_date < timezone.localdate():
                raise serializers.ValidationError(
                    "Event date cannot be in the past. Please select today or a future date."
                )
        return value

    def validate_cover_image_url(self, value):
        val = (value or '').strip()
        if not val:
            return ''
        if val.startswith('/api/') or val.startswith('/assets/') or val.startswith('https://') or val.startswith('http://'):
            return val
        raise serializers.ValidationError("Cover image must be an uploaded image URL or http(s) URL.")

    def validate(self, attrs):
        start = attrs.get('start_datetime') or (self.instance.start_datetime if self.instance else None)
        end = attrs.get('end_datetime')
        if start and end and end <= start:
            raise serializers.ValidationError({"end_datetime": "End time must be after the start time."})
        if start and not attrs.get('ethiopian_date'):
            attrs['ethiopian_date'] = gregorian_to_ethiopian(start)['formatted_amharic']
        return attrs


class EventGuestSerializer(serializers.ModelSerializer):
    class Meta:
        model = EventGuest
        fields = [
            'id', 'event_id', 'full_name', 'email', 'phone_number',
            'rsvp_status', 'party_size', 'dietary_notes', 'personal_message',
            'invitation_sent_at', 'responded_at', 'created_at'
        ]
        read_only_fields = ['id', 'event_id', 'invitation_sent_at', 'created_at']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not self.context.get('include_guest_pii', True):
            data['email'] = None
            data['phone_number'] = ''
            data['dietary_notes'] = ''
        return data


class EventGuestbookEntrySerializer(serializers.ModelSerializer):
    class Meta:
        model = EventGuestbookEntry
        fields = ['id', 'event_id', 'author_name', 'message', 'created_at']
        read_only_fields = ['id', 'event_id', 'created_at']
