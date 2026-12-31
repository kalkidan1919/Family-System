import uuid
import logging
from decimal import Decimal, InvalidOperation
from typing import Dict, Any, Tuple
from urllib.parse import urlparse, parse_qsl, urlencode, urlunparse
from django.conf import settings
from django.utils import timezone
from django.db import transaction

from apps.families.models import Family
from apps.subscriptions.models import Plan, FamilySubscription, Invoice
from apps.payments.models import PaymentTransaction
from apps.payments.providers import get_payment_provider
from apps.payments.providers.base import GatewayState
from apps.subscriptions.services import compute_paid_period

logger = logging.getLogger(__name__)


def _append_query_params(url: str, extra: Dict[str, str]) -> str:
    parsed = urlparse(url)
    query_pairs = dict(parse_qsl(parsed.query, keep_blank_values=True))
    query_pairs.update({k: v for k, v in extra.items() if v})
    new_query = urlencode(query_pairs)
    return urlunparse((parsed.scheme, parsed.netloc, parsed.path, parsed.params, new_query, parsed.fragment))


def _sanitize_return_url(raw_return_url: str, default_url: str) -> str:
    """Restricts checkout return_url strictly to Adera's own allowed frontend origins (prevents open redirects)."""
    val = (raw_return_url or '').strip()
    if not val:
        return default_url
    parsed = urlparse(val)
    if parsed.scheme not in ('http', 'https') or not parsed.netloc:
        return default_url
    req_origin = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"
    allowed = set()
    for raw in [getattr(settings, 'FRONTEND_URL', 'http://localhost:3000')] + list(getattr(settings, 'CORS_ALLOWED_ORIGINS', []) or []):
        p = urlparse(str(raw or '').strip())
        if p.scheme and p.netloc:
            allowed.add(f"{p.scheme.lower()}://{p.netloc.lower()}")
    return val if req_origin in allowed else default_url


