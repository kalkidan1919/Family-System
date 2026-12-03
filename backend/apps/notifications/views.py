from rest_framework.views import APIView
from apps.common.responses import success_response
from apps.families.permissions import IsFamilyMember
from apps.notifications.models import Notification


class FamilyNotificationListView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, *args, **kwargs):
        items = Notification.objects.filter(
            family=request.family,
            recipient=request.user,
        ).select_related('actor').order_by('-created_at')[:50]

        data = [
            {
                "id": str(n.id),
                "category": n.category,
                "title": n.title,
                "description": n.description,
                "actor_name": n.actor.full_name if n.actor else "System",
                "action_url": n.action_url,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat(),
            }
            for n in items
        ]
        return success_response(data=data)


class FamilyNotificationMarkReadView(APIView):
    permission_classes = [IsFamilyMember]

    def post(self, request, *args, **kwargs):
        notification_id = request.data.get('notification_id')
        qs = Notification.objects.filter(
            family=request.family,
            recipient=request.user,
            is_read=False,
        )
        if notification_id:
            qs = qs.filter(id=notification_id)
        updated = qs.update(is_read=True)
        return success_response(data={"marked_read": updated}, message="Notifications marked as read.")
