from django.urls import path
from apps.messaging.views import (
    ChatGroupDetailView,
    ChatGroupListCreateView,
    ChatGroupMemberDetailView,
    ChatGroupMemberManageView,
    ChatMediaServeView,
    ChatMessageDetailView,
    ChatMessageListCreateView,
)

urlpatterns = [
    path('<uuid:id>/chat/groups/', ChatGroupListCreateView.as_view(), name='chat-groups'),
    path('<uuid:id>/chat/groups/<uuid:group_id>/', ChatGroupDetailView.as_view(), name='chat-group-detail'),
    path('<uuid:id>/chat/groups/<uuid:group_id>/members/', ChatGroupMemberManageView.as_view(), name='chat-group-members'),
    path('<uuid:id>/chat/groups/<uuid:group_id>/members/<uuid:member_id>/', ChatGroupMemberDetailView.as_view(), name='chat-group-member-detail'),
    path('<uuid:id>/chat/groups/<uuid:group_id>/messages/', ChatMessageListCreateView.as_view(), name='chat-messages'),
    path('<uuid:id>/chat/groups/<uuid:group_id>/messages/<uuid:message_id>/', ChatMessageDetailView.as_view(), name='chat-message-detail'),
    path('<uuid:id>/chat/media/<uuid:asset_id>/', ChatMediaServeView.as_view(), name='chat-media-serve'),
    # Slug routes
    path('by-slug/<str:slug>/chat/groups/', ChatGroupListCreateView.as_view(), name='chat-groups-by-slug'),
    path('by-slug/<str:slug>/chat/groups/<uuid:group_id>/', ChatGroupDetailView.as_view(), name='chat-group-detail-by-slug'),
    path('by-slug/<str:slug>/chat/groups/<uuid:group_id>/members/', ChatGroupMemberManageView.as_view(), name='chat-group-members-by-slug'),
    path('by-slug/<str:slug>/chat/groups/<uuid:group_id>/members/<uuid:member_id>/', ChatGroupMemberDetailView.as_view(), name='chat-group-member-detail-by-slug'),
    path('by-slug/<str:slug>/chat/groups/<uuid:group_id>/messages/', ChatMessageListCreateView.as_view(), name='chat-messages-by-slug'),
    path('by-slug/<str:slug>/chat/groups/<uuid:group_id>/messages/<uuid:message_id>/', ChatMessageDetailView.as_view(), name='chat-message-detail-by-slug'),
    path('by-slug/<str:slug>/chat/media/<uuid:asset_id>/', ChatMediaServeView.as_view(), name='chat-media-serve-by-slug'),
]
