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
    MAX_WORKSPACE_GENERATIONS,
    build_person_disambiguation_map,
    calculate_kinship,
    compute_family_generation_map,
    detect_potential_duplicates,
    export_family_tree_graph,
    recompute_family_generations,
    validate_seven_generation_limit,
    would_create_parent_child_cycle,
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


def _should_mask_minors_for_viewer(family, membership: FamilyMembership) -> bool:
    if _is_tree_manager(membership):
        return False
    st = family.settings or {}
    return str(st.get('privacy') or '').upper() == 'STRICT_PRIVATE' or bool(st.get('mask_minors', False))


def _is_person_living_minor(person: Person) -> bool:
    if not person or not person.is_living:
        return False
    if person.privacy_level == Person.PrivacyLevel.RESTRICTED_MINORS:
        return True
    byear = person.birth_year or (person.birth_date.year if person.birth_date else None)
    if byear is not None:
        return (datetime.date.today().year - int(byear)) < 18
    return False


def _apply_minor_privacy_to_person_dict(data: dict, family, person: Person, membership: FamilyMembership) -> dict:
    if not _should_mask_minors_for_viewer(family, membership):
        return data
    if not _is_person_living_minor(person):
        return data
    masked = dict(data)
    masked['birth_date'] = None
    masked['birth_year'] = None
    masked['birth_place'] = 'Protected (Minor)'
    masked['aliases'] = ''
    masked['alias_list'] = []
    masked['biography'] = ''
    masked['is_minor_masked'] = True
    return masked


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
        inter_id = str(v['intermediate_person_id']) if v.get('intermediate_person_id') else None
        normalized.append({
            'relative_id': str(relative.id),
            'relative_name': relative.full_name,
            'relation_kind': kind,
            'relationship_type': rel_type,
            'shared_parent_ids': shared_parent_ids,
            'intermediate_person_id': inter_id,
            'lineage_side': (v.get('lineage_side') or '').strip().upper(),
            'explanation': (v.get('explanation') or '').strip(),
            'marriage_date': v.get('marriage_date').isoformat() if v.get('marriage_date') else None,
            'marriage_place': v.get('marriage_place', ''),
        })
    return normalized


def _ensure_partner_link(
    family,
    person_a: Person,
    person_b: Person,
    pt_type: str,
    marriage_date=None,
    marriage_place: str = '',
    skip_existing: bool = False,
):
    if skip_existing and PartnerRelationship.objects.filter(family=family).filter(
        Q(person1=person_a, person2=person_b) | Q(person1=person_b, person2=person_a)
    ).exists():
        return None
    ser = CreatePartnerSerializer(
        data={
            'person1_id': str(person_a.id),
            'person2_id': str(person_b.id),
            'relationship_type': pt_type,
            'marriage_date': marriage_date,
            'marriage_place': marriage_place or '',
        },
        context={'family': family},
    )
    ser.is_valid(raise_exception=True)
    return PartnerRelationship.objects.create(
        family=family,
        person1=ser.validated_data['person1'],
        person2=ser.validated_data['person2'],
        relationship_type=pt_type,
        marriage_date=ser.validated_data.get('marriage_date'),
        marriage_place=ser.validated_data.get('marriage_place', ''),
    )


def _create_unique_claim(
    family,
    person_a: Person,
    person_b: Person,
    claim_kind: str,
    relationship_label: str,
    explanation: str,
    actor,
    metadata: dict = None,
    skip_existing: bool = False,
):
    existing = RelationshipClaim.objects.filter(
        family=family,
        claim_kind=claim_kind,
        status__in=[RelationshipClaim.Status.PENDING, RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS],
    ).filter(
        Q(person_a=person_a, person_b=person_b) | Q(person_a=person_b, person_b=person_a)
    ).first()
    if existing:
        if skip_existing:
            return existing
        raise ValueError(f"A {claim_kind.replace('_', ' ').lower()} between {person_a.full_name} and {person_b.full_name} already exists.")
    return RelationshipClaim.objects.create(
        family=family,
        person_a=person_a,
        person_b=person_b,
        claim_kind=claim_kind,
        relationship_label=relationship_label,
        status=RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS,
        explanation=explanation,
        metadata=metadata or {},
        proposed_by=actor,
    )


def _ensure_parent_child_link(
    family,
    parent: Person,
    child: Person,
    pc_type: str,
    actor,
    conflicts_created,
    explanation: str,
    skip_existing: bool = False,
):
    if ParentChildRelationship.objects.filter(family=family, parent=parent, child=child).exists():
        if skip_existing:
            return
        raise ValueError(f"{parent.full_name} is already recorded as a parent of {child.full_name}.")
    ser = CreateParentChildSerializer(
        data={'parent_id': str(parent.id), 'child_id': str(child.id), 'relationship_type': pc_type},
        context={'family': family},
    )
    ser.is_valid(raise_exception=True)
    conflicts = _detect_biological_parent_conflict(family, parent, child, pc_type)
    if conflicts and actor:
        conflicts_created.append(
            _create_parent_conflict_claim(family, parent, child, actor, conflicts, explanation)
        )
    else:
        ParentChildRelationship.objects.create(
            family=family,
            parent=ser.validated_data['parent'],
            child=ser.validated_data['child'],
            relationship_type=pc_type,
        )
        _resolve_sibling_claims_if_parent_added(family, parent, child)


def _precheck_seven_generations_for_rels(family, subject_person_id, normalized_rels, candidate_generation_level=None):
    """Simulates bundled parent-child edges to enforce Sebat Tiwlid (max 7 generations) before saving or queuing."""
    extra_persons = []
    if subject_person_id:
        subj_id = str(subject_person_id)
    else:
        subj_id = "__new_person__"
        extra_persons.append(subj_id)

    sim_edges = []
    for item in (normalized_rels or []):
        rel_id = str(item.get('relative_id') or '')
        inter_id = str(item.get('intermediate_person_id') or '')
        kind = item.get('relation_kind')
        if kind == 'CHILD_OF' and rel_id:
            sim_edges.append((rel_id, subj_id))
        elif kind == 'PARENT_OF' and rel_id:
            sim_edges.append((subj_id, rel_id))
        elif kind == 'GRANDCHILD_OF' and inter_id:
            sim_edges.append((inter_id, subj_id))
        elif kind == 'GRANDPARENT_OF' and inter_id:
            sim_edges.append((subj_id, inter_id))
        elif kind == 'SIBLING_OF':
            for pid in (item.get('shared_parent_ids') or []):
                if pid:
                    sim_edges.append((str(pid), subj_id))
        elif kind in ('NIECE', 'NEPHEW', 'COUSIN') and inter_id:
            sim_edges.append((inter_id, subj_id))

    validate_seven_generation_limit(
        family.id,
        candidate_generation_level=candidate_generation_level,
        extra_person_ids=extra_persons or None,
        extra_pc_edges=sim_edges or None,
    )


