from django.db.models import Q
from rest_framework import permissions
from rest_framework.views import APIView
from apps.common.responses import success_response
from apps.families.permissions import IsFamilyMember
from apps.notifications.models import Notification


def _serialize_notification(n: Notification) -> dict:
    return {
        "id": str(n.id),
        "category": n.category,
        "title": n.title,
        "description": n.description,
        "actor_name": n.actor.full_name if n.actor else "KinKeep Platform",
        "family_slug": n.family.slug if n.family else None,
        "action_url": n.action_url,
        "is_read": n.is_read,
        "created_at": n.created_at.isoformat(),
    }


class FamilyNotificationListView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, *args, **kwargs):
        items = (
            Notification.objects.filter(recipient=request.user)
            .filter(
                Q(family=request.family)
                | Q(
                    family__isnull=True,
                    category__in=[Notification.Category.PLATFORM_NOTICE, Notification.Category.SUPPORT],
                )
            )
            .select_related('actor', 'family')
            .order_by('-created_at')[:50]
        )
        return success_response(data=[_serialize_notification(n) for n in items])


class FamilyNotificationMarkReadView(APIView):
    permission_classes = [IsFamilyMember]

    def post(self, request, *args, **kwargs):
        notification_id = request.data.get('notification_id')
        qs = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).filter(
            Q(family=request.family)
            | Q(
                family__isnull=True,
                category__in=[Notification.Category.PLATFORM_NOTICE, Notification.Category.SUPPORT],
            )
        )
        if notification_id:
            qs = qs.filter(id=notification_id)
        updated = qs.update(is_read=True)
        return success_response(data={"marked_read": updated}, message="Notifications marked as read.")


class FamilyNotificationUnreadCountView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, *args, **kwargs):
        unread_count = (
            Notification.objects.filter(recipient=request.user, is_read=False)
            .filter(
                Q(family=request.family)
                | Q(
                    family__isnull=True,
                    category__in=[Notification.Category.PLATFORM_NOTICE, Notification.Category.SUPPORT],
                )
            )
            .count()
        )
        return success_response(data={"unread_count": unread_count})


class UserGlobalNotificationListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        items = (
            Notification.objects.filter(recipient=request.user)
            .select_related('actor', 'family')
            .order_by('-created_at')[:50]
        )
        return success_response(data=[_serialize_notification(n) for n in items])


class UserGlobalNotificationMarkReadView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        notification_id = request.data.get('notification_id')
        qs = Notification.objects.filter(recipient=request.user, is_read=False)
        if notification_id:
            qs = qs.filter(id=notification_id)
        updated = qs.update(is_read=True)
        return success_response(data={"marked_read": updated}, message="Notifications marked as read.")


class UserGlobalNotificationUnreadCountView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        unread_count = Notification.objects.filter(recipient=request.user, is_read=False).count()
        return success_response(data={"unread_count": unread_count})
