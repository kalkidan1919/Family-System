import secrets
import hashlib
from datetime import timedelta
from typing import Tuple, Dict, Optional
from django.utils import timezone
from apps.events.models import Event
from apps.events.utils import gregorian_to_ethiopian
from apps.guest_uploads.models import EventQRToken, GuestUploadSession


def hash_token(token: str) -> str:
    """Computes SHA-256 hex digest of a token."""
    return hashlib.sha256(token.encode('utf-8')).hexdigest()


def generate_event_qr_token(
    event: Event,
    label: str = "Table Tent QR",
    expires_in_days: int = 7,
    max_uploads: int = 150
) -> Tuple[EventQRToken, str]:
    """
    Generates a cryptographically random QR token for an event.
    Stores the SHA-256 hash in the database, never the raw token.
    """
    raw_token = f"kinkeep_qr_{secrets.token_urlsafe(32)}"
    token_h = hash_token(raw_token)
    expires_at = timezone.now() + timedelta(days=expires_in_days)

    token_obj = EventQRToken.objects.create(
        family=event.family,
        event=event,
        token_hash=token_h,
        label=label,
        expires_at=expires_at,
        max_uploads=max_uploads
    )

    return token_obj, raw_token


def _ensure_family_allows_guest_uploads(family):
    fam_settings = (family.settings or {}) if family else {}
    if str(fam_settings.get('privacy') or '').upper() == 'STRICT_PRIVATE' or fam_settings.get('allow_guest_uploads') is False:
        raise ValueError("Guest photo uploads are disabled by this family workspace's privacy settings.")


def inspect_event_qr_token(raw_token: str) -> Dict:
    """
    Inspects and validates an event QR token publicly.
    Returns full real event metadata from the database without exposing private workspace internals.
    """
    token_h = hash_token(raw_token)
    qr_token = EventQRToken.objects.filter(token_hash=token_h).select_related('event', 'event__created_by', 'family').first()

    if not qr_token or not qr_token.is_valid:
        raise ValueError("This QR code is invalid, expired, or has reached its upload limit.")

    _ensure_family_allows_guest_uploads(qr_token.family)

    event = qr_token.event
    if not event.enable_guest_uploads:
        raise ValueError("Guest photo uploads are currently disabled for this event.")

    eth = gregorian_to_ethiopian(event.start_datetime)
    return {
        "valid": True,
        "event_id": str(event.id),
        "event_slug": event.slug,
        "event_title": event.title,
        "title_amharic": event.title_amharic or "",
        "event_type": event.event_type,
        "description": event.description or "",
        "family_name": qr_token.family.name,
        "family_slug": qr_token.family.slug,
        "location": event.location_name or "",
        "location_address": event.location_address or "",
        "location_city": event.location_city or "",
        "location_country": event.location_country or "",
        "location_latitude": str(event.location_latitude) if event.location_latitude is not None else None,
        "location_longitude": str(event.location_longitude) if event.location_longitude is not None else None,
        "start_datetime": event.start_datetime.isoformat(),
        "end_datetime": event.end_datetime.isoformat() if event.end_datetime else None,
        "ethiopian_date": event.ethiopian_date or (eth['formatted_amharic'] if eth else ""),
        "ethiopian_date_english": eth['formatted_english'] if eth else "",
        "cover_image_url": event.cover_image_url or "",
        "host_name": event.created_by.full_name if event.created_by else qr_token.family.name,
        "require_moderation": event.require_guest_upload_moderation,
        "token_label": qr_token.label,
        "expires_at": qr_token.expires_at.isoformat() if qr_token.expires_at else None,
        "max_uploads": qr_token.max_uploads,
        "uploads_count": qr_token.uploads_count,
    }


def create_guest_upload_session(
    raw_token: str,
    guest_nickname: str = "Family Guest",
    ip_address: Optional[str] = None,
    user_agent: str = ""
) -> Tuple[GuestUploadSession, str]:
    """
    Initializes a temporary guest upload session for an attendee without requiring an account.
    """
    token_h = hash_token(raw_token)
    qr_token = EventQRToken.objects.filter(token_hash=token_h).select_related('event', 'family').first()

    if not qr_token or not qr_token.is_valid:
        raise ValueError("Cannot establish guest session: invalid or expired QR code.")

    _ensure_family_allows_guest_uploads(qr_token.family)

    if not qr_token.event.enable_guest_uploads:
        raise ValueError("Guest photo uploads are currently disabled for this event.")

    raw_session_token = f"kinkeep_sess_{secrets.token_urlsafe(32)}"
    session_h = hash_token(raw_session_token)
    expires_at = timezone.now() + timedelta(hours=24)

    session = GuestUploadSession.objects.create(
        qr_token=qr_token,
        session_token_hash=session_h,
        guest_nickname=guest_nickname.strip() or "Family Guest",
        ip_address=ip_address,
        user_agent=user_agent[:300],
        expires_at=expires_at
    )

    return session, raw_session_token


def verify_guest_session(session_token: str) -> GuestUploadSession:
    """Verifies a guest upload session token."""
    session_h = hash_token(session_token)
    session = GuestUploadSession.objects.filter(
        session_token_hash=session_h
    ).select_related('qr_token__event', 'qr_token__family').first()

    if not session or not session.is_valid:
        raise ValueError("Guest upload session has expired or is invalid.")

    return session
