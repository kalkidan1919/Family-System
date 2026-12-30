import re
from datetime import timedelta
from unittest.mock import patch, MagicMock
from urllib.parse import urlparse, parse_qs
from django.core import mail
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework import status
from apps.accounts.models import User, UserSession, EmailVerificationToken, PasswordResetToken
from apps.accounts.services import create_user_session, rotate_refresh_token


class AuthenticationTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.register_url = reverse('auth-register')
        self.login_url = reverse('auth-login')
        self.refresh_url = reverse('auth-refresh')
        self.verify_url = reverse('auth-verify-email')
        self.resend_verify_url = reverse('auth-verify-email-resend')
        self.google_url_endpoint = reverse('auth-google-url')
        self.google_callback_endpoint = reverse('auth-google-callback')
        self.reset_req_url = reverse('auth-reset-request')
        self.reset_confirm_url = reverse('auth-reset-confirm')
        self.me_url = reverse('auth-me')

        self.user_data = {
            "email": "solomon.bekele@example.com",
            "full_name": "Solomon Bekele",
            "password": "SecurePassword123!",
            "confirm_password": "SecurePassword123!",
            "preferred_language": "am"
        }

    def _extract_otp_from_email(self, email_message) -> str:
        match = re.search(r"Verification Code:\s*(\d{6})", email_message.body)
        self.assertIsNotNone(match, "Expected 6-digit verification code in email body.")
        return match.group(1)

    def _extract_token_from_email(self, email_message) -> str:
        match = re.search(r"token=([^&\s]+)", email_message.body)
        self.assertIsNotNone(match, "Expected verification token link in email body.")
        return match.group(1)

    def test_user_registration_sends_real_verification_email(self):
        response = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data['success'])
        self.assertEqual(response.data['data']['user']['email'], "solomon.bekele@example.com")
        self.assertNotIn('demo_otp_code', response.data['data'])

        # Verify real email was dispatched with 6-digit OTP and verification link
        self.assertEqual(len(mail.outbox), 1)
        sent_email = mail.outbox[0]
        self.assertEqual(sent_email.to, ["solomon.bekele@example.com"])
        otp_code = self._extract_otp_from_email(sent_email)
        self.assertEqual(len(otp_code), 6)

        # Check user in DB
        user = User.objects.get(email="solomon.bekele@example.com")
        self.assertEqual(user.full_name, "Solomon Bekele")
        self.assertFalse(user.is_verified)
        self.assertEqual(user.status, User.AccountStatus.PENDING)
        self.assertNotEqual(user.password, "SecurePassword123!")

    @override_settings(EMAIL_BACKEND='django.core.mail.backends.console.EmailBackend')
    def test_registration_fails_and_rolls_back_when_email_delivery_unconfigured(self):
        response = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertFalse(response.data['success'])
        self.assertEqual(response.data['error']['code'], "EMAIL_DELIVERY_FAILED")
        # User must NOT remain orphaned in DB when email delivery fails
        self.assertFalse(User.objects.filter(email="solomon.bekele@example.com").exists())

    @patch('apps.accounts.services.EmailMultiAlternatives.send', side_effect=OSError("SMTP connection refused"))
    def test_registration_fails_and_rolls_back_on_smtp_error(self, _mock_send):
        response = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertFalse(response.data['success'])
        self.assertEqual(response.data['error']['code'], "EMAIL_DELIVERY_FAILED")
        self.assertFalse(User.objects.filter(email="solomon.bekele@example.com").exists())

    @patch('apps.accounts.services.time.sleep')
    @patch('apps.accounts.services.EmailMultiAlternatives.send', side_effect=[TimeoutError("timed out"), 1])
    def test_registration_retries_transient_smtp_timeout_and_succeeds(self, mock_send, _mock_sleep):
        response = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data['success'])
        self.assertEqual(mock_send.call_count, 2)
        self.assertTrue(User.objects.filter(email="solomon.bekele@example.com").exists())

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.smtp.EmailBackend',
        BREVO_API_KEY='xkeysib-test-key',
        BREVO_SENDER_EMAIL='sender@example.com',
        DEFAULT_FROM_EMAIL='KinKeep <onboarding@resend.dev>',
    )
    @patch('apps.accounts.services.http_requests.post')
    def test_registration_uses_brevo_https_api_when_configured(self, mock_post):
        mock_post.return_value.status_code = 201
        response = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data['success'])
        mock_post.assert_called_once()
        _, kwargs = mock_post.call_args
        self.assertEqual(kwargs['headers']['api-key'], 'xkeysib-test-key')
        self.assertEqual(kwargs['json']['sender']['email'], 'sender@example.com')
        self.assertEqual(kwargs['json']['to'][0]['email'], 'solomon.bekele@example.com')

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.smtp.EmailBackend',
        BREVO_API_KEY='xkeysib-test-key',
        BREVO_SENDER_EMAIL='sender@example.com',
    )
    @patch('apps.accounts.services.http_requests.post')
    def test_registration_rolls_back_when_brevo_returns_error(self, mock_post):
        mock_post.return_value.status_code = 400
        mock_post.return_value.json.return_value = {'message': 'Invalid sender'}
        response = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.data['error']['code'], 'EMAIL_DELIVERY_FAILED')
        self.assertFalse(User.objects.filter(email="solomon.bekele@example.com").exists())

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.smtp.EmailBackend',
        EMAIL_WEBHOOK_URL='https://script.google.com/macros/s/test-deploy/exec',
        EMAIL_WEBHOOK_SECRET='kk-secret-123',
        BREVO_API_KEY='xkeysib-test-key',
    )
    @patch('apps.accounts.services.http_requests.post')
    def test_registration_uses_email_webhook_over_https_when_configured(self, mock_post):
        mock_post.return_value.status_code = 200
        mock_post.return_value.url = 'https://script.googleusercontent.com/macros/echo'
        mock_post.return_value.json.return_value = {'ok': True}
        response = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data['success'])
        mock_post.assert_called_once()
        args, kwargs = mock_post.call_args
        self.assertEqual(args[0], 'https://script.google.com/macros/s/test-deploy/exec')
        self.assertTrue(kwargs['allow_redirects'])
        self.assertEqual(kwargs['json']['to'], 'solomon.bekele@example.com')
        self.assertEqual(kwargs['json']['secret'], 'kk-secret-123')
        self.assertIn('htmlBody', kwargs['json'])

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.smtp.EmailBackend',
        EMAIL_WEBHOOK_URL='https://script.google.com/macros/s/test-deploy/exec',
    )
    @patch('apps.accounts.services.http_requests.post')
    def test_registration_rolls_back_when_email_webhook_fails(self, mock_post):
        mock_post.return_value.status_code = 200
        mock_post.return_value.url = 'https://script.googleusercontent.com/macros/echo'
        mock_post.return_value.json.return_value = {'ok': False, 'error': 'Unauthorized'}
        response = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.data['error']['code'], 'EMAIL_DELIVERY_FAILED')
        self.assertFalse(User.objects.filter(email="solomon.bekele@example.com").exists())

    def test_duplicate_email_registration_fails(self):
        self.client.post(self.register_url, self.user_data, format='json')
        response = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data['success'])

    def test_email_verification_flow_with_otp_and_link_token(self):
        reg_resp = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(reg_resp.status_code, status.HTTP_201_CREATED)
        otp_code = self._extract_otp_from_email(mail.outbox[0])

        verify_resp = self.client.post(
            self.verify_url,
            {"token_or_code": otp_code, "email": "solomon.bekele@example.com"},
            format='json',
        )
        self.assertEqual(verify_resp.status_code, status.HTTP_200_OK)

        user = User.objects.get(email="solomon.bekele@example.com")
        self.assertTrue(user.is_verified)
        self.assertEqual(user.status, User.AccountStatus.ACTIVE)

        # Reusing the same code must fail
        reuse_resp = self.client.post(
            self.verify_url,
            {"token_or_code": otp_code, "email": "solomon.bekele@example.com"},
            format='json',
        )
        self.assertEqual(reuse_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(reuse_resp.data['error']['code'], "INVALID_VERIFICATION_TOKEN")

    def test_invalid_and_expired_verification_codes_rejected(self):
        self.client.post(self.register_url, self.user_data, format='json')

        # Hardcoded bypass code must NOT work even in DEBUG mode
        with override_settings(DEBUG=True):
            bypass_resp = self.client.post(
                self.verify_url,
                {"token_or_code": "123456", "email": "solomon.bekele@example.com"},
                format='json',
            )
            # Only fails if generated OTP wasn't literally 123456
            actual_otp = self._extract_otp_from_email(mail.outbox[0])
            if actual_otp != "123456":
                self.assertEqual(bypass_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Expire the token and verify rejection
        EmailVerificationToken.objects.filter(user__email="solomon.bekele@example.com").update(
            expires_at=timezone.now() - timedelta(minutes=1)
        )
        expired_resp = self.client.post(
            self.verify_url,
            {"token_or_code": actual_otp, "email": "solomon.bekele@example.com"},
            format='json',
        )
        self.assertEqual(expired_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(expired_resp.data['error']['code'], "INVALID_VERIFICATION_TOKEN")

    def test_resend_verification_code_invalidates_old_code_and_verifies_new_code(self):
        self.client.post(self.register_url, self.user_data, format='json')
        first_otp = self._extract_otp_from_email(mail.outbox[0])

        resend_resp = self.client.post(
            self.resend_verify_url,
            {"email": "solomon.bekele@example.com"},
            format='json',
        )
        self.assertEqual(resend_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 2)
        second_otp = self._extract_otp_from_email(mail.outbox[1])

        # Old OTP must no longer work if it differs from the newly issued one
        if first_otp != second_otp:
            old_resp = self.client.post(
                self.verify_url,
                {"token_or_code": first_otp, "email": "solomon.bekele@example.com"},
                format='json',
            )
            self.assertEqual(old_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Verification via link token from resent email succeeds
        link_token = self._extract_token_from_email(mail.outbox[1])
        ok_resp = self.client.post(
            self.verify_url,
            {"token_or_code": link_token, "email": "solomon.bekele@example.com"},
            format='json',
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        user = User.objects.get(email="solomon.bekele@example.com")
        self.assertTrue(user.is_verified)

    def test_unverified_pending_user_cannot_login_until_verified(self):
        self.client.post(self.register_url, self.user_data, format='json')
        otp_code = self._extract_otp_from_email(mail.outbox[0])

        # Login before email verification must be blocked with EMAIL_NOT_VERIFIED
        blocked_resp = self.client.post(
            self.login_url,
            {"email": "solomon.bekele@example.com", "password": "SecurePassword123!"},
            format='json',
        )
        self.assertEqual(blocked_resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(blocked_resp.data['error']['code'], "EMAIL_NOT_VERIFIED")

        # Verify email with emailed OTP code
        verify_resp = self.client.post(
            self.verify_url,
            {"token_or_code": otp_code, "email": "solomon.bekele@example.com"},
            format='json',
        )
        self.assertEqual(verify_resp.status_code, status.HTTP_200_OK)

        # Login after verification succeeds
        ok_resp = self.client.post(
            self.login_url,
            {"email": "solomon.bekele@example.com", "password": "SecurePassword123!"},
            format='json',
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)

    @override_settings(GOOGLE_OAUTH_CLIENT_ID='', GOOGLE_OAUTH_CLIENT_SECRET='')
    def test_google_oauth_url_fails_when_not_configured(self):
        resp = self.client.get(self.google_url_endpoint)
        self.assertEqual(resp.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertFalse(resp.data['success'])
        self.assertEqual(resp.data['error']['code'], "GOOGLE_OAUTH_NOT_CONFIGURED")

    @override_settings(
        GOOGLE_OAUTH_CLIENT_ID='test-google-client-id.apps.googleusercontent.com',
        GOOGLE_OAUTH_CLIENT_SECRET='test-google-client-secret',
        FRONTEND_URL='http://localhost:3000',
    )
    def test_google_oauth_url_generation_and_redirect_validation(self):
        resp = self.client.get(
            f"{self.google_url_endpoint}?mode=register&redirect_uri=http://localhost:3000/auth/google/callback"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data['success'])
        auth_url = resp.data['data']['authorization_url']
        parsed = urlparse(auth_url)
        qs = parse_qs(parsed.query)
        self.assertEqual(parsed.netloc, "accounts.google.com")
        self.assertEqual(qs['client_id'][0], "test-google-client-id.apps.googleusercontent.com")
        self.assertEqual(qs['prompt'][0], "select_account")
        self.assertEqual(qs['redirect_uri'][0], "http://localhost:3000/auth/google/callback")

        # Disallowed origin must be rejected
        bad_resp = self.client.get(
            f"{self.google_url_endpoint}?redirect_uri=https://evil.example.com/callback"
        )
        self.assertEqual(bad_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(bad_resp.data['error']['code'], "INVALID_REDIRECT_URI")

    @override_settings(
        GOOGLE_OAUTH_CLIENT_ID='test-google-client-id.apps.googleusercontent.com',
        GOOGLE_OAUTH_CLIENT_SECRET='test-google-client-secret',
        FRONTEND_URL='http://localhost:3000',
    )
    @patch('apps.accounts.services.google_id_token.verify_oauth2_token')
    @patch('apps.accounts.services.http_requests.post')
    def test_google_oauth_registration_and_existing_user_login(self, mock_post, mock_verify):
        mock_token_resp = MagicMock()
        mock_token_resp.status_code = 200
        mock_token_resp.json.return_value = {"id_token": "mock.google.id.token"}
        mock_post.return_value = mock_token_resp

        mock_verify.return_value = {
            "iss": "https://accounts.google.com",
            "aud": "test-google-client-id.apps.googleusercontent.com",
            "sub": "google-sub-123",
            "email": "selam.google@gmail.com",
            "email_verified": True,
            "name": "Selamawit Tadesse",
        }

        # Step 1: Get real state from url endpoint
        url_resp = self.client.get(
            f"{self.google_url_endpoint}?mode=register&redirect_uri=http://localhost:3000/auth/google/callback"
        )
        state = url_resp.data['data']['state']

        # Step 2: Tampered state must fail
        bad_state_resp = self.client.post(
            self.google_callback_endpoint,
            {"code": "auth-code-123", "state": "tampered.state.token"},
            format='json',
        )
        self.assertEqual(bad_state_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Step 3: New user registration via Google succeeds
        reg_resp = self.client.post(
            self.google_callback_endpoint,
            {"code": "auth-code-123", "state": state},
            format='json',
        )
        self.assertEqual(reg_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(reg_resp.data['success'])
        self.assertTrue(reg_resp.data['data']['is_new_user'])
        self.assertIsNotNone(reg_resp.data['data']['access_token'])
        self.assertIsNotNone(reg_resp.data['data']['refresh_token'])

        user = User.objects.get(email="selam.google@gmail.com")
        self.assertTrue(user.is_verified)
        self.assertEqual(user.status, User.AccountStatus.ACTIVE)
        self.assertEqual(user.full_name, "Selamawit Tadesse")
        self.assertFalse(user.has_usable_password())

        # Step 4: Existing user signing in again via Google logs in cleanly without duplicate
        url_resp_2 = self.client.get(
            f"{self.google_url_endpoint}?mode=login&redirect_uri=http://localhost:3000/auth/google/callback"
        )
        login_resp = self.client.post(
            self.google_callback_endpoint,
            {"code": "auth-code-456", "state": url_resp_2.data['data']['state']},
            format='json',
        )
        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(login_resp.data['data']['is_new_user'])
        self.assertEqual(User.objects.filter(email="selam.google@gmail.com").count(), 1)

        # Step 5: Suspended account cannot sign in with Google
        user.status = User.AccountStatus.SUSPENDED
        user.save(update_fields=['status'])
        url_resp_3 = self.client.get(self.google_url_endpoint)
        suspended_resp = self.client.post(
            self.google_callback_endpoint,
            {"code": "auth-code-789", "state": url_resp_3.data['data']['state']},
            format='json',
        )
        self.assertEqual(suspended_resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(suspended_resp.data['error']['code'], "ACCOUNT_SUSPENDED")

    @override_settings(
        GOOGLE_OAUTH_CLIENT_ID='test-google-client-id.apps.googleusercontent.com',
        GOOGLE_OAUTH_CLIENT_SECRET='test-google-client-secret',
    )
    @patch('apps.accounts.services.google_id_token.verify_oauth2_token')
    @patch('apps.accounts.services.http_requests.post')
    def test_google_unverified_email_rejected(self, mock_post, mock_verify):
        mock_token_resp = MagicMock()
        mock_token_resp.status_code = 200
        mock_token_resp.json.return_value = {"id_token": "mock.google.id.token"}
        mock_post.return_value = mock_token_resp

        mock_verify.return_value = {
            "iss": "https://accounts.google.com",
            "aud": "test-google-client-id.apps.googleusercontent.com",
            "sub": "google-sub-999",
            "email": "unverified@gmail.com",
            "email_verified": False,
        }

        url_resp = self.client.get(self.google_url_endpoint)
        resp = self.client.post(
            self.google_callback_endpoint,
            {"code": "code-123", "state": url_resp.data['data']['state']},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(resp.data['error']['code'], "GOOGLE_EMAIL_NOT_VERIFIED")
        self.assertFalse(User.objects.filter(email="unverified@gmail.com").exists())

    def test_login_and_jwt_authentication(self):
        User.objects.create_user(
            email="dawit@example.com",
            password="StrongPassword2026!",
            full_name="Dawit Haile",
            is_verified=True,
            status=User.AccountStatus.ACTIVE
        )

        login_resp = self.client.post(self.login_url, {
            "email": "dawit@example.com",
            "password": "StrongPassword2026!"
        }, format='json')

        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        access_token = login_resp.data['data']['access_token']
        refresh_token = login_resp.data['data']['refresh_token']
        self.assertIsNotNone(access_token)
        self.assertIsNotNone(refresh_token)

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        me_resp = self.client.get(self.me_url)
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.data['data']['user']['email'], "dawit@example.com")

    def test_refresh_token_rotation_and_revocation(self):
        user = User.objects.create_user(
            email="almaz@example.com",
            password="Password123!",
            full_name="Almaz Tefera",
            status=User.AccountStatus.ACTIVE
        )
        raw_refresh, _ = create_user_session(user)

        rotate_resp = self.client.post(self.refresh_url, {"refresh_token": raw_refresh}, format='json')
        self.assertEqual(rotate_resp.status_code, status.HTTP_200_OK)
        new_refresh = rotate_resp.data['data']['refresh_token']
        self.assertNotEqual(raw_refresh, new_refresh)

        reuse_resp = self.client.post(self.refresh_url, {"refresh_token": raw_refresh}, format='json')
        self.assertEqual(reuse_resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_password_reset_flow(self):
        User.objects.create_user(
            email="mulugeta@example.com",
            password="OldPassword123!",
            full_name="Mulugeta Assefa",
            status=User.AccountStatus.ACTIVE
        )

        req_resp = self.client.post(self.reset_req_url, {"email": "mulugeta@example.com"}, format='json')
        self.assertEqual(req_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)
        reset_token = self._extract_token_from_email(mail.outbox[0])

        confirm_resp = self.client.post(self.reset_confirm_url, {
            "token": reset_token,
            "new_password": "NewSecurePassword456!",
            "confirm_password": "NewSecurePassword456!"
        }, format='json')
        self.assertEqual(confirm_resp.status_code, status.HTTP_200_OK)

        fail_login = self.client.post(self.login_url, {"email": "mulugeta@example.com", "password": "OldPassword123!"})
        self.assertEqual(fail_login.status_code, status.HTTP_401_UNAUTHORIZED)

        success_login = self.client.post(self.login_url, {"email": "mulugeta@example.com", "password": "NewSecurePassword456!"})
        self.assertEqual(success_login.status_code, status.HTTP_200_OK)

    def test_invalid_credentials_login_fails(self):
        User.objects.create_user(
            email="hanna@example.com",
            password="CorrectPassword123!",
            full_name="Hanna Tesfaye",
            status=User.AccountStatus.ACTIVE
        )
        resp = self.client.post(self.login_url, {"email": "hanna@example.com", "password": "WrongPassword!"})
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(resp.data['error']['code'], "INVALID_CREDENTIALS")

    def test_suspended_account_login_fails(self):
        User.objects.create_user(
            email="suspended@example.com",
            password="CorrectPassword123!",
            full_name="Suspended User",
            status=User.AccountStatus.SUSPENDED
        )
        resp = self.client.post(self.login_url, {"email": "suspended@example.com", "password": "CorrectPassword123!"})
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(resp.data['error']['code'], "ACCOUNT_SUSPENDED")

    def test_weak_password_registration_fails(self):
        weak_data = {
            "email": "weak@example.com",
            "full_name": "Weak User",
            "password": "123",
            "confirm_password": "123"
        }
        resp = self.client.post(self.register_url, weak_data, format='json')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_user_profile_update_patch(self):
        user = User.objects.create_user(
            email="profile@example.com",
            password="Password123!",
            full_name="Original Name",
            status=User.AccountStatus.ACTIVE
        )
        _, access_token = create_user_session(user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')

        update_resp = self.client.patch(self.me_url, {
            "full_name": "Updated Name",
            "phone_number": "+251911234567",
            "bio": "Historian of Gondar lineage",
            "location_city": "Addis Ababa",
            "location_country": "Ethiopia"
        }, format='json')

        self.assertEqual(update_resp.status_code, status.HTTP_200_OK)
        user.refresh_from_db()
        self.assertEqual(user.full_name, "Updated Name")
        self.assertEqual(user.phone_number, "+251911234567")
        self.assertEqual(user.profile.bio, "Historian of Gondar lineage")
        self.assertEqual(user.profile.location_city, "Addis Ababa")

    def test_logout_revokes_session(self):
        user = User.objects.create_user(
            email="logout@example.com",
            password="Password123!",
            full_name="Logout User",
            status=User.AccountStatus.ACTIVE
        )
        raw_refresh, access = create_user_session(user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')

        logout_resp = self.client.post(reverse('auth-logout'), {"refresh_token": raw_refresh}, format='json')
        self.assertEqual(logout_resp.status_code, status.HTTP_200_OK)

        rotate_resp = self.client.post(self.refresh_url, {"refresh_token": raw_refresh}, format='json')
        self.assertEqual(rotate_resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_theme_preference_persists_across_patch_and_get(self):
        user = User.objects.create_user(
            email="theme@example.com",
            password="Password123!",
            full_name="Theme User",
            status=User.AccountStatus.ACTIVE,
        )
        _, access_token = create_user_session(user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')

        resp = self.client.patch(
            self.me_url,
            {"theme_preference": "DARK", "preferred_language": "am"},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

        me_resp = self.client.get(self.me_url)
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.data['data']['user']['preferred_language'], 'am')
        self.assertEqual(me_resp.data['data']['user']['profile']['theme_preference'], 'DARK')

        bad_resp = self.client.patch(self.me_url, {"theme_preference": "NEON"}, format='json')
        self.assertEqual(bad_resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_token_version_and_session_revocation_on_password_change_and_logout(self):
        user = User.objects.create_user(
            email="sec@example.com",
            password="OldPassword123!",
            full_name="Security User",
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        _, access1 = create_user_session(user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access1}')
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_200_OK)

        change_resp = self.client.post(
            reverse('auth-password-change'),
            {
                "current_password": "OldPassword123!",
                "new_password": "BrandNewPassword123!",
                "confirm_password": "BrandNewPassword123!",
            },
            format='json',
        )
        self.assertEqual(change_resp.status_code, status.HTTP_200_OK)
        new_access = change_resp.data['data']['access_token']

        # Old access token is immediately rejected due to bumped token_version
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access1}')
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_401_UNAUTHORIZED)

        # Rotated token works until logout revokes its sid
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {new_access}')
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_200_OK)
        self.client.post(reverse('auth-logout'), {}, format='json')
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_otp_lockout_after_five_failed_attempts(self):
        reg_resp = self.client.post(
            self.register_url,
            {
                "email": "otp.lock@example.com",
                "full_name": "OTP Lock",
                "password": "StrongPassword123!",
                "confirm_password": "StrongPassword123!",
            },
            format='json',
        )
        self.assertEqual(reg_resp.status_code, status.HTTP_201_CREATED)
        otp_match = re.search(r'\b(\d{6})\b', mail.outbox[-1].body)
        self.assertIsNotNone(otp_match)
        real_code = otp_match.group(1)

        for _ in range(5):
            wrong = self.client.post(
                reverse('auth-verify-email'),
                {"email": "otp.lock@example.com", "code": "000000"},
                format='json',
            )
            self.assertEqual(wrong.status_code, status.HTTP_400_BAD_REQUEST)

        # Even the right code is now locked out until a new OTP is requested
        locked = self.client.post(
            reverse('auth-verify-email'),
            {"email": "otp.lock@example.com", "code": real_code},
            format='json',
        )
        self.assertEqual(locked.status_code, status.HTTP_400_BAD_REQUEST)

