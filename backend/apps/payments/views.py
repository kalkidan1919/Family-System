import json
import logging
from rest_framework import status, permissions
from rest_framework.views import APIView
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema

from apps.families.permissions import IsFamilyBillingAdmin
from apps.common.responses import success_response
from apps.subscriptions.models import Plan
from apps.payments.models import PaymentTransaction
from apps.payments.serializers import (
    BankTransferSubmitSerializer,
    CheckoutInitiateSerializer,
    PaymentTransactionSerializer,
)
from apps.payments.services import (
    initiate_bank_transfer_payment,
    initiate_subscription_checkout,
    process_payment_webhook,
    verify_and_complete_payment,
)
from apps.payments.providers import get_payment_provider
from apps.payments.providers.base import GatewayState

logger = logging.getLogger(__name__)


class CheckoutInitiateView(APIView):
    """
    Initializes a payment transaction and returns a hosted checkout URL
    for Chapa, Adera's only online payment gateway.
    Restricted to Family Owner or explicitly authorized billing administrators.
    """
    permission_classes = [IsFamilyBillingAdmin]

    @extend_schema(request=CheckoutInitiateSerializer)
    def post(self, request, id=None, slug=None):
        family = request.family
        serializer = CheckoutInitiateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        plan_slug = serializer.validated_data['plan_slug']
        provider_name = serializer.validated_data['provider']
        return_url = serializer.validated_data.get('return_url', '')
        from django.conf import settings as django_settings
        backend_base = str(getattr(django_settings, 'BACKEND_URL', '') or '').strip().rstrip('/')
        webhook_callback_url = (
            f"{backend_base}/api/v1/payments/webhooks/{provider_name.lower()}/"
            if backend_base.startswith(('http://', 'https://'))
            else request.build_absolute_uri(f"/api/v1/payments/webhooks/{provider_name.lower()}/")
        )
        idemp_key = (request.headers.get('X-Idempotency-Key') or '').strip()

        plan = Plan.objects.filter(slug=plan_slug, is_active=True).first()
        if not plan:
            return Response(
                {"success": False, "error": {"code": "PLAN_NOT_FOUND", "message": f"Plan '{plan_slug}' does not exist or is inactive."}},
                status=status.HTTP_404_NOT_FOUND
            )

        try:
            checkout_data = initiate_subscription_checkout(
                family=family,
                user=request.user,
                plan=plan,
                provider_name=provider_name,
                return_url=return_url,
                callback_url=webhook_callback_url,
                idempotency_key=idemp_key,
            )
        except ValueError as exc:
            return Response(
                {"success": False, "error": {"code": "PAYMENT_INIT_ERROR", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return success_response(
            data=checkout_data,
            message=f"Checkout initiated successfully via {provider_name}."
        )


class BankTransferSubmitView(APIView):
    """
    Submits a manual Bank Transfer payment claim (CBE, Dashen, Awash) with reference & note.
    Remains PENDING until verified & reconciled by a Platform Super Admin.
    """
    permission_classes = [IsFamilyBillingAdmin]

    @extend_schema(request=BankTransferSubmitSerializer)
    def post(self, request, id=None, slug=None):
        family = request.family
        serializer = BankTransferSubmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        plan = Plan.objects.filter(slug=serializer.validated_data['plan_slug'], is_active=True).first()
        if not plan:
            return Response(
                {"success": False, "error": {"code": "PLAN_NOT_FOUND", "message": "Selected subscription plan not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            tx = initiate_bank_transfer_payment(
                family=family,
                user=request.user,
                plan=plan,
                bank_name=serializer.validated_data['bank_name'],
                bank_reference=serializer.validated_data['bank_reference'],
                evidence_note=serializer.validated_data.get('evidence_note', ''),
                currency=serializer.validated_data.get('currency', 'ETB'),
                idempotency_key=(request.headers.get('X-Idempotency-Key') or '').strip(),
            )
        except ValueError as exc:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from apps.notifications.models import Notification
        from apps.notifications.services import notify_platform_super_admins
        notify_platform_super_admins(
            title="Bank Transfer Verification Needed",
            description=f"{family.name} submitted a {tx.currency} {tx.amount} bank transfer reference ({tx.reference}).",
            category=Notification.Category.PAYMENT,
            actor=request.user,
            family=family,
            action_url="/admin/billing",
        )

        return success_response(
            data=PaymentTransactionSerializer(tx).data,
            message="Bank transfer reference submitted and queued for administrator verification.",
            status_code=status.HTTP_201_CREATED,
        )


class PaymentTransactionListView(APIView):
    """
    Lists ledger history of all payment transactions for the family workspace.
    Restricted to Family Owner or explicitly authorized billing administrators.
    """
    permission_classes = [IsFamilyBillingAdmin]

    @extend_schema(responses={200: PaymentTransactionSerializer(many=True)})
    def get(self, request, id=None, slug=None):
        family = request.family
        transactions = family.payment_transactions.select_related('plan').all().order_by('-created_at')
        return success_response(data=PaymentTransactionSerializer(transactions, many=True).data)


class PaymentWebhookView(APIView):
    """
    Public unauthenticated callback endpoint receiving payment events from
    Chapa.
    Supports both POST signed webhooks and Chapa GET callbacks (always verifying
    authoritative status server-side via the provider API).
    """
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request, provider):
        provider_name = provider.upper()
        if provider_name != 'CHAPA':
            return Response(
                {"status": "error", "message": "GET callback verification is only supported for Chapa hosted callbacks."},
                status=status.HTTP_405_METHOD_NOT_ALLOWED,
            )

        reference = (
            request.GET.get('trx_ref')
            or request.GET.get('tx_ref')
            or request.GET.get('ref')
            or request.GET.get('reference')
            or ''
        ).strip()
        if not reference:
            return Response(
                {"status": "error", "message": "Missing transaction reference query parameter."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        tx = PaymentTransaction.objects.filter(reference=reference, provider=provider_name).first()
        if not tx:
            return Response(
                {"status": "error", "message": f"Transaction '{reference}' not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        ok, msg, details = verify_and_complete_payment(
            reference=reference,
            callback_payload={"tx_ref": reference},
        )
        if not ok:
            logger.warning("Payment GET callback failed for %s (%s): %s", provider.upper(), reference, msg)
            return Response({"status": "error", "message": msg}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"status": "success", "message": msg, "data": details}, status=status.HTTP_200_OK)

    def post(self, request, provider):
        provider_name = provider.upper()
        raw_payload = request.body
        headers = dict(request.headers)

        try:
            payload_dict = json.loads(raw_payload.decode('utf-8')) if raw_payload else {}
        except Exception:
            payload_dict = dict(request.data)

        success, msg, details = process_payment_webhook(
            provider_name=provider_name,
            raw_payload=raw_payload,
            payload_dict=payload_dict,
            headers=headers
        )

        if not success:
            logger.warning("Payment webhook failed for %s: %s", provider_name, msg)
            return Response(
                {"status": "error", "message": msg},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            {"status": "success", "message": msg, "data": details},
            status=status.HTTP_200_OK
        )


class VerifyPaymentStatusView(APIView):
    """
    Invoked when customer returns from payment redirect to verify real-time status.
    Performs outbound server-side status inquiry. Never trusts frontend assertions or
    self-approves bank transfers.
    """
    permission_classes = [IsFamilyBillingAdmin]

    def post(self, request, id=None, slug=None):
        family = request.family
        reference = request.data.get('reference')
        if not reference:
            return Response(
                {"success": False, "error": {"code": "MISSING_PARAM", "message": "Reference is required."}},
                status=status.HTTP_400_BAD_REQUEST
            )

        payment_tx = PaymentTransaction.objects.filter(family=family, reference=reference).first()
        if not payment_tx:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Transaction not found."}},
                status=status.HTTP_404_NOT_FOUND
            )

        if payment_tx.status == PaymentTransaction.TransactionStatus.COMPLETED:
            return success_response(data=PaymentTransactionSerializer(payment_tx).data, message="Payment already verified and completed.")

        if payment_tx.provider == PaymentTransaction.PaymentProvider.BANK_TRANSFER:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "AWAITING_ADMIN_VERIFICATION",
                        "message": "Bank transfers require Platform Administrator verification against bank settlement records.",
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        ok, proc_msg, details = verify_and_complete_payment(reference=payment_tx.reference)
        payment_tx.refresh_from_db()
        if ok:
            return success_response(data=PaymentTransactionSerializer(payment_tx).data, message=proc_msg)

        gateway_state = details.get('gateway_state')
        if payment_tx.status == PaymentTransaction.TransactionStatus.FAILED:
            code, http_status = "PAYMENT_FAILED", status.HTTP_400_BAD_REQUEST
        elif gateway_state == GatewayState.PENDING:
            code, http_status = "PAYMENT_PENDING", status.HTTP_409_CONFLICT
        else:
            code, http_status = "GATEWAY_UNREACHABLE", status.HTTP_503_SERVICE_UNAVAILABLE
        return Response(
            {"success": False, "error": {"code": code, "message": proc_msg}},
            status=http_status,
        )


class PaymentGatewayStatusView(APIView):
    """
    Reports live gateway readiness (e.g., whether CHAPA_SECRET_KEY is configured
    for real hosted checkout or running in local test mode).
    """
    permission_classes = [IsFamilyBillingAdmin]

    def get(self, request, id=None, slug=None):
        return success_response(data={"chapa": get_payment_provider('CHAPA').get_gateway_status()})
