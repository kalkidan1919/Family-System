import uuid
import logging
from decimal import Decimal, InvalidOperation
from datetime import timedelta
from typing import Dict, Any, Tuple
from urllib.parse import urlparse, parse_qsl, urlencode, urlunparse
from django.conf import settings
from django.utils import timezone
from django.db import transaction

from apps.families.models import Family
from apps.subscriptions.models import Plan, FamilySubscription, Invoice
from apps.payments.models import PaymentTransaction
from apps.payments.providers import get_payment_provider

logger = logging.getLogger(__name__)


def _append_query_params(url: str, extra: Dict[str, str]) -> str:
    parsed = urlparse(url)
    query_pairs = dict(parse_qsl(parsed.query, keep_blank_values=True))
    query_pairs.update({k: v for k, v in extra.items() if v})
    new_query = urlencode(query_pairs)
    return urlunparse((parsed.scheme, parsed.netloc, parsed.path, parsed.params, new_query, parsed.fragment))


def initiate_subscription_checkout(
    family: Family,
    user: Any,
    plan: Plan,
    provider_name: str,
    return_url: str = "",
    callback_url: str = "",
) -> Dict[str, Any]:
    """
    Creates an initiated payment transaction linked to the selected Plan and Family,
    and generates the hosted checkout URL via the configured gateway adapter.
    """
    provider_name = (provider_name or 'CHAPA').upper()
    if provider_name == 'BANK_TRANSFER':
        raise ValueError("Use the bank-transfer endpoint for manual bank transfer submissions.")

    if provider_name == 'STRIPE':
        currency = 'USD'
        amount = plan.price_usd
    else:
        currency = 'ETB'
        amount = plan.price_etb

    reference = f"KK-TX-{uuid.uuid4().hex[:12].upper()}"
    idempotency_key = f"IDEMP-{uuid.uuid4().hex}"

    frontend_base = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    backend_base = getattr(settings, 'BACKEND_URL', 'http://localhost:8000').rstrip('/')

    if not return_url:
        return_url = f"{frontend_base}/{family.slug}/billing/checkout?plan={plan.slug}"
    return_url = _append_query_params(return_url, {"tx_ref": reference, "payment_status": "returned"})
    if not callback_url:
        callback_url = f"{backend_base}/api/v1/payments/webhooks/{provider_name.lower()}/"

    with transaction.atomic():
        payment_tx = PaymentTransaction.objects.create(
            family=family,
            user=user if user and user.is_authenticated else None,
            subscription=getattr(family, 'subscription', None),
            plan=plan,
            provider=provider_name,
            reference=reference,
            amount=amount,
            currency=currency,
            status=PaymentTransaction.TransactionStatus.INITIATED,
            idempotency_key=idempotency_key,
        )

        provider = get_payment_provider(provider_name)
        customer_email = user.email if user and hasattr(user, 'email') else "billing@kinkeep.family"
        customer_name = getattr(user, 'full_name', 'Family Subscriber')

        init_result = provider.initialize_transaction(
            reference=reference,
            amount=amount,
            currency=currency,
            customer_email=customer_email,
            customer_name=customer_name,
            return_url=return_url,
            callback_url=callback_url,
            metadata={"family_id": str(family.id), "plan_id": str(plan.id), "plan_slug": plan.slug},
        )

        payment_tx.checkout_url = init_result.get('checkout_url', '')
        payment_tx.provider_tx_id = init_result.get('provider_tx_id', '')
        payment_tx.status = PaymentTransaction.TransactionStatus.PENDING
        payment_tx.save(update_fields=['checkout_url', 'provider_tx_id', 'status'])

    gateway_mode = "real_gateway"
    if hasattr(provider, "get_gateway_status"):
        gateway_mode = provider.get_gateway_status().get("mode", gateway_mode)

    return {
        "transaction_id": str(payment_tx.id),
        "reference": payment_tx.reference,
        "amount": str(payment_tx.amount),
        "currency": payment_tx.currency,
        "provider": payment_tx.provider,
        "plan_slug": plan.slug,
        "plan_name": plan.name,
        "checkout_url": payment_tx.checkout_url,
        "is_sandbox": bool(init_result.get('is_sandbox', False)),
        "gateway_mode": gateway_mode,
        "status": payment_tx.status,
    }


