from typing import Dict, Type
from .base import BasePaymentProvider
from .chapa import ChapaPaymentProvider
from .bank_transfer import BankTransferPaymentProvider

# Chapa is Adera's only online payment gateway (it already covers Telebirr, CBEBirr and cards).
# TELEBIRR and STRIPE remain as PaymentTransaction choices purely so historical ledger rows stay readable.
PROVIDER_REGISTRY: Dict[str, Type[BasePaymentProvider]] = {
    'CHAPA': ChapaPaymentProvider,
    'BANK_TRANSFER': BankTransferPaymentProvider,
}


def get_payment_provider(provider_name: str) -> BasePaymentProvider:
    """Factory returning the configured provider adapter instance."""
    normalized = (provider_name or 'CHAPA').upper()
    if normalized not in PROVIDER_REGISTRY:
        raise ValueError(f"Unsupported payment provider '{provider_name}'. Online payments are processed by Chapa.")
    return PROVIDER_REGISTRY[normalized]()
