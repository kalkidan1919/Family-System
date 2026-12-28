import json
from datetime import timedelta
from decimal import Decimal
from unittest.mock import MagicMock, patch

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.accounts.services import create_user_session
from apps.audit.models import AuditLog
from apps.events.models import Event, EventGuest
from apps.families.models import Family, FamilyMembership, FamilyRole
from apps.families.views import FamilyAnalyticsAiInsightsView
from apps.genealogy.models import (
    ParentChildRelationship,
    PartnerRelationship,
    PendingTreeChange,
    Person,
    RelationshipClaim,
)
from apps.heritage.models import Story
from apps.media_storage.models import MediaAsset
from apps.memories.models import Memory
from apps.payments.models import PaymentTransaction
from apps.platform_admin.views import AdminAnalyticsAiInsightsView
from apps.subscriptions.models import FamilySubscription, Plan


class DashboardAnalyticsAndAiInsightsTests(TestCase):
    def setUp(self):
        cache.clear()
        self.super_admin = User.objects.create_user(
            email='superanalytics@kinkeep.test',
            password='StrongPassword#123',
            full_name='Platform Admin',
            is_staff=True,
            is_superuser=True,
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.owner_a = User.objects.create_user(
            email='familya.owner@kinkeep.test',
            password='StrongPassword#123',
            full_name='Abebe Kebede',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.viewer_a = User.objects.create_user(
            email='familya.viewer@kinkeep.test',
            password='StrongPassword#123',
            full_name='Almaz Tadesse',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.owner_b = User.objects.create_user(
            email='familyb.owner@kinkeep.test',
            password='StrongPassword#123',
            full_name='Dawit Bekele',
            is_verified=True,
            status=User.AccountStatus.SUSPENDED,
        )

        self.owner_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.OWNER, defaults={'name': 'Owner', 'is_system': True}
        )
        self.viewer_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.VIEWER, defaults={'name': 'Viewer', 'is_system': True}
        )

        self.family_a = Family.objects.create(
            name='Kebede Lineage', slug='kebede-lineage', origin_city='Addis Ababa', created_by=self.owner_a
        )
        self.family_b = Family.objects.create(
            name='Bekele Private Space', slug='bekele-private-space', origin_city='Gondar', created_by=self.owner_b
        )

        FamilyMembership.objects.create(
            family=self.family_a, user=self.owner_a, role=self.owner_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )
        FamilyMembership.objects.create(
            family=self.family_a, user=self.viewer_a, role=self.viewer_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )
        FamilyMembership.objects.create(
            family=self.family_a,
            user=self.owner_b,
            role=self.viewer_role,
            status=FamilyMembership.MembershipStatus.LEFT,
        )
        FamilyMembership.objects.create(
            family=self.family_b, user=self.owner_b, role=self.owner_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )

        # Subscriptions & Payments
        self.plan = Plan.objects.create(
            name='Dynasty Legacy',
            slug='dynasty-legacy-test',
            price_etb=Decimal('950.00'),
            price_usd=Decimal('15.00'),
            billing_interval=Plan.BillingInterval.MONTHLY,
            storage_limit_bytes=20 * 1024 * 1024 * 1024,
        )
        FamilySubscription.objects.create(
            family=self.family_a,
            plan=self.plan,
            status=FamilySubscription.SubscriptionStatus.ACTIVE,
            current_period_end=timezone.now() + timedelta(days=30),
        )
        PaymentTransaction.objects.create(
            family=self.family_a,
            user=self.owner_a,
            plan=self.plan,
            provider=PaymentTransaction.PaymentProvider.CHAPA,
            amount=Decimal('950.00'),
            currency='ETB',
            reference='KK-ANALYTICS-OK-1',
            idempotency_key='idem-ok-1',
            status=PaymentTransaction.TransactionStatus.COMPLETED,
        )
        PaymentTransaction.objects.create(
            family=self.family_b,
            user=self.owner_b,
            plan=self.plan,
            provider=PaymentTransaction.PaymentProvider.CHAPA,
            amount=Decimal('15.00'),
            currency='USD',
            reference='KK-ANALYTICS-FAIL-1',
            idempotency_key='idem-fail-1',
            status=PaymentTransaction.TransactionStatus.FAILED,
        )

        # Genealogy, Stories, Memories & Events in Family A vs Family B
        p1 = Person.objects.create(
            family=self.family_a, first_name='Kebede', father_name='Tessema',
            amharic_name='ከበደ ተሰማ', generation_level=1, is_living=False, created_by=self.owner_a
        )
        p2 = Person.objects.create(
            family=self.family_a, first_name='Abebe', father_name='Kebede',
            generation_level=2, is_living=True, created_by=self.owner_a
        )
        p3 = Person.objects.create(
            family=self.family_a, first_name='Aster', father_name='Hailu',
            generation_level=2, is_living=True, created_by=self.owner_a
        )
        ParentChildRelationship.objects.create(family=self.family_a, parent=p1, child=p2)
        PartnerRelationship.objects.create(family=self.family_a, person1=p2, person2=p3)
        PendingTreeChange.objects.create(
            family=self.family_a, proposed_by=self.viewer_a, change_type=PendingTreeChange.ChangeType.ADD_PERSON,
            payload={'first_name': 'Proposed'}, status=PendingTreeChange.Status.PENDING
        )
        RelationshipClaim.objects.create(
            family=self.family_a, person_a=p2, person_b=p3, claim_kind=RelationshipClaim.ClaimKind.EXTENDED_CLAIM,
            proposed_by=self.viewer_a, status=RelationshipClaim.Status.PENDING
        )

        # Isolated Family B person & story (must NEVER appear in Family A analytics)
        Person.objects.create(
            family=self.family_b, first_name='SecretBetaPerson', generation_level=1, created_by=self.owner_b
        )
        Story.objects.create(
            family=self.family_b, author=self.owner_b, title='Secret Beta Story', content='Do not leak',
            status=Story.StoryStatus.PUBLISHED
        )

        Story.objects.create(
            family=self.family_a, author=self.owner_a, title='Roots Story', content='Family history text',
            audio_url='/api/v1/families/by-slug/kebede-lineage/memories/11111111-1111-1111-1111-111111111111/media/',
            status=Story.StoryStatus.PUBLISHED
        )
        asset_a = MediaAsset.objects.create(
            family=self.family_a, uploaded_by=self.owner_a, media_type=MediaAsset.MediaType.IMAGE,
            file_name='fam.png', mime_type='image/png', file_size_bytes=2048,
            storage_key=f'families/{self.family_a.id}/memories/fam.png',
        )
        Memory.objects.create(
            family=self.family_a, media_asset=asset_a, title='Addis Photo', media_type=Memory.MediaType.IMAGE,
            media_url='/api/v1/families/by-slug/kebede-lineage/memories/22222222-2222-2222-2222-222222222222/media/',
            created_by=self.owner_a, status=Memory.MemoryStatus.PUBLISHED,
        )
        ev_a = Event.objects.create(
            family=self.family_a, title='Meskel Gathering', start_datetime=timezone.now() + timedelta(days=5),
            created_by=self.owner_a
        )
        EventGuest.objects.create(event=ev_a, full_name='Guest 1', rsvp_status=EventGuest.RSVPStatus.ATTENDING)

        AuditLog.objects.create(
            actor=self.super_admin, actor_email=self.super_admin.email,
            action=AuditLog.ActionCategory.AUTH_LOGIN_SUCCESS, target_type='User', target_id=str(self.super_admin.id),
        )

    def tearDown(self):
        cache.clear()

    def _client(self, user: User) -> APIClient:
        c = APIClient()
        _, tok = create_user_session(user, ip_address='127.0.0.1', user_agent='analytics-test')
        c.credentials(HTTP_AUTHORIZATION=f'Bearer {tok}')
        return c

    def test_super_admin_analytics_real_db_aggregations_and_date_filters(self):
        # Family owner blocked (403)
        owner_client = self._client(self.owner_a)
        self.assertEqual(owner_client.get('/api/v1/platform-admin/analytics/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(owner_client.get('/api/v1/admin/analytics/').status_code, status.HTTP_403_FORBIDDEN)

        admin_client = self._client(self.super_admin)
        res = admin_client.get('/api/v1/platform-admin/analytics/?range=30d')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        m = res.data['data']['metrics']
        self.assertEqual(m['total_users'], 4)
        self.assertEqual(m['active_users'], 3)
        self.assertEqual(m['inactive_users'], 1)
        self.assertEqual(m['total_families'], 2)
        self.assertEqual(m['active_subscriptions'], 1)
        self.assertEqual(Decimal(m['revenue_etb']), Decimal('950.00'))
        self.assertEqual(Decimal(m['revenue_usd']), Decimal('0.00'))
        self.assertEqual(m['successful_payments_period'], 1)
        self.assertEqual(m['failed_payments_period'], 1)
        self.assertEqual(m['payment_success_rate_pct'], 50.0)
        self.assertTrue(any(p['slug'] == 'dynasty-legacy-test' and p['active_subscriptions'] == 1 for p in res.data['data']['plan_distribution']))

        # Date filters: today, 7d, 12m, custom, and invalid custom -> 400
        for r_opt in ('today', '7d', '90d', '1y', '12m', 'all'):
            r = admin_client.get(f'/api/v1/admin/analytics/?range={r_opt}')
            self.assertEqual(r.status_code, status.HTTP_200_OK, r_opt)

        today_str = timezone.now().date().isoformat()
        custom_ok = admin_client.get(f'/api/v1/platform-admin/analytics/?range=custom&date_from={today_str}&date_to={today_str}')
        self.assertEqual(custom_ok.status_code, status.HTTP_200_OK)
        custom_bad = admin_client.get('/api/v1/platform-admin/analytics/?range=custom&date_from=2026-12-30&date_to=2026-01-01')
        self.assertEqual(custom_bad.status_code, status.HTTP_400_BAD_REQUEST)

    def test_family_analytics_strict_tenant_isolation_and_genealogy_accuracy(self):
        # Family A member reads Family A analytics cleanly
        client_a = self._client(self.owner_a)
        res = client_a.get('/api/v1/families/by-slug/kebede-lineage/analytics?range=30d')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        m = res.data['data']['metrics']
        self.assertEqual(m['total_members'], 3)
        self.assertEqual(m['active_members'], 2)
        self.assertEqual(m['inactive_members'], 1)
        self.assertEqual(m['total_persons'], 3)
        self.assertEqual(m['living_persons'], 2)
        self.assertEqual(m['deceased_persons'], 1)
        self.assertEqual(m['confirmed_parent_child_edges'], 1)
        self.assertEqual(m['confirmed_partner_edges'], 1)
        self.assertEqual(m['pending_tree_proposals'], 1)
        self.assertEqual(m['unverified_relationship_claims'], 1)
        self.assertEqual(m['documented_generations'], 2)
        self.assertEqual(m['published_stories'], 1)
        self.assertEqual(m['stories_with_audio'], 1)
        self.assertEqual(m['published_memories'], 1)
        self.assertEqual(m['rsvp_attending'], 1)

        # Alias /api/v1/workspaces/<slug>/analytics/ also works
        alias_res = client_a.get('/api/v1/workspaces/kebede-lineage/analytics/')
        self.assertEqual(alias_res.status_code, status.HTTP_200_OK)

        # Cross-tenant isolation: Family A member CANNOT read Family B analytics or AI
        self.assertEqual(
            client_a.get('/api/v1/families/by-slug/bekele-private-space/analytics').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            client_a.post(
                '/api/v1/families/by-slug/bekele-private-space/analytics/ai-insights',
                {'question': 'Show me Family B members'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Super Admin CANNOT read private family workspace analytics
        admin_client = self._client(self.super_admin)
        self.assertEqual(
            admin_client.get('/api/v1/families/by-slug/kebede-lineage/analytics').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    @override_settings(AI_PROVIDER='', GEMINI_API_KEY='', OPENAI_API_KEY='')
    def test_ai_assistant_honest_503_when_unconfigured_and_throttle_present(self):
        self.assertEqual(AdminAnalyticsAiInsightsView.throttle_scope, 'ai_insights')
        self.assertEqual(FamilyAnalyticsAiInsightsView.throttle_scope, 'ai_insights')

        admin_client = self._client(self.super_admin)
        r = admin_client.post(
            '/api/v1/platform-admin/analytics/ai-insights/',
            {'question': 'What is our growth rate?', 'range': '30d'},
            format='json',
        )
        self.assertEqual(r.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(r.data['error']['code'], 'AI_PROVIDER_NOT_CONFIGURED')

        # Blank question rejected with 400
        r_bad = admin_client.post(
            '/api/v1/platform-admin/analytics/ai-insights/',
            {'question': '   ', 'range': '30d'},
            format='json',
        )
        self.assertEqual(r_bad.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(AI_PROVIDER='gemini', GEMINI_API_KEY='fake-gemini-key', GEMINI_MODEL='gemini-2.5-flash')
    def test_ai_assistant_scoped_context_pii_exclusion_history_caching_and_failure_handling(self):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            'candidates': [{'content': {'parts': [{'text': 'Verified revenue is 950.00 ETB with 1 active subscription.'}]}}]
        }

        admin_client = self._client(self.super_admin)
        with patch('apps.common.ai_insights.requests.post', return_value=mock_resp) as m_post:
            r1 = admin_client.post(
                '/api/v1/platform-admin/analytics/ai-insights/',
                {'question': 'Summarize revenue and active subscriptions', 'range': '30d'},
                format='json',
            )
            self.assertEqual(r1.status_code, status.HTTP_200_OK)
            self.assertIn('950.00 ETB', r1.data['data']['answer'])
            self.assertFalse(r1.data['data']['cached'])
            self.assertEqual(m_post.call_count, 1)

            # Second identical single-turn call hits cache without extra HTTP call
            r2 = admin_client.post(
                '/api/v1/platform-admin/analytics/ai-insights/',
                {'question': 'Summarize revenue and active subscriptions', 'range': '30d'},
                format='json',
            )
            self.assertEqual(r2.status_code, status.HTTP_200_OK)
            self.assertTrue(r2.data['data']['cached'])
            self.assertEqual(m_post.call_count, 1)

        # Family Workspace AI: verify zero PII / emails / Family B content sent in payload
        client_a = self._client(self.owner_a)
        with patch('apps.common.ai_insights.requests.post', return_value=mock_resp) as m_fam_post:
            rf = client_a.post(
                '/api/v1/families/by-slug/kebede-lineage/analytics/ai-insights',
                {
                    'question': 'How many confirmed relationships and pending reviews do we have?',
                    'range': '30d',
                    'history': [{'role': 'user', 'content': 'Tell me about our tree'}],
                },
                format='json',
            )
            self.assertEqual(rf.status_code, status.HTTP_200_OK)
            sent_payload = json.dumps(m_fam_post.call_args.kwargs['json'])
            self.assertNotIn('familya.owner@kinkeep.test', sent_payload)
            self.assertNotIn('SecretBetaPerson', sent_payload)
            self.assertNotIn('Do not leak', sent_payload)
            self.assertIn('Kebede Lineage', sent_payload)
            self.assertIn('confirmed_parent_child_edges', sent_payload)

        # Provider network failure returns clean 503 without breaking app
        import requests as req_lib
        with patch('apps.common.ai_insights.requests.post', side_effect=req_lib.Timeout('timed out')):
            r_err = client_a.post(
                '/api/v1/families/by-slug/kebede-lineage/analytics/ai-insights',
                {'question': 'Compare with previous period', 'range': '30d'},
                format='json',
            )
            self.assertEqual(r_err.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
            self.assertEqual(r_err.data['error']['code'], 'AI_PROVIDER_UNAVAILABLE')

        # 404 on primary model falls back cleanly to secondary Gemini model without leaking API key
        not_found_resp = MagicMock()
        not_found_resp.status_code = 404
        not_found_resp.json.return_value = {'error': {'status': 'NOT_FOUND', 'message': 'Model not found'}}

        ok_fallback_resp = MagicMock()
        ok_fallback_resp.status_code = 200
        ok_fallback_resp.json.return_value = {
            'candidates': [{'content': {'parts': [{'text': 'Fallback model succeeded with 3 persons recorded.'}]}}]
        }

        with (
            patch('apps.common.ai_insights._discover_gemini_models', return_value=[]),
            patch('apps.common.ai_insights.requests.post', side_effect=[not_found_resp, ok_fallback_resp]) as m_fb,
        ):
            r_fb = client_a.post(
                '/api/v1/families/by-slug/kebede-lineage/analytics/ai-insights',
                {'question': 'How many people are in our tree?', 'range': '30d'},
                format='json',
            )
            self.assertEqual(r_fb.status_code, status.HTTP_200_OK)
            self.assertIn('Fallback model succeeded', r_fb.data['data']['answer'])
            self.assertEqual(m_fb.call_count, 2)