def initiate_bank_transfer_payment(
    family: Family,
    user: Any,
    plan: Plan,
    bank_name: str,
    bank_reference: str,
    evidence_note: str = "",
    currency: str = "ETB",
) -> PaymentTransaction:
    """
    Records a manual Bank Transfer payment submission in PENDING state.
    NEVER marks the payment COMPLETED or activates a subscription automatically.
    Requires Super Admin verification & reconciliation against bank statement evidence.
    """
    cleaned_ref = (bank_reference or '').strip()
    if len(cleaned_ref) < 4:
        raise ValueError("A valid bank transfer reference number (at least 4 characters) is required.")

    curr = (currency or 'ETB').upper()
    amount = plan.price_usd if curr == 'USD' else plan.price_etb
    reference = f"KK-TX-{uuid.uuid4().hex[:12].upper()}"
    idempotency_key = f"IDEMP-BANK-{uuid.uuid4().hex}"

    with transaction.atomic():
        payment_tx = PaymentTransaction.objects.create(
            family=family,
            user=user if user and user.is_authenticated else None,
            subscription=getattr(family, 'subscription', None),
            plan=plan,
            provider=PaymentTransaction.PaymentProvider.BANK_TRANSFER,
            reference=reference,
            provider_tx_id=cleaned_ref[:200],
            amount=amount,
            currency=curr,
            status=PaymentTransaction.TransactionStatus.PENDING,
            payment_method_type=(bank_name or 'Bank Transfer')[:50],
            idempotency_key=idempotency_key,
            webhook_payload={
                "submission_type": "BANK_TRANSFER",
                "bank_name": (bank_name or '').strip(),
                "submitted_reference": cleaned_ref,
                "evidence_note": (evidence_note or '').strip(),
                "plan_slug": plan.slug,
            },
        )
    return payment_tx


def _validate_amount_and_currency(
    payment_tx: PaymentTransaction,
    details: Dict[str, Any],
    payload_dict: Dict[str, Any],
    require_gateway_fields: bool = False,
) -> Tuple[bool, str]:
    from apps.payments.providers.base import is_payment_sandbox_mode

    reported_currency = details.get('currency') or payload_dict.get('currency')
    reported_amount = details.get('amount') if details.get('amount') is not None else payload_dict.get('amount')

    if require_gateway_fields or not is_payment_sandbox_mode():
        if not reported_currency:
            return False, "Missing verified payment currency from gateway response."
        if reported_amount is None or str(reported_amount).strip() == '':
            return False, "Missing verified payment amount from gateway response."

    if reported_currency and str(reported_currency).strip().upper() != payment_tx.currency.upper():
        return False, f"Currency mismatch: expected {payment_tx.currency}, got {reported_currency}."

    if reported_amount is not None and str(reported_amount).strip() != '':
        try:
            amt_dec = Decimal(str(reported_amount))
            if amt_dec < payment_tx.amount:
                return False, f"Amount mismatch: expected {payment_tx.amount}, received {amt_dec}."
        except InvalidOperation:
            return False, "Invalid reported payment amount."
    return True, ""


