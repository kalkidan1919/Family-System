from django.http import JsonResponse
from rest_framework.exceptions import AuthenticationFailed

from apps.accounts.authentication import JWTAuthentication
from apps.platform_admin.services import is_maintenance_mode_enabled


class PlatformMaintenanceMiddleware:
    """
    Enforces platform-wide Maintenance Mode consistently at the backend API layer.
    When enabled:
    - Platform Super Admin endpoints (/api/v1/platform-admin/), Django admin (/admin/),
      auth endpoints needed to sign in/inspect session (/api/v1/auth/login, /refresh,
      /logout, /me), and payment webhooks remain reachable.
    - Active Platform Super Admins (is_staff or is_superuser) bypass the lock across APIs
      so they are never locked out and can disable maintenance mode.
    - All other /api/ requests return HTTP 503 with error code MAINTENANCE_MODE.
    """

    EXEMPT_PREFIXES = (
        '/admin/',
        '/api/schema/',
        '/api/v1/platform-admin/',
        '/api/v1/auth/login',
        '/api/v1/auth/refresh',
        '/api/v1/auth/logout',
        '/api/v1/auth/me',
        '/api/v1/auth/google/url',
        '/api/v1/auth/google/callback',
        '/api/v1/payments/webhooks/',
    )

    def __init__(self, get_response):
        self.get_response = get_response
        self._jwt_auth = JWTAuthentication()

    def __call__(self, request):
        path = request.path or ''
        if not path.startswith('/api/'):
            return self.get_response(request)

        if any(path.startswith(prefix) for prefix in self.EXEMPT_PREFIXES):
            return self.get_response(request)

        enabled, message = is_maintenance_mode_enabled()
        if not enabled:
            return self.get_response(request)

        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            try:
                auth_result = self._jwt_auth.authenticate(request)
                if auth_result:
                    user = auth_result[0]
            except AuthenticationFailed:
                user = None

        if user and user.is_authenticated and getattr(user, 'is_active', False) and (user.is_staff or user.is_superuser):
            return self.get_response(request)

        return JsonResponse(
            {
                'success': False,
                'error': {
                    'code': 'MAINTENANCE_MODE',
                    'message': message,
                },
            },
            status=503,
        )
