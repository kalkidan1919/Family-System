from collections import deque
from typing import Dict, List, Optional, Set, Tuple
from django.db.models import Q
from apps.genealogy.models import Person, ParentChildRelationship, PartnerRelationship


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


def recompute_family_generations(family_id) -> None:
    """
    Recomputes topological generation_level tiers from recorded parent-child roots (starting at 1),
    aligning partners onto the same tier when possible.
    """
    persons = list(Person.objects.filter(family_id=family_id))
    if not persons:
        return

    person_map: Dict[str, Person] = {str(p.id): p for p in persons}
    pc_edges = list(ParentChildRelationship.objects.filter(family_id=family_id))
    partner_edges = list(PartnerRelationship.objects.filter(family_id=family_id))

    children_of: Dict[str, List[str]] = {pid: [] for pid in person_map}
    in_degree: Dict[str, int] = {pid: 0 for pid in person_map}

    for edge in pc_edges:
        p_id = str(edge.parent_id)
        c_id = str(edge.child_id)
        if p_id in person_map and c_id in person_map:
            children_of[p_id].append(c_id)
            in_degree[c_id] += 1

    # Longest path from DAG roots determines base generation tier
    gen: Dict[str, int] = {pid: 1 for pid in person_map}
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

    # Align partners with no conflicting ancestors to the higher partner tier
    for pe in partner_edges:
        p1_id = str(pe.person1_id)
        p2_id = str(pe.person2_id)
        if p1_id in gen and p2_id in gen:
            p1_has_parents = any(str(e.child_id) == p1_id for e in pc_edges)
            p2_has_parents = any(str(e.child_id) == p2_id for e in pc_edges)
            if not p1_has_parents and p2_has_parents:
                gen[p1_id] = max(gen[p1_id], gen[p2_id])
            elif not p2_has_parents and p1_has_parents:
                gen[p2_id] = max(gen[p1_id], gen[p2_id])

    # Push descendants down if partner alignment shifted a parent
    if processed == len(person_map):
        changed = True
        iterations = 0
        while changed and iterations < len(person_map):
            changed = False
            iterations += 1
            for edge in pc_edges:
                p_id = str(edge.parent_id)
                c_id = str(edge.child_id)
                if gen[c_id] <= gen[p_id]:
                    gen[c_id] = gen[p_id] + 1
                    changed = True

    to_update = []
    for pid, p in person_map.items():
        if p.generation_level != gen[pid]:
            p.generation_level = gen[pid]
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


def _determine_side(
    person_a_paths: List[List[Tuple[str, str, str]]],
    person_map: Dict[str, Person],
) -> Optional[str]:
    """Determines PATERNAL vs MATERNAL side only when unambiguous across shortest paths."""
    genders = set()
    for path in person_a_paths:
        if len(path) >= 2:
            first_parent_id = path[0][1]
            parent_obj = person_map.get(first_parent_id)
            if parent_obj and parent_obj.gender in (Person.Gender.MALE, Person.Gender.FEMALE):
                genders.add(parent_obj.gender)
            else:
                genders.add('UNKNOWN')
    if genders == {Person.Gender.MALE}:
        return 'PATERNAL'
    if genders == {Person.Gender.FEMALE}:
        return 'MATERNAL'
    return None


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
    (e.g., step-parents, step-siblings, in-laws, aunt/uncle by marriage) up to 3 hops.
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
        if len(path) >= 3:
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

    if sig == ('PARENT', 'SPOUSE'):
        code = "STEP_PARENT"
        en = "Stepfather" if is_m else "Stepmother" if is_f else "Step-Parent"
        am = "የእንጀራ አባት" if is_m else "የእንጀራ እናት" if is_f else "የእንጀራ ወላጅ"
        detailed = en
        first_p = person_map[found_path[0][1]]
        side = 'PATERNAL' if first_p.gender == Person.Gender.MALE else 'MATERNAL' if first_p.gender == Person.Gender.FEMALE else None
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
    elif sig in (('PARENT', 'PARENT', 'SPOUSE'), ('PARENT', 'CHILD', 'SPOUSE')):
        # Note: ('PARENT', 'PARENT', 'SPOUSE') is step-grandparent; uncle's spouse is ('PARENT', 'PARENT', 'CHILD', 'SPOUSE') (4 hops)
        if sig == ('PARENT', 'PARENT', 'SPOUSE'):
            code = "STEP_GRANDPARENT"
            en = "Step-Grandfather" if is_m else "Step-Grandmother" if is_f else "Step-Grandparent"
            am = "አያት (በጋብቻ)"
        else:
            code = "IN_LAW"
            en = "Brother-in-law" if is_m else "Sister-in-law" if is_f else "Sibling-in-law"
            am = "አማች"
        detailed = en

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
        "degree": len(found_path),
        "common_ancestor": None,
        "description": conclusion,
        "summary": conclusion,
        "path_nodes": nodes,
        "path_steps": steps,
        "explanation_sentences": sentences,
    }


