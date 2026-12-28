import csv
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Any
from django.db import connection, transaction
from django.db.models import Sum, Count, Q
from django.db.models.functions import TruncMonth
from django.http import HttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from drf_spectacular.utils import extend_schema

from apps.accounts.models import User, UserSession
from apps.families.models import Family, SuccessionActivationRequest
from apps.families.legacy_services import platform_admin_review_succession_request
from apps.media_storage.models import MediaAsset
from apps.media_storage.services import (
    get_platform_storage_overview,
    reconcile_platform_storage,
)
from apps.notifications.models import Notification
from apps.subscriptions.models import Plan, FamilySubscription
from apps.payments.models import PaymentTransaction
from apps.audit.models import AuditLog
from apps.audit.services import log_audit_event
from apps.support.models import SupportTicket, SupportTicketMessage
from apps.platform_admin.models import PlatformNotice, PlatformSetting
from apps.platform_admin.permissions import IsPlatformSuperAdmin, IsPlatformRootSuperuser
from apps.platform_admin.services import (
    GENERAL_OPERATIONS_KEY,
    PaymentReconciliationError,
    admin_manage_subscription,
    dispatch_due_scheduled_notices,
    dispatch_notice_email,
    dispatch_platform_notice_notifications,
    get_general_platform_settings,
    reconcile_payment_transaction,
)
from apps.platform_admin.serializers import (
    AdminPaymentTransactionSerializer,
    AdminPlanSerializer,
    AdminSubscriptionSerializer,
    AdminUserDetailSerializer,
    AdminUserListSerializer,
    AdminWorkspaceDetailSerializer,
    AdminWorkspaceListSerializer,
    AuditLogSerializer,
    PlatformNoticeSerializer,
    PlatformSettingSerializer,
    SupportTicketDetailSerializer,
    SupportTicketSerializer,
)
from apps.common.pagination import StandardResultsSetPagination
from apps.common.responses import success_response


def _error_response(code: str, message: str, status_code: int = status.HTTP_400_BAD_REQUEST, details=None):
    payload = {
        "success": False,
        "error": {
            "code": code,
            "message": message,
        },
    }
    if details is not None:
        payload["error"]["details"] = details
    return Response(payload, status=status_code)


def _paginated_response(queryset, request, serializer_class, extra=None):
    paginator = StandardResultsSetPagination()
    page = paginator.paginate_queryset(queryset, request)
    serialized = serializer_class(page, many=True).data if page is not None else serializer_class(queryset, many=True).data
    pagination_meta = (
        {
            "count": paginator.page.paginator.count,
            "total_pages": paginator.page.paginator.num_pages,
            "current_page": paginator.page.number,
            "page_size": paginator.get_page_size(request),
            "next": paginator.get_next_link(),
            "previous": paginator.get_previous_link(),
        }
        if page is not None
        else {
            "count": len(serialized),
            "total_pages": 1,
            "current_page": 1,
            "page_size": len(serialized),
            "next": None,
            "previous": None,
        }
    )
    payload = {
        "success": True,
        "message": "Operation completed successfully.",
        "data": serialized,
        "pagination": pagination_meta,
    }
    if extra:
        payload.update(extra)
    return Response(payload, status=status.HTTP_200_OK)


def _parse_iso_dt_or_date(raw: str, end_of_day: bool = False):
    cleaned = (raw or '').strip()
    if not cleaned:
        return None
    dt = parse_datetime(cleaned)
    if dt:
        return timezone.make_aware(dt) if timezone.is_naive(dt) else dt
    d = parse_date(cleaned)
    if d:
        base = datetime(d.year, d.month, d.day, 23, 59, 59) if end_of_day else datetime(d.year, d.month, d.day, 0, 0, 0)
        return timezone.make_aware(base)
    return None


