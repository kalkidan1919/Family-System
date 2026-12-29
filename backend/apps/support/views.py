import uuid
from django.db import transaction
from django.db.models import Q
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.responses import success_response
from apps.families.models import FamilyMembership, FamilyRole
from apps.notifications.models import Notification
from apps.notifications.services import notify_platform_super_admins
from apps.support.models import SupportTicket, SupportTicketMessage
from apps.support.serializers import (
    UserSupportTicketCreateSerializer,
    UserSupportTicketSerializer,
)
from apps.support.chatbot import answer_visitor_question


class VisitorChatbotView(APIView):
    """
    Public pre-registration KinKeep Guide chatbot endpoint.
    Uses live database Plan metrics and accurate implemented platform knowledge.
    """
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_scope = 'public_guest'

    def post(self, request):
        message = str(request.data.get('message') or '').strip()[:600]
        language = str(request.data.get('language') or 'en').strip().lower()
        history = request.data.get('history')
        payload = answer_visitor_question(message=message, language=language, history=history)
        return success_response(data=payload)


def _accessible_tickets_queryset(user):
    admin_family_ids = FamilyMembership.objects.filter(
        user=user,
        status=FamilyMembership.MembershipStatus.ACTIVE,
        role__code__in=[
            FamilyRole.SystemRole.OWNER,
            FamilyRole.SystemRole.ADMIN,
            FamilyRole.SystemRole.LEGACY_STEWARD,
        ],
    ).values_list('family_id', flat=True)
    # Personal ACCOUNT/TECHNICAL tickets remain private to the creator unless created for workspace BILLING/STORAGE
    workspace_categories = [
        SupportTicket.Category.BILLING,
        SupportTicket.Category.STORAGE,
    ]
    return SupportTicket.objects.filter(
        Q(user=user) | Q(family_id__in=admin_family_ids, category__in=workspace_categories)
    ).select_related('family').distinct()


class UserSupportTicketListCreateView(APIView):
    """
    Allows any authenticated user to submit support tickets and view their own tickets
    or family-scoped tickets where they are Owner/Admin/Legacy Steward.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        tickets = _accessible_tickets_queryset(request.user).order_by('-created_at')[:50]
        family_slug = (request.query_params.get('family') or '').strip()
        if family_slug:
            tickets = (
                _accessible_tickets_queryset(request.user)
                .filter(family__slug=family_slug)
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
            notify_platform_super_admins(
                title=f"New Support Ticket {ticket.ticket_number}",
                description=f"{request.user.full_name or request.user.email}: {ticket.subject}",
                category=Notification.Category.SUPPORT,
                actor=request.user,
                family=family,
                action_url=f"/admin/support/{ticket.id}",
            )

        return success_response(
            data=UserSupportTicketSerializer(ticket).data,
            message=f"Support ticket {ticket.ticket_number} submitted.",
            status_code=status.HTTP_201_CREATED,
        )


class UserSupportTicketDetailView(APIView):
    """
    Allows the ticket owner or authorized family workspace administrators to view public
    conversation history (strictly excluding internal notes) and post follow-up replies.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, ticket_id):
        ticket = _accessible_tickets_queryset(request.user).filter(id=ticket_id).first()
        if not ticket:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Support ticket not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        return success_response(data=UserSupportTicketSerializer(ticket).data)

    def post(self, request, ticket_id):
        ticket = _accessible_tickets_queryset(request.user).filter(id=ticket_id).first()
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

            notify_platform_super_admins(
                title=f"User Reply on {ticket.ticket_number}",
                description=f"{request.user.full_name or request.user.email}: {message_text[:180]}",
                category=Notification.Category.SUPPORT,
                actor=request.user,
                family=ticket.family,
                action_url=f"/admin/support/{ticket.id}",
            )

        return success_response(
            data=UserSupportTicketSerializer(ticket).data,
            message="Reply posted to support ticket.",
        )
