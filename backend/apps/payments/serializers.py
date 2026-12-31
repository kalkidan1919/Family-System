import os
from rest_framework import serializers
from apps.payments.models import PaymentTransaction


class CheckoutInitiateSerializer(serializers.Serializer):
    plan_slug = serializers.CharField(required=True)
    provider = serializers.ChoiceField(
        choices=[(PaymentTransaction.PaymentProvider.CHAPA, 'Chapa')],
        default=PaymentTransaction.PaymentProvider.CHAPA
    )
    return_url = serializers.CharField(required=False, allow_blank=True, default='')
    cancel_url = serializers.CharField(required=False, allow_blank=True, default='')


class BankTransferSubmitSerializer(serializers.Serializer):
    plan_slug = serializers.CharField(required=True)
    bank_name = serializers.CharField(required=True, max_length=100)
    bank_reference = serializers.CharField(required=True, max_length=150)
    currency = serializers.ChoiceField(choices=[('ETB', 'ETB'), ('USD', 'USD')], default='ETB')
    evidence_note = serializers.CharField(required=False, allow_blank=True, default='')


class PaymentTransactionSerializer(serializers.ModelSerializer):
    plan_name = serializers.SerializerMethodField()
    plan_slug = serializers.SerializerMethodField()
    invoice_id = serializers.SerializerMethodField()
    invoice_number = serializers.SerializerMethodField()
    invoice_pdf_url = serializers.SerializerMethodField()
    chapa_receipt_url = serializers.SerializerMethodField()

    class Meta:
        model = PaymentTransaction
        fields = [
            'id', 'reference', 'provider', 'provider_tx_id', 'amount',
            'currency', 'status', 'payment_method_type', 'checkout_url',
            'plan_name', 'plan_slug', 'invoice_id', 'invoice_number',
            'invoice_pdf_url', 'chapa_receipt_url', 'completed_at',
            'error_message', 'created_at'
        ]
        read_only_fields = fields

    def get_plan_name(self, obj):
        return obj.plan.name if obj.plan else ""

    def get_plan_slug(self, obj):
        return obj.plan.slug if obj.plan else ""

    def get_invoice_id(self, obj):
        return str(obj.invoice_id) if obj.invoice_id else None

    def get_invoice_number(self, obj):
        return obj.invoice.invoice_number if obj.invoice_id and obj.invoice else ""

    def get_invoice_pdf_url(self, obj):
        if obj.invoice_id and obj.family_id:
            return f"/api/v1/families/by-slug/{obj.family.slug}/invoices/{obj.invoice_id}/receipt/"
        return ""

    def get_chapa_receipt_url(self, obj):
        if obj.provider != PaymentTransaction.PaymentProvider.CHAPA:
            return ""
        secret_key = os.getenv('CHAPA_SECRET_KEY', '').strip()
        # chapa.link/payment-receipt/<ref> only resolves for Chapa Live transactions;
        # Test Mode (CHASECK_TEST-...) references return 404 on chapa.link.
        if secret_key.startswith('CHASECK_TEST-'):
            return ""
        verified_payload = (obj.webhook_payload or {}).get('verified', {}) if isinstance(obj.webhook_payload, dict) else {}
        gw_ref = ""
        if isinstance(verified_payload, dict):
            gw_ref = str(verified_payload.get('reference') or verified_payload.get('ref_id') or '').strip()
        if not gw_ref and obj.provider_tx_id and not obj.provider_tx_id.startswith('KK-TX-'):
            gw_ref = obj.provider_tx_id.strip()
        if gw_ref and not gw_ref.startswith('KK-TX-'):
            return f"https://chapa.link/payment-receipt/{gw_ref}"
        return ""