class HealthCheckView(APIView):
    """
    Lightweight unauthenticated health probe for Render / load balancers / CI post-deploy checks.
    Verifies PostgreSQL connectivity without exposing sensitive config values.
    """
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        from django.conf import settings as django_settings
        from apps.media_storage.object_store import is_object_storage_enabled

        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        except Exception:
            return Response(
                {
                    "success": False,
                    "data": {"status": "unhealthy", "database": "unreachable"},
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return success_response(
            data={
                "status": "healthy",
                "database": "connected",
                "environment": getattr(django_settings, "ENVIRONMENT", "development"),
                "storage_backend": "s3" if is_object_storage_enabled() else "local",
            }
        )


def _csv_safe(value: Any) -> str:
    """Neutralizes spreadsheet formula injection (=, +, -, @, TAB, CR) in exported CSV cells."""
    text = '' if value is None else str(value)
    if text and text[0] in ('=', '+', '-', '@', '\t', '\r'):
        return "'" + text
    return text


def _parse_strict_bool(raw: Any) -> bool:
    """Parses strict booleans without letting 'false' evaluate to True."""
    if isinstance(raw, bool):
        return raw
    if isinstance(raw, int) and raw in (0, 1):
        return bool(raw)
    if isinstance(raw, str):
        norm = raw.strip().lower()
        if norm in ('true', '1', 'yes'):
            return True
        if norm in ('false', '0', 'no'):
            return False
    raise ValueError("Expected a valid boolean value (true or false).")


class PlatformPublicStatusView(APIView):
    """
    Public read-only operational status endpoint used by Maintenance Gate, Registration Gate,
    and active due ALL_USERS Platform Notice banners. Never leaks staff/internal notices.
    """
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        cfg = get_general_platform_settings()
        now = timezone.now()
        notices = (
            PlatformNotice.objects.filter(
                is_active=True,
                target_audience=PlatformNotice.Audience.ALL_USERS,
            )
            .filter(Q(scheduled_for__isnull=True) | Q(scheduled_for__lte=now))
            .order_by('-created_at')[:5]
        )
        return success_response(data={
            "maintenance_mode": bool(cfg.get("maintenance_mode", False)),
            "maintenance_message": cfg.get("maintenance_message", ""),
            "allow_registrations": bool(cfg.get("allow_registrations", True)),
            "active_notices": PlatformNoticeSerializer(notices, many=True).data,
        })


class AdminDashboardStatsView(APIView):
    """
    Real UTC-consistent platform analytics across users, workspaces, subscriptions,
    verified revenue (ETB and USD strictly separate), storage usage, plans, and audit events.
    Supports `?range=today|7d|30d|90d|1y|12m|all|custom&date_from=YYYY-MM-DD&date_to=YYYY-MM-DD`.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        from apps.common.ai_insights import get_active_ai_provider
        from apps.platform_admin.analytics import build_platform_analytics

        range_param = request.query_params.get('range', '30d')
        date_from = request.query_params.get('date_from')
        date_to = request.query_params.get('date_to')
        try:
            payload = build_platform_analytics(
                range_param=range_param,
                date_from_raw=date_from,
                date_to_raw=date_to,
            )
        except ValueError as exc:
            return _error_response("VALIDATION_ERROR", str(exc), status.HTTP_400_BAD_REQUEST)

        active_provider = get_active_ai_provider()
        payload["ai_configured"] = bool(active_provider)
        payload["active_ai_provider"] = active_provider
        return success_response(data=payload)


class AdminAnalyticsView(AdminDashboardStatsView):
    """Dedicated Super Admin Analytics endpoint (`/api/v1/admin/analytics/` & `/api/v1/platform-admin/analytics/`)."""
    pass


class AdminAnalyticsAiInsightsView(APIView):
    """Authorized Super Admin AI Analytics Assistant endpoint using strictly aggregated platform metrics."""
    permission_classes = [IsPlatformSuperAdmin]
    throttle_scope = 'ai_insights'

    def post(self, request):
        from apps.common.ai_insights import AIInsightsError, ask_analytics_ai
        from apps.platform_admin.analytics import build_platform_ai_context, build_platform_analytics

        question = request.data.get('question', '')
        range_param = request.data.get('range') or request.query_params.get('range', '30d')
        date_from = request.data.get('date_from') or request.query_params.get('date_from')
        date_to = request.data.get('date_to') or request.query_params.get('date_to')
        history = request.data.get('history')

        try:
            analytics_payload = build_platform_analytics(
                range_param=range_param,
                date_from_raw=date_from,
                date_to_raw=date_to,
            )
        except ValueError as exc:
            return _error_response("VALIDATION_ERROR", str(exc), status.HTTP_400_BAD_REQUEST)

        context_payload = build_platform_ai_context(analytics_payload)
        try:
            result = ask_analytics_ai(
                scope_label='platform_admin',
                scope_id='platform',
                context_payload=context_payload,
                question=question,
                history=history,
            )
        except AIInsightsError as exc:
            return _error_response(exc.code, str(exc), exc.status_code)

        return success_response(
            data={
                "answer": result["answer"],
                "provider": result["provider"],
                "model": result["model"],
                "cached": result["cached"],
                "range": analytics_payload["range"],
                "date_from": analytics_payload["date_from"],
                "date_to": analytics_payload["date_to"],
            },
            message="AI platform analytics insights generated.",
        )


class AdminUserListView(APIView):
    """
    Searchable, filterable, paginated list of platform accounts with safe CSV export.
    """
    permission_classes = [IsPlatformSuperAdmin]

    @extend_schema(responses={200: AdminUserListSerializer(many=True)})
    def get(self, request):
        queryset = User.objects.filter(deleted_at__isnull=True).order_by('-created_at')

        search = (request.query_params.get('search') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(email__icontains=search) |
                Q(full_name__icontains=search) |
                Q(phone_number__icontains=search)
            )

        status_filter = (request.query_params.get('status') or '').strip().upper()
        if status_filter and status_filter != 'ALL':
            queryset = queryset.filter(status=status_filter)

        is_staff_param = request.query_params.get('is_staff')
        role_param = (request.query_params.get('role') or '').strip().upper()
        if role_param == 'SUPERUSER':
            queryset = queryset.filter(is_superuser=True)
        elif role_param == 'STAFF' or is_staff_param in ('true', '1', 'True'):
            queryset = queryset.filter(Q(is_staff=True) | Q(is_superuser=True))
        elif role_param == 'STANDARD' or is_staff_param in ('false', '0', 'False'):
            queryset = queryset.filter(is_staff=False, is_superuser=False)

        is_verified_param = request.query_params.get('is_verified')
        if is_verified_param in ('true', '1', 'True'):
            queryset = queryset.filter(is_verified=True)
        elif is_verified_param in ('false', '0', 'False'):
            queryset = queryset.filter(is_verified=False)

        date_from = _parse_iso_dt_or_date(request.query_params.get('date_from', ''), end_of_day=False)
        if date_from:
            queryset = queryset.filter(created_at__gte=date_from)
        date_to = _parse_iso_dt_or_date(request.query_params.get('date_to', ''), end_of_day=True)
        if date_to:
            queryset = queryset.filter(created_at__lte=date_to)

        if request.query_params.get('export') == 'csv':
            response = HttpResponse(content_type='text/csv')
            response['Content-Disposition'] = 'attachment; filename="kinkeep-users.csv"'
            writer = csv.writer(response)
            writer.writerow(['ID', 'Full Name', 'Email', 'Status', 'Verified', 'Platform Staff', 'Superuser', 'Workspaces', 'Last Login', 'Registered'])
            for u in queryset[:1000]:
                writer.writerow([
                    _csv_safe(str(u.id)),
                    _csv_safe(u.full_name),
                    _csv_safe(u.email),
                    _csv_safe(u.status),
                    u.is_verified,
                    u.is_staff,
                    u.is_superuser,
                    u.family_memberships.count(),
                    u.last_login_at.isoformat() if u.last_login_at else '',
                    u.created_at.isoformat(),
                ])
            return response

        all_users_qs = User.objects.filter(deleted_at__isnull=True)
        summary = {
            "total_users": all_users_qs.count(),
            "active_users": all_users_qs.filter(status=User.AccountStatus.ACTIVE).count(),
            "suspended_users": all_users_qs.filter(status=User.AccountStatus.SUSPENDED).count(),
            "pending_users": all_users_qs.filter(status=User.AccountStatus.PENDING).count(),
            "new_users_30d": all_users_qs.filter(created_at__gte=timezone.now() - timedelta(days=30)).count(),
        }

        return _paginated_response(queryset, request, AdminUserListSerializer, extra={'summary': summary})


class AdminUserDetailView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request, user_id):
        user = User.objects.select_related('profile').filter(id=user_id, deleted_at__isnull=True).first()
        if not user:
            return _error_response("NOT_FOUND", "User not found.", status.HTTP_404_NOT_FOUND)
        return success_response(data=AdminUserDetailSerializer(user).data)


class AdminUserSuspendView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, user_id):
        user = User.objects.filter(id=user_id, deleted_at__isnull=True).first()
        if not user:
            return _error_response("NOT_FOUND", "User not found.", status.HTTP_404_NOT_FOUND)

        if user.id == request.user.id:
            return _error_response("SELF_ACTION_DENIED", "You cannot suspend your own administrator account.", status.HTTP_400_BAD_REQUEST)

        if (user.is_superuser or user.is_staff) and not request.user.is_superuser:
            return _error_response("INSUFFICIENT_PRIVILEGES", "Only a root superuser can suspend an administrator account.", status.HTTP_403_FORBIDDEN)

        old_status = user.status
        reason = (request.data.get('reason') or '').strip() or 'Administrative suspension'
        with transaction.atomic():
            user.status = User.AccountStatus.SUSPENDED
            user.token_version = int(user.token_version or 1) + 1
            user.save(update_fields=['status', 'token_version'])
            revoked_sessions = UserSession.objects.filter(user=user, is_revoked=False).update(is_revoked=True)

            log_audit_event(
                action=AuditLog.ActionCategory.USER_SUSPEND,
                target_type='User',
                target_id=str(user.id),
                target_label=user.email,
                actor=request.user,
                details={'old_status': old_status, 'new_status': user.status, 'revoked_sessions': revoked_sessions, 'reason': reason},
                request=request
            )

        return success_response(
            data={'revoked_sessions': revoked_sessions},
            message=f"User {user.email} suspended successfully ({revoked_sessions} active sessions revoked).",
        )


class AdminUserActivateView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, user_id):
        user = User.objects.filter(id=user_id, deleted_at__isnull=True).first()
        if not user:
            return _error_response("NOT_FOUND", "User not found.", status.HTTP_404_NOT_FOUND)

        if (user.is_superuser or user.is_staff) and not request.user.is_superuser:
            return _error_response("INSUFFICIENT_PRIVILEGES", "Only a root superuser can reactivate an administrator account.", status.HTTP_403_FORBIDDEN)

        old_status = user.status
        if old_status == User.AccountStatus.PENDING and not user.is_verified:
            try:
                verify_email = _parse_strict_bool(request.data.get('verify_email', False))
            except ValueError:
                verify_email = False
            if not verify_email:
                return _error_response(
                    "EMAIL_VERIFICATION_REQUIRED",
                    "Cannot activate a pending unverified user without explicit email verification override.",
                    status.HTTP_400_BAD_REQUEST,
                )

        reason = (request.data.get('reason') or '').strip() or 'Administrative reactivation'
        with transaction.atomic():
            update_fields = ['status']
            user.status = User.AccountStatus.ACTIVE
            if old_status == User.AccountStatus.PENDING and not user.is_verified:
                user.is_verified = True
                update_fields.append('is_verified')
            user.save(update_fields=update_fields)

            log_audit_event(
                action=AuditLog.ActionCategory.USER_ACTIVATE,
                target_type='User',
                target_id=str(user.id),
                target_label=user.email,
                actor=request.user,
                details={'old_status': old_status, 'new_status': user.status, 'reason': reason},
                request=request
            )

        return success_response(message=f"User {user.email} activated successfully.")


class AdminUserRoleUpdateView(APIView):
    permission_classes = [IsPlatformRootSuperuser]

    def post(self, request, user_id):
        user = User.objects.filter(id=user_id, deleted_at__isnull=True).first()
        if not user:
            return _error_response("NOT_FOUND", "User not found.", status.HTTP_404_NOT_FOUND)

        if 'is_staff' not in request.data:
            return _error_response("VALIDATION_ERROR", "Boolean field 'is_staff' is required.", status.HTTP_400_BAD_REQUEST)

        try:
            new_is_staff = _parse_strict_bool(request.data.get('is_staff'))
        except ValueError:
            return _error_response("VALIDATION_ERROR", "Boolean field 'is_staff' must be true or false.", status.HTTP_400_BAD_REQUEST)

        reason = (request.data.get('reason') or '').strip()
        if len(reason) < 5:
            return _error_response("REASON_REQUIRED", "A clear justification (at least 5 characters) is required for platform role changes.", status.HTTP_400_BAD_REQUEST)

        if user.id == request.user.id and not new_is_staff:
            return _error_response("SELF_DEMOTION_DENIED", "You cannot revoke your own platform administrator role.", status.HTTP_400_BAD_REQUEST)

        if user.is_superuser and not new_is_staff:
            return _error_response("ROOT_PROTECTED", "Cannot revoke staff access from a root superuser account via API.", status.HTTP_400_BAD_REQUEST)

        old_is_staff = user.is_staff
        with transaction.atomic():
            user.is_staff = new_is_staff
            update_fields = ['is_staff']
            if not new_is_staff:
                user.token_version = int(user.token_version or 1) + 1
                update_fields.append('token_version')
                UserSession.objects.filter(user=user, is_revoked=False).update(is_revoked=True)
            user.save(update_fields=update_fields)

            log_audit_event(
                action=AuditLog.ActionCategory.ADMIN_ROLE_CHANGED,
                target_type='UserRole',
                target_id=str(user.id),
                target_label=user.email,
                actor=request.user,
                details={
                    'event': 'PLATFORM_STAFF_ROLE_UPDATED',
                    'old_is_staff': old_is_staff,
                    'new_is_staff': new_is_staff,
                    'reason': reason,
                },
                request=request,
            )

        return success_response(
            data={'id': str(user.id), 'email': user.email, 'is_staff': user.is_staff, 'is_superuser': user.is_superuser},
            message=f"Platform staff role {'granted to' if new_is_staff else 'revoked from'} {user.email}.",
        )


class AdminUserNoticeView(APIView):
    """
    Delivers an official administrative notice via in-app Notification + best-effort email, and writes AuditLog.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, user_id):
        user = User.objects.filter(id=user_id, deleted_at__isnull=True).first()
        if not user:
            return _error_response("NOT_FOUND", "User not found.", status.HTTP_404_NOT_FOUND)

        subject = (request.data.get('subject') or '').strip()
        message = (request.data.get('message') or '').strip()
        if not subject or not message:
            return _error_response("VALIDATION_ERROR", "Both subject and message are required.", status.HTTP_400_BAD_REQUEST)

        Notification.objects.create(
            family=None,
            recipient=user,
            actor=request.user,
            category=Notification.Category.PLATFORM_NOTICE,
            title=subject[:200],
            description=message,
            action_url="/notifications",
        )
        email_sent, delivery_note = dispatch_notice_email(user.email, subject, message)

        log_audit_event(
            action=AuditLog.ActionCategory.USER_NOTICE,
            target_type='User',
            target_id=str(user.id),
            target_label=user.email,
            actor=request.user,
            details={'subject': subject, 'message_preview': message[:150], 'email_sent': email_sent, 'in_app_delivered': True},
            request=request
        )

        return success_response(
            data={'email_sent': email_sent, 'in_app_delivered': True, 'delivery_note': delivery_note},
            message=f"Official notice delivered in-app to {user.email}. {delivery_note}",
        )


class AdminWorkspaceListView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    @extend_schema(responses={200: AdminWorkspaceListSerializer(many=True)})
    def get(self, request):
        queryset = Family.objects.select_related('created_by', 'subscription', 'subscription__plan').all().order_by('-created_at')

        search = (request.query_params.get('search') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search) |
                Q(slug__icontains=search) |
                Q(origin_city__icontains=search) |
                Q(created_by__email__icontains=search)
            )

        status_filter = (request.query_params.get('status') or '').strip().upper()
        if status_filter and status_filter != 'ALL':
            queryset = queryset.filter(status=status_filter)

        plan_filter = (request.query_params.get('plan') or '').strip()
        if plan_filter and plan_filter.lower() != 'all':
            queryset = queryset.filter(subscription__plan__slug=plan_filter)

        return _paginated_response(queryset, request, AdminWorkspaceListSerializer)


