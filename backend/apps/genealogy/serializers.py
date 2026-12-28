from django.utils import timezone
from rest_framework import serializers
from apps.families.permissions import is_family_manager
from apps.genealogy.models import (
    Person, ParentChildRelationship, PartnerRelationship, PersonAccountLink, PendingTreeChange,
    RelationshipClaim,
)
from apps.genealogy.services import would_create_parent_child_cycle


def _is_living_minor(person: Person) -> bool:
    if not person.is_living:
        return False
    today = timezone.now().date()
    if person.birth_date:
        age = today.year - person.birth_date.year - (
            (today.month, today.day) < (person.birth_date.month, person.birth_date.day)
        )
        return age < 18
    if person.birth_year:
        return (today.year - person.birth_year) < 18
    return person.privacy_level == Person.PrivacyLevel.RESTRICTED_MINORS


class PersonSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    alias_list = serializers.ListField(read_only=True)

    class Meta:
        model = Person
        fields = [
            'id', 'family_id', 'first_name', 'father_name', 'grandfather_name',
            'full_name', 'amharic_name', 'aliases', 'alias_list', 'nickname', 'maiden_name',
            'gender', 'is_living',
            'birth_date', 'birth_year', 'birth_date_is_approximate', 'birth_place',
            'death_date', 'death_year', 'death_date_is_approximate', 'death_place',
            'biography', 'cultural_titles', 'avatar_url', 'generation_level',
            'privacy_level', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'family_id', 'created_at', 'updated_at']

    def to_representation(self, instance):
        from apps.media_storage.object_store import sign_media_url
        data = super().to_representation(instance)
        data['avatar_url'] = sign_media_url(data.get('avatar_url'))
        request = self.context.get('request')
        membership = getattr(request, 'family_membership', None) if request else None
        family = getattr(request, 'family', None) if request else getattr(instance, 'family', None)
        if membership and family and not is_family_manager(membership):
            st = family.settings or {}
            mask_enabled = str(st.get('privacy') or '').upper() == 'STRICT_PRIVATE' or bool(st.get('mask_minors', False))
            if (mask_enabled or instance.privacy_level == Person.PrivacyLevel.RESTRICTED_MINORS) and _is_living_minor(instance):
                data['birth_date'] = None
                data['birth_year'] = None
                data['birth_place'] = 'Protected (Minor)'
                data['aliases'] = ''
                data['alias_list'] = []
                data['biography'] = ''
                data['is_minor_masked'] = True
                return data
        data['is_minor_masked'] = False
        return data


class CreatePersonSerializer(serializers.ModelSerializer):
    class Meta:
        model = Person
        fields = [
            'first_name', 'father_name', 'grandfather_name', 'amharic_name', 'aliases',
            'nickname', 'maiden_name',
            'gender', 'is_living', 'birth_date', 'birth_year', 'birth_date_is_approximate',
            'birth_place', 'death_date', 'death_year', 'death_date_is_approximate',
            'death_place', 'biography', 'cultural_titles', 'avatar_url', 'generation_level',
            'privacy_level'
        ]

    def validate_avatar_url(self, value):
        val = (value or '').strip()
        if not val:
            return ''
        if val.startswith('https://') or val.startswith('http://') or val.startswith('/api/'):
            return val
        raise serializers.ValidationError("Photo URL must start with https://, http://, or /api/.")


class BundledRelationshipSerializer(serializers.Serializer):
    RELATIVE_KINDS = (
        'CHILD_OF', 'PARENT_OF', 'PARTNER', 'WIFE', 'HUSBAND', 'SIBLING_OF',
        'GRANDPARENT', 'GRANDCHILD', 'UNCLE', 'AUNT', 'NIECE', 'NEPHEW', 'COUSIN',
    )
    relative_id = serializers.UUIDField()
    relation_kind = serializers.ChoiceField(choices=RELATIVE_KINDS)
    relationship_type = serializers.CharField(max_length=25, required=False, allow_blank=True, default='')
    shared_parent_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, default=list
    )
    intermediate_person_id = serializers.UUIDField(required=False, allow_null=True)
    lineage_side = serializers.ChoiceField(
        choices=(('PATERNAL', 'Paternal'), ('MATERNAL', 'Maternal'), ('', 'Unspecified')),
        required=False,
        default='',
        allow_blank=True,
    )
    explanation = serializers.CharField(max_length=500, required=False, allow_blank=True, default='')
    marriage_date = serializers.DateField(required=False, allow_null=True)
    marriage_place = serializers.CharField(max_length=200, required=False, allow_blank=True, default='')


class ParentChildRelationshipSerializer(serializers.ModelSerializer):
    parent = PersonSerializer(read_only=True)
    child = PersonSerializer(read_only=True)

    class Meta:
        model = ParentChildRelationship
        fields = ['id', 'family_id', 'parent', 'child', 'relationship_type', 'created_at']


class CreateParentChildSerializer(serializers.Serializer):
    parent_id = serializers.UUIDField()
    child_id = serializers.UUIDField()
    relationship_type = serializers.ChoiceField(
        choices=ParentChildRelationship.RelationshipType.choices,
        default=ParentChildRelationship.RelationshipType.BIOLOGICAL
    )

    def validate(self, attrs):
        parent_id = attrs['parent_id']
        child_id = attrs['child_id']

        if parent_id == child_id:
            raise serializers.ValidationError("A person cannot be their own parent.")

        family = self.context.get('family')
        if not family:
            raise serializers.ValidationError("Family context required.")

        parent = Person.objects.filter(id=parent_id, family=family).first()
        child = Person.objects.filter(id=child_id, family=family).first()

        if not parent or not child:
            raise serializers.ValidationError("Both parent and child must exist within this family workspace.")

        if ParentChildRelationship.objects.filter(family=family, parent=parent, child=child).exists():
            raise serializers.ValidationError("This parent-child relationship already exists.")

        if would_create_parent_child_cycle(parent_id, child_id, family.id):
            raise serializers.ValidationError(
                "Cannot add relationship: would create a circular loop in the family tree."
            )

        attrs['parent'] = parent
        attrs['child'] = child
        return attrs


