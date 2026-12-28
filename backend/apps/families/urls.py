from django.urls import path
from apps.families.views import (
    FamilyListCreateView, FamilyDetailView, FamilyMemberListView,
    FamilyMemberDetailView, FamilyInvitationListCreateView,
    FamilyInvitationActionView, InvitationInspectView, InvitationAcceptView,
    InvitationDeclineView, FamilyDashboardSummaryView, FamilyGlobalSearchView,
    FamilyAnalyticsView, FamilyAnalyticsAiInsightsView,
    FamilyCoverUploadView, FamilyCoverServeView,
    FamilyDiscoverView, EthiopiaLocationSearchView, MyJoinRequestsView,
    FamilyJoinRequestView, FamilyJoinRequestActionView,
)
from apps.families.legacy_views import (
    FamilyLegacyOverviewView,
    FamilyStewardNominateView,
    FamilyNominationRespondView,
    FamilySuccessionActivateView,
    FamilySuccessionCorroborateView,
)

urlpatterns = [
    path('', FamilyListCreateView.as_view(), name='family-list-create'),
    path('discover', FamilyDiscoverView.as_view(), name='family-discover'),
    path('locations/search', EthiopiaLocationSearchView.as_view(), name='family-ethiopia-locations'),
    path('my-join-requests', MyJoinRequestsView.as_view(), name='my-join-requests'),
    path('<uuid:id>', FamilyDetailView.as_view(), name='family-detail'),
    path('<uuid:id>/dashboard-summary', FamilyDashboardSummaryView.as_view(), name='family-dashboard-summary'),
    path('<uuid:id>/analytics', FamilyAnalyticsView.as_view(), name='family-analytics'),
    path('<uuid:id>/analytics/ai-insights', FamilyAnalyticsAiInsightsView.as_view(), name='family-analytics-ai-insights'),
    path('<uuid:id>/cover-image', FamilyCoverUploadView.as_view(), name='family-cover-upload'),
    path('<uuid:id>/cover/<str:filename>/', FamilyCoverServeView.as_view(), name='family-cover-serve'),
    path('<uuid:id>/join-requests', FamilyJoinRequestView.as_view(), name='family-join-requests'),
    path('<uuid:id>/join-requests/<uuid:request_id>/<str:action>', FamilyJoinRequestActionView.as_view(), name='family-join-request-action'),
    path('<uuid:id>/members', FamilyMemberListView.as_view(), name='family-members'),
    path('<uuid:id>/members/<uuid:member_id>', FamilyMemberDetailView.as_view(), name='family-member-detail'),
    path('<uuid:id>/invitations', FamilyInvitationListCreateView.as_view(), name='family-invitations'),
    path('<uuid:id>/invitations/<uuid:invitation_id>', FamilyInvitationActionView.as_view(), name='family-invitation-detail'),
    path('<uuid:id>/invitations/<uuid:invitation_id>/resend', FamilyInvitationActionView.as_view(), name='family-invitation-resend'),
    # Slug-based routes for frontend URL matching
    path('by-slug/<str:slug>', FamilyDetailView.as_view(), name='family-detail-by-slug'),
    path('by-slug/<str:slug>/dashboard-summary', FamilyDashboardSummaryView.as_view(), name='family-dashboard-summary-by-slug'),
    path('by-slug/<str:slug>/analytics', FamilyAnalyticsView.as_view(), name='family-analytics-by-slug'),
    path('by-slug/<str:slug>/analytics/ai-insights', FamilyAnalyticsAiInsightsView.as_view(), name='family-analytics-ai-insights-by-slug'),
    path('by-slug/<str:slug>/cover-image', FamilyCoverUploadView.as_view(), name='family-cover-upload-by-slug'),
    path('by-slug/<str:slug>/cover/<str:filename>/', FamilyCoverServeView.as_view(), name='family-cover-serve-by-slug'),
    path('by-slug/<str:slug>/join-requests', FamilyJoinRequestView.as_view(), name='family-join-requests-by-slug'),
    path('by-slug/<str:slug>/join-requests/<uuid:request_id>/<str:action>', FamilyJoinRequestActionView.as_view(), name='family-join-request-action-by-slug'),
    path('by-slug/<str:slug>/members', FamilyMemberListView.as_view(), name='family-members-by-slug'),
    path('by-slug/<str:slug>/members/<uuid:member_id>', FamilyMemberDetailView.as_view(), name='family-member-detail-by-slug'),
    path('by-slug/<str:slug>/search/', FamilyGlobalSearchView.as_view(), name='family-global-search-by-slug'),
    path('by-slug/<str:slug>/invitations', FamilyInvitationListCreateView.as_view(), name='family-invitations-by-slug'),
    path('by-slug/<str:slug>/invitations/<uuid:invitation_id>', FamilyInvitationActionView.as_view(), name='family-invitation-detail-by-slug'),
    path('by-slug/<str:slug>/invitations/<uuid:invitation_id>/resend', FamilyInvitationActionView.as_view(), name='family-invitation-resend-by-slug'),
    # Generational Family Legacy & Succession
    path('<uuid:id>/legacy', FamilyLegacyOverviewView.as_view(), name='family-legacy'),
    path('<uuid:id>/legacy/nominate', FamilyStewardNominateView.as_view(), name='family-legacy-nominate'),
    path('<uuid:id>/legacy/nominations/<uuid:nomination_id>/respond', FamilyNominationRespondView.as_view(), name='family-legacy-respond'),
    path('<uuid:id>/legacy/succession/activate', FamilySuccessionActivateView.as_view(), name='family-legacy-succession-activate'),
    path('<uuid:id>/legacy/succession/<uuid:request_id>/corroborate', FamilySuccessionCorroborateView.as_view(), name='family-legacy-succession-corroborate'),
    path('by-slug/<str:slug>/legacy', FamilyLegacyOverviewView.as_view(), name='family-legacy-by-slug'),
    path('by-slug/<str:slug>/legacy/nominate', FamilyStewardNominateView.as_view(), name='family-legacy-nominate-by-slug'),
    path('by-slug/<str:slug>/legacy/nominations/<uuid:nomination_id>/respond', FamilyNominationRespondView.as_view(), name='family-legacy-respond-by-slug'),
    path('by-slug/<str:slug>/legacy/succession/activate', FamilySuccessionActivateView.as_view(), name='family-legacy-succession-activate-by-slug'),
    path('by-slug/<str:slug>/legacy/succession/<uuid:request_id>/corroborate', FamilySuccessionCorroborateView.as_view(), name='family-legacy-succession-corroborate-by-slug'),
    # Invitations endpoints
    path('invitations/<str:token>', InvitationInspectView.as_view(), name='invitation-inspect'),
    path('invitations/<str:token>/accept', InvitationAcceptView.as_view(), name='invitation-accept'),
    path('invitations/<str:token>/decline', InvitationDeclineView.as_view(), name='invitation-decline'),
]

invitation_urlpatterns = [
    path('<str:token>', InvitationInspectView.as_view(), name='public-invitation-inspect'),
    path('<str:token>/accept', InvitationAcceptView.as_view(), name='public-invitation-accept'),
    path('<str:token>/decline', InvitationDeclineView.as_view(), name='public-invitation-decline'),
]
