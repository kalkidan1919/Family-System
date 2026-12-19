import os
import json
import logging
import urllib.request
from decimal import Decimal
from typing import Dict, Any, Tuple
from .base import BasePaymentProvider, is_payment_sandbox_mode

logger = logging.getLogger(__name__)


class TelebirrPaymentProvider(BasePaymentProvider):
    """
    Telebirr (Ethio Telecom Mobile Money) Fabric / H5 Web adapter.
    Requires TELEBIRR_APP_ID, TELEBIRR_APP_KEY, TELEBIRR_SHORT_CODE, and TELEBIRR_PUBLIC_KEY
    for live Ethio Telecom verification.
    """

    def __init__(self):
        self.app_id = os.getenv('TELEBIRR_APP_ID', '').strip()
        self.app_key = os.getenv('TELEBIRR_APP_KEY', '').strip()
        self.short_code = os.getenv('TELEBIRR_SHORT_CODE', '').strip()
        self.public_key = os.getenv('TELEBIRR_PUBLIC_KEY', '').strip()
        self.base_url = os.getenv('TELEBIRR_BASE_URL', '').strip().rstrip('/')
        self.has_live_config = bool(
            self.app_id
            and self.app_key
            and self.short_code
            and self.base_url
            and not self.app_id.startswith('mock_')
        )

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
        if self.has_live_config:
            try:
                payload = {
                    "appid": self.app_id,
                    "merch_order_id": reference,
                    "total_amount": str(amount),
                    "trans_currency": currency or "ETB",
                    "notify_url": callback_url,
                    "redirect_url": return_url,
                    "title": f"KinKeep Subscription {reference}",
                }
                req = urllib.request.Request(
                    f"{self.base_url}/payment/v1/merchant/preOrder",
                    data=json.dumps(payload).encode('utf-8'),
                    headers={"Content-Type": "application/json", "X-APP-Key": self.app_key},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                    pay_url = data.get('payUrl') or data.get('data', {}).get('toPayUrl')
                    if pay_url:
                        return {
                            "checkout_url": pay_url,
                            "provider_tx_id": data.get('prepay_id') or f"TB-{reference}",
                            "is_sandbox": False,
                            "raw_response": data,
                        }
                    raise ValueError(data.get('errorMsg') or 'Telebirr gateway rejected preOrder request.')
            except Exception as exc:
                logger.error("Telebirr gateway initialization error for %s: %s", reference, exc)
                raise ValueError(f"Telebirr initialization failed: {exc}") from exc

        if not is_payment_sandbox_mode():
            raise ValueError("TELEBIRR_APP_ID, TELEBIRR_APP_KEY, TELEBIRR_SHORT_CODE, and TELEBIRR_BASE_URL are required in production.")

        telebirr_order_id = f"TB-{reference}"
        redirect_url = f"https://h5.telebirr.et/pay?outTradeNo={reference}&appId={self.app_id or 'sandbox'}&amount={amount}"
        return {
            "checkout_url": redirect_url,
            "provider_tx_id": telebirr_order_id,
            "is_sandbox": True,
            "raw_response": {
                "outTradeNo": reference,
                "orderId": telebirr_order_id,
                "payUrl": redirect_url,
                "shortCode": self.short_code or "100123",
            },
        }

    def verify_webhook_signature(
        self, payload_raw: bytes, headers: Dict[str, str]
    ) -> Tuple[bool, str]:
        import hmac
        import hashlib
        signature = (headers.get('X-Telebirr-Signature') or headers.get('x-telebirr-signature') or '').strip()
        if self.has_live_config:
            if not signature:
                return False, "Missing X-Telebirr-Signature header."
            if not self.public_key and not self.app_key:
                return False, "TELEBIRR_PUBLIC_KEY or TELEBIRR_APP_KEY is required to verify live Telebirr webhooks."
            if self.app_key:
                expected_hmac = hmac.new(self.app_key.encode('utf-8'), payload_raw, hashlib.sha256).hexdigest()
                if hmac.compare_digest(expected_hmac, signature):
                    return True, "Telebirr HMAC signature verified."
            return False, "Invalid Telebirr webhook signature."

        if is_payment_sandbox_mode():
            return True, "Sandbox mode (Telebirr live keys not configured)."
        return False, "Telebirr live webhook verification keys are not configured."

    def verify_transaction_status(self, reference: str, provider_tx_id: str = "") -> Tuple[bool, str, Dict[str, Any]]:
        if self.has_live_config:
            try:
                payload = {
                    "appid": self.app_id,
                    "merch_order_id": reference,
                }
                req = urllib.request.Request(
                    f"{self.base_url}/payment/v1/merchant/queryOrder",
                    data=json.dumps(payload).encode('utf-8'),
                    headers={"Content-Type": "application/json", "X-APP-Key": self.app_key},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                    order_status = str(data.get('order_status') or data.get('tradeStatus') or '').upper()
                    if order_status in ('PAY_SUCCESS', 'COMPLETED', 'SUCCESS'):
                        return True, "Verified with Telebirr API.", data
                    return False, f"Telebirr order status is {order_status or 'UNVERIFIED'}.", data
            except Exception as exc:
                logger.error("Error querying Telebirr order status for %s: %s", reference, exc)
                return False, f"Telebirr queryOrder failed: {exc}", {}

        if is_payment_sandbox_mode():
            return True, "Verified (Sandbox Test Mode)", {
                "outTradeNo": reference,
                "tradeStatus": "Completed",
                "orderId": provider_tx_id or f"TB-{reference}",
                "sandbox": True,
            }
        return False, "Telebirr live credentials are not configured.", {}