def calculate_kinship(person_a: Person, person_b: Person) -> Dict:
    """
    Computes exact kinship relation between person_a and person_b from approved graph relationships.
    Returns English & Amharic titles, maternal/paternal side (when determinable), degree,
    common ancestor, visual path nodes, and step-by-step explanation sentences.
    """
    if person_a.family_id != person_b.family_id:
        return {
            "relationship_code": "CROSS_FAMILY",
            "relationship_en": "Different Families",
            "detailed_title": "Different Families",
            "relationship_am": "የተለያየ ቤተሰብ",
            "side": None,
            "degree": -1,
            "description": "Persons belong to different workspaces.",
            "summary": "Persons belong to different workspaces.",
            "path_nodes": [],
            "path_steps": [],
            "explanation_sentences": [],
        }

    if person_a.id == person_b.id:
        return {
            "relationship_code": "SELF",
            "relationship_en": "Self",
            "detailed_title": "Yourself",
            "relationship_am": "ራሴ",
            "side": None,
            "degree": 0,
            "description": f"{person_a.full_name} (Your profile).",
            "summary": f"This is your own profile ({person_a.full_name}).",
            "path_nodes": [_serialize_path_node(person_a)],
            "path_steps": [],
            "explanation_sentences": [f"{person_a.full_name} is your own linked family profile."],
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
        best_lca_id = min(
            common_ancestors,
            key=lambda aid: (
                anc_a[aid] + anc_b[aid],
                0
                if all(
                    e[2] == ParentChildRelationship.RelationshipType.BIOLOGICAL
                    for e in (paths_a[aid][0] + paths_b[aid][0])
                )
                else 1,
                aid,
            ),
        )
        d_a = anc_a[best_lca_id]
        d_b = anc_b[best_lca_id]
        lca_person = person_map[best_lca_id]

        best_path_a = paths_a[best_lca_id][0]
        best_path_b = paths_b[best_lca_id][0]

        tied_paths_a: List[List[Tuple[str, str, str]]] = []
        for aid in common_ancestors:
            if (anc_a[aid], anc_b[aid]) == (d_a, d_b):
                tied_paths_a.extend(paths_a[aid])

        b_gender = person_b.gender
        is_male = b_gender == Person.Gender.MALE
        is_female = b_gender == Person.Gender.FEMALE
        side = _determine_side(tied_paths_a, person_map) if d_a >= 2 else None
        side_prefix = "Paternal " if side == "PATERNAL" else "Maternal " if side == "MATERNAL" else ""

        shared_parents_list: List[Person] = []
        detailed = ""

        if d_a == 1 and d_b == 0:
            rel_type = best_path_a[0][2]
            if rel_type == ParentChildRelationship.RelationshipType.ADOPTIVE:
                en = "Adoptive Father" if is_male else "Adoptive Mother" if is_female else "Adoptive Parent"
                am = "የጉዲፈቻ አባት" if is_male else "የጉዲፈቻ እናት" if is_female else "የጉዲፈቻ ወላጅ"
            elif rel_type == ParentChildRelationship.RelationshipType.STEP:
                en = "Stepfather" if is_male else "Stepmother" if is_female else "Step-Parent"
                am = "የእንጀራ አባት" if is_male else "የእንጀራ እናት" if is_female else "የእንጀራ ወላጅ"
            else:
                en = "Father" if is_male else "Mother" if is_female else "Parent"
                am = "አባት" if is_male else "እናት" if is_female else "ወላጅ"
            code = "PARENT"
            detailed = en

        elif d_a == 0 and d_b == 1:
            rel_type = best_path_b[0][2]
            if rel_type == ParentChildRelationship.RelationshipType.ADOPTIVE:
                en = "Adopted Son" if is_male else "Adopted Daughter" if is_female else "Adopted Child"
                am = "የጉዲፈቻ ልጅ"
            elif rel_type == ParentChildRelationship.RelationshipType.STEP:
                en = "Stepson" if is_male else "Stepdaughter" if is_female else "Stepchild"
                am = "የእንጀራ ልጅ"
            else:
                en = "Son" if is_male else "Daughter" if is_female else "Child"
                am = "ወንድ ልጅ" if is_male else "ሴት ልጅ" if is_female else "ልጅ"
            code = "CHILD"
            detailed = en

        elif d_a == 2 and d_b == 0:
            en = "Grandfather" if is_male else "Grandmother" if is_female else "Grandparent"
            am = "አያት (ወንድ)" if is_male else "አያት (ሴት)" if is_female else "አያት"
            code = "GRANDPARENT"
            detailed = f"{side_prefix}{en}"

        elif d_a == 0 and d_b == 2:
            en = "Grandson" if is_male else "Granddaughter" if is_female else "Grandchild"
            am = "የልጅ ልጅ (ወንድ)" if is_male else "የልጅ ልጅ (ሴት)" if is_female else "የልጅ ልጅ"
            code = "GRANDCHILD"
            detailed = en

        elif d_a == 1 and d_b == 1:
            p_edges_a = parents_by_child.get(str(person_a.id), [])
            p_edges_b = parents_by_child.get(str(person_b.id), [])
            parent_ids_a = {pid for pid, _ in p_edges_a}
            parent_ids_b = {pid for pid, _ in p_edges_b}
            shared_ids = sorted(parent_ids_a.intersection(parent_ids_b))
            shared_parents_list = [person_map[sid] for sid in shared_ids if sid in person_map]

            any_step = any(
                rt == ParentChildRelationship.RelationshipType.STEP
                for pid, rt in p_edges_a + p_edges_b
                if pid in shared_ids
            )
            any_adopt = any(
                rt == ParentChildRelationship.RelationshipType.ADOPTIVE
                for pid, rt in p_edges_a + p_edges_b
                if pid in shared_ids
            )

            non_shared_a = parent_ids_a - set(shared_ids)
            non_shared_b = parent_ids_b - set(shared_ids)
            # Detect half-siblings only when BOTH siblings have another distinct recorded parent
            if any_step:
                en = "Stepbrother" if is_male else "Stepsister" if is_female else "Step-Sibling"
                am = "የእንጀራ ወንድም" if is_male else "የእንጀራ እህት" if is_female else "የእንጀራ ወንድም/እህት"
                code = "STEP_SIBLING"
            elif any_adopt:
                en = "Adoptive Brother" if is_male else "Adoptive Sister" if is_female else "Adoptive Sibling"
                am = "የጉዲፈቻ ወንድም" if is_male else "የጉዲፈቻ እህት" if is_female else "የጉዲፈቻ ወንድም/እህት"
                code = "ADOPTIVE_SIBLING"
            elif len(shared_ids) == 1 and non_shared_a and non_shared_b:
                en = "Half-Brother" if is_male else "Half-Sister" if is_female else "Half-Sibling"
                am = "የግማሽ ወንድም" if is_male else "የግማሽ እህት" if is_female else "የግማሽ ወንድም/እህት"
                code = "HALF_SIBLING"
            else:
                en = "Brother" if is_male else "Sister" if is_female else "Sibling"
                am = "ወንድም" if is_male else "እህት" if is_female else "የስጋ ዘመድ"
                code = "SIBLING"
            detailed = en

        elif d_a == 2 and d_b == 1:
            en = "Uncle" if is_male else "Aunt" if is_female else "Uncle/Aunt"
            am = "አጎት" if is_male else "አክስት" if is_female else "አጎት/አክስት"
            code = "UNCLE_AUNT"
            detailed = f"{side_prefix}{en}"

        elif d_a == 1 and d_b == 2:
            en = "Nephew" if is_male else "Niece" if is_female else "Sibling's Child"
            am = "የወንድም/እህት ልጅ (ወንድ)" if is_male else "የወንድም/እህት ልጅ (ሴት)" if is_female else "የወንድም/እህት ልጅ"
            code = "NIECE_NEPHEW"
            detailed = en

        elif d_a == 2 and d_b == 2:
            en = "First Cousin"
            am = "የአጎት/አክስት ልጅ"
            code = "FIRST_COUSIN"
            detailed = f"{side_prefix}First Cousin" if side_prefix else "First Cousin"

        elif d_a == 3 and d_b == 0:
            en = "Great-Grandfather" if is_male else "Great-Grandmother" if is_female else "Great-Grandparent"
            am = "ቅድመ አያት"
            code = "GREAT_GRANDPARENT"
            detailed = f"{side_prefix}{en}"

        elif d_a == 0 and d_b == 3:
            en = "Great-Grandson" if is_male else "Great-Granddaughter" if is_female else "Great-Grandchild"
            am = "የቅድመ አያት ልጅ"
            code = "GREAT_GRANDCHILD"
            detailed = en

        elif d_a == 3 and d_b == 1:
            en = "Great-Uncle" if is_male else "Great-Aunt" if is_female else "Great-Uncle/Aunt"
            am = "ታላቅ አጎት" if is_male else "ታላቅ አክስት" if is_female else "ታላቅ አጎት/አክስት"
            code = "GREAT_UNCLE_AUNT"
            detailed = f"{side_prefix}{en}"

        elif d_a == 1 and d_b == 3:
            en = "Great-Nephew" if is_male else "Great-Niece" if is_female else "Great-Nephew/Niece"
            am = "የወንድም/እህት የልጅ ልጅ"
            code = "GREAT_NIECE_NEPHEW"
            detailed = en

        elif d_a == 3 and d_b == 3:
            en = "Second Cousin"
            am = "ሁለተኛ ደረጃ የአጎት/አክስት ልጅ"
            code = "SECOND_COUSIN"
            detailed = f"{side_prefix}Second Cousin" if side_prefix else "Second Cousin"

        elif (d_a == 2 and d_b == 3) or (d_a == 3 and d_b == 2):
            en = "First Cousin Once Removed"
            am = "የመጀመሪያ ደረጃ ዘመድ ልጅ"
            code = "COUSIN_ONCE_REMOVED"
            detailed = f"{side_prefix}First Cousin Once Removed" if side_prefix else en

        elif d_a == 4 and d_b == 0:
            en = "Great-Great-Grandfather" if is_male else "Great-Great-Grandmother" if is_female else "Great-Great-Grandparent"
            am = "ቅድመ ቅድመ አያት"
            code = "GREAT_GREAT_GRANDPARENT"
            detailed = f"{side_prefix}{en}"

        elif d_a == 0 and d_b == 4:
            en = "Great-Great-Grandson" if is_male else "Great-Great-Granddaughter" if is_female else "Great-Great-Grandchild"
            am = "የቅድመ ቅድመ አያት ልጅ"
            code = "GREAT_GREAT_GRANDCHILD"
            detailed = en

        else:
            degree = d_a + d_b
            en = f"Extended Relative ({degree}th degree)"
            am = f"የሩቅ ዘመድ ({degree}ኛ ደረጃ)"
            code = "EXTENDED_RELATIVE"
            detailed = en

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
            "side": side,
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
        }

    # 3. Marriage / Partner-linked Fallback (step-parents, step-siblings, in-laws)
    bridge_result = _find_partner_bridge_relationship(
        person_a=person_a,
        person_b=person_b,
        person_map=person_map,
        pc_edges=pc_edges,
        partner_edges=partner_edges,
    )
    if bridge_result:
        return bridge_result

    # 4. No confirmed path recorded — do not guess or claim unrelated
    return {
        "relationship_code": "UNLINKED",
        "relationship_en": "No confirmed relationship found",
        "detailed_title": "No confirmed relationship found",
        "relationship_am": "የተረጋገጠ ዝምድና አልተገኘም",
        "side": None,
        "degree": 99,
        "common_ancestor": None,
        "description": "No confirmed relationship found in the recorded family tree.",
        "summary": "No confirmed relationship found in the recorded family tree.",
        "path_nodes": [],
        "path_steps": [],
        "explanation_sentences": [],
    }