def _finalize_verified_payment(
    payment_tx: PaymentTransaction,
    provider_details: Dict[str, Any],
    callback_payload: Dict[str, Any] = None,
    require_gateway_fields: bool = False,
) -> Tuple[bool, str, Dict[str, Any]]:
    """
    Validates amount & currency inside a locked transaction row and activates
    the FamilySubscription + paid Invoice idempotently.
    Caller must hold select_for_update() inside transaction.atomic().
    """
    reference = payment_tx.reference
    callback_payload = callback_payload or {}

    if payment_tx.status == PaymentTransaction.TransactionStatus.COMPLETED:
        return True, "Already processed idempotently", {"reference": reference, "status": "COMPLETED"}

    amt_ok, amt_err = _validate_amount_and_currency(
        payment_tx,
        provider_details or {},
        callback_payload,
        require_gateway_fields=require_gateway_fields,
    )
    if not amt_ok:
        payment_tx.status = PaymentTransaction.TransactionStatus.FAILED
        payment_tx.error_message = amt_err
        payment_tx.webhook_payload = callback_payload or provider_details or {}
        payment_tx.save(update_fields=['status', 'error_message', 'webhook_payload', 'updated_at'])
        return False, amt_err, {}

    now = timezone.now()
    payment_tx.status = PaymentTransaction.TransactionStatus.COMPLETED
    payment_tx.completed_at = now
    update_fields = ['status', 'completed_at', 'webhook_payload', 'updated_at']
    if isinstance(provider_details, dict):
        gw_ref = str(
            provider_details.get('reference')
            or provider_details.get('ref_id')
            or provider_details.get('trade_no')
            or ''
        ).strip()
        if gw_ref and gw_ref != reference:
            payment_tx.provider_tx_id = gw_ref[:200]
            update_fields.append('provider_tx_id')
        method_type = str(
            provider_details.get('method')
            or provider_details.get('payment_method')
            or ''
        ).strip()
        if method_type:
            payment_tx.payment_method_type = method_type[:50]
            update_fields.append('payment_method_type')
    payment_tx.webhook_payload = {
        "callback": callback_payload,
        "verified": provider_details or {},
    }
    payment_tx.save(update_fields=update_fields)

    family = payment_tx.family
    plan = payment_tx.plan
    if not plan and payment_tx.subscription_id:
        plan = payment_tx.subscription.plan
    if not plan:
        plan = Plan.objects.filter(is_active=True).exclude(price_etb=0).first() or Plan.objects.first()

    period_duration = (
        timedelta(days=365)
        if plan and plan.billing_interval == Plan.BillingInterval.ANNUAL
        else timedelta(days=30)
    )
    period_end = now + period_duration

    subscription, _ = FamilySubscription.objects.update_or_create(
        family=family,
        defaults={
            'plan': plan,
            'status': FamilySubscription.SubscriptionStatus.ACTIVE,
            'currency': payment_tx.currency,
            'current_period_start': now,
            'current_period_end': period_end,
            'cancel_at_period_end': False,
            'canceled_at': None,
        },
    )
    payment_tx.subscription = subscription
    payment_tx.save(update_fields=['subscription'])

    invoice_number = f"INV-{now.year}-{uuid.uuid4().hex[:8].upper()}"
    invoice = Invoice.objects.create(
        family=family,
        subscription=subscription,
        invoice_number=invoice_number,
        amount=payment_tx.amount,
        currency=payment_tx.currency,
        status=Invoice.InvoiceStatus.PAID,
        paid_at=now,
        due_date=now,
        billing_period_start=now,
        billing_period_end=period_end,
        line_items=[
            {
                "description": f"{plan.name} Tier Subscription ({plan.get_billing_interval_display()})",
                "amount": float(payment_tx.amount),
                "storage_limit_gb": plan.storage_limit_gb,
                "member_limit": plan.member_limit,
            }
        ],
    )
    payment_tx.invoice = invoice
    payment_tx.save(update_fields=['invoice'])

    if family.status == Family.FamilyStatus.LOCKED_STORAGE_FULL:
        family.status = Family.FamilyStatus.ACTIVE
        family.save(update_fields=['status'])

    return True, "Payment verified and subscription activated successfully", {
        "reference": reference,
        "invoice_number": invoice_number,
        "subscription_status": subscription.status,
        "plan_name": plan.name,
        "plan_slug": plan.slug,
    }


