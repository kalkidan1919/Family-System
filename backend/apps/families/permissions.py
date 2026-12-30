from rest_framework import permissions
from rest_framework.exceptions import PermissionDenied
from apps.families.models import Family, FamilyMembership, FamilyRole, RolePermission


STEWARD_ROLE_CODES = {
    FamilyRole.SystemRole.OWNER,
    FamilyRole.SystemRole.LEGACY_STEWARD,
}

FULL_CREATOR_PERMISSIONS = {
    'dashboard.view',
    'tree.view', 'tree.edit', 'tree.approve', 'tree.cross_space_link',
    'stories.view', 'stories.create',
    'timeline.view', 'heritage.view', 'events.view', 'events.manage',
    'memories.view', 'memories.upload', 'memories.moderate', 'albums.view',
    'notifications.view',
    'members.view', 'members.manage',
    'settings.view', 'settings.manage',
    'billing.view', 'billing.manage',
    'legacy.manage',
}


DEFAULT_ROLE_PERMISSIONS = {
    FamilyRole.SystemRole.OWNER: FULL_CREATOR_PERMISSIONS,
    FamilyRole.SystemRole.LEGACY_STEWARD: FULL_CREATOR_PERMISSIONS,
    FamilyRole.SystemRole.ADMIN: {
        'tree.view', 'tree.edit', 'tree.approve', 'tree.cross_space_link',
        'stories.view', 'stories.create',
        'timeline.view', 'heritage.view', 'events.view', 'events.manage',
        'memories.view', 'memories.upload', 'memories.moderate', 'albums.view',
        'notifications.view',
        'members.view', 'members.manage',
        'settings.view', 'settings.manage',
    },
    FamilyRole.SystemRole.EDITOR: {
        'tree.view', 'tree.edit',
        'stories.view', 'stories.create',
        'timeline.view', 'heritage.view', 'events.view', 'events.manage',
        'memories.view', 'memories.upload', 'albums.view',
        'notifications.view',
    },
    FamilyRole.SystemRole.REVIEWER: {
        'tree.view', 'tree.approve',
        'stories.view',
        'timeline.view', 'heritage.view', 'events.view',
        'memories.view', 'memories.moderate', 'albums.view',
        'notifications.view',
    },
    FamilyRole.SystemRole.VIEWER: {
        'tree.view',
        'stories.view',
        'timeline.view', 'heritage.view', 'events.view',
        'memories.view', 'albums.view',
        'notifications.view',
    },
}


def is_steward_equivalent(membership: FamilyMembership) -> bool:
    return membership.role.code in STEWARD_ROLE_CODES


def is_family_manager(membership: FamilyMembership) -> bool:
    return membership.role.code in {
        FamilyRole.SystemRole.OWNER,
        FamilyRole.SystemRole.LEGACY_STEWARD,
        FamilyRole.SystemRole.ADMIN,
    }


def get_membership_permission_codes(membership: FamilyMembership) -> set[str]:
    """
    Resolves effective permissions from the membership's role defaults plus any
    explicit RolePermission grants and per-member personal permission_overrides.
    """
    role = membership.role
    perms = set(DEFAULT_ROLE_PERMISSIONS.get(role.code, set()))
    custom_codes = RolePermission.objects.filter(role=role).values_list(
        'permission__code', flat=True
    )
    perms.update(custom_codes)
    if not is_steward_equivalent(membership):
        overrides = getattr(membership, 'permission_overrides', None) or {}
        if isinstance(overrides, dict):
            for code in overrides.get('grant') or []:
                if isinstance(code, str) and code.strip():
                    perms.add(code.strip())
            for code in overrides.get('revoke') or []:
                if isinstance(code, str) and code.strip():
                    perms.discard(code.strip())
    return perms


def has_family_permission(membership: FamilyMembership, permission_code: str) -> bool:
    return permission_code in get_membership_permission_codes(membership)


def is_platform_admin(user) -> bool:
    """Returns True for platform-wide Super Admin / staff accounts."""
    return bool(
        user
        and user.is_authenticated
        and (getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False))
    )


class IsNonPlatformAdminUser(permissions.BasePermission):
    """Prevents Platform Super Admins from creating, joining, or using Family Spaces directly."""
    message = (
        "Platform Super Admin accounts cannot create, join, or access Family Spaces. "
        "Please register or sign in with a regular user account."
    )

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and not is_platform_admin(request.user))


class IsFamilyMember(permissions.BasePermission):
    """Verifies the authenticated user is an active member of the family."""
    def has_permission(self, request, view):
        family_id = view.kwargs.get('family_id') or view.kwargs.get('id')
        slug = view.kwargs.get('slug')
        if not (family_id or slug) or not request.user or not request.user.is_authenticated:
            return False

        if is_platform_admin(request.user):
            raise PermissionDenied(
                "Platform Super Admin accounts cannot access Family Spaces. "
                "Please register or sign in with a regular user account."
            )

        filter_kwargs = {
            'user': request.user,
            'status': FamilyMembership.MembershipStatus.ACTIVE
        }
        if family_id:
            filter_kwargs['family_id'] = family_id
        elif slug:
            filter_kwargs['family__slug'] = slug

        membership = FamilyMembership.objects.filter(
            **filter_kwargs
        ).select_related('role', 'family').first()

        if not membership:
            return False

        if membership.family.status == Family.FamilyStatus.SUSPENDED:
            raise PermissionDenied(
                "This family workspace is currently suspended by platform administration."
            )

        # Bind active family and membership to request for subsequent processing
        request.family_membership = membership
        request.family = membership.family
        return True


class IsFamilyAdmin(IsFamilyMember):
    """Requires role to be FAMILY_OWNER, FAMILY_LEGACY_STEWARD, or FAMILY_ADMIN."""
    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return request.family_membership.role.code in [
            FamilyRole.SystemRole.OWNER,
            FamilyRole.SystemRole.LEGACY_STEWARD,
            FamilyRole.SystemRole.ADMIN,
        ]


class IsFamilyOwner(IsFamilyMember):
    """Requires role to be FAMILY_OWNER or accepted FAMILY_LEGACY_STEWARD (creator-equivalent)."""
    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return is_steward_equivalent(request.family_membership)


class IsFamilySteward(IsFamilyMember):
    """Requires FAMILY_OWNER, accepted FAMILY_LEGACY_STEWARD, or explicit legacy.manage permission."""
    message = "Only the Family Owner or an accepted Family Legacy Steward can manage generational stewardship."

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        membership = request.family_membership
        return is_steward_equivalent(membership) or has_family_permission(membership, 'legacy.manage')


class IsFamilyBillingAdmin(IsFamilyMember):
    """Requires FAMILY_OWNER, accepted FAMILY_LEGACY_STEWARD, or explicit billing role permission."""
    message = "Only the Family Owner, an accepted Family Legacy Steward, or an authorized billing administrator can access subscription billing and payment controls."

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        membership = request.family_membership
        if is_steward_equivalent(membership):
            return True
        perms = get_membership_permission_codes(membership)
        if request.method in permissions.SAFE_METHODS:
            return 'billing.manage' in perms or 'billing.view' in perms
        return 'billing.manage' in perms


class IsFamilyMemberDirectoryAllowed(IsFamilyMember):
    """Requires 'members.view' permission (Owner, Admin, or custom role grant)."""
    message = "You do not have permission to view the member directory for this family space."

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return has_family_permission(request.family_membership, 'members.view')
