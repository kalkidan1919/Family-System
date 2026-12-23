from django.db.models import Sum
from rest_framework import serializers
from apps.accounts.models import User
from apps.families.models import Family, FamilyMembership, FamilyRole
from apps.audit.models import AuditLog
from apps.support.models import SupportTicket, SupportTicketMessage
from apps.platform_admin.models import PlatformNotice, PlatformSetting
from apps.media_storage.models import MediaAsset
from apps.media_storage.services import get_effective_storage_limit_bytes
from apps.subscriptions.models import Plan, FamilySubscription, Invoice
from apps.payments.models import PaymentTransaction


class AdminUserListSerializer(serializers.ModelSerializer):
    family_count = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'email', 'full_name', 'phone_number', 'status',
            'is_verified', 'is_staff', 'is_superuser', 'family_count',
            'last_login_at', 'created_at'
        ]

    def get_family_count(self, obj):
        return obj.family_memberships.filter(status=FamilyMembership.MembershipStatus.ACTIVE).count()


class AdminUserDetailSerializer(serializers.ModelSerializer):
    workspaces = serializers.SerializerMethodField()
    profile = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'email', 'full_name', 'phone_number', 'status',
            'is_verified', 'is_staff', 'is_superuser', 'preferred_language',
            'last_login_at', 'created_at', 'updated_at', 'profile', 'workspaces'
        ]

    def get_profile(self, obj):
        prof = getattr(obj, 'profile', None)
        if not prof:
            return None
        return {
            'location_country': prof.location_country,
            'location_city': prof.location_city,
            'timezone': prof.timezone,
        }

    def get_workspaces(self, obj):
        memberships = obj.family_memberships.select_related('family', 'family__subscription', 'family__subscription__plan', 'role')
        return [
            {
                "family_id": str(m.family.id),
                "family_name": m.family.name,
                "family_slug": m.family.slug,
                "family_status": m.family.status,
                "role_name": m.role.name,
                "role_code": m.role.code,
                "status": m.status,
                "plan_name": m.family.subscription.plan.name if hasattr(m.family, 'subscription') and m.family.subscription else "Free Heritage",
                "subscription_status": m.family.subscription.status if hasattr(m.family, 'subscription') and m.family.subscription else "FREE",
                "joined_at": m.joined_at,
            }
            for m in memberships
        ]


class AdminWorkspaceListSerializer(serializers.ModelSerializer):
    owner_email = serializers.SerializerMethodField()
    owner_name = serializers.SerializerMethodField()
    member_count = serializers.SerializerMethodField()
    storage_used_mb = serializers.SerializerMethodField()
    storage_used_gb = serializers.SerializerMethodField()
    storage_limit_gb = serializers.SerializerMethodField()
    plan_name = serializers.SerializerMethodField()
    plan_slug = serializers.SerializerMethodField()
    subscription_status = serializers.SerializerMethodField()

    class Meta:
        model = Family
        fields = [
            'id', 'name', 'slug', 'origin_city', 'origin_country',
            'status', 'owner_email', 'owner_name', 'member_count',
            'storage_used_mb', 'storage_used_gb', 'storage_limit_gb',
            'plan_name', 'plan_slug', 'subscription_status', 'created_at'
        ]

    def get_owner_email(self, obj):
        return obj.created_by.email if obj.created_by else ""

    def get_owner_name(self, obj):
        return obj.created_by.full_name if obj.created_by else ""

    def get_member_count(self, obj):
        return obj.memberships.filter(status='ACTIVE').count()

    def get_storage_used_mb(self, obj):
        used = MediaAsset.objects.filter(
            family=obj, processing_status=MediaAsset.ProcessingStatus.READY
        ).aggregate(total=Sum('file_size_bytes'))['total'] or 0
        return round(used / (1024 * 1024), 2)

    def get_storage_used_gb(self, obj):
        used = MediaAsset.objects.filter(
            family=obj, processing_status=MediaAsset.ProcessingStatus.READY
        ).aggregate(total=Sum('file_size_bytes'))['total'] or 0
        return round(used / (1024 * 1024 * 1024), 4)

    def get_storage_limit_gb(self, obj):
        return round(get_effective_storage_limit_bytes(obj) / (1024 * 1024 * 1024), 2)

    def get_plan_name(self, obj):
        sub = getattr(obj, 'subscription', None)
        if sub and sub.plan:
            return sub.plan.name
        return "Free Heritage"

    def get_plan_slug(self, obj):
        sub = getattr(obj, 'subscription', None)
        if sub and sub.plan:
            return sub.plan.slug
        return "free-heritage"

    def get_subscription_status(self, obj):
        sub = getattr(obj, 'subscription', None)
        if sub:
            return sub.status
        return "FREE"