class AdminWorkspaceDetailView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request, family_id):
        family = (
            Family.objects.select_related('created_by', 'subscription', 'subscription__plan')
            .filter(id=family_id)
            .first()
        )
        if not family:
            return _error_response("NOT_FOUND", "Workspace not found.", status.HTTP_404_NOT_FOUND)
        return success_response(data=AdminWorkspaceDetailSerializer(family).data)


class AdminWorkspaceStatusView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, family_id):
        family = Family.objects.filter(id=family_id).first()
        if not family:
            return _error_response("NOT_FOUND", "Workspace not found.", status.HTTP_404_NOT_FOUND)

        new_status = (request.data.get('status') or '').strip().upper()
        if new_status not in [c[0] for c in Family.FamilyStatus.choices]:
            return _error_response("INVALID_STATUS", "Invalid workspace status.", status.HTTP_400_BAD_REQUEST)

        reason = (request.data.get('reason') or '').strip() or 'Administrative status update'
        old_status = family.status
        with transaction.atomic():
            family.status = new_status
            family.save(update_fields=['status'])

            log_audit_event(
                action=AuditLog.ActionCategory.WORKSPACE_STATUS_CHANGE,
                target_type='Family',
                target_id=str(family.id),
                target_label=family.name,
                actor=request.user,
                details={'old_status': old_status, 'new_status': new_status, 'reason': reason},
                request=request
            )

            from apps.notifications.services import notify_family_members
            from apps.families.models import FamilyRole
            notify_family_members(
                family=family,
                title=f"Workspace Status Updated: {new_status}",
                description=f"Platform administration set {family.name} status to {new_status}. Reason: {reason}",
                category=Notification.Category.PLATFORM_NOTICE,
                actor=request.user,
                action_url=f"/{family.slug}/dashboard",
                role_codes=[FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.LEGACY_STEWARD],
            )

        return success_response(
            data={'id': str(family.id), 'status': family.status},
            message=f"Workspace {family.name} status updated to {new_status}.",
        )


