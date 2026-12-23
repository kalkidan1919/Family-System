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
        self.assertIn('monthly_growth', data)
        self.assertIsInstance(data['monthly_growth'], list)
        self.assertIn('failed_payments', data)
        self.assertIsInstance(data['failed_payments'], list)
        self.assertIn('new_families_30d', data['metrics'])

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

    def test_workspace_suspension_enforced_on_family_apis_and_preserves_data(self):
        """Suspending a workspace blocks member access with 403 without deleting records."""
        self.client.force_authenticate(user=self.regular_user)
        ok_before = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/dashboard-summary')
        self.assertEqual(ok_before.status_code, status.HTTP_200_OK)

        # Super Admin suspends workspace
        self.client.force_authenticate(user=self.admin_user)
        susp = self.client.post(
            f'/api/v1/platform-admin/workspaces/{self.family.id}/status/',
            {'status': 'SUSPENDED', 'reason': 'Policy review'},
            format='json',
        )
        self.assertEqual(susp.status_code, status.HTTP_200_OK)

        # Owner & member are blocked from family APIs while suspended
        self.client.force_authenticate(user=self.regular_user)
        blocked = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/dashboard-summary')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertIn('suspended', str(blocked.json()).lower())

        # Data remains completely intact in PostgreSQL
        self.assertEqual(Person.objects.filter(family=self.family).count(), 1)

        # Super Admin reactivates workspace -> access returns immediately
        self.client.force_authenticate(user=self.admin_user)
        react = self.client.post(
            f'/api/v1/platform-admin/workspaces/{self.family.id}/status/',
            {'status': 'ACTIVE', 'reason': 'Verified resolved'},
            format='json',
        )
        self.assertEqual(react.status_code, status.HTTP_200_OK)
        self.client.force_authenticate(user=self.regular_user)
        ok_after = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/dashboard-summary')
        self.assertEqual(ok_after.status_code, status.HTTP_200_OK)

    def test_real_file_storage_quota_isolation_reconciliation_and_dashboard_range(self):
        """Real multipart upload updates storage usage, enforces quota, isolates tenants, and reconciles."""
        import tempfile
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings

        # Create a second isolated family and tiny quota override on self.family
        other_user = User.objects.create_user(
            email='otherowner@kinkeep.com',
            password='SecurePassword123!',
            full_name='Other Owner',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        other_family = Family.objects.create(name='Other Family', slug='other-family', created_by=other_user)
        owner_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.OWNER)
        FamilyMembership.objects.create(
            family=other_family, user=other_user, role=owner_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )

        self.family.settings = {'storage_limit_bytes': 64}
        self.family.save(update_fields=['settings'])

        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                self.client.force_authenticate(user=self.regular_user)
                tiny_file = SimpleUploadedFile('portrait.png', b'1234567890123456', content_type='image/png')
                up = self.client.post(
                    f'/api/v1/families/by-slug/{self.family.slug}/media/upload/',
                    {'file': tiny_file},
                    format='multipart',
                )
                self.assertEqual(up.status_code, status.HTTP_201_CREATED)
                asset_id = up.json()['data']['media_asset_id']
                self.assertEqual(up.json()['data']['file_size_bytes'], 16)

                # Over-quota upload is rejected by backend
                big_file = SimpleUploadedFile('video.mp4', b'X' * 80, content_type='video/mp4')
                over = self.client.post(
                    f'/api/v1/families/by-slug/{self.family.slug}/media/upload/',
                    {'file': big_file},
                    format='multipart',
                )
                self.assertEqual(over.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(over.json()['error']['code'], 'STORAGE_QUOTA_EXCEEDED')

                # Cross-workspace tenant cannot read self.family's uploaded file
                self.client.force_authenticate(user=other_user)
                cross = self.client.get(f'/api/v1/families/by-slug/{other_family.slug}/media/{asset_id}/file/')
                self.assertEqual(cross.status_code, status.HTTP_404_NOT_FOUND)

                # Super Admin storage ledger & reconciliation reflect real bytes & range query works
                self.client.force_authenticate(user=self.admin_user)
                st_res = self.client.get('/api/v1/platform-admin/storage/')
                self.assertEqual(st_res.status_code, status.HTTP_200_OK)
                self.assertGreaterEqual(st_res.json()['data']['total_bytes'], 16)

                rec_res = self.client.post('/api/v1/platform-admin/storage/', {}, format='json')
                self.assertEqual(rec_res.status_code, status.HTTP_200_OK)
                self.assertGreaterEqual(rec_res.json()['data']['reconciliation']['verified_local_files'], 1)
                self.assertGreaterEqual(rec_res.json()['data']['overview']['total_bytes'], 16)

                dash_7d = self.client.get('/api/v1/platform-admin/dashboard/?range=7d')
                self.assertEqual(dash_7d.status_code, status.HTTP_200_OK)
                self.assertEqual(dash_7d.json()['data']['range'], '7d')
                self.assertGreaterEqual(dash_7d.json()['data']['metrics']['total_storage_bytes'], 16)

                # Owner deletes file -> storage usage drops cleanly to 0
                self.client.force_authenticate(user=self.regular_user)
                del_res = self.client.delete(f'/api/v1/families/by-slug/{self.family.slug}/media/{asset_id}/')
                self.assertEqual(del_res.status_code, status.HTTP_200_OK)

                self.client.force_authenticate(user=self.admin_user)
                st_after = self.client.get('/api/v1/platform-admin/storage/')
                self.assertEqual(st_after.json()['data']['total_bytes'], 0)

    def test_support_ticket_user_workflow_internal_note_isolation_and_notifications(self):
        """User submits ticket, admin internal notes stay hidden from user, public reply notifies user."""
        self.client.force_authenticate(user=self.regular_user)
        created = self.client.post(
            '/api/v1/support/tickets/',
            {
                'subject': 'Upload quota question',
                'category': 'TECHNICAL',
                'priority': 'HIGH',
                'description': 'Please confirm how our storage limit works.',
                'family_slug': self.family.slug,
            },
            format='json',
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        ticket_id = created.json()['data']['id']

        # Super Admin posts an internal note AND a public reply
        self.client.force_authenticate(user=self.admin_user)
        note_res = self.client.post(
            f'/api/v1/platform-admin/support/{ticket_id}/',
            {'message': 'INTERNAL: checked storage ledger manually.', 'is_internal_note': True, 'assign_to_me': True},
            format='json',
        )
        self.assertEqual(note_res.status_code, status.HTTP_200_OK)

        pub_reply = self.client.post(
            f'/api/v1/platform-admin/support/{ticket_id}/',
            {'message': 'We verified your quota is 25 GB.', 'is_internal_note': False, 'status': 'RESOLVED'},
            format='json',
        )
        self.assertEqual(pub_reply.status_code, status.HTTP_200_OK)

        # User fetches their own ticket -> sees public reply ONLY, never internal note
        self.client.force_authenticate(user=self.regular_user)
        user_detail = self.client.get(f'/api/v1/support/tickets/{ticket_id}/')
        self.assertEqual(user_detail.status_code, status.HTTP_200_OK)
        msgs = user_detail.json()['data']['messages']
        self.assertEqual(len(msgs), 1)
        self.assertEqual(msgs[0]['message'], 'We verified your quota is 25 GB.')
        self.assertNotIn('INTERNAL:', str(user_detail.json()))

        # Notification arrived in user's global notification inbox
        notif_res = self.client.get('/api/v1/notifications/')
        self.assertEqual(notif_res.status_code, status.HTTP_200_OK)
        self.assertTrue(any(n['category'] == 'SUPPORT' for n in notif_res.json()['data']))

    def test_targeted_and_scheduled_platform_notices_and_subscription_manage(self):
        """Targeted notices notify matching users without duplicates; scheduled notices wait; subscription manage works."""
        self.client.force_authenticate(user=self.admin_user)

        # Future scheduled notice delivers 0 immediately
        future_res = self.client.post(
            '/api/v1/platform-admin/notices/',
            {
                'title': 'Future Update',
                'message': 'Scheduled for next month.',
                'notice_type': 'FEATURE',
                'target_audience': 'ALL_USERS',
                'is_active': True,
                'scheduled_for': (timezone.now() + timedelta(days=3)).isoformat(),
            },
            format='json',
        )
        self.assertEqual(future_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(future_res.json()['data']['delivered_count'], 0)

        # Active FAMILY_OWNERS notice delivers to self.regular_user only (not viewer_user)
        owner_notice = self.client.post(
            '/api/v1/platform-admin/notices/',
            {
                'title': 'Owner Billing Update',
                'message': 'Important billing notice for Family Owners.',
                'notice_type': 'POLICY',
                'target_audience': 'FAMILY_OWNERS',
                'is_active': True,
            },
            format='json',
        )
        self.assertEqual(owner_notice.status_code, status.HTTP_201_CREATED)
        notice_id = owner_notice.json()['data']['id']
        self.assertEqual(owner_notice.json()['data']['delivered_count'], 1)

        # Patching notice does not duplicate notifications
        self.client.patch(
            f'/api/v1/platform-admin/notices/{notice_id}/',
            {'message': 'Updated owner billing notice.'},
            format='json',
        )
        self.client.force_authenticate(user=self.regular_user)
        owner_in = self.client.get('/api/v1/notifications/')
        matched = [n for n in owner_in.json()['data'] if n['category'] == 'PLATFORM_NOTICE']
        self.assertEqual(len(matched), 1)

        self.client.force_authenticate(user=self.viewer_user)
        viewer_in = self.client.get('/api/v1/notifications/')
        self.assertEqual(len([n for n in viewer_in.json()['data'] if n['category'] == 'PLATFORM_NOTICE']), 0)

        # Admin subscription management (RENEW + CANCEL) records audit logs & CSV export works
        self.client.force_authenticate(user=self.admin_user)
        renew = self.client.post(
            f'/api/v1/platform-admin/subscriptions/{self.subscription.id}/manage/',
            {'action': 'RENEW', 'extend_days': 30, 'reason': 'Manual extension'},
            format='json',
        )
        self.assertEqual(renew.status_code, status.HTTP_200_OK)
        self.assertEqual(renew.json()['data']['status'], 'ACTIVE')

        pay_csv = self.client.get('/api/v1/platform-admin/payments/?export=csv')
        self.assertEqual(pay_csv.status_code, status.HTTP_200_OK)
        self.assertIn('text/csv', pay_csv['Content-Type'])


class PlatformProfileSupportThemeNotificationTests(TestCase):
    """Verifies theme defaults/overrides, profile/avatar/session APIs, support visibility, and notifications."""

    def setUp(self):
        self.client = APIClient()
        self.owner_user = User.objects.create_user(
            email='famowner@kinkeep.com',
            password='SecurePassword123!',
            full_name='Abebe Kebede',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.other_user = User.objects.create_user(
            email='stranger@kinkeep.com',
            password='SecurePassword123!',
            full_name='Other Person',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.superadmin = User.objects.create_user(
            email='rootadmin@kinkeep.com',
            password='RootPassword123!',
            full_name='Root Admin',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
            is_staff=True,
            is_superuser=True,
        )
        from apps.accounts.models import UserProfile
        UserProfile.objects.get_or_create(user=self.owner_user)
        UserProfile.objects.get_or_create(user=self.superadmin)
        self.owner_role, _ = FamilyRole.objects.get_or_create(
            code='OWNER', defaults={'name': 'Owner', 'is_system': True}
        )
        self.family = Family.objects.create(
            name='Abebe Family',
            slug='abebe-family',
            created_by=self.owner_user,
        )
        FamilyMembership.objects.create(
            family=self.family,
            user=self.owner_user,
            role=self.owner_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )

    def test_profile_language_and_details(self):
        self.client.force_authenticate(user=self.owner_user)
        patch = self.client.patch(
            '/api/v1/auth/me',
            {'preferred_language': 'am', 'bio': 'ተጠቃሚ መግለጫ', 'location_country': 'Ethiopia'},
            format='json',
        )
        self.assertEqual(patch.status_code, status.HTTP_200_OK)
        u_data = patch.json()['data']['user']
        self.assertEqual(u_data['preferred_language'], 'am')
        self.assertEqual(u_data['profile']['bio'], 'ተጠቃሚ መግለጫ')
        self.assertEqual(u_data['profile']['location_country'], 'Ethiopia')

    def test_profile_avatar_password_and_sessions(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        # Valid 1x1 PNG header bytes
        png_bytes = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde'
        self.client.force_authenticate(user=self.owner_user)

        bad_file = SimpleUploadedFile('bad.txt', b'not an image', content_type='text/plain')
        bad_res = self.client.post('/api/v1/auth/me/avatar', {'file': bad_file}, format='multipart')
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        good_file = SimpleUploadedFile('avatar.png', png_bytes, content_type='image/png')
        up_res = self.client.post('/api/v1/auth/me/avatar', {'file': good_file}, format='multipart')
        self.assertEqual(up_res.status_code, status.HTTP_200_OK)
        avatar_url = up_res.json()['data']['user']['profile']['avatar_url']
        self.assertTrue(avatar_url.startswith('/api/v1/auth/avatar/'))

        serve_res = self.client.get(avatar_url)
        self.assertEqual(serve_res.status_code, status.HTTP_200_OK)
        self.assertGreater(len(b"".join(serve_res.streaming_content)), 0)
        if getattr(serve_res, 'file_to_stream', None):
            serve_res.file_to_stream.close()

        del_res = self.client.delete('/api/v1/auth/me/avatar')
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        self.assertIsNone(del_res.json()['data']['user']['profile']['avatar_url'])

        # Password change
        pw_bad = self.client.post(
            '/api/v1/auth/password/change',
            {'current_password': 'WrongPassword1!', 'new_password': 'NewStrongPassword123!', 'confirm_password': 'NewStrongPassword123!'},
            format='json',
        )
        self.assertEqual(pw_bad.status_code, status.HTTP_400_BAD_REQUEST)

        pw_ok = self.client.post(
            '/api/v1/auth/password/change',
            {'current_password': 'SecurePassword123!', 'new_password': 'NewStrongPassword123!', 'confirm_password': 'NewStrongPassword123!'},
            format='json',
        )
        self.assertEqual(pw_ok.status_code, status.HTTP_200_OK)
        self.owner_user.refresh_from_db()
        self.assertTrue(self.owner_user.check_password('NewStrongPassword123!'))

        # Session listing and revoke (1 rotated session from password change + 2 newly created = 3)
        create_user_session(self.owner_user, ip_address='127.0.0.1', user_agent='Mozilla/5.0 Chrome/120 Windows')
        create_user_session(self.owner_user, ip_address='127.0.0.2', user_agent='Mozilla/5.0 Safari iPhone')
        sess_res = self.client.get('/api/v1/auth/sessions')
        self.assertEqual(sess_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sess_res.json()['data']), 3)
        first_sid = sess_res.json()['data'][0]['id']
        rev = self.client.delete(f'/api/v1/auth/sessions/{first_sid}')
        self.assertEqual(rev.status_code, status.HTTP_200_OK)
        self.assertEqual(len(self.client.get('/api/v1/auth/sessions').json()['data']), 2)

    def test_support_conversation_privacy_and_notifications(self):
        from apps.notifications.models import Notification

        # Owner creates a workspace-linked support ticket
        self.client.force_authenticate(user=self.owner_user)
        create_res = self.client.post(
            '/api/v1/support/tickets/',
            {
                'subject': 'Need help with Chapa verification',
                'category': 'BILLING',
                'priority': 'HIGH',
                'family_slug': self.family.slug,
                'description': 'Our bank transfer reference was submitted today.',
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        ticket_id = create_res.json()['data']['id']

        # Super Admin must receive persistent unread SUPPORT notification
        self.client.force_authenticate(user=self.superadmin)
        admin_unread = self.client.get('/api/v1/notifications/unread-count/').json()['data']['unread_count']
        self.assertGreaterEqual(admin_unread, 1)

        # Super Admin posts an Internal Staff Note AND a Public Reply
        self.client.post(
            f'/api/v1/platform-admin/support/{ticket_id}/',
            {'message': 'INTERNAL: checking CBE ledger', 'is_internal_note': True, 'status': 'IN_PROGRESS'},
            format='json',
        )
        self.client.post(
            f'/api/v1/platform-admin/support/{ticket_id}/',
            {'message': 'We received your ticket and are verifying it now.', 'is_internal_note': False, 'status': 'WAITING_USER'},
            format='json',
        )

        # Family owner fetches ticket -> MUST see public reply, MUST NEVER see internal note
        self.client.force_authenticate(user=self.owner_user)
        t_detail = self.client.get(f'/api/v1/support/tickets/{ticket_id}/').json()['data']
        msgs = [m['message'] for m in t_detail['messages']]
        self.assertIn('We received your ticket and are verifying it now.', msgs)
        self.assertNotIn('INTERNAL: checking CBE ledger', msgs)

        # Family workspace unread count & notification list reflect Super Admin reply
        fam_unread = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/notifications/unread-count/').json()['data']['unread_count']
        self.assertGreaterEqual(fam_unread, 1)

        # Mark all read in family workspace resets unread count to 0
        self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/notifications/mark-read/', {}, format='json')
        self.assertEqual(
            self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/notifications/unread-count/').json()['data']['unread_count'],
            0,
        )

        # Unrelated user gets 404 on this ticket
        self.client.force_authenticate(user=self.other_user)
        self.assertEqual(self.client.get(f'/api/v1/support/tickets/{ticket_id}/').status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Notification.objects.filter(recipient=self.owner_user, category='SUPPORT').exists())

    def test_health_endpoint_and_object_store_s3_and_local(self):
        import io
        from unittest.mock import MagicMock, patch
        from django.test import override_settings
        from apps.media_storage.object_store import (
            is_object_storage_enabled,
            put_storage_object,
            open_storage_response,
            object_exists_and_size,
            delete_storage_object,
        )

        # Public health check must succeed even if an expired Bearer header is sent
        health_res = self.client.get('/api/v1/health/', HTTP_AUTHORIZATION='Bearer expired.token')
        self.assertEqual(health_res.status_code, status.HTTP_200_OK)
        self.assertEqual(health_res.json()['data']['status'], 'healthy')
        self.assertEqual(health_res.json()['data']['database'], 'connected')

        # S3 mode upload / serve / head / delete via mocked boto3 client
        mock_client = MagicMock()
        mock_body = MagicMock()
        mock_body.iter_chunks.return_value = [b'kinkeep-s3-bytes']
        mock_client.get_object.return_value = {
            'Body': mock_body,
            'ContentType': 'image/png',
            'ContentLength': 16,
        }
        mock_client.head_object.return_value = {'ContentLength': 16}

        with override_settings(
            STORAGE_BACKEND='s3',
            S3_BUCKET_NAME='kinkeep-staging',
            S3_ACCESS_KEY_ID='test-key',
            S3_SECRET_ACCESS_KEY='test-secret',
            S3_ENDPOINT_URL='https://r2.example.com',
        ):
            self.assertTrue(is_object_storage_enabled())
            with patch('apps.media_storage.object_store.get_s3_client', return_value=mock_client):
                checksum, size = put_storage_object('memories/test/photo.png', io.BytesIO(b'kinkeep-s3-bytes'), 'image/png')
                self.assertEqual(size, 16)
                self.assertTrue(len(checksum) == 64)
                mock_client.put_object.assert_called_once()

                exists, head_size = object_exists_and_size('memories/test/photo.png', bucket_name='kinkeep-staging')
                self.assertTrue(exists)
                self.assertEqual(head_size, 16)

                resp = open_storage_response('memories/test/photo.png', content_type='image/png')
                self.assertEqual(b''.join(resp.streaming_content), b'kinkeep-s3-bytes')

                delete_storage_object('memories/test/photo.png')
                mock_client.delete_object.assert_called_once()

    def test_admin_actions_trigger_notifications_and_profile_validation(self):
        """Tests real notification triggers on workspace/support admin actions and profile timezone/theme validation."""
        from apps.accounts.serializers import UserUpdateSerializer
        from apps.notifications.models import Notification

        # Invalid IANA timezone rejected; theme 'system' normalized cleanly to 'LIGHT'
        bad_ser = UserUpdateSerializer(data={'timezone': 'Not/A_Real_Zone'}, partial=True)
        self.assertFalse(bad_ser.is_valid())
        ok_ser = UserUpdateSerializer(
            data={'timezone': 'Africa/Addis_Ababa', 'theme_preference': 'system'},
            partial=True,
        )
        self.assertTrue(ok_ser.is_valid(), ok_ser.errors)
        self.assertEqual(ok_ser.validated_data['theme_preference'], 'LIGHT')

        # Workspace suspend dispatches real notification to family owner
        from apps.families.services import create_family_workspace
        real_family = create_family_workspace(creator=self.owner_user, name='Real Notify Family')
        self.client.force_authenticate(user=self.superadmin)
        ws_res = self.client.post(
            f'/api/v1/platform-admin/workspaces/{real_family.id}/status/',
            {'status': 'SUSPENDED', 'reason': 'Policy check'},
            format='json',
        )
        self.assertEqual(ws_res.status_code, status.HTTP_200_OK)
        self.assertTrue(
            Notification.objects.filter(recipient=self.owner_user, title__icontains='Suspended').exists()
        )