class AdminWorkspaceDetailSerializer(AdminWorkspaceListSerializer):
    """
    Strictly operational workspace view: founder/owner, active stewards, membership counts,
    quota, subscription, billing & support summaries, and operational audit trail.
    Never exposes private family genealogy, stories, or media content.
    """
    member_limit = serializers.SerializerMethodField()
    stewards = serializers.SerializerMethodField()
    subscription = serializers.SerializerMethodField()
    support_tickets_count = serializers.SerializerMethodField()
    open_support_tickets_count = serializers.SerializerMethodField()
    recent_payments = serializers.SerializerMethodField()
    recent_invoices = serializers.SerializerMethodField()
    recent_audit_logs = serializers.SerializerMethodField()

    class Meta(AdminWorkspaceListSerializer.Meta):
        fields = AdminWorkspaceListSerializer.Meta.fields + [
            'description', 'member_limit', 'stewards', 'subscription',
            'support_tickets_count', 'open_support_tickets_count',
            'recent_payments', 'recent_invoices', 'recent_audit_logs', 'updated_at'
        ]

    def get_member_limit(self, obj):
        sub = getattr(obj, 'subscription', None)
        if sub and sub.plan:
            return sub.plan.member_limit
        return 10

    def get_stewards(self, obj):
        steward_memberships = obj.memberships.filter(
            status=FamilyMembership.MembershipStatus.ACTIVE,
            role__code__in=[FamilyRole.SystemRole.OWNER, FamilyRole.SystemRole.LEGACY_STEWARD],
        ).select_related('user', 'role')
        return [
            {
                'email': m.user.email,
                'full_name': m.user.full_name,
                'role': m.role.name,
                'role_code': m.role.code,
            }
            for m in steward_memberships
        ]

    def get_subscription(self, obj):
        sub = getattr(obj, 'subscription', None)
        if not sub:
            return None
        return {
            'id': str(sub.id),
            'plan_id': str(sub.plan.id),
            'plan_name': sub.plan.name,
            'plan_slug': sub.plan.slug,
            'status': sub.status,
            'currency': sub.currency,
            'current_period_start': sub.current_period_start,
            'current_period_end': sub.current_period_end,
            'cancel_at_period_end': sub.cancel_at_period_end,
            'days_remaining': sub.days_remaining,
        }

    def get_support_tickets_count(self, obj):
        return obj.support_tickets.count()

    def get_open_support_tickets_count(self, obj):
        return obj.support_tickets.filter(
            status__in=[SupportTicket.Status.OPEN, SupportTicket.Status.IN_PROGRESS]
        ).count()

    def get_recent_payments(self, obj):
        txs = obj.payment_transactions.order_by('-created_at')[:10]
        return [
            {
                'id': str(t.id),
                'reference': t.reference,
                'provider': t.provider,
                'amount': str(t.amount),
                'currency': t.currency,
                'status': t.status,
                'created_at': t.created_at,
            }
            for t in txs
        ]

    def get_recent_invoices(self, obj):
        invoices = Invoice.objects.filter(family=obj).order_by('-created_at')[:10]
        return [
            {
                'id': str(inv.id),
                'invoice_number': inv.invoice_number,
                'amount': str(inv.amount),
                'currency': inv.currency,
                'status': inv.status,
                'created_at': inv.created_at,
            }
            for inv in invoices
        ]

    def get_recent_audit_logs(self, obj):
        logs = AuditLog.objects.filter(target_type='Family', target_id=str(obj.id)).order_by('-created_at')[:10]
        return AuditLogSerializer(logs, many=True).data


class AdminPlanSerializer(serializers.ModelSerializer):
    storage_limit_gb = serializers.FloatField(read_only=True)
    active_subscriptions_count = serializers.SerializerMethodField()

    class Meta:
        model = Plan
        fields = [
            'id', 'name', 'slug', 'tagline', 'description',
            'price_etb', 'price_usd', 'billing_interval',
            'storage_limit_bytes', 'storage_limit_gb', 'member_limit',
            'features', 'badge', 'is_active', 'sort_order',
            'active_subscriptions_count', 'created_at', 'updated_at'
        ]

    def get_active_subscriptions_count(self, obj):
        return obj.subscriptions.filter(
            status__in=[
                FamilySubscription.SubscriptionStatus.ACTIVE,
                FamilySubscription.SubscriptionStatus.TRIALING,
            ]
        ).count()

    def validate_price_etb(self, value):
        if value < 0:
            raise serializers.ValidationError("ETB price cannot be negative.")
        return value

    def validate_price_usd(self, value):
        if value < 0:
            raise serializers.ValidationError("USD price cannot be negative.")
        return value

    def validate_storage_limit_bytes(self, value):
        if value < 0:
            raise serializers.ValidationError("Storage limit cannot be negative.")
        return value

    def validate_member_limit(self, value):
        if value < 1:
            raise serializers.ValidationError("Member limit must be at least 1.")
        return value


