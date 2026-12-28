import os
import re
import hmac
import hashlib
import json
import logging
from decimal import Decimal
from typing import Dict, Any, Tuple
from urllib.parse import urlparse
import urllib.request
import urllib.error
from .base import BasePaymentProvider, is_payment_sandbox_mode

logger = logging.getLogger(__name__)


def _is_placeholder_secret(val: str) -> bool:
    lowered = (val or '').strip().lower()
    if not lowered:
        return True
    return (
        lowered.startswith('chaseck_test-mock')
        or 'replace-with' in lowered
        or lowered in ('your-chapa-secret-key', 'your-webhook-secret')
    )


def _extract_http_error_message(exc: urllib.error.HTTPError) -> str:
    try:
        raw_body = exc.read().decode('utf-8', errors='replace')
        data = json.loads(raw_body)
        if isinstance(data, dict):
            msg = data.get('message')
            if isinstance(msg, dict):
                return json.dumps(msg)
            if msg:
                return str(msg)
        return raw_body[:300] or str(exc)
    except Exception:
        return str(exc)


class ChapaPaymentProvider(BasePaymentProvider):
    """
    Chapa Ethiopian Payment Gateway adapter.
    Documentation: https://developer.chapa.co
    Supports: CBEBirr, Telebirr via Chapa, Awash, Bank Cards, Amole.
    """

    def __init__(self):
        self.secret_key = os.getenv('CHAPA_SECRET_KEY', '').strip()
        self.webhook_secret = os.getenv('CHAPA_WEBHOOK_SECRET', '').strip()
        self.base_url = os.getenv('CHAPA_BASE_URL', 'https://api.chapa.co/v1').rstrip('/')
        self.has_live_key = not _is_placeholder_secret(self.secret_key)
        self.has_webhook_secret = not _is_placeholder_secret(self.webhook_secret)

    def get_gateway_status(self) -> Dict[str, Any]:
        if self.has_live_key:
            is_test_key = self.secret_key.startswith('CHASECK_TEST-')
            mode = 'chapa_test_api' if is_test_key else 'chapa_live_api'
        else:
            mode = 'unconfigured'
        return {
            "provider": "CHAPA",
            "configured": self.has_live_key,
            "mode": mode,
            "webhook_secret_configured": self.has_webhook_secret,
            "sandbox_mode": is_payment_sandbox_mode(),
        }

    def initialize_transaction(
        self,
        reference: str,
        amount: Decimal,
        currency: str,
        customer_email: str,
        customer_name: str,
        return_url: str,
        callback_url: str,
        metadata: Dict[str, Any] = None,
    ) -> Dict[str, Any]:
        if Decimal(str(amount)) <= 0:
            raise ValueError("Chapa payment amount must be greater than zero.")

        parts = (customer_name or 'Family Member').split()
        first_name = parts[0] if parts else 'Family'
        last_name = parts[-1] if len(parts) > 1 else 'Member'
        safe_desc = re.sub(r'[^A-Za-z0-9\-_.\s]', ' ', f"Subscription plan payment {reference}").strip()

        payload: Dict[str, Any] = {
            "amount": str(amount),
            "currency": (currency or "ETB").upper(),
            "email": customer_email or "billing@kinkeep.family",
            "first_name": first_name,
            "last_name": last_name,
            "tx_ref": reference,
            "return_url": return_url,
            "customization": {
                "title": "KinKeep Plan",
                "description": safe_desc[:80],
            },
        }
        parsed_cb = urlparse(callback_url or "")
        if callback_url and parsed_cb.hostname not in ("localhost", "127.0.0.1", "::1", None):
            payload["callback_url"] = callback_url
        if metadata:
            payload["meta"] = metadata

        if self.has_live_key:
            try:
                req = urllib.request.Request(
                    f"{self.base_url}/transaction/initialize",
                    data=json.dumps(payload).encode('utf-8'),
                    headers={
                        "Authorization": f"Bearer {self.secret_key}",
                        "Content-Type": "application/json",
                    },
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                    if data.get('status') == 'success' and isinstance(data.get('data'), dict) and data['data'].get('checkout_url'):
                        return {
                            "checkout_url": data['data']['checkout_url'],
                            "provider_tx_id": reference,
                            "is_sandbox": self.secret_key.startswith('CHASECK_TEST-'),
                            "raw_response": data,
                        }
                    raise ValueError(data.get('message', 'Chapa initialization returned unsuccessful response.'))
            except urllib.error.HTTPError as exc:
                err_msg = _extract_http_error_message(exc)
                logger.error("Chapa HTTP error on initialize %s: %s", reference, err_msg)
                raise ValueError(f"Chapa gateway rejected initialization: {err_msg}") from exc
            except Exception as exc:
                logger.error("Chapa transaction initialization failed for %s: %s", reference, exc)
                raise ValueError(f"Chapa gateway rejected initialization: {exc}") from exc

        raise ValueError(
            "Chapa API key (CHAPA_SECRET_KEY) is not configured. Configure a Chapa Test or Live Secret Key "
            "(CHASECK_TEST-... or CHASECK_LIVE-...) to redirect to checkout.chapa.co, or use Manual Bank Transfer."
        )

    def verify_webhook_signature(
        self, payload_raw: bytes, headers: Dict[str, str]
    ) -> Tuple[bool, str]:
        x_chapa_sig = headers.get('x-chapa-signature') or headers.get('X-Chapa-Signature')
        chapa_sig = headers.get('Chapa-Signature') or headers.get('chapa-signature')

        if self.has_webhook_secret:
            if not x_chapa_sig and not chapa_sig:
                return False, "Missing Chapa signature header."
            payload_sig = hmac.new(
                self.webhook_secret.encode('utf-8'),
                payload_raw,
                hashlib.sha256,
            ).hexdigest()
            if x_chapa_sig:
                if hmac.compare_digest(payload_sig, x_chapa_sig):
                    return True, "Chapa cryptographic signature verified."
                return False, "Invalid Chapa webhook cryptographic signature."
            # Fallback for Chapa-Signature header which signs the secret itself in some Chapa webhooks
            secret_sig = hmac.new(
                self.webhook_secret.encode('utf-8'),
                self.webhook_secret.encode('utf-8'),
                hashlib.sha256,
            ).hexdigest()
            if hmac.compare_digest(payload_sig, chapa_sig) or hmac.compare_digest(secret_sig, chapa_sig):
                return True, "Chapa cryptographic signature verified."
            return False, "Invalid Chapa webhook cryptographic signature."

        if is_payment_sandbox_mode():
            return True, "Sandbox mode (no CHAPA_WEBHOOK_SECRET configured)."
        return False, "CHAPA_WEBHOOK_SECRET must be configured in production."

    def verify_transaction_status(self, reference: str, provider_tx_id: str = "") -> Tuple[bool, str, Dict[str, Any]]:
        if self.has_live_key:
            try:
                req = urllib.request.Request(
                    f"{self.base_url}/transaction/verify/{reference}",
                    headers={
                        "Authorization": f"Bearer {self.secret_key}",
                        "Content-Type": "application/json",
                    },
                    method="GET",
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                    tx_data = data.get('data') or {}
                    if tx_data.get('tx_ref') and str(tx_data.get('tx_ref')).strip() != reference:
                        return False, "Chapa verification transaction reference mismatch.", tx_data
                    if data.get('status') == 'success' and str(tx_data.get('status', '')).lower() == 'success':
                        return True, "Verified with Chapa API.", tx_data
                    return False, data.get('message', 'Chapa verification returned non-success status.'), tx_data
            except urllib.error.HTTPError as exc:
                err_msg = _extract_http_error_message(exc)
                logger.error("Chapa HTTP error verifying %s: %s", reference, err_msg)
                return False, f"Chapa verification failed: {err_msg}", {}
            except Exception as exc:
                logger.error("Error querying Chapa verification API for %s: %s", reference, exc)
                return False, f"Chapa verification API request failed: {exc}", {}

        return False, "Chapa API key (CHAPA_SECRET_KEY) is not configured; payment cannot be verified with Chapa.", {}
