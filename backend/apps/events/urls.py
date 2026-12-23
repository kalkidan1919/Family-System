from django.urls import path
from apps.events.views import (
    EventListView, EventDetailView, EventGuestListView,
    EventGuestRSVPView, EventGuestSendInviteView, EventGuestbookView,
    EventCoverUploadView, EventCoverServeView, EventLocationSearchView,
    PublicEventRsvpView, PublicEventRsvpRespondView,
)

urlpatterns = [
    # Slug-based routes (cover & location search before <str:event_id> catch-all)
    path('by-slug/<str:slug>/events/', EventListView.as_view(), name='slug-events-list'),
    path('by-slug/<str:slug>/events/cover/upload/', EventCoverUploadView.as_view(), name='slug-events-cover-upload'),
    path('by-slug/<str:slug>/events/cover/<str:filename>/', EventCoverServeView.as_view(), name='slug-events-cover-serve'),
    path('by-slug/<str:slug>/events/locations/search/', EventLocationSearchView.as_view(), name='slug-events-location-search'),
    path('by-slug/<str:slug>/events/<str:event_id>/', EventDetailView.as_view(), name='slug-events-detail'),
    path('by-slug/<str:slug>/events/<str:event_id>/guests/', EventGuestListView.as_view(), name='slug-events-guests'),
    path('by-slug/<str:slug>/events/<str:event_id>/guests/<uuid:guest_id>/rsvp/', EventGuestRSVPView.as_view(), name='slug-events-guest-rsvp'),
    path('by-slug/<str:slug>/events/<str:event_id>/guests/<uuid:guest_id>/send-invite/', EventGuestSendInviteView.as_view(), name='slug-events-guest-send-invite'),
    path('by-slug/<str:slug>/events/<str:event_id>/guestbook/', EventGuestbookView.as_view(), name='slug-events-guestbook'),

    # UUID-based routes
    path('<uuid:id>/events/', EventListView.as_view(), name='events-list'),
    path('<uuid:id>/events/cover/upload/', EventCoverUploadView.as_view(), name='events-cover-upload'),
    path('<uuid:id>/events/cover/<str:filename>/', EventCoverServeView.as_view(), name='events-cover-serve'),
    path('<uuid:id>/events/locations/search/', EventLocationSearchView.as_view(), name='events-location-search'),
    path('<uuid:id>/events/<str:event_id>/', EventDetailView.as_view(), name='events-detail'),
    path('<uuid:id>/events/<str:event_id>/guests/', EventGuestListView.as_view(), name='events-guests'),
    path('<uuid:id>/events/<str:event_id>/guests/<uuid:guest_id>/rsvp/', EventGuestRSVPView.as_view(), name='events-guest-rsvp'),
    path('<uuid:id>/events/<str:event_id>/guests/<uuid:guest_id>/send-invite/', EventGuestSendInviteView.as_view(), name='events-guest-send-invite'),
    path('<uuid:id>/events/<str:event_id>/guestbook/', EventGuestbookView.as_view(), name='events-guestbook'),
]

event_rsvp_public_urlpatterns = [
    path('public/<str:token>/', PublicEventRsvpView.as_view(), name='public-event-rsvp-inspect'),
    path('public/<str:token>/respond/', PublicEventRsvpRespondView.as_view(), name='public-event-rsvp-respond'),
]
