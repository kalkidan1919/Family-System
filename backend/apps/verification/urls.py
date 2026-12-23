from django.urls import path
from apps.verification.views import (
    VerificationFileServeView,
    VerificationSubmissionDetailView,
    VerificationSubmissionListCreateView,
)

urlpatterns = [
    path('submissions/', VerificationSubmissionListCreateView.as_view(), name='verification-submissions'),
    path('submissions/<uuid:submission_id>/', VerificationSubmissionDetailView.as_view(), name='verification-submission-detail'),
    path(
        'submissions/<uuid:submission_id>/files/<uuid:file_id>/',
        VerificationFileServeView.as_view(),
        name='verification-file-serve',
    ),
]
