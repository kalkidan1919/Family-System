from typing import Dict, Type
from .base import BasePaymentProvider
from .chapa import ChapaPaymentProvider
from .telebirr import TelebirrPaymentProvider
from .stripe import StripePaymentProvider
from .bank_transfer import BankTransferPaymentProvider

PROVIDER_REGISTRY: Dict[str, Type[BasePaymentProvider]] = {
    'CHAPA': ChapaPaymentProvider,
    'TELEBIRR': TelebirrPaymentProvider,
    'STRIPE': StripePaymentProvider,
    'BANK_TRANSFER': BankTransferPaymentProvider,
}


def get_payment_provider(provider_name: str) -> BasePaymentProvider:
    """Factory returning the configured provider adapter instance."""
    normalized = (provider_name or 'CHAPA').upper()
    if normalized not in PROVIDER_REGISTRY:
        raise ValueError(f"Unsupported payment provider '{provider_name}'.")
    return PROVIDER_REGISTRY[normalized]()
