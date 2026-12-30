from django.db import transaction
from apps.families.models import Family, FamilyMembership, FamilyRole
from apps.families.permissions import STEWARD_ROLE_CODES
from apps.messaging.models import FamilyChatGroup, FamilyChatMember


def is_group_admin_user(group: FamilyChatGroup, user) -> bool:
    """Returns True if `user` has ADMIN role in `group`."""
    if not user or not getattr(user, 'is_authenticated', False):
        return False
    return FamilyChatMember.objects.filter(
        group=group,
        user=user,
        role=FamilyChatMember.MemberRole.ADMIN,
    ).exists()


@transaction.atomic
def ensure_default_family_chat_group(family: Family, actor=None) -> FamilyChatGroup:
    """
    Ensures the family workspace has at least one common group chat ('Family Circle').
    Only initializes members on first creation so admins can intentionally remove relatives later.
    """
    existing = FamilyChatGroup.objects.filter(family=family, is_active=True).order_by('-is_default', 'created_at').first()
    if existing:
        return existing

    creator = family.created_by or family.current_steward or actor
    group = FamilyChatGroup.objects.create(
        family=family,
        name='Family Circle',
        description=f"Common group chat for {family.name}.",
        is_default=True,
        created_by=creator,
    )

    active_memberships = FamilyMembership.objects.filter(
        family=family,
        status=FamilyMembership.MembershipStatus.ACTIVE,
    ).select_related('user', 'role')

    for membership in active_memberships:
        is_admin = (
            membership.user_id == getattr(creator, 'id', None)
            or membership.role.code in STEWARD_ROLE_CODES
        )
        FamilyChatMember.objects.get_or_create(
            group=group,
            user=membership.user,
            defaults={
                'role': FamilyChatMember.MemberRole.ADMIN if is_admin else FamilyChatMember.MemberRole.MEMBER,
                'added_by': creator,
            },
        )

    if creator and not FamilyChatMember.objects.filter(group=group, user=creator).exists():
        FamilyChatMember.objects.create(
            group=group,
            user=creator,
            role=FamilyChatMember.MemberRole.ADMIN,
            added_by=creator,
        )

    return group


def sync_user_to_default_chat_group(family: Family, user, added_by=None) -> None:
    """Adds a newly accepted/approved relative into the family's default group if one exists."""
    default_group = FamilyChatGroup.objects.filter(
        family=family,
        is_default=True,
        is_active=True,
    ).first()
    if not default_group:
        default_group = ensure_default_family_chat_group(family, actor=added_by or user)
        if FamilyChatMember.objects.filter(group=default_group, user=user).exists():
            return
    FamilyChatMember.objects.get_or_create(
        group=default_group,
        user=user,
        defaults={
            'role': FamilyChatMember.MemberRole.MEMBER,
            'added_by': added_by,
        },
    )


@transaction.atomic
def create_family_chat_group(
    *,
    family: Family,
    creator,
    name: str,
    description: str = '',
    visibility: str = FamilyChatGroup.Visibility.PUBLIC,
    initial_user_ids=None,
) -> FamilyChatGroup:
    vis = str(visibility or FamilyChatGroup.Visibility.PUBLIC).upper()
    if vis not in (FamilyChatGroup.Visibility.PUBLIC, FamilyChatGroup.Visibility.PRIVATE):
        vis = FamilyChatGroup.Visibility.PUBLIC
    group = FamilyChatGroup.objects.create(
        family=family,
        name=(name or '').strip() or 'Family Circle',
        description=(description or '').strip(),
        visibility=vis,
        is_default=False,
        created_by=creator,
    )
    FamilyChatMember.objects.create(
        group=group,
        user=creator,
        role=FamilyChatMember.MemberRole.ADMIN,
        added_by=creator,
    )

    if initial_user_ids:
        valid_members = FamilyMembership.objects.filter(
            family=family,
            status=FamilyMembership.MembershipStatus.ACTIVE,
            user_id__in=list(initial_user_ids),
        ).select_related('user')
        for m in valid_members:
            if m.user_id != creator.id:
                FamilyChatMember.objects.get_or_create(
                    group=group,
                    user=m.user,
                    defaults={
                        'role': FamilyChatMember.MemberRole.MEMBER,
                        'added_by': creator,
                    },
                )
    return group
