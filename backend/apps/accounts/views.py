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
    create_user_session, rotate_refresh_token, revoke_session,
    create_email_verification_token, send_verification_email, verify_email_token_or_code,
    build_google_authorization_url, verify_google_state_token,
    exchange_google_code_for_id_token, verify_google_id_token,
    authenticate_or_register_google_user,
    create_password_reset_token, send_password_reset_email, reset_password_with_token
)


def _attach_access_cookie(response: Response, access_token: str) -> Response:
    """Sets the HTTP-only access token cookie on authenticated responses."""
    response.set_cookie(
        key='kinkeep_access_token',
        value=access_token,
        httponly=True,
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
        ip = request.META.get('REMOTE_ADDR')
        ua = request.META.get('HTTP_USER_AGENT')
        refresh_token, access_token = create_user_session(user, ip_address=ip, user_agent=ua)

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
            ip = request.META.get('REMOTE_ADDR')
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

    @extend_schema(
        request=TokenRefreshSerializer,
        responses={200: OpenApiResponse(description="Token refreshed successfully")}
    )
    def post(self, request):
        serializer = TokenRefreshSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        raw_refresh = serializer.validated_data['refresh_token']
        try:
            ip = request.META.get('REMOTE_ADDR')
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
        refresh_token = request.data.get('refresh_token')
        if refresh_token:
            revoke_session(refresh_token)

        response = success_response(message="Logged out successfully.")
        response.delete_cookie('kinkeep_access_token')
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

        ip = request.META.get('REMOTE_ADDR')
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
