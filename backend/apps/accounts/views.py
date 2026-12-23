from django.db import transaction
from django.utils import timezone
from rest_framework import status, permissions
from rest_framework.views import APIView
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema, OpenApiResponse
from apps.common.responses import success_response
from apps.accounts.models import User
from apps.accounts.serializers import (
    RegisterSerializer, LoginSerializer, TokenRefreshSerializer,
    EmailVerificationSerializer, ResendVerificationSerializer,
    GoogleOAuthCallbackSerializer, PasswordResetRequestSerializer,
    PasswordResetConfirmSerializer, UserSerializer, UserUpdateSerializer
)
from apps.platform_admin.services import is_registration_allowed
from apps.accounts.services import (
    EmailDeliveryError, GoogleAuthError,
    create_user_session, rotate_refresh_token, revoke_session, revoke_session_by_id,
    create_email_verification_token, send_verification_email, verify_email_token_or_code,
    build_google_authorization_url, verify_google_state_token,
    exchange_google_code_for_id_token, verify_google_id_token,
    authenticate_or_register_google_user,
    create_password_reset_token, send_password_reset_email, reset_password_with_token,
    change_user_password,
)


def _get_client_ip(request) -> str | None:
    xff = (request.META.get('HTTP_X_FORWARDED_FOR') or '').strip()
    if xff:
        return xff.split(',')[0].strip() or request.META.get('REMOTE_ADDR')
    return request.META.get('REMOTE_ADDR')


def _attach_access_cookie(response: Response, access_token: str) -> Response:
    """Sets the HTTP-only access token cookie on authenticated responses."""
    from django.conf import settings as django_settings
    response.set_cookie(
        key='kinkeep_access_token',
        value=access_token,
        httponly=True,
        secure=not django_settings.DEBUG,
        samesite='Lax',
        max_age=15 * 60,  # 15 minutes
    )
    return response


def _error_response(code: str, message: str, status_code: int) -> Response:
    return Response({
        "success": False,
        "error": {
            "code": code,
            "message": message,
        }
    }, status=status_code)


