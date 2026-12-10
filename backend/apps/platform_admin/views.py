import csv
from datetime import timedelta
from decimal import Decimal
from django.db import connection, transaction
from django.db.models import Sum, Count, Q
from django.db.models.functions import TruncMonth
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from drf_spectacular.utils import extend_schema

from apps.accounts.models import User, UserSession
from apps.families.models import Family, SuccessionActivationRequest
from apps.families.legacy_services import platform_admin_review_succession_request
from apps.media_storage.models import MediaAsset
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
    dispatch_notice_email,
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


class PlatformPublicStatusView(APIView):
    """
    Public read-only operational status endpoint used by the frontend Maintenance Gate,
    Registration Gate, and active Platform Notice banners. Never exposes private data.
    """
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        cfg = get_general_platform_settings()
        notices = PlatformNotice.objects.filter(is_active=True).order_by('-created_at')[:5]
        return success_response(data={
            "maintenance_mode": bool(cfg.get("maintenance_mode", False)),
            "maintenance_message": cfg.get("maintenance_message", ""),
            "allow_registrations": bool(cfg.get("allow_registrations", True)),
            "active_notices": PlatformNoticeSerializer(notices, many=True).data,
        })


class AdminDashboardStatsView(APIView):
    """
    Returns real, un-fabricated platform business and operational analytics.
    Super Admins monitor platform health, usage, and revenue without intruding into private family trees.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        now = timezone.now()
        thirty_days_ago = now - timedelta(days=30)
        six_months_ago = (now - timedelta(days=180)).replace(day=1, hour=0, minute=0, second=0, microsecond=0)

        # 1. User & Family Metrics
        total_users = User.objects.filter(deleted_at__isnull=True).count()
        active_users = User.objects.filter(deleted_at__isnull=True, status=User.AccountStatus.ACTIVE).count()
        suspended_users = User.objects.filter(deleted_at__isnull=True, status=User.AccountStatus.SUSPENDED).count()
        new_users_30d = User.objects.filter(deleted_at__isnull=True, created_at__gte=thirty_days_ago).count()
        total_families = Family.objects.count()
        active_families = Family.objects.filter(status=Family.FamilyStatus.ACTIVE).count()
        suspended_families = Family.objects.filter(status=Family.FamilyStatus.SUSPENDED).count()

        # 2. Storage Metrics
        total_storage_bytes = MediaAsset.objects.filter(
            processing_status=MediaAsset.ProcessingStatus.READY
        ).aggregate(total=Sum('file_size_bytes'))['total'] or 0
        total_storage_gb = round(total_storage_bytes / (1024 * 1024 * 1024), 4)

        # 3. Financial & Subscription Metrics (ETB and USD separately)
        etb_revenue = PaymentTransaction.objects.filter(
            status=PaymentTransaction.TransactionStatus.COMPLETED,
            currency='ETB'
        ).aggregate(total=Sum('amount'))['total'] or Decimal('0.00')

        usd_revenue = PaymentTransaction.objects.filter(
            status=PaymentTransaction.TransactionStatus.COMPLETED,
            currency='USD'
        ).aggregate(total=Sum('amount'))['total'] or Decimal('0.00')

        sub_counts = dict(
            FamilySubscription.objects.values_list('status').annotate(total=Count('id'))
        )
        active_subscriptions = sub_counts.get(FamilySubscription.SubscriptionStatus.ACTIVE, 0)
        trialing_subscriptions = sub_counts.get(FamilySubscription.SubscriptionStatus.TRIALING, 0)
        past_due_subscriptions = sub_counts.get(FamilySubscription.SubscriptionStatus.PAST_DUE, 0)
        canceled_subscriptions = sub_counts.get(FamilySubscription.SubscriptionStatus.CANCELED, 0)
        expired_subscriptions = sub_counts.get(FamilySubscription.SubscriptionStatus.EXPIRED, 0)

        failed_payments_count = PaymentTransaction.objects.filter(
            status=PaymentTransaction.TransactionStatus.FAILED
        ).count()
        pending_payments_count = PaymentTransaction.objects.filter(
            status__in=[PaymentTransaction.TransactionStatus.INITIATED, PaymentTransaction.TransactionStatus.PENDING]
        ).count()

        # Monthly revenue trend over last 6 months (real DB aggregation)
        monthly_rows = (
            PaymentTransaction.objects.filter(
                status=PaymentTransaction.TransactionStatus.COMPLETED,
                created_at__gte=six_months_ago,
            )
            .annotate(month=TruncMonth('created_at'))
            .values('month', 'currency')
            .annotate(total=Sum('amount'), tx_count=Count('id'))
            .order_by('month')
        )
        monthly_map = {}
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

        # 4. Support & Succession Oversight
        open_tickets = SupportTicket.objects.filter(
            status__in=[SupportTicket.Status.OPEN, SupportTicket.Status.IN_PROGRESS]
        ).count()
        pending_successions = SuccessionActivationRequest.objects.filter(
            status=SuccessionActivationRequest.RequestStatus.PENDING_VERIFICATION
        ).count()

        # 5. Live System Health
        db_ok = True
        try:
            connection.ensure_connection()
        except Exception:
            db_ok = False

        cfg = get_general_platform_settings()
        recent_logs = AuditLog.objects.all().order_by('-created_at')[:10]

        return success_response(data={
            "metrics": {
                "total_users": total_users,
                "active_users": active_users,
                "suspended_users": suspended_users,
                "new_users_30d": new_users_30d,
                "total_families": total_families,
                "active_families": active_families,
                "suspended_families": suspended_families,
                "total_storage_bytes": total_storage_bytes,
                "total_storage_gb": total_storage_gb,
                "default_storage_quota_gb": cfg.get("default_storage_quota_gb", 5),
                "revenue_etb": str(etb_revenue),
                "revenue_usd": str(usd_revenue),
                "active_subscriptions": active_subscriptions,
                "trialing_subscriptions": trialing_subscriptions,
                "past_due_subscriptions": past_due_subscriptions,
                "canceled_subscriptions": canceled_subscriptions,
                "expired_subscriptions": expired_subscriptions,
                "failed_payments_count": failed_payments_count,
                "pending_payments_count": pending_payments_count,
                "open_tickets": open_tickets,
                "pending_successions": pending_successions,
            },
            "monthly_revenue": list(monthly_map.values()),
            "system_health": {
                "database_connected": db_ok,
                "maintenance_mode": bool(cfg.get("maintenance_mode", False)),
                "allow_registrations": bool(cfg.get("allow_registrations", True)),
            },
            "recent_audit_logs": AuditLogSerializer(recent_logs, many=True).data,
        })


class AdminUserListView(APIView):
    """
    Searchable, filterable, paginated list of platform accounts.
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
        if is_staff_param in ('true', '1', 'True'):
            queryset = queryset.filter(Q(is_staff=True) | Q(is_superuser=True))
        elif is_staff_param in ('false', '0', 'False'):
            queryset = queryset.filter(is_staff=False, is_superuser=False)

        is_verified_param = request.query_params.get('is_verified')
        if is_verified_param in ('true', '1', 'True'):
            queryset = queryset.filter(is_verified=True)
        elif is_verified_param in ('false', '0', 'False'):
            queryset = queryset.filter(is_verified=False)

        return _paginated_response(queryset, request, AdminUserListSerializer)


