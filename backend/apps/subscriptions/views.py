from django.http import HttpResponse
from rest_framework import status, permissions
from rest_framework.views import APIView
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema

from apps.families.permissions import IsFamilyMember, IsFamilyBillingAdmin, has_family_permission
from apps.common.responses import success_response
from apps.subscriptions.models import Plan, FamilySubscription, Invoice
from apps.subscriptions.serializers import (
    PlanSerializer, FamilySubscriptionSerializer, InvoiceSerializer
)
from apps.subscriptions.services import (
    seed_default_plans, get_family_storage_summary,
    build_invoice_pdf_bytes, get_family_export_counts, build_family_archive_zip,
)


class PlanListView(APIView):
    """
    Public / Authenticated endpoint listing all available subscription plans
    with pricing in ETB and USD, storage allowances, and feature entitlements.
    """
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    @extend_schema(responses={200: PlanSerializer(many=True)})
    def get(self, request):
        plans = Plan.objects.filter(is_active=True).order_by('sort_order', 'price_etb')
        if not plans.exists():
            seed_default_plans()
            plans = Plan.objects.filter(is_active=True).order_by('sort_order', 'price_etb')
        return success_response(data=PlanSerializer(plans, many=True).data)


class FamilySubscriptionDetailView(APIView):
    """
    Returns current active subscription tier, billing period, and status for a family workspace.
    """
    permission_classes = [IsFamilyMember]

    @extend_schema(responses={200: FamilySubscriptionSerializer})
    def get(self, request, id=None, slug=None):
        family = request.family
        subscription = getattr(family, 'subscription', None)
        can_view_billing = (
            has_family_permission(request.family_membership, 'billing.manage')
            or has_family_permission(request.family_membership, 'billing.view')
        )

        if not subscription:
            # Fall back to Free Heritage tier
            free_plan = Plan.objects.filter(slug='free-heritage').first()
            if not free_plan:
                seed_default_plans()
                free_plan = Plan.objects.filter(slug='free-heritage').first()

            if not can_view_billing:
                return success_response(data={
                    "family_id": str(family.id),
                    "plan": {
                        "name": free_plan.name if free_plan else "Free Heritage",
                        "slug": free_plan.slug if free_plan else "free-heritage",
                        "storage_limit_gb": free_plan.storage_limit_gb if free_plan else 1.0,
                        "member_limit": free_plan.member_limit if free_plan else 5,
                        "features": free_plan.features if free_plan else {},
                    },
                    "status": "ACTIVE",
                    "days_remaining": 365,
                    "is_active_subscription": True,
                })

            return success_response(data={
                "id": None,
                "family_id": str(family.id),
                "plan": PlanSerializer(free_plan).data if free_plan else None,
                "status": "ACTIVE",
                "currency": "ETB",
                "days_remaining": 365,
                "is_active_subscription": True,
                "cancel_at_period_end": False
            })

        if not can_view_billing:
            plan = subscription.plan
            return success_response(data={
                "family_id": str(family.id),
                "plan": {
                    "name": plan.name,
                    "slug": plan.slug,
                    "storage_limit_gb": plan.storage_limit_gb,
                    "member_limit": plan.member_limit,
                    "features": plan.features,
                },
                "status": subscription.status,
                "days_remaining": subscription.days_remaining,
                "is_active_subscription": subscription.is_active_subscription,
            })

        return success_response(data=FamilySubscriptionSerializer(subscription).data)


class FamilyStorageUsageView(APIView):
    """
    Provides real-time storage meter: bytes consumed, media breakdown, quota ceilings,
    and member limits. Used by billing gauges and upload validation gates.
    """
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        family = request.family
        summary = get_family_storage_summary(family)
        return success_response(data=summary)


class FamilyInvoiceListView(APIView):
    """
    Returns historical billing statements and paid invoices for the family workspace.
    Restricted to Family Owner or explicitly authorized billing administrators.
    """
    permission_classes = [IsFamilyBillingAdmin]

    @extend_schema(responses={200: InvoiceSerializer(many=True)})
    def get(self, request, id=None, slug=None):
        family = request.family
        invoices = family.invoices.all().order_by('-created_at')
        return success_response(data=InvoiceSerializer(invoices, many=True).data)


class FamilyCancelSubscriptionView(APIView):
    """
    Cancels workspace subscription renewal at the end of the current billing cycle.
    Does not delete existing data or cut off access immediately.
    Restricted to Family Owner or explicitly authorized billing administrators.
    """
    permission_classes = [IsFamilyBillingAdmin]

    def post(self, request, id=None, slug=None):
        family = request.family
        subscription = getattr(family, 'subscription', None)
        if not subscription:
            return Response(
                {"success": False, "error": {"code": "NO_SUBSCRIPTION", "message": "No active subscription to cancel."}},
                status=status.HTTP_400_BAD_REQUEST
            )

        subscription.cancel_at_period_end = True
        subscription.save(update_fields=['cancel_at_period_end'])
        return success_response(message="Subscription renewal successfully cancelled for period end.")


class FamilyResumeSubscriptionView(APIView):
    """Restores automatic renewal for a subscription scheduled to cancel at period end."""
    permission_classes = [IsFamilyBillingAdmin]

    def post(self, request, id=None, slug=None):
        family = request.family
        subscription = getattr(family, 'subscription', None)
        if not subscription:
            return Response(
                {"success": False, "error": {"code": "NO_SUBSCRIPTION", "message": "No subscription found to resume."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        subscription.cancel_at_period_end = False
        subscription.save(update_fields=['cancel_at_period_end'])
        return success_response(
            data=FamilySubscriptionSerializer(subscription).data,
            message="Subscription renewal resumed.",
        )


class InvoiceReceiptPdfView(APIView):
    """Generates and returns a real downloadable PDF receipt for an invoice."""
    permission_classes = [IsFamilyBillingAdmin]

    def get(self, request, invoice_id, id=None, slug=None):
        family = request.family
        invoice = Invoice.objects.filter(id=invoice_id, family=family).first()
        if not invoice:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Invoice not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        pdf_bytes = build_invoice_pdf_bytes(invoice)
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="KinKeep-{invoice.invoice_number}.pdf"'
        return response


class FamilyArchiveExportView(APIView):
    """Returns export summary counts or downloads a live ZIP archive of family records."""
    permission_classes = [IsFamilyBillingAdmin]

    def get(self, request, id=None, slug=None):
        family = request.family
        if request.query_params.get('summary') in ('1', 'true', 'yes'):
            return success_response(data=get_family_export_counts(family))

        zip_bytes = build_family_archive_zip(family)
        response = HttpResponse(zip_bytes, content_type='application/zip')
        response['Content-Disposition'] = f'attachment; filename="kinkeep-{family.slug}-archive.zip"'
        return response
