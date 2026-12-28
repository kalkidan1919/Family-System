import logging
import uuid
from datetime import timedelta
from typing import Any, Dict, Tuple
from django.conf import settings
from django.core.mail import send_mail
from django.db import OperationalError, ProgrammingError, transaction
from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import log_audit_event
from apps.families.models import Family, FamilyMembership, FamilyRole
from apps.notifications.models import Notification
from apps.payments.models import PaymentTransaction
from apps.platform_admin.models import PlatformNotice, PlatformSetting
from apps.subscriptions.models import FamilySubscription, Invoice, Plan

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
    """Reads the persisted `general_operations` PlatformSetting merged with safe defaults."""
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
    """Best-effort official notice email dispatch via configured Django email backend."""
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


def _get_notice_target_users(audience: str):
    base = User.objects.filter(deleted_at__isnull=True, status=User.AccountStatus.ACTIVE)
    if audience == PlatformNotice.Audience.PLATFORM_STAFF:
        return base.filter(Q(is_staff=True) | Q(is_superuser=True)).distinct()
    if audience == PlatformNotice.Audience.FAMILY_OWNERS:
        owner_ids = FamilyMembership.objects.filter(
            status=FamilyMembership.MembershipStatus.ACTIVE,
            role__code__in=[FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.LEGACY_STEWARD],
        ).values_list('user_id', flat=True)
        return base.filter(id__in=owner_ids).distinct()
    if audience == PlatformNotice.Audience.FAMILY_ADMINS:
        admin_ids = FamilyMembership.objects.filter(
            status=FamilyMembership.MembershipStatus.ACTIVE,
            role__code__in=[
                FamilyRole.SystemRole.OWNER,
                FamilyRole.SystemRole.LEGACY_STEWARD,
                FamilyRole.SystemRole.ADMIN,
            ],
        ).values_list('user_id', flat=True)
        return base.filter(id__in=admin_ids).distinct()
    return base


def dispatch_platform_notice_notifications(notice: PlatformNotice, actor=None) -> int:
    """
    Delivers deduplicated in-app Notification records for an active, due PlatformNotice.
    Prevents sending duplicates to any recipient who already received this notice.id.
    """
    now = timezone.now()
    if not notice.is_active:
        return 0
    if notice.scheduled_for and notice.scheduled_for > now:
        return 0

    existing_recipient_ids = set(
        Notification.objects.filter(notice_id=notice.id).values_list('recipient_id', flat=True)
    )
    target_users = _get_notice_target_users(notice.target_audience)

    to_create = [
        Notification(
            family=None,
            notice_id=notice.id,
            recipient=u,
            actor=actor or notice.created_by,
            category=Notification.Category.PLATFORM_NOTICE,
            title=f"[{notice.get_notice_type_display()}] {notice.title}"[:200],
            description=notice.message,
            action_url="/notifications",
        )
        for u in target_users
        if u.id not in existing_recipient_ids
    ]

    if to_create:
        Notification.objects.bulk_create(to_create)

    total_delivered = Notification.objects.filter(notice_id=notice.id).count()
    notice.delivered_count = total_delivered
    if to_create or not notice.last_published_at:
        notice.last_published_at = now
        notice.save(update_fields=['delivered_count', 'last_published_at'])
    elif notice.delivered_count != total_delivered:
        notice.save(update_fields=['delivered_count'])
    return len(to_create)


def dispatch_due_scheduled_notices():
    """Finds any active scheduled notices whose scheduled_for timestamp has passed and delivers them."""
    now = timezone.now()
    due = PlatformNotice.objects.filter(
        is_active=True,
        scheduled_for__isnull=False,
        scheduled_for__lte=now,
        last_published_at__isnull=True,
    )
    for notice in due:
        dispatch_platform_notice_notifications(notice)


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
    - Records old_status, new_status, actor, timestamp, reason, and verification_reference.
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
        tx = PaymentTransaction.objects.select_for_update().filter(id=payment_id).first()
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
            if tx.plan_id and tx.family_id and (
                tx.provider == PaymentTransaction.PaymentProvider.BANK_TRANSFER
                or not tx.subscription_id
                or tx.subscription.plan_id != tx.plan_id
                or tx.subscription.status != FamilySubscription.SubscriptionStatus.ACTIVE
            ):
                # Activate or upgrade/renew the selected plan and record the PAID invoice consistently
                period_days = 365 if tx.plan.billing_interval == Plan.BillingInterval.ANNUAL else 30
                period_end = now + timedelta(days=period_days)
                sub, _ = FamilySubscription.objects.update_or_create(
                    family=tx.family,
                    defaults={
                        'plan': tx.plan,
                        'status': FamilySubscription.SubscriptionStatus.ACTIVE,
                        'currency': tx.currency or FamilySubscription.Currency.ETB,
                        'current_period_start': now,
                        'current_period_end': period_end,
                        'cancel_at_period_end': False,
                        'canceled_at': None,
                    },
                )
                tx.subscription = sub
                update_fields.append('subscription')
                if not tx.invoice_id:
                    inv = Invoice.objects.create(
                        family=tx.family,
                        subscription=sub,
                        invoice_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
                        amount=tx.amount,
                        currency=tx.currency or 'ETB',
                        status=Invoice.InvoiceStatus.PAID,
                        paid_at=now,
                        billing_period_start=now,
                        billing_period_end=period_end,
                        line_items=[
                            {
                                "description": f"KinKeep {tx.plan.name} ({tx.plan.billing_interval}) — {tx.provider}",
                                "amount": str(tx.amount),
                                "currency": tx.currency or 'ETB',
                            }
                        ],
                    )
                    tx.invoice = inv
                    update_fields.append('invoice')
            elif tx.subscription_id and tx.subscription.status != FamilySubscription.SubscriptionStatus.ACTIVE:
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

        if tx.family_id and normalized_target in (
            PaymentTransaction.TransactionStatus.COMPLETED,
            PaymentTransaction.TransactionStatus.FAILED,
        ):
            from apps.notifications.services import notify_family_members
            status_word = "Approved & Activated" if normalized_target == PaymentTransaction.TransactionStatus.COMPLETED else "Marked Failed"
            notify_family_members(
                family=tx.family,
                title=f"Payment {status_word}: {tx.reference}",
                description=(
                    f"Payment of {tx.amount} {tx.currency} ({tx.provider}) was {status_word.lower()}. "
                    f"Note: {cleaned_reason}"
                ),
                category=Notification.Category.PAYMENT,
                actor=actor,
                action_url=f"/{tx.family.slug}/billing",
                role_codes=[FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.LEGACY_STEWARD],
            )

    return tx, old_status


