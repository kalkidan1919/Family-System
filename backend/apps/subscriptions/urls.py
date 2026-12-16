from django.urls import path
from apps.subscriptions.views import (
    PlanListView, FamilySubscriptionDetailView,
    FamilyStorageUsageView, FamilyInvoiceListView,
    FamilyCancelSubscriptionView, FamilyResumeSubscriptionView,
    InvoiceReceiptPdfView, FamilyArchiveExportView,
)

urlpatterns = [
    # Global plans
    path('plans/', PlanListView.as_view(), name='plans-list'),

    # Slug-based family workspace routes
    path('by-slug/<str:slug>/subscription/', FamilySubscriptionDetailView.as_view(), name='slug-family-subscription'),
    path('by-slug/<str:slug>/subscription/cancel/', FamilyCancelSubscriptionView.as_view(), name='slug-family-subscription-cancel'),
    path('by-slug/<str:slug>/subscription/resume/', FamilyResumeSubscriptionView.as_view(), name='slug-family-subscription-resume'),
    path('by-slug/<str:slug>/storage/', FamilyStorageUsageView.as_view(), name='slug-family-storage'),
    path('by-slug/<str:slug>/invoices/', FamilyInvoiceListView.as_view(), name='slug-family-invoices'),
    path('by-slug/<str:slug>/invoices/<uuid:invoice_id>/receipt/', InvoiceReceiptPdfView.as_view(), name='slug-family-invoice-receipt'),
    path('by-slug/<str:slug>/export/', FamilyArchiveExportView.as_view(), name='slug-family-export'),

    # UUID-based family workspace routes
    path('<uuid:id>/subscription/', FamilySubscriptionDetailView.as_view(), name='family-subscription'),
    path('<uuid:id>/subscription/cancel/', FamilyCancelSubscriptionView.as_view(), name='family-subscription-cancel'),
    path('<uuid:id>/subscription/resume/', FamilyResumeSubscriptionView.as_view(), name='family-subscription-resume'),
    path('<uuid:id>/storage/', FamilyStorageUsageView.as_view(), name='family-storage'),
    path('<uuid:id>/invoices/', FamilyInvoiceListView.as_view(), name='family-invoices'),
    path('<uuid:id>/invoices/<uuid:invoice_id>/receipt/', InvoiceReceiptPdfView.as_view(), name='family-invoice-receipt'),
    path('<uuid:id>/export/', FamilyArchiveExportView.as_view(), name='family-export'),
]
