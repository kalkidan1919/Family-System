from datetime import datetime, time, timedelta
from decimal import Decimal
from typing import Any, Dict, Optional, Tuple
from django.db import connection
from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncDate, TruncMonth
from django.utils import timezone
from django.utils.dateparse import parse_date

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.platform_admin.serializers import AuditLogSerializer
from apps.families.models import Family, SuccessionActivationRequest
from apps.media_storage.models import MediaAsset
from apps.media_storage.services import get_platform_storage_overview
from apps.payments.models import PaymentTransaction
from apps.platform_admin.services import get_general_platform_settings
from apps.subscriptions.models import FamilySubscription, Plan
from apps.support.models import SupportTicket


def resolve_analytics_window(
    range_param: str = '30d',
    date_from_raw: Optional[str] = None,
    date_to_raw: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Parses standard dashboard date filters (`today`, `7d`, `30d`, `90d`, `1y`, `12m`, `all`, `custom`)
    and computes an aligned previous comparison window where applicable.
    """
    now = timezone.now()
    tz = timezone.get_current_timezone()
    norm = (range_param or '30d').strip().lower()
    if norm == '12m':
        norm = '1y'

    start_dt = None
    end_dt = now
    prev_start_dt = None
    prev_end_dt = None

    if norm == 'custom' or (date_from_raw or date_to_raw):
        if not date_from_raw or not date_to_raw:
            raise ValueError("Both date_from and date_to (YYYY-MM-DD) are required for custom range.")
        d_from = parse_date(str(date_from_raw).strip())
        d_to = parse_date(str(date_to_raw).strip())
        if not d_from or not d_to:
            raise ValueError("Invalid custom date format. Use YYYY-MM-DD.")
        if d_from > d_to:
            raise ValueError("Start date cannot be after end date.")
        if (d_to - d_from).days > 3660:
            raise ValueError("Custom date range cannot exceed 10 years.")
        start_dt = timezone.make_aware(datetime.combine(d_from, time.min), tz)
        end_dt = min(now, timezone.make_aware(datetime.combine(d_to, time.max), tz))
        norm = 'custom'
        span = end_dt - start_dt
        prev_end_dt = start_dt
        prev_start_dt = start_dt - span
    elif norm == 'today':
        start_dt = now.replace(hour=0, minute=0, second=0, microsecond=0)
        prev_end_dt = start_dt
        prev_start_dt = start_dt - timedelta(days=1)
    elif norm in ('7d', '30d', '90d', '1y'):
        days = {'7d': 7, '30d': 30, '90d': 90, '1y': 365}[norm]
        start_dt = now - timedelta(days=days)
        prev_end_dt = start_dt
        prev_start_dt = start_dt - timedelta(days=days)
    elif norm == 'all':
        start_dt = None
    else:
        raise ValueError("Unsupported range filter. Use today, 7d, 30d, 90d, 1y, all, or custom.")

    return {
        "range": norm,
        "start_dt": start_dt,
        "end_dt": end_dt,
        "prev_start_dt": prev_start_dt,
        "prev_end_dt": prev_end_dt,
        "date_from": start_dt.date().isoformat() if start_dt else None,
        "date_to": end_dt.date().isoformat() if end_dt else None,
    }


def _pct_change(current_val: float, previous_val: Optional[float]) -> Optional[float]:
    if previous_val is None:
        return None
    if previous_val == 0:
        return 100.0 if current_val > 0 else 0.0
    return round(((current_val - previous_val) / previous_val) * 100.0, 1)


def _in_window(qs, start_dt, end_dt, field: str = 'created_at'):
    if start_dt is not None:
        qs = qs.filter(**{f"{field}__gte": start_dt})
    if end_dt is not None:
        qs = qs.filter(**{f"{field}__lte": end_dt})
    return qs


def build_platform_analytics(
    range_param: str = '30d',
    date_from_raw: Optional[str] = None,
    date_to_raw: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Aggregates live PostgreSQL metrics across all platform domains for Super Admin analytics
    and feeds strictly aggregated (PII-free) summary data to the AI assistant.
    """
    now = timezone.now()
    window = resolve_analytics_window(range_param, date_from_raw, date_to_raw)
    start_dt = window['start_dt']
    end_dt = window['end_dt']
    prev_start_dt = window['prev_start_dt']
    prev_end_dt = window['prev_end_dt']

    # 1. Users
    users_qs = User.objects.filter(deleted_at__isnull=True)
    total_users = users_qs.count()
    active_users = users_qs.filter(status=User.AccountStatus.ACTIVE).count()
    inactive_users = users_qs.exclude(status=User.AccountStatus.ACTIVE).count()
    suspended_users = users_qs.filter(status=User.AccountStatus.SUSPENDED).count()
    pending_users = users_qs.filter(status=User.AccountStatus.PENDING).count()
    new_users_period = _in_window(users_qs, start_dt, end_dt).count()
    prev_new_users = (
        _in_window(users_qs, prev_start_dt, prev_end_dt).count() if prev_start_dt else None
    )
    new_users_30d = users_qs.filter(created_at__gte=now - timedelta(days=30)).count()

    # 2. Workspaces
    families_qs = Family.objects.all()
    total_families = families_qs.count()
    active_families = families_qs.filter(status=Family.FamilyStatus.ACTIVE).count()
    inactive_families = families_qs.exclude(status=Family.FamilyStatus.ACTIVE).count()
    suspended_families = families_qs.filter(status=Family.FamilyStatus.SUSPENDED).count()
    archived_families = families_qs.filter(status=Family.FamilyStatus.ARCHIVED).count()
    new_families_period = _in_window(families_qs, start_dt, end_dt).count()
    prev_new_families = (
        _in_window(families_qs, prev_start_dt, prev_end_dt).count() if prev_start_dt else None
    )
    new_families_30d = families_qs.filter(created_at__gte=now - timedelta(days=30)).count()

    # 3. Storage & Uploads
    storage_overview = get_platform_storage_overview()
    near_limit_workspaces = sum(1 for w in storage_overview['workspaces'] if w['near_limit'])
    uploads_period = _in_window(MediaAsset.objects.all(), start_dt, end_dt).count()

    # 4. Payments & Subscriptions (ETB and USD strictly separate)
    all_txs = PaymentTransaction.objects.all()
    completed_txs = all_txs.filter(status=PaymentTransaction.TransactionStatus.COMPLETED)
    etb_revenue = completed_txs.filter(currency='ETB').aggregate(total=Sum('amount'))['total'] or Decimal('0.00')
    usd_revenue = completed_txs.filter(currency='USD').aggregate(total=Sum('amount'))['total'] or Decimal('0.00')

    period_txs = _in_window(all_txs, start_dt, end_dt)
    period_completed_txs = period_txs.filter(status=PaymentTransaction.TransactionStatus.COMPLETED)
    period_etb_revenue = period_completed_txs.filter(currency='ETB').aggregate(total=Sum('amount'))['total'] or Decimal('0.00')
    period_usd_revenue = period_completed_txs.filter(currency='USD').aggregate(total=Sum('amount'))['total'] or Decimal('0.00')

    prev_etb_revenue = None
    prev_usd_revenue = None
    if prev_start_dt is not None:
        prev_completed = _in_window(completed_txs, prev_start_dt, prev_end_dt)
        prev_etb_revenue = prev_completed.filter(currency='ETB').aggregate(total=Sum('amount'))['total'] or Decimal('0.00')
        prev_usd_revenue = prev_completed.filter(currency='USD').aggregate(total=Sum('amount'))['total'] or Decimal('0.00')

    tx_status_counts = dict(period_txs.values_list('status').annotate(total=Count('id')))
    successful_payments_period = tx_status_counts.get(PaymentTransaction.TransactionStatus.COMPLETED, 0)
    failed_payments_period = tx_status_counts.get(PaymentTransaction.TransactionStatus.FAILED, 0)
    pending_payments_period = (
        tx_status_counts.get(PaymentTransaction.TransactionStatus.INITIATED, 0)
        + tx_status_counts.get(PaymentTransaction.TransactionStatus.PENDING, 0)
    )
    refunded_payments_period = tx_status_counts.get(PaymentTransaction.TransactionStatus.REFUNDED, 0)
    resolved_count = successful_payments_period + failed_payments_period
    payment_success_rate = round((successful_payments_period / resolved_count) * 100.0, 1) if resolved_count > 0 else 100.0

    failed_payments_count = all_txs.filter(status=PaymentTransaction.TransactionStatus.FAILED).count()
    pending_payments_count = all_txs.filter(
        status__in=[PaymentTransaction.TransactionStatus.INITIATED, PaymentTransaction.TransactionStatus.PENDING]
    ).count()

    provider_breakdown = [
        {
            "provider": row['provider'],
            "completed_count": row['completed_count'],
            "failed_count": row['failed_count'],
            "etb_total": str(row['etb_total'] or Decimal('0.00')),
            "usd_total": str(row['usd_total'] or Decimal('0.00')),
        }
        for row in period_txs.values('provider').annotate(
            completed_count=Count('id', filter=Q(status=PaymentTransaction.TransactionStatus.COMPLETED)),
            failed_count=Count('id', filter=Q(status=PaymentTransaction.TransactionStatus.FAILED)),
            etb_total=Sum('amount', filter=Q(status=PaymentTransaction.TransactionStatus.COMPLETED, currency='ETB')),
            usd_total=Sum('amount', filter=Q(status=PaymentTransaction.TransactionStatus.COMPLETED, currency='USD')),
        ).order_by('-completed_count')
    ]

    sub_counts = dict(FamilySubscription.objects.values_list('status').annotate(total=Count('id')))
    active_subscriptions = sub_counts.get(FamilySubscription.SubscriptionStatus.ACTIVE, 0)
    trialing_subscriptions = sub_counts.get(FamilySubscription.SubscriptionStatus.TRIALING, 0)
    past_due_subscriptions = sub_counts.get(FamilySubscription.SubscriptionStatus.PAST_DUE, 0)
    canceled_subscriptions = sub_counts.get(FamilySubscription.SubscriptionStatus.CANCELED, 0)
    expired_subscriptions = sub_counts.get(FamilySubscription.SubscriptionStatus.EXPIRED, 0)

    # Plan Distribution (all plans + active/total workspace subscriptions)
    plan_distribution = [
        {
            "id": str(plan.id),
            "name": plan.name,
            "slug": plan.slug,
            "billing_interval": plan.billing_interval,
            "price_etb": str(plan.price_etb),
            "price_usd": str(plan.price_usd),
            "total_subscriptions": plan.total_subs,
            "active_subscriptions": plan.active_subs,
            "trialing_subscriptions": plan.trialing_subs,
        }
        for plan in Plan.objects.annotate(
            total_subs=Count('subscriptions'),
            active_subs=Count(
                'subscriptions',
                filter=Q(subscriptions__status=FamilySubscription.SubscriptionStatus.ACTIVE),
            ),
            trialing_subs=Count(
                'subscriptions',
                filter=Q(subscriptions__status=FamilySubscription.SubscriptionStatus.TRIALING),
            ),
        ).order_by('-active_subs', '-total_subs', 'price_etb')
    ]

    # Monthly Revenue Trend
    trend_start = start_dt or (now - timedelta(days=365)).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    monthly_rows = (
        completed_txs.filter(created_at__gte=trend_start, created_at__lte=end_dt)
        .annotate(month=TruncMonth('created_at'))
        .values('month', 'currency')
        .annotate(total=Sum('amount'), tx_count=Count('id'))
        .order_by('month')
    )
    monthly_map: Dict[str, Dict[str, Any]] = {}
    for row in monthly_rows:
        if not row['month']:
            continue
        key = row['month'].strftime('%Y-%m')
        label = row['month'].strftime('%b %Y')
        entry = monthly_map.setdefault(
            key,
            {"month": label, "month_key": key, "etb": "0.00", "usd": "0.00", "tx_count": 0},
        )
        if row['currency'] == 'USD':
            entry['usd'] = str(row['total'] or Decimal('0.00'))
        else:
            entry['etb'] = str(row['total'] or Decimal('0.00'))
        entry['tx_count'] += row['tx_count'] or 0

    # Growth Series (Users & Workspaces)
    growth_start = (now - timedelta(days=180)).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if start_dt and start_dt < growth_start and window['range'] != 'all':
        growth_start = start_dt.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    user_month_rows = (
        users_qs.filter(created_at__gte=growth_start, created_at__lte=end_dt)
        .annotate(month=TruncMonth('created_at'))
        .values('month')
        .annotate(total=Count('id'))
        .order_by('month')
    )
    family_month_rows = (
        Family.objects.filter(created_at__gte=growth_start, created_at__lte=end_dt)
        .annotate(month=TruncMonth('created_at'))
        .values('month')
        .annotate(total=Count('id'))
        .order_by('month')
    )
    user_month_map = {r['month'].strftime('%Y-%m'): r['total'] for r in user_month_rows if r['month']}
    family_month_map = {r['month'].strftime('%Y-%m'): r['total'] for r in family_month_rows if r['month']}
    running_users = users_qs.filter(created_at__lt=growth_start).count()
    running_families = Family.objects.filter(created_at__lt=growth_start).count()

    monthly_growth = []
    cursor_year = growth_start.year
    cursor_month = growth_start.month
    for _ in range(13):
        key = f"{cursor_year:04d}-{cursor_month:02d}"
        if key > end_dt.strftime('%Y-%m'):
            break
        dt_label = datetime(cursor_year, cursor_month, 1).strftime('%b')
        running_users += user_month_map.get(key, 0)
        running_families += family_month_map.get(key, 0)
        monthly_growth.append({
            "month": dt_label,
            "month_key": key,
            "users": running_users,
            "workspaces": running_families,
            "new_users": user_month_map.get(key, 0),
            "new_workspaces": family_month_map.get(key, 0),
        })
        cursor_month += 1
        if cursor_month > 12:
            cursor_month = 1
            cursor_year += 1

    # 5. Platform Activity, Audit Breakdown & Operational Anomaly Alerts
    audit_period_qs = _in_window(AuditLog.objects.all(), start_dt, end_dt)
    audit_total_period = audit_period_qs.count()
    audit_by_action = [
        {"action": r['action'], "count": r['total']}
        for r in audit_period_qs.values('action').annotate(total=Count('id')).order_by('-total')[:10]
    ]
    activity_daily = [
        {"date": r['day'].isoformat(), "events": r['total']}
        for r in _in_window(
            AuditLog.objects.all(),
            start_dt or (now - timedelta(days=30)),
            end_dt,
        )
        .annotate(day=TruncDate('created_at'))
        .values('day')
        .annotate(total=Count('id'))
        .order_by('day')
        if r['day']
    ]

    failed_logins_24h = AuditLog.objects.filter(
        action__in=[
            AuditLog.ActionCategory.AUTH_LOGIN_FAILED,
            AuditLog.ActionCategory.AUTH_LOGIN_LOCKED,
        ],
        created_at__gte=now - timedelta(hours=24),
    ).count()
    rejected_webhooks_7d = AuditLog.objects.filter(
        action=AuditLog.ActionCategory.PAYMENT_WEBHOOK_REJECTED,
        created_at__gte=now - timedelta(days=7),
    ).count()

    open_tickets = SupportTicket.objects.filter(
        status__in=[SupportTicket.Status.OPEN, SupportTicket.Status.IN_PROGRESS]
    ).count()
    pending_successions = SuccessionActivationRequest.objects.filter(
        status=SuccessionActivationRequest.RequestStatus.PENDING_VERIFICATION
    ).count()

    alerts = []
    if failed_logins_24h >= 5:
        alerts.append({
            "severity": "warning",
            "code": "AUTH_SPIKE",
            "message": f"{failed_logins_24h} failed or locked login events recorded in the last 24 hours.",
        })
    if rejected_webhooks_7d > 0:
        alerts.append({
            "severity": "warning",
            "code": "WEBHOOK_REJECTED",
            "message": f"{rejected_webhooks_7d} payment webhook signature rejections in the last 7 days.",
        })
    if failed_payments_count > 0:
        alerts.append({
            "severity": "info",
            "code": "FAILED_PAYMENTS",
            "message": f"{failed_payments_count} failed payment transaction(s) available for review.",
        })
    if near_limit_workspaces > 0:
        alerts.append({
            "severity": "warning",
            "code": "STORAGE_NEAR_LIMIT",
            "message": f"{near_limit_workspaces} workspace(s) above 90% storage quota.",
        })
    if open_tickets > 0:
        alerts.append({
            "severity": "info",
            "code": "OPEN_SUPPORT_TICKETS",
            "message": f"{open_tickets} open or in-progress support ticket(s) awaiting review.",
        })

    db_ok = True
    try:
        connection.ensure_connection()
    except Exception:
        db_ok = False

    cfg = get_general_platform_settings()
    recent_logs = AuditLog.objects.all().order_by('-created_at')[:10]

    failed_qs = (
        PaymentTransaction.objects.filter(status=PaymentTransaction.TransactionStatus.FAILED)
        .select_related('family')
        .order_by('-created_at')[:5]
    )
    failed_payments = [
        {
            "id": str(tx.id),
            "reference": tx.reference,
            "family_name": tx.family.name if tx.family else "",
            "family_slug": tx.family.slug if tx.family else "",
            "amount": str(tx.amount),
            "currency": tx.currency,
            "provider": tx.provider,
            "failure_reason": (tx.error_message or f"{tx.provider} declined / failed").strip(),
            "status": tx.status,
            "created_at": tx.created_at.isoformat() if tx.created_at else None,
        }
        for tx in failed_qs
    ]

    return {
        "range": window['range'],
        "date_from": window['date_from'],
        "date_to": window['date_to'],
        "timezone": "UTC",
        "metrics": {
            "total_users": total_users,
            "active_users": active_users,
            "inactive_users": inactive_users,
            "suspended_users": suspended_users,
            "pending_users": pending_users,
            "new_users_30d": new_users_30d,
            "new_users_period": new_users_period,
            "users_growth_pct": _pct_change(new_users_period, prev_new_users),
            "total_families": total_families,
            "active_families": active_families,
            "inactive_families": inactive_families,
            "suspended_families": suspended_families,
            "archived_families": archived_families,
            "new_families_30d": new_families_30d,
            "new_families_period": new_families_period,
            "families_growth_pct": _pct_change(new_families_period, prev_new_families),
            "total_storage_bytes": storage_overview['total_bytes'],
            "total_storage_mb": storage_overview['total_mb'],
            "total_storage_gb": storage_overview['total_gb'],
            "total_files": storage_overview['total_files'],
            "uploads_period": uploads_period,
            "near_limit_workspaces": near_limit_workspaces,
            "default_storage_quota_gb": cfg.get("default_storage_quota_gb", 5),
            "revenue_etb": str(etb_revenue),
            "revenue_usd": str(usd_revenue),
            "revenue_period_etb": str(period_etb_revenue),
            "revenue_period_usd": str(period_usd_revenue),
            "revenue_etb_change_pct": _pct_change(float(period_etb_revenue), float(prev_etb_revenue)) if prev_etb_revenue is not None else None,
            "revenue_usd_change_pct": _pct_change(float(period_usd_revenue), float(prev_usd_revenue)) if prev_usd_revenue is not None else None,
            "active_subscriptions": active_subscriptions,
            "trialing_subscriptions": trialing_subscriptions,
            "past_due_subscriptions": past_due_subscriptions,
            "canceled_subscriptions": canceled_subscriptions,
            "expired_subscriptions": expired_subscriptions,
            "successful_payments_period": successful_payments_period,
            "failed_payments_period": failed_payments_period,
            "pending_payments_period": pending_payments_period,
            "refunded_payments_period": refunded_payments_period,
            "payment_success_rate_pct": payment_success_rate,
            "failed_payments_count": failed_payments_count,
            "pending_payments_count": pending_payments_count,
            "audit_events_period": audit_total_period,
            "failed_logins_24h": failed_logins_24h,
            "rejected_webhooks_7d": rejected_webhooks_7d,
            "open_tickets": open_tickets,
            "pending_successions": pending_successions,
        },
        "storage_by_type": storage_overview['by_type'],
        "plan_distribution": plan_distribution,
        "provider_breakdown": provider_breakdown,
        "monthly_revenue": list(monthly_map.values()),
        "monthly_growth": monthly_growth,
        "activity_by_action": audit_by_action,
        "activity_daily": activity_daily,
        "alerts": alerts,
        "failed_payments": failed_payments,
        "system_health": {
            "database_connected": db_ok,
            "maintenance_mode": bool(cfg.get("maintenance_mode", False)),
            "allow_registrations": bool(cfg.get("allow_registrations", True)),
        },
        "recent_audit_logs": AuditLogSerializer(recent_logs, many=True).data,
    }


def build_platform_ai_context(analytics_payload: Dict[str, Any]) -> Dict[str, Any]:
    """Extracts strictly aggregated, PII-free platform statistics for the Super Admin AI assistant."""
    return {
        "scope": "platform_wide",
        "range": analytics_payload.get("range"),
        "date_from": analytics_payload.get("date_from"),
        "date_to": analytics_payload.get("date_to"),
        "metrics": analytics_payload.get("metrics"),
        "plan_distribution": analytics_payload.get("plan_distribution"),
        "provider_breakdown": analytics_payload.get("provider_breakdown"),
        "storage_by_type": analytics_payload.get("storage_by_type"),
        "monthly_revenue": analytics_payload.get("monthly_revenue"),
        "monthly_growth": analytics_payload.get("monthly_growth"),
        "activity_by_action": analytics_payload.get("activity_by_action"),
        "alerts": analytics_payload.get("alerts"),
        "system_health": analytics_payload.get("system_health"),
    }