class AdminUserDetailView(APIView):
    """
    Platform identity profile and affiliated workspace memberships (NO access to private trees or private media).
    """
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request, user_id):
        user = User.objects.select_related('profile').filter(id=user_id, deleted_at__isnull=True).first()
        if not user:
            return _error_response("NOT_FOUND", "User not found.", status.HTTP_404_NOT_FOUND)
        return success_response(data=AdminUserDetailSerializer(user).data)


class AdminUserSuspendView(APIView):
    """
    Suspends a user platform account, revokes active sessions, and logs an immutable audit trail.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, user_id):
        user = User.objects.filter(id=user_id, deleted_at__isnull=True).first()
        if not user:
            return _error_response("NOT_FOUND", "User not found.", status.HTTP_404_NOT_FOUND)

        if user.id == request.user.id:
            return _error_response("SELF_ACTION_DENIED", "You cannot suspend your own administrator account.", status.HTTP_400_BAD_REQUEST)

        if user.is_superuser and not request.user.is_superuser:
            return _error_response("INSUFFICIENT_PRIVILEGES", "Only a root superuser can suspend a root superuser account.", status.HTTP_403_FORBIDDEN)

        reason = (request.data.get('reason') or '').strip() or 'Administrative suspension'
        with transaction.atomic():
            user.status = User.AccountStatus.SUSPENDED
            user.save(update_fields=['status'])
            UserSession.objects.filter(user=user, is_revoked=False).update(is_revoked=True)

            log_audit_event(
                action=AuditLog.ActionCategory.USER_SUSPEND,
                target_type='User',
                target_id=str(user.id),
                target_label=user.email,
                actor=request.user,
                details={'reason': reason},
                request=request
            )

        return success_response(message=f"User {user.email} suspended successfully.")


class AdminUserActivateView(APIView):
    """
    Reactivates a suspended user platform account.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, user_id):
        user = User.objects.filter(id=user_id, deleted_at__isnull=True).first()
        if not user:
            return _error_response("NOT_FOUND", "User not found.", status.HTTP_404_NOT_FOUND)

        reason = (request.data.get('reason') or '').strip() or 'Administrative reactivation'
        with transaction.atomic():
            user.status = User.AccountStatus.ACTIVE
            user.save(update_fields=['status'])

            log_audit_event(
                action=AuditLog.ActionCategory.USER_ACTIVATE,
                target_type='User',
                target_id=str(user.id),
                target_label=user.email,
                actor=request.user,
                details={'reason': reason},
                request=request
            )

        return success_response(message=f"User {user.email} activated successfully.")