class AdminSubscriptionSerializer(serializers.ModelSerializer):
    family_id = serializers.UUIDField(source='family.id', read_only=True)
    family_name = serializers.CharField(source='family.name', read_only=True)
    family_slug = serializers.CharField(source='family.slug', read_only=True)
    owner_email = serializers.SerializerMethodField()
    plan_id = serializers.UUIDField(source='plan.id', read_only=True)
    plan_name = serializers.CharField(source='plan.name', read_only=True)
    plan_slug = serializers.CharField(source='plan.slug', read_only=True)
    days_remaining = serializers.IntegerField(read_only=True)
    is_active_subscription = serializers.BooleanField(read_only=True)

    class Meta:
        model = FamilySubscription
        fields = [
            'id', 'family_id', 'family_name', 'family_slug', 'owner_email',
            'plan_id', 'plan_name', 'plan_slug', 'status', 'currency',
            'current_period_start', 'current_period_end', 'cancel_at_period_end',
            'canceled_at', 'days_remaining', 'is_active_subscription',
            'created_at', 'updated_at'
        ]

    def get_owner_email(self, obj):
        return obj.family.created_by.email if obj.family and obj.family.created_by else ""


class AdminPaymentTransactionSerializer(serializers.ModelSerializer):
    family_id = serializers.UUIDField(source='family.id', read_only=True)
    family_name = serializers.CharField(source='family.name', read_only=True)
    family_slug = serializers.CharField(source='family.slug', read_only=True)
    user_email = serializers.SerializerMethodField()
    plan_name = serializers.SerializerMethodField()
    invoice_number = serializers.SerializerMethodField()
    reconciliations = serializers.SerializerMethodField()
    bank_submission = serializers.SerializerMethodField()

    class Meta:
        model = PaymentTransaction
        fields = [
            'id', 'reference', 'provider', 'provider_tx_id',
            'amount', 'currency', 'status', 'payment_method_type',
            'family_id', 'family_name', 'family_slug', 'user_email',
            'plan_name', 'invoice_number', 'error_message',
            'bank_submission', 'reconciliations',
            'completed_at', 'created_at', 'updated_at'
        ]

    def get_user_email(self, obj):
        return obj.user.email if obj.user else ""

    def get_plan_name(self, obj):
        if obj.plan:
            return obj.plan.name
        if obj.subscription and obj.subscription.plan:
            return obj.subscription.plan.name
        return ""

    def get_invoice_number(self, obj):
        return obj.invoice.invoice_number if obj.invoice else ""

    def get_reconciliations(self, obj):
        if isinstance(obj.webhook_payload, dict):
            recs = obj.webhook_payload.get('reconciliations')
            if isinstance(recs, list):
                return recs
        return []

    def get_bank_submission(self, obj):
        if isinstance(obj.webhook_payload, dict) and obj.webhook_payload.get('submission_type') == 'BANK_TRANSFER':
            return {
                'bank_name': obj.webhook_payload.get('bank_name', ''),
                'submitted_reference': obj.webhook_payload.get('submitted_reference', ''),
                'evidence_note': obj.webhook_payload.get('evidence_note', ''),
            }
        return None


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = [
            'id', 'actor_email', 'action', 'target_type', 'target_id',
            'target_label', 'ip_address', 'user_agent', 'details', 'created_at'
        ]


class SupportTicketMessageSerializer(serializers.ModelSerializer):
    sender_name = serializers.SerializerMethodField()

    class Meta:
        model = SupportTicketMessage
        fields = ['id', 'sender_name', 'message', 'is_internal_note', 'created_at']

    def get_sender_name(self, obj):
        if obj.sender:
            return obj.sender.full_name or obj.sender.email
        return "Support Agent"


class SupportTicketSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source='user.email', read_only=True)
    user_name = serializers.SerializerMethodField()
    family_name = serializers.CharField(source='family.name', read_only=True)
    family_slug = serializers.CharField(source='family.slug', read_only=True)
    assigned_to_email = serializers.SerializerMethodField()
    messages_count = serializers.SerializerMethodField()

    class Meta:
        model = SupportTicket
        fields = [
            'id', 'ticket_number', 'user_email', 'user_name',
            'family_name', 'family_slug', 'assigned_to_email',
            'subject', 'category', 'priority', 'status', 'description',
            'messages_count', 'created_at', 'resolved_at'
        ]

    def get_user_name(self, obj):
        if obj.user:
            return obj.user.full_name or obj.user.email
        return ""

    def get_assigned_to_email(self, obj):
        return obj.assigned_to.email if obj.assigned_to else ""

    def get_messages_count(self, obj):
        return obj.messages.count()


class SupportTicketDetailSerializer(SupportTicketSerializer):
    messages = SupportTicketMessageSerializer(many=True, read_only=True)

    class Meta(SupportTicketSerializer.Meta):
        fields = SupportTicketSerializer.Meta.fields + ['messages']


class PlatformNoticeSerializer(serializers.ModelSerializer):
    created_by_email = serializers.SerializerMethodField()

    class Meta:
        model = PlatformNotice
        fields = [
            'id', 'title', 'message', 'notice_type', 'target_audience',
            'is_active', 'scheduled_for', 'delivered_count', 'last_published_at',
            'created_by_email', 'created_at'
        ]

    def get_created_by_email(self, obj):
        return obj.created_by.email if obj.created_by else "system"


class PlatformSettingSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlatformSetting
        fields = ['key', 'value', 'description', 'updated_at']
