import base64
import hashlib
import hmac
import logging
import os
import re
import secrets
import smtplib
import struct
import time
from datetime import datetime, timedelta, timezone as dt_timezone
from email.utils import parseaddr
from urllib.parse import urlencode, quote, urlparse
import jwt
import requests as http_requests
from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_auth_requests
from django.conf import settings
from django.core.cache import cache
from django.core.mail import EmailMultiAlternatives
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.html import escape
from apps.accounts.models import (
    ConsumedOAuthNonce,
    EmailVerificationToken,
    PasswordResetToken,
    User,
    UserProfile,
    UserSession,
)

logger = logging.getLogger(__name__)

JWT_ALGORITHM = getattr(settings, 'JWT_ALGORITHM', 'HS256')
ACCESS_LIFETIME = timedelta(minutes=int(os.getenv('JWT_ACCESS_TOKEN_LIFETIME_MINUTES', 15)))
REFRESH_LIFETIME = timedelta(days=int(os.getenv('JWT_REFRESH_TOKEN_LIFETIME_DAYS', 7)))
GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
LOGIN_LOCKOUT_THRESHOLD = 5
LOGIN_LOCKOUT_SECONDS = 600  # 10 minutes after 5 failed attempts


class EmailDeliveryError(Exception):
    """
    Raised when the email delivery service rejects or fails to send a message.
    str(exc) holds provider detail for the logs; public_message is safe to show to users.
    """
    public_message = "We could not send the email right now. Please try again in a few minutes."

    def __init__(self, *args):
        super().__init__(*args)
        logger.error("Email delivery failed: %s", self)


