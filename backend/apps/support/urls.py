from django.urls import path
from apps.support.views import (
    UserSupportTicketDetailView,
    UserSupportTicketListCreateView,
)

urlpatterns = [
    path('tickets/', UserSupportTicketListCreateView.as_view(), name='user-support-tickets'),
    path('tickets/<uuid:ticket_id>/', UserSupportTicketDetailView.as_view(), name='user-support-ticket-detail'),
]
