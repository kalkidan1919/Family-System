import logging
from decimal import Decimal
from typing import Any, Dict, Tuple
from django.conf import settings
from django.core.mail import send_mail
from django.db import OperationalError, ProgrammingError, transaction
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.audit.services import log_audit_event
from apps.families.models import Family
from apps.payments.models import PaymentTransaction
from apps.platform_admin.models import PlatformSetting
from apps.subscriptions.models import FamilySubscription

logger = logging.getLogger(__name__)

GENERAL_OPERATIONS_KEY = 'general_operations'
DEFAULT_GENERAL_SETTINGS: Dict[str, Any] = {
    'maintenance_mode': False,
    'maintenance_message': (
        'KinKeep is currently undergoing scheduled platform maintenance. '
        'Family archives are safe and access will resume shortly.'
    ),
    'allow_registrations': True,
    'default_storage_quota_gb': 5,
    'session_timeout_hours': 24,
}


def get_general_platform_settings() -> Dict[str, Any]:
    """
    Reads the persisted `general_operations` PlatformSetting merged with safe defaults.
    """
    merged = dict(DEFAULT_GENERAL_SETTINGS)
    try:
        setting = PlatformSetting.objects.filter(key=GENERAL_OPERATIONS_KEY).first()
        if setting and isinstance(setting.value, dict):
            for key, default_val in DEFAULT_GENERAL_SETTINGS.items():
                if key in setting.value and setting.value[key] is not None:
                    merged[key] = setting.value[key]
    except (OperationalError, ProgrammingError):
        return merged
    return merged


def is_maintenance_mode_enabled() -> Tuple[bool, str]:
    cfg = get_general_platform_settings()
    enabled = bool(cfg.get('maintenance_mode', False))
    message = str(cfg.get('maintenance_message') or DEFAULT_GENERAL_SETTINGS['maintenance_message']).strip()
    return enabled, message


def is_registration_allowed() -> bool:
    cfg = get_general_platform_settings()
    return bool(cfg.get('allow_registrations', True))


def dispatch_notice_email(recipient_email: str, subject: str, message: str) -> Tuple[bool, str]:
    """
    Best-effort official notice email dispatch via configured Django email backend.
    Returns (sent, note) without crashing if SMTP is unconfigured in local dev.
    """
    try:
        from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@kinkeep.family')
        send_mail(
            subject=subject,
            message=message,
            from_email=from_email,
            recipient_list=[recipient_email],
            fail_silently=False,
        )
        return True, "Email delivered via configured backend."
    except Exception as exc:
        logger.warning("Official notice email delivery skipped/failed for %s: %s", recipient_email, exc)
        return False, "Audit notice recorded; email transport unavailable in current environment."


