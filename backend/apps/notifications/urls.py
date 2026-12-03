from django.urls import path
from apps.notifications.views import FamilyNotificationListView, FamilyNotificationMarkReadView

urlpatterns = [
    path('by-slug/<str:slug>/notifications/', FamilyNotificationListView.as_view(), name='slug-notifications-list'),
    path('by-slug/<str:slug>/notifications/mark-read/', FamilyNotificationMarkReadView.as_view(), name='slug-notifications-mark-read'),
    path('<uuid:id>/notifications/', FamilyNotificationListView.as_view(), name='notifications-list'),
    path('<uuid:id>/notifications/mark-read/', FamilyNotificationMarkReadView.as_view(), name='notifications-mark-read'),
]
