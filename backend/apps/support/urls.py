from django.urls import path
from apps.support.views import (
    UserSupportTicketDetailView,
    UserSupportTicketListCreateView,
    VisitorChatbotView,
)

urlpatterns = [
    path('chatbot/', VisitorChatbotView.as_view(), name='visitor-chatbot'),
    path('tickets/', UserSupportTicketListCreateView.as_view(), name='user-support-tickets'),
    path('tickets/<uuid:ticket_id>/', UserSupportTicketDetailView.as_view(), name='user-support-ticket-detail'),
]
