import re
import datetime as _dt
from collections import Counter, deque
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple
from django.db.models import Q
from apps.genealogy.models import (
    Person, ParentChildRelationship, PartnerRelationship, RelationshipClaim
)

MAX_WORKSPACE_GENERATIONS = 7


def would_create_parent_child_cycle(parent_id, child_id, family_id) -> bool:
    """
    Checks if adding an edge (parent_id -> child_id) would introduce a cycle in the DAG.
    A cycle occurs if parent_id is already a descendant of child_id.
    """
    if str(parent_id) == str(child_id):
        return True

    visited: Set[str] = set()
    queue = deque([str(child_id)])

    while queue:
        curr_id = queue.popleft()
        if curr_id == str(parent_id):
            return True
        if curr_id in visited:
            continue
        visited.add(curr_id)

        child_edges = ParentChildRelationship.objects.filter(
            family_id=family_id, parent_id=curr_id
        ).values_list('child_id', flat=True)

        for next_child_id in child_edges:
            str_next = str(next_child_id)
            if str_next not in visited:
                queue.append(str_next)

    return False


def compute_family_generation_map(
    family_id,
    extra_person_ids: Optional[Iterable[str]] = None,
    extra_pc_edges: Optional[Iterable[Tuple[str, str]]] = None,
    extra_partner_edges: Optional[Iterable[Tuple[str, str]]] = None,
    replaced_pc_edge_ids: Optional[Iterable[Any]] = None,
    seed_person_levels: Optional[Dict[str, int]] = None,
) -> Dict[str, int]:
    """
    Pure topological + union-aligned generation calculator (1-based) supporting both
    live database recomputation and in-memory what-if simulation for 7-generation enforcement.
    """
    persons = list(Person.objects.filter(family_id=family_id))
    person_map: Dict[str, int] = {str(p.id): (p.generation_level or 1) for p in persons}
    if extra_person_ids:
        for pid in extra_person_ids:
            spid = str(pid)
            if spid not in person_map:
                person_map[spid] = 1
    if seed_person_levels:
        for pid, lvl in seed_person_levels.items():
            person_map[str(pid)] = max(1, int(lvl or 1))

    if not person_map:
        return {}

    replaced_set = {str(rid) for rid in (replaced_pc_edge_ids or [])}
    pc_pairs: List[Tuple[str, str]] = [
        (str(e.parent_id), str(e.child_id))
        for e in ParentChildRelationship.objects.filter(family_id=family_id)
        if str(e.id) not in replaced_set
    ]
    if extra_pc_edges:
        existing_pc = set(pc_pairs)
        for p_id, c_id in extra_pc_edges:
            pair = (str(p_id), str(c_id))
            if pair not in existing_pc and pair[0] != pair[1]:
                pc_pairs.append(pair)
                existing_pc.add(pair)

    partner_pairs: List[Tuple[str, str]] = [
        (str(pe.person1_id), str(pe.person2_id))
        for pe in PartnerRelationship.objects.filter(family_id=family_id)
    ]
    if extra_partner_edges:
        for p1_id, p2_id in extra_partner_edges:
            partner_pairs.append((str(p1_id), str(p2_id)))

    children_of: Dict[str, List[str]] = {pid: [] for pid in person_map}
    parents_of: Dict[str, List[str]] = {pid: [] for pid in person_map}
    in_degree: Dict[str, int] = {pid: 0 for pid in person_map}

    for p_id, c_id in pc_pairs:
        if p_id in person_map and c_id in person_map:
            children_of[p_id].append(c_id)
            parents_of[c_id].append(p_id)
            in_degree[c_id] += 1

    # 1. Longest path from DAG roots determines base generation tier
    gen: Dict[str, int] = {pid: (person_map[pid] if not parents_of[pid] and not children_of[pid] else 1) for pid in person_map}
    # Isolated nodes with seed levels > 1 keep their relative seed unless DAG pulls them
    queue = deque([pid for pid, deg in in_degree.items() if deg == 0])
    processed = 0

    while queue:
        curr = queue.popleft()
        processed += 1
        for child_id in children_of[curr]:
            if gen[child_id] < gen[curr] + 1:
                gen[child_id] = gen[curr] + 1
            in_degree[child_id] -= 1
            if in_degree[child_id] == 0:
                queue.append(child_id)

    # Collect partner, co-parent, and accepted unparented sibling claim pairs
    union_pairs: List[Tuple[str, str]] = []
    for p1_id, p2_id in partner_pairs:
        if p1_id in gen and p2_id in gen:
            union_pairs.append((p1_id, p2_id))
    for sc in RelationshipClaim.objects.filter(
        family_id=family_id,
        claim_kind=RelationshipClaim.ClaimKind.SIBLING_CLAIM,
        status=RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS,
    ):
        a_id, b_id = str(sc.person_a_id), str(sc.person_b_id)
        if a_id in gen and b_id in gen:
            union_pairs.append((a_id, b_id))
    for c_id, p_list in parents_of.items():
        if len(p_list) >= 2:
            for idx in range(len(p_list) - 1):
                union_pairs.append((p_list[idx], p_list[idx + 1]))

    def _propagate_down() -> None:
        if processed != len(person_map):
            return
        changed = True
        iterations = 0
        while changed and iterations < len(person_map):
            changed = False
            iterations += 1
            for p_id, c_id in pc_pairs:
                if p_id in gen and c_id in gen and gen[c_id] <= gen[p_id]:
                    gen[c_id] = gen[p_id] + 1
                    changed = True

    def _is_ancestor(maybe_anc: str, node: str) -> bool:
        seen = set()
        q = deque(parents_of.get(node, []))
        while q:
            curr = q.popleft()
            if curr == maybe_anc:
                return True
            if curr in seen:
                continue
            seen.add(curr)
            for nxt in parents_of.get(curr, []):
                if nxt not in seen:
                    q.append(nxt)
        return False

    # 2. Align partners & co-parents onto the higher partner/co-parent tier
    for _ in range(3):
        shifted = False
        for u_id, v_id in union_pairs:
            if gen[u_id] != gen[v_id] and not _is_ancestor(u_id, v_id) and not _is_ancestor(v_id, u_id):
                target = max(gen[u_id], gen[v_id])
                gen[u_id] = target
                gen[v_id] = target
                shifted = True
        if shifted:
            _propagate_down()
        else:
            break

    # 3. Pull parents up to meet lowered children
    for _ in range(len(person_map)):
        pulled = False
        for pid in list(person_map.keys()):
            ch = children_of.get(pid, [])
            if not ch:
                continue
            min_child_gen = min(gen[c] for c in ch)
            if gen[pid] < min_child_gen - 1:
                gen[pid] = min_child_gen - 1
                pulled = True
        if pulled:
            _propagate_down()
        else:
            break

    # Final partner alignment pass for standalone spouses of newly pulled parents
    for u_id, v_id in union_pairs:
        if gen[u_id] != gen[v_id] and not _is_ancestor(u_id, v_id) and not _is_ancestor(v_id, u_id):
            if not children_of.get(u_id) and not parents_of.get(u_id):
                gen[u_id] = gen[v_id]
            elif not children_of.get(v_id) and not parents_of.get(v_id):
                gen[v_id] = gen[u_id]
    _propagate_down()

    # Normalize connected graph so minimum generation starts at 1
    connected_ids = {
        pid for pid in person_map
        if children_of.get(pid) or parents_of.get(pid) or any(pid in pair for pair in union_pairs)
    }
    if connected_ids:
        min_conn = min(gen[pid] for pid in connected_ids)
        if min_conn != 1:
            offset = 1 - min_conn
            for pid in connected_ids:
                gen[pid] += offset
    else:
        min_gen = min(gen.values())
        if min_gen != 1:
            offset = 1 - min_gen
            for pid in gen:
                gen[pid] += offset

    return gen


def validate_seven_generation_limit(
    family_id,
    candidate_generation_level: Optional[int] = None,
    extra_person_ids: Optional[Iterable[str]] = None,
    extra_pc_edges: Optional[Iterable[Tuple[str, str]]] = None,
    extra_partner_edges: Optional[Iterable[Tuple[str, str]]] = None,
    replaced_pc_edge_ids: Optional[Iterable[Any]] = None,
) -> Dict[str, int]:
    """
    Enforces Ethiopian Sebat Tiwlid (ሰባት ትውልድ — up to 7 generations) per Family Workspace.
    Raises ValueError with an actionable explanation if the proposed operation would exceed 7 tiers.
    """
    if candidate_generation_level is not None and int(candidate_generation_level) > MAX_WORKSPACE_GENERATIONS:
        raise ValueError(
            f"KinKeep Family Workspaces support up to {MAX_WORKSPACE_GENERATIONS} generations (ሰባት ትውልድ / Sebat Tiwlid). "
            f"Generation {candidate_generation_level} exceeds the 7-generation workspace limit. "
            "Use Cross-Space Identity Linking to connect earlier ancestral branches."
        )

    existing_map = compute_family_generation_map(family_id)
    existing_max = max(existing_map.values(), default=0)

    simulated_map = compute_family_generation_map(
        family_id,
        extra_person_ids=extra_person_ids,
        extra_pc_edges=extra_pc_edges,
        extra_partner_edges=extra_partner_edges,
        replaced_pc_edge_ids=replaced_pc_edge_ids,
    )
    new_max = max(simulated_map.values(), default=0)

    if new_max > MAX_WORKSPACE_GENERATIONS and (new_max > existing_max or bool(extra_person_ids)):
        raise ValueError(
            f"KinKeep Family Workspaces are scoped to {MAX_WORKSPACE_GENERATIONS} generations (ሰባት ትውልድ / Sebat Tiwlid). "
            f"This change would expand the tree to {new_max} generations. "
            "To preserve deeper ancestry beyond 7 generations, connect a separate branch workspace via Cross-Space Identity Linking."
        )
    return simulated_map


def recompute_family_generations(family_id) -> None:
    """
    Recomputes topological generation_level tiers from recorded parent-child roots (starting at 1),
    aligning partners, co-parents, and asymmetric maternal/paternal ancestor branches cleanly
    while preserving gen[parent] < gen[child] for every recorded edge.
    """
    persons = list(Person.objects.filter(family_id=family_id))
    if not persons:
        return

    person_map: Dict[str, Person] = {str(p.id): p for p in persons}
    gen = compute_family_generation_map(family_id)

    to_update = []
    for pid, p in person_map.items():
        new_gen = gen.get(pid, p.generation_level or 1)
        if p.generation_level != new_gen:
            p.generation_level = new_gen
            to_update.append(p)
    if to_update:
        Person.objects.bulk_update(to_update, ['generation_level'])


def get_ancestors_with_depth(person_id, family_id) -> Dict[str, int]:
    """
    Returns a dictionary of ancestor_id -> minimum generation distance from person_id.
    person_id itself is at depth 0.
    """
    ancestors: Dict[str, int] = {str(person_id): 0}
    queue = deque([(str(person_id), 0)])

    while queue:
        curr_id, depth = queue.popleft()

        parent_ids = ParentChildRelationship.objects.filter(
            family_id=family_id, child_id=curr_id
        ).values_list('parent_id', flat=True)

        for pid in parent_ids:
            str_pid = str(pid)
            new_depth = depth + 1
            if str_pid not in ancestors or new_depth < ancestors[str_pid]:
                ancestors[str_pid] = new_depth
                queue.append((str_pid, new_depth))

    return ancestors


def _get_ancestor_paths(
    person_id: str,
    parents_by_child: Dict[str, List[Tuple[str, str]]],
) -> Tuple[Dict[str, int], Dict[str, List[List[Tuple[str, str, str]]]]]:
    """
    BFS from person_id upward along parent edges.
    Returns:
      - depths: ancestor_id -> min depth
      - paths: ancestor_id -> list of shortest edge paths [(child_id, parent_id, rel_type), ...]
    """
    depths: Dict[str, int] = {person_id: 0}
    paths: Dict[str, List[List[Tuple[str, str, str]]]] = {person_id: [[]]}
    queue = deque([person_id])

    while queue:
        curr = queue.popleft()
        curr_depth = depths[curr]
        for parent_id, rel_type in parents_by_child.get(curr, []):
            next_depth = curr_depth + 1
            new_edges = [p + [(curr, parent_id, rel_type)] for p in paths[curr]]
            if parent_id not in depths:
                depths[parent_id] = next_depth
                paths[parent_id] = new_edges
                queue.append(parent_id)
            elif depths[parent_id] == next_depth:
                # Track tied shortest paths to detect maternal vs paternal ambiguity cleanly
                for e in new_edges:
                    if len(paths[parent_id]) < 4:
                        paths[parent_id].append(e)

    return depths, paths


