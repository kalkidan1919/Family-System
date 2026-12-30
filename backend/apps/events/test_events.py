from datetime import timedelta
from django.utils import timezone
from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status

from apps.families.models import Family, FamilyRole, FamilyMembership
from apps.events.models import Event, EventGuest, EventGuestbookEntry

User = get_user_model()


class EventTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.owner_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.OWNER, defaults={'name': 'Family Owner'}
        )
        self.user = User.objects.create_user(
            email='event.host@kinkeep.com', password='Password123!', full_name='Event Host'
        )
        self.family = Family.objects.create(
            name='Bekele Event Family',
            slug='bekele-event-family',
            created_by=self.user
        )
        self.membership = FamilyMembership.objects.create(
            family=self.family,
            user=self.user,
            role=self.owner_role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

        # Foreign Family for Isolation Test
        self.other_user = User.objects.create_user(
            email='foreign.host@kinkeep.com', password='Password123!', full_name='Foreign Host'
        )
        self.other_family = Family.objects.create(
            name='Foreign Event Family',
            slug='foreign-event-family',
            created_by=self.other_user
        )
        self.other_membership = FamilyMembership.objects.create(
            family=self.other_family,
            user=self.other_user,
            role=self.owner_role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

        self.client.force_authenticate(user=self.user)

    def test_create_and_list_events(self):
        """Tests creating a family gathering and listing events."""
        url = f'/api/v1/families/{self.family.id}/events/'
        start_time = timezone.now() + timedelta(days=30)
        payload = {
            'title': "Dawit & Hana's 35th Wedding Anniversary",
            'title_amharic': 'የዳዊት እና የሐና 35ኛ የጋብቻ በዓል',
            'event_type': 'WEDDING',
            'start_datetime': start_time.isoformat(),
            'location_name': 'Skylight Hotel Grand Ballroom',
            'location_city': 'Addis Ababa',
            'description': 'Family dinner and oral storytelling celebration.',
            'enable_guest_uploads': True,
            'require_guest_upload_moderation': True
        }
        res = self.client.post(url, payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['data']['title'], payload['title'])

        # List events
        res_list = self.client.get(url)
        self.assertEqual(res_list.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_list.data['data']), 1)

    def test_event_guest_roster_and_rsvp(self):
        """Tests adding guests and updating RSVP status."""
        event = Event.objects.create(
            family=self.family,
            created_by=self.user,
            title='Family Reunion 2026',
            event_type=Event.EventType.REUNION,
            start_datetime=timezone.now() + timedelta(days=14)
        )

        # Add guest
        guest_url = f'/api/v1/families/{self.family.id}/events/{event.id}/guests/'
        payload = {
            'full_name': 'Kalkidan Bekele',
            'email': 'kalkidan@gmail.com',
            'party_size': 2,
            'dietary_notes': 'Strict fasting food (Tsom)'
        }
        res_guest = self.client.post(guest_url, payload, format='json')
        self.assertEqual(res_guest.status_code, status.HTTP_201_CREATED)
        guest_id = res_guest.data['data']['id']

        # Update RSVP
        rsvp_url = f'/api/v1/families/{self.family.id}/events/{event.id}/guests/{guest_id}/rsvp/'
        res_rsvp = self.client.patch(rsvp_url, {'rsvp_status': 'ATTENDING', 'party_size': 3}, format='json')
        self.assertEqual(res_rsvp.status_code, status.HTTP_200_OK)

        guest = EventGuest.objects.get(id=guest_id)
        self.assertEqual(guest.rsvp_status, EventGuest.RSVPStatus.ATTENDING)
        self.assertEqual(guest.party_size, 3)

    def test_guestbook_entries(self):
        """Tests leaving congratulations in the digital guestbook."""
        event = Event.objects.create(
            family=self.family,
            created_by=self.user,
            title='Graduation Celebration',
            event_type=Event.EventType.GRADUATION,
            start_datetime=timezone.now() + timedelta(days=5)
        )

        gb_url = f'/api/v1/families/{self.family.id}/events/{event.id}/guestbook/'
        res = self.client.post(gb_url, {
            'author_name': 'Uncle Berhanu',
            'message': 'Congratulations on this milestone! We are so proud of your dedication.'
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(EventGuestbookEntry.objects.filter(event=event).count(), 1)

    def test_cross_family_event_isolation(self):
        """Tests that a user in Family A cannot view or tamper with Family B events."""
        foreign_event = Event.objects.create(
            family=self.other_family,
            created_by=self.other_user,
            title='Private Foreign Gathering',
            start_datetime=timezone.now() + timedelta(days=10)
        )

        # Attempt to inspect foreign event
        url = f'/api/v1/families/{self.other_family.id}/events/{foreign_event.id}/'
        res = self.client.get(url)
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_past_date_rejected_and_ethiopian_date_computed(self):
        """Past event dates are rejected; future events auto-calculate Ethiopian date and host."""
        url = f'/api/v1/families/by-slug/{self.family.slug}/events/'
        past_dt = timezone.now() - timedelta(days=2)
        past_res = self.client.post(url, {
            'title': 'Past Gathering',
            'event_type': 'REUNION',
            'start_datetime': past_dt.isoformat(),
        }, format='json')
        self.assertEqual(past_res.status_code, status.HTTP_400_BAD_REQUEST)

        # 2026-09-11 is Meskerem 1, 2019 in Ethiopian calendar
        from datetime import datetime, timezone as dt_tz
        future_dt = datetime(2027, 9, 12, 10, 0, tzinfo=dt_tz.utc)
        ok_res = self.client.post(url, {
            'title': 'New Year Celebration',
            'event_type': 'HOLIDAY',
            'start_datetime': future_dt.isoformat(),
            'location_name': 'Skylight Hotel',
            'location_latitude': '8.989600',
            'location_longitude': '38.786700',
            'cover_image_url': f'/api/v1/families/by-slug/{self.family.slug}/events/cover/sample.jpg/',
        }, format='json')
        self.assertEqual(ok_res.status_code, status.HTTP_201_CREATED)
        data = ok_res.data['data']
        self.assertEqual(data['host']['email'], 'event.host@kinkeep.com')
        self.assertEqual(data['host_name'], 'Event Host')
        self.assertIn('መስከረም', data['ethiopian_date'])
        self.assertEqual(str(data['location_latitude']), '8.989600')

        # Detail & QR endpoints accept event slug
        slug_detail = self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/events/{data['slug']}/")
        self.assertEqual(slug_detail.status_code, status.HTTP_200_OK)
        qr_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family.slug}/events/{data['slug']}/qr-tokens/",
            {'label': 'Main QR'},
            format='json',
        )
        self.assertEqual(qr_res.status_code, status.HTTP_201_CREATED)
        self.assertIn('qr_token', qr_res.data['data'])

    def test_event_cover_upload_and_serve(self):
        """Event cover upload stores an image and serves it via the cover endpoint."""
        from django.core.files.uploadedfile import SimpleUploadedFile
        png_bytes = (
            b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01'
            b'\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\x0bIDATx\x9cc`\x00\x00\x00\x02\x00\x01'
            b'\xe2!\xbc3\x00\x00\x00\x00IEND\xaeB`\x82'
        )
        img = SimpleUploadedFile('cover.png', png_bytes, content_type='image/png')
        upload_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/events/cover/upload/',
            {'file': img},
            format='multipart',
        )
        self.assertEqual(upload_res.status_code, status.HTTP_201_CREATED)
        cover_url = upload_res.data['data']['url']
        serve_res = self.client.get(cover_url)
        self.assertEqual(serve_res.status_code, status.HTTP_200_OK)

    def test_event_memories_count_filter_and_dashboard_summary(self):
        """Synchronizes Events <-> Memories counts, ?event_id filter, and dashboard-summary."""
        from apps.memories.models import Memory

        ev = Event.objects.create(
            family=self.family,
            created_by=self.user,
            title='Meskel Family Gathering',
            event_type=Event.EventType.HOLIDAY,
            start_datetime=timezone.now() + timedelta(days=3),
        )
        Memory.objects.create(
            family=self.family,
            created_by=self.user,
            event=ev,
            title='Bonfire Photo',
            media_type=Memory.MediaType.IMAGE,
            status=Memory.MemoryStatus.PUBLISHED,
            moderation_status=Memory.ModerationStatus.APPROVED,
        )
        Memory.objects.create(
            family=self.family,
            created_by=self.user,
            title='Other Unlinked Photo',
            media_type=Memory.MediaType.IMAGE,
            status=Memory.MemoryStatus.PUBLISHED,
            moderation_status=Memory.ModerationStatus.APPROVED,
        )

        ev_res = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/events/{ev.slug}/')
        self.assertEqual(ev_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ev_res.data['data']['memories_count'], 1)

        filtered_by_slug = self.client.get(
            f'/api/v1/families/by-slug/{self.family.slug}/memories/?event={ev.slug}'
        )
        self.assertEqual(filtered_by_slug.status_code, status.HTTP_200_OK)
        self.assertEqual(len(filtered_by_slug.data['data']), 1)
        self.assertEqual(filtered_by_slug.data['data'][0]['title'], 'Bonfire Photo')

        sum_res = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/dashboard-summary')
        self.assertEqual(sum_res.status_code, status.HTTP_200_OK)
        self.assertEqual(sum_res.data['data']['memories_count'], 2)
        self.assertEqual(sum_res.data['data']['events_count'], 1)

    def test_location_search_prioritizes_ethiopia_and_falls_back_gracefully(self):
        """Venue search queries Nominatim with countrycodes=et and falls back to Ethiopian cities on timeout."""
        from unittest.mock import MagicMock, patch
        import requests

        self.client.force_authenticate(user=self.user)
        mock_resp = MagicMock()
        mock_resp.raise_for_status.return_value = None
        mock_resp.json.return_value = [
            {
                'place_id': 12345,
                'name': 'Skylight Hotel',
                'display_name': 'Skylight Hotel, Bole, Addis Ababa, Ethiopia',
                'lat': '8.9896',
                'lon': '38.7867',
                'address': {'city': 'Addis Ababa', 'country': 'Ethiopia'},
            }
        ]
        with patch('apps.events.views.requests.get', return_value=mock_resp) as mocked_get:
            res = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/events/locations/search/?q=Skylight')
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data['data'][0]['country'], 'Ethiopia')
            first_call_params = mocked_get.call_args_list[0].kwargs['params']
            self.assertEqual(first_call_params['countrycodes'], 'et')

        with patch('apps.events.views.requests.get', side_effect=requests.Timeout('timed out')):
            fallback_res = self.client.get(
                f'/api/v1/families/by-slug/{self.family.slug}/events/locations/search/?q=Debre%20Birhan'
            )
            self.assertEqual(fallback_res.status_code, status.HTTP_200_OK)
            self.assertEqual(fallback_res.data['data'][0]['city'], 'Debre Birhan')
            self.assertEqual(fallback_res.data['data'][0]['country'], 'Ethiopia')

    def test_host_email_invite_and_guest_accept_decline_flow(self):
        """Host invites guests by email, guests accept/decline via public link, host sees who is coming."""
        import re
        from unittest.mock import patch
        from apps.accounts.services import EmailDeliveryError
        from apps.notifications.models import Notification

        event = Event.objects.create(
            family=self.family,
            created_by=self.user,
            title='Family Reunion Feast',
            event_type='REUNION',
            start_datetime=timezone.now() + timedelta(days=10),
            location_name='Skylight Hotel',
            location_city='Addis Ababa',
        )

        # 1. Host sends email invitation to Guest A
        sent_emails = []

        def fake_deliver(to_email, subject, text_body, html_body):
            sent_emails.append((to_email, subject, text_body))

        with patch('apps.events.services._deliver_email', side_effect=fake_deliver):
            res_a = self.client.post(
                f'/api/v1/families/by-slug/{self.family.slug}/events/{event.id}/guests/',
                {
                    'full_name': 'Tigist Alemu',
                    'email': 'tigist@example.com',
                    'party_size': 2,
                    'send_invite': True,
                    'personal_message': 'Please join our reunion!',
                },
                format='json',
            )
        self.assertEqual(res_a.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_a.data['data']['rsvp_status'], 'PENDING')
        self.assertIsNotNone(res_a.data['data']['invitation_sent_at'])
        self.assertEqual(len(sent_emails), 1)
        m_a = re.search(r'/events/rsvp/([A-Za-z0-9_\-]+)', sent_emails[0][2])
        self.assertIsNotNone(m_a)
        token_a = m_a.group(1)

        # 2. Failed email delivery does not mark invitation_sent_at and returns clean 502
        with patch('apps.events.services._deliver_email', side_effect=EmailDeliveryError('Brevo unverified sender')):
            fail_res = self.client.post(
                f'/api/v1/families/by-slug/{self.family.slug}/events/{event.id}/guests/',
                {
                    'full_name': 'Dawit Bekele',
                    'email': 'dawit@example.com',
                    'send_invite': True,
                },
                format='json',
            )
        self.assertEqual(fail_res.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertIsNone(fail_res.data['data']['invitation_sent_at'])
        dawit_id = fail_res.data['data']['id']

        # Resending after delivery works
        with patch('apps.events.services._deliver_email', side_effect=fake_deliver):
            resend_res = self.client.post(
                f'/api/v1/families/by-slug/{self.family.slug}/events/{event.id}/guests/{dawit_id}/send-invite/',
                {},
                format='json',
            )
        self.assertEqual(resend_res.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(resend_res.data['data']['invitation_sent_at'])
        m_b = re.search(r'/events/rsvp/([A-Za-z0-9_\-]+)', sent_emails[1][2])
        self.assertIsNotNone(m_b)
        token_b = m_b.group(1)

        # 3. Guests (unauthenticated) inspect and respond Accept / Decline
        self.client.force_authenticate(user=None)
        inspect_a = self.client.get(f'/api/v1/event-rsvp/public/{token_a}/')
        self.assertEqual(inspect_a.status_code, status.HTTP_200_OK)
        self.assertEqual(inspect_a.data['data']['event']['title'], 'Family Reunion Feast')
        self.assertEqual(inspect_a.data['data']['guest']['full_name'], 'Tigist Alemu')

        accept_a = self.client.post(
            f'/api/v1/event-rsvp/public/{token_a}/respond/',
            {'rsvp_status': 'ATTENDING', 'party_size': 3, 'dietary_notes': 'Fasting food'},
            format='json',
        )
        self.assertEqual(accept_a.status_code, status.HTTP_200_OK)
        self.assertEqual(accept_a.data['data']['guest']['rsvp_status'], 'ATTENDING')

        decline_b = self.client.post(
            f'/api/v1/event-rsvp/public/{token_b}/respond/',
            {'rsvp_status': 'DECLINED', 'dietary_notes': 'Out of town'},
            format='json',
        )
        self.assertEqual(decline_b.status_code, status.HTTP_200_OK)
        self.assertEqual(decline_b.data['data']['guest']['rsvp_status'], 'DECLINED')

        # 4. Host sees who is coming and who is not, plus notifications
        self.client.force_authenticate(user=self.user)
        roster = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/events/{event.id}/guests/')
        self.assertEqual(roster.status_code, status.HTTP_200_OK)
        by_email = {g['email']: g for g in roster.data['data']}
        # Even if an unauthenticated guest tries to raise party_size, host-assigned party_size (2) is preserved
        self.assertEqual(by_email['tigist@example.com']['rsvp_status'], 'ATTENDING')
        self.assertEqual(by_email['tigist@example.com']['party_size'], 2)
        self.assertEqual(by_email['dawit@example.com']['rsvp_status'], 'DECLINED')

        ev_detail = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/events/{event.id}/')
        self.assertEqual(ev_detail.data['data']['attending_count'], 1)
        self.assertEqual(ev_detail.data['data']['declined_count'], 1)
        self.assertEqual(Notification.objects.filter(recipient=self.user, category=Notification.Category.EVENT).count(), 2)

    def test_event_invite_and_rsvp_dispatch_smsethiopia_notices(self):
        """Event guest invite sends SMSEthiopia check-email notice, and RSVP notifies host via SMSEthiopia."""
        import re
        from unittest.mock import patch, MagicMock
        from django.test import override_settings

        self.user.phone_number = '0911998877'
        self.user.save(update_fields=['phone_number'])

        event = Event.objects.create(
            family=self.family,
            created_by=self.user,
            title='Timket Celebration',
            event_type=Event.EventType.HOLIDAY,
            start_datetime=timezone.now() + timedelta(days=10),
        )

        sent_emails = []

        def fake_deliver(to_email, subject, text_body, html_body):
            sent_emails.append((to_email, subject, text_body, html_body))

        mock_resp = MagicMock()
        mock_resp.ok = True
        mock_resp.json.return_value = {"status": "success", "message": "Accepted Successfully"}

        with override_settings(SMSETHIOPIA_API_KEY='event-sms-key', SMSETHIOPIA_API_URL='https://smsethiopia.com/api/sms/send'):
            with patch('apps.events.services._deliver_email', side_effect=fake_deliver):
                with patch('apps.accounts.sms.requests.post', return_value=mock_resp) as mock_post:
                    res = self.client.post(
                        f'/api/v1/families/by-slug/{self.family.slug}/events/{event.id}/guests/',
                        {
                            'full_name': 'Hanna Tadesse',
                            'email': 'hanna@example.com',
                            'phone_number': '+251933445566',
                            'send_invite': True,
                        },
                        format='json',
                    )
                    self.assertEqual(res.status_code, status.HTTP_201_CREATED)
                    self.assertEqual(mock_post.call_count, 1)
                    self.assertEqual(mock_post.call_args[1]['json']['msisdn'], '251933445566')
                    self.assertIn('check your email', mock_post.call_args[1]['json']['text'])

                    m = re.search(r'/events/rsvp/([A-Za-z0-9_\-]+)', sent_emails[0][2])
                    self.assertIsNotNone(m)
                    rsvp_token = m.group(1)

                    self.client.force_authenticate(user=None)
                    rsp = self.client.post(
                        f'/api/v1/event-rsvp/public/{rsvp_token}/respond/',
                        {'rsvp_status': 'ATTENDING'},
                        format='json',
                    )
                    self.assertEqual(rsp.status_code, status.HTTP_200_OK)
                    self.assertEqual(mock_post.call_count, 2)
                    self.assertEqual(mock_post.call_args_list[1][1]['json']['msisdn'], '251911998877')
                    self.assertIn('Attending', mock_post.call_args_list[1][1]['json']['text'])

