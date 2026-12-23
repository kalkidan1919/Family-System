from django.urls import path
from apps.verification.views import (
    AdminVerificationListView,
    AdminVerificationReviewView,
    VerificationFileServeView,
)

urlpatterns = [
    path('', AdminVerificationListView.as_view(), name='admin-verifications-list'),
    path('<uuid:submission_id>/review/', AdminVerificationReviewView.as_view(), name='admin-verifications-review'),
    path('<uuid:submission_id>/files/<uuid:file_id>/', VerificationFileServeView.as_view(), name='admin-verifications-file'),
]
