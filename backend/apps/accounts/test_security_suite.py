import io
import struct
import time
from types import SimpleNamespace
import uuid
import zlib
from decimal import Decimal
from unittest.mock import patch

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import User, UserSession
from apps.accounts.services import (
    build_totp_provisioning_uri,
    create_user_session,
    generate_totp_secret,
    verify_totp_code,
)
from apps.audit.models import AuditLog
from apps.audit.services import extract_valid_client_ip
from apps.events.models import Event, EventGuest
from apps.families.models import Family, FamilyMembership, FamilyRole
from apps.genealogy.models import Person
from apps.guest_uploads.models import EventQRToken
from apps.media_storage.models import MediaAsset
from apps.media_storage.object_store import sign_media_url
from apps.memories.models import Memory
from apps.payments.models import PaymentTransaction
from apps.platform_admin.models import PlatformNotice
from apps.subscriptions.models import FamilySubscription, Plan


def _make_minimal_png_bytes() -> bytes:
    """Builds a valid minimal 1x1 RGB PNG binary for upload tests."""
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack('!I', len(data)) + tag + data + struct.pack('!I', crc)

    ihdr = struct.pack('!IIBBBBB', 1, 1, 8, 2, 0, 0, 0)
    idat = zlib.compress(b'\x00\xFF\x00\x00')
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b'')