def detect_potential_duplicates(data: dict, family_id, exclude_person_id=None) -> List[Dict]:
    """
    Detects potential duplicate persons based on patronymic names, birth year, birth place,
    and recorded parents within the same Family Space. Never auto-merges.
    """
    first_name = (data.get('first_name') or '').strip()
    father_name = (data.get('father_name') or '').strip()
    grandfather_name = (data.get('grandfather_name') or '').strip()
    birth_year = data.get('birth_year')
    candidate_parent_ids = {str(pid) for pid in (data.get('parent_ids') or []) if pid}

    if not first_name:
        return []

    query = Q(family_id=family_id, first_name__iexact=first_name)
    if father_name:
        query &= Q(father_name__iexact=father_name)

    candidates = Person.objects.filter(query)
    if exclude_person_id:
        candidates = candidates.exclude(id=exclude_person_id)

    duplicates = []
    for candidate in candidates[:8]:
        score = 55 if not father_name else 65
        reasons = ["Matching first name" + (" and father's name" if father_name else "")]

        if grandfather_name and candidate.grandfather_name:
            if grandfather_name.lower() == candidate.grandfather_name.strip().lower():
                score += 15
                reasons.append(f"Matching grandfather name ({candidate.grandfather_name})")

        if birth_year and candidate.birth_year:
            year_diff = abs(candidate.birth_year - int(birth_year))
            if year_diff == 0:
                score += 25
                reasons.append(f"Identical birth year ({birth_year})")
            elif year_diff <= 2:
                score += 15
                reasons.append(f"Close birth year (within {year_diff} years)")

        if data.get('birth_place') and candidate.birth_place:
            if data['birth_place'].strip().lower() == candidate.birth_place.strip().lower():
                score += 10
                reasons.append(f"Matching birth place ({candidate.birth_place})")

        if candidate_parent_ids:
            existing_parent_ids = {
                str(pid)
                for pid in ParentChildRelationship.objects.filter(
                    family_id=family_id, child=candidate
                ).values_list('parent_id', flat=True)
            }
            if candidate_parent_ids.intersection(existing_parent_ids):
                score += 20
                reasons.append("Shares recorded parent(s)")

        duplicates.append({
            "id": str(candidate.id),
            "full_name": candidate.full_name,
            "first_name": candidate.first_name,
            "father_name": candidate.father_name,
            "grandfather_name": candidate.grandfather_name,
            "gender": candidate.gender,
            "is_living": candidate.is_living,
            "birth_year": candidate.birth_year,
            "birth_place": candidate.birth_place,
            "generation_level": candidate.generation_level,
            "confidence_score": min(score, 99),
            "match_reasons": reasons,
        })

    duplicates.sort(key=lambda d: d["confidence_score"], reverse=True)
    return duplicates


