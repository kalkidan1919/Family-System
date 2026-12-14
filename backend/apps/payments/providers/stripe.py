import os
import hmac
import hashlib
import json
import logging
import urllib.parse
import urllib.request
from decimal import Decimal
from typing import Dict, Any, Tuple
from .base import BasePaymentProvider, is_payment_sandbox_mode

logger = logging.getLogger(__name__)


class StripePaymentProvider(BasePaymentProvider):
    """
    Stripe Checkout Sessions REST adapter for international payments (USD).
    Uses official Stripe REST endpoints when STRIPE_SECRET_KEY is configured.
    """

    def __init__(self):
        self.secret_key = os.getenv('STRIPE_SECRET_KEY', '').strip()
        self.webhook_secret = os.getenv('STRIPE_WEBHOOK_SECRET', '').strip()
        self.has_live_key = bool(self.secret_key and not self.secret_key.startswith('sk_test_mock'))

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
        if self.has_live_key:
            try:
                unit_amount = int((amount * Decimal('100')).to_integral_value())
                form_data = urllib.parse.urlencode({
                    "mode": "payment",
                    "client_reference_id": reference,
                    "customer_email": customer_email or "billing@kinkeep.family",
                    "success_url": return_url,
                    "cancel_url": callback_url or return_url,
                    "line_items[0][quantity]": "1",
                    "line_items[0][price_data][currency]": (currency or "usd").lower(),
                    "line_items[0][price_data][unit_amount]": str(unit_amount),
                    "line_items[0][price_data][product_data][name]": f"KinKeep Subscription ({reference})",
                }).encode('utf-8')
                req = urllib.request.Request(
                    "https://api.stripe.com/v1/checkout/sessions",
                    data=form_data,
                    headers={
                        "Authorization": f"Bearer {self.secret_key}",
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                    if data.get('id') and data.get('url'):
                        return {
                            "checkout_url": data['url'],
                            "provider_tx_id": data['id'],
                            "is_sandbox": self.secret_key.startswith('sk_test_'),
                            "raw_response": data,
                        }
                    raise ValueError("Stripe did not return a valid checkout session URL.")
            except Exception as exc:
                logger.error("Stripe checkout session creation failed for %s: %s", reference, exc)
                raise ValueError(f"Stripe checkout initialization failed: {exc}") from exc

        if not is_payment_sandbox_mode():
            raise ValueError("STRIPE_SECRET_KEY must be configured when PAYMENT_SANDBOX_MODE is disabled.")

        stripe_session_id = f"cs_test_{reference}"
        checkout_url = f"https://checkout.stripe.com/pay/{stripe_session_id}"
        return {
            "checkout_url": checkout_url,
            "provider_tx_id": stripe_session_id,
            "is_sandbox": True,
            "raw_response": {
                "id": stripe_session_id,
                "url": checkout_url,
                "client_reference_id": reference,
            },
        }

    def verify_webhook_signature(
        self, payload_raw: bytes, headers: Dict[str, str]
    ) -> Tuple[bool, str]:
        stripe_sig = headers.get('Stripe-Signature') or headers.get('stripe-signature')
        if self.webhook_secret and not self.webhook_secret.startswith('whsec_mock'):
            if not stripe_sig:
                return False, "Missing Stripe-Signature header."
            parts = {}
            for item in stripe_sig.split(','):
                if '=' in item:
                    k, v = item.split('=', 1)
                    parts[k.strip()] = v.strip()
            ts = parts.get('t')
            v1 = parts.get('v1')
            if not ts or not v1:
                return False, "Malformed Stripe-Signature header."
            signed_payload = f"{ts}.{payload_raw.decode('utf-8', errors='ignore')}".encode('utf-8')
            expected = hmac.new(self.webhook_secret.encode('utf-8'), signed_payload, hashlib.sha256).hexdigest()
            if hmac.compare_digest(expected, v1):
                return True, "Stripe webhook signature verified."
            return False, "Invalid Stripe webhook signature."

        if is_payment_sandbox_mode():
            return True, "Sandbox mode (no live STRIPE_WEBHOOK_SECRET configured)."
        return False, "STRIPE_WEBHOOK_SECRET must be configured in production."

    def verify_transaction_status(self, reference: str, provider_tx_id: str = "") -> Tuple[bool, str, Dict[str, Any]]:
        if self.has_live_key and provider_tx_id:
            try:
                req = urllib.request.Request(
                    f"https://api.stripe.com/v1/checkout/sessions/{provider_tx_id}",
                    headers={"Authorization": f"Bearer {self.secret_key}"},
                    method="GET",
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                    if data.get('payment_status') == 'paid':
                        amt_total = Decimal(str(data.get('amount_total', 0))) / Decimal('100')
                        return True, "Verified with Stripe API.", {
                            "status": "complete",
                            "client_reference_id": reference,
                            "amount": str(amt_total),
                            "currency": str(data.get('currency', 'usd')).upper(),
                        }
                    return False, f"Stripe session payment_status is {data.get('payment_status')}.", data
            except Exception as exc:
                logger.error("Stripe session verification failed for %s: %s", reference, exc)
                return False, f"Stripe verification failed: {exc}", {}

        if is_payment_sandbox_mode():
            return True, "Verified (Sandbox Test Mode)", {"status": "complete", "client_reference_id": reference, "sandbox": True}
        return False, "Stripe live credentials are not configured.", {}