def _gender_child_word(person: Person, rel_type: str = 'BIOLOGICAL') -> str:
    base = 'son' if person.gender == Person.Gender.MALE else 'daughter' if person.gender == Person.Gender.FEMALE else 'child'
    if rel_type == ParentChildRelationship.RelationshipType.ADOPTIVE:
        return f"adopted {base}"
    if rel_type == ParentChildRelationship.RelationshipType.STEP:
        return f"step-{base}"
    if rel_type == ParentChildRelationship.RelationshipType.FOSTER:
        return f"foster {base}"
    return base


def _serialize_path_node(p: Person) -> Dict:
    return {
        "id": str(p.id),
        "full_name": p.full_name,
        "gender": p.gender,
        "is_living": p.is_living,
        "birth_year": p.birth_year or (p.birth_date.year if p.birth_date else None),
        "avatar_url": p.avatar_url,
    }


SIDE_LABELS = {
    'PATERNAL': 'Paternal Side',
    'MATERNAL': 'Maternal Side',
    'BOTH': 'Both Paternal & Maternal Sides',
    'UNDETERMINED': 'Cannot be determined',
}


def _side_label(side: Optional[str]) -> Optional[str]:
    return SIDE_LABELS.get(side) if side else None


def _ordinal_word(n: int) -> str:
    special = {1: 'First', 2: 'Second', 3: 'Third', 4: 'Fourth', 5: 'Fifth', 6: 'Sixth', 7: 'Seventh', 8: 'Eighth', 9: 'Ninth', 10: 'Tenth'}
    if n in special:
        return special[n]
    if 11 <= (n % 100) <= 13:
        return f"{n}th"
    suffix = {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')
    return f"{n}{suffix}"


def _great_prefix(count: int) -> str:
    if count <= 0:
        return ''
    if count == 1:
        return 'Great-'
    if count == 2:
        return 'Great-Great-'
    return f'{count}x-Great-'


def _removed_suffix(removed: int) -> str:
    if removed <= 0:
        return ''
    if removed == 1:
        return ' Once Removed'
    if removed == 2:
        return ' Twice Removed'
    return f' {removed} Times Removed'


def _determine_side(
    person_a_paths: List[List[Tuple[str, str, str]]],
    person_map: Dict[str, Person],
) -> Tuple[Optional[str], Optional[str]]:
    """
    Determines PATERNAL, MATERNAL, BOTH, or UNDETERMINED relative to person_a
    across all candidate ancestor paths.
    """
    genders = set()
    unknown_parents: List[str] = []
    for path in person_a_paths:
        if len(path) >= 2:
            first_parent_id = path[0][1]
            parent_obj = person_map.get(first_parent_id)
            if parent_obj and parent_obj.gender in (Person.Gender.MALE, Person.Gender.FEMALE):
                genders.add(parent_obj.gender)
            else:
                genders.add('UNKNOWN')
                if parent_obj:
                    unknown_parents.append(parent_obj.full_name)

    if not genders:
        return None, None
    if genders == {Person.Gender.MALE}:
        return 'PATERNAL', None
    if genders == {Person.Gender.FEMALE}:
        return 'MATERNAL', None
    if genders == {Person.Gender.MALE, Person.Gender.FEMALE}:
        return 'BOTH', None

    if Person.Gender.MALE in genders and Person.Gender.FEMALE in genders:
        return 'BOTH', "Some connecting parents also have unspecified gender."
    names = ", ".join(dict.fromkeys(unknown_parents))
    note = (
        f"Parent ({names}) does not have a male/female gender recorded, so paternal or maternal side cannot be determined."
        if names
        else "Parent gender is unspecified, so paternal or maternal side cannot be determined."
    )
    return 'UNDETERMINED', note


def _build_lca_explanation(
    person_a: Person,
    person_b: Person,
    lca: Person,
    path_a: List[Tuple[str, str, str]],
    path_b: List[Tuple[str, str, str]],
    person_map: Dict[str, Person],
    conclusion_phrase: str,
    shared_parents_for_siblings: List[Person] = None,
) -> Tuple[List[Dict], List[Dict], List[str]]:
    """Builds ordered visual path nodes, structured steps, and natural-language sentences."""
    steps: List[Dict] = []
    sentences: List[str] = []

    if len(path_a) == 1 and len(path_b) == 1 and shared_parents_for_siblings:
        parent_names = " and ".join(p.full_name for p in shared_parents_for_siblings)
        noun = "parent" if len(shared_parents_for_siblings) == 1 else "parents"
        sentences.append(
            f"{person_a.full_name} and {person_b.full_name} share the same {noun} ({parent_names})."
        )
        steps.append({
            "from_id": str(person_a.id),
            "from_name": person_a.full_name,
            "to_id": str(lca.id),
            "to_name": lca.full_name,
            "edge_type": "CHILD_OF",
            "relationship_type": path_a[0][2],
            "sentence": f"{person_a.full_name} is the {_gender_child_word(person_a, path_a[0][2])} of {lca.full_name}.",
        })
        steps.append({
            "from_id": str(lca.id),
            "from_name": lca.full_name,
            "to_id": str(person_b.id),
            "to_name": person_b.full_name,
            "edge_type": "PARENT_OF",
            "relationship_type": path_b[0][2],
            "sentence": f"{person_b.full_name} is the {_gender_child_word(person_b, path_b[0][2])} of {lca.full_name}.",
        })
        ordered_nodes = [_serialize_path_node(person_a), _serialize_path_node(lca), _serialize_path_node(person_b)]
        sentences.append(f"Therefore, {conclusion_phrase}")
        return ordered_nodes, steps, sentences

    ordered_ids: List[str] = [str(person_a.id)]
    for child_id, parent_id, rel_type in path_a:
        child_p = person_map[child_id]
        parent_p = person_map[parent_id]
        sent = f"{child_p.full_name} is the {_gender_child_word(child_p, rel_type)} of {parent_p.full_name}."
        sentences.append(sent)
        steps.append({
            "from_id": child_id,
            "from_name": child_p.full_name,
            "to_id": parent_id,
            "to_name": parent_p.full_name,
            "edge_type": "CHILD_OF",
            "relationship_type": rel_type,
            "sentence": sent,
        })
        ordered_ids.append(parent_id)

    for child_id, parent_id, rel_type in reversed(path_b):
        child_p = person_map[child_id]
        parent_p = person_map[parent_id]
        # When branching at LCA (e.g., uncle/aunt), also clarify sibling relationship cleanly
        if parent_id == str(lca.id) and len(path_a) >= 2:
            bridge_parent_id = path_a[-1][0]
            bridge_p = person_map[bridge_parent_id]
            sent = f"{child_p.full_name} and {bridge_p.full_name} share parent {parent_p.full_name}."
        else:
            sent = f"{child_p.full_name} is the {_gender_child_word(child_p, rel_type)} of {parent_p.full_name}."
        sentences.append(sent)
        steps.append({
            "from_id": parent_id,
            "from_name": parent_p.full_name,
            "to_id": child_id,
            "to_name": child_p.full_name,
            "edge_type": "PARENT_OF",
            "relationship_type": rel_type,
            "sentence": sent,
        })
        ordered_ids.append(child_id)

    sentences.append(f"Therefore, {conclusion_phrase}")
    ordered_nodes = [_serialize_path_node(person_map[pid]) for pid in ordered_ids if pid in person_map]
    return ordered_nodes, steps, sentences


def _find_partner_bridge_relationship(
    person_a: Person,
    person_b: Person,
    person_map: Dict[str, Person],
    pc_edges: List[ParentChildRelationship],
    partner_edges: List[PartnerRelationship],
) -> Optional[Dict]:
    """
    Handles valid family relationships that pass through a PartnerRelationship edge
    (e.g., step-parents, step-siblings, in-laws, aunt/uncle by marriage, cousin's spouse)
    across up to 6 hops.
    """
    adj: Dict[str, List[Tuple[str, str, str]]] = {pid: [] for pid in person_map}
    for e in pc_edges:
        pid, cid = str(e.parent_id), str(e.child_id)
        adj[cid].append((pid, 'PARENT', e.relationship_type))
        adj[pid].append((cid, 'CHILD', e.relationship_type))
    for pe in partner_edges:
        p1, p2 = str(pe.person1_id), str(pe.person2_id)
        adj[p1].append((p2, 'SPOUSE', pe.relationship_type))
        adj[p2].append((p1, 'SPOUSE', pe.relationship_type))

    start, target = str(person_a.id), str(person_b.id)
    queue = deque([(start, [])])
    visited = {start}
    found_path: Optional[List[Tuple[str, str, str, str]]] = None  # (from, to, kind, rel_type)

    while queue:
        curr, path = queue.popleft()
        if len(path) >= 6:
            continue
        for nxt, kind, rtype in adj.get(curr, []):
            if nxt in visited:
                continue
            new_path = path + [(curr, nxt, kind, rtype)]
            if nxt == target:
                found_path = new_path
                break
            visited.add(nxt)
            queue.append((nxt, new_path))
        if found_path:
            break

    if not found_path:
        return None

    sig = tuple(step[2] for step in found_path)
    b_gender = person_b.gender
    is_m = b_gender == Person.Gender.MALE
    is_f = b_gender == Person.Gender.FEMALE

    code = "EXTENDED_BY_MARRIAGE"
    en = "Relative by Marriage"
    am = "በጋብቻ ዘመድ"
    detailed = "Relative by Marriage"
    side = None

    def _side_from_first_parent() -> Optional[str]:
        if found_path and found_path[0][2] == 'PARENT':
            fp = person_map.get(found_path[0][1])
            if fp and fp.gender == Person.Gender.MALE:
                return 'PATERNAL'
            if fp and fp.gender == Person.Gender.FEMALE:
                return 'MATERNAL'
            return 'UNDETERMINED'
        return None

    if sig == ('PARENT', 'SPOUSE'):
        code = "STEP_PARENT"
        en = "Stepfather" if is_m else "Stepmother" if is_f else "Step-Parent"
        am = "የእንጀራ አባት" if is_m else "የእንጀራ እናት" if is_f else "የእንጀራ ወላጅ"
        detailed = en
        side = _side_from_first_parent()
    elif sig == ('SPOUSE', 'CHILD'):
        code = "STEP_CHILD"
        en = "Stepson" if is_m else "Stepdaughter" if is_f else "Stepchild"
        am = "የትዳር አጋር ልጅ"
        detailed = en
    elif sig == ('PARENT', 'SPOUSE', 'CHILD'):
        code = "STEP_SIBLING"
        en = "Stepbrother" if is_m else "Stepsister" if is_f else "Step-Sibling"
        am = "የእንጀራ ወንድም" if is_m else "የእንጀራ እህት" if is_f else "የእንጀራ ወንድም/እህት"
        detailed = en
    elif sig == ('SPOUSE', 'PARENT'):
        code = "IN_LAW"
        en = "Father-in-law" if is_m else "Mother-in-law" if is_f else "Parent-in-law"
        am = "አማት"
        detailed = en
    elif sig == ('CHILD', 'SPOUSE'):
        code = "IN_LAW"
        en = "Son-in-law" if is_m else "Daughter-in-law" if is_f else "Child-in-law"
        am = "አማች"
        detailed = en
    elif sig == ('PARENT', 'PARENT', 'SPOUSE'):
        code = "STEP_GRANDPARENT"
        en = "Step-Grandfather" if is_m else "Step-Grandmother" if is_f else "Step-Grandparent"
        am = "አያት (በጋብቻ)"
        side = _side_from_first_parent()
        side_prefix = "Paternal " if side == 'PATERNAL' else "Maternal " if side == 'MATERNAL' else ""
        detailed = f"{side_prefix}{en}"
    elif sig in (('PARENT', 'CHILD', 'SPOUSE'), ('SPOUSE', 'PARENT', 'CHILD')):
        code = "IN_LAW"
        en = "Brother-in-law" if is_m else "Sister-in-law" if is_f else "Sibling-in-law"
        am = "አማች"
        detailed = en
    elif sig == ('PARENT', 'PARENT', 'CHILD', 'SPOUSE'):
        code = "UNCLE_AUNT_BY_MARRIAGE"
        en = "Uncle by Marriage" if is_m else "Aunt by Marriage" if is_f else "Uncle/Aunt by Marriage"
        am = "አጎት (በጋብቻ)" if is_m else "አክስት (በጋብቻ)" if is_f else "አጎት/አክስት (በጋብቻ)"
        side = _side_from_first_parent()
        side_prefix = "Paternal " if side == 'PATERNAL' else "Maternal " if side == 'MATERNAL' else ""
        detailed = f"{side_prefix}{en}"
    elif sig == ('SPOUSE', 'PARENT', 'PARENT'):
        code = "IN_LAW"
        en = "Spouse's Grandfather" if is_m else "Spouse's Grandmother" if is_f else "Spouse's Grandparent"
        am = "የትዳር አጋር አያት"
        detailed = en
    elif sig == ('CHILD', 'CHILD', 'SPOUSE'):
        code = "IN_LAW"
        en = "Grandson-in-law" if is_m else "Granddaughter-in-law" if is_f else "Grandchild's Spouse"
        am = "የልጅ ልጅ ትዳር አጋር"
        detailed = en
    elif sig == ('PARENT', 'PARENT', 'PARENT', 'CHILD', 'SPOUSE'):
        code = "GREAT_UNCLE_AUNT_BY_MARRIAGE"
        en = "Great-Uncle by Marriage" if is_m else "Great-Aunt by Marriage" if is_f else "Great-Uncle/Aunt by Marriage"
        am = "ታላቅ አጎት/አክስት (በጋብቻ)"
        side = _side_from_first_parent()
        side_prefix = "Paternal " if side == 'PATERNAL' else "Maternal " if side == 'MATERNAL' else ""
        detailed = f"{side_prefix}{en}"
    elif sig == ('PARENT', 'CHILD', 'CHILD', 'SPOUSE'):
        code = "IN_LAW"
        en = "Niece's Husband" if is_m else "Nephew's Wife" if is_f else "Niece/Nephew's Spouse"
        am = "የወንድም/እህት ልጅ ትዳር አጋር"
        side = _side_from_first_parent()
        detailed = en
    elif sig == ('PARENT', 'PARENT', 'CHILD', 'CHILD', 'SPOUSE'):
        code = "IN_LAW"
        en = "Cousin's Husband" if is_m else "Cousin's Wife" if is_f else "Cousin's Spouse"
        am = "የአጎት/አክስት ልጅ ትዳር አጋር"
        side = _side_from_first_parent()
        detailed = en
    elif sig == ('SPOUSE', 'PARENT', 'CHILD', 'SPOUSE'):
        code = "IN_LAW"
        en = "Spouse's Sibling's Spouse"
        am = "የትዳር አጋር ወንድም/እህት ትዳር አጋር"
        detailed = en
    elif sig == ('CHILD', 'SPOUSE', 'PARENT'):
        code = "IN_LAW"
        en = "Co-Parent-in-Law"
        am = "አማች"
        detailed = en
    elif sig == ('PARENT', 'CHILD', 'SPOUSE', 'PARENT'):
        code = "IN_LAW"
        en = "Sibling's Parent-in-Law"
        am = "የወንድም/እህት አማት"
        side = _side_from_first_parent()
        detailed = en
    elif sig[0] == 'PARENT':
        side = _side_from_first_parent()

    nodes = [_serialize_path_node(person_a)]
    steps = []
    sentences = []
    for frm, to, kind, rtype in found_path:
        fp, tp = person_map[frm], person_map[to]
        nodes.append(_serialize_path_node(tp))
        if kind == 'PARENT':
            s = f"{fp.full_name} is the {_gender_child_word(fp, rtype)} of {tp.full_name}."
        elif kind == 'CHILD':
            s = f"{tp.full_name} is the {_gender_child_word(tp, rtype)} of {fp.full_name}."
        else:
            s = f"{tp.full_name} is the spouse/partner of {fp.full_name}."
        sentences.append(s)
        steps.append({
            "from_id": frm,
            "from_name": fp.full_name,
            "to_id": to,
            "to_name": tp.full_name,
            "edge_type": kind,
            "relationship_type": rtype,
            "sentence": s,
        })

    conclusion = f"{person_b.full_name} is {person_a.full_name}'s {detailed.lower()}."
    sentences.append(f"Therefore, {conclusion}")

    return {
        "relationship_code": code,
        "relationship_en": en,
        "detailed_title": detailed,
        "relationship_am": am,
        "side": side,
        "side_label": _side_label(side),
        "degree": len(found_path),
        "common_ancestor": None,
        "description": conclusion,
        "summary": conclusion,
        "path_nodes": nodes,
        "path_steps": steps,
        "explanation_sentences": sentences,
        "is_ambiguous": False,
        "ambiguity_notes": [],
        "alternative_paths": [],
    }


def _find_claim_assisted_relationship(
    person_a: Person,
    person_b: Person,
    person_map: Dict[str, Person],
    pc_edges: List[ParentChildRelationship],
    partner_edges: List[PartnerRelationship],
    family_id,
) -> Optional[Dict]:
    """
    Computes relationship paths that traverse accepted incomplete-parent sibling/extended claims
    (status=ACCEPTED_UNCONFIRMED_PARENTS) combined with confirmed parent-child/partner edges.
    Always flags parentage as unconfirmed so missing parent uncertainty is preserved honestly.
    """
    claims = list(
        RelationshipClaim.objects.filter(
            family_id=family_id,
            status=RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS,
        )
    )
    if not claims:
        return None

    # Direct extended claim check (for e.g. aunt/uncle/grandparent/cousin claimed when parents unknown)
    start, target = str(person_a.id), str(person_b.id)
    for cl in claims:
        if cl.claim_kind == RelationshipClaim.ClaimKind.EXTENDED_CLAIM:
            is_forward = str(cl.person_b_id) == start and str(cl.person_a_id) == target
            is_reverse = str(cl.person_a_id) == start and str(cl.person_b_id) == target
            if is_forward or is_reverse:
                raw_label = (cl.relationship_label or "RELATIVE").upper()
                b_m = person_b.gender == Person.Gender.MALE
                b_f = person_b.gender == Person.Gender.FEMALE
                meta = cl.metadata or {}
                claim_side = meta.get("side") if meta.get("side") in ("PATERNAL", "MATERNAL") else "UNDETERMINED"

                # Convention when created: person_a holds `relationship_label` relative to person_b
                # (e.g., person_a is UNCLE of person_b => from person_b to person_a is UNCLE, inverse is NEPHEW/NIECE)
                role_key = raw_label if is_forward else {
                    "UNCLE": "NIECE_NEPHEW",
                    "AUNT": "NIECE_NEPHEW",
                    "NIECE": "UNCLE_AUNT",
                    "NEPHEW": "UNCLE_AUNT",
                    "NIECE_NEPHEW": "UNCLE_AUNT",
                    "UNCLE_AUNT": "NIECE_NEPHEW",
                    "GRANDPARENT": "GRANDCHILD",
                    "GRANDFATHER": "GRANDCHILD",
                    "GRANDMOTHER": "GRANDCHILD",
                    "GRANDCHILD": "GRANDPARENT",
                    "GRANDSON": "GRANDPARENT",
                    "GRANDDAUGHTER": "GRANDPARENT",
                    "COUSIN": "COUSIN",
                }.get(raw_label, raw_label)

                if role_key in ("UNCLE", "AUNT", "UNCLE_AUNT"):
                    en = "Uncle" if (b_m or role_key == "UNCLE") else "Aunt" if (b_f or role_key == "AUNT") else "Uncle/Aunt"
                    am = "አጎት" if (b_m or role_key == "UNCLE") else "አክስት" if (b_f or role_key == "AUNT") else "አጎት/አክስት"
                elif role_key in ("NEPHEW", "NIECE", "NIECE_NEPHEW"):
                    en = "Nephew" if (b_m or role_key == "NEPHEW") else "Niece" if (b_f or role_key == "NIECE") else "Nephew/Niece"
                    am = "የወንድም/እህት ልጅ"
                elif role_key in ("GRANDPARENT", "GRANDFATHER", "GRANDMOTHER"):
                    en = "Grandfather" if (b_m or role_key == "GRANDFATHER") else "Grandmother" if (b_f or role_key == "GRANDMOTHER") else "Grandparent"
                    am = "ወንድ አያት" if (b_m or role_key == "GRANDFATHER") else "ሴት አያት" if (b_f or role_key == "GRANDMOTHER") else "አያት"
                elif role_key in ("GRANDCHILD", "GRANDSON", "GRANDDAUGHTER"):
                    en = "Grandson" if (b_m or role_key == "GRANDSON") else "Granddaughter" if (b_f or role_key == "GRANDDAUGHTER") else "Grandchild"
                    am = "የልጅ ልጅ"
                elif role_key == "COUSIN":
                    en = "Cousin"
                    am = "የአጎት/የአክስት ልጅ"
                else:
                    en = role_key.replace("_", " ").title()
                    am = "የተመዘገበ ዝምድና"

                side_prefix = "Paternal " if claim_side == "PATERNAL" else "Maternal " if claim_side == "MATERNAL" else ""
                detailed = f"{side_prefix}{en} (Parentage Unconfirmed)"
                sent = (
                    f"{person_b.full_name} is recorded as {person_a.full_name}'s {en.lower()} "
                    "while intermediate parent links are still incomplete."
                )
                return {
                    "relationship_code": "EXTENDED_CLAIM",
                    "relationship_en": detailed,
                    "detailed_title": detailed,
                    "relationship_am": f"{am} (ወላጆች ገና አልተሟሉም)",
                    "side": claim_side,
                    "side_label": _side_label(claim_side),
                    "degree": 2,
                    "common_ancestor": None,
                    "description": sent,
                    "summary": sent,
                    "path_nodes": [_serialize_path_node(person_a), _serialize_path_node(person_b)],
                    "path_steps": [{
                        "from_id": start,
                        "from_name": person_a.full_name,
                        "to_id": target,
                        "to_name": person_b.full_name,
                        "edge_type": "CLAIM",
                        "relationship_type": cl.claim_kind,
                        "sentence": sent,
                    }],
                    "explanation_sentences": [sent],
                    "is_ambiguous": True,
                    "ambiguity_notes": [
                        "This relationship is based on an accepted relative claim; intermediate parent-child links are not yet recorded."
                    ],
                    "alternative_paths": [],
                }

    adj: Dict[str, List[Tuple[str, str, str]]] = {pid: [] for pid in person_map}
    for e in pc_edges:
        pid, cid = str(e.parent_id), str(e.child_id)
        if pid in adj and cid in adj:
            adj[cid].append((pid, 'PARENT', e.relationship_type))
            adj[pid].append((cid, 'CHILD', e.relationship_type))
    for pe in partner_edges:
        p1, p2 = str(pe.person1_id), str(pe.person2_id)
        if p1 in adj and p2 in adj:
            adj[p1].append((p2, 'SPOUSE', pe.relationship_type))
            adj[p2].append((p1, 'SPOUSE', pe.relationship_type))
    for cl in claims:
        if cl.claim_kind == RelationshipClaim.ClaimKind.SIBLING_CLAIM:
            a_id, b_id = str(cl.person_a_id), str(cl.person_b_id)
            if a_id in adj and b_id in adj:
                adj[a_id].append((b_id, 'SIBLING_CLAIM', cl.relationship_label or 'SIBLING'))
                adj[b_id].append((a_id, 'SIBLING_CLAIM', cl.relationship_label or 'SIBLING'))

    queue = deque([(start, [])])
    visited = {start}
    found_path: Optional[List[Tuple[str, str, str, str]]] = None

    while queue:
        curr, path = queue.popleft()
        if len(path) >= 5:
            continue
        for nxt, kind, rtype in adj.get(curr, []):
            if nxt in visited:
                continue
            new_path = path + [(curr, nxt, kind, rtype)]
            if nxt == target:
                found_path = new_path
                break
            visited.add(nxt)
            queue.append((nxt, new_path))
        if found_path:
            break

    if not found_path or not any(step[2] == 'SIBLING_CLAIM' for step in found_path):
        return None

    sig = tuple(step[2] for step in found_path)
    is_m = person_b.gender == Person.Gender.MALE
    is_f = person_b.gender == Person.Gender.FEMALE

    code = "CLAIM_RELATIVE"
    en = "Relative (Parentage Unconfirmed)"
    am = "ዘመድ (ወላጆች ገና አልተመዘገቡም)"
    side: Optional[str] = "UNDETERMINED"

    if sig == ('SIBLING_CLAIM',):
        code = "SIBLING_CLAIM"
        en = "Brother" if is_m else "Sister" if is_f else "Sibling"
        am = "ወንድም" if is_m else "እህት" if is_f else "ወንድም/እህት"
    elif sig == ('SIBLING_CLAIM', 'CHILD'):
        code = "NIECE_NEPHEW_CLAIM"
        en = "Nephew" if is_m else "Niece" if is_f else "Sibling's Child"
        am = "የወንድም/እህት ልጅ"
        side = None
    elif sig == ('PARENT', 'SIBLING_CLAIM'):
        code = "UNCLE_AUNT_CLAIM"
        en = "Uncle" if is_m else "Aunt" if is_f else "Uncle/Aunt"
        am = "አጎት" if is_m else "አክስት" if is_f else "አጎት/አክስት"
        first_p = person_map.get(found_path[0][1])
        side = (
            'PATERNAL' if first_p and first_p.gender == Person.Gender.MALE
            else 'MATERNAL' if first_p and first_p.gender == Person.Gender.FEMALE
            else 'UNDETERMINED'
        )
    elif sig == ('PARENT', 'SIBLING_CLAIM', 'CHILD'):
        code = "FIRST_COUSIN_CLAIM"
        en = "First Cousin"
        am = "የአጎት/አክስት ልጅ"
        first_p = person_map.get(found_path[0][1])
        side = (
            'PATERNAL' if first_p and first_p.gender == Person.Gender.MALE
            else 'MATERNAL' if first_p and first_p.gender == Person.Gender.FEMALE
            else 'UNDETERMINED'
        )
    elif sig == ('PARENT', 'SIBLING_CLAIM', 'SPOUSE'):
        code = "UNCLE_AUNT_BY_MARRIAGE_CLAIM"
        en = "Uncle by Marriage" if is_m else "Aunt by Marriage" if is_f else "Uncle/Aunt by Marriage"
        am = "አጎት/አክስት (በጋብቻ)"
        first_p = person_map.get(found_path[0][1])
        side = (
            'PATERNAL' if first_p and first_p.gender == Person.Gender.MALE
            else 'MATERNAL' if first_p and first_p.gender == Person.Gender.FEMALE
            else 'UNDETERMINED'
        )

    side_prefix = "Paternal " if side == "PATERNAL" else "Maternal " if side == "MATERNAL" else ""
    detailed = f"{side_prefix}{en} (Parents Not Yet Recorded)" if code != "SIBLING_CLAIM" else f"{en} (Parents Not Yet Recorded)"

    nodes = [_serialize_path_node(person_a)]
    steps = []
    sentences = []
    for frm, to, kind, rtype in found_path:
        fp, tp = person_map[frm], person_map[to]
        nodes.append(_serialize_path_node(tp))
        if kind == 'PARENT':
            s = f"{fp.full_name} is the {_gender_child_word(fp, rtype)} of {tp.full_name}."
        elif kind == 'CHILD':
            s = f"{tp.full_name} is the {_gender_child_word(tp, rtype)} of {fp.full_name}."
        elif kind == 'SPOUSE':
            s = f"{tp.full_name} is the spouse/partner of {fp.full_name}."
        else:
            s = f"{fp.full_name} and {tp.full_name} have a recorded sibling claim (shared parents not yet recorded)."
        sentences.append(s)
        steps.append({
            "from_id": frm,
            "from_name": fp.full_name,
            "to_id": to,
            "to_name": tp.full_name,
            "edge_type": kind,
            "relationship_type": rtype,
            "sentence": s,
        })

    conclusion = f"{person_b.full_name} is {person_a.full_name}'s {detailed.lower()}."
    sentences.append(f"Therefore, {conclusion}")

    return {
        "relationship_code": code,
        "relationship_en": en,
        "detailed_title": detailed,
        "relationship_am": am,
        "side": side,
        "side_label": _side_label(side),
        "degree": len(found_path),
        "common_ancestor": None,
        "description": conclusion,
        "summary": conclusion,
        "path_nodes": nodes,
        "path_steps": steps,
        "explanation_sentences": sentences,
        "is_ambiguous": True,
        "ambiguity_notes": [
            "This path includes a sibling claim recorded before shared parents were added. "
            "Record the shared Father and/or Mother later to confirm full vs. half-sibling parentage."
        ],
        "alternative_paths": [],
    }


def _classify_lca_relationship(
    d_a: int,
    d_b: int,
    person_a: Person,
    person_b: Person,
    best_path_a: List[Tuple[str, str, str]],
    best_path_b: List[Tuple[str, str, str]],
    parents_by_child: Dict[str, List[Tuple[str, str]]],
    person_map: Dict[str, Person],
    side: Optional[str],
) -> Tuple[str, str, str, str, Optional[str], List[Person], List[str]]:
    """
    Classifies any (d_a, d_b) LCA relationship dynamically across unlimited generations.
    Returns (code, en, detailed, am, effective_side, shared_parents_list, extra_notes).
    """
    b_gender = person_b.gender
    is_male = b_gender == Person.Gender.MALE
    is_female = b_gender == Person.Gender.FEMALE
    side_prefix = "Paternal " if side == "PATERNAL" else "Maternal " if side == "MATERNAL" else ""
    shared_parents_list: List[Person] = []
    extra_notes: List[str] = []
    effective_side = side

    if d_a == 1 and d_b == 0:
        rel_type = best_path_a[0][2]
        if rel_type == ParentChildRelationship.RelationshipType.ADOPTIVE:
            en = "Adoptive Father" if is_male else "Adoptive Mother" if is_female else "Adoptive Parent"
            am = "የጉዲፈቻ አባት" if is_male else "የጉዲፈቻ እናት" if is_female else "የጉዲፈቻ ወላጅ"
        elif rel_type == ParentChildRelationship.RelationshipType.STEP:
            en = "Stepfather" if is_male else "Stepmother" if is_female else "Step-Parent"
            am = "የእንጀራ አባት" if is_male else "የእንጀራ እናት" if is_female else "የእንጀራ ወላጅ"
        elif rel_type == ParentChildRelationship.RelationshipType.FOSTER:
            en = "Foster Father" if is_male else "Foster Mother" if is_female else "Foster Parent"
            am = "አሳዳጊ አባት" if is_male else "አሳዳጊ እናት" if is_female else "አሳዳጊ ወላጅ"
        else:
            en = "Father" if is_male else "Mother" if is_female else "Parent"
            am = "አባት" if is_male else "እናት" if is_female else "ወላጅ"
        return "PARENT", en, en, am, None, shared_parents_list, extra_notes

    if d_a == 0 and d_b == 1:
        rel_type = best_path_b[0][2]
        if rel_type == ParentChildRelationship.RelationshipType.ADOPTIVE:
            en = "Adopted Son" if is_male else "Adopted Daughter" if is_female else "Adopted Child"
            am = "የጉዲፈቻ ልጅ"
        elif rel_type == ParentChildRelationship.RelationshipType.STEP:
            en = "Stepson" if is_male else "Stepdaughter" if is_female else "Stepchild"
            am = "የእንጀራ ልጅ"
        elif rel_type == ParentChildRelationship.RelationshipType.FOSTER:
            en = "Foster Son" if is_male else "Foster Daughter" if is_female else "Foster Child"
            am = "አሳዳጊ ልጅ"
        else:
            en = "Son" if is_male else "Daughter" if is_female else "Child"
            am = "ወንድ ልጅ" if is_male else "ሴት ልጅ" if is_female else "ልጅ"
        return "CHILD", en, en, am, None, shared_parents_list, extra_notes

    if d_a >= 2 and d_b == 0:
        base_en = "Grandfather" if is_male else "Grandmother" if is_female else "Grandparent"
        en = f"{_great_prefix(d_a - 2)}{base_en}"
        if d_a == 2:
            code = "GRANDPARENT"
            am = "አያት (ወንድ)" if is_male else "አያት (ሴት)" if is_female else "አያት"
        elif d_a == 3:
            code = "GREAT_GRANDPARENT"
            am = "ቅድመ አያት"
        elif d_a == 4:
            code = "GREAT_GREAT_GRANDPARENT"
            am = "ቅድመ ቅድመ አያት"
        else:
            code = "ANCESTOR"
            am = f"ቅድመ አያት ({d_a}ኛ ትውልድ)"
        detailed = f"{side_prefix}{en}" if side_prefix else en
        return code, en, detailed, am, effective_side, shared_parents_list, extra_notes

    if d_a == 0 and d_b >= 2:
        base_en = "Grandson" if is_male else "Granddaughter" if is_female else "Grandchild"
        en = f"{_great_prefix(d_b - 2)}{base_en}"
        if d_b == 2:
            code = "GRANDCHILD"
            am = "የልጅ ልጅ (ወንድ)" if is_male else "የልጅ ልጅ (ሴት)" if is_female else "የልጅ ልጅ"
        elif d_b == 3:
            code = "GREAT_GRANDCHILD"
            am = "የቅድመ አያት ልጅ"
        elif d_b == 4:
            code = "GREAT_GREAT_GRANDCHILD"
            am = "የቅድመ ቅድመ አያት ልጅ"
        else:
            code = "DESCENDANT"
            am = f"የልጅ ዘር ({d_b}ኛ ትውልድ)"
        return code, en, en, am, None, shared_parents_list, extra_notes

    if d_a == 1 and d_b == 1:
        p_edges_a = parents_by_child.get(str(person_a.id), [])
        p_edges_b = parents_by_child.get(str(person_b.id), [])
        parent_ids_a = {pid for pid, _ in p_edges_a}
        parent_ids_b = {pid for pid, _ in p_edges_b}
        shared_ids = sorted(parent_ids_a.intersection(parent_ids_b))
        shared_parents_list = [person_map[sid] for sid in shared_ids if sid in person_map]

        any_step = any(rt == ParentChildRelationship.RelationshipType.STEP for pid, rt in p_edges_a + p_edges_b if pid in shared_ids)
        any_adopt = any(rt == ParentChildRelationship.RelationshipType.ADOPTIVE for pid, rt in p_edges_a + p_edges_b if pid in shared_ids)
        non_shared_a = parent_ids_a - set(shared_ids)
        non_shared_b = parent_ids_b - set(shared_ids)

        if any_step:
            en = "Stepbrother" if is_male else "Stepsister" if is_female else "Step-Sibling"
            am = "የእንጀራ ወንድም" if is_male else "የእንጀራ እህት" if is_female else "የእንጀራ ወንድም/እህት"
            code = "STEP_SIBLING"
            effective_side = None
        elif any_adopt:
            en = "Adoptive Brother" if is_male else "Adoptive Sister" if is_female else "Adoptive Sibling"
            am = "የጉዲፈቻ ወንድም" if is_male else "የጉዲፈቻ እህት" if is_female else "የጉዲፈቻ ወንድም/እህት"
            code = "ADOPTIVE_SIBLING"
            effective_side = None
        elif len(shared_ids) == 1 and non_shared_a and non_shared_b:
            en = "Half-Brother" if is_male else "Half-Sister" if is_female else "Half-Sibling"
            am = "የግማሽ ወንድም" if is_male else "የግማሽ እህት" if is_female else "የግማሽ ወንድም/እህት"
            code = "HALF_SIBLING"
            sp = shared_parents_list[0] if shared_parents_list else None
            if sp and sp.gender == Person.Gender.MALE:
                effective_side = 'PATERNAL'
            elif sp and sp.gender == Person.Gender.FEMALE:
                effective_side = 'MATERNAL'
            else:
                effective_side = 'UNDETERMINED'
        else:
            en = "Brother" if is_male else "Sister" if is_female else "Sibling"
            am = "ወንድም" if is_male else "እህት" if is_female else "የስጋ ዘመድ"
            code = "SIBLING"
            if len(shared_ids) >= 2:
                effective_side = 'BOTH'
            elif len(shared_ids) == 1:
                sp = shared_parents_list[0] if shared_parents_list else None
                effective_side = (
                    'PATERNAL' if sp and sp.gender == Person.Gender.MALE
                    else 'MATERNAL' if sp and sp.gender == Person.Gender.FEMALE
                    else 'UNDETERMINED'
                )
                extra_notes.append(
                    "Only one shared parent is recorded for both siblings. If an unrecorded second parent differs, this relationship is a half-sibling."
                )
        return code, en, en, am, effective_side, shared_parents_list, extra_notes

    if d_a >= 2 and d_b == 1:
        base_en = "Uncle" if is_male else "Aunt" if is_female else "Uncle/Aunt"
        en = f"{_great_prefix(d_a - 2)}{base_en}"
        code = "UNCLE_AUNT" if d_a == 2 else "GREAT_UNCLE_AUNT"
        if d_a == 2:
            am = "አጎት" if is_male else "አክስት" if is_female else "አጎት/አክስት"
        else:
            am = "ታላቅ አጎት" if is_male else "ታላቅ አክስት" if is_female else "ታላቅ አጎት/አክስት"
        detailed = f"{side_prefix}{en}" if side_prefix else en
        return code, en, detailed, am, effective_side, shared_parents_list, extra_notes

    if d_a == 1 and d_b >= 2:
        base_en = "Nephew" if is_male else "Niece" if is_female else "Sibling's Child"
        en = f"{_great_prefix(d_b - 2)}{base_en}"
        code = "NIECE_NEPHEW" if d_b == 2 else "GREAT_NIECE_NEPHEW"
        am = (
            ("የወንድም/እህት ልጅ (ወንድ)" if is_male else "የወንድም/እህት ልጅ (ሴት)" if is_female else "የወንድም/እህት ልጅ")
            if d_b == 2
            else "የወንድም/እህት የልጅ ልጅ"
        )
        return code, en, en, am, None, shared_parents_list, extra_notes

    # General Cousins across unlimited generations (d_a >= 2 and d_b >= 2)
    cousin_degree = min(d_a, d_b) - 1
    removed = abs(d_a - d_b)
    en = f"{_ordinal_word(cousin_degree)} Cousin{_removed_suffix(removed)}"
    if d_a == 2 and d_b == 2:
        code = "FIRST_COUSIN"
        am = "የአጎት/አክስት ልጅ"
    elif d_a == 3 and d_b == 3:
        code = "SECOND_COUSIN"
        am = "ሁለተኛ ደረጃ የአጎት/አክስት ልጅ"
    elif (d_a == 2 and d_b == 3) or (d_a == 3 and d_b == 2):
        code = "COUSIN_ONCE_REMOVED"
        am = "የመጀመሪያ ደረጃ ዘመድ ልጅ"
    else:
        code = "EXTENDED_COUSIN"
        am = f"የሩቅ የአጎት/አክስት ልጅ ({cousin_degree}ኛ ደረጃ)"
    detailed = f"{side_prefix}{en}" if side_prefix else en
    return code, en, detailed, am, effective_side, shared_parents_list, extra_notes


def calculate_kinship(person_a: Person, person_b: Person) -> Dict:
    """
    Computes exact kinship relation between person_a and person_b from approved graph relationships.
    Supports unlimited generations, paternal/maternal/both/undetermined sides, partner/marriage bridges,
    and explicitly reports multiple relationship paths or missing-parent ambiguities.
    """
    if person_a.family_id != person_b.family_id:
        return {
            "relationship_code": "CROSS_FAMILY",
            "relationship_en": "Different Families",
            "detailed_title": "Different Families",
            "relationship_am": "የተለያየ ቤተሰብ",
            "side": None,
            "side_label": None,
            "degree": -1,
            "description": "Persons belong to different workspaces.",
            "summary": "Persons belong to different workspaces.",
            "path_nodes": [],
            "path_steps": [],
            "explanation_sentences": [],
            "is_ambiguous": False,
            "ambiguity_notes": [],
            "alternative_paths": [],
        }

    if person_a.id == person_b.id:
        return {
            "relationship_code": "SELF",
            "relationship_en": "Self",
            "detailed_title": "Yourself",
            "relationship_am": "ራሴ",
            "side": None,
            "side_label": None,
            "degree": 0,
            "description": f"{person_a.full_name} (Your profile).",
            "summary": f"This is your own profile ({person_a.full_name}).",
            "path_nodes": [_serialize_path_node(person_a)],
            "path_steps": [],
            "explanation_sentences": [f"{person_a.full_name} is your own linked family profile."],
            "is_ambiguous": False,
            "ambiguity_notes": [],
            "alternative_paths": [],
        }

    family_id = person_a.family_id

    # 1. Direct Partner / Spouse Check
    partner_rel = PartnerRelationship.objects.filter(
        family_id=family_id
    ).filter(
        (Q(person1=person_a) & Q(person2=person_b)) |
        (Q(person1=person_b) & Q(person2=person_a))
    ).first()

    if partner_rel:
        b_gender = person_b.gender
        en_title = "Husband" if b_gender == Person.Gender.MALE else "Wife" if b_gender == Person.Gender.FEMALE else "Spouse"
        am_title = "ባል" if b_gender == Person.Gender.MALE else "ሚስት" if b_gender == Person.Gender.FEMALE else "የትዳር አጋር"
        sent = f"{person_b.full_name} and {person_a.full_name} are recorded as partners ({partner_rel.get_relationship_type_display().lower()})."
        return {
            "relationship_code": "SPOUSE",
            "relationship_en": en_title,
            "detailed_title": en_title,
            "relationship_am": am_title,
            "side": None,
            "side_label": None,
            "degree": 1,
            "common_ancestor": None,
            "description": f"{person_b.full_name} is the {en_title.lower()} of {person_a.full_name}.",
            "summary": f"{person_b.full_name} is your {en_title.lower()}.",
            "path_nodes": [_serialize_path_node(person_a), _serialize_path_node(person_b)],
            "path_steps": [{
                "from_id": str(person_a.id),
                "from_name": person_a.full_name,
                "to_id": str(person_b.id),
                "to_name": person_b.full_name,
                "edge_type": "SPOUSE",
                "relationship_type": partner_rel.relationship_type,
                "sentence": sent,
            }],
            "explanation_sentences": [sent],
            "is_ambiguous": False,
            "ambiguity_notes": [],
            "alternative_paths": [],
        }

    # Load all persons and edges for graph analysis
    persons = list(Person.objects.filter(family_id=family_id))
    person_map: Dict[str, Person] = {str(p.id): p for p in persons}
    pc_edges = list(ParentChildRelationship.objects.filter(family_id=family_id))
    partner_edges = list(PartnerRelationship.objects.filter(family_id=family_id))

    parents_by_child: Dict[str, List[Tuple[str, str]]] = {}
    for edge in pc_edges:
        parents_by_child.setdefault(str(edge.child_id), []).append(
            (str(edge.parent_id), edge.relationship_type)
        )

    # 2. Graph Lowest Common Ancestor (LCA)
    anc_a, paths_a = _get_ancestor_paths(str(person_a.id), parents_by_child)
    anc_b, paths_b = _get_ancestor_paths(str(person_b.id), parents_by_child)
    common_ancestors = set(anc_a.keys()).intersection(set(anc_b.keys()))

    if common_ancestors:
        # Filter to minimal (non-redundant) LCAs: exclude ancestors reachable ONLY by passing through another common ancestor
        minimal_lcas: List[str] = []
        for aid in common_ancestors:
            is_above_closer_lca = False
            for other_id in common_ancestors:
                if other_id == aid:
                    continue
                if anc_a[other_id] < anc_a[aid] and anc_b[other_id] < anc_b[aid]:
                    # Check if paths to aid actually traverse other_id
                    if any(other_id in {e[0] for e in p} | {e[1] for e in p} for p in paths_a[aid]) and any(
                        other_id in {e[0] for e in p} | {e[1] for e in p} for p in paths_b[aid]
                    ):
                        is_above_closer_lca = True
                        break
            if not is_above_closer_lca:
                minimal_lcas.append(aid)

        if not minimal_lcas:
            minimal_lcas = list(common_ancestors)

        minimal_lcas.sort(
            key=lambda aid: (
                anc_a[aid] + anc_b[aid],
                0
                if all(
                    e[2] == ParentChildRelationship.RelationshipType.BIOLOGICAL
                    for e in (paths_a[aid][0] + paths_b[aid][0])
                )
                else 1,
                aid,
            )
        )

        best_lca_id = minimal_lcas[0]
        d_a = anc_a[best_lca_id]
        d_b = anc_b[best_lca_id]
        best_dist = d_a + d_b
        lca_person = person_map[best_lca_id]
        best_path_a = paths_a[best_lca_id][0]
        best_path_b = paths_b[best_lca_id][0]

        tied_lca_ids = [aid for aid in minimal_lcas if anc_a[aid] + anc_b[aid] == best_dist]
        tied_paths_a: List[List[Tuple[str, str, str]]] = []
        for aid in tied_lca_ids:
            tied_paths_a.extend(paths_a[aid])

        side, side_note = _determine_side(tied_paths_a, person_map) if d_a >= 2 else (None, None)

        code, en, detailed, am, effective_side, shared_parents_list, extra_notes = _classify_lca_relationship(
            d_a=d_a,
            d_b=d_b,
            person_a=person_a,
            person_b=person_b,
            best_path_a=best_path_a,
            best_path_b=best_path_b,
            parents_by_child=parents_by_child,
            person_map=person_map,
            side=side,
        )

        ambiguity_notes: List[str] = list(extra_notes)
        if side_note:
            ambiguity_notes.append(side_note)

        # Build alternative paths when distinct relationship branches exist
        # (ignoring co-parent partners of the exact same side and exact same (d_a, d_b))
        partner_pair_set = {
            (str(pe.person1_id), str(pe.person2_id)) for pe in partner_edges
        } | {(str(pe.person2_id), str(pe.person1_id)) for pe in partner_edges}

        alternative_paths: List[Dict] = []
        seen_alt_signatures: Set[Tuple] = set()
        for alt_aid in minimal_lcas[1:]:
            alt_da = anc_a[alt_aid]
            alt_db = anc_b[alt_aid]
            alt_pa = paths_a[alt_aid][0]
            alt_pb = paths_b[alt_aid][0]
            alt_side, _ = _determine_side([alt_pa], person_map) if alt_da >= 2 else (None, None)

            # Skip trivial partner-of-best-LCA at identical degree and identical side (normal couple grandparents/parents)
            if (best_lca_id, alt_aid) in partner_pair_set and (alt_da, alt_db) == (d_a, d_b) and alt_side == side:
                continue

            alt_sig = (alt_da, alt_db, alt_side)
            if alt_sig in seen_alt_signatures and (alt_da, alt_db) == (d_a, d_b):
                continue
            seen_alt_signatures.add(alt_sig)

            alt_lca = person_map[alt_aid]
            _, alt_en, alt_detailed, alt_am, alt_eff_side, alt_shared, _ = _classify_lca_relationship(
                d_a=alt_da,
                d_b=alt_db,
                person_a=person_a,
                person_b=person_b,
                best_path_a=alt_pa,
                best_path_b=alt_pb,
                parents_by_child=parents_by_child,
                person_map=person_map,
                side=alt_side,
            )
            alt_conclusion = f"{person_b.full_name} is {person_a.full_name}'s {alt_detailed.lower()}."
            alt_nodes, alt_steps, alt_sents = _build_lca_explanation(
                person_a=person_a,
                person_b=person_b,
                lca=alt_lca,
                path_a=alt_pa,
                path_b=alt_pb,
                person_map=person_map,
                conclusion_phrase=alt_conclusion,
                shared_parents_for_siblings=alt_shared,
            )
            alternative_paths.append({
                "relationship_en": alt_en,
                "detailed_title": alt_detailed,
                "relationship_am": alt_am,
                "side": alt_eff_side,
                "side_label": _side_label(alt_eff_side),
                "degree": alt_da + alt_db,
                "common_ancestor": {"id": str(alt_lca.id), "name": alt_lca.full_name},
                "summary": alt_conclusion,
                "path_nodes": alt_nodes,
                "path_steps": alt_steps,
                "explanation_sentences": alt_sents,
            })

        if alternative_paths:
            alt_titles = "; ".join(
                f"{ap['detailed_title']} (via {ap['common_ancestor']['name']})" for ap in alternative_paths
            )
            if effective_side == 'BOTH':
                ambiguity_notes.append(
                    f"Multiple equal-distance paths connect through both paternal and maternal sides: "
                    f"also connected as {alt_titles}."
                )
            else:
                ambiguity_notes.append(
                    f"Multiple recorded relationship paths exist: shortest path shows {detailed}; "
                    f"additional recorded connection: {alt_titles}."
                )

        conclusion = f"{person_b.full_name} is {person_a.full_name}'s {detailed.lower()}."
        path_nodes, path_steps, sentences = _build_lca_explanation(
            person_a=person_a,
            person_b=person_b,
            lca=lca_person,
            path_a=best_path_a,
            path_b=best_path_b,
            person_map=person_map,
            conclusion_phrase=conclusion,
            shared_parents_for_siblings=shared_parents_list,
        )

        return {
            "relationship_code": code,
            "relationship_en": en,
            "detailed_title": detailed,
            "relationship_am": am,
            "side": effective_side,
            "side_label": _side_label(effective_side),
            "degree": d_a + d_b,
            "common_ancestor": {
                "id": str(lca_person.id),
                "name": lca_person.full_name,
            },
            "description": f"{person_b.full_name} is the {en.lower()} of {person_a.full_name}.",
            "summary": conclusion,
            "path_nodes": path_nodes,
            "path_steps": path_steps,
            "explanation_sentences": sentences,
            "is_ambiguous": bool(ambiguity_notes or alternative_paths),
            "ambiguity_notes": ambiguity_notes,
            "alternative_paths": alternative_paths,
        }

    # 3. Marriage / Partner-linked Fallback (step-parents, step-siblings, in-laws, aunts/uncles by marriage)
    bridge_result = _find_partner_bridge_relationship(
        person_a=person_a,
        person_b=person_b,
        person_map=person_map,
        pc_edges=pc_edges,
        partner_edges=partner_edges,
    )
    if bridge_result:
        return bridge_result

    # 3b. Accepted incomplete-parent sibling/extended claims fallback (never invents parents)
    claim_result = _find_claim_assisted_relationship(
        person_a=person_a,
        person_b=person_b,
        person_map=person_map,
        pc_edges=pc_edges,
        partner_edges=partner_edges,
        family_id=family_id,
    )
    if claim_result:
        return claim_result

    # 4. No confirmed path recorded — check whether missing parent data could explain why
    missing_notes: List[str] = []
    if not parents_by_child.get(str(person_a.id)) or not parents_by_child.get(str(person_b.id)):
        missing_notes.append(
            "One or both profiles have incomplete parent records, so an unrecorded connection may still exist."
        )

    return {
        "relationship_code": "UNLINKED",
        "relationship_en": "No confirmed relationship found",
        "detailed_title": "No confirmed relationship found",
        "relationship_am": "የተረጋገጠ ዝምድና አልተገኘም",
        "side": "UNDETERMINED",
        "side_label": _side_label("UNDETERMINED"),
        "degree": 99,
        "common_ancestor": None,
        "description": "No confirmed relationship found in the recorded family tree.",
        "summary": "No confirmed relationship found in the recorded family tree.",
        "path_nodes": [],
        "path_steps": [],
        "explanation_sentences": [],
        "is_ambiguous": False,
        "ambiguity_notes": missing_notes,
        "alternative_paths": [],
    }


def _normalize_ethiopian_token(value: str) -> str:
    """
    Normalizes common Ethiopian Latin transliteration variations (and basic Ethiopic script folding)
    for candidate comparison and search only. Never used to auto-merge or infer confirmed relationships.
    """
    raw = (value or '').strip().lower()
    if not raw:
        return ''
    # Lightweight Ge'ez-to-Latin consonant/order folding for cross-script matching
    geez_map = {
        'ሀ': 'ha', 'ሁ': 'hu', 'ሂ': 'hi', 'ሃ': 'ha', 'ሄ': 'he', 'ህ': 'h', 'ሆ': 'ho',
        'ለ': 'le', 'ሉ': 'lu', 'ሊ': 'li', 'ላ': 'la', 'ሌ': 'le', 'ል': 'l', 'ሎ': 'lo',
        'ሐ': 'ha', 'ሑ': 'hu', 'ሒ': 'hi', 'ሓ': 'ha', 'ሔ': 'he', 'ሕ': 'h', 'ሖ': 'ho',
        'መ': 'me', 'ሙ': 'mu', 'ሚ': 'mi', 'ማ': 'ma', 'ሜ': 'me', 'ም': 'm', 'ሞ': 'mo',
        'ሠ': 'se', 'ሡ': 'su', 'ሢ': 'si', 'ሣ': 'sa', 'ሤ': 'se', 'ሥ': 's', 'ሦ': 'so',
        'ረ': 're', 'ሩ': 'ru', 'ሪ': 'ri', 'ራ': 'ra', 'ሬ': 're', 'ር': 'r', 'ሮ': 'ro',
        'ሰ': 'se', 'ሱ': 'su', 'ሲ': 'si', 'ሳ': 'sa', 'ሴ': 'se', 'ስ': 's', 'ሶ': 'so',
        'ሸ': 'she', 'ሹ': 'shu', 'ሺ': 'shi', 'ሻ': 'sha', 'ሼ': 'she', 'ሽ': 'sh', 'ሾ': 'sho',
        'ቀ': 'ke', 'ቁ': 'ku', 'ቂ': 'ki', 'ቃ': 'ka', 'ቄ': 'ke', 'ቅ': 'k', 'ቆ': 'ko',
        'በ': 'be', 'ቡ': 'bu', 'ቢ': 'bi', 'ባ': 'ba', 'ቤ': 'be', 'ብ': 'b', 'ቦ': 'bo',
        'ተ': 'te', 'ቱ': 'tu', 'ቲ': 'ti', 'ታ': 'ta', 'ቴ': 'te', 'ት': 't', 'ቶ': 'to',
        'ቸ': 'che', 'ቹ': 'chu', 'ቺ': 'chi', 'ቻ': 'cha', 'ቼ': 'che', 'ች': 'ch', 'ቾ': 'cho',
        'ኀ': 'ha', 'ኁ': 'hu', 'ኂ': 'hi', 'ኃ': 'ha', 'ኄ': 'he', 'ኅ': 'h', 'ኆ': 'ho',
        'ነ': 'ne', 'ኑ': 'nu', 'ኒ': 'ni', 'ና': 'na', 'ኔ': 'ne', 'ን': 'n', 'ኖ': 'no',
        'ኘ': 'nye', 'ኙ': 'nyu', 'ኚ': 'nyi', 'ኛ': 'nya', 'ኜ': 'nye', 'ኝ': 'ny', 'ኞ': 'nyo',
        'አ': 'a', 'ኡ': 'u', 'ኢ': 'i', 'ኣ': 'a', 'ኤ': 'e', 'እ': 'e', 'ኦ': 'o',
        'ከ': 'ke', 'ኩ': 'ku', 'ኪ': 'ki', 'ካ': 'ka', 'ኬ': 'ke', 'ክ': 'k', 'ኮ': 'ko',
        'ኸ': 'he', 'ኹ': 'hu', 'ኺ': 'hi', 'ኻ': 'ha', 'ኼ': 'he', 'ኽ': 'h', 'ኾ': 'ho',
        'ወ': 'we', 'ዉ': 'wu', 'ዊ': 'wi', 'ዋ': 'wa', 'ዌ': 'we', 'ው': 'w', 'ዎ': 'wo',
        'ዐ': 'a', 'ዑ': 'u', 'ዒ': 'i', 'ዓ': 'a', 'ዔ': 'e', 'ዕ': 'e', 'ዖ': 'o',
        'ዘ': 'ze', 'ዙ': 'zu', 'ዚ': 'zi', 'ዛ': 'za', 'ዜ': 'ze', 'ዝ': 'z', 'ዞ': 'zo',
        'የ': 'ye', 'ዩ': 'yu', 'ዪ': 'yi', 'ያ': 'ya', 'ዬ': 'ye', 'ይ': 'y', 'ዮ': 'yo',
        'ደ': 'de', 'ዱ': 'du', 'ዲ': 'di', 'ዳ': 'da', 'ዴ': 'de', 'ድ': 'd', 'ዶ': 'do',
        'ጀ': 'je', 'ጁ': 'ju', 'ጂ': 'ji', 'ጃ': 'ja', 'ጄ': 'je', 'ጅ': 'j', 'ጆ': 'jo',
        'ገ': 'ge', 'ጉ': 'gu', 'ጊ': 'gi', 'ጋ': 'ga', 'ጌ': 'ge', 'ግ': 'g', 'ጎ': 'go',
        'ጠ': 'te', 'ጡ': 'tu', 'ጢ': 'ti', 'ጣ': 'ta', 'ጤ': 'te', 'ጥ': 't', 'ጦ': 'to',
        'ጨ': 'che', 'ጩ': 'chu', 'ጪ': 'chi', 'ጫ': 'cha', 'ጬ': 'che', 'ጭ': 'ch', 'ጮ': 'cho',
        'ጸ': 'tse', 'ጹ': 'tsu', 'ጺ': 'tsi', 'ጻ': 'tsa', 'ጼ': 'tse', 'ጽ': 'ts', 'ጾ': 'tso',
        'ፀ': 'tse', 'ፁ': 'tsu', 'ፂ': 'tsi', 'ፃ': 'tsa', 'ፄ': 'tse', 'ፅ': 'ts', 'ፆ': 'tso',
        'ፈ': 'fe', 'ፉ': 'fu', 'ፊ': 'fi', 'ፋ': 'fa', 'ፌ': 'fe', 'ፍ': 'f', 'ፎ': 'fo',
        'ፐ': 'pe', 'ፑ': 'pu', 'ፒ': 'pi', 'ፓ': 'pa', 'ፔ': 'pe', 'ፕ': 'p', 'ፖ': 'po',
    }
    folded = ''.join(geez_map.get(ch, ch) for ch in raw)
    s = re.sub(r'[^a-z0-9]+', '', folded)
    if not s:
        return ''
    s = re.sub(r'(.)\1+', r'\1', s)
    replacements = (
        ('kirstos', 'kristos'),
        ('kiristos', 'kristos'),
        ('ghebre', 'gebre'),
        ('gebru', 'gebre'),
        ('tsehaye', 'sehaye'),
        ('wolde', 'wold'),
        ('hayle', 'haile'),
        ('johannes', 'yohannes'),
        ('tz', 'ts'),
        ('ph', 'f'),
        ('yai', 'yi'),
        ('ye', 'yi'),
        ('ae', 'e'),
        ('ou', 'u'),
    )
    for src, dst in replacements:
        s = s.replace(src, dst)
    return s


def build_person_disambiguation_map(
    family_id,
    persons: List[Person],
    mask_minors: bool = False,
) -> Dict[str, Dict[str, Any]]:
    """
    Batched (2-query) disambiguation context builder for homonymous relatives (e.g. identical
    First + Father + Grandfather names across branches): returns mother's name, recorded parents,
    spouse(s), duplicate-name flag, and a concise minor-safe disambiguation label.
    """
    if not persons:
        return {}

    person_ids = [p.id for p in persons]
    name_counts = Counter((p.full_name or '').strip().lower() for p in persons if p.full_name)

    parents_by_child: Dict[str, List[Person]] = {}
    for pc in ParentChildRelationship.objects.filter(
        family_id=family_id, child_id__in=person_ids
    ).select_related('parent'):
        parents_by_child.setdefault(str(pc.child_id), []).append(pc.parent)

    spouses_by_person: Dict[str, List[Person]] = {}
    for part in PartnerRelationship.objects.filter(
        family_id=family_id
    ).filter(Q(person1_id__in=person_ids) | Q(person2_id__in=person_ids)).select_related('person1', 'person2'):
        p1, p2 = str(part.person1_id), str(part.person2_id)
        if part.person1_id in person_ids:
            spouses_by_person.setdefault(p1, []).append(part.person2)
        if part.person2_id in person_ids:
            spouses_by_person.setdefault(p2, []).append(part.person1)

    current_year = _dt.date.today().year
    result: Dict[str, Dict[str, Any]] = {}

    for p in persons:
        pid = str(p.id)
        byear = p.birth_year or (p.birth_date.year if p.birth_date else None)
        dyear = p.death_year or (p.death_date.year if p.death_date else None)
        is_minor_masked = bool(
            mask_minors
            and p.is_living
            and (
                p.privacy_level == Person.PrivacyLevel.RESTRICTED_MINORS
                or (byear is not None and (current_year - int(byear)) < 18)
            )
        )

        rec_parents = parents_by_child.get(pid, [])
        mothers = [par for par in rec_parents if par.gender == Person.Gender.FEMALE]
        fathers = [par for par in rec_parents if par.gender == Person.Gender.MALE]
        other_parents = [par for par in rec_parents if par not in mothers and par not in fathers]

        mother_name = mothers[0].full_name if mothers else ""
        parent_labels = []
        if mothers:
            parent_labels.append(f"Mother: {mothers[0].full_name}")
        if fathers:
            parent_labels.append(f"Father: {fathers[0].full_name}")
        elif p.father_name:
            # Show recorded parent names cleanly when father is in patronymic or separate link
            pass
        if other_parents:
            parent_labels.append("Parents: " + ", ".join(op.full_name for op in other_parents[:2]))
        parents_summary = " • ".join(parent_labels)

        rec_spouses = spouses_by_person.get(pid, [])
        spouse_names = [sp.full_name for sp in rec_spouses if sp.full_name]
        spouse_summary = f"Spouse: {', '.join(spouse_names[:2])}" if spouse_names else ""

        parts: List[str] = []
        if mother_name:
            parts.append(f"Mother: {mother_name}")
        elif rec_parents:
            parts.append("Parent: " + ", ".join(par.full_name for par in rec_parents[:2]))
        if spouse_names:
            parts.append(f"Spouse: {spouse_names[0]}")
        parts.append(f"Gen {p.generation_level or 1}")
        if not is_minor_masked:
            if byear and dyear:
                parts.append(f"{byear}–{dyear}")
            elif byear:
                parts.append(f"b. {byear}")
            if p.birth_place:
                parts.append(p.birth_place)

        has_duplicate = name_counts.get((p.full_name or '').strip().lower(), 0) > 1
        result[pid] = {
            "has_duplicate_name": has_duplicate,
            "mother_name": mother_name,
            "parents_summary": parents_summary,
            "spouse_summary": spouse_summary,
            "birth_year_display": None if is_minor_masked else byear,
            "birth_place_display": "Protected (Minor)" if is_minor_masked else (p.birth_place or ""),
            "disambiguation_label": " • ".join(parts),
            "is_minor_masked": is_minor_masked,
        }
    return result


def search_family_persons(
    family_id,
    query: str,
    limit: Optional[int] = None,
    offset: int = 0,
) -> List[Person]:
    """
    Ranked workspace search across Person full names, patronymic chains, Amharic/Ge'ez script,
    aliases, nicknames, maiden names, birth places, and Ethiopian phonetic transliterations.
    Designed to stay deterministic and well-ordered even on workspaces with 1,000+ people.
    """
    cleaned = (query or '').strip()
    persons = list(Person.objects.filter(family_id=family_id).order_by('generation_level', 'first_name', 'created_at'))
    if not cleaned:
        return persons[offset:offset + limit] if limit is not None else persons[offset:]

    q_lower = cleaned.lower()
    q_tokens = [tok for tok in re.split(r'\s+', cleaned) if tok]
    q_norms = [_normalize_ethiopian_token(tok) for tok in q_tokens]
    scored: List[Tuple[int, int, str, Any, Person]] = []

    for p in persons:
        patronymic = " ".join(
            part for part in (p.first_name, p.father_name, p.grandfather_name) if part
        ).strip()
        searchable_fields = [
            p.full_name,
            p.first_name,
            p.father_name,
            p.grandfather_name,
            p.amharic_name,
            p.aliases,
            p.nickname,
            p.maiden_name,
            p.birth_place,
        ]
        full_lower = (p.full_name or '').strip().lower()
        amharic_lower = (p.amharic_name or '').strip().lower()
        patronymic_lower = patronymic.lower()
        joined = " ".join(str(v or '') for v in searchable_fields).lower()

        score = 0
        if q_lower == full_lower or (amharic_lower and q_lower == amharic_lower) or (patronymic_lower and q_lower == patronymic_lower):
            score = 120
        elif full_lower.startswith(q_lower) or (p.first_name or '').lower().startswith(q_lower) or (amharic_lower and amharic_lower.startswith(q_lower)):
            score = 95
        elif q_lower in full_lower or (amharic_lower and q_lower in amharic_lower) or (patronymic_lower and q_lower in patronymic_lower):
            score = 80
        elif any(q_lower == (str(v or '').strip().lower()) for v in (p.father_name, p.grandfather_name, p.nickname, p.maiden_name)):
            score = 70
        elif q_lower in joined:
            score = 60
        else:
            person_tokens = [
                tok
                for field in searchable_fields
                for tok in re.split(r'[\s,;/]+', str(field or ''))
                if tok
            ]
            if q_tokens and person_tokens:
                token_points = 0
                matched_all = True
                for qt, q_norm in zip(q_tokens, q_norms):
                    qt_l = qt.lower()
                    best_tok = 0
                    for pt in person_tokens:
                        pt_l = pt.lower()
                        if qt_l == pt_l:
                            best_tok = max(best_tok, 15)
                        elif pt_l.startswith(qt_l):
                            best_tok = max(best_tok, 10)
                        elif qt_l in pt_l:
                            best_tok = max(best_tok, 7)
                        elif q_norm and _tokens_similar(qt, pt):
                            best_tok = max(best_tok, 5)
                    if best_tok == 0:
                        matched_all = False
                        break
                    token_points += best_tok
                if matched_all:
                    score = 40 + token_points

        if score > 0:
            scored.append((-score, p.generation_level or 1, (p.first_name or '').lower(), p.created_at, p))

    scored.sort(key=lambda row: (row[0], row[1], row[2], row[3]))
    ordered = [row[4] for row in scored]
    if limit is not None:
        return ordered[offset:offset + limit]
    return ordered[offset:]


def _tokens_similar(a: str, b: str) -> bool:
    if not a or not b:
        return False
    na = _normalize_ethiopian_token(a)
    nb = _normalize_ethiopian_token(b)
    if not na or not nb:
        return False
    if na == nb:
        return True
    if min(len(na), len(nb)) >= 3 and (na.startswith(nb) or nb.startswith(na)):
        return True
    return False


def detect_potential_duplicates(data: dict, family_id, exclude_person_id=None) -> List[Dict]:
    """
    Detects potential duplicate persons across Ethiopian patronymic names, transliterations,
    Amharic names, aliases, birth details, and recorded family connections within the same Family Space.
    Includes known parents, partners, and children so users can verify identity before selecting or creating.
    Never auto-merges or auto-links.
    """
    first_name = (data.get('first_name') or '').strip()
    father_name = (data.get('father_name') or '').strip()
    grandfather_name = (data.get('grandfather_name') or '').strip()
    amharic_name = (data.get('amharic_name') or '').strip()
    aliases_raw = (data.get('aliases') or '').strip()
    birth_year = data.get('birth_year')
    birth_place = (data.get('birth_place') or '').strip()
    candidate_parent_ids = {str(pid) for pid in (data.get('parent_ids') or []) if pid}

    if not first_name and not amharic_name:
        return []

    persons_qs = Person.objects.filter(family_id=family_id)
    if exclude_person_id:
        persons_qs = persons_qs.exclude(id=exclude_person_id)
    all_persons = list(persons_qs)
    if not all_persons:
        return []

    person_map = {str(p.id): p for p in all_persons}
    pc_edges = list(ParentChildRelationship.objects.filter(family_id=family_id))
    partner_edges = list(PartnerRelationship.objects.filter(family_id=family_id))

    parents_by_child: Dict[str, List[Dict]] = {}
    children_by_parent: Dict[str, List[Dict]] = {}
    for pc in pc_edges:
        pid, cid = str(pc.parent_id), str(pc.child_id)
        if pid in person_map and cid in person_map:
            parents_by_child.setdefault(cid, []).append({
                "id": pid,
                "full_name": person_map[pid].full_name,
                "relationship_type": pc.relationship_type,
            })
            children_by_parent.setdefault(pid, []).append({
                "id": cid,
                "full_name": person_map[cid].full_name,
                "relationship_type": pc.relationship_type,
            })

    partners_by_person: Dict[str, List[Dict]] = {}
    for pe in partner_edges:
        p1, p2 = str(pe.person1_id), str(pe.person2_id)
        if p1 in person_map and p2 in person_map:
            partners_by_person.setdefault(p1, []).append({
                "id": p2,
                "full_name": person_map[p2].full_name,
                "relationship_type": pe.relationship_type,
            })
            partners_by_person.setdefault(p2, []).append({
                "id": p1,
                "full_name": person_map[p1].full_name,
                "relationship_type": pe.relationship_type,
            })

    input_alias_tokens = [t.strip() for t in aliases_raw.split(',') if t.strip()]
    duplicates = []

    for candidate in all_persons:
        cand_id = str(candidate.id)
        score = 0
        reasons: List[str] = []

        cand_names = [
            n for n in (
                [candidate.first_name]
                + candidate.alias_list
                + [candidate.amharic_name, candidate.nickname, candidate.maiden_name]
            ) if n
        ]
        first_exact = bool(first_name and candidate.first_name.strip().lower() == first_name.lower())
        first_fuzzy = bool(first_name and any(_tokens_similar(first_name, cn) for cn in cand_names))
        amh_match = bool(
            amharic_name and candidate.amharic_name and amharic_name.lower() == candidate.amharic_name.strip().lower()
        )
        alias_overlap = bool(
            input_alias_tokens and any(_tokens_similar(inp, cn) for inp in input_alias_tokens for cn in cand_names)
        )

        if first_exact:
            score += 45
            reasons.append("Exact first name match")
        elif first_fuzzy or amh_match or alias_overlap:
            score += 35
            reasons.append("Similar name, transliteration, or alias match")
        else:
            continue

        if father_name and candidate.father_name:
            if candidate.father_name.strip().lower() == father_name.lower():
                score += 22
                reasons.append(f"Matching father's name ({candidate.father_name})")
            elif _tokens_similar(father_name, candidate.father_name):
                score += 15
                reasons.append(f"Similar father's name ({candidate.father_name})")

        if grandfather_name and candidate.grandfather_name:
            if grandfather_name.lower() == candidate.grandfather_name.strip().lower():
                score += 15
                reasons.append(f"Matching grandfather's name ({candidate.grandfather_name})")
            elif _tokens_similar(grandfather_name, candidate.grandfather_name):
                score += 10
                reasons.append(f"Similar grandfather's name ({candidate.grandfather_name})")

        if birth_year and candidate.birth_year:
            year_diff = abs(candidate.birth_year - int(birth_year))
            if year_diff == 0:
                score += 20
                reasons.append(f"Identical birth year ({birth_year})")
            elif year_diff <= 2:
                score += 12
                reasons.append(f"Close birth year (within {year_diff} years)")

        if birth_place and candidate.birth_place:
            if birth_place.lower() == candidate.birth_place.strip().lower():
                score += 10
                reasons.append(f"Matching birth place ({candidate.birth_place})")

        cand_parents = parents_by_child.get(cand_id, [])
        if candidate_parent_ids and cand_parents:
            existing_parent_ids = {p["id"] for p in cand_parents}
            if candidate_parent_ids.intersection(existing_parent_ids):
                score += 20
                reasons.append("Shares recorded parent(s)")

        duplicates.append({
            "id": cand_id,
            "full_name": candidate.full_name,
            "first_name": candidate.first_name,
            "father_name": candidate.father_name,
            "grandfather_name": candidate.grandfather_name,
            "amharic_name": candidate.amharic_name,
            "aliases": candidate.aliases,
            "gender": candidate.gender,
            "is_living": candidate.is_living,
            "birth_year": candidate.birth_year,
            "birth_place": candidate.birth_place,
            "generation_level": candidate.generation_level,
            "confidence_score": min(score, 99),
            "match_reasons": reasons,
            "known_parents": cand_parents,
            "known_partners": partners_by_person.get(cand_id, []),
            "known_children": children_by_parent.get(cand_id, []),
        })

    duplicates.sort(key=lambda d: d["confidence_score"], reverse=True)
    return duplicates[:8]


def _compute_lineage_sides(
    focal_id: Optional[str],
    person_map: Dict[str, Person],
    pc_edges: List[ParentChildRelationship],
    partner_edges: List[PartnerRelationship],
) -> Dict[str, str]:
    """
    Dynamically computes lineage side labels relative to `focal_id` without ever storing
    fixed side labels on Person records.
    """
    if not focal_id or focal_id not in person_map:
        return {}

    parents_of: Dict[str, List[str]] = {}
    children_of: Dict[str, List[str]] = {}
    for e in pc_edges:
        pid, cid = str(e.parent_id), str(e.child_id)
        parents_of.setdefault(cid, []).append(pid)
        children_of.setdefault(pid, []).append(cid)

    side_map: Dict[str, str] = {focal_id: 'SELF'}
    paternal_anc: Set[str] = set()
    maternal_anc: Set[str] = set()
    other_anc: Set[str] = set()

    def _collect_up(start_id: str, target_set: Set[str]) -> None:
        q = deque([start_id])
        while q:
            curr = q.popleft()
            if curr in target_set:
                continue
            target_set.add(curr)
            for nxt in parents_of.get(curr, []):
                if nxt not in target_set:
                    q.append(nxt)

    for pid in parents_of.get(focal_id, []):
        p_obj = person_map.get(pid)
        if p_obj and p_obj.gender == Person.Gender.MALE:
            _collect_up(pid, paternal_anc)
        elif p_obj and p_obj.gender == Person.Gender.FEMALE:
            _collect_up(pid, maternal_anc)
        else:
            _collect_up(pid, other_anc)

    for pid in paternal_anc | maternal_anc | other_anc:
        in_p = pid in paternal_anc
        in_m = pid in maternal_anc
        if in_p and in_m:
            side_map[pid] = 'BOTH'
        elif in_p:
            side_map[pid] = 'PATERNAL'
        elif in_m:
            side_map[pid] = 'MATERNAL'
        else:
            side_map[pid] = 'UNDETERMINED'

    # Descendants below focal person
    q_down = deque(children_of.get(focal_id, []))
    while q_down:
        curr = q_down.popleft()
        if curr not in side_map:
            side_map[curr] = 'DESCENDANT'
        for nxt in children_of.get(curr, []):
            if nxt not in side_map:
                q_down.append(nxt)

    # Partners of focal person
    for pe in partner_edges:
        p1, p2 = str(pe.person1_id), str(pe.person2_id)
        if p1 == focal_id and p2 not in side_map:
            side_map[p2] = 'PARTNER'
        elif p2 == focal_id and p1 not in side_map:
            side_map[p1] = 'PARTNER'

    return side_map


def export_family_tree_graph(family_id, focal_person_id: Optional[str] = None, mask_minors: bool = False) -> Dict:
    """
    Aggregates approved persons and relationship edges formatted for Family Tree visualization.
    Includes parentIds, partnerIds, topological family-unit clustering within each generation tier,
    and dynamic relativeSide annotations relative to focal_person_id.
    """
    persons = list(Person.objects.filter(family_id=family_id).order_by('generation_level', 'birth_year', 'first_name'))
    person_map: Dict[str, Person] = {str(p.id): p for p in persons}
    parent_child_edges = list(ParentChildRelationship.objects.filter(family_id=family_id))
    partner_edges = list(PartnerRelationship.objects.filter(family_id=family_id))

    parents_lookup: Dict[str, List[Dict]] = {}
    children_lookup: Dict[str, List[Dict]] = {}
    for pc in parent_child_edges:
        p_obj = person_map.get(str(pc.parent_id))
        c_obj = person_map.get(str(pc.child_id))
        parents_lookup.setdefault(str(pc.child_id), []).append({
            "id": str(pc.id),
            "person_id": str(pc.parent_id),
            "full_name": p_obj.full_name if p_obj else "",
            "relationship_type": pc.relationship_type,
        })
        children_lookup.setdefault(str(pc.parent_id), []).append({
            "id": str(pc.id),
            "person_id": str(pc.child_id),
            "full_name": c_obj.full_name if c_obj else "",
            "relationship_type": pc.relationship_type,
        })

    partners_lookup: Dict[str, List[Dict]] = {}
    partner_adj: Dict[str, List[str]] = {}
    for part in partner_edges:
        p1, p2 = str(part.person1_id), str(part.person2_id)
        partner_adj.setdefault(p1, []).append(p2)
        partner_adj.setdefault(p2, []).append(p1)
        partners_lookup.setdefault(p1, []).append({
            "id": str(part.id),
            "person_id": p2,
            "relationship_type": part.relationship_type,
            "is_current": part.is_current,
        })
        partners_lookup.setdefault(p2, []).append({
            "id": str(part.id),
            "person_id": p1,
            "relationship_type": part.relationship_type,
            "is_current": part.is_current,
        })

    accepted_sibling_claims = list(
        RelationshipClaim.objects.filter(
            family_id=family_id,
            claim_kind__in=[
                RelationshipClaim.ClaimKind.SIBLING_CLAIM,
                RelationshipClaim.ClaimKind.EXTENDED_CLAIM,
            ],
            status=RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS,
        )
    )
    sibling_claims_lookup: Dict[str, List[Dict]] = {}
    for sc in accepted_sibling_claims:
        a_id, b_id = str(sc.person_a_id), str(sc.person_b_id)
        if a_id in person_map and b_id in person_map:
            lbl = sc.relationship_label or ("SIBLING" if sc.claim_kind == RelationshipClaim.ClaimKind.SIBLING_CLAIM else "EXTENDED")
            sibling_claims_lookup.setdefault(a_id, []).append({
                "id": str(sc.id),
                "person_id": b_id,
                "full_name": person_map[b_id].full_name,
                "relationship_label": lbl,
                "claim_kind": sc.claim_kind,
            })
            sibling_claims_lookup.setdefault(b_id, []).append({
                "id": str(sc.id),
                "person_id": a_id,
                "full_name": person_map[a_id].full_name,
                "relationship_label": lbl,
                "claim_kind": sc.claim_kind,
            })

    side_map = _compute_lineage_sides(
        str(focal_person_id) if focal_person_id else None,
        person_map,
        parent_child_edges,
        partner_edges,
    )

    tiers: Dict[int, List[Person]] = {}
    for p in persons:
        gen = p.generation_level or 1
        tiers.setdefault(gen, []).append(p)

    # Order within each tier: cluster partners side-by-side and sort paternal left, maternal right
    side_order = {'PATERNAL': 0, 'BOTH': 1, 'SELF': 1, 'PARTNER': 2, 'DESCENDANT': 2, 'UNDETERMINED': 3, 'MATERNAL': 4}
    ordered_tiers: Dict[int, List[Person]] = {}
    tier_index_lookup: Dict[str, int] = {}

    for gen in sorted(tiers.keys()):
        raw_tier = list(tiers[gen])
        raw_tier.sort(
            key=lambda p: (
                side_order.get(side_map.get(str(p.id), ''), 2),
                min((tier_index_lookup.get(x["person_id"], 9999) for x in parents_lookup.get(str(p.id), [])), default=9999),
                p.birth_year or 9999,
                p.first_name.lower(),
            )
        )
        # Keep partner pairs adjacent within the same tier
        visited_tier: Set[str] = set()
        clustered: List[Person] = []
        tier_id_set = {str(p.id) for p in raw_tier}
        for p in raw_tier:
            pid = str(p.id)
            if pid in visited_tier:
                continue
            visited_tier.add(pid)
            clustered.append(p)
            for partner_id in partner_adj.get(pid, []):
                if partner_id in tier_id_set and partner_id not in visited_tier:
                    visited_tier.add(partner_id)
                    clustered.append(person_map[partner_id])
        ordered_tiers[gen] = clustered
        for i, p in enumerate(clustered):
            tier_index_lookup[str(p.id)] = i

    nodes = []
    NODE_WIDTH = 260
    NODE_HEIGHT = 140
    HORIZONTAL_GAP = 60
    VERTICAL_GAP = 180

    import datetime as _dt
    current_year = _dt.date.today().year

    disambig_map = build_person_disambiguation_map(family_id, persons, mask_minors=mask_minors)

    for gen, tier_persons in ordered_tiers.items():
        total_in_tier = len(tier_persons)
        total_width = total_in_tier * NODE_WIDTH + (total_in_tier - 1) * HORIZONTAL_GAP
        start_x = -total_width // 2

        for idx, p in enumerate(tier_persons):
            pos_x = start_x + idx * (NODE_WIDTH + HORIZONTAL_GAP)
            pos_y = (gen - 1) * (NODE_HEIGHT + VERTICAL_GAP)
            pid = str(p.id)
            byear = p.birth_year or (p.birth_date.year if p.birth_date else None)
            is_minor = bool(
                mask_minors
                and p.is_living
                and (
                    p.privacy_level == Person.PrivacyLevel.RESTRICTED_MINORS
                    or (byear is not None and (current_year - int(byear)) < 18)
                )
            )
            p_disambig = disambig_map.get(pid, {})

            nodes.append({
                "id": pid,
                "type": "personNode",
                "position": {"x": pos_x, "y": pos_y},
                "data": {
                    "id": pid,
                    "fullName": p.full_name,
                    "firstName": p.first_name,
                    "fatherName": p.father_name,
                    "grandfatherName": p.grandfather_name,
                    "amharicName": p.amharic_name,
                    "aliases": "" if is_minor else p.aliases,
                    "gender": p.gender,
                    "isLiving": p.is_living,
                    "birthYear": None if is_minor else byear,
                    "deathYear": p.death_year or (p.death_date.year if p.death_date else None),
                    "birthPlace": "Protected (Minor)" if is_minor else p.birth_place,
                    "biography": "" if is_minor else p.biography,
                    "culturalTitles": p.cultural_titles,
                    "avatarUrl": p.avatar_url,
                    "generationLevel": p.generation_level,
                    "isMinorMasked": is_minor,
                    "hasDuplicateName": bool(p_disambig.get("has_duplicate_name")),
                    "motherName": p_disambig.get("mother_name", ""),
                    "parentsSummary": p_disambig.get("parents_summary", ""),
                    "spouseSummary": p_disambig.get("spouse_summary", ""),
                    "disambiguationLabel": p_disambig.get("disambiguation_label", ""),
                    "relativeSide": side_map.get(pid),
                    "parentIds": [x["person_id"] for x in parents_lookup.get(pid, [])],
                    "parentNames": [x["full_name"] for x in parents_lookup.get(pid, []) if x.get("full_name")],
                    "childIds": [x["person_id"] for x in children_lookup.get(pid, [])],
                    "partnerIds": [x["person_id"] for x in partners_lookup.get(pid, [])],
                    "siblingClaimIds": [x["person_id"] for x in sibling_claims_lookup.get(pid, [])],
                    "siblingClaims": sibling_claims_lookup.get(pid, []),
                    "parents": parents_lookup.get(pid, []),
                    "children": children_lookup.get(pid, []),
                    "partners": partners_lookup.get(pid, []),
                },
            })

    edges = []
    for pc in parent_child_edges:
        pid = str(pc.parent_id)
        cid = str(pc.child_id)
        edge_side = None
        if side_map:
            p_side = side_map.get(pid)
            c_side = side_map.get(cid)
            if c_side in ('SELF', 'PATERNAL', 'MATERNAL', 'BOTH', 'UNDETERMINED') and p_side in ('PATERNAL', 'MATERNAL', 'BOTH', 'UNDETERMINED'):
                edge_side = p_side if p_side != 'BOTH' else c_side
            elif p_side == 'SELF' or c_side == 'DESCENDANT':
                edge_side = 'DESCENDANT'
        edges.append({
            "id": f"pc-{pc.id}",
            "source": pid,
            "target": cid,
            "type": "smoothstep",
            "animated": False,
            "style": {"stroke": "#C18B58", "strokeWidth": 2},
            "data": {"relationshipType": pc.relationship_type, "relativeSide": edge_side},
        })

    for part in partner_edges:
        edges.append({
            "id": f"partner-{part.id}",
            "source": str(part.person1_id),
            "target": str(part.person2_id),
            "type": "straight",
            "style": {"stroke": "#D5C9B8", "strokeWidth": 2, "strokeDasharray": "4 4"},
            "data": {"relationshipType": part.relationship_type, "isPartner": True},
        })

    for sc in accepted_sibling_claims:
        edges.append({
            "id": f"claim-{sc.id}",
            "source": str(sc.person_a_id),
            "target": str(sc.person_b_id),
            "type": "straight",
            "style": {"stroke": "#9C6635", "strokeWidth": 1.5, "strokeDasharray": "3 3"},
            "data": {"relationshipType": sc.claim_kind, "isPartner": False, "isClaim": True},
        })

    max_generation = max(ordered_tiers.keys()) if ordered_tiers else 0
    return {
        "nodes": nodes,
        "edges": edges,
        "total_persons": len(nodes),
        "total_generations": len(ordered_tiers),
        "max_generation": max_generation,
        "generation_limit": MAX_WORKSPACE_GENERATIONS,
        "generations_remaining": max(0, MAX_WORKSPACE_GENERATIONS - max_generation),
        "focal_person_id": str(focal_person_id) if focal_person_id else None,
    }