class GoogleAuthError(Exception):
    """Raised when Google OAuth configuration, state, or token verification fails."""
    def __init__(self, message: str, code: str = 'GOOGLE_AUTH_FAILED', status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def _jwt_secret() -> str:
    secret = str(getattr(settings, 'SECRET_KEY', '') or '')
    if not secret:
        raise RuntimeError("SECRET_KEY is not configured.")
    return secret


def _login_fail_cache_keys(email: str, ip_address: str | None) -> tuple[str, str]:
    em_hash = hashlib.sha256((email or '').strip().lower().encode('utf-8')).hexdigest()[:24]
    ip_part = (ip_address or 'unknown').replace(':', '_')
    return f"kinkeep:login_fail:acct:{em_hash}", f"kinkeep:login_fail:acct_ip:{em_hash}:{ip_part}"


def check_login_lockout(email: str, ip_address: str | None) -> bool:
    """Returns True if repeated failed login attempts triggered a temporary lockout."""
    acct_key, acct_ip_key = _login_fail_cache_keys(email, ip_address)
    return int(cache.get(acct_key, 0) or 0) >= LOGIN_LOCKOUT_THRESHOLD or int(cache.get(acct_ip_key, 0) or 0) >= LOGIN_LOCKOUT_THRESHOLD


def record_failed_login(email: str, ip_address: str | None) -> int:
    acct_key, acct_ip_key = _login_fail_cache_keys(email, ip_address)
    acct_count = int(cache.get(acct_key, 0) or 0) + 1
    acct_ip_count = int(cache.get(acct_ip_key, 0) or 0) + 1
    cache.set(acct_key, acct_count, timeout=LOGIN_LOCKOUT_SECONDS)
    cache.set(acct_ip_key, acct_ip_count, timeout=LOGIN_LOCKOUT_SECONDS)
    return max(acct_count, acct_ip_count)


def clear_login_failures(email: str, ip_address: str | None) -> None:
    acct_key, acct_ip_key = _login_fail_cache_keys(email, ip_address)
    cache.delete_many([acct_key, acct_ip_key])


def generate_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode('ascii').rstrip('=')


def build_totp_provisioning_uri(user: User, secret: str) -> str:
    label = quote(f"Adera:{user.email}")
    issuer = quote("Adera")
    return f"otpauth://totp/{label}?secret={secret}&issuer={issuer}&algorithm=SHA1&digits=6&period=30"


def _totp_code_at(secret: str, counter: int) -> str:
    padded = secret.upper() + '=' * ((8 - len(secret) % 8) % 8)
    key = base64.b32decode(padded, casefold=True)
    msg = struct.pack('>Q', counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (struct.unpack('>I', digest[offset:offset + 4])[0] & 0x7FFFFFFF) % 1000000
    return f"{code_int:06d}"


def verify_totp_code(secret: str, code: str, window: int = 4) -> bool:
    """Verifies a 6-digit RFC 6238 TOTP code with ±120s (4-step) phone clock-drift tolerance."""
    cleaned = re.sub(r'\D', '', code or '')
    if not secret or len(cleaned) != 6:
        return False
    step = int(time.time() // 30)
    for drift in range(-window, window + 1):
        try:
            expected = _totp_code_at(secret, step + drift)
        except Exception:
            return False
        if hmac.compare_digest(expected, cleaned):
            return True
    return False


def create_2fa_challenge_token(user: User, remember_me: bool = False) -> str:
    now = timezone.now()
    payload = {
        'purpose': '2fa_login_challenge',
        'user_id': str(user.id),
        'remember_me': bool(remember_me),
        'token_version': int(user.token_version or 1),
        'iat': int(now.timestamp()),
        'exp': int((now + timedelta(minutes=5)).timestamp()),
    }
    return jwt.encode(payload, _jwt_secret(), algorithm=JWT_ALGORITHM)


def verify_2fa_challenge_token(token: str) -> tuple[User, bool]:
    try:
        payload = jwt.decode(token, _jwt_secret(), algorithms=[JWT_ALGORITHM])
    except jwt.InvalidTokenError as exc:
        raise ValueError("Two-factor authentication session expired. Please log in again.") from exc
    if payload.get('purpose') != '2fa_login_challenge':
        raise ValueError("Invalid 2FA challenge token.")
    user = User.objects.filter(id=payload.get('user_id'), deleted_at__isnull=True).first()
    if not user or int(payload.get('token_version') or 0) != int(user.token_version or 1):
        raise ValueError("Invalid 2FA challenge session.")
    return user, bool(payload.get('remember_me', False))


def hash_token(token: str) -> str:
    """Computes SHA-256 hash of a raw token string for secure database storage."""
    return hashlib.sha256(token.encode('utf-8')).hexdigest()


def generate_access_token(user: User, session_id: str | None = None) -> str:
    """Issues a short-lived signed JWT access token containing user claims."""
    now = timezone.now()
    payload = {
        'user_id': str(user.id),
        'email': user.email,
        'full_name': user.full_name,
        'is_staff': user.is_staff,
        'is_superuser': user.is_superuser,
        'token_version': int(user.token_version or 1),
        'iat': int(now.timestamp()),
        'exp': int((now + ACCESS_LIFETIME).timestamp()),
        'token_type': 'access',
    }
    if session_id:
        payload['sid'] = str(session_id)
    return jwt.encode(payload, _jwt_secret(), algorithm=JWT_ALGORITHM)


def create_user_session(
    user: User,
    ip_address=None,
    user_agent=None,
    remember_me: bool = False,
) -> tuple[str, str]:
    """
    Creates a new authenticated session:
    Returns (raw_refresh_token, access_token).
    Only the SHA-256 hash of the refresh token is stored in the database.
    """
    raw_refresh_token = secrets.token_urlsafe(64)
    token_hash = hash_token(raw_refresh_token)
    if remember_me:
        lifetime = timedelta(days=30)
    else:
        lifetime = REFRESH_LIFETIME
        try:
            from apps.platform_admin.services import get_platform_settings_dict
            hours = int(get_platform_settings_dict().get('session_timeout_hours') or 0)
            if hours > 0:
                lifetime = timedelta(hours=hours)
        except Exception:
            pass
    expires_at = timezone.now() + lifetime

    session = UserSession.objects.create(
        user=user,
        refresh_token_hash=token_hash,
        ip_address=ip_address,
        user_agent=user_agent,
        expires_at=expires_at,
    )

    access_token = generate_access_token(user, session_id=str(session.id))
    return raw_refresh_token, access_token


def rotate_refresh_token(raw_refresh_token: str, ip_address=None, user_agent=None) -> tuple[str, str]:
    """
    Rotates a refresh token: revokes the old session and issues a fresh session pair.
    Prevents replay attacks.
    """
    old_hash = hash_token(raw_refresh_token)
    try:
        session = UserSession.objects.select_related('user').get(
            refresh_token_hash=old_hash,
            is_revoked=False,
            expires_at__gt=timezone.now()
        )
    except UserSession.DoesNotExist:
        raise ValueError("Invalid or expired refresh token.")

    if not session.user.is_active:
        session.is_revoked = True
        session.save(update_fields=['is_revoked'])
        raise ValueError("Account is suspended, deactivated, or unverified.")

    # Preserve extended remember-me window across rotations if original TTL > 7 days
    remaining = session.expires_at - timezone.now()
    remember_me = remaining > timedelta(days=8)

    session.is_revoked = True
    session.save(update_fields=['is_revoked'])

    return create_user_session(session.user, ip_address=ip_address, user_agent=user_agent, remember_me=remember_me)


def revoke_session(raw_refresh_token: str) -> bool:
    """Revokes a session by refresh token hash (used on logout)."""
    token_hash = hash_token(raw_refresh_token)
    updated = UserSession.objects.filter(refresh_token_hash=token_hash).update(is_revoked=True)
    return updated > 0


def revoke_session_by_id(user: User, session_id: str) -> bool:
    """Revokes an active session by its UUID id (derived from JWT sid claim)."""
    if not session_id:
        return False
    updated = UserSession.objects.filter(id=session_id, user=user, is_revoked=False).update(is_revoked=True)
    return updated > 0


def create_email_verification_token(user: User) -> tuple[str, str]:
    """
    Generates a secure verification link token and a 6-digit OTP code.
    Invalidates any previously issued unused tokens for the same user.
    """
    now = timezone.now()
    EmailVerificationToken.objects.filter(user=user, used_at__isnull=True).update(used_at=now)

    raw_token = secrets.token_urlsafe(32)
    otp_code = f"{secrets.randbelow(900000) + 100000}"  # 6-digit number
    token_hash = hash_token(raw_token)
    expiry_minutes = int(getattr(settings, 'EMAIL_VERIFICATION_EXPIRY_MINUTES', 10))
    expires_at = now + timedelta(minutes=expiry_minutes)

    EmailVerificationToken.objects.create(
        user=user,
        token_hash=token_hash,
        code=otp_code,
        expires_at=expires_at
    )
    return raw_token, otp_code


def _resolve_brevo_sender() -> tuple[str, str]:
    """Resolves sender (name, email) for Brevo transactional emails."""
    explicit_sender = (getattr(settings, 'BREVO_SENDER_EMAIL', '') or '').strip()
    raw_from = explicit_sender or (getattr(settings, 'DEFAULT_FROM_EMAIL', '') or '').strip()
    sender_name, sender_email = parseaddr(raw_from)

    # Avoid placeholder/Resend-only sender addresses when sending through Brevo
    if not sender_email or sender_email.endswith('resend.dev') or sender_email in ('your-email@gmail.com', 'no-reply@adera.family'):
        fallback_email = (getattr(settings, 'EMAIL_HOST_USER', '') or '').strip()
        if fallback_email:
            sender_email = fallback_email

    if not sender_email or '@' not in sender_email:
        raise EmailDeliveryError(
            "Brevo sender email is not configured. Set BREVO_SENDER_EMAIL or DEFAULT_FROM_EMAIL to your verified Brevo sender address."
        )

    return (sender_name or 'Adera'), sender_email


def _send_via_brevo(api_key: str, to_email: str, subject: str, text_body: str, html_body: str) -> None:
    """Delivers an email over HTTPS using Brevo's transactional SMTP API."""
    sender_name, sender_email = _resolve_brevo_sender()
    try:
        resp = http_requests.post(
            'https://api.brevo.com/v3/smtp/email',
            headers={
                'api-key': api_key,
                'Content-Type': 'application/json',
                'Accept': 'application/json',
            },
            json={
                'sender': {'name': sender_name, 'email': sender_email},
                'to': [{'email': to_email}],
                'subject': subject,
                'htmlContent': html_body,
                'textContent': text_body,
            },
            timeout=15,
        )
        if resp.status_code >= 400:
            detail = ''
            try:
                err_json = resp.json()
                detail = err_json.get('message') or str(err_json)
            except Exception:
                detail = resp.text[:250]
            logger.error("Brevo email delivery failed (%s) for %s: %s", resp.status_code, to_email, detail)
            lowered = detail.lower()
            if resp.status_code == 401:
                raise EmailDeliveryError(
                    "Unable to deliver email via Brevo: API authentication failed. Verify BREVO_API_KEY in server configuration."
                )
            if 'sender' in lowered or 'not valid' in lowered or 'unverified' in lowered:
                raise EmailDeliveryError(
                    f"Unable to deliver email via Brevo: Verified sender email mismatch ({sender_email}). Update BREVO_SENDER_EMAIL."
                )
            raise EmailDeliveryError(f"Unable to deliver email via Brevo: {detail or resp.status_code}")
    except EmailDeliveryError:
        raise
    except Exception as exc:
        logger.error("Brevo email delivery failed for %s: %s", to_email, exc)
        raise EmailDeliveryError(f"Unable to deliver email via Brevo: {exc}") from exc


def _send_via_webhook(
    webhook_url: str,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    """
    Delivers an email over HTTPS (port 443) via a configured email webhook such as a
    Google Apps Script Web App (`EMAIL_WEBHOOK_URL`), avoiding Render Free Tier SMTP port blocks.
    """
    parsed = urlparse((webhook_url or '').strip())
    if parsed.scheme.lower() != 'https' or not parsed.netloc:
        raise EmailDeliveryError(
            "EMAIL_WEBHOOK_URL must be a valid HTTPS URL (for example, your Google Apps Script /exec URL)."
        )

    payload = {
        'to': to_email,
        'subject': subject,
        'body': text_body,
        'htmlBody': html_body,
        'senderName': 'Adera',
    }
    webhook_secret = (getattr(settings, 'EMAIL_WEBHOOK_SECRET', '') or '').strip()
    if webhook_secret:
        payload['secret'] = webhook_secret

    try:
        resp = http_requests.post(
            webhook_url.strip(),
            json=payload,
            timeout=20,
            allow_redirects=True,
        )
        final_url = str(getattr(resp, 'url', '') or '')
        if 'accounts.google.com' in final_url:
            raise EmailDeliveryError(
                "Email webhook redirected to Google login. Redeploy the Apps Script Web App with 'Who has access: Anyone'."
            )
        if resp.status_code >= 400:
            raise EmailDeliveryError(
                f"Unable to deliver email via webhook (HTTP {resp.status_code})."
            )
        try:
            body_json = resp.json()
        except Exception:
            body_json = None
        if isinstance(body_json, dict) and (body_json.get('ok') is False or body_json.get('success') is False):
            err_msg = body_json.get('error') or body_json.get('message') or 'Webhook rejected request'
            raise EmailDeliveryError(f"Unable to deliver email via webhook: {err_msg}")
    except EmailDeliveryError:
        raise
    except Exception as exc:
        logger.error("Webhook email delivery failed for %s: %s", to_email, exc)
        raise EmailDeliveryError(f"Unable to deliver email via webhook: {exc}") from exc


def _deliver_email(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    """
    Validates email configuration and delivers a multipart email via configured HTTPS email
    webhook (e.g. Google Apps Script), Brevo/Resend HTTPS API, or Django's SMTP backend.
    Raises EmailDeliveryError on failure.
    """
    backend = getattr(settings, 'EMAIL_BACKEND', '')
    if backend in (
        'django.core.mail.backends.console.EmailBackend',
        'django.core.mail.backends.dummy.EmailBackend',
    ):
        raise EmailDeliveryError(
            "Email delivery is not configured for real inbox delivery. "
            "Configure EMAIL_WEBHOOK_URL, BREVO_API_KEY, or SMTP settings in your environment."
        )

    if backend == 'django.core.mail.backends.smtp.EmailBackend':
        webhook_url = (getattr(settings, 'EMAIL_WEBHOOK_URL', '') or '').strip()
        if webhook_url:
            _send_via_webhook(webhook_url, to_email, subject, text_body, html_body)
            return

        brevo_api_key = getattr(settings, 'BREVO_API_KEY', '').strip()
        if brevo_api_key:
            _send_via_brevo(brevo_api_key, to_email, subject, text_body, html_body)
            return

        resend_api_key = getattr(settings, 'RESEND_API_KEY', '').strip()
        if resend_api_key:
            try:
                import resend
                resend.api_key = resend_api_key
                from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'Adera <onboarding@resend.dev>')
                if 'your-email@gmail.com' in from_email:
                    from_email = 'Adera <onboarding@resend.dev>'
                resend.Emails.send({
                    "from": from_email,
                    "to": [to_email],
                    "subject": subject,
                    "html": html_body,
                    "text": text_body,
                })
                return
            except Exception as exc:
                logger.error("Resend email delivery failed for %s: %s", to_email, exc)
                raise EmailDeliveryError(
                    f"Unable to deliver email via Resend: {exc}"
                ) from exc

        email_host = getattr(settings, 'EMAIL_HOST', '').strip()
        if not email_host:
            raise EmailDeliveryError(
                "SMTP server is not configured (EMAIL_HOST is missing). Please configure SMTP settings in .env."
            )
        if email_host not in ('localhost', '127.0.0.1'):
            email_user = getattr(settings, 'EMAIL_HOST_USER', '').strip()
            email_password = getattr(settings, 'EMAIL_HOST_PASSWORD', '').strip()
            if not email_user or not email_password:
                raise EmailDeliveryError(
                    "SMTP credentials are not configured (EMAIL_HOST_USER / EMAIL_HOST_PASSWORD missing). "
                    "Please configure SMTP credentials in .env."
                )

    msg = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'Adera <no-reply@adera.family>'),
        to=[to_email],
    )
    msg.attach_alternative(html_body, "text/html")

    last_exc = None
    sent_count = 0
    for attempt in range(2):
        try:
            sent_count = msg.send(fail_silently=False)
            last_exc = None
            break
        except smtplib.SMTPAuthenticationError as exc:
            logger.error("SMTP authentication failed when sending email to %s: %s", to_email, exc)
            raise EmailDeliveryError(
                "Email service authentication failed. Please verify EMAIL_HOST_USER and EMAIL_HOST_PASSWORD."
            ) from exc
        except (TimeoutError, smtplib.SMTPServerDisconnected, OSError) as exc:
            last_exc = exc
            logger.warning("Transient SMTP delivery error (attempt %d/2) for %s: %s", attempt + 1, to_email, exc)
            if attempt == 0:
                time.sleep(0.5)
        except smtplib.SMTPException as exc:
            logger.error("Email delivery failed for %s: %s", to_email, exc)
            raise EmailDeliveryError(
                "Unable to deliver email through the configured email server. Please try again later."
            ) from exc

    if last_exc is not None:
        logger.error("Email delivery failed for %s: %s", to_email, last_exc)
        raise EmailDeliveryError(
            "Unable to deliver email through the configured email server. Please try again later."
        ) from last_exc

    if not sent_count or sent_count < 1:
        raise EmailDeliveryError("Email delivery service did not accept the message.")


def send_verification_email(user: User, raw_token: str, otp_code: str) -> None:
    """
    Sends a real email containing the 6-digit verification code and verification link.
    Raises EmailDeliveryError if email delivery is unconfigured or fails.
    """
    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    expiry_minutes = int(getattr(settings, 'EMAIL_VERIFICATION_EXPIRY_MINUTES', 10))
    verification_link = (
        f"{frontend_url}/verify-email?token={quote(raw_token)}&email={quote(user.email)}"
    )

    subject = "Verify your Adera email address"
    text_body = (
        f"Hello {user.full_name},\n\n"
        f"Welcome to Adera! Please verify your email address using the 6-digit verification code below:\n\n"
        f"Verification Code: {otp_code}\n\n"
        f"Or open this verification link directly in your browser:\n"
        f"{verification_link}\n\n"
        f"This code and link will expire in {expiry_minutes} minutes.\n"
        f"If you did not create a Adera account, you can safely ignore this email.\n"
    )
    safe_name = escape(user.full_name)
    safe_link = escape(verification_link)
    html_body = (
        f"<div style=\"font-family: Arial, sans-serif; color: #2B2B2B; max-width: 520px; margin: 0 auto; padding: 24px;\">"
        f"<h2 style=\"margin-top: 0; color: #2B2B2B;\">Verify your Adera email</h2>"
        f"<p>Hello {safe_name},</p>"
        f"<p>Welcome to Adera. Enter the verification code below to confirm your email address:</p>"
        f"<div style=\"margin: 20px 0; padding: 16px; background: #F6F1E9; border: 1px solid #EAE3D6; "
        f"border-radius: 8px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px;\">"
        f"{otp_code}"
        f"</div>"
        f"<p>Or click the link below to verify directly:</p>"
        f"<p><a href=\"{safe_link}\" style=\"color: #C18B58; font-weight: 600;\">Verify Email Address</a></p>"
        f"<p style=\"font-size: 12px; color: #7A7A7A;\">This code expires in {expiry_minutes} minutes.</p>"
        f"</div>"
    )
    _deliver_email(user.email, subject, text_body, html_body)


def send_password_reset_email(user: User, raw_token: str) -> None:
    """
    Sends a real password reset link email to the user's inbox.
    Raises EmailDeliveryError if email delivery is unconfigured or fails.
    """
    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    reset_link = (
        f"{frontend_url}/reset-password?token={quote(raw_token)}&email={quote(user.email)}"
    )

    subject = "Reset your Adera password"
    text_body = (
        f"Hello {user.full_name},\n\n"
        f"We received a request to reset your Adera password. Open the link below to choose a new password:\n\n"
        f"{reset_link}\n\n"
        f"This link expires in 1 hour.\n"
        f"If you did not request a password reset, you can safely ignore this email.\n"
    )
    safe_name = escape(user.full_name)
    safe_link = escape(reset_link)
    html_body = (
        f"<div style=\"font-family: Arial, sans-serif; color: #2B2B2B; max-width: 520px; margin: 0 auto; padding: 24px;\">"
        f"<h2 style=\"margin-top: 0; color: #2B2B2B;\">Reset your Adera password</h2>"
        f"<p>Hello {safe_name},</p>"
        f"<p>Click the link below to reset your Adera password:</p>"
        f"<p style=\"margin: 24px 0;\">"
        f"<a href=\"{safe_link}\" style=\"display: inline-block; padding: 12px 24px; background: #C18B58; "
        f"color: #FFFFFF; text-decoration: none; border-radius: 6px; font-weight: 600;\">Reset Password</a>"
        f"</p>"
        f"<p style=\"font-size: 12px; color: #7A7A7A;\">This link expires in 1 hour. "
        f"If you did not request a reset, your password has not changed.</p>"
        f"</div>"
    )
    _deliver_email(user.email, subject, text_body, html_body)


def verify_email_token_or_code(token_or_code: str, email: str | None = None) -> User:
    """Verifies user email via 6-digit OTP code (bound to email + brute-force lockout) or URL token string."""
    now = timezone.now()
    cleaned = (token_or_code or '').strip()
    if not cleaned:
        raise ValueError("Verification code or token is required.")

    is_otp = len(cleaned) == 6 and cleaned.isdigit()
    cleaned_email = (email or '').strip().lower()
    if is_otp and not cleaned_email:
        raise ValueError("Email address is required when verifying with a 6-digit verification code.")

    with transaction.atomic():
        base_qs = EmailVerificationToken.objects.select_related('user').filter(
            user__deleted_at__isnull=True
        )
        if cleaned_email:
            base_qs = base_qs.filter(user__email=cleaned_email)

        if is_otp:
            matching_qs = base_qs.select_for_update(of=('self',)).filter(code=cleaned)
        else:
            hashed = hash_token(cleaned)
            matching_qs = base_qs.select_for_update(of=('self',)).filter(token_hash=hashed)

        token_rec = matching_qs.filter(used_at__isnull=True, expires_at__gt=now).order_by('-created_at').first()

        if not token_rec:
            if is_otp and cleaned_email:
                active_token = (
                    base_qs.select_for_update(of=('self',))
                    .filter(used_at__isnull=True, expires_at__gt=now)
                    .order_by('-created_at')
                    .first()
                )
                if active_token:
                    active_token.failed_attempts = int(active_token.failed_attempts or 0) + 1
                    if active_token.failed_attempts >= 5:
                        active_token.used_at = now
                        active_token.save(update_fields=['failed_attempts', 'used_at'])
                        raise ValueError("Too many invalid verification attempts. Please request a new code.")
                    active_token.save(update_fields=['failed_attempts'])

            latest_match = matching_qs.order_by('-created_at').first()
            if latest_match:
                if latest_match.used_at is not None:
                    raise ValueError("This verification code has already been used or replaced. Please request a new code.")
                if latest_match.expires_at <= now:
                    raise ValueError("This verification code has expired. Please request a new code.")
            raise ValueError("Invalid verification code. Please check the code and try again.")

        user = token_rec.user
        if user.status in (User.AccountStatus.SUSPENDED, User.AccountStatus.DEACTIVATED):
            raise ValueError("This account has been suspended or deactivated.")

        user.is_verified = True
        user.status = User.AccountStatus.ACTIVE
        user.save(update_fields=['is_verified', 'status'])

        EmailVerificationToken.objects.filter(user=user, used_at__isnull=True).update(used_at=now)
    return user


def _validate_google_oauth_config() -> tuple[str, str]:
    client_id = getattr(settings, 'GOOGLE_OAUTH_CLIENT_ID', '').strip()
    client_secret = getattr(settings, 'GOOGLE_OAUTH_CLIENT_SECRET', '').strip()
    is_placeholder = (
        client_id.startswith('your-')
        or client_secret.startswith('your-')
    )
    if not client_id or not client_secret or is_placeholder:
        raise GoogleAuthError(
            "Google Sign-In is not configured on the server. "
            "Please set real GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET values in .env.",
            code='GOOGLE_OAUTH_NOT_CONFIGURED',
            status_code=503,
        )
    return client_id, client_secret


def resolve_google_redirect_uri(requested_redirect_uri: str | None = None) -> str:
    """Validates and resolves the OAuth redirect URI against allowed frontend origins."""
    default_uri = getattr(
        settings,
        'GOOGLE_OAUTH_REDIRECT_URI',
        f"{getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')}/auth/google/callback",
    )
    if not requested_redirect_uri:
        return default_uri

    parsed = urlparse(requested_redirect_uri)
    if parsed.scheme not in ('http', 'https') or not parsed.netloc:
        raise GoogleAuthError("Invalid redirect_uri provided.", code='INVALID_REDIRECT_URI', status_code=400)

    origin = f"{parsed.scheme}://{parsed.netloc}"
    allowed_origins = set(getattr(settings, 'CORS_ALLOWED_ORIGINS', []))
    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    if frontend_url:
        allowed_origins.add(frontend_url)
    default_parsed = urlparse(default_uri)
    if default_parsed.scheme and default_parsed.netloc:
        allowed_origins.add(f"{default_parsed.scheme}://{default_parsed.netloc}")

    if origin not in allowed_origins:
        raise GoogleAuthError(
            "The requested redirect_uri origin is not authorized.",
            code='INVALID_REDIRECT_URI',
            status_code=400,
        )
    if parsed.path.rstrip('/') != '/auth/google/callback':
        raise GoogleAuthError(
            "The requested redirect_uri path is not an authorized OAuth callback.",
            code='INVALID_REDIRECT_URI',
            status_code=400,
        )
    return requested_redirect_uri


def build_google_authorization_url(redirect_uri: str | None = None, mode: str = 'login') -> tuple[str, str]:
    """Generates a real Google OAuth 2.0 authorization URL with a single-use signed anti-CSRF state token."""
    client_id, _ = _validate_google_oauth_config()
    effective_redirect_uri = resolve_google_redirect_uri(redirect_uri)

    now = timezone.now()
    nonce = secrets.token_urlsafe(16)
    state_payload = {
        'purpose': 'google_oauth_state',
        'nonce': nonce,
        'redirect_uri': effective_redirect_uri,
        'mode': mode if mode in ('login', 'register') else 'login',
        'iat': int(now.timestamp()),
        'exp': int((now + timedelta(minutes=10)).timestamp()),
    }
    state_token = jwt.encode(state_payload, _jwt_secret(), algorithm=JWT_ALGORITHM)

    query = urlencode({
        'client_id': client_id,
        'redirect_uri': effective_redirect_uri,
        'response_type': 'code',
        'scope': 'openid email profile',
        'access_type': 'online',
        'prompt': 'select_account',
        'state': state_token,
    })
    return f"{GOOGLE_AUTH_ENDPOINT}?{query}", state_token


def verify_google_state_token(state_token: str) -> dict:
    """Validates and consumes the single-use signed anti-CSRF OAuth state token."""
    try:
        payload = jwt.decode(
            state_token,
            _jwt_secret(),
            algorithms=[JWT_ALGORITHM],
        )
    except jwt.ExpiredSignatureError as exc:
        raise GoogleAuthError("Google authentication session expired. Please try again.", code='GOOGLE_STATE_EXPIRED', status_code=400) from exc
    except jwt.InvalidTokenError as exc:
        raise GoogleAuthError("Invalid Google authentication state parameter.", code='GOOGLE_STATE_INVALID', status_code=400) from exc

    if payload.get('purpose') != 'google_oauth_state':
        raise GoogleAuthError("Invalid Google authentication state purpose.", code='GOOGLE_STATE_INVALID', status_code=400)
    nonce = payload.get('nonce')
    if not nonce:
        raise GoogleAuthError("Missing Google authentication state nonce.", code='GOOGLE_STATE_INVALID', status_code=400)
    now = timezone.now()
    nonce_hash = hashlib.sha256(str(nonce).encode('utf-8')).hexdigest()
    exp_ts = payload.get('exp')
    expires_at = (
        datetime.fromtimestamp(int(exp_ts), tz=dt_timezone.utc)
        if exp_ts
        else (now + timedelta(minutes=10))
    )
    try:
        with transaction.atomic():
            ConsumedOAuthNonce.objects.filter(expires_at__lt=now).delete()
            ConsumedOAuthNonce.objects.create(nonce_hash=nonce_hash, expires_at=expires_at)
    except IntegrityError as exc:
        raise GoogleAuthError("Google authentication state has already been used or expired.", code='GOOGLE_STATE_INVALID', status_code=400) from exc
    return payload


def exchange_google_code_for_id_token(code: str, redirect_uri: str) -> str:
    """Exchanges an authorization code at Google's token endpoint for a signed ID token."""
    client_id, client_secret = _validate_google_oauth_config()
    try:
        token_resp = http_requests.post(
            GOOGLE_TOKEN_ENDPOINT,
            data={
                'code': code,
                'client_id': client_id,
                'client_secret': client_secret,
                'redirect_uri': redirect_uri,
                'grant_type': 'authorization_code',
            },
            timeout=15,
        )
    except http_requests.RequestException as exc:
        logger.error("Failed connecting to Google OAuth token endpoint: %s", exc)
        raise GoogleAuthError(
            "Unable to reach Google authentication servers. Please try again.",
            code='GOOGLE_TOKEN_EXCHANGE_FAILED',
            status_code=502,
        ) from exc

    try:
        token_data = token_resp.json()
    except ValueError:
        token_data = {}

    if token_resp.status_code != 200 or 'id_token' not in token_data:
        err_desc = token_data.get('error_description') or token_data.get('error') or 'Failed to exchange Google authorization code.'
        raise GoogleAuthError(err_desc, code='GOOGLE_TOKEN_EXCHANGE_FAILED', status_code=401)

    return token_data['id_token']


def verify_google_id_token(raw_id_token: str) -> dict:
    """Cryptographically verifies a Google ID token and validates verified email claims."""
    client_id, _ = _validate_google_oauth_config()
    try:
        idinfo = google_id_token.verify_oauth2_token(
            raw_id_token,
            google_auth_requests.Request(),
            client_id,
        )
    except ValueError as exc:
        raise GoogleAuthError(f"Invalid Google ID token: {exc}", code='GOOGLE_INVALID_TOKEN', status_code=401) from exc
    except Exception as exc:
        logger.error("Unexpected error verifying Google ID token: %s", exc)
        raise GoogleAuthError("Failed to verify Google credentials.", code='GOOGLE_VERIFICATION_FAILED', status_code=502) from exc

    if idinfo.get('iss') not in ('accounts.google.com', 'https://accounts.google.com'):
        raise GoogleAuthError("Invalid Google token issuer.", code='GOOGLE_INVALID_TOKEN', status_code=401)

    email = (idinfo.get('email') or '').strip().lower()
    if not email or not idinfo.get('email_verified'):
        raise GoogleAuthError(
            "Your Google account does not have a verified email address.",
            code='GOOGLE_EMAIL_NOT_VERIFIED',
            status_code=400,
        )

    return idinfo


def authenticate_or_register_google_user(
    idinfo: dict,
    ip_address=None,
    user_agent=None,
) -> tuple[User, str, str, bool]:
    """
    Creates a new verified Adera account or authenticates an existing account from Google claims.
    Returns (user, refresh_token, access_token, is_new_user).
    """
    email = idinfo['email'].strip().lower()
    full_name = (idinfo.get('name') or '').strip() or email.split('@')[0]

    with transaction.atomic():
        user = User.objects.filter(email=email, deleted_at__isnull=True).first()
        if user:
            if user.status == User.AccountStatus.SUSPENDED:
                raise GoogleAuthError(
                    "This account has been suspended by platform administration.",
                    code='ACCOUNT_SUSPENDED',
                    status_code=403,
                )
            if user.status == User.AccountStatus.DEACTIVATED:
                raise GoogleAuthError(
                    "This account has been deactivated.",
                    code='ACCOUNT_DEACTIVATED',
                    status_code=403,
                )

            update_fields = ['last_login_at']
            user.last_login_at = timezone.now()
            if not user.is_verified or user.status == User.AccountStatus.PENDING:
                user.is_verified = True
                user.status = User.AccountStatus.ACTIVE
                # Clear any attacker-planted unverified password before Google verification
                user.set_unusable_password()
                update_fields.extend(['is_verified', 'status', 'password'])
                EmailVerificationToken.objects.filter(
                    user=user, used_at__isnull=True
                ).update(used_at=timezone.now())
            if not user.full_name:
                user.full_name = full_name
                update_fields.append('full_name')
            user.save(update_fields=update_fields)
            UserProfile.objects.get_or_create(user=user)
            is_new_user = False
        else:
            from apps.platform_admin.services import is_registration_allowed
            if not is_registration_allowed():
                raise GoogleAuthError(
                    "New user registration is currently disabled by platform administration.",
                    code='REGISTRATION_DISABLED',
                    status_code=403,
                )
            user = User.objects.create_user(
                email=email,
                password=None,
                full_name=full_name,
                is_verified=True,
                status=User.AccountStatus.ACTIVE,
                last_login_at=timezone.now(),
            )
            UserProfile.objects.create(user=user)
            is_new_user = True

    refresh_token, access_token = create_user_session(user, ip_address=ip_address, user_agent=user_agent)
    return user, refresh_token, access_token, is_new_user


def create_password_reset_token(user: User) -> str:
    """Creates a 1-hour single-use password reset token, invalidating any prior unused tokens."""
    now = timezone.now()
    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_token(raw_token)
    expires_at = now + timedelta(hours=1)

    with transaction.atomic():
        PasswordResetToken.objects.filter(user=user, used_at__isnull=True).update(used_at=now)
        PasswordResetToken.objects.create(
            user=user,
            token_hash=token_hash,
            expires_at=expires_at
        )
    return raw_token


def reset_password_with_token(raw_token: str, new_password: str) -> User:
    """Atomically consumes a password reset token, updates password, and revokes all active sessions."""
    hashed = hash_token(raw_token)
    now = timezone.now()

    with transaction.atomic():
        token_rec = (
            PasswordResetToken.objects.select_for_update(of=('self',))
            .select_related('user')
            .filter(
                token_hash=hashed,
                used_at__isnull=True,
                expires_at__gt=now,
            )
            .first()
        )
        if not token_rec:
            raise ValueError("Invalid or expired password reset token.")

        user = token_rec.user
        if user.deleted_at is not None or user.status in (User.AccountStatus.SUSPENDED, User.AccountStatus.DEACTIVATED):
            raise ValueError("This account is suspended, deactivated, or deleted.")

        user.set_password(new_password)
        user.token_version = int(user.token_version or 1) + 1
        user.save(update_fields=['password', 'token_version'])

        PasswordResetToken.objects.filter(user=user, used_at__isnull=True).update(used_at=now)

        # Security measure: Revoke all existing sessions and access tokens on password reset
        UserSession.objects.filter(user=user, is_revoked=False).update(is_revoked=True)
    return user


def change_user_password(user: User, new_password: str, ip_address=None, user_agent=None) -> tuple[str, str]:
    """Updates password, invalidates prior sessions/JWTs, and issues a fresh session for current client."""
    with transaction.atomic():
        user.set_password(new_password)
        user.token_version = int(user.token_version or 1) + 1
        user.save(update_fields=['password', 'token_version', 'updated_at'])
        UserSession.objects.filter(user=user, is_revoked=False).update(is_revoked=True)
    return create_user_session(user, ip_address=ip_address, user_agent=user_agent)
