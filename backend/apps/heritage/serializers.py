from rest_framework import serializers
from apps.heritage.models import Story, StoryAttachment, StoryPersonLink, TimelineMilestone
from apps.events.models import Event
from apps.genealogy.serializers import PersonSerializer
from apps.genealogy.models import Person
from apps.media_storage.models import MediaAsset


class StoryAttachmentSerializer(serializers.ModelSerializer):
    media_asset_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = StoryAttachment
        fields = ['id', 'media_asset_id', 'file_name', 'file_url', 'media_type', 'created_at']

    def to_representation(self, instance):
        from apps.media_storage.object_store import sign_media_url
        data = super().to_representation(instance)
        data['file_url'] = sign_media_url(data.get('file_url'))
        return data


class StoryPersonLinkSerializer(serializers.ModelSerializer):
    person = PersonSerializer(read_only=True)

    class Meta:
        model = StoryPersonLink
        fields = ['id', 'person', 'role_in_story']


class StorySerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(read_only=True)
    author_name = serializers.CharField(source='author.full_name', read_only=True)
    event_id = serializers.UUIDField(read_only=True)
    event_title = serializers.CharField(source='event.title', read_only=True, default='')
    linked_persons = PersonSerializer(many=True, read_only=True)
    attachments = StoryAttachmentSerializer(many=True, read_only=True)

    class Meta:
        model = Story
        fields = [
            'id', 'family_id', 'author_id', 'title', 'title_amharic', 'slug', 'author_name',
            'narrator_name', 'summary', 'content', 'content_amharic', 'status',
            'category', 'era', 'event_year', 'event_date_is_approximate',
            'location_name', 'audio_url', 'audio_duration_seconds', 'cover_image_url',
            'event_id', 'event_title', 'linked_persons', 'attachments',
            'tags', 'view_count', 'created_at', 'updated_at', 'published_at'
        ]
        read_only_fields = ['id', 'family_id', 'slug', 'view_count', 'created_at', 'updated_at']

    def to_representation(self, instance):
        from apps.media_storage.object_store import sign_media_url
        data = super().to_representation(instance)
        data['signed_audio_url'] = sign_media_url(data.get('audio_url'))
        data['signed_cover_image_url'] = sign_media_url(data.get('cover_image_url'))
        return data


def _validate_media_ref(value: str) -> str:
    val = (value or '').strip()
    if not val:
        return ''
    if val.startswith('/') or val.startswith('https://') or val.startswith('http://'):
        return val
    raise serializers.ValidationError("Enter a valid relative media path or http(s) URL.")


class CreateStorySerializer(serializers.ModelSerializer):
    linked_person_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, write_only=True
    )
    event_id = serializers.UUIDField(required=False, allow_null=True, write_only=True)
    attachment_asset_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, write_only=True
    )

    class Meta:
        model = Story
        fields = [
            'title', 'title_amharic', 'narrator_name', 'summary', 'content',
            'content_amharic', 'status', 'category', 'era', 'event_year',
            'event_date_is_approximate', 'location_name', 'audio_url',
            'audio_duration_seconds', 'cover_image_url', 'tags',
            'linked_person_ids', 'event_id', 'attachment_asset_ids',
        ]

    def validate_audio_url(self, value):
        return _validate_media_ref(value)

    def validate_cover_image_url(self, value):
        return _validate_media_ref(value)

    def _sync_relations(self, story, linked_person_ids=None, attachment_asset_ids=None, uploader=None):
        family = story.family
        if linked_person_ids is not None:
            StoryPersonLink.objects.filter(story=story).delete()
            if linked_person_ids:
                valid_persons = Person.objects.filter(id__in=linked_person_ids, family=family)
                for p in valid_persons:
                    StoryPersonLink.objects.create(story=story, person=p)

        if attachment_asset_ids is not None:
            existing_assets = list(
                StoryAttachment.objects.filter(story=story).select_related('media_asset')
            )
            keep_set = {str(aid) for aid in attachment_asset_ids}
            from apps.media_storage.services import delete_media_asset_and_file
            for old_att in existing_assets:
                if not old_att.media_asset_id or str(old_att.media_asset_id) not in keep_set:
                    asset = old_att.media_asset
                    old_att.delete()
                    if (
                        asset
                        and not asset.memories.exists()
                        and not StoryAttachment.objects.filter(media_asset=asset).exists()
                    ):
                        delete_media_asset_and_file(asset)

            current_ids = {
                str(a.media_asset_id)
                for a in StoryAttachment.objects.filter(story=story)
                if a.media_asset_id
            }
            for aid in attachment_asset_ids:
                if str(aid) in current_ids:
                    continue
                asset = MediaAsset.objects.filter(id=aid, family=family).first()
                if asset:
                    StoryAttachment.objects.create(
                        story=story,
                        media_asset=asset,
                        file_name=asset.file_name,
                        file_url=asset.public_url or f"/api/v1/families/by-slug/{family.slug}/media/{asset.id}/file/",
                        media_type=asset.media_type,
                        uploaded_by=uploader or story.author,
                    )

    def create(self, validated_data):
        linked_person_ids = validated_data.pop('linked_person_ids', [])
        attachment_asset_ids = validated_data.pop('attachment_asset_ids', [])
        event_id = validated_data.pop('event_id', None)
        if event_id:
            validated_data['event'] = Event.objects.filter(id=event_id, family=validated_data['family']).first()
        story = super().create(validated_data)
        self._sync_relations(
            story,
            linked_person_ids=linked_person_ids,
            attachment_asset_ids=attachment_asset_ids,
            uploader=story.author,
        )
        return story

    def update(self, instance, validated_data):
        linked_person_ids = validated_data.pop('linked_person_ids', None)
        attachment_asset_ids = validated_data.pop('attachment_asset_ids', None)
        if 'event_id' in validated_data:
            event_id = validated_data.pop('event_id')
            validated_data['event'] = (
                Event.objects.filter(id=event_id, family=instance.family).first()
                if event_id
                else None
            )
        story = super().update(instance, validated_data)
        self._sync_relations(
            story,
            linked_person_ids=linked_person_ids,
            attachment_asset_ids=attachment_asset_ids,
        )
        return story


class TimelineMilestoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = TimelineMilestone
        fields = [
            'id', 'family_id', 'title', 'title_amharic', 'year', 'date',
            'is_approximate_date', 'era', 'description', 'location',
            'category', 'icon', 'primary_story_id', 'created_at'
        ]
        read_only_fields = ['id', 'family_id', 'created_at']
