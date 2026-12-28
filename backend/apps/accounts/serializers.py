import re
from rest_framework import serializers
from django.contrib.auth.password_validation import validate_password
from apps.accounts.models import User, UserProfile

class UserProfileSerializer(serializers.ModelSerializer):
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = UserProfile
        fields = [
            'avatar_media_id',
            'avatar_url',
            'bio',
            'location_country',
            'location_city',
            'timezone',
            'theme_preference',
        ]

    def get_avatar_url(self, obj):
        if obj.avatar_filename:
            ts = int(obj.updated_at.timestamp()) if obj.updated_at else 0
            return f"/api/v1/auth/avatar/{obj.user_id}/?v={ts}"
        return None


class UserSerializer(serializers.ModelSerializer):
    profile = UserProfileSerializer(read_only=True)
    family_memberships = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'email', 'full_name', 'phone_number', 'status',
            'is_verified', 'identity_verification_status', 'two_factor_enabled',
            'is_staff', 'is_superuser',
            'preferred_language',
            'last_login_at', 'created_at', 'profile', 'family_memberships'
        ]
        read_only_fields = [
            'id', 'status', 'is_verified', 'identity_verification_status',
            'two_factor_enabled',
            'is_staff', 'is_superuser', 'last_login_at', 'created_at',
        ]

    def get_family_memberships(self, obj):
        memberships = obj.family_memberships.select_related('family', 'role').filter(
            status='ACTIVE'
        ).order_by('-created_at')[:20]
        return [
            {
                'family_id': str(m.family_id),
                'family_name': m.family.name,
                'family_slug': m.family.slug,
                'role_code': m.role.code if m.role else '',
                'role_name': m.role.name if m.role else '',
                'joined_at': m.created_at.isoformat() if m.created_at else None,
            }
            for m in memberships
        ]

class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=320)
    full_name = serializers.CharField(max_length=200)
    password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True, min_length=8)
    preferred_language = serializers.ChoiceField(choices=User.Language.choices, default=User.Language.EN)

    def validate_email(self, value):
        normalized = value.strip().lower()
        if User.objects.filter(email=normalized, deleted_at__isnull=True).exists():
            raise serializers.ValidationError("An account with this email address already exists.")
        return normalized

    def validate(self, data):
        if data['password'] != data['confirm_password']:
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        
        # Django standard password complexity check bound to candidate user attributes
        candidate_user = User(
            email=(data.get('email') or '').strip().lower(),
            full_name=(data.get('full_name') or '').strip(),
        )
        validate_password(data['password'], user=candidate_user)
        return data

    def create(self, validated_data):
        validated_data.pop('confirm_password')
        password = validated_data.pop('password')
        user = User.objects.create_user(password=password, **validated_data)
        UserProfile.objects.create(user=user)
        return user

class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)
    remember_me = serializers.BooleanField(default=False)
    totp_code = serializers.CharField(required=False, allow_blank=True, max_length=12)

class TokenRefreshSerializer(serializers.Serializer):
    refresh_token = serializers.CharField()

class EmailVerificationSerializer(serializers.Serializer):
    token_or_code = serializers.CharField(max_length=255)
    email = serializers.EmailField(required=False, allow_blank=True)

class ResendVerificationSerializer(serializers.Serializer):
    email = serializers.EmailField()

class GoogleOAuthCallbackSerializer(serializers.Serializer):
    code = serializers.CharField(required=False, allow_blank=False)
    state = serializers.CharField(required=False, allow_blank=False)
    redirect_uri = serializers.URLField(required=False, allow_blank=True)
    id_token = serializers.CharField(required=False, allow_blank=False)

    def validate(self, data):
        if not data.get('code') and not data.get('id_token'):
            raise serializers.ValidationError("Either 'code' or 'id_token' must be provided.")
        if data.get('code') and not data.get('state'):
            raise serializers.ValidationError({"state": "OAuth state parameter is required."})
        return data

class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

class PasswordResetConfirmSerializer(serializers.Serializer):
    token = serializers.CharField()
    new_password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True, min_length=8)

    def validate(self, data):
        if data['new_password'] != data['confirm_password']:
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        validate_password(data['new_password'])
        return data

class UserUpdateSerializer(serializers.ModelSerializer):
    bio = serializers.CharField(required=False, allow_blank=True)
    location_country = serializers.CharField(required=False, allow_blank=True, max_length=100)
    location_city = serializers.CharField(required=False, allow_blank=True, max_length=100)
    timezone = serializers.CharField(required=False, allow_blank=True, max_length=50)
    theme_preference = serializers.CharField(required=False, allow_blank=False, max_length=10)

    def validate_timezone(self, value):
        tz = (value or '').strip()
        if not tz:
            return 'UTC'
        from zoneinfo import available_timezones
        if tz not in available_timezones():
            raise serializers.ValidationError("Enter a valid IANA timezone (e.g., Africa/Addis_Ababa or UTC).")
        return tz

    def validate_theme_preference(self, value):
        normalized = (value or '').strip().upper()
        if normalized == 'SYSTEM':
            normalized = 'LIGHT'
        if normalized not in {UserProfile.ThemePreference.LIGHT, UserProfile.ThemePreference.DARK}:
            raise serializers.ValidationError("Theme must be 'light' or 'dark'.")
        return normalized

    class Meta:
        model = User
        fields = [
            'full_name',
            'phone_number',
            'preferred_language',
            'bio',
            'location_country',
            'location_city',
            'timezone',
            'theme_preference',
        ]

    def update(self, instance, validated_data):
        profile_data = {}
        for field in ['bio', 'location_country', 'location_city', 'timezone', 'theme_preference']:
            if field in validated_data:
                profile_data[field] = validated_data.pop(field)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if profile_data:
            profile, _ = UserProfile.objects.get_or_create(user=instance)
            for attr, value in profile_data.items():
                setattr(profile, attr, value)
            profile.save()
            instance.profile = profile

        return instance


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True, min_length=8)

    def validate(self, data):
        if data['new_password'] != data['confirm_password']:
            raise serializers.ValidationError({"confirm_password": "New passwords do not match."})
        validate_password(data['new_password'], user=self.context.get('user'))
        return data