def _compute_totp_code(secret: str, at_time: int | None = None) -> str:
    import base64
    import hashlib
    import hmac

    padded = secret.strip().upper()
    padded += '=' * ((8 - len(padded) % 8) % 8)
    key = base64.b32decode(padded)
    counter = int((at_time or time.time()) // 30)
    msg = struct.pack('>Q', counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (struct.unpack('>I', digest[offset:offset + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f'{code_int:06d}'


class KinKeepSecurityHardeningSuite(TestCase):
    """
    Automated security verification suite aligned with OWASP ASVS / OWASP API Top 10.
    Covers authentication, brute-force lockout, TOTP 2FA, tenant isolation, media authorization,
    upload validation, CSRF origin checks, payment integrity, RBAC boundaries, and secret hygiene.
    """

    def setUp(self):
        cache.clear()
        self.owner_a = User.objects.create_user(
            email='ownera@kinkeep.test',
            password='StrongPassword#123',
            full_name='Owner Alpha',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.viewer_a = User.objects.create_user(
            email='viewera@kinkeep.test',
            password='StrongPassword#123',
            full_name='Viewer Alpha',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.owner_b = User.objects.create_user(
            email='ownerb@kinkeep.test',
            password='StrongPassword#123',
            full_name='Owner Beta',
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.staff_admin = User.objects.create_user(
            email='staffadmin@kinkeep.test',
            password='StrongPassword#123',
            full_name='Staff Moderator',
            is_staff=True,
            is_superuser=False,
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.root_admin = User.objects.create_user(
            email='rootadmin@kinkeep.test',
            password='StrongPassword#123',
            full_name='Root Admin',
            is_staff=True,
            is_superuser=True,
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )

        self.owner_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.OWNER,
            defaults={'name': 'Family Owner', 'is_system': True},
        )
        self.viewer_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.VIEWER,
            defaults={'name': 'Viewer', 'is_system': True},
        )

        self.family_a = Family.objects.create(
            name='Alpha Family',
            slug='alpha-family',
            created_by=self.owner_a,
        )
        self.family_b = Family.objects.create(
            name='Beta Family',
            slug='beta-family',
            created_by=self.owner_b,
        )

        FamilyMembership.objects.create(
            family=self.family_a,
            user=self.owner_a,
            role=self.owner_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )
        FamilyMembership.objects.create(
            family=self.family_a,
            user=self.viewer_a,
            role=self.viewer_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )
        FamilyMembership.objects.create(
            family=self.family_b,
            user=self.owner_b,
            role=self.owner_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )

        self.person_b = Person.objects.create(
            family=self.family_b,
            first_name='PrivateBetaAncestor',
            father_name='PrivateLineage',
            created_by=self.owner_b,
        )
        self.beta_filename = f'{uuid.uuid4()}.png'
        self.asset_b = MediaAsset.objects.create(
            family=self.family_b,
            uploaded_by=self.owner_b,
            media_type=MediaAsset.MediaType.IMAGE,
            file_name=self.beta_filename,
            mime_type='image/png',
            file_size_bytes=120,
            storage_key=f'families/{self.family_b.id}/memories/{self.beta_filename}',
            processing_status=MediaAsset.ProcessingStatus.READY,
        )
        self.memory_b = Memory.objects.create(
            family=self.family_b,
            media_asset=self.asset_b,
            title='Beta Private Memory',
            media_type=Memory.MediaType.IMAGE,
            media_url=f'/api/v1/families/{self.family_b.id}/memories/media/{self.beta_filename}/',
            created_by=self.owner_b,
            status=Memory.MemoryStatus.PUBLISHED,
            moderation_status=Memory.ModerationStatus.APPROVED,
        )
        self.event_b = Event.objects.create(
            family=self.family_b,
            title='Beta Family Reunion',
            start_datetime=timezone.now(),
            created_by=self.owner_b,
        )

    def tearDown(self):
        cache.clear()

    def _auth_client(self, user: User) -> APIClient:
        client = APIClient()
        _, access_token = create_user_session(user, ip_address='127.0.0.1', user_agent='pytest')
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        return client

    def test_01_unauthenticated_blocked_from_private_family_and_media(self):
        anon = APIClient()
        urls = [
            f'/api/v1/families/{self.family_a.id}',
            f'/api/v1/families/{self.family_b.id}/persons/',
            f'/api/v1/families/{self.family_b.id}/memories/',
            f'/api/v1/families/{self.family_b.id}/memories/media/{self.beta_filename}/',
            f'/api/v1/families/{self.family_b.id}/media/{self.asset_b.id}/file/',
            '/api/v1/platform-admin/dashboard/',
        ]
        for url in urls:
            res = anon.get(url)
            self.assertIn(res.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN), url)

    def test_02_tenant_isolation_cross_family_reads_writes_and_media_blocked(self):
        client_a = self._auth_client(self.owner_a)

        # Family A cannot inspect Family B workspace, tree, memories, or download Family B media
        for url in [
            f'/api/v1/families/{self.family_b.id}',
            f'/api/v1/families/{self.family_b.id}/persons/',
            f'/api/v1/families/{self.family_b.id}/memories/{self.memory_b.id}/',
            f'/api/v1/families/{self.family_b.id}/memories/media/{self.beta_filename}/',
            f'/api/v1/families/{self.family_b.id}/media/{self.asset_b.id}/file/',
        ]:
            res = client_a.get(url)
            self.assertIn(res.status_code, (status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND), url)

        # Cross-tenant media/event IDOR when creating memory inside Family A referencing Family B objects
        res_idor = client_a.post(
            f'/api/v1/families/{self.family_a.id}/memories/',
            {
                'title': 'Cross Tenant IDOR Attempt',
                'media_type': 'IMAGE',
                'media_url': f'/api/v1/families/{self.family_b.id}/memories/media/{self.beta_filename}/',
                'media_asset': str(self.asset_b.id),
                'event': str(self.event_b.id),
            },
            format='json',
        )
        self.assertEqual(res_idor.status_code, status.HTTP_400_BAD_REQUEST)

    def test_03_viewer_cannot_perform_admin_upload_or_quota_tampering(self):
        viewer = self._auth_client(self.viewer_a)

        # Viewer cannot edit family settings or inject storage_limit_bytes
        res_patch = viewer.patch(
            f'/api/v1/families/{self.family_a.id}',
            {'name': 'Hijacked', 'storage_limit_bytes': 999999999999},
            format='json',
        )
        self.assertEqual(res_patch.status_code, status.HTTP_403_FORBIDDEN)

        # Viewer cannot mint QR tokens
        event_a = Event.objects.create(
            family=self.family_a,
            title='Alpha Event',
            start_datetime=timezone.now(),
            created_by=self.owner_a,
        )
        res_qr = viewer.post(
            f'/api/v1/guest-uploads/{self.family_a.id}/events/{event_a.id}/qr-tokens/',
            {'label': 'Unauthorized QR'},
            format='json',
        )
        self.assertEqual(res_qr.status_code, status.HTTP_403_FORBIDDEN)

        # Even Family Owner cannot inject restricted quota keys via UpdateFamilySerializer
        owner = self._auth_client(self.owner_a)
        res_owner_settings_inject = owner.patch(
            f'/api/v1/families/{self.family_a.id}',
            {'settings': {'storage_limit_bytes': 999999999999}},
            format='json',
        )
        self.assertEqual(res_owner_settings_inject.status_code, status.HTTP_400_BAD_REQUEST)

    def test_04_ordinary_user_blocked_from_platform_admin_and_staff_privilege_boundaries(self):
        owner = self._auth_client(self.owner_a)
        self.assertEqual(owner.get('/api/v1/platform-admin/dashboard/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(owner.get('/api/v1/platform-admin/verifications/').status_code, status.HTTP_403_FORBIDDEN)

        staff = self._auth_client(self.staff_admin)
        # Staff (non-superuser) cannot modify platform settings or roles
        res_settings = staff.post(
            '/api/v1/platform-admin/settings/',
            {'maintenance_mode': 'true'},
            format='json',
        )
        self.assertEqual(res_settings.status_code, status.HTTP_403_FORBIDDEN)

        res_role = staff.post(
            f'/api/v1/platform-admin/users/{self.owner_a.id}/role/',
            {'is_staff': True},
            format='json',
        )
        self.assertEqual(res_role.status_code, status.HTTP_403_FORBIDDEN)

    def test_05_super_admin_cannot_access_private_family_vault_or_tree(self):
        root = self._auth_client(self.root_admin)
        # Super Admin must NOT access Family B private family tree or memories
        res_tree = root.get(f'/api/v1/families/{self.family_b.id}/persons/')
        res_mem = root.get(f'/api/v1/families/{self.family_b.id}/memories/')
        res_file = root.get(f'/api/v1/families/{self.family_b.id}/memories/media/{self.beta_filename}/')
        self.assertEqual(res_tree.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_mem.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_file.status_code, status.HTTP_403_FORBIDDEN)

    def test_06_payment_integrity_and_refund_tampering_prevented(self):
        plan = Plan.objects.create(
            slug='heritage-test-sec',
            name='Heritage Security Test',
            price_etb=Decimal('500.00'),
            price_usd=Decimal('10.00'),
            billing_interval=Plan.BillingInterval.MONTHLY,
            storage_limit_bytes=5 * 1024 * 1024 * 1024,
        )
        tx = PaymentTransaction.objects.create(
            family=self.family_a,
            user=self.owner_a,
            plan=plan,
            provider=PaymentTransaction.PaymentProvider.CHAPA,
            amount=Decimal('500.00'),
            currency='ETB',
            reference='KK-REFUNDED-TEST-01',
            idempotency_key=f'idem-{uuid.uuid4()}',
            status=PaymentTransaction.TransactionStatus.REFUNDED,
        )
        owner = self._auth_client(self.owner_a)

        # Client cannot PATCH/POST transaction status directly or hijack verification
        owner.post(
            f'/api/v1/families/{self.family_a.id}/payments/verify/',
            {'reference': tx.reference, 'status': 'COMPLETED'},
            format='json',
        )
        # Without live provider approval (or with REFUNDED state), subscription must remain inactive
        self.assertFalse(
            FamilySubscription.objects.filter(
                family=self.family_a,
                status=FamilySubscription.SubscriptionStatus.ACTIVE,
            ).exists()
        )

        # Reject invalid/forged Chapa webhook with missing signature
        anon = APIClient()
        res_hook = anon.post(
            '/api/v1/payments/webhooks/chapa/',
            {'tx_ref': tx.reference, 'status': 'success'},
            format='json',
        )
        self.assertIn(res_hook.status_code, (status.HTTP_400_BAD_REQUEST, status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))

    def test_07_login_rate_lockout_and_totp_2fa_flow(self):
        anon = APIClient()
        for _ in range(5):
            r = anon.post(
                '/api/v1/auth/login',
                {'email': self.owner_a.email, 'password': 'WrongPassword999!'},
                format='json',
            )
            self.assertEqual(r.status_code, status.HTTP_401_UNAUTHORIZED)

        # 6th attempt locks account for 10 minutes even with valid password
        locked = anon.post(
            '/api/v1/auth/login',
            {'email': self.owner_a.email, 'password': 'StrongPassword#123'},
            format='json',
        )
        self.assertEqual(locked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        cache.clear()

        # Optional 2FA setup -> enable -> login challenge -> verify -> disable
        owner_client = self._auth_client(self.owner_a)
        setup_res = owner_client.post('/api/v1/auth/2fa/setup', {}, format='json')
        self.assertEqual(setup_res.status_code, status.HTTP_200_OK)
        secret = setup_res.data['data']['secret']
        self.assertIn('otpauth://totp/', build_totp_provisioning_uri(self.owner_a, secret))

        # Code with 90s clock drift & hyphen formatting verifies cleanly
        drifted_code = _compute_totp_code(secret, at_time=int(time.time()) - 90)
        self.assertTrue(verify_totp_code(secret, f"{drifted_code[:3]}-{drifted_code[3:]}"))

        code = _compute_totp_code(secret)
        enable_res = owner_client.post('/api/v1/auth/2fa/enable', {'code': code}, format='json')
        self.assertEqual(enable_res.status_code, status.HTTP_200_OK)

        # Login returns challenge token rather than full session tokens when 2FA enabled
        challenge_res = anon.post(
            '/api/v1/auth/login',
            {'email': self.owner_a.email, 'password': 'StrongPassword#123'},
            format='json',
        )
        self.assertEqual(challenge_res.status_code, status.HTTP_200_OK)
        self.assertTrue(challenge_res.data['data']['requires_2fa'])
        challenge_token = challenge_res.data['data']['challenge_token']

        # Wrong 2FA code fails
        bad_2fa = anon.post(
            '/api/v1/auth/2fa/verify',
            {'challenge_token': challenge_token, 'code': '000000'},
            format='json',
        )
        if '000000' != code:
            self.assertEqual(bad_2fa.status_code, status.HTTP_401_UNAUTHORIZED)

        ok_2fa = anon.post(
            '/api/v1/auth/2fa/verify',
            {'challenge_token': challenge_token, 'code': _compute_totp_code(secret)},
            format='json',
        )
        self.assertEqual(ok_2fa.status_code, status.HTTP_200_OK)
        self.assertIn('access_token', ok_2fa.data['data'])

    def test_08_malicious_uploads_rejected_and_signed_media_sets_security_headers(self):
        owner = self._auth_client(self.owner_a)

        # Spoofed SVG disguised as PNG rejected
        fake_svg = SimpleUploadedFile(
            'evil.png',
            b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
            content_type='image/png',
        )
        for endpoint in [
            '/api/v1/auth/me/avatar',
            f'/api/v1/families/{self.family_a.id}/cover-image',
            f'/api/v1/families/{self.family_a.id}/persons/upload-photo/',
            f'/api/v1/families/{self.family_a.id}/events/cover/upload/',
            f'/api/v1/families/{self.family_a.id}/memories/upload/',
        ]:
            res = owner.post(endpoint, {'file': fake_svg}, format='multipart')
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, endpoint)
            fake_svg.seek(0)

        # PE executable spoofed as .jpg rejected
        fake_exe = SimpleUploadedFile('trojan.jpg', b'MZ\x90\x00\x03\x00\x00\x00', content_type='image/jpeg')
        res_exe = owner.post(
            f'/api/v1/families/{self.family_a.id}/persons/upload-photo/',
            {'file': fake_exe},
            format='multipart',
        )
        self.assertEqual(res_exe.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid PNG uploads cleanly and serves with sandbox CSP + nosniff
        good_png = SimpleUploadedFile('ancestor.png', _make_minimal_png_bytes(), content_type='image/png')
        res_ok = owner.post(
            f'/api/v1/families/{self.family_a.id}/persons/upload-photo/',
            {'file': good_png},
            format='multipart',
        )
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)
        signed_url = res_ok.data['data']['url']
        self.assertIn('?sig=', signed_url)

        anon = APIClient()
        serve_res = anon.get(signed_url)
        self.assertEqual(serve_res.status_code, status.HTTP_200_OK)
        self.assertEqual(serve_res['X-Content-Type-Options'], 'nosniff')
        self.assertIn('sandbox', serve_res['Content-Security-Policy'])

    def test_09_expired_and_password_changed_sessions_rejected_plus_csrf_origin_guard(self):
        client = APIClient()
        _, access_token = create_user_session(self.owner_a, ip_address='127.0.0.1', user_agent='test')
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')

        # Verify session currently works
        self.assertEqual(client.get('/api/v1/auth/me').status_code, status.HTTP_200_OK)

        # Changing password bumps token_version and revokes old JWT immediately
        ch_res = client.post(
            '/api/v1/auth/password/change',
            {
                'current_password': 'StrongPassword#123',
                'new_password': 'NewStrongPassword#456',
                'confirm_password': 'NewStrongPassword#456',
            },
            format='json',
        )
        self.assertEqual(ch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(client.get('/api/v1/auth/me').status_code, status.HTTP_401_UNAUTHORIZED)

        # Cookie-auth without Bearer header rejects cross-origin POST (CSRF mitigation)
        fresh_client = APIClient()
        _, new_token = create_user_session(self.owner_a, ip_address='127.0.0.1', user_agent='test')
        fresh_client.cookies['kinkeep_access_token'] = new_token
        csrf_res = fresh_client.post(
            '/api/v1/families',
            {'name': 'CSRF Family'},
            format='json',
            HTTP_ORIGIN='https://evil-attacker.example.com',
        )
        self.assertEqual(csrf_res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_10_csv_injection_and_malformed_forwarded_for_hardening(self):
        self.assertEqual(
            extract_valid_client_ip(SimpleNamespace(META={'HTTP_X_FORWARDED_FOR': 'bad-ip, 198.51.100.7', 'REMOTE_ADDR': '127.0.0.1'})),
            '198.51.100.7',
        )
        self.assertIsNone(
            extract_valid_client_ip(SimpleNamespace(META={'HTTP_X_FORWARDED_FOR': 'bad-ip', 'REMOTE_ADDR': 'also-bad'})),
        )

        # Formula payload in user full_name must be neutralized in CSV export
        self.owner_a.full_name = '=CMD|"/C calc"!A0'
        self.owner_a.save(update_fields=['full_name'])
        root = self._auth_client(self.root_admin)
        csv_res = root.get('/api/v1/platform-admin/users/?export=csv')
        self.assertEqual(csv_res.status_code, status.HTTP_200_OK)
        body_text = csv_res.content.decode('utf-8')
        self.assertIn("'=CMD|", body_text)

    def test_11_public_status_notice_scoping_and_enumeration_resistance(self):
        PlatformNotice.objects.create(
            title='Staff Only Secret Ops',
            message='Internal rotation memo',
            target_audience=PlatformNotice.Audience.PLATFORM_STAFF,
            is_active=True,
        )
        PlatformNotice.objects.create(
            title='Scheduled Window',
            message='Routine check',
            target_audience=PlatformNotice.Audience.ALL_USERS,
            is_active=True,
        )
        anon = APIClient()
        status_res = anon.get('/api/v1/platform-admin/status/')
        self.assertEqual(status_res.status_code, status.HTTP_200_OK)
        titles = [n['title'] for n in status_res.data['data']['active_notices']]
        self.assertIn('Scheduled Window', titles)
        self.assertNotIn('Staff Only Secret Ops', titles)

        # Password reset returns identical message regardless of account existence
        r_known = anon.post('/api/v1/auth/password-reset/request', {'email': self.owner_a.email}, format='json')
        r_unknown = anon.post('/api/v1/auth/password-reset/request', {'email': 'nobody-exists@kinkeep.test'}, format='json')
        self.assertEqual(r_known.status_code, status.HTTP_200_OK)
        self.assertEqual(r_unknown.status_code, status.HTTP_200_OK)
        self.assertEqual(r_known.data['message'], r_unknown.data['message'])

    @override_settings(GOOGLE_OAUTH_CLIENT_ID='test-google-client-id', GOOGLE_OAUTH_CLIENT_SECRET='test-secret')
    def test_12_google_oauth_state_single_use_and_redirect_uri_pinning(self):
        anon = APIClient()
        # Non-callback path must be rejected even on allowed origin
        bad_uri_res = anon.get(
            '/api/v1/auth/google/url?mode=login&redirect_uri=http://localhost:3000/evil-steal'
        )
        self.assertEqual(bad_uri_res.status_code, status.HTTP_400_BAD_REQUEST)

        good_res = anon.get(
            '/api/v1/auth/google/url?mode=login&redirect_uri=http://localhost:3000/auth/google/callback'
        )
        self.assertEqual(good_res.status_code, status.HTTP_200_OK)
        state = good_res.data['data']['state']

        from apps.accounts.services import GoogleAuthError, verify_google_state_token

        payload = verify_google_state_token(state)
        self.assertEqual(payload['mode'], 'login')
        # Replaying the exact same state token fails
        with self.assertRaises(GoogleAuthError):
            verify_google_state_token(state)