class PartnerRelationshipSerializer(serializers.ModelSerializer):
    person1 = PersonSerializer(read_only=True)
    person2 = PersonSerializer(read_only=True)

    class Meta:
        model = PartnerRelationship
        fields = [
            'id', 'family_id', 'person1', 'person2', 'relationship_type',
            'marriage_date', 'marriage_place', 'is_current', 'created_at'
        ]


class CreatePartnerSerializer(serializers.Serializer):
    person1_id = serializers.UUIDField()
    person2_id = serializers.UUIDField()
    relationship_type = serializers.ChoiceField(
        choices=PartnerRelationship.RelationshipType.choices,
        default=PartnerRelationship.RelationshipType.MARRIED
    )
    marriage_date = serializers.DateField(required=False, allow_null=True)
    marriage_place = serializers.CharField(max_length=200, required=False, allow_blank=True)
    is_current = serializers.BooleanField(default=True)

    def validate(self, attrs):
        p1_id = attrs['person1_id']
        p2_id = attrs['person2_id']

        if p1_id == p2_id:
            raise serializers.ValidationError("A person cannot be partnered with themselves.")

        family = self.context.get('family')
        p1 = Person.objects.filter(id=p1_id, family=family).first()
        p2 = Person.objects.filter(id=p2_id, family=family).first()

        if not p1 or not p2:
            raise serializers.ValidationError("Both partners must exist within this family workspace.")

        from django.db.models import Q
        exists = PartnerRelationship.objects.filter(
            family=family
        ).filter(
            (Q(person1=p1, person2=p2) | Q(person1=p2, person2=p1))
        ).exists()

        if exists:
            raise serializers.ValidationError("A partner relationship already exists between these two persons.")

        attrs['person1'] = p1
        attrs['person2'] = p2
        return attrs


class KinshipCalculateSerializer(serializers.Serializer):
    person_a_id = serializers.UUIDField()
    person_b_id = serializers.UUIDField()


class PendingTreeChangeSerializer(serializers.ModelSerializer):
    proposed_by_id = serializers.UUIDField(source='proposed_by.id', read_only=True)
    proposed_by_email = serializers.CharField(source='proposed_by.email', read_only=True)
    proposed_by_name = serializers.CharField(source='proposed_by.full_name', read_only=True)
    reviewed_by_email = serializers.SerializerMethodField()
    target_person_name = serializers.CharField(source='target_person.full_name', read_only=True)

    class Meta:
        model = PendingTreeChange
        fields = [
            'id', 'family_id', 'proposed_by_id', 'proposed_by_email', 'proposed_by_name',
            'change_type', 'target_person_name', 'target_person_id', 'payload',
            'status', 'reviewed_by_id', 'reviewed_by_email', 'review_notes',
            'created_at', 'reviewed_at'
        ]
        read_only_fields = ['id', 'family_id', 'status', 'reviewed_by_id', 'created_at', 'reviewed_at']

    def get_reviewed_by_email(self, obj):
        if not self.context.get('include_emails', True):
            return None
        return obj.reviewed_by.email if obj.reviewed_by else None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not self.context.get('include_emails', True):
            data['proposed_by_email'] = None
        return data


class PersonAccountLinkSerializer(serializers.ModelSerializer):
    person_name = serializers.CharField(source='person.full_name', read_only=True)
    person_gender = serializers.CharField(source='person.gender', read_only=True)
    user_email = serializers.CharField(source='user.email', read_only=True)
    user_name = serializers.CharField(source='user.full_name', read_only=True)
    verified_by_email = serializers.SerializerMethodField()

    class Meta:
        model = PersonAccountLink
        fields = [
            'id', 'family_id', 'person_id', 'person_name', 'person_gender',
            'user_id', 'user_email', 'user_name', 'is_verified',
            'verified_at', 'verified_by_email', 'created_at'
        ]

    def get_verified_by_email(self, obj):
        if not self.context.get('include_emails', True):
            return None
        return obj.verified_by.email if obj.verified_by else None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not self.context.get('include_emails', True):
            data['user_email'] = None
        return data


class RelationshipClaimSerializer(serializers.ModelSerializer):
    person_a_name = serializers.CharField(source='person_a.full_name', read_only=True)
    person_b_name = serializers.CharField(source='person_b.full_name', read_only=True)
    proposed_by_id = serializers.UUIDField(source='proposed_by.id', read_only=True)
    proposed_by_name = serializers.CharField(source='proposed_by.full_name', read_only=True)
    proposed_by_email = serializers.CharField(source='proposed_by.email', read_only=True)
    reviewed_by_email = serializers.SerializerMethodField()

    class Meta:
        model = RelationshipClaim
        fields = [
            'id', 'family_id', 'person_a_id', 'person_a_name',
            'person_b_id', 'person_b_name', 'claim_kind', 'relationship_label',
            'status', 'explanation', 'metadata', 'proposed_by_id', 'proposed_by_name',
            'proposed_by_email', 'reviewed_by_email', 'review_notes',
            'created_at', 'reviewed_at',
        ]

    def get_reviewed_by_email(self, obj):
        if not self.context.get('include_emails', True):
            return None
        return obj.reviewed_by.email if obj.reviewed_by else None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not self.context.get('include_emails', True):
            data['proposed_by_email'] = None
        return data
