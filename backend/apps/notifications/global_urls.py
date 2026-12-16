from django.urls import path
from apps.notifications.views import (
    UserGlobalNotificationListView,
    UserGlobalNotificationMarkReadView,
    UserGlobalNotificationUnreadCountView,
)

urlpatterns = [
    path('', UserGlobalNotificationListView.as_view(), name='global-notifications-list'),
    path('mark-read/', UserGlobalNotificationMarkReadView.as_view(), name='global-notifications-mark-read'),
    path('unread-count/', UserGlobalNotificationUnreadCountView.as_view(), name='global-notifications-unread-count'),
]
