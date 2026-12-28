from django.conf import settings
from django.contrib import admin
from django.urls import path, include
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView, SpectacularRedocView
from apps.families.urls import invitation_urlpatterns
from apps.families.views import FamilyAnalyticsAiInsightsView, FamilyAnalyticsView, FamilyListCreateView
from apps.events.urls import event_rsvp_public_urlpatterns
from apps.genealogy.urls import network_urlpatterns
from apps.platform_admin.views import AdminAnalyticsAiInsightsView, AdminAnalyticsView, HealthCheckView

urlpatterns = [
    path('api/v1/health/', HealthCheckView.as_view(), name='api-health-check'),
    
    # OpenAPI 3 Documentation
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/schema/swagger-ui/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/schema/redoc/', SpectacularRedocView.as_view(url_name='schema'), name='redoc'),

    # API v1 Versioned Endpoints
    path('api/v1/auth/', include('apps.accounts.urls')),
    path('api/v1/families', FamilyListCreateView.as_view(), name='family-list-create-noslash'),
    path('api/v1/families/', include('apps.families.urls')),
    path('api/v1/families/', include('apps.genealogy.urls')),
    path('api/v1/families/', include('apps.heritage.urls')),
    path('api/v1/families/', include('apps.media_storage.urls')),
    path('api/v1/families/', include('apps.events.urls')),
    path('api/v1/families/', include('apps.memories.urls')),
    path('api/v1/families/', include('apps.notifications.urls')),
    path('api/v1/families/', include('apps.messaging.urls')),
    path('api/v1/families/', include('apps.guest_uploads.urls')),
    path('api/v1/guest-uploads/', include('apps.guest_uploads.urls')),
    path('api/v1/subscriptions/', include('apps.subscriptions.urls')),
    path('api/v1/families/', include('apps.subscriptions.urls')),
    path('api/v1/payments/', include('apps.payments.urls')),
    path('api/v1/families/', include('apps.payments.urls')),
    path('api/v1/support/', include('apps.support.urls')),
    path('api/v1/notifications/', include('apps.notifications.global_urls')),
    path('api/v1/verification/', include('apps.verification.urls')),
    path('api/v1/platform-admin/', include('apps.platform_admin.urls')),
    path('api/v1/admin/analytics/', AdminAnalyticsView.as_view(), name='admin-analytics-alias'),
    path('api/v1/admin/analytics/ai-insights/', AdminAnalyticsAiInsightsView.as_view(), name='admin-analytics-ai-insights-alias'),
    path('api/v1/workspaces/<str:slug>/analytics/', FamilyAnalyticsView.as_view(), name='workspace-analytics-alias'),
    path('api/v1/workspaces/<str:slug>/analytics/ai-insights/', FamilyAnalyticsAiInsightsView.as_view(), name='workspace-analytics-ai-insights-alias'),
    path('api/v1/network/', include(network_urlpatterns)),
    path('api/v1/invitations/', include(invitation_urlpatterns)),
    path('api/v1/event-rsvp/', include(event_rsvp_public_urlpatterns)),
]

if settings.DEBUG:
    urlpatterns = [path('admin/', admin.site.urls)] + urlpatterns
