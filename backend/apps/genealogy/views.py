import os
import re
import uuid
import datetime
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse, Http404
from django.utils import timezone
from rest_framework import status, permissions
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from drf_spectacular.utils import extend_schema

from apps.audit.models import AuditLog
from apps.audit.services import log_audit_event
from apps.common.responses import success_response
from apps.families.models import FamilyMembership, FamilyRole, RolePermission
from apps.families.permissions import IsFamilyMember, STEWARD_ROLE_CODES, DEFAULT_ROLE_PERMISSIONS
from apps.genealogy.models import (
    Person, ParentChildRelationship, PartnerRelationship, PersonAccountLink, PendingTreeChange,
    RelationshipClaim,
)
from apps.genealogy.serializers import (
    PersonSerializer, CreatePersonSerializer, BundledRelationshipSerializer,
    ParentChildRelationshipSerializer, CreateParentChildSerializer,
    PartnerRelationshipSerializer, CreatePartnerSerializer,
    KinshipCalculateSerializer, PendingTreeChangeSerializer,
    PersonAccountLinkSerializer, RelationshipClaimSerializer,
)
from apps.genealogy.services import (
    calculate_kinship, detect_potential_duplicates, export_family_tree_graph,
    recompute_family_generations, would_create_parent_child_cycle,
)
from apps.heritage.models import Story
from apps.memories.models import Memory
from apps.notifications.models import Notification
from apps.notifications.services import create_notification


TREE_MANAGER_ROLES = STEWARD_ROLE_CODES | {FamilyRole.SystemRole.ADMIN}


