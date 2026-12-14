from django.urls import path
from apps.media_storage.views import (
    MediaAssetDetailView,
    MediaDirectUploadView,
    MediaFileServeView,
    MediaUploadIntentView,
)

urlpatterns = [
    path('by-slug/<str:slug>/media/upload-intent/', MediaUploadIntentView.as_view(), name='slug-media-upload-intent'),
    path('by-slug/<str:slug>/media/upload/', MediaDirectUploadView.as_view(), name='slug-media-upload'),
    path('by-slug/<str:slug>/media/<uuid:asset_id>/file/', MediaFileServeView.as_view(), name='slug-media-file'),
    path('by-slug/<str:slug>/media/<uuid:asset_id>/', MediaAssetDetailView.as_view(), name='slug-media-detail'),

    path('<uuid:id>/media/upload-intent/', MediaUploadIntentView.as_view(), name='media-upload-intent'),
    path('<uuid:id>/media/upload/', MediaDirectUploadView.as_view(), name='media-upload'),
    path('<uuid:id>/media/<uuid:asset_id>/file/', MediaFileServeView.as_view(), name='media-file'),
    path('<uuid:id>/media/<uuid:asset_id>/', MediaAssetDetailView.as_view(), name='media-detail'),
]
