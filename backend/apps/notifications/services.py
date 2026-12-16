from django.db.models import Q
from apps.accounts.models import User
from apps.notifications.models import Notification


def create_notification(
    *,
    family,
    recipient,
    title: str,
    description: str,
    category: str = Notification.Category.LEGACY_NOMINATION,
    actor=None,
    action_url: str = '',
) -> Notification:
    return Notification.objects.create(
        family=family,
        recipient=recipient,
        actor=actor,
        category=category,
        title=title[:200],
        description=description,
        action_url=action_url,
    )


def notify_platform_super_admins(
    *,
    title: str,
    description: str,
    category: str = Notification.Category.SUPPORT,
    actor=None,
    family=None,
    action_url: str = '/admin/dashboard',
) -> int:
    """Broadcasts a persistent notification to active Platform Super Admins (staff/superusers)."""
    admins = User.objects.filter(
        Q(is_staff=True) | Q(is_superuser=True),
        deleted_at__isnull=True,
        status=User.AccountStatus.ACTIVE,
    ).distinct()
    created = [
        Notification(
            family=family,
            recipient=admin_user,
            actor=actor,
            category=category,
            title=title[:200],
            description=description,
            action_url=action_url,
        )
        for admin_user in admins
    ]
    if not created:
        return 0
    Notification.objects.bulk_create(created)
    return len(created)


def notify_family_members(
    *,
    family,
    title: str,
    description: str,
    category: str,
    actor=None,
    action_url: str = '',
    role_codes=None,
    exclude_user_id=None,
) -> int:
    """Broadcasts an in-app notification to active members of a Family Workspace."""
    from apps.families.models import FamilyMembership

    qs = FamilyMembership.objects.filter(
        family=family,
        status=FamilyMembership.MembershipStatus.ACTIVE,
        user__deleted_at__isnull=True,
        user__status=User.AccountStatus.ACTIVE,
    ).select_related('user')
    if role_codes:
        qs = qs.filter(role__code__in=role_codes)
    if exclude_user_id:
        qs = qs.exclude(user_id=exclude_user_id)

    seen_ids = set()
    created = []
    for membership in qs:
        if membership.user_id in seen_ids:
            continue
        seen_ids.add(membership.user_id)
        created.append(
            Notification(
                family=family,
                recipient=membership.user,
                actor=actor,
                category=category,
                title=title[:200],
                description=description,
                action_url=action_url,
            )
        )
    if not created:
        return 0
    Notification.objects.bulk_create(created)
    return len(created)
