from django.db import transaction
from django.utils import timezone
from rest_framework import status, permissions
from rest_framework.views import APIView
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema, OpenApiResponse
from apps.audit.models import AuditLog
from apps.audit.services import extract_valid_client_ip, log_audit_event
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
    build_totp_provisioning_uri, check_login_lockout, clear_login_failures,
    create_2fa_challenge_token, create_user_session, generate_totp_secret,
    record_failed_login, rotate_refresh_token, revoke_session, revoke_session_by_id,
    create_email_verification_token, send_verification_email, verify_email_token_or_code,
    build_google_authorization_url, verify_google_state_token,
    exchange_google_code_for_id_token, verify_google_id_token,
    authenticate_or_register_google_user,
    create_password_reset_token, send_password_reset_email, reset_password_with_token,
    change_user_password, verify_2fa_challenge_token, verify_totp_code,
)


def _get_client_ip(request) -> str | None:
    return extract_valid_client_ip(request)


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
        except EmailDeliveryError:
            return _error_response(
                code="EMAIL_DELIVERY_FAILED",
                message="Unable to deliver the verification email right now. Please try again later.",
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
    throttle_scope = 'login_attempt'

    @extend_schema(
        request=LoginSerializer,
        responses={200: OpenApiResponse(description="Login successful")}
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data['email'].strip().lower()
        password = serializer.validated_data['password']
        totp_code = (serializer.validated_data.get('totp_code') or '').strip()
        ip = _get_client_ip(request)

        if check_login_lockout(email, ip):
            log_audit_event(
                action=AuditLog.ActionCategory.AUTH_LOGIN_LOCKED,
                target_type='User',
                target_id=email,
                target_label=email,
                details={'reason': 'repeated_failed_logins'},
                request=request,
            )
            return _error_response(
                code="ACCOUNT_LOCKED",
                message="Too many failed login attempts. Please wait 10 minutes before trying again.",
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        user = User.objects.filter(email=email, deleted_at__isnull=True).first()
        if not user or not user.check_password(password):
            attempts = record_failed_login(email, ip)
            log_audit_event(
                action=AuditLog.ActionCategory.AUTH_LOGIN_FAILED,
                target_type='User',
                target_id=str(user.id) if user else email,
                target_label=email,
                details={'attempt_count': attempts},
                request=request,
            )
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

        remember_me = bool(serializer.validated_data.get('remember_me', False))
        if user.two_factor_enabled and user.two_factor_secret:
            if not totp_code:
                challenge_token = create_2fa_challenge_token(user, remember_me=remember_me)
                return success_response(
                    data={
                        "requires_2fa": True,
                        "challenge_token": challenge_token,
                    },
                    message="Enter the 6-digit code from your authenticator app to complete sign-in.",
                )
            if not verify_totp_code(user.two_factor_secret, totp_code):
                record_failed_login(email, ip)
                log_audit_event(
                    action=AuditLog.ActionCategory.AUTH_LOGIN_FAILED,
                    target_type='User',
                    target_id=str(user.id),
                    target_label=user.email,
                    actor=user,
                    details={'reason': 'invalid_totp'},
                    request=request,
                )
                return _error_response(
                    code="INVALID_2FA_CODE",
                    message="Invalid two-factor authentication code.",
                    status_code=status.HTTP_401_UNAUTHORIZED,
                )

        clear_login_failures(email, ip)

        # Create authenticated session
        ua = request.META.get('HTTP_USER_AGENT')
        refresh_token, access_token = create_user_session(
            user, ip_address=ip, user_agent=ua, remember_me=remember_me
        )

        # Update last login
        user.last_login_at = timezone.now()
        user.save(update_fields=['last_login_at'])
        log_audit_event(
            action=AuditLog.ActionCategory.AUTH_LOGIN_SUCCESS,
            target_type='User',
            target_id=str(user.id),
            target_label=user.email,
            actor=user,
            details={'method': 'password_2fa' if user.two_factor_enabled else 'password'},
            request=request,
        )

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
        if (
            not user
            or user.status in (User.AccountStatus.SUSPENDED, User.AccountStatus.DEACTIVATED)
            or (user.is_verified and user.status == User.AccountStatus.ACTIVE)
        ):
            return success_response(
                data={"verification_sent_to": email},
                message="If an unverified account exists for that email address, a new verification code has been sent.",
            )

        try:
            with transaction.atomic():
                raw_token, otp_code = create_email_verification_token(user)
                send_verification_email(user, raw_token, otp_code)
        except EmailDeliveryError:
            return _error_response(
                code="EMAIL_DELIVERY_FAILED",
                message="Unable to deliver the verification email right now. Please try again later.",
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

        # To prevent user enumeration, always return uniform 200 regardless of account existence or email transport error
        if user and user.status not in (User.AccountStatus.SUSPENDED, User.AccountStatus.DEACTIVATED):
            try:
                with transaction.atomic():
                    reset_token = create_password_reset_token(user)
                    send_password_reset_email(user, reset_token)
            except EmailDeliveryError:
                pass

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
            reset_user = reset_password_with_token(token, new_password)
        except ValueError as e:
            return _error_response(
                code="INVALID_RESET_TOKEN",
                message=str(e),
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        log_audit_event(
            action=AuditLog.ActionCategory.AUTH_PASSWORD_RESET,
            target_type='User',
            target_id=str(reset_user.id),
            target_label=reset_user.email,
            actor=reset_user,
            request=request,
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

        serializer = ChangePasswordSerializer(data=request.data, context={'user': request.user})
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
        log_audit_event(
            action=AuditLog.ActionCategory.AUTH_PASSWORD_CHANGED,
            target_type='User',
            target_id=str(request.user.id),
            target_label=request.user.email,
            actor=request.user,
            request=request,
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
        return open_storage_response(
            f"user_avatars/{profile.avatar_filename}",
            content_type=content_type,
            cache_seconds=3600,
            nosniff=True,
        )


class TwoFactorLoginVerifyView(APIView):
    """Completes login for TOTP-enabled accounts using a 5-minute signed challenge token + 6-digit code."""
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'login_attempt'

    def post(self, request):
        challenge_token = (request.data.get('challenge_token') or '').strip()
        totp_code = (request.data.get('totp_code') or request.data.get('code') or '').strip()
        if not challenge_token or not totp_code:
            return _error_response("VALIDATION_ERROR", "challenge_token and totp_code are required.", status.HTTP_400_BAD_REQUEST)

        try:
            user, remember_me = verify_2fa_challenge_token(challenge_token)
        except ValueError as exc:
            return _error_response("INVALID_CHALLENGE", str(exc), status.HTTP_401_UNAUTHORIZED)

        ip = _get_client_ip(request)
        if check_login_lockout(user.email, ip):
            return _error_response("ACCOUNT_LOCKED", "Too many failed attempts. Wait 10 minutes before retrying.", status.HTTP_429_TOO_MANY_REQUESTS)

        if not user.two_factor_enabled or not user.two_factor_secret or not verify_totp_code(user.two_factor_secret, totp_code):
            record_failed_login(user.email, ip)
            return _error_response("INVALID_2FA_CODE", "Invalid two-factor authentication code.", status.HTTP_401_UNAUTHORIZED)

        clear_login_failures(user.email, ip)
        refresh_token, access_token = create_user_session(
            user, ip_address=ip, user_agent=request.META.get('HTTP_USER_AGENT'), remember_me=remember_me
        )
        user.last_login_at = timezone.now()
        user.save(update_fields=['last_login_at'])
        log_audit_event(
            action=AuditLog.ActionCategory.AUTH_LOGIN_SUCCESS,
            target_type='User',
            target_id=str(user.id),
            target_label=user.email,
            actor=user,
            details={'method': 'password_2fa'},
            request=request,
        )
        response = success_response(
            data={
                "user": UserSerializer(user).data,
                "access_token": access_token,
                "refresh_token": refresh_token,
            },
            message="Login successful.",
        )
        return _attach_access_cookie(response, access_token)


class TwoFactorSetupView(APIView):
    """Generates (or reuses pending) TOTP secret & otpauth URI without enabling 2FA yet."""
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'auth_sensitive'

    def post(self, request):
        regenerate = str(request.data.get('regenerate') or '').strip().lower() in ('true', '1', 'yes')
        if not regenerate and not request.user.two_factor_enabled and request.user.two_factor_secret:
            secret = request.user.two_factor_secret
        else:
            secret = generate_totp_secret()
            request.user.two_factor_secret = secret
            request.user.two_factor_enabled = False
            request.user.save(update_fields=['two_factor_secret', 'two_factor_enabled', 'updated_at'])
        return success_response(
            data={
                "secret": secret,
                "otpauth_uri": build_totp_provisioning_uri(request.user, secret),
                "two_factor_enabled": False,
            },
            message="Scan the QR or enter the secret in your authenticator app, then verify a 6-digit code to enable 2FA.",
        )


class TwoFactorEnableView(APIView):
    """Verifies a live 6-digit TOTP code and activates 2FA for the user."""
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'auth_sensitive'

    def post(self, request):
        code = (request.data.get('code') or request.data.get('totp_code') or '').strip()
        if not request.user.two_factor_secret:
            return _error_response("2FA_NOT_SETUP", "Initialize two-factor setup first.", status.HTTP_400_BAD_REQUEST)
        if not verify_totp_code(request.user.two_factor_secret, code):
            return _error_response("INVALID_2FA_CODE", "Invalid 6-digit authenticator code.", status.HTTP_400_BAD_REQUEST)

        request.user.two_factor_enabled = True
        request.user.save(update_fields=['two_factor_enabled', 'updated_at'])
        log_audit_event(
            action=AuditLog.ActionCategory.AUTH_2FA_ENABLED,
            target_type='User',
            target_id=str(request.user.id),
            target_label=request.user.email,
            actor=request.user,
            request=request,
        )
        return success_response(
            data={"two_factor_enabled": True},
            message="Two-factor authentication is now enabled on your account.",
        )


class TwoFactorDisableView(APIView):
    """Disables 2FA after verifying current password (and current TOTP code)."""
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'auth_sensitive'

    def post(self, request):
        password = request.data.get('password') or ''
        code = (request.data.get('code') or request.data.get('totp_code') or '').strip()
        if request.user.has_usable_password() and not request.user.check_password(password):
            return _error_response("INVALID_PASSWORD", "Current password is incorrect.", status.HTTP_400_BAD_REQUEST)
        if request.user.two_factor_enabled and not verify_totp_code(request.user.two_factor_secret, code):
            return _error_response("INVALID_2FA_CODE", "Valid 6-digit authenticator code required to disable 2FA.", status.HTTP_400_BAD_REQUEST)

        request.user.two_factor_enabled = False
        request.user.two_factor_secret = ''
        request.user.save(update_fields=['two_factor_enabled', 'two_factor_secret', 'updated_at'])
        log_audit_event(
            action=AuditLog.ActionCategory.AUTH_2FA_DISABLED,
            target_type='User',
            target_id=str(request.user.id),
            target_label=request.user.email,
            actor=request.user,
            request=request,
        )
        return success_response(
            data={"two_factor_enabled": False},
            message="Two-factor authentication has been disabled.",
        )
