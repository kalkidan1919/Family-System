import uuid
from django.db import transaction
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.responses import success_response
from apps.families.models import FamilyMembership
from apps.support.models import SupportTicket, SupportTicketMessage
from apps.support.serializers import (
    UserSupportTicketCreateSerializer,
    UserSupportTicketSerializer,
)


class UserSupportTicketListCreateView(APIView):
    """
    Allows any authenticated user to submit support tickets and view their own tickets.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        tickets = (
            SupportTicket.objects.filter(user=request.user)
            .select_related('family')
            .order_by('-created_at')[:50]
        )
        return success_response(data=UserSupportTicketSerializer(tickets, many=True).data)

    def post(self, request):
        serializer = UserSupportTicketCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        family = None
        family_slug = (serializer.validated_data.get('family_slug') or '').strip()
        if family_slug:
            membership = FamilyMembership.objects.filter(
                user=request.user,
                family__slug=family_slug,
                status=FamilyMembership.MembershipStatus.ACTIVE,
            ).select_related('family').first()
            if not membership:
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "You are not an active member of that Family Workspace."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
            family = membership.family

        with transaction.atomic():
            ticket_number = f"TCK-{uuid.uuid4().hex[:6].upper()}"
            ticket = SupportTicket.objects.create(
                ticket_number=ticket_number,
                user=request.user,
                family=family,
                subject=serializer.validated_data['subject'].strip(),
                category=serializer.validated_data['category'],
                priority=serializer.validated_data['priority'],
                description=serializer.validated_data['description'].strip(),
            )

        return success_response(
            data=UserSupportTicketSerializer(ticket).data,
            message=f"Support ticket {ticket.ticket_number} submitted.",
            status_code=status.HTTP_201_CREATED,
        )


class UserSupportTicketDetailView(APIView):
    """
    Allows the ticket owner to view public conversation history (excluding internal notes)
    and post follow-up replies.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, ticket_id):
        ticket = SupportTicket.objects.filter(id=ticket_id, user=request.user).select_related('family').first()
        if not ticket:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Support ticket not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        return success_response(data=UserSupportTicketSerializer(ticket).data)

    def post(self, request, ticket_id):
        ticket = SupportTicket.objects.filter(id=ticket_id, user=request.user).first()
        if not ticket:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Support ticket not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        message_text = (request.data.get('message') or '').strip()
        if not message_text:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Reply message is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            SupportTicketMessage.objects.create(
                ticket=ticket,
                sender=request.user,
                message=message_text,
                is_internal_note=False,
            )
            if ticket.status in (SupportTicket.Status.WAITING_USER, SupportTicket.Status.RESOLVED):
                ticket.status = SupportTicket.Status.OPEN
                ticket.save(update_fields=['status', 'updated_at'])

        return success_response(
            data=UserSupportTicketSerializer(ticket).data,
            message="Reply posted to support ticket.",
        )
