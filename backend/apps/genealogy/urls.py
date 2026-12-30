from django.urls import path
from apps.genealogy.views import (
    PersonListView, PersonDetailView, FamilyTreeGraphView,
    ParentChildRelationshipView, PartnerRelationshipView,
    KinshipCalculateView, DuplicatePersonCheckView,
    PendingTreeChangeListView, PendingTreeChangeActionView, PendingTreeChangeRewriteView,
    PersonAccountLinkListCreateView, PersonAccountLinkActionView,
    PersonPhotoUploadView, PersonPhotoServeView,
    RelationshipClaimListCreateView, RelationshipClaimActionView,
    PersonAddRelativeView,
)
from apps.genealogy.cross_space import (
    FamilyCrossSpaceLinkListView,
    FamilyCrossSpaceLinkActionView,
    NetworkIdentityLinkListCreateView,
)

network_urlpatterns = [
    path('identity-links/', NetworkIdentityLinkListCreateView.as_view(), name='network-identity-links'),
]

urlpatterns = [
    # Slug-based routes (for Next.js App Router dynamic slug)
    path('by-slug/<str:slug>/persons/', PersonListView.as_view(), name='slug-genealogy-person-list'),
    path('by-slug/<str:slug>/persons/upload-photo/', PersonPhotoUploadView.as_view(), name='slug-genealogy-photo-upload'),
    path('by-slug/<str:slug>/persons/photo/<str:filename>/', PersonPhotoServeView.as_view(), name='slug-genealogy-photo-serve'),
    path('by-slug/<str:slug>/persons/duplicates/', DuplicatePersonCheckView.as_view(), name='slug-genealogy-person-duplicates'),
    path('by-slug/<str:slug>/persons/<uuid:person_id>/', PersonDetailView.as_view(), name='slug-genealogy-person-detail'),
    path('by-slug/<str:slug>/persons/<uuid:person_id>/relatives/', PersonAddRelativeView.as_view(), name='slug-genealogy-person-add-relative'),
    path('by-slug/<str:slug>/tree/', FamilyTreeGraphView.as_view(), name='slug-genealogy-tree-graph'),
    path('by-slug/<str:slug>/relationships/parent-child/', ParentChildRelationshipView.as_view(), name='slug-genealogy-parent-child'),
    path('by-slug/<str:slug>/relationships/parent-child/<uuid:relationship_id>/', ParentChildRelationshipView.as_view(), name='slug-genealogy-parent-child-delete'),
    path('by-slug/<str:slug>/relationships/partner/', PartnerRelationshipView.as_view(), name='slug-genealogy-partner'),
    path('by-slug/<str:slug>/relationships/partner/<uuid:relationship_id>/', PartnerRelationshipView.as_view(), name='slug-genealogy-partner-delete'),
    path('by-slug/<str:slug>/kinship/calculate/', KinshipCalculateView.as_view(), name='slug-genealogy-kinship-calculate'),
    path('by-slug/<str:slug>/tree/proposals/', PendingTreeChangeListView.as_view(), name='slug-genealogy-tree-proposals'),
    path('by-slug/<str:slug>/tree/proposals/<uuid:proposal_id>/rewrite/', PendingTreeChangeRewriteView.as_view(), name='slug-genealogy-proposal-rewrite'),
    path('by-slug/<str:slug>/tree/proposals/<uuid:proposal_id>/<str:action>/', PendingTreeChangeActionView.as_view(), name='slug-genealogy-proposal-action'),
    path('by-slug/<str:slug>/person-links/', PersonAccountLinkListCreateView.as_view(), name='slug-genealogy-person-links'),
    path('by-slug/<str:slug>/person-links/<uuid:link_id>/<str:action>/', PersonAccountLinkActionView.as_view(), name='slug-genealogy-person-link-action'),
    path('by-slug/<str:slug>/cross-space-links/', FamilyCrossSpaceLinkListView.as_view(), name='slug-genealogy-cross-space-links'),
    path('by-slug/<str:slug>/cross-space-links/<uuid:link_id>/<str:action>/', FamilyCrossSpaceLinkActionView.as_view(), name='slug-genealogy-cross-space-link-action'),
    path('by-slug/<str:slug>/relationship-claims/', RelationshipClaimListCreateView.as_view(), name='slug-genealogy-relationship-claims'),
    path('by-slug/<str:slug>/relationship-claims/<uuid:claim_id>/<str:action>/', RelationshipClaimActionView.as_view(), name='slug-genealogy-relationship-claim-action'),

    # UUID-based routes
    path('<uuid:id>/persons/', PersonListView.as_view(), name='genealogy-person-list'),
    path('<uuid:id>/persons/upload-photo/', PersonPhotoUploadView.as_view(), name='genealogy-photo-upload'),
    path('<uuid:id>/persons/photo/<str:filename>/', PersonPhotoServeView.as_view(), name='genealogy-photo-serve'),
    path('<uuid:id>/persons/duplicates/', DuplicatePersonCheckView.as_view(), name='genealogy-person-duplicates'),
    path('<uuid:id>/persons/<uuid:person_id>/', PersonDetailView.as_view(), name='genealogy-person-detail'),
    path('<uuid:id>/persons/<uuid:person_id>/relatives/', PersonAddRelativeView.as_view(), name='genealogy-person-add-relative'),
    path('<uuid:id>/tree/', FamilyTreeGraphView.as_view(), name='genealogy-tree-graph'),
    path('<uuid:id>/relationships/parent-child/', ParentChildRelationshipView.as_view(), name='genealogy-parent-child'),
    path('<uuid:id>/relationships/parent-child/<uuid:relationship_id>/', ParentChildRelationshipView.as_view(), name='genealogy-parent-child-delete'),
    path('<uuid:id>/relationships/partner/', PartnerRelationshipView.as_view(), name='genealogy-partner'),
    path('<uuid:id>/relationships/partner/<uuid:relationship_id>/', PartnerRelationshipView.as_view(), name='genealogy-partner-delete'),
    path('<uuid:id>/kinship/calculate/', KinshipCalculateView.as_view(), name='genealogy-kinship-calculate'),
    path('<uuid:id>/tree/proposals/', PendingTreeChangeListView.as_view(), name='genealogy-tree-proposals'),
    path('<uuid:id>/tree/proposals/<uuid:proposal_id>/rewrite/', PendingTreeChangeRewriteView.as_view(), name='genealogy-proposal-rewrite'),
    path('<uuid:id>/tree/proposals/<uuid:proposal_id>/<str:action>/', PendingTreeChangeActionView.as_view(), name='genealogy-proposal-action'),
    path('<uuid:id>/person-links/', PersonAccountLinkListCreateView.as_view(), name='genealogy-person-links'),
    path('<uuid:id>/person-links/<uuid:link_id>/<str:action>/', PersonAccountLinkActionView.as_view(), name='genealogy-person-link-action'),
    path('<uuid:id>/cross-space-links/', FamilyCrossSpaceLinkListView.as_view(), name='genealogy-cross-space-links'),
    path('<uuid:id>/cross-space-links/<uuid:link_id>/<str:action>/', FamilyCrossSpaceLinkActionView.as_view(), name='genealogy-cross-space-link-action'),
    path('<uuid:id>/relationship-claims/', RelationshipClaimListCreateView.as_view(), name='genealogy-relationship-claims'),
    path('<uuid:id>/relationship-claims/<uuid:claim_id>/<str:action>/', RelationshipClaimActionView.as_view(), name='genealogy-relationship-claim-action'),
]