def _apply_bundled_relationships(family, person: Person, normalized_rels, actor=None, skip_existing: bool = False):
    pre_max = max(compute_family_generation_map(family.id).values(), default=0) if normalized_rels else 0
    conflicts_created = []
    claims_created = []
    for item in normalized_rels:
        relative = Person.objects.filter(id=item['relative_id'], family=family).first()
        if not relative or (skip_existing and relative.id == person.id):
            continue
        kind = item['relation_kind']
        rel_type = item.get('relationship_type') or ''
        explanation = item.get('explanation') or ''
        inter_id = item.get('intermediate_person_id')
        lineage_side = item.get('lineage_side') or ''

        if kind == 'CHILD_OF':
            pc_type = rel_type if rel_type in ParentChildRelationship.RelationshipType.values else ParentChildRelationship.RelationshipType.BIOLOGICAL
            _ensure_parent_child_link(family, relative, person, pc_type, actor, conflicts_created, explanation, skip_existing=skip_existing)
        elif kind == 'PARENT_OF':
            pc_type = rel_type if rel_type in ParentChildRelationship.RelationshipType.values else ParentChildRelationship.RelationshipType.BIOLOGICAL
            _ensure_parent_child_link(family, person, relative, pc_type, actor, conflicts_created, explanation, skip_existing=skip_existing)
        elif kind in ('PARTNER', 'WIFE', 'HUSBAND'):
            if skip_existing and PartnerRelationship.objects.filter(family=family).filter(
                Q(person1=person, person2=relative) | Q(person1=relative, person2=person)
            ).exists():
                continue
            if kind == 'WIFE':
                if person.gender == Person.Gender.MALE:
                    raise ValueError("A person marked as Male cannot be linked as Wife. Choose Husband or Partner.")
                if person.gender == Person.Gender.UNKNOWN:
                    person.gender = Person.Gender.FEMALE
                    person.save(update_fields=['gender'])
            elif kind == 'HUSBAND':
                if person.gender == Person.Gender.FEMALE:
                    raise ValueError("A person marked as Female cannot be linked as Husband. Choose Wife or Partner.")
                if person.gender == Person.Gender.UNKNOWN:
                    person.gender = Person.Gender.MALE
                    person.save(update_fields=['gender'])
            pt_type = rel_type if rel_type in PartnerRelationship.RelationshipType.values else PartnerRelationship.RelationshipType.MARRIED
            _ensure_partner_link(
                family, person, relative, pt_type,
                marriage_date=item.get('marriage_date'),
                marriage_place=item.get('marriage_place', ''),
                skip_existing=skip_existing,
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
                claims_created.append(
                    _create_unique_claim(
                        family=family,
                        person_a=relative,
                        person_b=person,
                        claim_kind=RelationshipClaim.ClaimKind.SIBLING_CLAIM,
                        relationship_label='SIBLING',
                        explanation=explanation or (
                            f"{person.full_name} recorded as sibling of {relative.full_name} "
                            "while shared parents are not yet recorded."
                        ),
                        actor=actor,
                        skip_existing=skip_existing,
                    )
                )
        elif kind == 'GRANDPARENT':
            pc_type = rel_type if rel_type in ParentChildRelationship.RelationshipType.values else ParentChildRelationship.RelationshipType.BIOLOGICAL
            anchor_parents = list(
                ParentChildRelationship.objects.filter(family=family, child=relative).select_related('parent')
            )
            chosen_parent = None
            if inter_id:
                match = next((e.parent for e in anchor_parents if str(e.parent_id) == inter_id), None)
                if not match:
                    raise ValueError("Selected intermediate parent is not a recorded parent of this family member.")
                chosen_parent = match
            elif lineage_side in ('PATERNAL', 'MATERNAL'):
                expected_gender = Person.Gender.MALE if lineage_side == 'PATERNAL' else Person.Gender.FEMALE
                side_matches = [e.parent for e in anchor_parents if e.parent.gender == expected_gender]
                if len(side_matches) == 1:
                    chosen_parent = side_matches[0]
            elif len(anchor_parents) == 1:
                chosen_parent = anchor_parents[0].parent

            if chosen_parent:
                _ensure_parent_child_link(family, person, chosen_parent, pc_type, actor, conflicts_created, explanation, skip_existing=skip_existing)
            elif actor:
                claims_created.append(
                    _create_unique_claim(
                        family=family,
                        person_a=person,
                        person_b=relative,
                        claim_kind=RelationshipClaim.ClaimKind.EXTENDED_CLAIM,
                        relationship_label='GRANDPARENT',
                        explanation=explanation or (
                            f"{person.full_name} recorded as grandparent of {relative.full_name} "
                            "while intermediate parent is not yet recorded."
                        ),
                        actor=actor,
                        metadata={'side': lineage_side or 'UNDETERMINED', 'inverse_label': 'GRANDCHILD'},
                        skip_existing=skip_existing,
                    )
                )
        elif kind == 'GRANDCHILD':
            pc_type = rel_type if rel_type in ParentChildRelationship.RelationshipType.values else ParentChildRelationship.RelationshipType.BIOLOGICAL
            anchor_children = list(
                ParentChildRelationship.objects.filter(family=family, parent=relative).select_related('child')
            )
            chosen_child = None
            if inter_id:
                match = next((e.child for e in anchor_children if str(e.child_id) == inter_id), None)
                if not match:
                    raise ValueError("Selected intermediate child is not a recorded child of this family member.")
                chosen_child = match
            elif len(anchor_children) == 1:
                chosen_child = anchor_children[0].child

            if chosen_child:
                _ensure_parent_child_link(family, chosen_child, person, pc_type, actor, conflicts_created, explanation, skip_existing=skip_existing)
            elif actor:
                claims_created.append(
                    _create_unique_claim(
                        family=family,
                        person_a=relative,
                        person_b=person,
                        claim_kind=RelationshipClaim.ClaimKind.EXTENDED_CLAIM,
                        relationship_label='GRANDCHILD',
                        explanation=explanation or (
                            f"{person.full_name} recorded as grandchild of {relative.full_name} "
                            "while intermediate child link is not yet recorded."
                        ),
                        actor=actor,
                        metadata={'inverse_label': 'GRANDPARENT'},
                        skip_existing=skip_existing,
                    )
                )
        elif kind in ('UNCLE', 'AUNT'):
            if kind == 'UNCLE':
                if person.gender == Person.Gender.FEMALE:
                    raise ValueError("A person marked as Female cannot be added as Uncle. Choose Aunt.")
                if person.gender == Person.Gender.UNKNOWN:
                    person.gender = Person.Gender.MALE
                    person.save(update_fields=['gender'])
            else:
                if person.gender == Person.Gender.MALE:
                    raise ValueError("A person marked as Male cannot be added as Aunt. Choose Uncle.")
                if person.gender == Person.Gender.UNKNOWN:
                    person.gender = Person.Gender.FEMALE
                    person.save(update_fields=['gender'])

            pc_type = rel_type if rel_type in ParentChildRelationship.RelationshipType.values else ParentChildRelationship.RelationshipType.BIOLOGICAL
            anchor_parents = list(
                ParentChildRelationship.objects.filter(family=family, child=relative).select_related('parent')
            )
            anchor_parent_ids = [e.parent_id for e in anchor_parents]
            grandparent_edges = list(
                ParentChildRelationship.objects.filter(family=family, child_id__in=anchor_parent_ids).select_related('parent')
            ) if anchor_parent_ids else []

            linked_via_tree = False
            if inter_id:
                gp_match = next((g.parent for g in grandparent_edges if str(g.parent_id) == inter_id), None)
                parent_match = next((e.parent for e in anchor_parents if str(e.parent_id) == inter_id), None)
                if gp_match:
                    _ensure_parent_child_link(family, gp_match, person, pc_type, actor, conflicts_created, explanation, skip_existing=skip_existing)
                    linked_via_tree = True
                elif parent_match:
                    p_gps = [g.parent for g in grandparent_edges if g.child_id == parent_match.id]
                    if p_gps:
                        for gp in p_gps:
                            _ensure_parent_child_link(family, gp, person, pc_type, actor, conflicts_created, explanation, skip_existing=skip_existing)
                    elif actor:
                        claims_created.append(
                            _create_unique_claim(
                                family=family,
                                person_a=parent_match,
                                person_b=person,
                                claim_kind=RelationshipClaim.ClaimKind.SIBLING_CLAIM,
                                relationship_label='SIBLING',
                                explanation=explanation or f"{person.full_name} recorded as sibling of {parent_match.full_name} (Uncle/Aunt of {relative.full_name}).",
                                actor=actor,
                                skip_existing=skip_existing,
                            )
                        )
                    linked_via_tree = True
            elif lineage_side in ('PATERNAL', 'MATERNAL') and anchor_parents:
                expected_gender = Person.Gender.MALE if lineage_side == 'PATERNAL' else Person.Gender.FEMALE
                side_parents = [e.parent for e in anchor_parents if e.parent.gender == expected_gender]
                if len(side_parents) == 1:
                    chosen_p = side_parents[0]
                    p_gps = [g.parent for g in grandparent_edges if g.child_id == chosen_p.id]
                    if p_gps:
                        for gp in p_gps:
                            _ensure_parent_child_link(family, gp, person, pc_type, actor, conflicts_created, explanation, skip_existing=skip_existing)
                    elif actor:
                        claims_created.append(
                            _create_unique_claim(
                                family=family,
                                person_a=chosen_p,
                                person_b=person,
                                claim_kind=RelationshipClaim.ClaimKind.SIBLING_CLAIM,
                                relationship_label='SIBLING',
                                explanation=explanation or f"{person.full_name} recorded as sibling of {chosen_p.full_name} (Uncle/Aunt of {relative.full_name}).",
                                actor=actor,
                                skip_existing=skip_existing,
                            )
                        )
                    linked_via_tree = True

            if not linked_via_tree and actor:
                claims_created.append(
                    _create_unique_claim(
                        family=family,
                        person_a=person,
                        person_b=relative,
                        claim_kind=RelationshipClaim.ClaimKind.EXTENDED_CLAIM,
                        relationship_label=kind,
                        explanation=explanation or f"{person.full_name} recorded as {kind.lower()} of {relative.full_name} while intermediate parent/grandparent links are still incomplete.",
                        actor=actor,
                        metadata={'side': lineage_side or 'UNDETERMINED', 'inverse_label': 'NIECE_NEPHEW'},
                        skip_existing=skip_existing,
                    )
                )
        elif kind in ('NIECE', 'NEPHEW'):
            if kind == 'NEPHEW':
                if person.gender == Person.Gender.FEMALE:
                    raise ValueError("A person marked as Female cannot be added as Nephew. Choose Niece.")
                if person.gender == Person.Gender.UNKNOWN:
                    person.gender = Person.Gender.MALE
                    person.save(update_fields=['gender'])
            else:
                if person.gender == Person.Gender.MALE:
                    raise ValueError("A person marked as Male cannot be added as Niece. Choose Nephew.")
                if person.gender == Person.Gender.UNKNOWN:
                    person.gender = Person.Gender.FEMALE
                    person.save(update_fields=['gender'])

            pc_type = rel_type if rel_type in ParentChildRelationship.RelationshipType.values else ParentChildRelationship.RelationshipType.BIOLOGICAL
            if inter_id:
                sib = Person.objects.filter(id=inter_id, family=family).first()
                if not sib:
                    raise ValueError("Selected sibling does not belong to this family workspace.")
                _ensure_parent_child_link(family, sib, person, pc_type, actor, conflicts_created, explanation, skip_existing=skip_existing)
            elif actor:
                claims_created.append(
                    _create_unique_claim(
                        family=family,
                        person_a=relative,
                        person_b=person,
                        claim_kind=RelationshipClaim.ClaimKind.EXTENDED_CLAIM,
                        relationship_label=kind,
                        explanation=explanation or f"{person.full_name} recorded as {kind.lower()} of {relative.full_name} while intermediate sibling link is incomplete.",
                        actor=actor,
                        metadata={'inverse_label': 'UNCLE_AUNT'},
                        skip_existing=skip_existing,
                    )
                )
        elif kind == 'COUSIN':
            pc_type = rel_type if rel_type in ParentChildRelationship.RelationshipType.values else ParentChildRelationship.RelationshipType.BIOLOGICAL
            if inter_id:
                uncle_aunt = Person.objects.filter(id=inter_id, family=family).first()
                if not uncle_aunt:
                    raise ValueError("Selected parent of cousin does not belong to this family workspace.")
                _ensure_parent_child_link(family, uncle_aunt, person, pc_type, actor, conflicts_created, explanation, skip_existing=skip_existing)
            elif actor:
                claims_created.append(
                    _create_unique_claim(
                        family=family,
                        person_a=relative,
                        person_b=person,
                        claim_kind=RelationshipClaim.ClaimKind.EXTENDED_CLAIM,
                        relationship_label='COUSIN',
                        explanation=explanation or f"{person.full_name} recorded as cousin of {relative.full_name}.",
                        actor=actor,
                        metadata={'side': lineage_side or 'UNDETERMINED', 'inverse_label': 'COUSIN'},
                        skip_existing=skip_existing,
                    )
                )

    if normalized_rels:
        recompute_family_generations(family.id)
    return {'conflicts': conflicts_created, 'claims': claims_created}


class PersonListView(APIView):
    permission_classes = [IsFamilyMember]

    @extend_schema(responses={200: PersonSerializer(many=True)})
    def get(self, request, id=None, slug=None):
        """Lists and searches confirmed people belonging to this family workspace with disambiguation & optional paging."""
        family = request.family
        queryset = Person.objects.filter(family=family)

        gender = request.query_params.get('gender')
        if gender:
            queryset = queryset.filter(gender=gender)

        is_living = request.query_params.get('is_living')
        if is_living is not None:
            queryset = queryset.filter(is_living=is_living.lower() in ['true', '1'])

        generation = request.query_params.get('generation')
        if generation:
            try:
                queryset = queryset.filter(generation_level=int(generation))
            except (TypeError, ValueError):
                pass

        birth_place = (request.query_params.get('birth_place') or '').strip()
        if birth_place:
            queryset = queryset.filter(birth_place__icontains=birth_place)

        query = (request.query_params.get('search') or request.query_params.get('q') or '').strip()
        if query:
            from apps.genealogy.services import search_family_persons
            ranked = search_family_persons(family.id, query)
            allowed_ids = set(queryset.values_list('id', flat=True))
            person_objs = [p for p in ranked if p.id in allowed_ids]
        else:
            person_objs = list(queryset)

        try:
            offset = max(0, int(request.query_params.get('offset', 0) or 0))
        except (TypeError, ValueError):
            offset = 0
        raw_limit = request.query_params.get('limit')
        if raw_limit is not None and str(raw_limit).strip() != '':
            try:
                limit = max(1, min(200, int(raw_limit)))
                person_objs = person_objs[offset:offset + limit]
            except (TypeError, ValueError):
                pass
        elif offset:
            person_objs = person_objs[offset:]

        mask_minors = _should_mask_minors_for_viewer(family, request.family_membership)
        disambig_map = build_person_disambiguation_map(family.id, person_objs, mask_minors=mask_minors)

        serializer = PersonSerializer(person_objs, many=True, context={'request': request})
        masked_list = []
        for item, obj in zip(serializer.data, person_objs):
            row = _apply_minor_privacy_to_person_dict(item, family, obj, request.family_membership)
            meta = disambig_map.get(str(obj.id), {})
            row['has_duplicate_name'] = bool(meta.get('has_duplicate_name'))
            row['mother_name'] = meta.get('mother_name', '')
            row['parents_summary'] = meta.get('parents_summary', '')
            row['spouse_summary'] = meta.get('spouse_summary', '')
            row['disambiguation_label'] = meta.get('disambiguation_label', '')
            masked_list.append(row)
        return success_response(data=masked_list)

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
            _precheck_seven_generations_for_rels(
                family,
                subject_person_id=None,
                normalized_rels=normalized_rels,
                candidate_generation_level=serializer.validated_data.get('generation_level'),
            )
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

        data = _apply_minor_privacy_to_person_dict(
            PersonSerializer(person, context={'request': request}).data, family, person, request.family_membership
        )

        # Parents (include relationship_id and relationship_type)
        parent_edges = ParentChildRelationship.objects.filter(family=family, child=person).select_related('parent')
        data['parents'] = [
            {
                **_apply_minor_privacy_to_person_dict(PersonSerializer(e.parent, context={'request': request}).data, family, e.parent, request.family_membership),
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
                **_apply_minor_privacy_to_person_dict(PersonSerializer(e.child, context={'request': request}).data, family, e.child, request.family_membership),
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
                **_apply_minor_privacy_to_person_dict(PersonSerializer(partner_p, context={'request': request}).data, family, partner_p, request.family_membership),
                "relationship_id": str(pe.id),
                "relationship_type": pe.relationship_type,
                "relationship_type_display": pe.get_relationship_type_display(),
                "marriage_date": pe.marriage_date.isoformat() if pe.marriage_date else None,
                "marriage_place": pe.marriage_place,
                "is_current": pe.is_current,
            })
        data['partners'] = partners_list

        # Siblings (persons sharing at least one recorded parent + accepted unconfirmed sibling claims)
        parent_ids = [e.parent_id for e in parent_edges]
        sibling_ids = set()
        if parent_ids:
            sibling_ids = set(
                ParentChildRelationship.objects.filter(
                    family=family, parent_id__in=parent_ids
                ).exclude(child=person).values_list('child_id', flat=True)
            )
        accepted_sib_claims = list(
            RelationshipClaim.objects.filter(
                family=family,
                claim_kind=RelationshipClaim.ClaimKind.SIBLING_CLAIM,
                status=RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS,
            ).filter(Q(person_a=person) | Q(person_b=person)).select_related('person_a', 'person_b')
        )
        for sc in accepted_sib_claims:
            other_id = sc.person_b_id if sc.person_a_id == person.id else sc.person_a_id
            sibling_ids.add(other_id)
        siblings_qs = Person.objects.filter(id__in=sibling_ids, family=family)
        data['siblings'] = [
            _apply_minor_privacy_to_person_dict(PersonSerializer(sib, context={'request': request}).data, family, sib, request.family_membership)
            for sib in siblings_qs
        ]

        # Extended relatives (Grandparents, Grandchildren, Uncles/Aunts, Nieces/Nephews, Cousins)
        extended_relatives = []
        seen_ext = set()

        def _push_ext(target_p: Person, role_en: str, role_am: str, unconfirmed: bool = False):
            if target_p.id == person.id or (str(target_p.id), role_en) in seen_ext:
                return
            seen_ext.add((str(target_p.id), role_en))
            p_dict = _apply_minor_privacy_to_person_dict(
                PersonSerializer(target_p).data, family, target_p, request.family_membership
            )
            extended_relatives.append({
                **p_dict,
                "relation_label": role_en,
                "relation_label_am": role_am,
                "is_unconfirmed": unconfirmed,
            })

        # Confirmed Grandparents & Uncles/Aunts via recorded parents
        if parent_ids:
            gp_edges = ParentChildRelationship.objects.filter(
                family=family, child_id__in=parent_ids
            ).select_related('parent')
            gp_ids = []
            for gpe in gp_edges:
                gp = gpe.parent
                gp_ids.append(gp.id)
                gp_role = "Grandfather" if gp.gender == Person.Gender.MALE else "Grandmother" if gp.gender == Person.Gender.FEMALE else "Grandparent"
                gp_am = "ወንድ አያት" if gp.gender == Person.Gender.MALE else "ሴት አያት" if gp.gender == Person.Gender.FEMALE else "አያት"
                _push_ext(gp, gp_role, gp_am, False)
            if gp_ids:
                ua_edges = ParentChildRelationship.objects.filter(
                    family=family, parent_id__in=gp_ids
                ).exclude(child_id__in=parent_ids).select_related('child')
                for uae in ua_edges:
                    ua = uae.child
                    ua_role = "Uncle" if ua.gender == Person.Gender.MALE else "Aunt" if ua.gender == Person.Gender.FEMALE else "Uncle / Aunt"
                    ua_am = "አጎት" if ua.gender == Person.Gender.MALE else "አክስት" if ua.gender == Person.Gender.FEMALE else "አጎት/አክስት"
                    _push_ext(ua, ua_role, ua_am, False)
                    for ce in ParentChildRelationship.objects.filter(family=family, parent=ua).select_related('child'):
                        _push_ext(ce.child, "Cousin", "የአጎት/የአክስት ልጅ", False)

            # Uncles/Aunts via parent sibling claims
            parent_sib_claims = RelationshipClaim.objects.filter(
                family=family,
                claim_kind=RelationshipClaim.ClaimKind.SIBLING_CLAIM,
                status=RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS,
            ).filter(Q(person_a_id__in=parent_ids) | Q(person_b_id__in=parent_ids)).select_related('person_a', 'person_b')
            for psc in parent_sib_claims:
                ua = psc.person_b if psc.person_a_id in parent_ids else psc.person_a
                ua_role = "Uncle" if ua.gender == Person.Gender.MALE else "Aunt" if ua.gender == Person.Gender.FEMALE else "Uncle / Aunt"
                ua_am = "አጎት" if ua.gender == Person.Gender.MALE else "አክስት" if ua.gender == Person.Gender.FEMALE else "አጎት/አክስት"
                _push_ext(ua, ua_role, ua_am, True)

        # Confirmed Grandchildren
        child_ids = [e.child_id for e in child_edges]
        if child_ids:
            gc_edges = ParentChildRelationship.objects.filter(
                family=family, parent_id__in=child_ids
            ).select_related('child')
            for gce in gc_edges:
                gc = gce.child
                gc_role = "Grandson" if gc.gender == Person.Gender.MALE else "Granddaughter" if gc.gender == Person.Gender.FEMALE else "Grandchild"
                _push_ext(gc, gc_role, "የልጅ ልጅ", False)

        # Confirmed Nieces / Nephews via siblings
        if sibling_ids:
            nn_edges = ParentChildRelationship.objects.filter(
                family=family, parent_id__in=sibling_ids
            ).select_related('child')
            for nne in nn_edges:
                nn = nne.child
                nn_role = "Nephew" if nn.gender == Person.Gender.MALE else "Niece" if nn.gender == Person.Gender.FEMALE else "Nephew / Niece"
                _push_ext(nn, nn_role, "የወንድም/የእህት ልጅ", False)

        # Direct Extended Claims involving this person (directional!)
        ext_claims = RelationshipClaim.objects.filter(
            family=family,
            claim_kind=RelationshipClaim.ClaimKind.EXTENDED_CLAIM,
            status=RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS,
        ).filter(Q(person_a=person) | Q(person_b=person)).select_related('person_a', 'person_b')
        for cl in ext_claims:
            raw_lbl = (cl.relationship_label or "RELATIVE").upper()
            if cl.person_b_id == person.id:
                other_p = cl.person_a
                role_key = raw_lbl
            else:
                other_p = cl.person_b
                role_key = {
                    "UNCLE": "NIECE_NEPHEW", "AUNT": "NIECE_NEPHEW", "UNCLE_AUNT": "NIECE_NEPHEW",
                    "NIECE": "UNCLE_AUNT", "NEPHEW": "UNCLE_AUNT", "NIECE_NEPHEW": "UNCLE_AUNT",
                    "GRANDPARENT": "GRANDCHILD", "GRANDFATHER": "GRANDCHILD", "GRANDMOTHER": "GRANDCHILD",
                    "GRANDCHILD": "GRANDPARENT", "GRANDSON": "GRANDPARENT", "GRANDDAUGHTER": "GRANDPARENT",
                    "COUSIN": "COUSIN",
                }.get(raw_lbl, raw_lbl)
            om = other_p.gender == Person.Gender.MALE
            of = other_p.gender == Person.Gender.FEMALE
            if role_key in ("UNCLE", "AUNT", "UNCLE_AUNT"):
                _push_ext(other_p, "Uncle" if (om or role_key == "UNCLE") else "Aunt" if (of or role_key == "AUNT") else "Uncle / Aunt", "አጎት" if om else "አክስት" if of else "አጎት/አክስት", True)
            elif role_key in ("NIECE", "NEPHEW", "NIECE_NEPHEW"):
                _push_ext(other_p, "Nephew" if (om or role_key == "NEPHEW") else "Niece" if (of or role_key == "NIECE") else "Nephew / Niece", "የወንድም/የእህት ልጅ", True)
            elif role_key in ("GRANDPARENT", "GRANDFATHER", "GRANDMOTHER"):
                _push_ext(other_p, "Grandfather" if om else "Grandmother" if of else "Grandparent", "ወንድ አያት" if om else "ሴት አያት" if of else "አያት", True)
            elif role_key in ("GRANDCHILD", "GRANDSON", "GRANDDAUGHTER"):
                _push_ext(other_p, "Grandson" if om else "Granddaughter" if of else "Grandchild", "የልጅ ልጅ", True)
            elif role_key == "COUSIN":
                _push_ext(other_p, "Cousin", "የአጎት/የአክስት ልጅ", True)
            else:
                _push_ext(other_p, role_key.replace("_", " ").title(), "የተመዘገበ ዝምድና", True)

        data['extended_relatives'] = extended_relatives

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
        can_see_emails = _has_tree_permission(request.family_membership, 'members.view')
        data['account_link'] = (
            {
                "id": str(link.id),
                "user_id": str(link.user_id),
                "user_name": link.user.full_name,
                "user_email": link.user.email if (can_see_emails or link.user_id == request.user.id) else None,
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
        try:
            validate_seven_generation_limit(
                family.id,
                candidate_generation_level=serializer.validated_data.get('generation_level'),
            )
        except ValueError as exc:
            return Response(
                {"success": False, "error": {"code": "GENERATION_LIMIT_EXCEEDED", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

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
                _notify_tree_managers(
                    family=family,
                    actor=request.user,
                    title="Person Deletion Proposal Submitted",
                    description=f"{request.user.full_name} proposed removing {person.full_name} from the family tree.",
                    action_url=f"/{family.slug}/tree/proposals",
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
        old_avatar = person.avatar_url or ''
        person.delete()
        if old_avatar and '/person-photo/' in old_avatar:
            from apps.media_storage.services import delete_storage_asset_by_url
            delete_storage_asset_by_url(family, old_avatar, expected_prefix='person_photos')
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

        graph_data = export_family_tree_graph(
            family.id,
            focal_person_id=focal_id,
            mask_minors=_should_mask_minors_for_viewer(family, request.family_membership),
        )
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

        try:
            validate_seven_generation_limit(
                family.id,
                extra_pc_edges=[(str(parent.id), str(child.id))],
                replaced_pc_edge_ids=[c.id for c in conflicts] if conflict_action == 'REPLACE_EXISTING' else None,
            )
        except ValueError as exc:
            return Response(
                {"success": False, "error": {"code": "GENERATION_LIMIT_EXCEEDED", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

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
            _notify_tree_managers(
                family=family,
                actor=request.user,
                title="Relationship Edit Proposal Submitted",
                description=f"{request.user.full_name} proposed updating {edge.parent.full_name} -> {edge.child.full_name}.",
                action_url=f"/{family.slug}/tree/proposals",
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
                _notify_tree_managers(
                    family=family,
                    actor=request.user,
                    title="Relationship Removal Proposal Submitted",
                    description=f"{request.user.full_name} proposed removing the link between {edge.parent.full_name} and {edge.child.full_name}.",
                    action_url=f"/{family.slug}/tree/proposals",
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
        new_date_raw = request.data.get('marriage_date', edge.marriage_date)
        if isinstance(new_date_raw, str):
            new_date_raw = new_date_raw.strip()
            if new_date_raw:
                try:
                    datetime.date.fromisoformat(new_date_raw)
                except ValueError:
                    return Response(
                        {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Invalid marriage_date format. Use YYYY-MM-DD."}},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
        new_date = new_date_raw or None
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
            _notify_tree_managers(
                family=family,
                actor=request.user,
                title="Partner Relationship Edit Proposed",
                description=f"{request.user.full_name} proposed updating {edge.person1.full_name} & {edge.person2.full_name}.",
                action_url=f"/{family.slug}/tree/proposals",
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
                _notify_tree_managers(
                    family=family,
                    actor=request.user,
                    title="Partner Removal Proposal Submitted",
                    description=f"{request.user.full_name} proposed removing the partner link between {edge.person1.full_name} & {edge.person2.full_name}.",
                    action_url=f"/{family.slug}/tree/proposals",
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
        can_see_emails = _has_tree_permission(request.family_membership, 'members.view')
        serializer = PendingTreeChangeSerializer(proposals, many=True, context={'include_emails': can_see_emails})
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
            if (
                proposal.proposed_by_id == request.user.id
                and proposal.change_type != PendingTreeChange.ChangeType.MERGE_SUGGESTION
            ):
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
                        recompute_family_generations(family.id)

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
                                validate_seven_generation_limit(
                                    family.id,
                                    extra_pc_edges=[(str(p_obj.id), str(c_obj.id))],
                                    replaced_pc_edge_ids=[ce.id for ce in conflicts] if conflicts else None,
                                )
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
                            edge = ParentChildRelationship.objects.select_related('parent', 'child').filter(
                                id=payload.get('relationship_id'), family=family
                            ).first()
                            if not edge:
                                raise ValueError("Target parent-child relationship no longer exists.")
                            new_pc_type = payload.get('relationship_type', edge.relationship_type)
                            if new_pc_type != edge.relationship_type and new_pc_type == ParentChildRelationship.RelationshipType.BIOLOGICAL:
                                conflicts = [
                                    c for c in _detect_biological_parent_conflict(family, edge.parent, edge.child, new_pc_type)
                                    if c.id != edge.id
                                ]
                                if conflicts:
                                    raise ValueError("Cannot approve edit: another biological parent of this role already exists.")
                            edge.relationship_type = new_pc_type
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
                        elif kind == 'BUNDLED':
                            target_p = Person.objects.filter(id=payload.get('target_person_id'), family=family).first()
                            rel_items = payload.get('relationships') or []
                            if not target_p or not rel_items:
                                raise ValueError("Invalid bundled relationship proposal payload.")
                            _apply_bundled_relationships(family, target_p, rel_items, actor=proposal.proposed_by)
                        else:
                            raise ValueError("Unsupported relationship proposal payload.")

                    elif proposal.change_type == PendingTreeChange.ChangeType.DELETE_PERSON and proposal.target_person:
                        target_to_delete = proposal.target_person
                        proposal.target_person = None
                        target_to_delete.delete()
                        recompute_family_generations(family.id)

                    elif proposal.change_type == PendingTreeChange.ChangeType.MERGE_SUGGESTION:
                        payload = proposal.payload or {}
                        submitted_person = payload.get('submitted_person') or {}
                        rel_items = payload.get('submitted_relationships') or []
                        sub_user_id = payload.get('submitted_user_id') or str(proposal.proposed_by_id)
                        merge_mode = str(request.data.get('mode') or 'MERGE').upper()
                        target_user = proposal.proposed_by
                        if sub_user_id and str(sub_user_id) != str(proposal.proposed_by_id):
                            from apps.accounts.models import User as _AccountUser
                            target_user = _AccountUser.objects.filter(id=sub_user_id).first() or proposal.proposed_by

                        matched = proposal.target_person or Person.objects.filter(
                            id=payload.get('matched_person_id'), family=family
                        ).first()

                        if merge_mode == 'CREATE_SEPARATE' or not matched:
                            ser = CreatePersonSerializer(data=submitted_person)
                            ser.is_valid(raise_exception=True)
                            created_person = ser.save(family=family, created_by=target_user)
                            if rel_items:
                                _apply_bundled_relationships(family, created_person, rel_items, actor=target_user)
                            else:
                                recompute_family_generations(family.id)
                            target_for_link = created_person
                        else:
                            # When an invitation-sourced submission is approved by Admin/Steward,
                            # the invited person's verified/rewritten fields are authoritative and update the tree record.
                            prefer_submitted = payload.get('source') == 'INVITATION' or bool(request.data.get('prefer_submitted'))
                            for field_name in (
                                'first_name', 'father_name', 'grandfather_name', 'amharic_name', 'aliases',
                                'nickname', 'maiden_name', 'birth_date', 'birth_year',
                                'birth_date_is_approximate', 'birth_place', 'cultural_titles', 'biography', 'avatar_url',
                            ):
                                val = submitted_person.get(field_name)
                                if val not in (None, '') and (prefer_submitted or not getattr(matched, field_name, None)):
                                    setattr(matched, field_name, val)
                            if submitted_person.get('gender') and submitted_person.get('gender') != Person.Gender.UNKNOWN:
                                if prefer_submitted or matched.gender == Person.Gender.UNKNOWN:
                                    matched.gender = submitted_person.get('gender')
                            matched.save()
                            if rel_items:
                                _apply_bundled_relationships(family, matched, rel_items, actor=target_user, skip_existing=True)
                            else:
                                recompute_family_generations(family.id)
                            target_for_link = matched
                            created_person = matched

                        if target_user and target_for_link:
                            existing_for_user = PersonAccountLink.objects.filter(family=family, user=target_user).first()
                            if existing_for_user and existing_for_user.person_id != target_for_link.id:
                                existing_for_user.delete()
                            existing_on_person = PersonAccountLink.objects.filter(family=family, person=target_for_link).exclude(user=target_user).first()
                            if not existing_on_person:
                                PersonAccountLink.objects.update_or_create(
                                    family=family,
                                    user=target_user,
                                    defaults={
                                        'person': target_for_link,
                                        'is_verified': True,
                                        'verified_by': request.user,
                                        'verified_at': timezone.now(),
                                    },
                                )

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
                    if proposal.proposed_by_id != request.user.id:
                        create_notification(
                            family=family,
                            recipient=proposal.proposed_by,
                            actor=request.user,
                            category=Notification.Category.TREE,
                            title="Tree Profile Approved",
                            description=f"Your submitted tree information in {family.name} was approved and applied to the Family Tree.",
                            action_url=f"/{family.slug}/tree",
                        )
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


class PendingTreeChangeRewriteView(APIView):
    """
    Allows the invited member who submitted a PENDING MERGE_SUGGESTION or ADD_PERSON proposal
    to rewrite/correct their submitted profile details when mismatches are flagged, before
    Admin/Steward approval.
    """
    permission_classes = [IsFamilyMember]

    def patch(self, request, proposal_id, id=None, slug=None):
        family = request.family
        proposal = PendingTreeChange.objects.filter(
            id=proposal_id,
            family=family,
            status=PendingTreeChange.Status.PENDING,
        ).select_related('target_person', 'proposed_by').first()
        if not proposal:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Pending proposal not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        if proposal.proposed_by_id != request.user.id:
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Only the member who submitted this profile can rewrite it."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        if proposal.change_type not in (PendingTreeChange.ChangeType.MERGE_SUGGESTION, PendingTreeChange.ChangeType.ADD_PERSON):
            return Response(
                {"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Only submitted member profile proposals can be rewritten."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payload = dict(proposal.payload or {})
        target_key = 'submitted_person' if proposal.change_type == PendingTreeChange.ChangeType.MERGE_SUGGESTION else 'person'
        existing_person_data = dict(payload.get(target_key) or {})

        updatable_fields = (
            'first_name', 'father_name', 'grandfather_name', 'amharic_name',
            'aliases', 'nickname', 'maiden_name', 'gender', 'birth_date',
            'birth_year', 'birth_date_is_approximate', 'birth_place',
            'cultural_titles', 'biography',
        )
        candidate = dict(existing_person_data)
        for field_name in updatable_fields:
            if field_name in request.data:
                raw_val = request.data.get(field_name)
                if field_name == 'birth_date':
                    candidate[field_name] = raw_val or None
                elif field_name == 'birth_year':
                    candidate[field_name] = int(raw_val) if str(raw_val or '').strip().isdigit() else None
                elif field_name == 'birth_date_is_approximate':
                    candidate[field_name] = bool(raw_val)
                elif field_name == 'gender':
                    candidate[field_name] = str(raw_val or 'UNKNOWN').strip().upper()
                else:
                    candidate[field_name] = str(raw_val or '').strip()

        ser = CreatePersonSerializer(data=candidate)
        ser.is_valid(raise_exception=True)
        cleaned_person = _json_safe(ser.validated_data)
        payload[target_key] = cleaned_person
        payload['rewritten_by_invitee'] = True
        payload['rewritten_at'] = timezone.now().isoformat()

        from apps.families.services import build_matched_person_snapshot, detect_profile_mismatches
        if proposal.target_person:
            mismatches = detect_profile_mismatches(ser.validated_data, proposal.target_person)
            payload['mismatches'] = mismatches
            payload['has_mismatches'] = len(mismatches) > 0
            payload['matched_person_snapshot'] = build_matched_person_snapshot(proposal.target_person)

        proposal.payload = payload
        proposal.save(update_fields=['payload'])

        _notify_tree_managers(
            family=family,
            actor=request.user,
            title="Invited Member Rewrote Submitted Info",
            description=(
                f"{request.user.full_name or request.user.email} updated their submitted tree profile "
                f"in {family.name}. Review and approve to apply to the Family Tree."
            ),
            action_url=f"/{family.slug}/tree/proposals",
        )
        return success_response(
            data=PendingTreeChangeSerializer(proposal).data,
            message="Your updated information was saved and sent to your Family Admin/Steward for approval.",
        )


class PersonAccountLinkListCreateView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Lists the caller's person link plus workspace links (pending requests for Owner/Steward/Admin)."""
        family = request.family
        my_link = PersonAccountLink.objects.filter(family=family, user=request.user).select_related('person', 'user', 'verified_by').first()
        all_links = PersonAccountLink.objects.filter(family=family).select_related('person', 'user', 'verified_by')
        can_see_emails = _has_tree_permission(request.family_membership, 'members.view')
        return success_response(data={
            'my_link': PersonAccountLinkSerializer(my_link, context={'include_emails': True}).data if my_link else None,
            'links': PersonAccountLinkSerializer(all_links, many=True, context={'include_emails': can_see_emails}).data,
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
                description=f"Your Adera account is now linked to {link.person.full_name} in {family.name}. You can now use Find My Relationship.",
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
        """Uploads a profile photograph for a family tree person using strict magic-byte validation."""
        if not _has_tree_permission(request.family_membership, 'tree.edit'):
            return Response(
                {"success": False, "error": {"code": "FORBIDDEN", "message": "Your role cannot upload tree person photographs."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        family = request.family
        file_obj = request.FILES.get('file')
        if not file_obj:
            return Response({"success": False, "error": {"code": "VALIDATION_ERROR", "message": "Image file is required."}}, status=status.HTTP_400_BAD_REQUEST)

        from apps.media_storage.models import MediaAsset
        from apps.media_storage.services import check_family_storage_quota, inspect_uploaded_binary, record_person_photo_asset
        from apps.media_storage.object_store import put_storage_object, sign_media_url

        try:
            ext, mime_type, _ = inspect_uploaded_binary(
                file_obj,
                allowed_categories=(MediaAsset.MediaType.IMAGE,),
                max_bytes_override=5 * 1024 * 1024,
            )
        except ValueError as exc:
            msg = str(exc)
            code = "FILE_TOO_LARGE" if "size exceeds" in msg.lower() else "INVALID_FORMAT"
            return Response({"success": False, "error": {"code": code, "message": msg}}, status=status.HTTP_400_BAD_REQUEST)

        quota_ok, quota_err = check_family_storage_quota(family, file_obj.size)
        if not quota_ok:
            return Response({"success": False, "error": {"code": "STORAGE_QUOTA_EXCEEDED", "message": quota_err}}, status=status.HTTP_400_BAD_REQUEST)

        filename = f"{uuid.uuid4()}.{ext}"
        storage_key = f"person_photos/{family.id}/{filename}"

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
            data={"url": sign_media_url(photo_url), "filename": filename, "media_asset_id": str(asset.id), "file_size_bytes": written_bytes},
            status_code=status.HTTP_201_CREATED,
        )


class PersonPhotoServeView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, filename, id=None, slug=None):
        """Serves an uploaded person profile photo only to authorized family members or signed URLs."""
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

        from apps.media_storage.object_store import is_authorized_family_media_request, open_storage_response
        if not is_authorized_family_media_request(request, family):
            return Response(
                {"success": False, "error": {"code": "UNAUTHORIZED", "message": "Authentication required to access family media."}},
                status=status.HTTP_401_UNAUTHORIZED if not request.user.is_authenticated else status.HTTP_403_FORBIDDEN,
            )

        return open_storage_response(f"person_photos/{family.id}/{filename}", is_private=True)


class RelationshipClaimListCreateView(APIView):
    permission_classes = [IsFamilyMember]

    def get(self, request, id=None, slug=None):
        """Lists sibling/extended claims and parent conflicts for this Family Space."""
        family = request.family
        claims = RelationshipClaim.objects.filter(family=family).select_related(
            'person_a', 'person_b', 'proposed_by', 'reviewed_by'
        )
        can_see_emails = _has_tree_permission(request.family_membership, 'members.view')
        return success_response(data=RelationshipClaimSerializer(claims, many=True, context={'include_emails': can_see_emails}).data)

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

        if RelationshipClaim.objects.filter(
            family=family,
            claim_kind=claim_kind,
            status__in=[RelationshipClaim.Status.PENDING, RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS],
        ).filter(
            Q(person_a=person_a, person_b=person_b) | Q(person_a=person_b, person_b=person_a)
        ).exists():
            return Response(
                {"success": False, "error": {"code": "DUPLICATE_CLAIM", "message": "This relationship claim already exists between these relatives."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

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
                        validate_seven_generation_limit(
                            family.id,
                            extra_pc_edges=[(str(claim.person_a_id), str(claim.person_b_id))],
                            replaced_pc_edge_ids=[ce.id for ce in conflicts] if conflicts else None,
                        )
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
                        validate_seven_generation_limit(
                            family.id,
                            extra_pc_edges=[(str(claim.person_a_id), str(claim.person_b_id))],
                        )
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


class PersonAddRelativeView(APIView):
    permission_classes = [IsFamilyMember]

    def post(self, request, person_id, id=None, slug=None):
        """
        Adds a new relative OR connects an existing relative directly from a person's profile,
        supporting expanded bidirectional relationships (Wife, Husband, Uncle, Aunt, Grandparent,
        Grandchild, Niece, Nephew, Cousin, Parent, Child, Sibling) without duplicates.
        """
        family = request.family
        anchor = Person.objects.filter(id=person_id, family=family).first()
        if not anchor:
            return Response(
                {"success": False, "error": {"code": "NOT_FOUND", "message": "Family member not found in this workspace."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        mode = str(request.data.get('mode') or ('EXISTING' if request.data.get('target_person_id') else 'NEW')).strip().upper()
        relation_kind = str(request.data.get('relation_kind') or '').strip().upper()
        relationship_type = str(request.data.get('relationship_type') or '').strip().upper()
        intermediate_person_id = request.data.get('intermediate_person_id') or None
        lineage_side = str(request.data.get('lineage_side') or '').strip().upper()
        explanation = str(request.data.get('explanation') or '').strip()

        rel_item_raw = {
            'relative_id': str(anchor.id),
            'relation_kind': relation_kind,
            'relationship_type': relationship_type,
            'intermediate_person_id': intermediate_person_id,
            'lineage_side': lineage_side,
            'explanation': explanation,
            'shared_parent_ids': request.data.get('shared_parent_ids') or [],
            'marriage_date': request.data.get('marriage_date') or None,
            'marriage_place': request.data.get('marriage_place') or '',
        }

        try:
            normalized_rels = _validate_bundled_relationships(family, [rel_item_raw])
        except ValueError as exc:
            return Response(
                {"success": False, "error": {"code": "RELATIONSHIP_INVALID", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if mode == 'EXISTING':
            target_id = request.data.get('target_person_id')
            target_person = Person.objects.filter(id=target_id, family=family).first() if target_id else None
            if not target_person:
                return Response(
                    {"success": False, "error": {"code": "NOT_FOUND", "message": "Selected existing relative was not found."}},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if target_person.id == anchor.id:
                return Response(
                    {"success": False, "error": {"code": "RELATIONSHIP_INVALID", "message": "A person cannot be linked to themselves."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            try:
                _precheck_seven_generations_for_rels(family, target_person.id, normalized_rels)
            except ValueError as exc:
                return Response(
                    {"success": False, "error": {"code": "GENERATION_LIMIT_EXCEEDED", "message": str(exc)}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if _requires_approval(family, request.family_membership):
                proposal = PendingTreeChange.objects.create(
                    family=family,
                    proposed_by=request.user,
                    change_type=PendingTreeChange.ChangeType.ADD_RELATIONSHIP,
                    target_person=anchor,
                    payload=_json_safe({
                        'kind': 'BUNDLED',
                        'target_person_id': str(target_person.id),
                        'anchor_person_id': str(anchor.id),
                        'relationships': normalized_rels,
                    }),
                    status=PendingTreeChange.Status.PENDING,
                )
                _notify_tree_managers(
                    family=family,
                    actor=request.user,
                    title="Tree Relationship Proposal Submitted",
                    description=f"{request.user.full_name} proposed linking {target_person.full_name} with {anchor.full_name}.",
                    action_url=f"/{family.slug}/tree/proposals",
                )
                return success_response(
                    data=PendingTreeChangeSerializer(proposal).data,
                    message="Relationship proposal submitted for administrator review.",
                    status_code=status.HTTP_202_ACCEPTED,
                )

            try:
                with transaction.atomic():
                    _apply_bundled_relationships(family, target_person, normalized_rels, actor=request.user)
            except Exception as exc:
                return Response(
                    {"success": False, "error": {"code": "RELATIONSHIP_INVALID", "message": str(exc)}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            return success_response(
                data=PersonSerializer(target_person).data,
                message=f"{target_person.full_name} connected to {anchor.full_name}.",
                status_code=status.HTTP_201_CREATED,
            )

        # mode == 'NEW'
        person_payload = dict(request.data.get('person') if isinstance(request.data.get('person'), dict) else request.data)
        for k in (
            'mode', 'relation_kind', 'relationship_type', 'intermediate_person_id',
            'lineage_side', 'explanation', 'shared_parent_ids', 'marriage_date', 'marriage_place',
            'target_person_id',
        ):
            person_payload.pop(k, None)

        if not person_payload.get('gender'):
            if relation_kind in ('WIFE', 'AUNT', 'NIECE'):
                person_payload['gender'] = Person.Gender.FEMALE
            elif relation_kind in ('HUSBAND', 'UNCLE', 'NEPHEW'):
                person_payload['gender'] = Person.Gender.MALE

        serializer = CreatePersonSerializer(data=person_payload)
        serializer.is_valid(raise_exception=True)

        try:
            _precheck_seven_generations_for_rels(
                family,
                subject_person_id=None,
                normalized_rels=normalized_rels,
                candidate_generation_level=serializer.validated_data.get('generation_level'),
            )
        except ValueError as exc:
            return Response(
                {"success": False, "error": {"code": "GENERATION_LIMIT_EXCEEDED", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if _requires_approval(family, request.family_membership):
            proposal = PendingTreeChange.objects.create(
                family=family,
                proposed_by=request.user,
                change_type=PendingTreeChange.ChangeType.ADD_PERSON,
                target_person=anchor,
                payload=_json_safe({
                    "person": serializer.validated_data,
                    "relationships": normalized_rels,
                    "link_to_my_account": False,
                }),
                status=PendingTreeChange.Status.PENDING,
            )
            _notify_tree_managers(
                family=family,
                actor=request.user,
                title="New Relative Proposal Submitted",
                description=f"{request.user.full_name} proposed adding a relative connected to {anchor.full_name}.",
                action_url=f"/{family.slug}/tree/proposals",
            )
            return success_response(
                data=PendingTreeChangeSerializer(proposal).data,
                message="Relative proposal submitted for administrator approval.",
                status_code=status.HTTP_202_ACCEPTED,
            )

        try:
            with transaction.atomic():
                new_person = serializer.save(family=family, created_by=request.user)
                _apply_bundled_relationships(family, new_person, normalized_rels, actor=request.user)
        except Exception as exc:
            return Response(
                {"success": False, "error": {"code": "RELATIONSHIP_INVALID", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        new_person.refresh_from_db()
        return success_response(
            data=PersonSerializer(new_person).data,
            message=f"{new_person.full_name} added and connected to {anchor.full_name}.",
            status_code=status.HTTP_201_CREATED,
        )
