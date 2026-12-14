import os
import hmac
import hashlib
import json
import logging
from decimal import Decimal
from typing import Dict, Any, Tuple
import urllib.request
import urllib.error
from .base import BasePaymentProvider, is_payment_sandbox_mode

logger = logging.getLogger(__name__)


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
        self.has_live_key = bool(self.secret_key and not self.secret_key.startswith('CHASECK_TEST-mock'))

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
        parts = (customer_name or 'Family Member').split()
        first_name = parts[0] if parts else 'Family'
        last_name = parts[-1] if len(parts) > 1 else 'Member'

        payload = {
            "amount": str(amount),
            "currency": currency or "ETB",
            "email": customer_email or "billing@kinkeep.family",
            "first_name": first_name,
            "last_name": last_name,
            "tx_ref": reference,
            "callback_url": callback_url,
            "return_url": return_url,
            "customization": {
                "title": "KinKeep Heritage Vault",
                "description": f"Subscription plan payment: {reference}",
            },
        }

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
                            "is_sandbox": not self.secret_key.startswith('CHASECK-'),
                            "raw_response": data,
                        }
                    raise ValueError(data.get('message', 'Chapa initialization returned unsuccessful response.'))
            except Exception as exc:
                logger.error("Chapa transaction initialization failed for %s: %s", reference, exc)
                raise ValueError(f"Chapa gateway rejected initialization: {exc}") from exc

        if not is_payment_sandbox_mode():
            raise ValueError("CHAPA_SECRET_KEY must be configured when PAYMENT_SANDBOX_MODE is disabled.")

        sandbox_checkout = f"https://checkout.chapa.co/checkout/payment/{reference}?amount={amount}&currency={currency}"
        return {
            "checkout_url": sandbox_checkout,
            "provider_tx_id": f"CHAPA-{reference}",
            "is_sandbox": True,
            "raw_response": {"status": "sandbox", "data": {"checkout_url": sandbox_checkout}},
        }

    def verify_webhook_signature(
        self, payload_raw: bytes, headers: Dict[str, str]
    ) -> Tuple[bool, str]:
        received_sig = (
            headers.get('Chapa-Signature')
            or headers.get('chapa-signature')
            or headers.get('x-chapa-signature')
        )

        if self.webhook_secret:
            if not received_sig:
                return False, "Missing Chapa-Signature header."
            expected_sig = hmac.new(
                self.webhook_secret.encode('utf-8'),
                payload_raw,
                hashlib.sha256,
            ).hexdigest()
            if hmac.compare_digest(expected_sig, received_sig):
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
                    if data.get('status') == 'success' and str(tx_data.get('status', '')).lower() == 'success':
                        return True, "Verified with Chapa API.", tx_data
                    return False, data.get('message', 'Chapa verification returned non-success status.'), tx_data
            except Exception as exc:
                logger.error("Error querying Chapa verification API for %s: %s", reference, exc)
                return False, f"Chapa verification API request failed: {exc}", {}

        if is_payment_sandbox_mode():
            return True, "Verified (Sandbox Test Mode)", {"tx_ref": reference, "status": "success", "sandbox": True}
        return False, "Chapa live credentials are not configured.", {}