class AdminSubscriptionListView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        queryset = FamilySubscription.objects.select_related(
            'family', 'family__created_by', 'plan'
        ).order_by('-updated_at')

        status_filter = (request.query_params.get('status') or '').strip().upper()
        if status_filter and status_filter != 'ALL':
            queryset = queryset.filter(status=status_filter)

        plan_slug = (request.query_params.get('plan') or '').strip()
        if plan_slug and plan_slug.lower() != 'all':
            queryset = queryset.filter(plan__slug=plan_slug)

        search = (request.query_params.get('search') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(family__name__icontains=search) |
                Q(family__slug__icontains=search) |
                Q(family__created_by__email__icontains=search) |
                Q(plan__name__icontains=search)
            )

        status_counts = dict(
            FamilySubscription.objects.values_list('status').annotate(total=Count('id'))
        )
        summary = {
            'active': status_counts.get(FamilySubscription.SubscriptionStatus.ACTIVE, 0),
            'trialing': status_counts.get(FamilySubscription.SubscriptionStatus.TRIALING, 0),
            'past_due': status_counts.get(FamilySubscription.SubscriptionStatus.PAST_DUE, 0),
            'canceled': status_counts.get(FamilySubscription.SubscriptionStatus.CANCELED, 0),
            'expired': status_counts.get(FamilySubscription.SubscriptionStatus.EXPIRED, 0),
        }

        return _paginated_response(queryset, request, AdminSubscriptionSerializer, extra={'summary': summary})