def verify_and_complete_payment(
    reference: str,
    callback_payload: Dict[str, Any] = None,
) -> Tuple[bool, str, Dict[str, Any]]:
    """
    Server-side verification for checkout return redirects and GET callbacks.
    Queries the payment provider's verify endpoint directly instead of requiring
    webhook signature headers.
    """
    with transaction.atomic():
        payment_tx = PaymentTransaction.objects.select_for_update().filter(reference=reference).first()
        if not payment_tx:
            return False, f"Transaction '{reference}' not found.", {}

        if payment_tx.status == PaymentTransaction.TransactionStatus.COMPLETED:
            return True, "Payment already verified and completed.", {
                "reference": reference,
                "status": "COMPLETED",
            }

        if payment_tx.provider == PaymentTransaction.PaymentProvider.BANK_TRANSFER:
            return False, "Bank transfers require Platform Administrator verification.", {}

        provider = get_payment_provider(payment_tx.provider)
        is_verified, verify_msg, provider_details = provider.verify_transaction_status(
            reference=payment_tx.reference,
            provider_tx_id=payment_tx.provider_tx_id,
        )
        if not is_verified:
            return False, verify_msg or "Payment has not succeeded at gateway yet.", {}

        return _finalize_verified_payment(
            payment_tx=payment_tx,
            provider_details=provider_details or {},
            callback_payload=callback_payload or {"tx_ref": reference},
            require_gateway_fields=bool(getattr(provider, 'has_live_key', False) or getattr(provider, 'has_live_config', False)),
        )


def process_payment_webhook(
    provider_name: str,
    raw_payload: bytes,
    payload_dict: Dict[str, Any],
    headers: Dict[str, str],
) -> Tuple[bool, str, Dict[str, Any]]:
    """
    Cryptographically verifies and idempotently processes payment notifications from
    Chapa, Telebirr, or Stripe inside an atomic row lock.
    """
    try:
        provider = get_payment_provider(provider_name)
    except ValueError as exc:
        return False, str(exc), {}

    is_valid_sig, sig_msg = provider.verify_webhook_signature(raw_payload, headers)
    if not is_valid_sig:
        logger.warning("Rejected unverified webhook from %s: %s", provider_name, sig_msg)
        return False, f"Signature verification failed: {sig_msg}", {}

    reference = (
        payload_dict.get('tx_ref')
        or payload_dict.get('trx_ref')
        or payload_dict.get('outTradeNo')
        or payload_dict.get('client_reference_id')
        or payload_dict.get('reference')
        or (payload_dict.get('data', {}).get('tx_ref') if isinstance(payload_dict.get('data'), dict) else None)
    )
    if not reference:
        return False, "Missing transaction reference in webhook payload", {}

    reported_status = str(
        payload_dict.get('status')
        or (payload_dict.get('data', {}).get('status') if isinstance(payload_dict.get('data'), dict) else '')
        or ''
    ).lower()

    with transaction.atomic():
        payment_tx = PaymentTransaction.objects.select_for_update().filter(reference=reference).first()
        if not payment_tx:
            return False, f"Transaction '{reference}' not found", {}

        if payment_tx.status == PaymentTransaction.TransactionStatus.COMPLETED:
            return True, "Already processed idempotently", {"reference": reference, "status": "COMPLETED"}

        if reported_status in ('failed', 'cancelled', 'canceled', 'expired'):
            payment_tx.status = PaymentTransaction.TransactionStatus.FAILED
            payment_tx.error_message = f"Gateway reported payment status: {reported_status}"
            payment_tx.webhook_payload = payload_dict
            payment_tx.save(update_fields=['status', 'error_message', 'webhook_payload', 'updated_at'])
            return False, f"Payment {reported_status} at gateway.", {"reference": reference, "status": "FAILED"}

        is_verified, verify_msg, provider_details = provider.verify_transaction_status(
            reference=reference, provider_tx_id=payment_tx.provider_tx_id
        )
        if not is_verified:
            payment_tx.status = PaymentTransaction.TransactionStatus.FAILED
            payment_tx.error_message = verify_msg
            payment_tx.webhook_payload = payload_dict
            payment_tx.save(update_fields=['status', 'error_message', 'webhook_payload', 'updated_at'])
            return False, f"Server verification failed: {verify_msg}", {}

        return _finalize_verified_payment(
            payment_tx=payment_tx,
            provider_details=provider_details or {},
            callback_payload=payload_dict,
            require_gateway_fields=bool(getattr(provider, 'has_live_key', False) or getattr(provider, 'has_live_config', False)),
        )