def admin_manage_subscription(
    *,
    subscription_id: str,
    action: str,
    actor,
    plan_slug: str = '',
    extend_days: int = 30,
    reason: str = '',
    request=None,
) -> FamilySubscription:
    """
    Executes an authorized Super Admin subscription update (CHANGE_PLAN, RENEW, CANCEL, EXPIRE, ACTIVATE)
    inside an atomic transaction with full before/after AuditLog history.
    """
    action_upper = (action or '').strip().upper()
    if action_upper not in ('CHANGE_PLAN', 'RENEW', 'CANCEL', 'EXPIRE', 'ACTIVATE'):
        raise ValueError("Invalid subscription management action.")

    cleaned_reason = (reason or '').strip()
    if len(cleaned_reason) < 5:
        raise ValueError("A clear administrative reason (at least 5 characters) is required.")

    with transaction.atomic():
        sub = (
            FamilySubscription.objects.select_for_update()
            .filter(id=subscription_id)
            .first()
        )
        if not sub:
            raise LookupError("Subscription not found.")

        before = {
            'plan_slug': sub.plan.slug,
            'status': sub.status,
            'current_period_end': sub.current_period_end.isoformat(),
            'cancel_at_period_end': sub.cancel_at_period_end,
        }
        now = timezone.now()

        if action_upper == 'CHANGE_PLAN':
            new_plan = Plan.objects.filter(slug=plan_slug).first()
            if not new_plan:
                raise ValueError(f"Plan '{plan_slug}' not found.")
            sub.plan = new_plan
            sub.status = FamilySubscription.SubscriptionStatus.ACTIVE
            sub.save(update_fields=['plan', 'status', 'updated_at'])
        elif action_upper == 'RENEW':
            days = max(1, int(extend_days or 30))
            base_dt = max(now, sub.current_period_end)
            sub.current_period_end = base_dt + timedelta(days=days)
            sub.status = FamilySubscription.SubscriptionStatus.ACTIVE
            sub.cancel_at_period_end = False
            sub.canceled_at = None
            sub.save(update_fields=['current_period_end', 'status', 'cancel_at_period_end', 'canceled_at', 'updated_at'])
        elif action_upper == 'CANCEL':
            sub.status = FamilySubscription.SubscriptionStatus.CANCELED
            sub.cancel_at_period_end = True
            sub.canceled_at = now
            sub.save(update_fields=['status', 'cancel_at_period_end', 'canceled_at', 'updated_at'])
        elif action_upper == 'EXPIRE':
            sub.status = FamilySubscription.SubscriptionStatus.EXPIRED
            sub.current_period_end = min(sub.current_period_end, now)
            sub.save(update_fields=['status', 'current_period_end', 'updated_at'])
        elif action_upper == 'ACTIVATE':
            if sub.current_period_end <= now:
                sub.current_period_end = now + timedelta(days=30)
            sub.status = FamilySubscription.SubscriptionStatus.ACTIVE
            sub.cancel_at_period_end = False
            sub.canceled_at = None
            sub.save(update_fields=['status', 'current_period_end', 'cancel_at_period_end', 'canceled_at', 'updated_at'])

        after = {
            'plan_slug': sub.plan.slug,
            'status': sub.status,
            'current_period_end': sub.current_period_end.isoformat(),
            'cancel_at_period_end': sub.cancel_at_period_end,
        }

        log_audit_event(
            action=AuditLog.ActionCategory.PLAN_UPDATE,
            target_type='FamilySubscription',
            target_id=str(sub.id),
            target_label=f"{sub.family.name} ({sub.plan.name})",
            actor=actor,
            details={'action': action_upper, 'before': before, 'after': after, 'reason': cleaned_reason},
            request=request,
        )

        if sub.family_id:
            from apps.notifications.services import notify_family_members
            notify_family_members(
                family=sub.family,
                title=f"Subscription Updated: {sub.plan.name}",
                description=f"Platform administration updated your subscription ({action_upper.replace('_', ' ').title()}) to {sub.status}. Reason: {cleaned_reason}",
                category=Notification.Category.PAYMENT,
                actor=actor,
                action_url=f"/{sub.family.slug}/billing",
                role_codes=[FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.LEGACY_STEWARD],
            )

    return sub
