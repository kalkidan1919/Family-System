from django.urls import path
from apps.notifications.views import (
    UserGlobalNotificationListView,
    UserGlobalNotificationMarkReadView,
)

urlpatterns = [
    path('', UserGlobalNotificationListView.as_view(), name='global-notifications-list'),
    path('mark-read/', UserGlobalNotificationMarkReadView.as_view(), name='global-notifications-mark-read'),
]