def initiate_subscription_checkout(
    family: Family,
    user: Any,
    plan: Plan,
    provider_name: str,
    return_url: str = "",
    callback_url: str = "",
    idempotency_key: str = "",
) -> Dict[str, Any]:
    """
    Creates an initiated payment transaction linked to the selected Plan and Family,
    and generates the hosted checkout URL via the configured gateway adapter.
    """
    provider_name = (provider_name or 'CHAPA').upper()
    if provider_name == 'BANK_TRANSFER':
        raise ValueError("Use the bank-transfer endpoint for manual bank transfer submissions.")

    # Raises ValueError for anything other than the enabled gateway (Chapa)
    provider = get_payment_provider(provider_name)
    currency = 'ETB'
    amount = plan.price_etb

    if amount is None or amount <= 0:
        raise ValueError("Selected plan has an invalid zero amount for checkout.")

    clean_idemp = (idempotency_key or '').strip()[:100]
    if clean_idemp:
        existing_tx = PaymentTransaction.objects.filter(
            family=family,
            idempotency_key=clean_idemp,
            provider=provider_name,
            plan=plan,
            status__in=[PaymentTransaction.TransactionStatus.INITIATED, PaymentTransaction.TransactionStatus.PENDING],
        ).order_by('-created_at').first()
        if existing_tx and existing_tx.checkout_url:
            return {
                "transaction_id": str(existing_tx.id),
                "reference": existing_tx.reference,
                "amount": str(existing_tx.amount),
                "currency": existing_tx.currency,
                "provider": existing_tx.provider,
                "plan_slug": plan.slug,
                "plan_name": plan.name,
                "checkout_url": existing_tx.checkout_url,
                "is_sandbox": False,
                "gateway_mode": "real_gateway",
                "status": existing_tx.status,
            }

    reference = f"KK-TX-{uuid.uuid4().hex[:12].upper()}"
    stored_idempotency_key = clean_idemp or f"IDEMP-{uuid.uuid4().hex}"

    frontend_base = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    backend_base = getattr(settings, 'BACKEND_URL', 'http://localhost:8000').rstrip('/')

    default_ret = f"{frontend_base}/{family.slug}/billing/checkout?plan={plan.slug}"
    safe_return = _sanitize_return_url(return_url, default_ret)
    return_url = _append_query_params(safe_return, {"tx_ref": reference, "payment_status": "returned"})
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
            idempotency_key=stored_idempotency_key,
        )

        customer_email = user.email if user and hasattr(user, 'email') else "billing@adera.family"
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
    idempotency_key: str = "",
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
    if amount is None or amount <= 0:
        raise ValueError("Selected plan has an invalid zero amount for bank transfer.")

    dup_ref = PaymentTransaction.objects.filter(
        provider=PaymentTransaction.PaymentProvider.BANK_TRANSFER,
        provider_tx_id__iexact=cleaned_ref[:200],
        status__in=[PaymentTransaction.TransactionStatus.PENDING, PaymentTransaction.TransactionStatus.COMPLETED],
    ).exists()
    if dup_ref:
        raise ValueError("This bank transfer reference has already been submitted and is pending or completed.")

    clean_idemp = (idempotency_key or '').strip()[:100]
    if clean_idemp:
        existing_bank = PaymentTransaction.objects.filter(
            family=family,
            idempotency_key=clean_idemp,
            provider=PaymentTransaction.PaymentProvider.BANK_TRANSFER,
        ).first()
        if existing_bank:
            return existing_bank

    reference = f"KK-TX-{uuid.uuid4().hex[:12].upper()}"
    stored_idempotency_key = clean_idemp or f"IDEMP-BANK-{uuid.uuid4().hex}"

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
            idempotency_key=stored_idempotency_key,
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

    # Never fall back to caller-controlled query/body payload for authoritative amount/currency
    reported_currency = details.get('currency') or details.get('trans_currency')
    reported_amount = details.get('amount')
    if reported_amount is None:
        reported_amount = details.get('total_amount')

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

    if payment_tx.status == PaymentTransaction.TransactionStatus.REFUNDED:
        return False, "Refunded transactions cannot be re-activated.", {"reference": reference, "status": "REFUNDED"}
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

    period_start, period_end = compute_paid_period(family, plan, now)

    # A same-plan renewal bills only the added time; the subscription keeps its original start
    billing_start = period_end - plan.period_length

    subscription, _ = FamilySubscription.objects.update_or_create(
        family=family,
        defaults={
            'plan': plan,
            'status': FamilySubscription.SubscriptionStatus.ACTIVE,
            'currency': payment_tx.currency,
            'current_period_start': period_start,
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
        billing_period_start=billing_start,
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

    if payment_tx.user_id:
        from apps.notifications.models import Notification
        from apps.notifications.services import create_notification
        create_notification(
            family=family,
            recipient=payment_tx.user,
            category=Notification.Category.PAYMENT,
            title="Payment Received",
            description=(
                f"{payment_tx.currency} {payment_tx.amount} for {plan.name} was confirmed. "
                f"Your plan is active until {period_end:%d %b %Y}."
            ),
            action_url=f"/{family.slug}/billing",
        )

    return True, "Payment verified and subscription activated successfully", {
        "reference": reference,
        "invoice_number": invoice_number,
        "subscription_status": subscription.status,
        "plan_name": plan.name,
        "plan_slug": plan.slug,
    }


def _mark_payment_failed(payment_tx: PaymentTransaction, message: str, payload: Dict[str, Any]) -> None:
    payment_tx.status = PaymentTransaction.TransactionStatus.FAILED
    payment_tx.error_message = message
    payment_tx.webhook_payload = payload
    payment_tx.save(update_fields=['status', 'error_message', 'webhook_payload', 'updated_at'])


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

        if payment_tx.status == PaymentTransaction.TransactionStatus.REFUNDED:
            return False, "Refunded transactions cannot be re-activated.", {"gateway_state": GatewayState.FAILED}

        try:
            provider = get_payment_provider(payment_tx.provider)
        except ValueError as exc:
            return False, str(exc), {"gateway_state": GatewayState.UNREACHABLE}
        is_verified, verify_msg, provider_details = provider.verify_transaction_status(
            reference=payment_tx.reference,
            provider_tx_id=payment_tx.provider_tx_id,
        )
        if not is_verified:
            gateway_state = (provider_details or {}).get('gateway_state', GatewayState.UNREACHABLE)
            if gateway_state == GatewayState.FAILED:
                _mark_payment_failed(payment_tx, verify_msg, provider_details or {})
            return False, verify_msg or "Payment has not succeeded at gateway yet.", {"gateway_state": gateway_state}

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
    Chapa inside an atomic row lock. The webhook body only identifies the transaction: the
    outcome always comes from Chapa's verify API.
    """
    try:
        provider = get_payment_provider(provider_name)
    except ValueError as exc:
        return False, str(exc), {}

    is_valid_sig, sig_msg = provider.verify_webhook_signature(raw_payload, headers)
    if not is_valid_sig:
        logger.warning("Rejected unverified webhook from %s: %s", provider_name, sig_msg)
        try:
            from apps.audit.models import AuditLog
            from apps.audit.services import log_audit_event
            log_audit_event(
                action=AuditLog.ActionCategory.PAYMENT_WEBHOOK_REJECTED,
                target_type='PaymentProvider',
                target_id=provider_name,
                target_label=provider_name,
                details={'reason': sig_msg},
            )
        except Exception:
            pass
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
        payment_tx = (
            PaymentTransaction.objects.select_for_update()
            .filter(reference=reference, provider=provider_name.upper())
            .first()
        )
        if not payment_tx:
            return False, f"Transaction '{reference}' not found for provider {provider_name.upper()}", {}

        if payment_tx.status == PaymentTransaction.TransactionStatus.REFUNDED:
            return False, "Refunded transactions cannot be re-activated.", {"reference": reference, "status": "REFUNDED"}
        if payment_tx.status == PaymentTransaction.TransactionStatus.COMPLETED:
            return True, "Already processed idempotently", {"reference": reference, "status": "COMPLETED"}

        is_verified, verify_msg, provider_details = provider.verify_transaction_status(
            reference=reference, provider_tx_id=payment_tx.provider_tx_id
        )
        if not is_verified:
            gateway_state = (provider_details or {}).get('gateway_state', GatewayState.UNREACHABLE)
            reported_failure = any(word in reported_status for word in ('fail', 'cancel', 'expired'))
            if gateway_state == GatewayState.FAILED or (
                gateway_state == GatewayState.PENDING and reported_failure
            ):
                _mark_payment_failed(payment_tx, verify_msg, payload_dict)
                return False, verify_msg, {"reference": reference, "status": "FAILED"}
            # Still pending, or Chapa unreachable: keep the payment open so a retry can complete it
            return False, f"Payment not confirmed yet: {verify_msg}", {"reference": reference, "status": payment_tx.status}

        return _finalize_verified_payment(
            payment_tx=payment_tx,
            provider_details=provider_details or {},
            callback_payload=payload_dict,
            require_gateway_fields=bool(getattr(provider, 'has_live_key', False) or getattr(provider, 'has_live_config', False)),
        )
