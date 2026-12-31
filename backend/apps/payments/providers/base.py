import os
import sys
from abc import ABC, abstractmethod
from decimal import Decimal
from typing import Any, Dict, Tuple
from django.conf import settings


def is_payment_sandbox_mode() -> bool:
    """
    Explicitly separates sandbox test mode from live production processing.
    Respects PAYMENT_SANDBOX_MODE env var first, defaults to True in local DEBUG or `manage.py test`,
    and defaults to False when running in production with DEBUG=False.
    """
    env_val = os.getenv('PAYMENT_SANDBOX_MODE')
    if env_val is not None:
        return env_val.lower() in ('true', '1', 't')
    if 'test' in sys.argv:
        return True
    return bool(getattr(settings, 'DEBUG', False))


class GatewayState:
    """Normalized outcome of a gateway verification call (returned as details['gateway_state'])."""
    PAID = 'PAID'
    PENDING = 'PENDING'          # Customer has not finished paying yet
    FAILED = 'FAILED'            # Gateway definitively reports failed / cancelled
    UNREACHABLE = 'UNREACHABLE'  # Network or gateway error: outcome unknown, safe to retry


class BasePaymentProvider(ABC):
    """
    Abstract interface for Adera payment methods (Chapa gateway and manual Bank Transfer).
    """

    @abstractmethod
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
        pass

    @abstractmethod
    def verify_webhook_signature(
        self, payload_raw: bytes, headers: Dict[str, str]
    ) -> Tuple[bool, str]:
        pass

    @abstractmethod
    def verify_transaction_status(self, reference: str, provider_tx_id: str = "") -> Tuple[bool, str, Dict[str, Any]]:
        pass
