from rest_framework import serializers
from apps.support.models import SupportTicket, SupportTicketMessage


class UserSupportTicketMessageSerializer(serializers.ModelSerializer):
    sender_name = serializers.SerializerMethodField()
    is_staff_reply = serializers.SerializerMethodField()

    class Meta:
        model = SupportTicketMessage
        fields = ['id', 'sender_name', 'is_staff_reply', 'message', 'created_at']

    def get_sender_name(self, obj):
        if obj.sender:
            return obj.sender.full_name or obj.sender.email
        return "KinKeep Support"

    def get_is_staff_reply(self, obj):
        return bool(obj.sender and (obj.sender.is_staff or obj.sender.is_superuser))


class UserSupportTicketSerializer(serializers.ModelSerializer):
    family_name = serializers.CharField(source='family.name', read_only=True)
    family_slug = serializers.CharField(source='family.slug', read_only=True)
    messages = serializers.SerializerMethodField()

    class Meta:
        model = SupportTicket
        fields = [
            'id', 'ticket_number', 'family_name', 'family_slug',
            'subject', 'category', 'priority', 'status', 'description',
            'messages', 'created_at', 'resolved_at'
        ]

    def get_messages(self, obj):
        # Strictly exclude internal staff notes from ordinary user views
        public_msgs = obj.messages.filter(is_internal_note=False).select_related('sender').order_by('created_at')
        return UserSupportTicketMessageSerializer(public_msgs, many=True).data


class UserSupportTicketCreateSerializer(serializers.Serializer):
    subject = serializers.CharField(max_length=255)
    category = serializers.ChoiceField(choices=SupportTicket.Category.choices, default=SupportTicket.Category.BILLING)
    priority = serializers.ChoiceField(choices=SupportTicket.Priority.choices, default=SupportTicket.Priority.MEDIUM)
    description = serializers.CharField()
    family_slug = serializers.CharField(required=False, allow_blank=True, default='')
