from rest_framework import serializers
from apps.families.models import Family, FamilyRole, FamilyMembership, FamilyInvitation, FamilyJoinRequest
from apps.accounts.models import User
from apps.accounts.serializers import UserSerializer

class FamilyRoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = FamilyRole
        fields = ['id', 'code', 'name', 'description']

class FamilySerializer(serializers.ModelSerializer):
    created_by = UserSerializer(read_only=True)
    member_count = serializers.SerializerMethodField()

    class Meta:
        model = Family
        fields = [
            'id', 'name', 'slug', 'description', 'origin_city', 'origin_country',
            'cover_media_id', 'cover_image_url', 'created_by', 'status', 'settings', 'created_at', 'member_count'
        ]
        read_only_fields = ['id', 'slug', 'status', 'created_by', 'created_at']

    def get_member_count(self, obj):
        return obj.memberships.filter(status=FamilyMembership.MembershipStatus.ACTIVE).count()

    def to_representation(self, instance):
        from apps.media_storage.object_store import sign_media_url
        data = super().to_representation(instance)
        data['cover_image_url'] = sign_media_url(data.get('cover_image_url'))
        return data

class FamilyMembershipSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    role = FamilyRoleSerializer(read_only=True)
    role_code = serializers.CharField(write_only=True, required=False)

    class Meta:
        model = FamilyMembership
        fields = ['id', 'family_id', 'user', 'role', 'role_code', 'nickname', 'permission_overrides', 'status', 'joined_at']
        read_only_fields = ['id', 'family_id', 'user', 'role', 'joined_at']

ALLOWED_FAMILY_PRIVACY_MODES = ('PRIVATE', 'RESTRICTED', 'STRICT_PRIVATE', 'MEMBERS_ONLY', 'FAMILY_NETWORK')


def _validate_ethiopia_country(value: str) -> str:
    cleaned = (value or '').strip()
    if not cleaned or cleaned.lower() in ('ethiopia', 'et', 'eth'):
        return 'Ethiopia'
    raise serializers.ValidationError(
        "Adera is currently built for Ethiopia. Country of origin is fixed to Ethiopia."
    )


class CreateFamilySerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    slug = serializers.SlugField(max_length=250, required=False, allow_blank=True)
    description = serializers.CharField(required=False, allow_blank=True)
    origin_city = serializers.CharField(max_length=120, required=False, allow_blank=True)
    origin_country = serializers.CharField(max_length=100, required=False, allow_blank=True, default='Ethiopia')
    privacy_level = serializers.CharField(max_length=40, required=False, allow_blank=True, default='PRIVATE')
    cover_image_url = serializers.CharField(max_length=500, required=False, allow_blank=True, default='')

    def validate_origin_country(self, value):
        return _validate_ethiopia_country(value)

    def validate_privacy_level(self, value):
        normalized = (value or 'PRIVATE').strip().upper()
        if normalized not in ALLOWED_FAMILY_PRIVACY_MODES:
            raise serializers.ValidationError(
                "Invalid privacy setting. Allowed values: PRIVATE, RESTRICTED, STRICT_PRIVATE."
            )
        return 'PRIVATE' if normalized == 'MEMBERS_ONLY' else normalized


ALLOWED_FAMILY_SETTING_KEYS = {
    'privacy',
    'foundation_year',
    'approval_mode',
    'mask_minors',
    'allow_guest_uploads',
    'require_reviewer_approval',
    'allow_cross_space_linking',
    'allow_cross_space_discovery',
    'language_mode',
}


class UpdateFamilySerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200, required=False)
    description = serializers.CharField(required=False, allow_blank=True)
    origin_city = serializers.CharField(max_length=120, required=False, allow_blank=True)
    origin_country = serializers.CharField(max_length=100, required=False, allow_blank=True)
    cover_image_url = serializers.CharField(max_length=500, required=False, allow_blank=True)
    settings = serializers.DictField(required=False)
    status = serializers.ChoiceField(
        choices=[Family.FamilyStatus.ACTIVE, Family.FamilyStatus.ARCHIVED],
        required=False,
    )

    def validate_origin_country(self, value):
        return _validate_ethiopia_country(value)

    def validate_settings(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("Settings must be a valid JSON object.")
        disallowed = [k for k in value.keys() if k not in ALLOWED_FAMILY_SETTING_KEYS]
        if disallowed:
            raise serializers.ValidationError(
                f"Unsupported or restricted settings fields: {', '.join(sorted(disallowed))}."
            )
        cleaned = dict(value)
        if 'privacy' in cleaned:
            raw_priv = str(cleaned['privacy'] or '').strip().upper()
            if raw_priv not in ALLOWED_FAMILY_PRIVACY_MODES:
                raise serializers.ValidationError(
                    "Invalid privacy setting. Allowed values: PRIVATE, RESTRICTED, STRICT_PRIVATE."
                )
            cleaned['privacy'] = 'PRIVATE' if raw_priv == 'MEMBERS_ONLY' else raw_priv
        return cleaned

class InviteMemberSerializer(serializers.Serializer):
    ROLE_ALIASES = {
        'ADMIN': FamilyRole.SystemRole.ADMIN,
        'FAMILY_ADMIN': FamilyRole.SystemRole.ADMIN,
        'EDITOR': FamilyRole.SystemRole.EDITOR,
        'CONTRIBUTOR': FamilyRole.SystemRole.EDITOR,
        'FAMILY_EDITOR': FamilyRole.SystemRole.EDITOR,
        'REVIEWER': FamilyRole.SystemRole.REVIEWER,
        'FAMILY_REVIEWER': FamilyRole.SystemRole.REVIEWER,
        'VIEWER': FamilyRole.SystemRole.VIEWER,
        'MEMBER': FamilyRole.SystemRole.VIEWER,
        'FAMILY_VIEWER': FamilyRole.SystemRole.VIEWER,
    }

    email = serializers.EmailField(max_length=320)
    phone_number = serializers.CharField(max_length=32, required=False, allow_blank=True, default='')
    role = serializers.CharField(default=FamilyRole.SystemRole.VIEWER)
    full_name = serializers.CharField(max_length=200, required=False, allow_blank=True, default='')
    kinship = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')
    kinship_focal_person_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    personal_message = serializers.CharField(max_length=1000, required=False, allow_blank=True, default='')
    nominate_as_steward = serializers.BooleanField(required=False, default=False)

    def validate_role(self, value):
        normalized = str(value).strip().upper()
        mapped = self.ROLE_ALIASES.get(normalized)
        if not mapped:
            raise serializers.ValidationError(
                "Invalid family role. Allowed roles: FAMILY_ADMIN, FAMILY_EDITOR, FAMILY_REVIEWER, FAMILY_VIEWER."
            )
        return mapped

class UpdateMemberRoleSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=FamilyRole.SystemRole.choices)
    nickname = serializers.CharField(max_length=120, required=False, allow_blank=True)
    permission_overrides = serializers.DictField(required=False)

    def validate_permission_overrides(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("permission_overrides must be an object.")
        from apps.families.permissions import FULL_CREATOR_PERMISSIONS
        cleaned = {}
        for key in ('grant', 'revoke'):
            raw_list = value.get(key) or []
            if not isinstance(raw_list, list):
                raise serializers.ValidationError(f"permission_overrides.{key} must be a list.")
            cleaned[key] = sorted({
                str(code).strip()
                for code in raw_list
                if isinstance(code, str) and str(code).strip() in FULL_CREATOR_PERMISSIONS
            })
        return cleaned

class FamilyInvitationListSerializer(serializers.ModelSerializer):
    role_name = serializers.CharField(source='role.name', read_only=True)
    role_code = serializers.CharField(source='role.code', read_only=True)
    invited_by_name = serializers.CharField(source='invited_by.full_name', read_only=True)
    kinship_focal_person_name = serializers.SerializerMethodField()
    is_steward_nomination = serializers.SerializerMethodField()

    class Meta:
        model = FamilyInvitation
        fields = [
            'id', 'email', 'phone_number', 'invitee_name', 'kinship_relation', 'kinship_focal_person',
            'kinship_focal_person_name', 'role_name', 'role_code', 'invited_by_name',
            'status', 'expires_at', 'email_delivered_at', 'created_at', 'is_steward_nomination',
        ]

    def get_kinship_focal_person_name(self, obj):
        return obj.kinship_focal_person.full_name if obj.kinship_focal_person_id else ''

    def get_is_steward_nomination(self, obj):
        return obj.stewardship_nominations.filter(status='PENDING').exists()

class InvitationDetailSerializer(serializers.ModelSerializer):
    family_name = serializers.CharField(source='family.name', read_only=True)
    family_slug = serializers.CharField(source='family.slug', read_only=True)
    origin_city = serializers.CharField(source='family.origin_city', read_only=True)
    origin_country = serializers.CharField(source='family.origin_country', read_only=True)
    role_name = serializers.CharField(source='role.name', read_only=True)
    inviter_name = serializers.CharField(source='invited_by.full_name', read_only=True)
    kinship_focal_person_name = serializers.SerializerMethodField()
    has_account = serializers.SerializerMethodField()
    tree_persons_preview = serializers.SerializerMethodField()

    class Meta:
        model = FamilyInvitation
        fields = [
            'id', 'email', 'phone_number', 'invitee_name', 'kinship_relation',
            'kinship_focal_person_id', 'kinship_focal_person_name',
            'personal_message', 'family_name', 'family_slug', 'origin_city', 'origin_country',
            'role_name', 'inviter_name', 'status', 'expires_at', 'has_account', 'tree_persons_preview',
        ]

    def get_kinship_focal_person_name(self, obj):
        return obj.kinship_focal_person.full_name if obj.kinship_focal_person_id else ''

    def get_has_account(self, obj):
        return User.objects.filter(
            email__iexact=obj.email,
            deleted_at__isnull=True,
            status=User.AccountStatus.ACTIVE,
        ).exists()

    def get_tree_persons_preview(self, obj):
        from apps.genealogy.models import Person
        persons = Person.objects.filter(family=obj.family).order_by('generation_level', 'first_name')[:100]
        return [
            {
                'id': str(p.id),
                'full_name': p.full_name,
                'gender': p.gender,
                'generation_level': p.generation_level,
            }
            for p in persons
        ]


class FamilyJoinRequestSerializer(serializers.ModelSerializer):
    requester_id = serializers.UUIDField(source='requester.id', read_only=True)
    requester_name = serializers.CharField(source='requester.full_name', read_only=True)
    requester_email = serializers.EmailField(source='requester.email', read_only=True)
    family_name = serializers.CharField(source='family.name', read_only=True)
    family_slug = serializers.CharField(source='family.slug', read_only=True)
    reviewed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = FamilyJoinRequest
        fields = [
            'id', 'family_id', 'family_name', 'family_slug',
            'requester_id', 'requester_name', 'requester_email',
            'kinship_note', 'message', 'status',
            'reviewed_by_name', 'review_notes', 'reviewed_at', 'created_at',
        ]

    def get_reviewed_by_name(self, obj):
        return obj.reviewed_by.full_name if obj.reviewed_by else None