class PaymentReconciliationError(Exception):
    def __init__(self, message: str, code: str = 'RECONCILIATION_ERROR', status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def reconcile_payment_transaction(
    *,
    payment_id: str,
    target_status: str,
    reason: str,
    verification_reference: str,
    actor,
    request=None,
) -> Tuple[PaymentTransaction, str]:
    """
    Safely reconciles an existing PaymentTransaction inside an atomic database lock.
    Rules enforced:
    - Never creates a new PaymentTransaction or FamilySubscription row.
    - Rejects duplicate completion of an already COMPLETED or REFUNDED transaction.
    - Preserves original reference and non-empty provider_tx_id.
    - Records old_status, new_status, actor, timestamp, reason, and verification_reference
      on both the transaction metadata and immutable AuditLog.
    """
    allowed_targets = {
        PaymentTransaction.TransactionStatus.COMPLETED,
        PaymentTransaction.TransactionStatus.FAILED,
    }
    normalized_target = (target_status or '').strip().upper()
    if normalized_target not in allowed_targets:
        raise PaymentReconciliationError(
            "Target reconciliation status must be COMPLETED or FAILED.",
            code="INVALID_TARGET_STATUS",
            status_code=400,
        )

    cleaned_reason = (reason or '').strip()
    cleaned_evidence = (verification_reference or '').strip()
    if len(cleaned_reason) < 5:
        raise PaymentReconciliationError(
            "A clear reconciliation reason (at least 5 characters) is required.",
            code="REASON_REQUIRED",
            status_code=400,
        )
    if normalized_target == PaymentTransaction.TransactionStatus.COMPLETED and len(cleaned_evidence) < 3:
        raise PaymentReconciliationError(
            "Verified gateway/bank settlement reference is required before marking a payment COMPLETED.",
            code="EVIDENCE_REQUIRED",
            status_code=400,
        )

    with transaction.atomic():
        tx = (
            PaymentTransaction.objects.select_for_update()
            .filter(id=payment_id)
            .first()
        )
        if not tx:
            raise PaymentReconciliationError("Payment transaction not found.", code="NOT_FOUND", status_code=404)

        old_status = tx.status
        if old_status == PaymentTransaction.TransactionStatus.COMPLETED:
            raise PaymentReconciliationError(
                "This payment transaction is already COMPLETED and cannot be processed again.",
                code="DUPLICATE_PAYMENT_RECONCILIATION",
                status_code=409,
            )
        if old_status == PaymentTransaction.TransactionStatus.REFUNDED:
            raise PaymentReconciliationError(
                "Refunded transactions cannot be altered via reconciliation.",
                code="REFUNDED_IMMUTABLE",
                status_code=409,
            )
        if old_status == normalized_target:
            raise PaymentReconciliationError(
                f"Transaction is already in {old_status} status.",
                code="NO_STATUS_CHANGE",
                status_code=400,
            )

        now = timezone.now()
        payload = dict(tx.webhook_payload) if isinstance(tx.webhook_payload, dict) else {}
        history = list(payload.get('reconciliations', [])) if isinstance(payload.get('reconciliations'), list) else []
        history.append({
            'old_status': old_status,
            'new_status': normalized_target,
            'reconciled_by': actor.email,
            'reconciled_by_id': str(actor.id),
            'timestamp': now.isoformat(),
            'reason': cleaned_reason,
            'verification_reference': cleaned_evidence,
        })
        payload['reconciliations'] = history

        tx.status = normalized_target
        tx.webhook_payload = payload
        update_fields = ['status', 'webhook_payload', 'updated_at']

        if normalized_target == PaymentTransaction.TransactionStatus.COMPLETED:
            tx.completed_at = tx.completed_at or now
            update_fields.append('completed_at')
            if not tx.provider_tx_id and cleaned_evidence:
                tx.provider_tx_id = cleaned_evidence
                update_fields.append('provider_tx_id')
            # Only update existing linked subscription status if it exists and is not active;
            # never fabricate/create a new FamilySubscription or Invoice.
            if tx.subscription_id and tx.subscription.status != FamilySubscription.SubscriptionStatus.ACTIVE:
                tx.subscription.status = FamilySubscription.SubscriptionStatus.ACTIVE
                tx.subscription.save(update_fields=['status', 'updated_at'])
            if tx.family_id and tx.family.status == Family.FamilyStatus.LOCKED_STORAGE_FULL:
                tx.family.status = Family.FamilyStatus.ACTIVE
                tx.family.save(update_fields=['status'])
        elif normalized_target == PaymentTransaction.TransactionStatus.FAILED:
            tx.error_message = cleaned_reason
            update_fields.append('error_message')

        tx.save(update_fields=update_fields)

        log_audit_event(
            action=AuditLog.ActionCategory.PAYMENT_RECONCILED,
            target_type='PaymentTransaction',
            target_id=str(tx.id),
            target_label=f"{tx.reference} ({tx.provider})",
            actor=actor,
            details={
                'old_status': old_status,
                'new_status': normalized_target,
                'amount': str(tx.amount),
                'currency': tx.currency,
                'provider': tx.provider,
                'provider_tx_id': tx.provider_tx_id,
                'verification_reference': cleaned_evidence,
                'reason': cleaned_reason,
            },
            request=request,
        )

    return tx, old_status
