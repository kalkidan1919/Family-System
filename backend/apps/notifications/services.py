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
        title=title,
        description=description,
        action_url=action_url,
    )
