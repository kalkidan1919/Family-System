from datetime import timedelta
from decimal import Decimal
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import User, UserSession
from apps.accounts.services import authenticate_or_register_google_user, create_user_session
from apps.audit.models import AuditLog
from apps.families.models import Family, FamilyMembership, FamilyRole
from apps.genealogy.models import Person
from apps.payments.models import PaymentTransaction
from apps.platform_admin.models import PlatformNotice, PlatformSetting
from apps.subscriptions.models import FamilySubscription, Invoice, Plan
from apps.support.models import SupportTicket


class PlatformSuperAdminTests(TestCase):
    def setUp(self):
        # Regular Family Owner
        self.regular_user = User.objects.create_user(
            email='regular@kinkeep.com',
            password='SecurePassword123!',
            full_name='Regular Owner',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        # Family Admin (tenant admin ONLY, NOT platform staff)
        self.family_admin_user = User.objects.create_user(
            email='familyadmin@kinkeep.com',
            password='SecurePassword123!',
            full_name='Family Admin',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        # Ordinary viewer member
        self.viewer_user = User.objects.create_user(
            email='viewer@kinkeep.com',
            password='SecurePassword123!',
            full_name='Ordinary Member',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )

        self.family = Family.objects.create(
            name='Test Family',
            slug='test-family',
            created_by=self.regular_user,
        )
        owner_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.OWNER,
            defaults={'name': 'Family Owner', 'is_system': True},
        )
        admin_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.ADMIN,
            defaults={'name': 'Family Admin', 'is_system': True},
        )
        viewer_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.VIEWER,
            defaults={'name': 'Viewer', 'is_system': True},
        )
        FamilyMembership.objects.create(
            family=self.family, user=self.regular_user, role=owner_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )
        FamilyMembership.objects.create(
            family=self.family, user=self.family_admin_user, role=admin_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )
        FamilyMembership.objects.create(
            family=self.family, user=self.viewer_user, role=viewer_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )

        # Private person inside family tree (must NOT be exposed by workspace admin endpoints)
        Person.objects.create(
            family=self.family,
            first_name='PrivateAncestor',
            father_name='SecretLineage',
            created_by=self.regular_user,
        )

        # Staff-only admin (is_staff=True, is_superuser=False)
        self.staff_user = User.objects.create_user(
            email='staff@kinkeep.platform',
            password='StaffPassword123!',
            full_name='Platform Staff',
            is_staff=True,
            is_superuser=False,
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )

        # Root Superuser (is_staff=True, is_superuser=True, ACTIVE)
        self.admin_user = User.objects.create_superuser(
            email='admin@kinkeep.platform',
            password='AdminPassword123!',
            full_name='Super Admin',
        )

        # Subscription plan & subscription
        self.plan = Plan.objects.create(
            name='Family Roots',
            slug='family-roots',
            price_etb=Decimal('350.00'),
            price_usd=Decimal('5.00'),
            storage_limit_bytes=25 * 1024 * 1024 * 1024,
            member_limit=25,
            is_active=True,
        )
        self.subscription = FamilySubscription.objects.create(
            family=self.family,
            plan=self.plan,
            status=FamilySubscription.SubscriptionStatus.PAST_DUE,
            currency=FamilySubscription.Currency.ETB,
            current_period_end=timezone.now() + timedelta(days=15),
        )

        # Payment transactions
        self.pending_tx = PaymentTransaction.objects.create(
            family=self.family,
            user=self.regular_user,
            subscription=self.subscription,
            provider=PaymentTransaction.PaymentProvider.TELEBIRR,
            reference='KK-TX-PENDING01',
            provider_tx_id='TB-EXT-9988',
            amount=Decimal('350.00'),
            currency='ETB',
            status=PaymentTransaction.TransactionStatus.PENDING,
            idempotency_key='idemp-pending-01',
        )
        self.completed_tx = PaymentTransaction.objects.create(
            family=self.family,
            user=self.regular_user,
            subscription=self.subscription,
            provider=PaymentTransaction.PaymentProvider.CHAPA,
            reference='KK-TX-DONE01',
            provider_tx_id='CH-EXT-1122',
            amount=Decimal('350.00'),
            currency='ETB',
            status=PaymentTransaction.TransactionStatus.COMPLETED,
            idempotency_key='idemp-done-01',
            completed_at=timezone.now(),
        )

        # Support ticket
        self.ticket = SupportTicket.objects.create(
            ticket_number='TCK-1001',
            user=self.regular_user,
            family=self.family,
            subject='Telebirr payment pending confirmation',
            category=SupportTicket.Category.BILLING,
            priority=SupportTicket.Priority.URGENT,
            status=SupportTicket.Status.OPEN,
            description='Need manual check for KK-TX-PENDING01',
        )

        self.client = APIClient()

    def test_family_roles_and_anonymous_cannot_access_platform_admin(self):
        """Family Owners, Family Admins, ordinary members, and unauthenticated callers receive 401/403."""
        endpoints = [
            '/api/v1/platform-admin/dashboard/',
            '/api/v1/platform-admin/users/',
            '/api/v1/platform-admin/workspaces/',
            '/api/v1/platform-admin/subscriptions/',
            '/api/v1/platform-admin/plans/',
            '/api/v1/platform-admin/payments/',
            '/api/v1/platform-admin/notices/',
            '/api/v1/platform-admin/audit-logs/',
            '/api/v1/platform-admin/support/',
            '/api/v1/platform-admin/settings/',
        ]

        # Anonymous
        for ep in endpoints:
            res = self.client.get(ep)
            self.assertIn(res.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))

        # Family Owner, Family Admin, Viewer
        for non_admin in (self.regular_user, self.family_admin_user, self.viewer_user):
            self.client.force_authenticate(user=non_admin)
            for ep in endpoints:
                res = self.client.get(ep)
                self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN, msg=f"{non_admin.email} reached {ep}")

    def test_suspended_staff_cannot_access_platform_admin(self):
        """Suspended staff accounts lose platform admin access immediately."""
        self.staff_user.status = User.AccountStatus.SUSPENDED
        self.staff_user.save(update_fields=['status'])
        self.client.force_authenticate(user=self.staff_user)
        res = self.client.get('/api/v1/platform-admin/dashboard/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_platform_admin_dashboard_returns_real_metrics_without_mock_fallbacks(self):
        self.client.force_authenticate(user=self.admin_user)
        res = self.client.get('/api/v1/platform-admin/dashboard/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        data = res.json()['data']
        self.assertEqual(data['metrics']['total_families'], 1)
        self.assertEqual(data['metrics']['past_due_subscriptions'], 1)
        self.assertEqual(data['metrics']['pending_payments_count'], 1)
        self.assertEqual(data['metrics']['open_tickets'], 1)
        self.assertEqual(Decimal(data['metrics']['revenue_etb']), Decimal('350.00'))
        self.assertTrue(data['system_health']['database_connected'])

    def test_admin_suspend_and_activate_user_revokes_sessions_and_audits(self):
        create_user_session(self.regular_user)
        self.assertTrue(UserSession.objects.filter(user=self.regular_user, is_revoked=False).exists())

        self.client.force_authenticate(user=self.admin_user)
        res = self.client.post(
            f'/api/v1/platform-admin/users/{self.regular_user.id}/suspend/',
            {'reason': 'Violation of Terms'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        self.regular_user.refresh_from_db()
        self.assertEqual(self.regular_user.status, User.AccountStatus.SUSPENDED)
        self.assertFalse(UserSession.objects.filter(user=self.regular_user, is_revoked=False).exists())

        res_act = self.client.post(
            f'/api/v1/platform-admin/users/{self.regular_user.id}/activate/',
            {'reason': 'Reviewed and cleared'},
            format='json',
        )
        self.assertEqual(res_act.status_code, status.HTTP_200_OK)
        self.regular_user.refresh_from_db()
        self.assertEqual(self.regular_user.status, User.AccountStatus.ACTIVE)

        self.assertTrue(AuditLog.objects.filter(target_id=str(self.regular_user.id), action=AuditLog.ActionCategory.USER_SUSPEND).exists())
        self.assertTrue(AuditLog.objects.filter(target_id=str(self.regular_user.id), action=AuditLog.ActionCategory.USER_ACTIVATE).exists())

    def test_role_update_requires_root_superuser_and_audits(self):
        # Non-superuser staff cannot grant platform staff access
        self.client.force_authenticate(user=self.staff_user)
        forbidden = self.client.post(
            f'/api/v1/platform-admin/users/{self.viewer_user.id}/role/',
            {'is_staff': True, 'reason': 'Trying to escalate'},
            format='json',
        )
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        # Root superuser can grant and revoke staff access with audit log
        self.client.force_authenticate(user=self.admin_user)
        ok = self.client.post(
            f'/api/v1/platform-admin/users/{self.viewer_user.id}/role/',
            {'is_staff': True, 'reason': 'Appointed support specialist'},
            format='json',
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.viewer_user.refresh_from_db()
        self.assertTrue(self.viewer_user.is_staff)
        self.assertTrue(AuditLog.objects.filter(target_type='UserRole', target_id=str(self.viewer_user.id)).exists())

    def test_registration_restriction_blocks_new_signups_but_preserves_existing_logins(self):
        self.client.force_authenticate(user=self.admin_user)
        res = self.client.post(
            '/api/v1/platform-admin/settings/',
            {
                'key': 'general_operations',
                'value': {
                    'maintenance_mode': False,
                    'allow_registrations': False,
                    'default_storage_quota_gb': 5,
                    'session_timeout_hours': 24,
                },
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=None)

        # Normal registration blocked
        reg = self.client.post(
            '/api/v1/auth/register',
            {
                'email': 'brandnew@kinkeep.com',
                'full_name': 'Brand New',
                'password': 'StrongPassword123!',
                'confirm_password': 'StrongPassword123!',
            },
            format='json',
        )
        self.assertEqual(reg.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(reg.json()['error']['code'], 'REGISTRATION_DISABLED')

        # Google register URL blocked when mode=register
        g_url = self.client.get('/api/v1/auth/google/url?mode=register')
        self.assertEqual(g_url.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(g_url.json()['error']['code'], 'REGISTRATION_DISABLED')

        # New Google user account creation blocked
        with self.assertRaises(Exception) as ctx:
            authenticate_or_register_google_user({'email': 'newgoogle@kinkeep.com', 'name': 'New Google'})
        self.assertEqual(getattr(ctx.exception, 'code', None), 'REGISTRATION_DISABLED')

        # Existing Google user still logs in seamlessly
        user, _, _, is_new = authenticate_or_register_google_user({'email': self.regular_user.email, 'name': 'Regular Owner'})
        self.assertEqual(user.id, self.regular_user.id)
        self.assertFalse(is_new)

        # Existing user normal login still works
        login = self.client.post(
            '/api/v1/auth/login',
            {'email': self.regular_user.email, 'password': 'SecurePassword123!'},
            format='json',
        )
        self.assertEqual(login.status_code, status.HTTP_200_OK)

    def test_maintenance_mode_blocks_ordinary_users_but_allows_super_admin_to_recover(self):
        self.client.force_authenticate(user=self.admin_user)
        enable_res = self.client.post(
            '/api/v1/platform-admin/settings/',
            {
                'key': 'general_operations',
                'value': {
                    'maintenance_mode': True,
                    'maintenance_message': 'Scheduled database upgrade in progress.',
                    'allow_registrations': True,
                    'default_storage_quota_gb': 5,
                    'session_timeout_hours': 24,
                },
            },
            format='json',
        )
        self.assertEqual(enable_res.status_code, status.HTTP_200_OK)

        # Public status reports maintenance mode
        pub = self.client.get('/api/v1/platform-admin/status/')
        self.assertEqual(pub.status_code, status.HTTP_200_OK)
        self.assertTrue(pub.json()['data']['maintenance_mode'])

        # Ordinary user JWT blocked on ordinary workspace endpoint with 503 MAINTENANCE_MODE
        _, user_access = create_user_session(self.regular_user)
        user_client = APIClient()
        user_client.credentials(HTTP_AUTHORIZATION=f'Bearer {user_access}')
        blocked = user_client.get('/api/v1/families/')
        self.assertEqual(blocked.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(blocked.json()['error']['code'], 'MAINTENANCE_MODE')

        # Super Admin login still works during maintenance mode
        anon = APIClient()
        admin_login = anon.post(
            '/api/v1/auth/login',
            {'email': self.admin_user.email, 'password': 'AdminPassword123!'},
            format='json',
        )
        self.assertEqual(admin_login.status_code, status.HTTP_200_OK)
        admin_access = admin_login.json()['data']['access_token']

        # Super Admin can view platform-admin and disable maintenance mode
        admin_client = APIClient()
        admin_client.credentials(HTTP_AUTHORIZATION=f'Bearer {admin_access}')
        disable_res = admin_client.post(
            '/api/v1/platform-admin/settings/',
            {
                'key': 'general_operations',
                'value': {
                    'maintenance_mode': False,
                    'allow_registrations': True,
                    'default_storage_quota_gb': 5,
                    'session_timeout_hours': 24,
                },
            },
            format='json',
        )
        self.assertEqual(disable_res.status_code, status.HTTP_200_OK)

        # Ordinary user regains access immediately
        restored = user_client.get('/api/v1/families/')
        self.assertEqual(restored.status_code, status.HTTP_200_OK)

    def test_workspace_privacy_boundary_excludes_private_genealogy_and_media(self):
        self.client.force_authenticate(user=self.admin_user)
        res = self.client.get(f'/api/v1/platform-admin/workspaces/{self.family.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        data = res.json()['data']
        self.assertEqual(data['owner_email'], self.regular_user.email)
        self.assertEqual(data['member_count'], 3)
        self.assertNotIn('PrivateAncestor', str(data))
        self.assertNotIn('persons', data)
        self.assertNotIn('stories', data)

    def test_subscriptions_and_plans_management(self):
        self.client.force_authenticate(user=self.admin_user)

        # Filter subscriptions by status
        sub_res = self.client.get('/api/v1/platform-admin/subscriptions/?status=PAST_DUE')
        self.assertEqual(sub_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sub_res.json()['data']), 1)
        self.assertEqual(sub_res.json()['summary']['past_due'], 1)

        # Create & update plan
        create_res = self.client.post(
            '/api/v1/platform-admin/plans/',
            {
                'name': 'Diaspora Gold',
                'slug': 'diaspora-gold',
                'price_etb': '990.00',
                'price_usd': '15.00',
                'billing_interval': 'MONTHLY',
                'storage_limit_bytes': 107374182400,
                'member_limit': 150,
                'is_active': True,
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        plan_id = create_res.json()['data']['id']

        patch_res = self.client.patch(
            f'/api/v1/platform-admin/plans/{plan_id}/',
            {'price_etb': '1050.00', 'is_active': False},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(patch_res.json()['data']['price_etb']), Decimal('1050.00'))

        # Negative price rejected
        bad_res = self.client.patch(
            f'/api/v1/platform-admin/plans/{plan_id}/',
            {'price_usd': '-5.00'},
            format='json',
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_payment_reconciliation_safety_and_duplicate_protection(self):
        self.client.force_authenticate(user=self.admin_user)
        initial_tx_count = PaymentTransaction.objects.count()
        initial_sub_count = FamilySubscription.objects.count()
        initial_inv_count = Invoice.objects.count()

        # Missing evidence rejected
        no_ev = self.client.post(
            f'/api/v1/platform-admin/payments/{self.pending_tx.id}/reconcile/',
            {'target_status': 'COMPLETED', 'reason': 'Verified', 'verification_reference': ''},
            format='json',
        )
        self.assertEqual(no_ev.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid reconciliation succeeds without creating duplicate payments/subscriptions/invoices
        ok = self.client.post(
            f'/api/v1/platform-admin/payments/{self.pending_tx.id}/reconcile/',
            {
                'target_status': 'COMPLETED',
                'reason': 'Confirmed Telebirr receipt screenshot and settlement log',
                'verification_reference': 'TB-SETTLE-4455',
            },
            format='json',
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.pending_tx.refresh_from_db()
        self.assertEqual(self.pending_tx.status, PaymentTransaction.TransactionStatus.COMPLETED)
        # Original provider_tx_id preserved
        self.assertEqual(self.pending_tx.provider_tx_id, 'TB-EXT-9988')
        self.assertEqual(PaymentTransaction.objects.count(), initial_tx_count)
        self.assertEqual(FamilySubscription.objects.count(), initial_sub_count)
        self.assertEqual(Invoice.objects.count(), initial_inv_count)

        # Duplicate completion blocked (409)
        dup = self.client.post(
            f'/api/v1/platform-admin/payments/{self.pending_tx.id}/reconcile/',
            {
                'target_status': 'COMPLETED',
                'reason': 'Double processing test',
                'verification_reference': 'TB-SETTLE-4455',
            },
            format='json',
        )
        self.assertEqual(dup.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(dup.json()['error']['code'], 'DUPLICATE_PAYMENT_RECONCILIATION')

        # Already completed payment cannot be reconciled again
        dup_existing = self.client.post(
            f'/api/v1/platform-admin/payments/{self.completed_tx.id}/reconcile/',
            {
                'target_status': 'FAILED',
                'reason': 'Attempt altering completed ledger',
                'verification_reference': 'REF-00',
            },
            format='json',
        )
        self.assertEqual(dup_existing.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditLog.ActionCategory.PAYMENT_RECONCILED,
                target_id=str(self.pending_tx.id),
            ).exists()
        )

    def test_platform_notices_and_support_and_audit_csv(self):
        self.client.force_authenticate(user=self.admin_user)

        # Create notice & verify public status shows active notices only
        n_res = self.client.post(
            '/api/v1/platform-admin/notices/',
            {
                'title': 'Telebirr Maintenance Window',
                'message': 'Brief Telebirr scheduled check at 02:00 UTC.',
                'notice_type': 'MAINTENANCE',
                'is_active': True,
            },
            format='json',
        )
        self.assertEqual(n_res.status_code, status.HTTP_201_CREATED)
        notice_id = n_res.json()['data']['id']

        pub = self.client.get('/api/v1/platform-admin/status/')
        self.assertEqual(len(pub.json()['data']['active_notices']), 1)

        # Deactivate notice
        self.client.patch(f'/api/v1/platform-admin/notices/{notice_id}/', {'is_active': False}, format='json')
        pub2 = self.client.get('/api/v1/platform-admin/status/')
        self.assertEqual(len(pub2.json()['data']['active_notices']), 0)

        # Support ticket reply & resolution creates audit log
        t_res = self.client.post(
            f'/api/v1/platform-admin/support/{self.ticket.id}/',
            {'message': 'Verified settlement and resolved.', 'status': 'RESOLVED'},
            format='json',
        )
        self.assertEqual(t_res.status_code, status.HTTP_200_OK)
        self.ticket.refresh_from_db()
        self.assertEqual(self.ticket.status, SupportTicket.Status.RESOLVED)
        self.assertTrue(AuditLog.objects.filter(action=AuditLog.ActionCategory.SUPPORT_RESOLVED).exists())

        # Audit CSV export
        csv_res = self.client.get('/api/v1/platform-admin/audit-logs/?export=csv')
        self.assertEqual(csv_res.status_code, status.HTTP_200_OK)
        self.assertIn('text/csv', csv_res['Content-Type'])
        self.assertIn('SUPPORT_RESOLVED', csv_res.content.decode('utf-8'))
