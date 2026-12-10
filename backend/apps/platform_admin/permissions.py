from rest_framework import permissions


class IsPlatformSuperAdmin(permissions.BasePermission):
    """
    Restricts access strictly to active Platform Super Administrators (is_staff or is_superuser).
    Family workspace roles (Family Owner, Family Admin, Legacy Steward) NEVER grant platform access.
    """
    message = "Platform Administrator authorization required."

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return False
        if not getattr(user, 'is_active', False):
            return False
        return bool(user.is_staff or user.is_superuser)


class IsPlatformRootSuperuser(permissions.BasePermission):
    """
    Highest platform privilege required for granting/revoking staff administrator access.
    """
    message = "Root Superuser authorization required for this operation."

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return False
        if not getattr(user, 'is_active', False):
            return False
        return bool(user.is_superuser)
