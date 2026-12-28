from django.urls import include, path
from apps.platform_admin.views import (
    AdminAnalyticsAiInsightsView,
    AdminAnalyticsView,
    AdminAuditLogListView,
    AdminDashboardStatsView,
    AdminPaymentListView,
    AdminPaymentReconcileView,
    AdminPlanDetailView,
    AdminPlanListCreateView,
    AdminPlatformNoticeDetailView,
    AdminPlatformNoticeListCreateView,
    AdminPlatformSettingsView,
    AdminStorageOverviewView,
    AdminSubscriptionListView,
    AdminSubscriptionManageView,
    AdminSuccessionRequestListView,
    AdminSuccessionReviewView,
    AdminSupportTicketDetailView,
    AdminSupportTicketListView,
    AdminUserActivateView,
    AdminUserDetailView,
    AdminUserListView,
    AdminUserNoticeView,
    AdminUserRoleUpdateView,
    AdminUserSuspendView,
    AdminWorkspaceDetailView,
    AdminWorkspaceListView,
    AdminWorkspaceStatusView,
    PlatformPublicStatusView,
)

urlpatterns = [
    path('status/', PlatformPublicStatusView.as_view(), name='platform-public-status'),
    path('dashboard/', AdminDashboardStatsView.as_view(), name='admin-dashboard'),
    path('analytics/', AdminAnalyticsView.as_view(), name='admin-analytics'),
    path('analytics/ai-insights/', AdminAnalyticsAiInsightsView.as_view(), name='admin-analytics-ai-insights'),

    # User management
    path('users/', AdminUserListView.as_view(), name='admin-users-list'),
    path('users/<uuid:user_id>/', AdminUserDetailView.as_view(), name='admin-users-detail'),
    path('users/<uuid:user_id>/suspend/', AdminUserSuspendView.as_view(), name='admin-users-suspend'),
    path('users/<uuid:user_id>/activate/', AdminUserActivateView.as_view(), name='admin-users-activate'),
    path('users/<uuid:user_id>/notice/', AdminUserNoticeView.as_view(), name='admin-users-notice'),
    path('users/<uuid:user_id>/role/', AdminUserRoleUpdateView.as_view(), name='admin-users-role'),

    # Workspace management
    path('workspaces/', AdminWorkspaceListView.as_view(), name='admin-workspaces-list'),
    path('workspaces/<uuid:family_id>/', AdminWorkspaceDetailView.as_view(), name='admin-workspaces-detail'),
    path('workspaces/<uuid:family_id>/status/', AdminWorkspaceStatusView.as_view(), name='admin-workspaces-status'),

    # Subscriptions, Plans & Payments
    path('subscriptions/', AdminSubscriptionListView.as_view(), name='admin-subscriptions-list'),
    path('subscriptions/<uuid:subscription_id>/manage/', AdminSubscriptionManageView.as_view(), name='admin-subscriptions-manage'),
    path('plans/', AdminPlanListCreateView.as_view(), name='admin-plans-list-create'),
    path('plans/<uuid:plan_id>/', AdminPlanDetailView.as_view(), name='admin-plans-detail'),
    path('payments/', AdminPaymentListView.as_view(), name='admin-payments-list'),
    path('payments/<uuid:payment_id>/reconcile/', AdminPaymentReconcileView.as_view(), name='admin-payments-reconcile'),

    # Storage accounting & reconciliation
    path('storage/', AdminStorageOverviewView.as_view(), name='admin-storage'),

    # Platform notices
    path('notices/', AdminPlatformNoticeListCreateView.as_view(), name='admin-notices-list-create'),
    path('notices/<uuid:notice_id>/', AdminPlatformNoticeDetailView.as_view(), name='admin-notices-detail'),

    # Audit logging
    path('audit-logs/', AdminAuditLogListView.as_view(), name='admin-audit-logs'),

    # Support management
    path('support/', AdminSupportTicketListView.as_view(), name='admin-support-list'),
    path('support/<uuid:ticket_id>/', AdminSupportTicketDetailView.as_view(), name='admin-support-detail'),

    # Settings
    path('settings/', AdminPlatformSettingsView.as_view(), name='admin-settings'),

    # Continuity Succession Oversight
    path('succession-requests/', AdminSuccessionRequestListView.as_view(), name='admin-succession-list'),
    path('succession-requests/<uuid:request_id>/review/', AdminSuccessionReviewView.as_view(), name='admin-succession-review'),

    # Identity & Document Verification Queue
    path('verifications/', include('apps.verification.admin_urls')),
]
