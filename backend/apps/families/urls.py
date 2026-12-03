from django.urls import path
from apps.families.views import (
    FamilyListCreateView, FamilyDetailView, FamilyMemberListView,
    FamilyMemberDetailView, FamilyInvitationListCreateView,
    FamilyInvitationActionView, InvitationInspectView, InvitationAcceptView,
    InvitationDeclineView, FamilyDashboardSummaryView
)
from apps.families.legacy_views import (
    FamilyLegacyOverviewView,
    FamilyStewardNominateView,
    FamilyNominationRespondView,
    FamilySuccessionActivateView,
    FamilySuccessionCorroborateView,
    FamilyBranchListCreateView,
    FamilyBranchDetailView,
    FamilyBranchAssignAdminView,
)

urlpatterns = [
    path('', FamilyListCreateView.as_view(), name='family-list-create'),
    path('<uuid:id>', FamilyDetailView.as_view(), name='family-detail'),
    path('<uuid:id>/dashboard-summary', FamilyDashboardSummaryView.as_view(), name='family-dashboard-summary'),
    path('<uuid:id>/members', FamilyMemberListView.as_view(), name='family-members'),
    path('<uuid:id>/members/<uuid:member_id>', FamilyMemberDetailView.as_view(), name='family-member-detail'),
    path('<uuid:id>/invitations', FamilyInvitationListCreateView.as_view(), name='family-invitations'),
    path('<uuid:id>/invitations/<uuid:invitation_id>', FamilyInvitationActionView.as_view(), name='family-invitation-detail'),
    path('<uuid:id>/invitations/<uuid:invitation_id>/resend', FamilyInvitationActionView.as_view(), name='family-invitation-resend'),
    # Slug-based routes for frontend URL matching
    path('by-slug/<str:slug>', FamilyDetailView.as_view(), name='family-detail-by-slug'),
    path('by-slug/<str:slug>/dashboard-summary', FamilyDashboardSummaryView.as_view(), name='family-dashboard-summary-by-slug'),
    path('by-slug/<str:slug>/members', FamilyMemberListView.as_view(), name='family-members-by-slug'),
    path('by-slug/<str:slug>/invitations', FamilyInvitationListCreateView.as_view(), name='family-invitations-by-slug'),
    path('by-slug/<str:slug>/invitations/<uuid:invitation_id>', FamilyInvitationActionView.as_view(), name='family-invitation-detail-by-slug'),
    path('by-slug/<str:slug>/invitations/<uuid:invitation_id>/resend', FamilyInvitationActionView.as_view(), name='family-invitation-resend-by-slug'),
    # Generational Family Legacy, Succession & Branches
    path('<uuid:id>/legacy', FamilyLegacyOverviewView.as_view(), name='family-legacy'),
    path('<uuid:id>/legacy/nominate', FamilyStewardNominateView.as_view(), name='family-legacy-nominate'),
    path('<uuid:id>/legacy/nominations/<uuid:nomination_id>/respond', FamilyNominationRespondView.as_view(), name='family-legacy-respond'),
    path('<uuid:id>/legacy/succession/activate', FamilySuccessionActivateView.as_view(), name='family-legacy-succession-activate'),
    path('<uuid:id>/legacy/succession/<uuid:request_id>/corroborate', FamilySuccessionCorroborateView.as_view(), name='family-legacy-succession-corroborate'),
    path('<uuid:id>/branches', FamilyBranchListCreateView.as_view(), name='family-branches'),
    path('<uuid:id>/branches/<uuid:branch_id>', FamilyBranchDetailView.as_view(), name='family-branch-detail'),
    path('<uuid:id>/branches/<uuid:branch_id>/assign-admin', FamilyBranchAssignAdminView.as_view(), name='family-branch-assign-admin'),
    path('by-slug/<str:slug>/legacy', FamilyLegacyOverviewView.as_view(), name='family-legacy-by-slug'),
    path('by-slug/<str:slug>/legacy/nominate', FamilyStewardNominateView.as_view(), name='family-legacy-nominate-by-slug'),
    path('by-slug/<str:slug>/legacy/nominations/<uuid:nomination_id>/respond', FamilyNominationRespondView.as_view(), name='family-legacy-respond-by-slug'),
    path('by-slug/<str:slug>/legacy/succession/activate', FamilySuccessionActivateView.as_view(), name='family-legacy-succession-activate-by-slug'),
    path('by-slug/<str:slug>/legacy/succession/<uuid:request_id>/corroborate', FamilySuccessionCorroborateView.as_view(), name='family-legacy-succession-corroborate-by-slug'),
    path('by-slug/<str:slug>/branches', FamilyBranchListCreateView.as_view(), name='family-branches-by-slug'),
    path('by-slug/<str:slug>/branches/<uuid:branch_id>', FamilyBranchDetailView.as_view(), name='family-branch-detail-by-slug'),
    path('by-slug/<str:slug>/branches/<uuid:branch_id>/assign-admin', FamilyBranchAssignAdminView.as_view(), name='family-branch-assign-admin-by-slug'),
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
