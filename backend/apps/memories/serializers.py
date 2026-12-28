from rest_framework import serializers
from apps.memories.models import Memory, Album, AlbumMemoryLink
from apps.genealogy.serializers import PersonSerializer
from apps.genealogy.models import Person
from apps.events.utils import gregorian_to_ethiopian


def _validate_media_location(value: str) -> str:
    val = (value or '').strip()
    if not val:
        return val
    if val.startswith('/') or val.startswith('http://') or val.startswith('https://'):
        return val
    raise serializers.ValidationError("Enter a valid URL or /api/ media path.")


class MemorySerializer(serializers.ModelSerializer):
    linked_persons = PersonSerializer(many=True, read_only=True)
    uploader_name = serializers.SerializerMethodField()
    media_asset_id = serializers.UUIDField(read_only=True)
    ethiopian_date = serializers.SerializerMethodField()
    albums = serializers.SerializerMethodField()
    event_title = serializers.SerializerMethodField()

    class Meta:
        model = Memory
        fields = [
            'id', 'family_id', 'media_asset_id', 'title', 'description', 'media_type', 'media_url',
            'thumbnail_url', 'event_id', 'event_title', 'linked_persons', 'albums',
            'taken_at', 'taken_year', 'ethiopian_date',
            'taken_at_is_approximate', 'location_name', 'status', 'moderation_status',
            'moderation_notes', 'uploader_name', 'created_at', 'updated_at', 'trashed_at'
        ]
        read_only_fields = ['id', 'family_id', 'status', 'moderation_status', 'created_at', 'updated_at']

    def get_uploader_name(self, obj):
        if obj.created_by:
            return obj.created_by.full_name
        if obj.guest_session:
            return f"Guest: {obj.guest_session.guest_nickname}"
        return "Family Archive"

    def get_ethiopian_date(self, obj):
        if obj.taken_at:
            return gregorian_to_ethiopian(obj.taken_at)
        return None

    def get_albums(self, obj):
        return [
            {'id': str(a.id), 'title': a.title, 'slug': a.slug}
            for a in obj.albums.all()
        ]

    def to_representation(self, instance):
        from apps.media_storage.object_store import sign_media_url
        data = super().to_representation(instance)
        data['media_url'] = sign_media_url(data.get('media_url'))
        data['thumbnail_url'] = sign_media_url(data.get('thumbnail_url'))
        return data

    def get_event_title(self, obj):
        return obj.event.title if obj.event else None


class CreateMemorySerializer(serializers.ModelSerializer):
    linked_person_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, write_only=True
    )
    album_id = serializers.UUIDField(required=False, allow_null=True, write_only=True)

    class Meta:
        model = Memory
        fields = [
            'media_asset', 'title', 'description', 'media_type', 'media_url', 'thumbnail_url',
            'event', 'taken_at', 'taken_year', 'taken_at_is_approximate',
            'location_name', 'linked_person_ids', 'album_id'
        ]

    def validate_media_url(self, value):
        return _validate_media_location(value)

    def validate_thumbnail_url(self, value):
        return _validate_media_location(value)

    def validate_event(self, value):
        family = self.context.get('family') or (self.instance.family if self.instance else None)
        if value and family and value.family_id != family.id:
            raise serializers.ValidationError("Selected event does not belong to this family workspace.")
        return value

    def validate_media_asset(self, value):
        family = self.context.get('family') or (self.instance.family if self.instance else None)
        if value and family and value.family_id != family.id:
            raise serializers.ValidationError("Selected media asset does not belong to this family workspace.")
        return value

    def create(self, validated_data):
        linked_person_ids = validated_data.pop('linked_person_ids', [])
        album_id = validated_data.pop('album_id', None)
        if validated_data.get('taken_at') and not validated_data.get('taken_year'):
            validated_data['taken_year'] = validated_data['taken_at'].year

        memory = super().create(validated_data)

        if linked_person_ids:
            valid_persons = Person.objects.filter(id__in=linked_person_ids, family=memory.family)
            memory.linked_persons.set(valid_persons)

        if album_id:
            album = Album.objects.filter(id=album_id, family=memory.family).first()
            if album:
                AlbumMemoryLink.objects.get_or_create(album=album, memory=memory)

        return memory

    def update(self, instance, validated_data):
        linked_person_ids = validated_data.pop('linked_person_ids', None)
        has_album_key = 'album_id' in validated_data
        album_id = validated_data.pop('album_id', None)
        if validated_data.get('taken_at') and 'taken_year' not in validated_data:
            validated_data['taken_year'] = validated_data['taken_at'].year

        memory = super().update(instance, validated_data)

        if linked_person_ids is not None:
            valid_persons = Person.objects.filter(id__in=linked_person_ids, family=memory.family)
            memory.linked_persons.set(valid_persons)

        if has_album_key:
            AlbumMemoryLink.objects.filter(memory=memory).delete()
            if album_id:
                album = Album.objects.filter(id=album_id, family=memory.family).first()
                if album:
                    AlbumMemoryLink.objects.get_or_create(album=album, memory=memory)

        return memory


class AlbumSerializer(serializers.ModelSerializer):
    memory_count = serializers.SerializerMethodField()
    memories = serializers.SerializerMethodField()

    class Meta:
        model = Album
        fields = [
            'id', 'family_id', 'title', 'slug', 'description', 'cover_media_url',
            'memory_count', 'memories', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'family_id', 'slug', 'created_at', 'updated_at']

    def get_memory_count(self, obj):
        return obj.memories.filter(status=Memory.MemoryStatus.PUBLISHED).count()

    def to_representation(self, instance):
        from apps.media_storage.object_store import sign_media_url
        data = super().to_representation(instance)
        data['cover_media_url'] = sign_media_url(data.get('cover_media_url'))
        return data

    def get_memories(self, obj):
        qs = obj.memories.filter(status=Memory.MemoryStatus.PUBLISHED)[:12]
        return MemorySerializer(qs, many=True, context=self.context).data


class CreateAlbumSerializer(serializers.ModelSerializer):
    initial_memory_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, write_only=True
    )

    class Meta:
        model = Album
        fields = ['title', 'description', 'cover_media_url', 'initial_memory_ids']

    def create(self, validated_data):
        memory_ids = validated_data.pop('initial_memory_ids', [])
        album = super().create(validated_data)

        if memory_ids:
            valid_mems = Memory.objects.filter(id__in=memory_ids, family=album.family)
            for idx, m in enumerate(valid_mems):
                AlbumMemoryLink.objects.create(album=album, memory=m, order=idx)

        return album


class AddMemoryToAlbumSerializer(serializers.Serializer):
    memory_ids = serializers.ListField(child=serializers.UUIDField())


class ModerationActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=['APPROVE', 'REJECT', 'FLAG'])
    notes = serializers.CharField(required=False, allow_blank=True, default='')