class AdminSubscriptionManageView(APIView):
    """
    Authorized Super Admin control for managing existing FamilySubscriptions
    (CHANGE_PLAN, RENEW, CANCEL, EXPIRE, ACTIVATE) with immutable before/after AuditLog.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, subscription_id):
        action = request.data.get('action', '')
        plan_slug = request.data.get('plan_slug', '')
        extend_days = request.data.get('extend_days', 30)
        reason = request.data.get('reason', '')

        try:
            sub = admin_manage_subscription(
                subscription_id=str(subscription_id),
                action=action,
                actor=request.user,
                plan_slug=plan_slug,
                extend_days=extend_days,
                reason=reason,
                request=request,
            )
        except LookupError as exc:
            return _error_response("NOT_FOUND", str(exc), status.HTTP_404_NOT_FOUND)
        except (ValueError, TypeError) as exc:
            return _error_response("VALIDATION_ERROR", str(exc), status.HTTP_400_BAD_REQUEST)

        return success_response(
            data=AdminSubscriptionSerializer(sub).data,
            message=f"Subscription for {sub.family.name} updated ({sub.status}).",
        )


class AdminPlanListCreateView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        plans = Plan.objects.all().order_by('sort_order', 'price_etb')
        return success_response(data=AdminPlanSerializer(plans, many=True).data)

    def post(self, request):
        serializer = AdminPlanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            plan = serializer.save()
            log_audit_event(
                action=AuditLog.ActionCategory.PLAN_CREATE,
                target_type='Plan',
                target_id=str(plan.id),
                target_label=f"{plan.name} ({plan.slug})",
                actor=request.user,
                details={
                    'price_etb': str(plan.price_etb),
                    'price_usd': str(plan.price_usd),
                    'storage_limit_bytes': plan.storage_limit_bytes,
                    'member_limit': plan.member_limit,
                },
                request=request,
            )
        return success_response(
            data=AdminPlanSerializer(plan).data,
            message=f"Subscription plan '{plan.name}' created.",
            status_code=status.HTTP_201_CREATED,
        )


class AdminPlanDetailView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def patch(self, request, plan_id):
        plan = Plan.objects.filter(id=plan_id).first()
        if not plan:
            return _error_response("NOT_FOUND", "Subscription plan not found.", status.HTTP_404_NOT_FOUND)

        before = {
            'price_etb': str(plan.price_etb),
            'price_usd': str(plan.price_usd),
            'storage_limit_bytes': plan.storage_limit_bytes,
            'member_limit': plan.member_limit,
            'is_active': plan.is_active,
        }
        serializer = AdminPlanSerializer(plan, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            updated = serializer.save()
            log_audit_event(
                action=AuditLog.ActionCategory.PLAN_UPDATE,
                target_type='Plan',
                target_id=str(updated.id),
                target_label=f"{updated.name} ({updated.slug})",
                actor=request.user,
                details={
                    'before': before,
                    'after': {
                        'price_etb': str(updated.price_etb),
                        'price_usd': str(updated.price_usd),
                        'storage_limit_bytes': updated.storage_limit_bytes,
                        'member_limit': updated.member_limit,
                        'is_active': updated.is_active,
                    },
                },
                request=request,
            )
        return success_response(
            data=AdminPlanSerializer(updated).data,
            message=f"Subscription plan '{updated.name}' updated.",
        )


class AdminPaymentListView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        queryset = PaymentTransaction.objects.select_related(
            'family', 'user', 'invoice', 'plan', 'subscription', 'subscription__plan'
        ).order_by('-created_at')

        status_filter = (request.query_params.get('status') or '').strip().upper()
        if status_filter and status_filter != 'ALL':
            queryset = queryset.filter(status=status_filter)

        provider_filter = (request.query_params.get('provider') or '').strip().upper()
        if provider_filter and provider_filter != 'ALL':
            queryset = queryset.filter(provider=provider_filter)

        currency_filter = (request.query_params.get('currency') or '').strip().upper()
        if currency_filter and currency_filter != 'ALL':
            queryset = queryset.filter(currency=currency_filter)

        date_from = _parse_iso_dt_or_date(request.query_params.get('date_from', ''), end_of_day=False)
        if date_from:
            queryset = queryset.filter(created_at__gte=date_from)
        date_to = _parse_iso_dt_or_date(request.query_params.get('date_to', ''), end_of_day=True)
        if date_to:
            queryset = queryset.filter(created_at__lte=date_to)

        search = (request.query_params.get('search') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(reference__icontains=search) |
                Q(provider_tx_id__icontains=search) |
                Q(family__name__icontains=search) |
                Q(family__slug__icontains=search) |
                Q(user__email__icontains=search)
            )

        if request.query_params.get('export') == 'csv':
            response = HttpResponse(content_type='text/csv')
            response['Content-Disposition'] = 'attachment; filename="kinkeep-payments.csv"'
            writer = csv.writer(response)
            writer.writerow(['Reference', 'Provider Ref', 'Provider', 'Workspace', 'User Email', 'Amount', 'Currency', 'Status', 'Created At', 'Completed At'])
            for tx in queryset[:1000]:
                writer.writerow([
                    _csv_safe(tx.reference),
                    _csv_safe(tx.provider_tx_id),
                    _csv_safe(tx.provider),
                    _csv_safe(tx.family.name if tx.family else ''),
                    _csv_safe(tx.user.email if tx.user else ''),
                    _csv_safe(str(tx.amount)),
                    _csv_safe(tx.currency),
                    _csv_safe(tx.status),
                    tx.created_at.isoformat(),
                    tx.completed_at.isoformat() if tx.completed_at else '',
                ])
            return response

        completed_etb = PaymentTransaction.objects.filter(
            status=PaymentTransaction.TransactionStatus.COMPLETED, currency='ETB'
        ).aggregate(total=Sum('amount'))['total'] or Decimal('0.00')
        completed_usd = PaymentTransaction.objects.filter(
            status=PaymentTransaction.TransactionStatus.COMPLETED, currency='USD'
        ).aggregate(total=Sum('amount'))['total'] or Decimal('0.00')

        summary = {
            'completed_etb': str(completed_etb),
            'completed_usd': str(completed_usd),
            'completed_count': PaymentTransaction.objects.filter(status=PaymentTransaction.TransactionStatus.COMPLETED).count(),
            'pending_count': PaymentTransaction.objects.filter(
                status__in=[PaymentTransaction.TransactionStatus.INITIATED, PaymentTransaction.TransactionStatus.PENDING]
            ).count(),
            'failed_count': PaymentTransaction.objects.filter(status=PaymentTransaction.TransactionStatus.FAILED).count(),
        }

        return _paginated_response(queryset, request, AdminPaymentTransactionSerializer, extra={'summary': summary})


class AdminPaymentReconcileView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, payment_id):
        target_status = request.data.get('target_status')
        reason = request.data.get('reason', '')
        verification_reference = request.data.get('verification_reference', '')

        try:
            tx, old_status = reconcile_payment_transaction(
                payment_id=str(payment_id),
                target_status=target_status,
                reason=reason,
                verification_reference=verification_reference,
                actor=request.user,
                request=request,
            )
        except PaymentReconciliationError as exc:
            return _error_response(exc.code, str(exc), exc.status_code)

        return success_response(
            data=AdminPaymentTransactionSerializer(tx).data,
            message=f"Transaction {tx.reference} reconciled from {old_status} to {tx.status}.",
        )


class AdminStorageOverviewView(APIView):
    """
    Real platform storage accounting and reconciliation across all Family Workspaces.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        return success_response(data=get_platform_storage_overview())

    def post(self, request):
        stats = reconcile_platform_storage()
        log_audit_event(
            action=AuditLog.ActionCategory.SETTINGS_UPDATE,
            target_type='StorageLedger',
            target_id='platform-storage',
            target_label='Platform Media Storage Reconciliation',
            actor=request.user,
            details={'event': 'STORAGE_RECONCILED', **stats},
            request=request,
        )
        return success_response(
            data={"reconciliation": stats, "overview": get_platform_storage_overview()},
            message="Storage ledger reconciled against disk media volume.",
        )


