import jwt
from django.conf import settings
from rest_framework import authentication, exceptions
from apps.accounts.models import User, UserSession

class JWTAuthentication(authentication.BaseAuthentication):
    """
    Custom JWT Authentication for KinKeep.
    Extracts Bearer token from 'Authorization: Bearer <token>' or HTTP-only cookie.
    """
    def authenticate(self, request):
        auth_header = request.headers.get('Authorization')
        token = None

        if auth_header and auth_header.startswith('Bearer '):
            token = auth_header.split(' ')[1]
        elif 'kinkeep_access_token' in request.COOKIES:
            token = request.COOKIES['kinkeep_access_token']

        if not token:
            return None # Fallback to permission checks (e.g. AllowAny on public endpoints)

        try:
            payload = jwt.decode(
                token,
                settings.SECRET_KEY,
                algorithms=[getattr(settings, 'JWT_ALGORITHM', 'HS256')]
            )
        except jwt.ExpiredSignatureError:
            if auth_header:
                raise exceptions.AuthenticationFailed('Access token has expired.')
            return None # Expired cookie treated as unauthenticated fallback
        except jwt.InvalidTokenError:
            if auth_header:
                raise exceptions.AuthenticationFailed('Invalid access token.')
            return None

        if payload.get('token_type') != 'access':
            raise exceptions.AuthenticationFailed('Invalid token type.')

        user_id = payload.get('user_id')
        if not user_id:
            raise exceptions.AuthenticationFailed('Token payload missing user_id.')

        try:
            user = User.objects.get(id=user_id, deleted_at__isnull=True)
        except User.DoesNotExist:
            raise exceptions.AuthenticationFailed('User account not found.')

        if user.status == User.AccountStatus.SUSPENDED:
            raise exceptions.AuthenticationFailed('Account has been suspended by platform administration.')
        if user.status == User.AccountStatus.DEACTIVATED:
            raise exceptions.AuthenticationFailed('Account has been deactivated.')
        if user.status == User.AccountStatus.PENDING or not user.is_active:
            raise exceptions.AuthenticationFailed('Account email verification is required before accessing protected resources.')

        if 'token_version' in payload and int(payload.get('token_version') or 0) != int(user.token_version or 1):
            raise exceptions.AuthenticationFailed('Session token has been invalidated. Please sign in again.')

        sid = payload.get('sid')
        if sid and UserSession.objects.filter(id=sid, user=user, is_revoked=True).exists():
            raise exceptions.AuthenticationFailed('Session has been revoked.')

        return (user, token)

    def authenticate_header(self, request):
        return 'Bearer realm="api"'
