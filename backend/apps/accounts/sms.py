import logging
import os
import re
import requests
from django.conf import settings

logger = logging.getLogger(__name__)


def normalize_msisdn(phone_number: str) -> str:
    """
    Normalizes an Ethiopian or international phone number into SMSEthiopia's
    `msisdn` format (digits only, without leading `+`, e.g. `251911234567`).
    Returns an empty string when no plausible digits are present.
    """
    raw = (phone_number or '').strip()
    if not raw:
        return ''
    digits = re.sub(r'\D+', '', raw)
    if digits.startswith('00') and len(digits) > 4:
        digits = digits[2:]
    if len(digits) == 10 and digits.startswith(('09', '07')):
        digits = f"251{digits[1:]}"
    elif len(digits) == 9 and digits.startswith(('9', '7')):
        digits = f"251{digits}"
    if len(digits) < 9:
        return ''
    return digits


def deliver_sms(phone_number: str, text: str) -> dict:
    """
    Dispatches an SMS via SMSEthiopia (`SMSETHIOPIA_API_KEY`), with optional fallback
    to AfroMessage (`AFROMESSAGE_TOKEN`) or a generic webhook (`SMS_WEBHOOK_URL`).
    Never raises an unhandled exception so email/workflow delivery cannot fail on SMS errors.
    """
    raw_phone = (phone_number or '').strip()
    msisdn = normalize_msisdn(raw_phone)
    if not msisdn:
        return {"sent": False, "channel": "none", "msisdn": "", "sms_text": text}

    smsethiopia_key = (
        getattr(settings, 'SMSETHIOPIA_API_KEY', '') or os.getenv('SMSETHIOPIA_API_KEY', '')
    ).strip()
    smsethiopia_url = (
        getattr(settings, 'SMSETHIOPIA_API_URL', '')
        or os.getenv('SMSETHIOPIA_API_URL', '')
        or 'https://smsethiopia.com/api/sms/send'
    ).strip()

    if smsethiopia_key:
        try:
            resp = requests.post(
                smsethiopia_url,
                headers={
                    "KEY": smsethiopia_key,
                    "Content-Type": "application/json",
                },
                json={
                    "msisdn": msisdn,
                    "text": text,
                },
                timeout=10,
            )
            body = None
            try:
                body = resp.json()
            except Exception:
                body = None

            rejected = (
                isinstance(body, dict)
                and (
                    str(body.get('status') or '').lower() == 'error'
                    or body.get('success') is False
                )
            )
            if resp.ok and not rejected:
                logger.info("SMSEthiopia SMS sent cleanly to %s", msisdn)
                return {
                    "sent": True,
                    "channel": "smsethiopia",
                    "msisdn": msisdn,
                    "sms_text": text,
                }
            err_detail = (
                body.get('message') or body.get('error')
                if isinstance(body, dict)
                else f"HTTP {resp.status_code}"
            )
            logger.warning("SMSEthiopia SMS rejected for %s: %s", msisdn, err_detail)
            return {
                "sent": False,
                "channel": "smsethiopia",
                "msisdn": msisdn,
                "sms_text": text,
                "error": str(err_detail),
            }
        except Exception as exc:
            logger.warning("SMSEthiopia SMS dispatch failed for %s: %s", msisdn, exc)
            return {
                "sent": False,
                "channel": "smsethiopia",
                "msisdn": msisdn,
                "sms_text": text,
                "error": str(exc),
            }

    afro_token = (os.getenv('AFROMESSAGE_TOKEN') or '').strip()
    if afro_token:
        try:
            resp = requests.post(
                "https://api.afromessage.com/api/send",
                headers={"Authorization": f"Bearer {afro_token}", "Content-Type": "application/json"},
                json={
                    "to": raw_phone,
                    "message": text,
                    "sender": os.getenv('AFROMESSAGE_SENDER_ID', 'Adera'),
                },
                timeout=6,
            )
            if resp.ok:
                return {"sent": True, "channel": "afromessage", "msisdn": msisdn, "sms_text": text}
        except Exception as exc:
            logger.warning("AfroMessage SMS dispatch failed for %s: %s", raw_phone, exc)

    webhook_url = (os.getenv('SMS_WEBHOOK_URL') or '').strip()
    if webhook_url:
        try:
            resp = requests.post(
                webhook_url,
                json={"to": raw_phone, "msisdn": msisdn, "message": text, "text": text},
                timeout=6,
            )
            if resp.ok:
                return {"sent": True, "channel": "webhook", "msisdn": msisdn, "sms_text": text}
        except Exception as exc:
            logger.warning("Webhook SMS dispatch failed for %s: %s", raw_phone, exc)

    logger.info("SMS preview prepared for %s: %s", msisdn, text)
    return {"sent": False, "channel": "preview", "msisdn": msisdn, "sms_text": text}