class AdminUserRoleUpdateView(APIView):
    """
    Grants or revokes platform-level staff access (`is_staff`).
    Strictly restricted to root Superusers (`is_superuser`) and recorded in AuditLog.
    """
    permission_classes = [IsPlatformRootSuperuser]

    def post(self, request, user_id):
        user = User.objects.filter(id=user_id, deleted_at__isnull=True).first()
        if not user:
            return _error_response("NOT_FOUND", "User not found.", status.HTTP_404_NOT_FOUND)

        if 'is_staff' not in request.data:
            return _error_response("VALIDATION_ERROR", "Boolean field 'is_staff' is required.", status.HTTP_400_BAD_REQUEST)

        new_is_staff = bool(request.data.get('is_staff'))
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
            user.save(update_fields=['is_staff'])

            log_audit_event(
                action=AuditLog.ActionCategory.SETTINGS_UPDATE,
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
    Dispatches an official administrative notice / email communication to a user and logs an audit entry.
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

        email_sent, delivery_note = dispatch_notice_email(user.email, subject, message)

        log_audit_event(
            action=AuditLog.ActionCategory.USER_NOTICE,
            target_type='User',
            target_id=str(user.id),
            target_label=user.email,
            actor=request.user,
            details={'subject': subject, 'message_preview': message[:150], 'email_sent': email_sent},
            request=request
        )

        return success_response(
            data={'email_sent': email_sent, 'delivery_note': delivery_note},
            message=f"Notice recorded for {user.email}. {delivery_note}",
        )


class AdminWorkspaceListView(APIView):
    """
    Paginated, searchable list of family workspaces (operational metadata only, no private content).
    """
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
    """
    Workspace operational details (owner, plan, status, members count, storage used, billing/support summaries).
    Strictly isolated from private family genealogy, stories, and private media.
    """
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
    """
    Sets workspace status (ACTIVE, SUSPENDED, LOCKED_STORAGE_FULL, ARCHIVED).
    """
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

        return success_response(
            data={'id': str(family.id), 'status': family.status},
            message=f"Workspace {family.name} status updated to {new_status}.",
        )


class AdminSubscriptionListView(APIView):
    """
    Lists platform-wide FamilySubscription records with server-side status/plan filtering and pagination.
    """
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


class AdminPlanListCreateView(APIView):
    """
    Lists all subscription plans (including inactive ones) and allows creating new platform tiers.
    """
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
    """
    Updates an existing subscription plan's pricing, storage ceiling, member limit, or active state.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def patch(self, request, plan_id):
        plan = Plan.objects.filter(id=plan_id).first()
        if not plan:
            return _error_response("NOT_FOUND", "Subscription plan not found.", status.HTTP_404_NOT_FOUND)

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
                    'updated_fields': list(request.data.keys()),
                    'price_etb': str(updated.price_etb),
                    'price_usd': str(updated.price_usd),
                    'storage_limit_bytes': updated.storage_limit_bytes,
                    'member_limit': updated.member_limit,
                    'is_active': updated.is_active,
                },
                request=request,
            )
        return success_response(
            data=AdminPlanSerializer(updated).data,
            message=f"Subscription plan '{updated.name}' updated.",
        )


class AdminPaymentListView(APIView):
    """
    Lists platform-wide payment ledger transactions with provider/status/currency filters & pagination.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        queryset = PaymentTransaction.objects.select_related(
            'family', 'user', 'invoice'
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

        search = (request.query_params.get('search') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(reference__icontains=search) |
                Q(provider_tx_id__icontains=search) |
                Q(family__name__icontains=search) |
                Q(family__slug__icontains=search) |
                Q(user__email__icontains=search)
            )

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
    """
    Safe manual payment reconciliation with verification evidence, idempotency protection,
    and atomic audit trail. Never creates new PaymentTransaction or FamilySubscription records.
    """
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


class AdminPlatformNoticeListCreateView(APIView):
    """
    Lists all platform notices and creates new announcements.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        notices = PlatformNotice.objects.select_related('created_by').order_by('-created_at')
        return success_response(data=PlatformNoticeSerializer(notices, many=True).data)

    def post(self, request):
        title = (request.data.get('title') or '').strip()
        message = (request.data.get('message') or '').strip()
        notice_type = (request.data.get('notice_type') or PlatformNotice.NoticeType.FEATURE).strip().upper()
        is_active = bool(request.data.get('is_active', True))

        if not title or not message:
            return _error_response("VALIDATION_ERROR", "Both notice title and message are required.", status.HTTP_400_BAD_REQUEST)
        if notice_type not in [c[0] for c in PlatformNotice.NoticeType.choices]:
            return _error_response("INVALID_NOTICE_TYPE", "Invalid notice_type.", status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            notice = PlatformNotice.objects.create(
                title=title,
                message=message,
                notice_type=notice_type,
                is_active=is_active,
                created_by=request.user,
            )
            log_audit_event(
                action=AuditLog.ActionCategory.SETTINGS_UPDATE,
                target_type='PlatformNotice',
                target_id=str(notice.id),
                target_label=notice.title,
                actor=request.user,
                details={'event': 'NOTICE_CREATED', 'notice_type': notice.notice_type, 'is_active': notice.is_active},
                request=request,
            )
        return success_response(
            data=PlatformNoticeSerializer(notice).data,
            message="Platform notice created.",
            status_code=status.HTTP_201_CREATED,
        )


class AdminPlatformNoticeDetailView(APIView):
    """
    Updates or deletes an existing platform notice.
    """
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
        if 'is_active' in request.data:
            notice.is_active = bool(request.data.get('is_active'))

        with transaction.atomic():
            notice.save()
            log_audit_event(
                action=AuditLog.ActionCategory.SETTINGS_UPDATE,
                target_type='PlatformNotice',
                target_id=str(notice.id),
                target_label=notice.title,
                actor=request.user,
                details={'event': 'NOTICE_UPDATED', 'is_active': notice.is_active},
                request=request,
            )
        return success_response(data=PlatformNoticeSerializer(notice).data, message="Platform notice updated.")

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
    """
    Paginated, searchable, filterable audit log stream with CSV export support.
    """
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
                    log.actor_email,
                    log.action,
                    log.target_type,
                    log.target_label,
                    log.target_id,
                    log.ip_address or '',
                ])
            return response

        return _paginated_response(queryset, request, AuditLogSerializer)


class AdminSupportTicketListView(APIView):
    """
    Lists support tickets across all categories (Billing, Storage, Technical, Genealogy).
    """
    permission_classes = [IsPlatformSuperAdmin]

    @extend_schema(responses={200: SupportTicketSerializer(many=True)})
    def get(self, request):
        queryset = SupportTicket.objects.select_related('user', 'family').all().order_by('-created_at')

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
    """
    Ticket conversation thread and status transitions.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request, ticket_id):
        ticket = SupportTicket.objects.select_related('user', 'family').filter(id=ticket_id).first()
        if not ticket:
            return _error_response("NOT_FOUND", "Ticket not found.", status.HTTP_404_NOT_FOUND)
        return success_response(data=SupportTicketDetailSerializer(ticket).data)

    def post(self, request, ticket_id):
        """Adds a staff message or updates ticket status."""
        ticket = SupportTicket.objects.filter(id=ticket_id).first()
        if not ticket:
            return _error_response("NOT_FOUND", "Ticket not found.", status.HTTP_404_NOT_FOUND)

        message_text = (request.data.get('message') or '').strip()
        is_internal = bool(request.data.get('is_internal_note', False))
        new_status = (request.data.get('status') or '').strip().upper()

        if not message_text and not new_status:
            return _error_response("EMPTY_MESSAGE", "Message text or status update is required.", status.HTTP_400_BAD_REQUEST)

        msg = None
        with transaction.atomic():
            if message_text:
                msg = SupportTicketMessage.objects.create(
                    ticket=ticket,
                    sender=request.user,
                    message=message_text,
                    is_internal_note=is_internal
                )

            if new_status:
                if new_status not in [c[0] for c in SupportTicket.Status.choices]:
                    return _error_response("INVALID_STATUS", "Invalid ticket status.", status.HTTP_400_BAD_REQUEST)
                old_status = ticket.status
                ticket.status = new_status
                if new_status == SupportTicket.Status.RESOLVED and not ticket.resolved_at:
                    ticket.resolved_at = timezone.now()
                ticket.save()

                if new_status in (SupportTicket.Status.RESOLVED, SupportTicket.Status.CLOSED):
                    log_audit_event(
                        action=AuditLog.ActionCategory.SUPPORT_RESOLVED,
                        target_type='SupportTicket',
                        target_id=str(ticket.id),
                        target_label=ticket.ticket_number,
                        actor=request.user,
                        details={'old_status': old_status, 'new_status': new_status},
                        request=request,
                    )

        return success_response(
            data={"message_id": str(msg.id) if msg else None, "ticket": SupportTicketDetailSerializer(ticket).data},
            message="Ticket updated successfully.",
        )


class AdminPlatformSettingsView(APIView):
    """
    Retrieves and updates validated platform settings dictionary.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def get(self, request):
        settings_qs = PlatformSetting.objects.all().order_by('key')
        data = PlatformSettingSerializer(settings_qs, many=True).data
        return success_response(data={
            "settings": data,
            "effective_general_operations": get_general_platform_settings(),
        })

    def post(self, request):
        key = (request.data.get('key') or '').strip()
        value = request.data.get('value', {})
        description = (request.data.get('description') or '').strip()
        if not key:
            return _error_response("MISSING_KEY", "Setting key required.", status.HTTP_400_BAD_REQUEST)
        if not isinstance(value, dict):
            return _error_response("VALIDATION_ERROR", "Setting value must be a JSON object.", status.HTTP_400_BAD_REQUEST)

        if key == GENERAL_OPERATIONS_KEY:
            try:
                quota_gb = int(value.get('default_storage_quota_gb', 5))
                timeout_h = int(value.get('session_timeout_hours', 24))
            except (TypeError, ValueError):
                return _error_response("VALIDATION_ERROR", "Storage quota and session timeout must be integers.", status.HTTP_400_BAD_REQUEST)
            if quota_gb < 1 or timeout_h < 1:
                return _error_response("VALIDATION_ERROR", "Storage quota and session timeout must be at least 1.", status.HTTP_400_BAD_REQUEST)

            sanitized_value = {
                'maintenance_mode': bool(value.get('maintenance_mode', False)),
                'maintenance_message': str(value.get('maintenance_message') or '').strip() or (
                    'KinKeep is currently undergoing scheduled platform maintenance. '
                    'Family archives are safe and access will resume shortly.'
                ),
                'allow_registrations': bool(value.get('allow_registrations', True)),
                'default_storage_quota_gb': quota_gb,
                'session_timeout_hours': timeout_h,
            }
            value = sanitized_value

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
                details={'value': value},
                request=request
            )

        return success_response(
            data=PlatformSettingSerializer(setting).data,
            message="Platform setting updated.",
        )


class AdminSuccessionRequestListView(APIView):
    """
    Lists continuity succession claims (unavailable, incapacitated, or deceased steward)
    for optional Platform Administrator verification and oversight.
    """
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
    """
    Platform Administrator approval or rejection of a pending continuity succession claim.
    """
    permission_classes = [IsPlatformSuperAdmin]

    def post(self, request, request_id):
        approve = bool(request.data.get('approve', True))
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