class RegisterView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'auth_sensitive'

    @extend_schema(
        request=RegisterSerializer,
        responses={201: OpenApiResponse(description="User registered successfully")}
    )
    def post(self, request):
        if not is_registration_allowed():
            return _error_response(
                code="REGISTRATION_DISABLED",
                message="New user registration is currently disabled by platform administration.",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            with transaction.atomic():
                user = serializer.save()
                raw_token, otp_code = create_email_verification_token(user)
                send_verification_email(user, raw_token, otp_code)
        except EmailDeliveryError as exc:
            return _error_response(
                code="EMAIL_DELIVERY_FAILED",
                message=str(exc),
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return success_response(
            data={
                "user": UserSerializer(user).data,
                "verification_sent_to": user.email,
            },
            message="Account registered successfully. A verification code has been sent to your email.",
            status_code=status.HTTP_201_CREATED
        )


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'auth_sensitive'

    @extend_schema(
        request=LoginSerializer,
        responses={200: OpenApiResponse(description="Login successful")}
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data['email'].strip().lower()
        password = serializer.validated_data['password']

        user = User.objects.filter(email=email, deleted_at__isnull=True).first()
        if not user or not user.check_password(password):
            return _error_response(
                code="INVALID_CREDENTIALS",
                message="Invalid email address or password.",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        if user.status == User.AccountStatus.SUSPENDED:
            return _error_response(
                code="ACCOUNT_SUSPENDED",
                message="This account has been suspended by platform administration.",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if user.status == User.AccountStatus.DEACTIVATED:
            return _error_response(
                code="ACCOUNT_DEACTIVATED",
                message="This account has been deactivated.",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if user.status == User.AccountStatus.PENDING:
            return _error_response(
                code="EMAIL_NOT_VERIFIED",
                message="Please verify your email address before signing in.",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        # Create authenticated session
        ip = _get_client_ip(request)
        ua = request.META.get('HTTP_USER_AGENT')
        remember_me = bool(serializer.validated_data.get('remember_me', False))
        refresh_token, access_token = create_user_session(
            user, ip_address=ip, user_agent=ua, remember_me=remember_me
        )

        # Update last login
        user.last_login_at = timezone.now()
        user.save(update_fields=['last_login_at'])

        response = success_response(
            data={
                "user": UserSerializer(user).data,
                "access_token": access_token,
                "refresh_token": refresh_token,
            },
            message="Login successful."
        )
        return _attach_access_cookie(response, access_token)


class GoogleOAuthUrlView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'auth_general'

    @extend_schema(responses={200: OpenApiResponse(description="Google OAuth authorization URL")})
    def get(self, request):
        redirect_uri = request.query_params.get('redirect_uri') or None
        mode = request.query_params.get('mode', 'login')

        if mode == 'register' and not is_registration_allowed():
            return _error_response(
                code="REGISTRATION_DISABLED",
                message="New user registration is currently disabled by platform administration.",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        try:
            auth_url, state = build_google_authorization_url(redirect_uri=redirect_uri, mode=mode)
        except GoogleAuthError as exc:
            return _error_response(code=exc.code, message=str(exc), status_code=exc.status_code)

        return success_response(
            data={
                "authorization_url": auth_url,
                "state": state,
            },
            message="Google OAuth URL generated."
        )


class GoogleOAuthCallbackView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'auth_sensitive'

    @extend_schema(
        request=GoogleOAuthCallbackSerializer,
        responses={200: OpenApiResponse(description="Google authentication successful")}
    )
    def post(self, request):
        serializer = GoogleOAuthCallbackSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        code = serializer.validated_data.get('code')
        state = serializer.validated_data.get('state')
        raw_id_token = serializer.validated_data.get('id_token')

        try:
            if code:
                state_payload = verify_google_state_token(state)
                effective_redirect_uri = state_payload.get('redirect_uri') or serializer.validated_data.get('redirect_uri', '')
                raw_id_token = exchange_google_code_for_id_token(code, effective_redirect_uri)

            idinfo = verify_google_id_token(raw_id_token)
            ip = _get_client_ip(request)
            ua = request.META.get('HTTP_USER_AGENT')
            user, refresh_token, access_token, is_new_user = authenticate_or_register_google_user(
                idinfo,
                ip_address=ip,
                user_agent=ua,
            )
        except GoogleAuthError as exc:
            return _error_response(code=exc.code, message=str(exc), status_code=exc.status_code)

        response = success_response(
            data={
                "user": UserSerializer(user).data,
                "access_token": access_token,
                "refresh_token": refresh_token,
                "is_new_user": is_new_user,
            },
            message="Google registration successful." if is_new_user else "Google login successful.",
            status_code=status.HTTP_201_CREATED if is_new_user else status.HTTP_200_OK,
        )
        return _attach_access_cookie(response, access_token)


class RefreshTokenView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'auth_sensitive'

    @extend_schema(
        request=TokenRefreshSerializer,
        responses={200: OpenApiResponse(description="Token refreshed successfully")}
    )
    def post(self, request):
        serializer = TokenRefreshSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        raw_refresh = serializer.validated_data['refresh_token']
        try:
            ip = _get_client_ip(request)
            ua = request.META.get('HTTP_USER_AGENT')
            new_refresh, new_access = rotate_refresh_token(raw_refresh, ip_address=ip, user_agent=ua)
        except ValueError as e:
            return _error_response(
                code="TOKEN_INVALID",
                message=str(e),
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        response = success_response(
            data={
                "access_token": new_access,
                "refresh_token": new_refresh,
            },
            message="Token rotated successfully."
        )
        return _attach_access_cookie(response, new_access)


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        import jwt
        from django.conf import settings as django_settings

        refresh_token = request.data.get('refresh_token')
        if refresh_token:
            revoke_session(refresh_token)
        elif isinstance(request.auth, str):
            try:
                payload = jwt.decode(
                    request.auth,
                    django_settings.SECRET_KEY,
                    algorithms=[getattr(django_settings, 'JWT_ALGORITHM', 'HS256')],
                )
                if payload.get('sid'):
                    revoke_session_by_id(request.user, payload['sid'])
            except Exception:
                pass

        response = success_response(message="Logged out successfully.")
        response.delete_cookie('kinkeep_access_token', samesite='Lax')
        return response


class VerifyEmailView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'auth_sensitive'

    @extend_schema(request=EmailVerificationSerializer)
    def post(self, request):
        serializer = EmailVerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        token_or_code = serializer.validated_data['token_or_code'].strip()
        email = serializer.validated_data.get('email') or None
        try:
            user = verify_email_token_or_code(token_or_code, email=email)
        except ValueError as e:
            return _error_response(
                code="INVALID_VERIFICATION_TOKEN",
                message=str(e),
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        ip = _get_client_ip(request)
        ua = request.META.get('HTTP_USER_AGENT')
        refresh_token, access_token = create_user_session(user, ip_address=ip, user_agent=ua)

        response = success_response(
            data={
                "user": UserSerializer(user).data,
                "access_token": access_token,
                "refresh_token": refresh_token,
            },
            message="Email verified successfully. Your account is now active."
        )
        return _attach_access_cookie(response, access_token)


class ResendVerificationEmailView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'auth_sensitive'

    @extend_schema(request=ResendVerificationSerializer)
    def post(self, request):
        serializer = ResendVerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data['email'].strip().lower()
        user = User.objects.filter(email=email, deleted_at__isnull=True).first()
        if not user:
            return _error_response(
                code="USER_NOT_FOUND",
                message="No account was found with that email address.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if user.status in (User.AccountStatus.SUSPENDED, User.AccountStatus.DEACTIVATED):
            return _error_response(
                code="ACCOUNT_DISABLED",
                message="This account has been suspended or deactivated.",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if user.is_verified and user.status == User.AccountStatus.ACTIVE:
            return _error_response(
                code="ALREADY_VERIFIED",
                message="This email address is already verified. You can sign in directly.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        try:
            with transaction.atomic():
                raw_token, otp_code = create_email_verification_token(user)
                send_verification_email(user, raw_token, otp_code)
        except EmailDeliveryError as exc:
            return _error_response(
                code="EMAIL_DELIVERY_FAILED",
                message=str(exc),
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return success_response(
            data={"verification_sent_to": user.email},
            message="A new verification code has been sent to your email."
        )


class PasswordResetRequestView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'auth_sensitive'

    @extend_schema(request=PasswordResetRequestSerializer)
    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data['email'].strip().lower()
        user = User.objects.filter(email=email, deleted_at__isnull=True).first()

        # To prevent user enumeration, always return success if no user exists
        if user:
            try:
                with transaction.atomic():
                    reset_token = create_password_reset_token(user)
                    send_password_reset_email(user, reset_token)
            except EmailDeliveryError as exc:
                return _error_response(
                    code="EMAIL_DELIVERY_FAILED",
                    message=str(exc),
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

        return success_response(
            message="If an account with that email exists, password reset instructions have been sent."
        )


class PasswordResetConfirmView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'auth_sensitive'

    @extend_schema(request=PasswordResetConfirmSerializer)
    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        token = serializer.validated_data['token']
        new_password = serializer.validated_data['new_password']

        try:
            reset_password_with_token(token, new_password)
        except ValueError as e:
            return _error_response(
                code="INVALID_RESET_TOKEN",
                message=str(e),
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        return success_response(message="Password has been reset successfully. Please log in with your new password.")


class CurrentUserView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: UserSerializer})
    def get(self, request):
        return success_response(data={"user": UserSerializer(request.user).data})

    @extend_schema(
        request=UserUpdateSerializer,
        responses={200: UserSerializer}
    )
    def patch(self, request):
        serializer = UserUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return success_response(
            data={"user": UserSerializer(user).data},
            message="User profile updated successfully."
        )

    @extend_schema(
        request=UserUpdateSerializer,
        responses={200: UserSerializer}
    )
    def put(self, request):
        return self.patch(request)


def _describe_user_agent(ua: str) -> str:
    agent = (ua or '').strip()
    if not agent:
        return "Web Browser"
    browser = "Browser"
    for name in ("Edg", "Chrome", "Firefox", "Safari"):
        if name in agent:
            browser = "Microsoft Edge" if name == "Edg" else name
            break
    os_name = "Unknown Device"
    for os_key, label in (
        ("Windows", "Windows"),
        ("iPhone", "iPhone"),
        ("iPad", "iPad"),
        ("Android", "Android"),
        ("Macintosh", "macOS"),
        ("Linux", "Linux"),
    ):
        if os_key in agent:
            os_name = label
            break
    return f"{browser} on {os_name}"


class ChangePasswordView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'auth_sensitive'

    def post(self, request):
        from apps.accounts.serializers import ChangePasswordSerializer

        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        if not request.user.check_password(serializer.validated_data['current_password']):
            return _error_response(
                code="INVALID_PASSWORD",
                message="Your current password is incorrect.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        new_refresh, new_access = change_user_password(
            request.user,
            serializer.validated_data['new_password'],
            ip_address=_get_client_ip(request),
            user_agent=request.META.get('HTTP_USER_AGENT'),
        )
        response = success_response(
            data={
                "access_token": new_access,
                "refresh_token": new_refresh,
            },
            message="Password changed successfully. Other sessions have been signed out.",
        )
        return _attach_access_cookie(response, new_access)


class UserSessionListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from apps.accounts.models import UserSession

        sessions = UserSession.objects.filter(
            user=request.user,
            is_revoked=False,
            expires_at__gt=timezone.now(),
        ).order_by('-created_at')[:25]
        data = [
            {
                "id": str(s.id),
                "device_label": _describe_user_agent(s.user_agent),
                "user_agent": (s.user_agent or "")[:180],
                "ip_address": s.ip_address or "Unknown IP",
                "created_at": s.created_at.isoformat(),
                "expires_at": s.expires_at.isoformat(),
            }
            for s in sessions
        ]
        return success_response(data=data)


class UserSessionRevokeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, session_id):
        from apps.accounts.models import UserSession

        updated = UserSession.objects.filter(
            id=session_id,
            user=request.user,
            is_revoked=False,
        ).update(is_revoked=True)
        if not updated:
            return _error_response(
                code="SESSION_NOT_FOUND",
                message="Active session not found.",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return success_response(message="Session revoked successfully.")


class UserSessionRevokeOthersView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        import hashlib
        from apps.accounts.models import UserSession

        current_refresh = (request.data.get('current_refresh_token') or '').strip()
        qs = UserSession.objects.filter(user=request.user, is_revoked=False)
        if current_refresh:
            current_hash = hashlib.sha256(current_refresh.encode('utf-8')).hexdigest()
            qs = qs.exclude(refresh_token_hash=current_hash)
        revoked = qs.update(is_revoked=True)
        return success_response(
            data={"revoked_count": revoked},
            message=f"Revoked {revoked} session(s).",
        )


def _detect_avatar_ext(header: bytes):
    if header.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'png', 'image/png'
    if header.startswith(b'\xff\xd8\xff'):
        return 'jpg', 'image/jpeg'
    if len(header) >= 12 and header[:4] == b'RIFF' and header[8:12] == b'WEBP':
        return 'webp', 'image/webp'
    if header.startswith((b'GIF87a', b'GIF89a')):
        return 'gif', 'image/gif'
    if len(header) >= 12 and header[4:8] == b'ftyp':
        brand = header[8:12].lower()
        if brand in (b'heic', b'heix', b'mif1', b'msf1'):
            return 'heic', 'image/heic'
        if brand in (b'avif', b'avis'):
            return 'avif', 'image/avif'
    return None, None


class UserAvatarUploadView(APIView):
    from rest_framework.parsers import FormParser, MultiPartParser
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        import os
        import uuid
        from django.conf import settings
        from apps.accounts.models import UserProfile

        file_obj = request.FILES.get('file') or request.FILES.get('avatar')
        if not file_obj:
            return _error_response("MISSING_FILE", "Please select an image file (PNG, JPG, or WEBP).", status.HTTP_400_BAD_REQUEST)
        if file_obj.size > 5 * 1024 * 1024:
            return _error_response("FILE_TOO_LARGE", "Profile photo must be 5 MB or smaller.", status.HTTP_400_BAD_REQUEST)

        header = file_obj.read(16)
        file_obj.seek(0)
        ext, content_type = _detect_avatar_ext(header)
        if not ext:
            return _error_response("INVALID_IMAGE", "Unsupported image format. Please upload a PNG, JPG, or WEBP image.", status.HTTP_400_BAD_REQUEST)

        from apps.media_storage.object_store import delete_storage_object, put_storage_object

        media_id = uuid.uuid4()
        filename = f"{media_id}.{ext}"
        storage_key = f"user_avatars/{filename}"
        put_storage_object(storage_key, file_obj, content_type=content_type)

        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        old_filename = profile.avatar_filename
        profile.avatar_media_id = media_id
        profile.avatar_filename = filename
        profile.save(update_fields=['avatar_media_id', 'avatar_filename', 'updated_at'])
        request.user.profile = profile

        if old_filename and old_filename != filename:
            delete_storage_object(f"user_avatars/{old_filename}")

        return success_response(
            data={"user": UserSerializer(request.user).data},
            message="Profile photo updated successfully.",
        )

    def delete(self, request):
        from apps.accounts.models import UserProfile
        from apps.media_storage.object_store import delete_storage_object

        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        old_filename = profile.avatar_filename
        profile.avatar_media_id = None
        profile.avatar_filename = ''
        profile.save(update_fields=['avatar_media_id', 'avatar_filename', 'updated_at'])
        request.user.profile = profile

        if old_filename:
            delete_storage_object(f"user_avatars/{old_filename}")

        return success_response(
            data={"user": UserSerializer(request.user).data},
            message="Profile photo removed.",
        )


class UserAvatarServeView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request, user_id):
        import re
        from django.http import Http404
        from apps.accounts.models import UserProfile
        from apps.media_storage.object_store import open_storage_response

        profile = UserProfile.objects.filter(user_id=user_id).first()
        if not profile or not profile.avatar_filename:
            raise Http404("Avatar not found.")
        if not re.match(r'^[a-f0-9-]+\.(png|jpg|webp|gif|heic|avif)$', profile.avatar_filename, re.IGNORECASE):
            raise Http404("Invalid avatar reference.")

        ext = profile.avatar_filename.rsplit('.', 1)[-1].lower()
        content_type = {
            'png': 'image/png',
            'jpg': 'image/jpeg',
            'webp': 'image/webp',
            'gif': 'image/gif',
            'heic': 'image/heic',
            'avif': 'image/avif',
        }.get(ext, 'application/octet-stream')
        return open_storage_response(f"user_avatars/{profile.avatar_filename}", content_type=content_type, cache_seconds=3600)