class AdminPlatformNoticeListCreateView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        dispatch_due_scheduled_notices()
        notices = PlatformNotice.objects.select_related('created_by').order_by('-created_at')
        return success_response(data=PlatformNoticeSerializer(notices, many=True).data)

    def post(self, request):
        title = (request.data.get('title') or '').strip()
        message = (request.data.get('message') or '').strip()
        notice_type = (request.data.get('notice_type') or PlatformNotice.NoticeType.FEATURE).strip().upper()
        target_audience = (request.data.get('target_audience') or PlatformNotice.Audience.ALL_USERS).strip().upper()
        try:
            is_active = _parse_strict_bool(request.data.get('is_active', True))
        except ValueError:
            return _error_response("VALIDATION_ERROR", "Boolean field 'is_active' must be true or false.", status.HTTP_400_BAD_REQUEST)
        raw_sched = request.data.get('scheduled_for')
        scheduled_for = _parse_iso_dt_or_date(str(raw_sched)) if raw_sched else None

        if not title or not message:
            return _error_response("VALIDATION_ERROR", "Both notice title and message are required.", status.HTTP_400_BAD_REQUEST)
        if notice_type not in [c[0] for c in PlatformNotice.NoticeType.choices]:
            return _error_response("INVALID_NOTICE_TYPE", "Invalid notice_type.", status.HTTP_400_BAD_REQUEST)
        if target_audience not in [c[0] for c in PlatformNotice.Audience.choices]:
            return _error_response("INVALID_AUDIENCE", "Invalid target_audience.", status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            notice = PlatformNotice.objects.create(
                title=title,
                message=message,
                notice_type=notice_type,
                target_audience=target_audience,
                is_active=is_active,
                scheduled_for=scheduled_for,
                created_by=request.user,
            )
            newly_delivered = dispatch_platform_notice_notifications(notice, actor=request.user)
            log_audit_event(
                action=AuditLog.ActionCategory.SETTINGS_UPDATE,
                target_type='PlatformNotice',
                target_id=str(notice.id),
                target_label=notice.title,
                actor=request.user,
                details={
                    'event': 'NOTICE_CREATED',
                    'notice_type': notice.notice_type,
                    'target_audience': notice.target_audience,
                    'is_active': notice.is_active,
                    'delivered_count': notice.delivered_count,
                },
                request=request,
            )
        return success_response(
            data=PlatformNoticeSerializer(notice).data,
            message=f"Platform notice created ({newly_delivered} user notifications delivered).",
            status_code=status.HTTP_201_CREATED,
        )


class AdminPlatformNoticeDetailView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def patch(self, request, notice_id):
        notice = PlatformNotice.objects.filter(id=notice_id).first()
        if not notice:
            return _error_response("NOT_FOUND", "Platform notice not found.", status.HTTP_404_NOT_FOUND)

        if 'title' in request.data:
            title = (request.data.get('title') or '').strip()
            if not title:
                return _error_response("VALIDATION_ERROR", "Notice title cannot be empty.")
            notice.title = title
        if 'message' in request.data:
            msg = (request.data.get('message') or '').strip()
            if not msg:
                return _error_response("VALIDATION_ERROR", "Notice message cannot be empty.")
            notice.message = msg
        if 'notice_type' in request.data:
            nt = (request.data.get('notice_type') or '').strip().upper()
            if nt not in [c[0] for c in PlatformNotice.NoticeType.choices]:
                return _error_response("INVALID_NOTICE_TYPE", "Invalid notice_type.")
            notice.notice_type = nt
        if 'target_audience' in request.data:
            ta = (request.data.get('target_audience') or '').strip().upper()
            if ta not in [c[0] for c in PlatformNotice.Audience.choices]:
                return _error_response("INVALID_AUDIENCE", "Invalid target_audience.")
            notice.target_audience = ta
        if 'scheduled_for' in request.data:
            raw_sched = request.data.get('scheduled_for')
            notice.scheduled_for = _parse_iso_dt_or_date(str(raw_sched)) if raw_sched else None
        if 'is_active' in request.data:
            try:
                notice.is_active = _parse_strict_bool(request.data.get('is_active'))
            except ValueError:
                return _error_response("VALIDATION_ERROR", "Boolean field 'is_active' must be true or false.", status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            notice.save()
            newly_delivered = dispatch_platform_notice_notifications(notice, actor=request.user)
            log_audit_event(
                action=AuditLog.ActionCategory.SETTINGS_UPDATE,
                target_type='PlatformNotice',
                target_id=str(notice.id),
                target_label=notice.title,
                actor=request.user,
                details={
                    'event': 'NOTICE_UPDATED',
                    'is_active': notice.is_active,
                    'newly_delivered': newly_delivered,
                    'delivered_count': notice.delivered_count,
                },
                request=request,
            )
        return success_response(
            data=PlatformNoticeSerializer(notice).data,
            message="Platform notice updated.",
        )

    def delete(self, request, notice_id):
        notice = PlatformNotice.objects.filter(id=notice_id).first()
        if not notice:
            return _error_response("NOT_FOUND", "Platform notice not found.", status.HTTP_404_NOT_FOUND)
        title = notice.title
        nid = str(notice.id)
        with transaction.atomic():
            notice.delete()
            log_audit_event(
                action=AuditLog.ActionCategory.SETTINGS_UPDATE,
                target_type='PlatformNotice',
                target_id=nid,
                target_label=title,
                actor=request.user,
                details={'event': 'NOTICE_DELETED'},
                request=request,
            )
        return success_response(message="Platform notice deleted.")


class AdminAuditLogListView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    @extend_schema(responses={200: AuditLogSerializer(many=True)})
    def get(self, request):
        queryset = AuditLog.objects.all().order_by('-created_at')

        action = (request.query_params.get('action') or '').strip()
        if action and action != 'ALL':
            queryset = queryset.filter(action=action)

        target_type = (request.query_params.get('target_type') or '').strip()
        if target_type and target_type != 'ALL':
            queryset = queryset.filter(target_type=target_type)

        date_from = _parse_iso_dt_or_date(request.query_params.get('date_from', ''), end_of_day=False)
        if date_from:
            queryset = queryset.filter(created_at__gte=date_from)
        date_to = _parse_iso_dt_or_date(request.query_params.get('date_to', ''), end_of_day=True)
        if date_to:
            queryset = queryset.filter(created_at__lte=date_to)

        search = (request.query_params.get('search') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(actor_email__icontains=search) |
                Q(target_label__icontains=search) |
                Q(target_id__icontains=search) |
                Q(action__icontains=search)
            )

        if request.query_params.get('export') == 'csv':
            response = HttpResponse(content_type='text/csv')
            response['Content-Disposition'] = 'attachment; filename="kinkeep-audit-logs.csv"'
            writer = csv.writer(response)
            writer.writerow(['Timestamp', 'Actor Email', 'Action', 'Target Type', 'Target Label', 'Target ID', 'IP Address'])
            for log in queryset[:1000]:
                writer.writerow([
                    log.created_at.isoformat(),
                    _csv_safe(log.actor_email),
                    _csv_safe(log.action),
                    _csv_safe(log.target_type),
                    _csv_safe(log.target_label),
                    _csv_safe(log.target_id),
                    _csv_safe(log.ip_address or ''),
                ])
            return response

        return _paginated_response(queryset, request, AuditLogSerializer)


class AdminSupportTicketListView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    @extend_schema(responses={200: SupportTicketSerializer(many=True)})
    def get(self, request):
        queryset = SupportTicket.objects.select_related('user', 'family', 'assigned_to').all().order_by('-created_at')

        status_filter = (request.query_params.get('status') or '').strip().upper()
        if status_filter and status_filter != 'ALL':
            queryset = queryset.filter(status=status_filter)

        category = (request.query_params.get('category') or '').strip().upper()
        if category and category != 'ALL':
            queryset = queryset.filter(category=category)

        priority = (request.query_params.get('priority') or '').strip().upper()
        if priority and priority != 'ALL':
            queryset = queryset.filter(priority=priority)

        search = (request.query_params.get('search') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(ticket_number__icontains=search) |
                Q(subject__icontains=search) |
                Q(user__email__icontains=search) |
                Q(family__name__icontains=search)
            )

        return _paginated_response(queryset, request, SupportTicketSerializer)


class AdminSupportTicketDetailView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request, ticket_id):
        ticket = SupportTicket.objects.select_related('user', 'family', 'assigned_to').filter(id=ticket_id).first()
        if not ticket:
            return _error_response("NOT_FOUND", "Ticket not found.", status.HTTP_404_NOT_FOUND)
        return success_response(data=SupportTicketDetailSerializer(ticket).data)

    def post(self, request, ticket_id):
        ticket = SupportTicket.objects.select_related('user', 'family').filter(id=ticket_id).first()
        if not ticket:
            return _error_response("NOT_FOUND", "Ticket not found.", status.HTTP_404_NOT_FOUND)

        message_text = (request.data.get('message') or '').strip()
        raw_internal = request.data.get('is_internal_note', False)
        is_internal = raw_internal in (True, 'true', 'True', '1', 1)
        new_status = (request.data.get('status') or '').strip().upper()
        assign_self = bool(request.data.get('assign_to_me', False))

        if not message_text and not new_status and not assign_self:
            return _error_response("EMPTY_MESSAGE", "Message text or status update is required.", status.HTTP_400_BAD_REQUEST)
        if new_status and new_status not in [c[0] for c in SupportTicket.Status.choices]:
            return _error_response("INVALID_STATUS", "Invalid ticket status.", status.HTTP_400_BAD_REQUEST)

        msg = None
        old_status = ticket.status
        with transaction.atomic():
            if assign_self and ticket.assigned_to_id != request.user.id:
                ticket.assigned_to = request.user
                ticket.save(update_fields=['assigned_to', 'updated_at'])

            if message_text:
                msg = SupportTicketMessage.objects.create(
                    ticket=ticket,
                    sender=request.user,
                    message=message_text,
                    is_internal_note=is_internal
                )

            if new_status:
                old_status = ticket.status
                ticket.status = new_status
                if new_status == SupportTicket.Status.RESOLVED and not ticket.resolved_at:
                    ticket.resolved_at = timezone.now()
                ticket.save()

                log_audit_event(
                    action=AuditLog.ActionCategory.SUPPORT_RESOLVED if new_status in (SupportTicket.Status.RESOLVED, SupportTicket.Status.CLOSED) else AuditLog.ActionCategory.SETTINGS_UPDATE,
                    target_type='SupportTicket',
                    target_id=str(ticket.id),
                    target_label=ticket.ticket_number,
                    actor=request.user,
                    details={'event': 'TICKET_STATUS_UPDATED', 'old_status': old_status, 'new_status': new_status},
                    request=request,
                )

            # Notify submitting user (and workspace owners if family-scoped) when a public reply
            # OR a ticket status update occurs (never emit notifications for internal notes alone)
            status_changed = old_status != ticket.status
            if (message_text and not is_internal) or status_changed:
                action_url = (
                    f"/support?ticket={ticket.id}&family={ticket.family.slug}"
                    if ticket.family_id
                    else f"/support?ticket={ticket.id}"
                )
                recipients = []
                if ticket.user and ticket.user.deleted_at is None:
                    recipients.append(ticket.user)
                if ticket.family_id:
                    from apps.families.models import FamilyMembership, FamilyRole
                    owner_users = User.objects.filter(
                        family_memberships__family=ticket.family,
                        family_memberships__status=FamilyMembership.MembershipStatus.ACTIVE,
                        family_memberships__role__code__in=[
                            FamilyRole.SystemRole.OWNER,
                            FamilyRole.SystemRole.LEGACY_STEWARD,
                        ],
                        deleted_at__isnull=True,
                        status=User.AccountStatus.ACTIVE,
                    ).distinct()
                    for owner_user in owner_users:
                        if owner_user.id != getattr(ticket.user, 'id', None):
                            recipients.append(owner_user)

                is_public_reply = bool(message_text and not is_internal)
                notif_title = (
                    f"Support Reply on {ticket.ticket_number}"
                    if is_public_reply
                    else f"Support Ticket {ticket.ticket_number}: {ticket.status}"
                )
                notif_desc = (
                    message_text[:200]
                    if is_public_reply
                    else f"Ticket status updated from {old_status} to {ticket.status}."
                )
                email_body = (
                    f"A KinKeep Support Administrator replied to ticket {ticket.ticket_number}:\n\n{message_text}\n\nView full conversation in KinKeep Support."
                    if is_public_reply
                    else f"Your KinKeep Support ticket {ticket.ticket_number} ({ticket.subject}) status changed to {ticket.status}."
                )

                for recipient in recipients:
                    Notification.objects.create(
                        family=ticket.family,
                        recipient=recipient,
                        actor=request.user,
                        category=Notification.Category.SUPPORT,
                        title=notif_title,
                        description=notif_desc,
                        action_url=action_url,
                    )
                    dispatch_notice_email(
                        recipient.email,
                        f"[KinKeep Support] Update on {ticket.ticket_number}: {ticket.subject}",
                        email_body,
                    )

        return success_response(
            data={"message_id": str(msg.id) if msg else None, "ticket": SupportTicketDetailSerializer(ticket).data},
            message="Ticket updated successfully.",
        )


class AdminPlatformSettingsView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        settings_qs = PlatformSetting.objects.all().order_by('key')
        data = PlatformSettingSerializer(settings_qs, many=True).data
        return success_response(data={
            "settings": data,
            "effective_general_operations": get_general_platform_settings(),
        })

    def post(self, request):
        if not request.user.is_superuser:
            return _error_response(
                "INSUFFICIENT_PRIVILEGES",
                "Only a Root Superuser can modify global platform settings.",
                status.HTTP_403_FORBIDDEN,
            )
        key = (request.data.get('key') or '').strip()
        value = request.data.get('value', {})
        description = (request.data.get('description') or '').strip()
        if not key:
            return _error_response("MISSING_KEY", "Setting key required.", status.HTTP_400_BAD_REQUEST)
        if not isinstance(value, dict):
            return _error_response("VALIDATION_ERROR", "Setting value must be a JSON object.", status.HTTP_400_BAD_REQUEST)

        before = get_general_platform_settings() if key == GENERAL_OPERATIONS_KEY else None

        if key == GENERAL_OPERATIONS_KEY:
            try:
                quota_gb = int(value.get('default_storage_quota_gb', 5))
                timeout_h = int(value.get('session_timeout_hours', 24))
            except (TypeError, ValueError):
                return _error_response("VALIDATION_ERROR", "Storage quota and session timeout must be integers.", status.HTTP_400_BAD_REQUEST)
            if quota_gb < 1 or timeout_h < 1:
                return _error_response("VALIDATION_ERROR", "Storage quota and session timeout must be at least 1.", status.HTTP_400_BAD_REQUEST)

            try:
                maint_mode = _parse_strict_bool(value.get('maintenance_mode', False))
                allow_reg = _parse_strict_bool(value.get('allow_registrations', True))
            except ValueError:
                return _error_response("VALIDATION_ERROR", "maintenance_mode and allow_registrations must be booleans.", status.HTTP_400_BAD_REQUEST)

            value = {
                'maintenance_mode': maint_mode,
                'maintenance_message': str(value.get('maintenance_message') or '').strip() or (
                    'KinKeep is currently undergoing scheduled platform maintenance. '
                    'Family archives are safe and access will resume shortly.'
                ),
                'allow_registrations': allow_reg,
                'default_storage_quota_gb': quota_gb,
                'session_timeout_hours': timeout_h,
            }

        with transaction.atomic():
            setting, _ = PlatformSetting.objects.update_or_create(
                key=key,
                defaults={'value': value, 'description': description}
            )

            log_audit_event(
                action=AuditLog.ActionCategory.SETTINGS_UPDATE,
                target_type='PlatformSetting',
                target_id=key,
                target_label=key,
                actor=request.user,
                details={'before': before, 'after': value},
                request=request
            )

        return success_response(
            data=PlatformSettingSerializer(setting).data,
            message="Platform setting updated.",
        )


class AdminSuccessionRequestListView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        status_filter = request.query_params.get('status')
        qs = SuccessionActivationRequest.objects.select_related(
            'family', 'nomination', 'nomination__nominee', 'requested_by', 'corroborated_by'
        ).order_by('-created_at')
        if status_filter:
            qs = qs.filter(status=status_filter.upper())

        data = [
            {
                "id": str(sr.id),
                "family_id": str(sr.family.id),
                "family_name": sr.family.name,
                "family_slug": sr.family.slug,
                "generation_number": sr.nomination.generation_number,
                "reason": sr.reason,
                "reason_display": sr.get_reason_display(),
                "verification_note": sr.verification_note,
                "supporting_evidence": sr.supporting_evidence,
                "evidence_reference": sr.evidence_reference,
                "request_platform_review": sr.request_platform_review,
                "reviewed_by_platform_admin": sr.reviewed_by_platform_admin,
                "review_decision_note": sr.review_decision_note,
                "status": sr.status,
                "requested_by": {
                    "id": str(sr.requested_by.id),
                    "full_name": sr.requested_by.full_name,
                    "email": sr.requested_by.email,
                },
                "nominee": (
                    {
                        "id": str(sr.nomination.nominee.id),
                        "full_name": sr.nomination.nominee.full_name,
                        "email": sr.nomination.nominee.email,
                    }
                    if sr.nomination.nominee
                    else None
                ),
                "created_at": sr.created_at.isoformat(),
                "activated_at": sr.activated_at.isoformat() if sr.activated_at else None,
            }
            for sr in qs[:100]
        ]
        return success_response(data=data)


class AdminSuccessionReviewView(APIView):
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, request_id):
        if 'approve' not in request.data:
            return _error_response("VALIDATION_ERROR", "Boolean field 'approve' is required.", status.HTTP_400_BAD_REQUEST)
        try:
            approve = _parse_strict_bool(request.data.get('approve'))
        except ValueError:
            return _error_response("VALIDATION_ERROR", "Boolean field 'approve' must be true or false.", status.HTTP_400_BAD_REQUEST)
        review_note = request.data.get('review_note', '')
        try:
            sr = platform_admin_review_succession_request(
                request_id=request_id,
                actor=request.user,
                approve=approve,
                review_note=review_note,
                request=request,
            )
        except PermissionError as exc:
            return _error_response("FORBIDDEN", str(exc), status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return _error_response("NOT_FOUND", str(exc), status.HTTP_404_NOT_FOUND)

        return success_response(
            data={"request_id": str(sr.id), "status": sr.status},
            message=(
                "Succession claim verified and activated by Platform Administrator."
                if sr.status == SuccessionActivationRequest.RequestStatus.ACTIVATED
                else "Succession claim declined by Platform Administrator."
            ),
        )
