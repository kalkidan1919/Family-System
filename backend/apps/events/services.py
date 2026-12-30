import hashlib
import secrets
from html import escape
from urllib.parse import quote
from django.conf import settings
from django.utils import timezone

from apps.accounts.services import _deliver_email, EmailDeliveryError  # noqa: F401
from apps.accounts.sms import deliver_sms
from apps.events.models import EventGuest
from apps.events.utils import gregorian_to_ethiopian


def hash_rsvp_token(raw_token: str) -> str:
    return hashlib.sha256((raw_token or '').strip().encode('utf-8')).hexdigest()


def issue_and_send_event_guest_invite(
    guest: EventGuest,
    inviter=None,
    personal_message: str = '',
) -> str:
    """
    Generates a secure RSVP token for an EventGuest, sends an email with
    Accept / Decline links via the configured transactional email provider,
    and records invitation_sent_at only after delivery succeeds.
    """
    to_email = (guest.email or '').strip()
    if not to_email:
        raise ValueError("A valid guest email address is required to send an event invitation.")

    raw_token = secrets.token_urlsafe(32)
    guest.rsvp_token_hash = hash_rsvp_token(raw_token)
    if personal_message is not None:
        cleaned_note = personal_message.strip()[:500]
        if cleaned_note:
            guest.personal_message = cleaned_note
    guest.save(update_fields=['rsvp_token_hash', 'personal_message'])

    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    rsvp_link = f"{frontend_url}/events/rsvp/{quote(raw_token)}"

    event = guest.event
    family = event.family
    host_name = (
        (inviter.full_name or inviter.email)
        if inviter
        else ((event.created_by.full_name or event.created_by.email) if event.created_by else "Your family host")
    )

    dt = timezone.localtime(event.start_datetime) if timezone.is_aware(event.start_datetime) else event.start_datetime
    date_display = dt.strftime("%A, %B %d, %Y at %I:%M %p") if dt else ""
    et_date = event.ethiopian_date or (gregorian_to_ethiopian(event.start_datetime)['formatted_amharic'] if event.start_datetime else "")
    venue_parts = [event.location_name, event.location_city, event.location_country]
    venue_display = ", ".join([p for p in venue_parts if p]) or "Venue TBA"

    greeting_name = (guest.full_name or '').strip() or "Guest"
    note_text = f"\nMessage from {host_name}: \"{guest.personal_message}\"\n" if guest.personal_message else ""

    subject = f"You're invited: {event.title} ({family.name})"
    text_body = (
        f"Hello {greeting_name},\n\n"
        f"{host_name} has invited you to \"{event.title}\" hosted by {family.name} on Adera.\n\n"
        f"Date: {date_display}" + (f" ({et_date})" if et_date else "") + "\n"
        f"Location: {venue_display}\n"
        f"{note_text}\n"
        f"Please respond whether you are coming or not using the link below:\n"
        f"{rsvp_link}\n"
    )

    safe_note_html = ""
    if guest.personal_message:
        safe_note_html = (
            f"<blockquote style=\"margin: 16px 0; padding: 12px 16px; background: #F6F1E9; "
            f"border-left: 3px solid #C18B58; font-style: italic; color: #343434;\">"
            f"{escape(guest.personal_message)}</blockquote>"
        )

    html_body = (
        f"<div style=\"font-family: Arial, sans-serif; color: #2B2B2B; max-width: 560px; margin: 0 auto; padding: 24px;\">"
        f"<p style=\"font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #C18B58; font-weight: bold;\">"
        f"{escape(family.name)} &middot; Event Invitation</p>"
        f"<h2 style=\"margin-top: 4px; color: #2B2B2B;\">{escape(event.title)}</h2>"
        f"<p>Hello {escape(greeting_name)},</p>"
        f"<p><strong>{escape(host_name)}</strong> has invited you to attend <strong>{escape(event.title)}</strong>.</p>"
        f"<div style=\"background: #FAF8F5; border: 1px solid #EAE3D6; border-radius: 10px; padding: 14px 16px; margin: 16px 0;\">"
        f"<p style=\"margin: 4px 0;\"><strong>Date:</strong> {escape(date_display)}"
        + (f" &middot; <span style=\"color:#C18B58;\">{escape(et_date)}</span>" if et_date else "")
        + f"</p>"
        f"<p style=\"margin: 4px 0;\"><strong>Location:</strong> {escape(venue_display)}</p>"
        f"</div>"
        f"{safe_note_html}"
        f"<p style=\"margin: 22px 0;\">"
        f"<a href=\"{escape(rsvp_link)}\" style=\"display: inline-block; background: #C18B58; color: #FFFFFF; "
        f"text-decoration: none; font-weight: bold; padding: 12px 22px; border-radius: 8px;\">"
        f"Accept or Decline Invitation"
        f"</a></p>"
        f"<p style=\"font-size: 12px; color: #736B5E;\">Or copy this link into your browser:<br/>"
        f"<a href=\"{escape(rsvp_link)}\" style=\"color: #C18B58;\">{escape(rsvp_link)}</a></p>"
        f"</div>"
    )

    _deliver_email(to_email, subject, text_body, html_body)
    guest.invitation_sent_at = timezone.now()
    guest.save(update_fields=['invitation_sent_at'])

    guest._sms_status = None
    if (guest.phone_number or '').strip():
        guest._sms_status = deliver_sms(
            guest.phone_number,
            f"Selam {greeting_name}, {host_name} invited you to \"{event.title}\" ({family.name}) on Adera. Please check your email ({to_email}) to accept or decline.",
        )

    return rsvp_link
