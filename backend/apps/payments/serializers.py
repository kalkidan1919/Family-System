from rest_framework import serializers
from apps.payments.models import PaymentTransaction


class CheckoutInitiateSerializer(serializers.Serializer):
    plan_slug = serializers.CharField(required=True)
    provider = serializers.ChoiceField(
        choices=PaymentTransaction.PaymentProvider.choices,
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

    class Meta:
        model = PaymentTransaction
        fields = [
            'id', 'reference', 'provider', 'provider_tx_id', 'amount',
            'currency', 'status', 'payment_method_type', 'checkout_url',
            'plan_name', 'plan_slug', 'completed_at', 'error_message', 'created_at'
        ]
        read_only_fields = fields

    def get_plan_name(self, obj):
        return obj.plan.name if obj.plan else ""

    def get_plan_slug(self, obj):
        return obj.plan.slug if obj.plan else ""