def export_family_tree_graph(family_id) -> Dict:
    """
    Aggregates approved persons and relationship edges formatted for Family Tree visualization.
    Includes parentIds and partnerIds per node so rendered links strictly reflect approved DB edges.
    """
    persons = list(Person.objects.filter(family_id=family_id).order_by('generation_level', 'birth_year', 'first_name'))
    parent_child_edges = list(ParentChildRelationship.objects.filter(family_id=family_id))
    partner_edges = list(PartnerRelationship.objects.filter(family_id=family_id))

    parents_lookup: Dict[str, List[Dict]] = {}
    children_lookup: Dict[str, List[Dict]] = {}
    for pc in parent_child_edges:
        parents_lookup.setdefault(str(pc.child_id), []).append({
            "id": str(pc.id),
            "person_id": str(pc.parent_id),
            "relationship_type": pc.relationship_type,
        })
        children_lookup.setdefault(str(pc.parent_id), []).append({
            "id": str(pc.id),
            "person_id": str(pc.child_id),
            "relationship_type": pc.relationship_type,
        })

    partners_lookup: Dict[str, List[Dict]] = {}
    for part in partner_edges:
        partners_lookup.setdefault(str(part.person1_id), []).append({
            "id": str(part.id),
            "person_id": str(part.person2_id),
            "relationship_type": part.relationship_type,
            "is_current": part.is_current,
        })
        partners_lookup.setdefault(str(part.person2_id), []).append({
            "id": str(part.id),
            "person_id": str(part.person1_id),
            "relationship_type": part.relationship_type,
            "is_current": part.is_current,
        })

    tiers: Dict[int, List[Person]] = {}
    for p in persons:
        gen = p.generation_level or 1
        tiers.setdefault(gen, []).append(p)

    nodes = []
    NODE_WIDTH = 260
    NODE_HEIGHT = 140
    HORIZONTAL_GAP = 60
    VERTICAL_GAP = 180

    for gen, tier_persons in tiers.items():
        total_in_tier = len(tier_persons)
        total_width = total_in_tier * NODE_WIDTH + (total_in_tier - 1) * HORIZONTAL_GAP
        start_x = -total_width // 2

        for idx, p in enumerate(tier_persons):
            pos_x = start_x + idx * (NODE_WIDTH + HORIZONTAL_GAP)
            pos_y = (gen - 1) * (NODE_HEIGHT + VERTICAL_GAP)
            pid = str(p.id)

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
                    "gender": p.gender,
                    "isLiving": p.is_living,
                    "birthYear": p.birth_year or (p.birth_date.year if p.birth_date else None),
                    "deathYear": p.death_year or (p.death_date.year if p.death_date else None),
                    "birthPlace": p.birth_place,
                    "biography": p.biography,
                    "culturalTitles": p.cultural_titles,
                    "avatarUrl": p.avatar_url,
                    "generationLevel": p.generation_level,
                    "parentIds": [x["person_id"] for x in parents_lookup.get(pid, [])],
                    "childIds": [x["person_id"] for x in children_lookup.get(pid, [])],
                    "partnerIds": [x["person_id"] for x in partners_lookup.get(pid, [])],
                    "parents": parents_lookup.get(pid, []),
                    "children": children_lookup.get(pid, []),
                    "partners": partners_lookup.get(pid, []),
                },
            })

    edges = []
    for pc in parent_child_edges:
        edges.append({
            "id": f"pc-{pc.id}",
            "source": str(pc.parent_id),
            "target": str(pc.child_id),
            "type": "smoothstep",
            "animated": False,
            "style": {"stroke": "#C18B58", "strokeWidth": 2},
            "data": {"relationshipType": pc.relationship_type},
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

    return {
        "nodes": nodes,
        "edges": edges,
        "total_persons": len(nodes),
        "total_generations": len(tiers),
    }
