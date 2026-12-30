from decimal import Decimal
from typing import Dict, Any, Tuple
from .base import BasePaymentProvider


class BankTransferPaymentProvider(BasePaymentProvider):
    """
    Manual Ethiopian Bank Transfer / Deposit adapter (CBE, Dashen, Awash).
    Unlike instant gateways, bank transfers MUST NEVER self-verify as COMPLETED.
    They remain PENDING until a Platform Super Admin verifies actual settlement evidence
    via the atomic reconciliation workflow.
    """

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
        return {
            "checkout_url": "",
            "provider_tx_id": reference,
            "is_sandbox": False,
            "raw_response": {
                "method": "BANK_TRANSFER",
                "instructions": "Transfer the exact amount to Adera (አደራ) Heritage PLC (CBE / Dashen / Awash) and submit the bank reference number for verification.",
            },
        }

    def verify_webhook_signature(
        self, payload_raw: bytes, headers: Dict[str, str]
    ) -> Tuple[bool, str]:
        return False, "Bank transfers do not accept automated webhook callbacks."

    def verify_transaction_status(self, reference: str, provider_tx_id: str = "") -> Tuple[bool, str, Dict[str, Any]]:
        return False, "Bank transfer awaits Platform Administrator verification of deposit evidence.", {}