def _json_safe(value):
    if isinstance(value, (datetime.date, datetime.datetime)):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, dict):
        return {k: _json_safe(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_json_safe(v) for v in value]
    return value


def _is_tree_manager(membership: FamilyMembership) -> bool:
    return bool(membership and membership.role.code in TREE_MANAGER_ROLES)


def _has_tree_permission(membership: FamilyMembership, perm_code: str) -> bool:
    if not membership:
        return False
    if _is_tree_manager(membership):
        return True
    if RolePermission.objects.filter(role=membership.role, permission__code=perm_code).exists():
        return True
    return perm_code in DEFAULT_ROLE_PERMISSIONS.get(membership.role.code, set())


def _can_approve_proposals(membership: FamilyMembership) -> bool:
    return _has_tree_permission(membership, 'tree.approve')


def _requires_approval(family, membership: FamilyMembership) -> bool:
    if _is_tree_manager(membership):
        return False
    if family.settings.get('approval_mode') == 'IMMEDIATE' and _has_tree_permission(membership, 'tree.edit'):
        return False
    return True


def _notify_tree_managers(family, actor, title: str, description: str, action_url: str):
    managers = FamilyMembership.objects.filter(
        family=family,
        status=FamilyMembership.MembershipStatus.ACTIVE,
        role__code__in=list(TREE_MANAGER_ROLES),
    ).exclude(user=actor).select_related('user')
    for m in managers:
        create_notification(
            family=family,
            recipient=m.user,
            actor=actor,
            category=Notification.Category.TREE,
            title=title,
            description=description,
            action_url=action_url,
        )


def _detect_biological_parent_conflict(family, parent: Person, child: Person, rel_type: str):
    """
    Checks whether recording parent -> child as BIOLOGICAL conflicts with existing recorded
    BIOLOGICAL parent(s) (same known gender or already >= 2 biological parents).
    Returns list of conflicting ParentChildRelationship objects.
    """
    if rel_type != ParentChildRelationship.RelationshipType.BIOLOGICAL:
        return []
    existing_bio = list(
        ParentChildRelationship.objects.filter(
            family=family,
            child=child,
            relationship_type=ParentChildRelationship.RelationshipType.BIOLOGICAL,
        ).exclude(parent=parent).select_related('parent')
    )
    if not existing_bio:
        return []
    if parent.gender in (Person.Gender.MALE, Person.Gender.FEMALE):
        same_gender = [e for e in existing_bio if e.parent.gender == parent.gender]
        if same_gender:
            return same_gender
    if len(existing_bio) >= 2:
        return existing_bio
    return []


def _resolve_sibling_claims_if_parent_added(family, parent: Person, child: Person) -> None:
    """Marks incomplete-parent sibling claims as RESOLVED once a shared parent edge confirms them."""
    sibling_ids = list(
        ParentChildRelationship.objects.filter(family=family, parent=parent)
        .exclude(child=child)
        .values_list('child_id', flat=True)
    )
    if not sibling_ids:
        return
    RelationshipClaim.objects.filter(
        family=family,
        claim_kind=RelationshipClaim.ClaimKind.SIBLING_CLAIM,
        status=RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS,
    ).filter(
        Q(person_a=child, person_b_id__in=sibling_ids) |
        Q(person_b=child, person_a_id__in=sibling_ids)
    ).update(status=RelationshipClaim.Status.RESOLVED)


def _create_parent_conflict_claim(family, parent: Person, child: Person, actor, existing_edges, explanation: str = ''):
    existing_summary = [
        {
            'edge_id': str(e.id),
            'parent_id': str(e.parent_id),
            'parent_name': e.parent.full_name,
            'parent_gender': e.parent.gender,
            'relationship_type': e.relationship_type,
        }
        for e in existing_edges
    ]
    claim = RelationshipClaim.objects.create(
        family=family,
        person_a=parent,
        person_b=child,
        claim_kind=RelationshipClaim.ClaimKind.PARENT_CONFLICT,
        relationship_label='BIOLOGICAL_PARENT',
        status=RelationshipClaim.Status.CONFLICT,
        explanation=explanation or (
            f"Proposed {parent.full_name} as biological parent of {child.full_name}, "
            f"conflicting with existing recorded biological parent(s): "
            + ", ".join(x['parent_name'] for x in existing_summary)
        ),
        metadata={'conflicting_existing_parents': existing_summary},
        proposed_by=actor,
    )
    _notify_tree_managers(
        family=family,
        actor=actor,
        title="Conflicting Parent Claim Requires Review",
        description=claim.explanation,
        action_url=f"/{family.slug}/tree/proposals",
    )
    return claim


def _validate_bundled_relationships(family, raw_relationships):
    if raw_relationships is None:
        return []
    if not isinstance(raw_relationships, list):
        raise ValueError("relationships must be a list of connection objects.")

    normalized = []
    seen_pairs = set()
    for item in raw_relationships:
        ser = BundledRelationshipSerializer(data=item)
        if not ser.is_valid():
            raise ValueError(f"Invalid relationship definition: {ser.errors}")
        v = ser.validated_data
        relative = Person.objects.filter(id=v['relative_id'], family=family).first()
        if not relative:
            raise ValueError("Specified related person does not belong to this family workspace.")

        kind = v['relation_kind']
        pair_key = (str(relative.id), kind)
        if pair_key in seen_pairs:
            raise ValueError(f"Duplicate relationship entry for {relative.full_name} ({kind.replace('_', ' ').lower()}).")
        seen_pairs.add(pair_key)

        rel_type = (v.get('relationship_type') or '').strip().upper()
        shared_parent_ids = [str(pid) for pid in (v.get('shared_parent_ids') or [])]
        normalized.append({
            'relative_id': str(relative.id),
            'relative_name': relative.full_name,
            'relation_kind': kind,
            'relationship_type': rel_type,
            'shared_parent_ids': shared_parent_ids,
            'explanation': (v.get('explanation') or '').strip(),
            'marriage_date': v.get('marriage_date').isoformat() if v.get('marriage_date') else None,
            'marriage_place': v.get('marriage_place', ''),
        })
    return normalized


def _apply_bundled_relationships(family, person: Person, normalized_rels, actor=None):
    conflicts_created = []
    claims_created = []
    for item in normalized_rels:
        relative = Person.objects.filter(id=item['relative_id'], family=family).first()
        if not relative:
            continue
        kind = item['relation_kind']
        rel_type = item.get('relationship_type') or ''
        explanation = item.get('explanation') or ''

        if kind == 'CHILD_OF':
            pc_type = rel_type if rel_type in ParentChildRelationship.RelationshipType.values else ParentChildRelationship.RelationshipType.BIOLOGICAL
            ser = CreateParentChildSerializer(
                data={'parent_id': str(relative.id), 'child_id': str(person.id), 'relationship_type': pc_type},
                context={'family': family},
            )
            ser.is_valid(raise_exception=True)
            conflicts = _detect_biological_parent_conflict(family, relative, person, pc_type)
            if conflicts and actor:
                conflicts_created.append(
                    _create_parent_conflict_claim(family, relative, person, actor, conflicts, explanation)
                )
            else:
                ParentChildRelationship.objects.create(
                    family=family,
                    parent=ser.validated_data['parent'],
                    child=ser.validated_data['child'],
                    relationship_type=pc_type,
                )
                _resolve_sibling_claims_if_parent_added(family, relative, person)
        elif kind == 'PARENT_OF':
            pc_type = rel_type if rel_type in ParentChildRelationship.RelationshipType.values else ParentChildRelationship.RelationshipType.BIOLOGICAL
            ser = CreateParentChildSerializer(
                data={'parent_id': str(person.id), 'child_id': str(relative.id), 'relationship_type': pc_type},
                context={'family': family},
            )
            ser.is_valid(raise_exception=True)
            conflicts = _detect_biological_parent_conflict(family, person, relative, pc_type)
            if conflicts and actor:
                conflicts_created.append(
                    _create_parent_conflict_claim(family, person, relative, actor, conflicts, explanation)
                )
            else:
                ParentChildRelationship.objects.create(
                    family=family,
                    parent=ser.validated_data['parent'],
                    child=ser.validated_data['child'],
                    relationship_type=pc_type,
                )
                _resolve_sibling_claims_if_parent_added(family, person, relative)
        elif kind == 'PARTNER':
            pt_type = rel_type if rel_type in PartnerRelationship.RelationshipType.values else PartnerRelationship.RelationshipType.MARRIED
            ser = CreatePartnerSerializer(
                data={
                    'person1_id': str(person.id),
                    'person2_id': str(relative.id),
                    'relationship_type': pt_type,
                    'marriage_date': item.get('marriage_date'),
                    'marriage_place': item.get('marriage_place', ''),
                },
                context={'family': family},
            )
            ser.is_valid(raise_exception=True)
            PartnerRelationship.objects.create(
                family=family,
                person1=ser.validated_data['person1'],
                person2=ser.validated_data['person2'],
                relationship_type=pt_type,
                marriage_date=ser.validated_data.get('marriage_date'),
                marriage_place=ser.validated_data.get('marriage_place', ''),
            )
        elif kind == 'SIBLING_OF':
            pc_type = rel_type if rel_type in ParentChildRelationship.RelationshipType.values else ParentChildRelationship.RelationshipType.BIOLOGICAL
            parent_edges = ParentChildRelationship.objects.filter(family=family, child=relative)
            shared_ids = set(item.get('shared_parent_ids') or [])
            if shared_ids:
                parent_edges = parent_edges.filter(parent_id__in=shared_ids)

            if parent_edges.exists():
                for edge in parent_edges:
                    if not ParentChildRelationship.objects.filter(family=family, parent=edge.parent, child=person).exists():
                        if not would_create_parent_child_cycle(edge.parent_id, person.id, family.id):
                            conflicts = _detect_biological_parent_conflict(family, edge.parent, person, pc_type)
                            if conflicts and actor:
                                _create_parent_conflict_claim(
                                    family,
                                    edge.parent,
                                    person,
                                    actor,
                                    conflicts,
                                    explanation or f"Sibling connection conflict with existing biological parent for {person.full_name}.",
                                )
                                conflicts_created.append(edge)
                            else:
                                ParentChildRelationship.objects.create(
                                    family=family,
                                    parent=edge.parent,
                                    child=person,
                                    relationship_type=pc_type,
                                )
                                _resolve_sibling_claims_if_parent_added(family, edge.parent, person)
            elif actor:
                # Incomplete parent info: create a sibling claim without fabricating missing parents
                claim = RelationshipClaim.objects.create(
                    family=family,
                    person_a=relative,
                    person_b=person,
                    claim_kind=RelationshipClaim.ClaimKind.SIBLING_CLAIM,
                    relationship_label='SIBLING',
                    status=RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS,
                    explanation=explanation or (
                        f"{person.full_name} recorded as sibling of {relative.full_name} "
                        "while shared parents are not yet recorded."
                    ),
                    proposed_by=actor,
                )
                claims_created.append(claim)

    if normalized_rels:
        recompute_family_generations(family.id)
    return {'conflicts': conflicts_created, 'claims': claims_created}


class PersonListView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(responses={200: PersonSerializer(many=True)})
    def get(self, request, id=None, slug=None):
        """Lists and searches confirmed people belonging to this family workspace."""
        family = request.family
        queryset = Person.objects.filter(family=family)

        query = request.query_params.get('search')
        if query:
            from apps.genealogy.services import search_family_persons
            matched_ids = [p.id for p in search_family_persons(family.id, query)]
            queryset = queryset.filter(id__in=matched_ids)

        gender = request.query_params.get('gender')
        if gender:
            queryset = queryset.filter(gender=gender)

        is_living = request.query_params.get('is_living')
        if is_living is not None:
            queryset = queryset.filter(is_living=is_living.lower() in ['true', '1'])

        generation = request.query_params.get('generation')
        if generation:
            queryset = queryset.filter(generation_level=int(generation))

        serializer = PersonSerializer(queryset, many=True, context={'request': request})
        return success_response(data=serializer.data)

    @extend_schema(request=CreatePersonSerializer, responses={201: PersonSerializer})
    def post(self, request, id=None, slug=None):
        """Adds a new person (with optional bundled relationships) or queues a proposal for Owner/Steward review."""
        family = request.family
        raw_data = dict(request.data)
        raw_relationships = raw_data.pop('relationships', None)
        link_to_my_account = bool(raw_data.pop('link_to_my_account', False))

        serializer = CreatePersonSerializer(data=raw_data)
        serializer.is_valid(raise_exception=True)

        try:
            normalized_rels = _validate_bundled_relationships(family, raw_relationships)
        except ValueError as exc:
            return Response(
                {"success": False, "error": {"code": "RELATIONSHIP_INVALID", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if _requires_approval(family, request.family_membership):
            proposal = PendingTreeChange.objects.create(
                family=family,
                proposed_by=request.user,
                change_type=PendingTreeChange.ChangeType.ADD_PERSON,
                payload=_json_safe({
                    "person": serializer.validated_data,
                    "relationships": normalized_rels,
                    "link_to_my_account": link_to_my_account,
                }),
                status=PendingTreeChange.Status.PENDING,
            )
            full_label = " ".join(
                p for p in [
                    serializer.validated_data.get('first_name', ''),
                    serializer.validated_data.get('father_name', ''),
                ] if p
            ).strip()
            _notify_tree_managers(
                family=family,
                actor=request.user,
                title="New Family Tree Proposal Submitted",
                description=f"{request.user.full_name} proposed adding {full_label} to the {family.name} tree.",
                action_url=f"/{family.slug}/tree/proposals",
            )
            log_audit_event(
                action=AuditLog.ActionCategory.TREE_PROPOSAL_SUBMITTED,
                target_type='Family',
                target_id=str(family.id),
                target_label=family.name,
                actor=request.user,
                details={'proposal_id': str(proposal.id), 'change_type': 'ADD_PERSON', 'person_name': full_label},
                request=request,
            )
            return success_response(
                data=PendingTreeChangeSerializer(proposal).data,
                message="Your proposed relative and relationships were submitted for Owner/Steward approval.",
                status_code=status.HTTP_202_ACCEPTED,
            )

        with transaction.atomic():
            person = serializer.save(family=family, created_by=request.user)
            try:
                apply_meta = _apply_bundled_relationships(family, person, normalized_rels, actor=request.user)
            except Exception as exc:
                transaction.set_rollback(True)
                return Response(
                    {"success": False, "error": {"code": "RELATIONSHIP_INVALID", "message": str(exc)}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if link_to_my_account and not PersonAccountLink.objects.filter(family=family, user=request.user).exists():
                PersonAccountLink.objects.create(
                    family=family,
                    person=person,
                    user=request.user,
                    is_verified=True,
                    verified_by=request.user,
                    verified_at=timezone.now(),
                )

        person.refresh_from_db()
        log_audit_event(
            action=AuditLog.ActionCategory.TREE_PERSON_ADDED,
            target_type='Family',
            target_id=str(family.id),
            target_label=family.name,
            actor=request.user,
            details={'person_id': str(person.id), 'person_name': person.full_name, 'relationships_count': len(normalized_rels)},
            request=request,
        )
        return success_response(
            data=PersonSerializer(person).data,
            message=f"{person.full_name} added to family archive.",
            status_code=status.HTTP_201_CREATED,
        )


class PersonDetailView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, person_id, id=None, slug=None):
        """Retrieves complete profile details, direct relationships, stories, memories, and caller kinship."""
        family = request.family
        person = Person.objects.filter(id=person_id, family=family).first()
        if not person:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Person not found in this family."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        data = PersonSerializer(person, context={'request': request}).data

        # Parents (include relationship_id and relationship_type)
        parent_edges = ParentChildRelationship.objects.filter(family=family, child=person).select_related('parent')
        data['parents'] = [
            {
                **PersonSerializer(e.parent, context={'request': request}).data,
                "relationship_id": str(e.id),
                "relationship_type": e.relationship_type,
                "relationship_type_display": e.get_relationship_type_display(),
            }
            for e in parent_edges
        ]

        # Children
        child_edges = ParentChildRelationship.objects.filter(family=family, parent=person).select_related('child')
        data['children'] = [
            {
                **PersonSerializer(e.child, context={'request': request}).data,
                "relationship_id": str(e.id),
                "relationship_type": e.relationship_type,
                "relationship_type_display": e.get_relationship_type_display(),
            }
            for e in child_edges
        ]

        # Partners
        partner_edges = PartnerRelationship.objects.filter(family=family).filter(
            Q(person1=person) | Q(person2=person)
        ).select_related('person1', 'person2')
        partners_list = []
        for pe in partner_edges:
            partner_p = pe.person2 if pe.person1_id == person.id else pe.person1
            partners_list.append({
                **PersonSerializer(partner_p, context={'request': request}).data,
                "relationship_id": str(pe.id),
                "relationship_type": pe.relationship_type,
                "relationship_type_display": pe.get_relationship_type_display(),
                "marriage_date": pe.marriage_date.isoformat() if pe.marriage_date else None,
                "marriage_place": pe.marriage_place,
                "is_current": pe.is_current,
            })
        data['partners'] = partners_list

        # Siblings (persons sharing at least one recorded parent)
        parent_ids = [e.parent_id for e in parent_edges]
        sibling_ids = set()
        if parent_ids:
            sibling_ids = set(
                ParentChildRelationship.objects.filter(
                    family=family, parent_id__in=parent_ids
                ).exclude(child=person).values_list('child_id', flat=True)
            )
        siblings_qs = Person.objects.filter(id__in=sibling_ids, family=family)
        data['siblings'] = [PersonSerializer(sib, context={'request': request}).data for sib in siblings_qs]

        # Linked stories and memories (if authorized / published in this workspace)
        stories = Story.objects.filter(
            family=family, status=Story.StoryStatus.PUBLISHED, linked_persons=person
        ).distinct()[:10]
        data['linked_stories'] = [
            {
                "id": str(s.id),
                "title": s.title,
                "story_type": s.get_category_display(),
                "summary": (s.summary or s.content or "")[:180],
                "created_at": s.created_at.isoformat(),
            }
            for s in stories
        ]
        memories = Memory.objects.filter(
            family=family, status=Memory.MemoryStatus.PUBLISHED, linked_persons=person
        ).distinct()[:12]
        data['tagged_memories'] = [
            {
                "id": str(m.id),
                "title": m.title,
                "media_type": m.media_type,
                "date_display": str(m.taken_year) if m.taken_year else (m.taken_at.isoformat() if m.taken_at else ""),
                "file_url": m.media_url,
            }
            for m in memories
        ]

        # Account link status for this Person
        link = PersonAccountLink.objects.filter(family=family, person=person).select_related('user').first()
        data['account_link'] = (
            {
                "id": str(link.id),
                "user_id": str(link.user_id),
                "user_name": link.user.full_name,
                "user_email": link.user.email,
                "is_verified": link.is_verified,
            }
            if link
            else None
        )

        # Relationship from caller's linked Person profile to this Person
        caller_link = PersonAccountLink.objects.filter(
            family=family, user=request.user, is_verified=True
        ).select_related('person').first()
        data['caller_has_person_link'] = bool(caller_link)
        data['caller_person_id'] = str(caller_link.person_id) if caller_link else None
        data['relationship_to_caller'] = (
            calculate_kinship(caller_link.person, person) if caller_link else None
        )

        return success_response(data=data)

    def patch(self, request, person_id, id=None, slug=None):
        """Updates person biographical details or queues an edit proposal."""
        family = request.family
        person = Person.objects.filter(id=person_id, family=family).first()
        if not person:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Person not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = CreatePersonSerializer(person, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)

        if _requires_approval(family, request.family_membership):
            proposal = PendingTreeChange.objects.create(
                family=family,
                proposed_by=request.user,
                change_type=PendingTreeChange.ChangeType.EDIT_PERSON,
                target_person=person,
                payload=_json_safe(serializer.validated_data),
                status=PendingTreeChange.Status.PENDING,
            )
            _notify_tree_managers(
                family=family,
                actor=request.user,
                title="Tree Edit Proposal Submitted",
                description=f"{request.user.full_name} proposed edits to {person.full_name}.",
                action_url=f"/{family.slug}/tree/proposals",
            )
            return success_response(
                data=PendingTreeChangeSerializer(proposal).data,
                message="Edit proposal submitted for administrator approval.",
                status_code=status.HTTP_202_ACCEPTED,
            )

        updated_person = serializer.save()
        log_audit_event(
            action=AuditLog.ActionCategory.TREE_PERSON_ADDED,
            target_type='Person',
            target_id=str(updated_person.id),
            target_label=updated_person.full_name,
            actor=request.user,
            details={'event': 'PERSON_UPDATED', 'fields': sorted(list(serializer.validated_data.keys()))},
            request=request,
        )
        return success_response(data=PersonSerializer(updated_person).data, message="Person profile updated.")

    def delete(self, request, person_id, id=None, slug=None):
        """Removes a person record (Owner / Steward / Admin only) or queues deletion proposal for ordinary members."""
        family = request.family
        person = Person.objects.filter(id=person_id, family=family).first()
        if not person:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Person not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not _is_tree_manager(request.family_membership):
            if _requires_approval(family, request.family_membership):
                proposal = PendingTreeChange.objects.create(
                    family=family,
                    proposed_by=request.user,
                    change_type=PendingTreeChange.ChangeType.DELETE_PERSON,
                    target_person=person,
                    payload={'person_id': str(person.id), 'full_name': person.full_name},
                    status=PendingTreeChange.Status.PENDING,
                )
                return success_response(
                    data=PendingTreeChangeSerializer(proposal).data,
                    message="Person deletion proposal submitted for administrator approval.",
                    status_code=status.HTTP_202_ACCEPTED,
                )
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Owner, Steward, or Admin authorization required to delete a person."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        person_name = person.full_name
        person_uid = str(person.id)
        person.delete()
        recompute_family_generations(family.id)
        log_audit_event(
            action=AuditLog.ActionCategory.TREE_PERSON_ADDED,
            target_type='Family',
            target_id=str(family.id),
            target_label=family.name,
            actor=request.user,
            details={'event': 'PERSON_DELETED', 'person_id': person_uid, 'full_name': person_name},
            request=request,
        )
        return success_response(message="Person removed from family archive.")


class FamilyTreeGraphView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Returns approved nodes and edges formatted for the family tree visualization."""
        family = request.family
        caller_link = PersonAccountLink.objects.filter(
            family=family, user=request.user, is_verified=True
        ).first()
        pending_link = PersonAccountLink.objects.filter(
            family=family, user=request.user, is_verified=False
        ).first()
        requested_focal = (request.query_params.get('focal_person_id') or '').strip()
        focal_id = None
        if requested_focal:
            focal_person = Person.objects.filter(id=requested_focal, family=family).first()
            if focal_person:
                focal_id = str(focal_person.id)
        elif caller_link:
            focal_id = str(caller_link.person_id)

        graph_data = export_family_tree_graph(family.id, focal_person_id=focal_id)
        pending_proposals_count = PendingTreeChange.objects.filter(
            family=family, status=PendingTreeChange.Status.PENDING
        ).count()
        graph_data['caller_person_id'] = str(caller_link.person_id) if caller_link else None
        graph_data['caller_pending_person_id'] = str(pending_link.person_id) if pending_link else None
        graph_data['pending_proposals_count'] = pending_proposals_count
        graph_data['can_direct_edit'] = not _requires_approval(family, request.family_membership)
        graph_data['can_approve_proposals'] = _can_approve_proposals(request.family_membership)
        return success_response(data=graph_data)


class ParentChildRelationshipView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(request=CreateParentChildSerializer)
    def post(self, request, id=None, slug=None):
        """Creates a parent-child directed relationship edge or queues a relationship proposal."""
        family = request.family
        serializer = CreateParentChildSerializer(data=request.data, context={'family': family})
        serializer.is_valid(raise_exception=True)

        parent = serializer.validated_data['parent']
        child = serializer.validated_data['child']
        rel_type = serializer.validated_data['relationship_type']
        explanation = str(request.data.get('explanation', '') or '').strip()
        conflict_action = str(request.data.get('conflict_action', '') or '').strip().upper()
        conflicts = _detect_biological_parent_conflict(family, parent, child, rel_type)

        if _requires_approval(family, request.family_membership):
            if conflicts:
                existing_conflict = RelationshipClaim.objects.filter(
                    family=family,
                    person_a=parent,
                    person_b=child,
                    claim_kind=RelationshipClaim.ClaimKind.PARENT_CONFLICT,
                    status=RelationshipClaim.Status.CONFLICT,
                ).first()
                if existing_conflict:
                    return Response(
                        {"success": False, "error": {"code": "DUPLICATE_CONFLICT", "message": "A conflicting parent claim for these two people is already awaiting manager review."}},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                claim = _create_parent_conflict_claim(family, parent, child, request.user, conflicts, explanation)
                return success_response(
                    data={**RelationshipClaimSerializer(claim).data, 'conflict': True},
                    message="Conflicting biological parent detected. Queued as a conflict for Owner/Steward review without overwriting existing records.",
                    status_code=status.HTTP_202_ACCEPTED,
                )

            duplicate_pending = PendingTreeChange.objects.filter(
                family=family,
                change_type=PendingTreeChange.ChangeType.ADD_RELATIONSHIP,
                status=PendingTreeChange.Status.PENDING,
                payload__kind='PARENT_CHILD',
                payload__parent_id=str(parent.id),
                payload__child_id=str(child.id),
            ).exists()
            if duplicate_pending:
                return Response(
                    {"success": False, "error": {"code": "DUPLICATE_PROPOSAL", "message": "A pending proposal for this parent-child relationship already exists."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            proposal = PendingTreeChange.objects.create(
                family=family,
                proposed_by=request.user,
                change_type=PendingTreeChange.ChangeType.ADD_RELATIONSHIP,
                target_person=child,
                payload={
                    'kind': 'PARENT_CHILD',
                    'parent_id': str(parent.id),
                    'parent_name': parent.full_name,
                    'child_id': str(child.id),
                    'child_name': child.full_name,
                    'relationship_type': rel_type,
                    'explanation': explanation,
                },
                status=PendingTreeChange.Status.PENDING,
            )
            _notify_tree_managers(
                family=family,
                actor=request.user,
                title="Tree Relationship Proposal Submitted",
                description=f"{request.user.full_name} proposed connecting {parent.full_name} as parent of {child.full_name}.",
                action_url=f"/{family.slug}/tree/proposals",
            )
            return success_response(
                data=PendingTreeChangeSerializer(proposal).data,
                message="Relationship proposal submitted for Owner/Steward approval.",
                status_code=status.HTTP_202_ACCEPTED,
            )

        if conflicts:
            if conflict_action == 'QUEUE_CONFLICT':
                claim = _create_parent_conflict_claim(family, parent, child, request.user, conflicts, explanation)
                return success_response(
                    data={**RelationshipClaimSerializer(claim).data, 'conflict': True},
                    message="Conflicting biological parent queued for review without overwriting existing records.",
                    status_code=status.HTTP_202_ACCEPTED,
                )
            if conflict_action == 'REPLACE_EXISTING':
                for ce in conflicts:
                    ce.delete()
            else:
                existing_names = ", ".join(e.parent.full_name for e in conflicts)
                return Response(
                    {
                        "success": False,
                        "error": {
                            "code": "BIOLOGICAL_PARENT_CONFLICT",
                            "message": (
                                f"{child.full_name} already has recorded biological parent(s): {existing_names}. "
                                "Choose Adoptive/Step/Foster, queue a conflict for review, or explicitly replace."
                            ),
                            "conflicting_parents": [
                                {"id": str(e.parent_id), "full_name": e.parent.full_name} for e in conflicts
                            ],
                        },
                    },
                    status=status.HTTP_409_CONFLICT,
                )

        edge = ParentChildRelationship.objects.create(
            family=family,
            parent=parent,
            child=child,
            relationship_type=rel_type,
        )
        _resolve_sibling_claims_if_parent_added(family, parent, child)
        recompute_family_generations(family.id)
        log_audit_event(
            action=AuditLog.ActionCategory.TREE_RELATIONSHIP_ADDED,
            target_type='Family',
            target_id=str(family.id),
            target_label=family.name,
            actor=request.user,
            details={'parent': parent.full_name, 'child': child.full_name, 'type': rel_type},
            request=request,
        )

        return success_response(
            data=ParentChildRelationshipSerializer(edge).data,
            message="Parent-child relationship created successfully.",
            status_code=status.HTTP_201_CREATED,
        )

    def patch(self, request, relationship_id, id=None, slug=None):
        """Updates an existing parent-child relationship type (with biological conflict & approval checks)."""
        family = request.family
        edge = ParentChildRelationship.objects.select_related('parent', 'child').filter(
            id=relationship_id, family=family
        ).first()
        if not edge:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Relationship not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        new_type = str(request.data.get('relationship_type') or edge.relationship_type).strip().upper()
        if new_type not in ParentChildRelationship.RelationshipType.values:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Invalid parent-child relationship type."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if new_type != edge.relationship_type and new_type == ParentChildRelationship.RelationshipType.BIOLOGICAL:
            conflicts = _detect_biological_parent_conflict(family, edge.parent, edge.child, new_type)
            conflicts = [c for c in conflicts if c.id != edge.id]
            if conflicts:
                return Response(
                    {"success": False, "error": {"code": "BIOLOGICAL_CONFLICT", "message": "Another biological parent of this role already exists."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if _requires_approval(family, request.family_membership):
            proposal = PendingTreeChange.objects.create(
                family=family,
                proposed_by=request.user,
                change_type=PendingTreeChange.ChangeType.ADD_RELATIONSHIP,
                target_person=edge.child,
                payload={
                    'kind': 'PARENT_CHILD_EDIT',
                    'relationship_id': str(edge.id),
                    'parent_id': str(edge.parent_id),
                    'parent_name': edge.parent.full_name,
                    'child_id': str(edge.child_id),
                    'child_name': edge.child.full_name,
                    'relationship_type': new_type,
                },
                status=PendingTreeChange.Status.PENDING,
            )
            return success_response(
                data=PendingTreeChangeSerializer(proposal).data,
                message="Relationship edit proposal submitted for administrator approval.",
                status_code=status.HTTP_202_ACCEPTED,
            )

        edge.relationship_type = new_type
        edge.save(update_fields=['relationship_type'])
        recompute_family_generations(family.id)
        return success_response(data=ParentChildRelationshipSerializer(edge).data, message="Relationship updated.")

    def delete(self, request, relationship_id, id=None, slug=None):
        """Deletes a parent-child relationship edge (or queues deletion proposal for ordinary members)."""
        family = request.family
        edge = ParentChildRelationship.objects.select_related('parent', 'child').filter(id=relationship_id, family=family).first()
        if not edge:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Relationship not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not _is_tree_manager(request.family_membership):
            if _requires_approval(family, request.family_membership):
                proposal = PendingTreeChange.objects.create(
                    family=family,
                    proposed_by=request.user,
                    change_type=PendingTreeChange.ChangeType.DELETE_RELATIONSHIP,
                    target_person=edge.child,
                    payload={
                        'kind': 'PARENT_CHILD',
                        'relationship_id': str(edge.id),
                        'parent_name': edge.parent.full_name,
                        'child_name': edge.child.full_name,
                    },
                    status=PendingTreeChange.Status.PENDING,
                )
                return success_response(
                    data=PendingTreeChangeSerializer(proposal).data,
                    message="Relationship removal proposal submitted for administrator approval.",
                    status_code=status.HTTP_202_ACCEPTED,
                )
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Owner, Steward, or Admin authorization required to remove relationships."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        edge.delete()
        recompute_family_generations(family.id)
        return success_response(message="Relationship removed.")


class PartnerRelationshipView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(request=CreatePartnerSerializer)
    def post(self, request, id=None, slug=None):
        """Creates a spouse/partner relationship or queues a relationship proposal."""
        family = request.family
        serializer = CreatePartnerSerializer(data=request.data, context={'family': family})
        serializer.is_valid(raise_exception=True)

        p1 = serializer.validated_data['person1']
        p2 = serializer.validated_data['person2']
        rel_type = serializer.validated_data['relationship_type']

        if _requires_approval(family, request.family_membership):
            duplicate_pending = PendingTreeChange.objects.filter(
                family=family,
                change_type=PendingTreeChange.ChangeType.ADD_RELATIONSHIP,
                status=PendingTreeChange.Status.PENDING,
                payload__kind='PARTNER',
            ).filter(
                Q(payload__person1_id=str(p1.id), payload__person2_id=str(p2.id)) |
                Q(payload__person1_id=str(p2.id), payload__person2_id=str(p1.id))
            ).exists()
            if duplicate_pending:
                return Response(
                    {"success": False, "error": {"code": "DUPLICATE_PROPOSAL", "message": "A pending proposal for this partner relationship already exists."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            proposal = PendingTreeChange.objects.create(
                family=family,
                proposed_by=request.user,
                change_type=PendingTreeChange.ChangeType.ADD_RELATIONSHIP,
                target_person=p1,
                payload=_json_safe({
                    'kind': 'PARTNER',
                    'person1_id': str(p1.id),
                    'person1_name': p1.full_name,
                    'person2_id': str(p2.id),
                    'person2_name': p2.full_name,
                    'relationship_type': rel_type,
                    'marriage_date': serializer.validated_data.get('marriage_date'),
                    'marriage_place': serializer.validated_data.get('marriage_place', ''),
                    'is_current': serializer.validated_data.get('is_current', True),
                }),
                status=PendingTreeChange.Status.PENDING,
            )
            _notify_tree_managers(
                family=family,
                actor=request.user,
                title="Tree Partner Proposal Submitted",
                description=f"{request.user.full_name} proposed recording {p1.full_name} & {p2.full_name} as partners.",
                action_url=f"/{family.slug}/tree/proposals",
            )
            return success_response(
                data=PendingTreeChangeSerializer(proposal).data,
                message="Partner relationship proposal submitted for Owner/Steward approval.",
                status_code=status.HTTP_202_ACCEPTED,
            )

        edge = PartnerRelationship.objects.create(
            family=family,
            person1=p1,
            person2=p2,
            relationship_type=rel_type,
            marriage_date=serializer.validated_data.get('marriage_date'),
            marriage_place=serializer.validated_data.get('marriage_place', ''),
            is_current=serializer.validated_data.get('is_current', True),
        )
        recompute_family_generations(family.id)
        log_audit_event(
            action=AuditLog.ActionCategory.TREE_RELATIONSHIP_ADDED,
            target_type='Family',
            target_id=str(family.id),
            target_label=family.name,
            actor=request.user,
            details={'person1': p1.full_name, 'person2': p2.full_name, 'type': rel_type},
            request=request,
        )

        return success_response(
            data=PartnerRelationshipSerializer(edge).data,
            message="Partner relationship recorded successfully.",
            status_code=status.HTTP_201_CREATED,
        )

    def patch(self, request, relationship_id, id=None, slug=None):
        """Updates a partner relationship's type, date, place, or current flag."""
        family = request.family
        edge = PartnerRelationship.objects.select_related('person1', 'person2').filter(
            id=relationship_id, family=family
        ).first()
        if not edge:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Relationship not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        new_type = str(request.data.get('relationship_type') or edge.relationship_type).strip().upper()
        if new_type not in PartnerRelationship.RelationshipType.values:
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Invalid partner relationship type."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        new_date = request.data.get('marriage_date', edge.marriage_date)
        new_place = request.data.get('marriage_place', edge.marriage_place)
        new_current = request.data.get('is_current', edge.is_current)

        if _requires_approval(family, request.family_membership):
            proposal = PendingTreeChange.objects.create(
                family=family,
                proposed_by=request.user,
                change_type=PendingTreeChange.ChangeType.ADD_RELATIONSHIP,
                target_person=edge.person1,
                payload=_json_safe({
                    'kind': 'PARTNER_EDIT',
                    'relationship_id': str(edge.id),
                    'person1_name': edge.person1.full_name,
                    'person2_name': edge.person2.full_name,
                    'relationship_type': new_type,
                    'marriage_date': new_date,
                    'marriage_place': new_place,
                    'is_current': bool(new_current),
                }),
                status=PendingTreeChange.Status.PENDING,
            )
            return success_response(
                data=PendingTreeChangeSerializer(proposal).data,
                message="Partner relationship edit proposal submitted for approval.",
                status_code=status.HTTP_202_ACCEPTED,
            )

        edge.relationship_type = new_type
        edge.marriage_date = new_date or None
        edge.marriage_place = str(new_place or '').strip()
        edge.is_current = bool(new_current)
        edge.save(update_fields=['relationship_type', 'marriage_date', 'marriage_place', 'is_current'])
        return success_response(data=PartnerRelationshipSerializer(edge).data, message="Partner relationship updated.")

    def delete(self, request, relationship_id, id=None, slug=None):
        """Deletes a partner relationship edge (or queues deletion proposal for ordinary members)."""
        family = request.family
        edge = PartnerRelationship.objects.select_related('person1', 'person2').filter(id=relationship_id, family=family).first()
        if not edge:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Relationship not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not _is_tree_manager(request.family_membership):
            if _requires_approval(family, request.family_membership):
                proposal = PendingTreeChange.objects.create(
                    family=family,
                    proposed_by=request.user,
                    change_type=PendingTreeChange.ChangeType.DELETE_RELATIONSHIP,
                    target_person=edge.person1,
                    payload={
                        'kind': 'PARTNER',
                        'relationship_id': str(edge.id),
                        'person1_name': edge.person1.full_name,
                        'person2_name': edge.person2.full_name,
                    },
                    status=PendingTreeChange.Status.PENDING,
                )
                return success_response(
                    data=PendingTreeChangeSerializer(proposal).data,
                    message="Partner removal proposal submitted for administrator approval.",
                    status_code=status.HTTP_202_ACCEPTED,
                )
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Owner, Steward, or Admin authorization required to remove relationships."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        edge.delete()
        recompute_family_generations(family.id)
        return success_response(message="Partner relationship removed.")


class KinshipCalculateView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(request=KinshipCalculateSerializer)
    def post(self, request, id=None, slug=None):
        """Calculates dynamic kinship degree, maternal/paternal side, English + Amharic terms, and path explanation."""
        family = request.family
        serializer = KinshipCalculateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        p1 = Person.objects.filter(id=serializer.validated_data['person_a_id'], family=family).first()
        p2 = Person.objects.filter(id=serializer.validated_data['person_b_id'], family=family).first()

        if not p1 or not p2:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Both persons must exist in this family."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        kinship_result = calculate_kinship(p1, p2)
        kinship_result['language_mode'] = (family.settings or {}).get('language_mode', 'AMHARIC_ENGLISH')
        return success_response(data=kinship_result)


class DuplicatePersonCheckView(APIView):
    permission_classes = [IsFamilyMember]

    def post(self, request, id=None, slug=None):
        """Checks for candidate duplicate records in the family workspace before saving."""
        family = request.family
        duplicates = detect_potential_duplicates(
            request.data, family.id, exclude_person_id=request.data.get('exclude_id')
        )
        return success_response(data=duplicates)


class PendingTreeChangeListView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Lists pending and historical tree modification proposals."""
        family = request.family
        status_filter = request.query_params.get('status')
        proposals = PendingTreeChange.objects.filter(family=family).select_related('proposed_by', 'reviewed_by', 'target_person')
        if status_filter and status_filter.upper() in PendingTreeChange.Status.values:
            proposals = proposals.filter(status=status_filter.upper())
        serializer = PendingTreeChangeSerializer(proposals, many=True)
        return success_response(data=serializer.data)


class PendingTreeChangeActionView(APIView):
    permission_classes = [IsFamilyMember]

    def post(self, request, proposal_id, action, id=None, slug=None):
        """Owner, Steward, or authorized Admin/Reviewer approves or rejects a tree change proposal."""
        family = request.family
        if not _can_approve_proposals(request.family_membership):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the Family Owner, Family Steward, or authorized Administrators can review tree proposals."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        proposal = PendingTreeChange.objects.filter(
            id=proposal_id, family=family, status=PendingTreeChange.Status.PENDING
        ).select_related('proposed_by', 'target_person').first()

        if not proposal:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Pending proposal not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        notes = str(request.data.get('review_notes', '') or '').strip()
        act = action.lower()

        if act == 'approve':
            if proposal.proposed_by_id == request.user.id:
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "You cannot approve your own tree change proposal."}},
                    status=status.HTTP_403_FORBIDDEN,
                )

            try:
                with transaction.atomic():
                    created_person = None
                    if proposal.change_type == PendingTreeChange.ChangeType.ADD_PERSON:
                        person_data = proposal.payload.get('person') if isinstance(proposal.payload, dict) and 'person' in proposal.payload else proposal.payload
                        rel_items = proposal.payload.get('relationships', []) if isinstance(proposal.payload, dict) else []
                        ser = CreatePersonSerializer(data=person_data)
                        ser.is_valid(raise_exception=True)
                        created_person = ser.save(family=family, created_by=proposal.proposed_by)
                        _apply_bundled_relationships(family, created_person, rel_items, actor=proposal.proposed_by)

                        if proposal.payload.get('link_to_my_account') and not PersonAccountLink.objects.filter(family=family, user=proposal.proposed_by).exists():
                            PersonAccountLink.objects.create(
                                family=family,
                                person=created_person,
                                user=proposal.proposed_by,
                                is_verified=True,
                                verified_by=request.user,
                                verified_at=timezone.now(),
                            )

                    elif proposal.change_type == PendingTreeChange.ChangeType.EDIT_PERSON and proposal.target_person:
                        ser = CreatePersonSerializer(proposal.target_person, data=proposal.payload, partial=True)
                        ser.is_valid(raise_exception=True)
                        ser.save()

                    elif proposal.change_type == PendingTreeChange.ChangeType.ADD_RELATIONSHIP:
                        payload = proposal.payload or {}
                        kind = payload.get('kind')
                        if kind == 'PARENT_CHILD':
                            ser = CreateParentChildSerializer(
                                data={
                                    'parent_id': payload.get('parent_id'),
                                    'child_id': payload.get('child_id'),
                                    'relationship_type': payload.get('relationship_type', ParentChildRelationship.RelationshipType.BIOLOGICAL),
                                },
                                context={'family': family},
                            )
                            ser.is_valid(raise_exception=True)
                            p_obj = ser.validated_data['parent']
                            c_obj = ser.validated_data['child']
                            pc_type = ser.validated_data['relationship_type']
                            conflicts = _detect_biological_parent_conflict(family, p_obj, c_obj, pc_type)
                            if conflicts and str(request.data.get('conflict_action', '')).upper() != 'REPLACE_EXISTING':
                                _create_parent_conflict_claim(
                                    family, p_obj, c_obj, proposal.proposed_by, conflicts,
                                    payload.get('explanation', ''),
                                )
                            else:
                                for ce in conflicts:
                                    ce.delete()
                                ParentChildRelationship.objects.create(
                                    family=family,
                                    parent=p_obj,
                                    child=c_obj,
                                    relationship_type=pc_type,
                                )
                                _resolve_sibling_claims_if_parent_added(family, p_obj, c_obj)
                                recompute_family_generations(family.id)
                        elif kind == 'PARTNER':
                            ser = CreatePartnerSerializer(
                                data={
                                    'person1_id': payload.get('person1_id'),
                                    'person2_id': payload.get('person2_id'),
                                    'relationship_type': payload.get('relationship_type', PartnerRelationship.RelationshipType.MARRIED),
                                    'marriage_date': payload.get('marriage_date'),
                                    'marriage_place': payload.get('marriage_place', ''),
                                    'is_current': payload.get('is_current', True),
                                },
                                context={'family': family},
                            )
                            ser.is_valid(raise_exception=True)
                            PartnerRelationship.objects.create(
                                family=family,
                                person1=ser.validated_data['person1'],
                                person2=ser.validated_data['person2'],
                                relationship_type=ser.validated_data['relationship_type'],
                                marriage_date=ser.validated_data.get('marriage_date'),
                                marriage_place=ser.validated_data.get('marriage_place', ''),
                                is_current=ser.validated_data.get('is_current', True),
                            )
                            recompute_family_generations(family.id)
                        elif kind == 'PARENT_CHILD_EDIT':
                            edge = ParentChildRelationship.objects.filter(
                                id=payload.get('relationship_id'), family=family
                            ).first()
                            if not edge:
                                raise ValueError("Target parent-child relationship no longer exists.")
                            edge.relationship_type = payload.get('relationship_type', edge.relationship_type)
                            edge.save(update_fields=['relationship_type'])
                            recompute_family_generations(family.id)
                        elif kind == 'PARTNER_EDIT':
                            edge = PartnerRelationship.objects.filter(
                                id=payload.get('relationship_id'), family=family
                            ).first()
                            if not edge:
                                raise ValueError("Target partner relationship no longer exists.")
                            edge.relationship_type = payload.get('relationship_type', edge.relationship_type)
                            edge.marriage_date = payload.get('marriage_date') or None
                            edge.marriage_place = str(payload.get('marriage_place', '') or '').strip()
                            edge.is_current = bool(payload.get('is_current', True))
                            edge.save(update_fields=['relationship_type', 'marriage_date', 'marriage_place', 'is_current'])
                        else:
                            raise ValueError("Unsupported relationship proposal payload.")

                    elif proposal.change_type == PendingTreeChange.ChangeType.DELETE_PERSON and proposal.target_person:
                        target_to_delete = proposal.target_person
                        proposal.target_person = None
                        target_to_delete.delete()
                        recompute_family_generations(family.id)

                    elif proposal.change_type == PendingTreeChange.ChangeType.DELETE_RELATIONSHIP:
                        payload = proposal.payload or {}
                        kind = payload.get('kind')
                        rel_id = payload.get('relationship_id')
                        if kind == 'PARENT_CHILD':
                            ParentChildRelationship.objects.filter(id=rel_id, family=family).delete()
                        elif kind == 'PARTNER':
                            PartnerRelationship.objects.filter(id=rel_id, family=family).delete()
                        else:
                            raise ValueError("Unsupported relationship deletion payload.")
                        recompute_family_generations(family.id)

                    proposal.status = PendingTreeChange.Status.APPROVED
                    proposal.reviewed_by = request.user
                    proposal.reviewed_at = timezone.now()
                    proposal.review_notes = notes
                    if created_person:
                        proposal.target_person = created_person
                    proposal.save()
            except Exception as exc:
                return Response(
                    {"success": False, "error": {"code": "INVALID_PROPOSAL", "message": str(exc)}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            create_notification(
                family=family,
                recipient=proposal.proposed_by,
                actor=request.user,
                category=Notification.Category.TREE,
                title="Tree Proposal Approved",
                description=f"Your family tree proposal in {family.name} was approved by {request.user.full_name}.",
                action_url=f"/{family.slug}/tree",
            )
            log_audit_event(
                action=AuditLog.ActionCategory.TREE_PROPOSAL_APPROVED,
                target_type='Family',
                target_id=str(family.id),
                target_label=family.name,
                actor=request.user,
                details={'proposal_id': str(proposal.id), 'change_type': proposal.change_type, 'review_notes': notes},
                request=request,
            )
            return success_response(
                data=PendingTreeChangeSerializer(proposal).data,
                message="Proposal approved and merged into family graph.",
            )

        elif act == 'reject':
            proposal.status = PendingTreeChange.Status.REJECTED
            proposal.reviewed_by = request.user
            proposal.reviewed_at = timezone.now()
            proposal.review_notes = notes
            proposal.save()

            create_notification(
                family=family,
                recipient=proposal.proposed_by,
                actor=request.user,
                category=Notification.Category.TREE,
                title="Tree Proposal Rejected",
                description=(
                    f"Your family tree proposal in {family.name} was declined by {request.user.full_name}."
                    + (f" Reason: {notes}" if notes else "")
                ),
                action_url=f"/{family.slug}/tree/proposals",
            )
            log_audit_event(
                action=AuditLog.ActionCategory.TREE_PROPOSAL_REJECTED,
                target_type='Family',
                target_id=str(family.id),
                target_label=family.name,
                actor=request.user,
                details={'proposal_id': str(proposal.id), 'change_type': proposal.change_type, 'review_notes': notes},
                request=request,
            )
            return success_response(
                data=PendingTreeChangeSerializer(proposal).data,
                message="Proposal rejected.",
            )

        return Response(
            {"success": False, "error": {"code": "BAD_REQUEST", "message": "Invalid action. Use 'approve' or 'reject'."}},
            status=status.HTTP_400_BAD_REQUEST,
        )


class PersonAccountLinkListCreateView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Lists the caller's person link plus workspace links (pending requests for Owner/Steward/Admin)."""
        family = request.family
        my_link = PersonAccountLink.objects.filter(family=family, user=request.user).select_related('person', 'user', 'verified_by').first()
        all_links = PersonAccountLink.objects.filter(family=family).select_related('person', 'user', 'verified_by')
        return success_response(data={
            'my_link': PersonAccountLinkSerializer(my_link).data if my_link else None,
            'links': PersonAccountLinkSerializer(all_links, many=True).data,
        })

    def post(self, request, id=None, slug=None):
        """
        Requests or assigns an Account-to-Person link.
        - Never auto-links by name.
        - Ordinary members submit a pending verification request (is_verified=False) for their own account.
        - Owner/Steward/Admin can verify themselves or any active workspace member immediately.
        """
        family = request.family
        person_id = request.data.get('person_id')
        target_user_id = request.data.get('user_id')

        if not person_id:
            return Response({"success": False, "error": {"code": "VALIDATION_ERROR", "message": "person_id is required."}}, status=status.HTTP_400_BAD_REQUEST)

        person = Person.objects.filter(id=person_id, family=family).first()
        if not person:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Person not found in this Family Space."}}, status=status.HTTP_404_NOT_FOUND)

        is_manager = _is_tree_manager(request.family_membership)
        if target_user_id and str(target_user_id) != str(request.user.id) and not is_manager:
            return Response({"success": False, "error": {"code": "FORBIDDEN", "message": "Only an Owner, Steward, or Admin can link another member's account."}}, status=status.HTTP_403_FORBIDDEN)

        target_membership = (
            FamilyMembership.objects.filter(family=family, user_id=target_user_id, status=FamilyMembership.MembershipStatus.ACTIVE).select_related('user').first()
            if target_user_id
            else request.family_membership
        )
        if not target_membership:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Target user is not an active member of this Family Space."}}, status=status.HTTP_404_NOT_FOUND)
        target_user = target_membership.user

        existing_on_person = PersonAccountLink.objects.filter(family=family, person=person).exclude(user=target_user).first()
        if existing_on_person:
            return Response(
                {"success": False, "error": {"code": "ALREADY_LINKED", "message": "This family tree profile is already linked to another member account."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing_for_user = PersonAccountLink.objects.filter(family=family, user=target_user).first()
        if existing_for_user and existing_for_user.is_verified and existing_for_user.person_id != person.id and not is_manager:
            return Response(
                {"success": False, "error": {"code": "ALREADY_LINKED", "message": "Your account is already verified and linked to a profile in this family tree."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if existing_for_user and existing_for_user.person_id != person.id:
            existing_for_user.delete()
            existing_for_user = None

        now = timezone.now()
        if is_manager:
            link, _ = PersonAccountLink.objects.update_or_create(
                family=family,
                user=target_user,
                defaults={
                    'person': person,
                    'is_verified': True,
                    'verified_by': request.user,
                    'verified_at': now,
                },
            )
            log_audit_event(
                action=AuditLog.ActionCategory.PERSON_ACCOUNT_LINKED,
                target_type='Family',
                target_id=str(family.id),
                target_label=family.name,
                actor=request.user,
                details={'person': person.full_name, 'linked_user': target_user.email, 'verified': True},
                request=request,
            )
            return success_response(
                data=PersonAccountLinkSerializer(link).data,
                message=f"Linked {target_user.full_name} to {person.full_name}.",
                status_code=status.HTTP_201_CREATED,
            )

        link, _ = PersonAccountLink.objects.update_or_create(
            family=family,
            user=target_user,
            defaults={
                'person': person,
                'is_verified': False,
                'verified_by': None,
                'verified_at': None,
            },
        )
        _notify_tree_managers(
            family=family,
            actor=request.user,
            title="Profile Link Verification Requested",
            description=f"{request.user.full_name} requested to link their account to tree profile {person.full_name}.",
            action_url=f"/{family.slug}/tree/proposals",
        )
        return success_response(
            data=PersonAccountLinkSerializer(link).data,
            message=f"Profile link request for {person.full_name} submitted for Owner/Steward verification.",
            status_code=status.HTTP_202_ACCEPTED,
        )


class PersonAccountLinkActionView(APIView):
    permission_classes = [IsFamilyMember]

    def post(self, request, link_id, action, id=None, slug=None):
        """Owner, Steward, or Admin approves or rejects a pending Account-to-Person link request."""
        family = request.family
        if not _is_tree_manager(request.family_membership):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the Family Owner, Steward, or Admin can verify account-to-person links."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        link = PersonAccountLink.objects.filter(id=link_id, family=family).select_related('person', 'user').first()
        if not link:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Link request not found."}}, status=status.HTTP_404_NOT_FOUND)

        act = action.lower()
        if act == 'approve':
            link.is_verified = True
            link.verified_by = request.user
            link.verified_at = timezone.now()
            link.save(update_fields=['is_verified', 'verified_by', 'verified_at'])
            create_notification(
                family=family,
                recipient=link.user,
                actor=request.user,
                category=Notification.Category.TREE,
                title="Tree Profile Link Verified",
                description=f"Your KinKeep account is now linked to {link.person.full_name} in {family.name}. You can now use Find My Relationship.",
                action_url=f"/{family.slug}/tree/kinship",
            )
            log_audit_event(
                action=AuditLog.ActionCategory.PERSON_ACCOUNT_LINKED,
                target_type='Family',
                target_id=str(family.id),
                target_label=family.name,
                actor=request.user,
                details={'person': link.person.full_name, 'linked_user': link.user.email, 'verified': True},
                request=request,
            )
            return success_response(data=PersonAccountLinkSerializer(link).data, message="Profile link verified.")

        if act == 'reject':
            user_rec = link.user
            person_name = link.person.full_name
            link.delete()
            create_notification(
                family=family,
                recipient=user_rec,
                actor=request.user,
                category=Notification.Category.TREE,
                title="Tree Profile Link Declined",
                description=f"Your request to link to {person_name} in {family.name} was declined.",
                action_url=f"/{family.slug}/tree",
            )
            return success_response(message="Profile link request declined.")

        return Response({"success": False, "error": {"code": "BAD_REQUEST", "message": "Action must be 'approve' or 'reject'."}}, status=status.HTTP_400_BAD_REQUEST)


SAFE_PHOTO_NAME_RE = re.compile(r'^[a-f0-9-]+\.(png|jpe?g|jfif|webp|gif|heic|avif)$', re.IGNORECASE)


class PersonPhotoUploadView(APIView):
    permission_classes = [IsFamilyMember]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, id=None, slug=None):
        """Uploads a profile photograph for a family tree person and returns its API URL."""
        family = request.family
        file_obj = request.FILES.get('file')
        if not file_obj:
            return Response({"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Image file is required."}}, status=status.HTTP_400_BAD_REQUEST)

        if file_obj.size > 5 * 1024 * 1024:
            return Response({"success": False, "error": {"code": "FILE_TOO_LARGE", "message": "Photo must be under 5 MB."}}, status=status.HTTP_400_BAD_REQUEST)

        ext = os.path.splitext(file_obj.name)[1].lower().lstrip('.')
        if ext not in ('png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'heic', 'avif'):
            mime = (getattr(file_obj, 'content_type', '') or '').split(';')[0].strip().lower()
            ext = {
                'image/png': 'png',
                'image/jpeg': 'jpg',
                'image/jpg': 'jpg',
                'image/webp': 'webp',
                'image/gif': 'gif',
                'image/heic': 'heic',
                'image/heif': 'heic',
                'image/avif': 'avif',
            }.get(mime, '')
        if not ext:
            return Response({"success": False, "error": {"code": "INVALID_FORMAT", "message": "Only PNG, JPG, WebP, GIF, HEIC, and AVIF images are supported."}}, status=status.HTTP_400_BAD_REQUEST)

        from apps.media_storage.services import check_family_storage_quota, record_person_photo_asset
        quota_ok, quota_err = check_family_storage_quota(family, file_obj.size)
        if not quota_ok:
            return Response({"success": False, "error": {"code": "STORAGE_QUOTA_EXCEEDED", "message": quota_err}}, status=status.HTTP_400_BAD_REQUEST)

        filename = f"{uuid.uuid4()}.{ext}"
        storage_key = f"person_photos/{family.id}/{filename}"
        mime_type = getattr(file_obj, 'content_type', '') or f"image/{'jpeg' if ext == 'jpg' else ext}"

        from apps.media_storage.object_store import put_storage_object
        checksum_hex, written_bytes = put_storage_object(storage_key, file_obj, content_type=mime_type)

        photo_url = f"/api/v1/families/by-slug/{family.slug}/persons/photo/{filename}/"
        asset = record_person_photo_asset(
            family=family,
            filename=filename,
            mime_type=mime_type,
            file_size_bytes=written_bytes,
            checksum_sha256=checksum_hex,
            photo_url=photo_url,
            user=request.user,
        )
        return success_response(
            data={"url": photo_url, "filename": filename, "media_asset_id": str(asset.id), "file_size_bytes": written_bytes},
            status_code=status.HTTP_201_CREATED,
        )


class PersonPhotoServeView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request, filename, id=None, slug=None):
        """Serves an uploaded person profile photo safely by unguessable UUID filename."""
        if not SAFE_PHOTO_NAME_RE.match(filename):
            raise Http404("Invalid filename.")

        from apps.families.models import Family
        family = (
            Family.objects.filter(slug=slug).first()
            if slug
            else Family.objects.filter(id=id).first()
        )
        if not family:
            raise Http404("Family not found.")

        from apps.media_storage.object_store import open_storage_response
        return open_storage_response(f"person_photos/{family.id}/{filename}")


class RelationshipClaimListCreateView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Lists sibling/extended claims and parent conflicts for this Family Space."""
        family = request.family
        claims = RelationshipClaim.objects.filter(family=family).select_related(
            'person_a', 'person_b', 'proposed_by', 'reviewed_by'
        )
        return success_response(data=RelationshipClaimSerializer(claims, many=True).data)

    def post(self, request, id=None, slug=None):
        """
        Records an incomplete-ancestry sibling/relative claim (or queues it for review)
        without inventing missing parent records.
        """
        family = request.family
        person_a_id = request.data.get('person_a_id')
        person_b_id = request.data.get('person_b_id')
        claim_kind = str(request.data.get('claim_kind') or RelationshipClaim.ClaimKind.SIBLING_CLAIM).upper()
        relationship_label = str(request.data.get('relationship_label') or '').strip().upper()
        explanation = str(request.data.get('explanation') or '').strip()

        if claim_kind not in RelationshipClaim.ClaimKind.values:
            return Response({"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Invalid claim_kind."}}, status=status.HTTP_400_BAD_REQUEST)
        if not person_a_id or not person_b_id or str(person_a_id) == str(person_b_id):
            return Response({"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Two distinct people in this Family Space are required."}}, status=status.HTTP_400_BAD_REQUEST)

        person_a = Person.objects.filter(id=person_a_id, family=family).first()
        person_b = Person.objects.filter(id=person_b_id, family=family).first()
        if not person_a or not person_b:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Both persons must belong to this Family Space."}}, status=status.HTTP_404_NOT_FOUND)

        is_manager = not _requires_approval(family, request.family_membership)
        initial_status = (
            RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS
            if is_manager and claim_kind != RelationshipClaim.ClaimKind.PARENT_CONFLICT
            else RelationshipClaim.Status.CONFLICT
            if claim_kind == RelationshipClaim.ClaimKind.PARENT_CONFLICT
            else RelationshipClaim.Status.PENDING
        )

        claim = RelationshipClaim.objects.create(
            family=family,
            person_a=person_a,
            person_b=person_b,
            claim_kind=claim_kind,
            relationship_label=relationship_label,
            status=initial_status,
            explanation=explanation,
            proposed_by=request.user,
            reviewed_by=request.user if is_manager and initial_status == RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS else None,
            reviewed_at=timezone.now() if is_manager and initial_status == RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS else None,
        )
        if claim_kind == RelationshipClaim.ClaimKind.SIBLING_CLAIM and initial_status == RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS:
            recompute_family_generations(family.id)
        if not is_manager:
            _notify_tree_managers(
                family=family,
                actor=request.user,
                title="Incomplete-Ancestry Relationship Claim Submitted",
                description=f"{request.user.full_name} submitted a {claim.get_claim_kind_display()} between {person_a.full_name} and {person_b.full_name}.",
                action_url=f"/{family.slug}/tree/proposals",
            )
        return success_response(
            data=RelationshipClaimSerializer(claim).data,
            message=(
                "Relationship claim accepted (parentage marked unconfirmed)."
                if initial_status == RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS
                else "Relationship claim submitted for manager verification."
            ),
            status_code=status.HTTP_201_CREATED if initial_status == RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS else status.HTTP_202_ACCEPTED,
        )


class RelationshipClaimActionView(APIView):
    permission_classes = [IsFamilyMember]

    def post(self, request, claim_id, action, id=None, slug=None):
        """Owner, Steward, or Admin reviews a pending incomplete-ancestry claim or resolves a parent conflict."""
        family = request.family
        if not _can_approve_proposals(request.family_membership):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Manager approval permissions required."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        claim = RelationshipClaim.objects.filter(
            id=claim_id,
            family=family,
            status__in=[RelationshipClaim.Status.PENDING, RelationshipClaim.Status.CONFLICT],
        ).select_related('person_a', 'person_b', 'proposed_by').first()
        if not claim:
            return Response({"success": False, "error": {"code": "NOT_FOUND", "message": "Pending claim or conflict not found."}}, status=status.HTTP_404_NOT_FOUND)

        act = action.lower()
        notes = str(request.data.get('review_notes') or '').strip()
        resolution = str(request.data.get('resolution') or 'REPLACE_EXISTING').upper()

        if act == 'approve':
            if claim.proposed_by_id == request.user.id:
                return Response(
                    {"success": False, "error": {"code": "FORBIDDEN", "message": "You cannot approve your own relationship claim or conflict."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
            with transaction.atomic():
                if claim.claim_kind == RelationshipClaim.ClaimKind.PARENT_CONFLICT:
                    if resolution == 'REPLACE_EXISTING':
                        conflicts = _detect_biological_parent_conflict(
                            family, claim.person_a, claim.person_b, ParentChildRelationship.RelationshipType.BIOLOGICAL
                        )
                        for ce in conflicts:
                            ce.delete()
                        if not ParentChildRelationship.objects.filter(family=family, parent=claim.person_a, child=claim.person_b).exists():
                            ParentChildRelationship.objects.create(
                                family=family,
                                parent=claim.person_a,
                                child=claim.person_b,
                                relationship_type=ParentChildRelationship.RelationshipType.BIOLOGICAL,
                            )
                        _resolve_sibling_claims_if_parent_added(family, claim.person_a, claim.person_b)
                        recompute_family_generations(family.id)
                        claim.status = RelationshipClaim.Status.RESOLVED
                    else:
                        if not ParentChildRelationship.objects.filter(family=family, parent=claim.person_a, child=claim.person_b).exists():
                            ParentChildRelationship.objects.create(
                                family=family,
                                parent=claim.person_a,
                                child=claim.person_b,
                                relationship_type=ParentChildRelationship.RelationshipType.ADOPTIVE,
                            )
                        recompute_family_generations(family.id)
                        claim.status = RelationshipClaim.Status.RESOLVED
                else:
                    claim.status = RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS
                    if claim.claim_kind == RelationshipClaim.ClaimKind.SIBLING_CLAIM:
                        recompute_family_generations(family.id)
                claim.reviewed_by = request.user
                claim.reviewed_at = timezone.now()
                claim.review_notes = notes
                claim.save()
            return success_response(data=RelationshipClaimSerializer(claim).data, message="Claim approved.")

        if act == 'reject':
            claim.status = RelationshipClaim.Status.REJECTED
            claim.reviewed_by = request.user
            claim.reviewed_at = timezone.now()
            claim.review_notes = notes
            claim.save()
            return success_response(data=RelationshipClaimSerializer(claim).data, message="Claim rejected and existing tree preserved.")

        return Response({"success": False, "error": {"code": "BAD_REQUEST", "message": "Action must be 'approve' or 'reject'."}}, status=status.HTTP_400_BAD_REQUEST)
