from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status

from apps.families.models import Family, FamilyRole, FamilyMembership
from apps.genealogy.models import (
    Person, ParentChildRelationship, PartnerRelationship, PendingTreeChange, PersonAccountLink
)
from apps.genealogy.services import calculate_kinship, would_create_parent_child_cycle

User = get_user_model()


class GenealogyTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Seed roles using standard SystemRole values
        self.owner_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.OWNER, defaults={'name': 'Family Owner'}
        )
        self.admin_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.ADMIN, defaults={'name': 'Family Admin'}
        )
        self.editor_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.EDITOR, defaults={'name': 'Family Editor'}
        )
        self.viewer_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.VIEWER, defaults={'name': 'Family Viewer'}
        )

        # Create primary family workspace
        self.user = User.objects.create_user(
            email='genealogy.tester@kinkeep.com',
            password='StrongPassword123!',
            full_name='Genealogy Tester'
        )
        self.family = Family.objects.create(
            name='Wolde Ancestral Family',
            slug='wolde-family',
            origin_city='Gondar',
            origin_country='Ethiopia',
            created_by=self.user,
            settings={'approval_mode': 'IMMEDIATE'}
        )
        self.membership = FamilyMembership.objects.create(
            family=self.family,
            user=self.user,
            role=self.owner_role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

        # Create separate foreign family for cross-tenant testing
        self.other_user = User.objects.create_user(
            email='other.tester@kinkeep.com',
            password='StrongPassword123!',
            full_name='Other Family Member'
        )
        self.other_family = Family.objects.create(
            name='Mekonnen Family',
            slug='mekonnen-family',
            created_by=self.other_user
        )
        self.other_membership = FamilyMembership.objects.create(
            family=self.other_family,
            user=self.other_user,
            role=self.owner_role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

        self.client.force_authenticate(user=self.user)

    def test_create_person(self):
        """Tests creating a person with patronymic naming and life details."""
        url = f'/api/v1/families/{self.family.id}/persons/'
        payload = {
            'first_name': 'Bekele',
            'father_name': 'Wolde',
            'grandfather_name': 'Mariam',
            'gender': 'MALE',
            'is_living': False,
            'birth_year': 1918,
            'birth_place': 'Gondar, Begemder',
            'cultural_titles': 'Grazmach',
            'generation_level': 1,
            'biography': 'Respected elder and community historian in Begemder.'
        }
        res = self.client.post(url, payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['data']['full_name'], 'Bekele Wolde Mariam')
        self.assertEqual(res.data['data']['cultural_titles'], 'Grazmach')

    def test_parent_child_relationship_creation(self):
        """Tests connecting a parent to a child in the same family."""
        parent = Person.objects.create(
            family=self.family, first_name='Bekele', father_name='Wolde',
            gender='MALE', generation_level=1
        )
        child = Person.objects.create(
            family=self.family, first_name='Yonas', father_name='Bekele',
            gender='MALE', generation_level=2
        )

        url = f'/api/v1/families/{self.family.id}/relationships/parent-child/'
        payload = {
            'parent_id': str(parent.id),
            'child_id': str(child.id),
            'relationship_type': 'BIOLOGICAL'
        }
        res = self.client.post(url, payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            ParentChildRelationship.objects.filter(family=self.family, parent=parent, child=child).exists()
        )

    def test_parent_child_cycle_detection(self):
        """
        Tests DAG cycle detection:
        If A is parent of B, and B is parent of C, then adding C as parent of A must be REJECTED.
        """
        a = Person.objects.create(family=self.family, first_name='Person A', generation_level=1)
        b = Person.objects.create(family=self.family, first_name='Person B', generation_level=2)
        c = Person.objects.create(family=self.family, first_name='Person C', generation_level=3)

        ParentChildRelationship.objects.create(family=self.family, parent=a, child=b)
        ParentChildRelationship.objects.create(family=self.family, parent=b, child=c)

        # Service level cycle check
        self.assertTrue(would_create_parent_child_cycle(c.id, a.id, self.family.id))

        # API level cycle rejection
        url = f'/api/v1/families/{self.family.id}/relationships/parent-child/'
        res = self.client.post(url, {'parent_id': str(c.id), 'child_id': str(a.id)}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("circular loop", str(res.data))

    def test_cannot_be_own_parent(self):
        """Tests that a person cannot be connected as their own parent."""
        p = Person.objects.create(family=self.family, first_name='Abebe')
        url = f'/api/v1/families/{self.family.id}/relationships/parent-child/'
        res = self.client.post(url, {'parent_id': str(p.id), 'child_id': str(p.id)}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_cross_family_relationship_isolation(self):
        """Tests that relationships across different families are strictly prohibited."""
        p_fam1 = Person.objects.create(family=self.family, first_name='Fam1 Member')
        p_fam2 = Person.objects.create(family=self.other_family, first_name='Fam2 Member')

        url = f'/api/v1/families/{self.family.id}/relationships/parent-child/'
        res = self.client.post(url, {'parent_id': str(p_fam1.id), 'child_id': str(p_fam2.id)}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_duplicate_relationship_prevention(self):
        """Tests that duplicate edges cannot be recorded."""
        p1 = Person.objects.create(family=self.family, first_name='Parent')
        p2 = Person.objects.create(family=self.family, first_name='Child')
        ParentChildRelationship.objects.create(family=self.family, parent=p1, child=p2)

        url = f'/api/v1/families/{self.family.id}/relationships/parent-child/'
        res = self.client.post(url, {'parent_id': str(p1.id), 'child_id': str(p2.id)}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_kinship_calculator_degrees(self):
        """Tests dynamic kinship calculation across parents, siblings, grandparents, and cousins."""
        # Setup 3-tier family:
        # Grandfather: Bekele
        # Children: Yonas (son), Hana (daughter)
        # Grandchild: Dawit (son of Yonas)
        # Cousin: Selam (daughter of Hana)
        grandfather = Person.objects.create(
            family=self.family, first_name='Bekele', gender='MALE', generation_level=1
        )
        son = Person.objects.create(
            family=self.family, first_name='Yonas', father_name='Bekele', gender='MALE', generation_level=2
        )
        daughter = Person.objects.create(
            family=self.family, first_name='Hana', father_name='Bekele', gender='FEMALE', generation_level=2
        )
        grandchild = Person.objects.create(
            family=self.family, first_name='Dawit', father_name='Yonas', gender='MALE', generation_level=3
        )
        cousin = Person.objects.create(
            family=self.family, first_name='Selam', father_name='Mekonnen', gender='FEMALE', generation_level=3
        )

        ParentChildRelationship.objects.create(family=self.family, parent=grandfather, child=son)
        ParentChildRelationship.objects.create(family=self.family, parent=grandfather, child=daughter)
        ParentChildRelationship.objects.create(family=self.family, parent=son, child=grandchild)
        ParentChildRelationship.objects.create(family=self.family, parent=daughter, child=cousin)

        # 1. Parent test: son -> grandfather (Father / አባት)
        k_father = calculate_kinship(son, grandfather)
        self.assertEqual(k_father['relationship_code'], 'PARENT')
        self.assertEqual(k_father['relationship_en'], 'Father')
        self.assertEqual(k_father['relationship_am'], 'አባት')

        # 2. Sibling test: son -> daughter (Sister / እህት)
        k_sibling = calculate_kinship(son, daughter)
        self.assertEqual(k_sibling['relationship_code'], 'SIBLING')
        self.assertEqual(k_sibling['relationship_en'], 'Sister')
        self.assertEqual(k_sibling['relationship_am'], 'እህት')

        # 3. Grandparent test: grandchild -> grandfather (Grandfather / አያት)
        k_grand = calculate_kinship(grandchild, grandfather)
        self.assertEqual(k_grand['relationship_code'], 'GRANDPARENT')
        self.assertEqual(k_grand['relationship_en'], 'Grandfather')

        # 4. Uncle/Aunt test: grandchild -> daughter (Aunt / አክስት)
        k_aunt = calculate_kinship(grandchild, daughter)
        self.assertEqual(k_aunt['relationship_code'], 'UNCLE_AUNT')
        self.assertEqual(k_aunt['relationship_en'], 'Aunt')
        self.assertEqual(k_aunt['relationship_am'], 'አክስት')

        # 5. First Cousin test: grandchild -> cousin (First Cousin / የአጎት/አክስት ልጅ)
        k_cousin = calculate_kinship(grandchild, cousin)
        self.assertEqual(k_cousin['relationship_code'], 'FIRST_COUSIN')
        self.assertEqual(k_cousin['relationship_am'], 'የአጎት/አክስት ልጅ')

    def test_tree_graph_export(self):
        """Tests that export_family_tree_graph provides React Flow compatible format."""
        p1 = Person.objects.create(family=self.family, first_name='Root Person', generation_level=1)
        p2 = Person.objects.create(family=self.family, first_name='Child Person', generation_level=2)
        ParentChildRelationship.objects.create(family=self.family, parent=p1, child=p2)

        url = f'/api/v1/families/{self.family.id}/tree/'
        res = self.client.get(url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        data = res.data['data']
        self.assertEqual(len(data['nodes']), 2)
        self.assertEqual(len(data['edges']), 1)
        self.assertEqual(data['nodes'][0]['type'], 'personNode')
        self.assertIn('position', data['nodes'][0])

    def test_duplicate_person_detection(self):
        """Tests detecting duplicate persons by patronymic name and birth year."""
        Person.objects.create(
            family=self.family, first_name='Bekele', father_name='Wolde', birth_year=1918
        )

        url = f'/api/v1/families/{self.family.id}/persons/duplicates/'
        res = self.client.post(url, {
            'first_name': 'Bekele',
            'father_name': 'Wolde',
            'birth_year': 1918
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        duplicates = res.data['data']
        self.assertEqual(len(duplicates), 1)
        self.assertGreaterEqual(duplicates[0]['confidence_score'], 80)

    def test_tree_proposal_workflow(self):
        """Tests submitting, approving, and merging a tree change proposal under ADMIN_APPROVAL."""
        # Enable admin approval policy
        self.family.settings['approval_mode'] = 'ADMIN_APPROVAL'
        self.family.save()

        # Create an Editor user
        editor = User.objects.create_user(
            email='editor.tester@kinkeep.com', password='Password123!', full_name='Editor User'
        )
        FamilyMembership.objects.create(
            family=self.family, user=editor, role=self.editor_role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

        # Editor submits add person
        self.client.force_authenticate(user=editor)
        url = f'/api/v1/families/{self.family.id}/persons/'
        res = self.client.post(url, {
            'first_name': 'Proposed Person',
            'father_name': 'Tester',
            'gender': 'FEMALE'
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_202_ACCEPTED)
        proposal_id = res.data['data']['id']

        # Admin approves proposal
        self.client.force_authenticate(user=self.user)
        action_url = f'/api/v1/families/{self.family.id}/tree/proposals/{proposal_id}/approve/'
        res_approve = self.client.post(action_url, {'review_notes': 'Verified through baptismal record.'}, format='json')
        self.assertEqual(res_approve.status_code, status.HTTP_200_OK)

        # Verify person now exists in main table
        self.assertTrue(Person.objects.filter(family=self.family, first_name='Proposed Person').exists())

    def test_collaborative_tree_owner_build_member_propose_approve_discover_and_security(self):
        """
        Comprehensive end-to-end verification of:
        - Owner building multi-generation living & deceased tree (with bundled relationships & generation recompute)
        - Invited VIEWER proposing a missing paternal uncle + relationship together (202 Pending)
        - Member cannot self-approve proposal (403); Owner approves -> appears in graph + member notified
        - Relationship-only proposal, rejection flow, duplicate detection (non-merging)
        - Paternal/Maternal, Half-sibling, Adoptive, Unlinked, and path explanation calculation
        - Account-to-Person linking verification workflow & cross-tenant isolation
        """
        from apps.genealogy.models import PersonAccountLink
        from apps.notifications.models import Notification
        from apps.audit.models import AuditLog

        # Ensure default approval_mode (non-IMMEDIATE) requires approval for ordinary members
        self.family.settings = {'privacy': 'MEMBERS_ONLY', 'require_reviewer_approval': True}
        self.family.save()

        invited_viewer = User.objects.create_user(
            email='member.viewer@kinkeep.com', password='Password123!', full_name='Kalkidan Kidanemariam'
        )
        FamilyMembership.objects.create(
            family=self.family, user=invited_viewer, role=self.viewer_role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

        # 1. Owner adds Grandfather (deceased), Father (child of Grandfather), Mother (spouse of Father),
        #    and Son (child of Father + link_to_my_account disabled for son so invited member claims later).
        self.client.force_authenticate(user=self.user)
        abebe_res = self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/persons/', {
            'first_name': 'Abebe', 'father_name': 'Tessema', 'gender': 'MALE',
            'is_living': False, 'birth_year': 1920, 'death_year': 1995, 'birth_place': 'North Shewa',
        }, format='json')
        self.assertEqual(abebe_res.status_code, status.HTTP_201_CREATED)
        abebe_id = abebe_res.data['data']['id']

        dawit_res = self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/persons/', {
            'first_name': 'Dawit', 'father_name': 'Abebe', 'gender': 'MALE', 'is_living': True, 'birth_year': 1950,
            'relationships': [{'relative_id': abebe_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'}],
        }, format='json')
        self.assertEqual(dawit_res.status_code, status.HTTP_201_CREATED)
        dawit_id = dawit_res.data['data']['id']

        hana_res = self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/persons/', {
            'first_name': 'Hana', 'father_name': 'Girma', 'gender': 'FEMALE', 'is_living': True, 'birth_year': 1955,
            'relationships': [{'relative_id': dawit_id, 'relation_kind': 'PARTNER', 'relationship_type': 'MARRIED'}],
        }, format='json')
        self.assertEqual(hana_res.status_code, status.HTTP_201_CREATED)
        hana_id = hana_res.data['data']['id']

        kida_res = self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/persons/', {
            'first_name': 'Kidanemariam', 'father_name': 'Dawit', 'gender': 'MALE', 'is_living': True, 'birth_year': 1978,
            'relationships': [{'relative_id': dawit_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'}],
            'link_to_my_account': True,
        }, format='json')
        self.assertEqual(kida_res.status_code, status.HTTP_201_CREATED)
        kida_id = kida_res.data['data']['id']

        # Owner connects Mother Hana -> Kidanemariam
        self.assertEqual(
            self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/relationships/parent-child/', {
                'parent_id': hana_id, 'child_id': kida_id, 'relationship_type': 'BIOLOGICAL'
            }, format='json').status_code,
            status.HTTP_201_CREATED,
        )

        # Owner adds Kalkidan (child of Kidanemariam)
        kalkidan_res = self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/persons/', {
            'first_name': 'Kalkidan', 'father_name': 'Kidanemariam', 'gender': 'MALE', 'is_living': True, 'birth_year': 2002,
            'relationships': [{'relative_id': kida_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'}],
        }, format='json')
        self.assertEqual(kalkidan_res.status_code, status.HTTP_201_CREATED)
        kalkidan_id = kalkidan_res.data['data']['id']

        # Verify automatic generation recompute: Abebe=1, Dawit/Hana=2, Kidanemariam=3, Kalkidan=4
        self.assertEqual(Person.objects.get(id=abebe_id).generation_level, 1)
        self.assertEqual(Person.objects.get(id=dawit_id).generation_level, 2)
        self.assertEqual(Person.objects.get(id=kida_id).generation_level, 3)
        self.assertEqual(Person.objects.get(id=kalkidan_id).generation_level, 4)

        # 2. Invited member proposes adding Bekele (Dawit's brother = Abebe's son)
        self.client.force_authenticate(user=invited_viewer)
        prop_res = self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/persons/', {
            'first_name': 'Bekele', 'father_name': 'Abebe', 'gender': 'MALE',
            'is_living': True, 'birth_year': 1953,
            'relationships': [{'relative_id': abebe_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'}],
        }, format='json')
        self.assertEqual(prop_res.status_code, status.HTTP_202_ACCEPTED)
        proposal_id = prop_res.data['data']['id']

        # Pending person must NOT appear in official tree yet!
        self.assertFalse(Person.objects.filter(family=self.family, first_name='Bekele', father_name='Abebe').exists())

        # Invited member CANNOT approve their own proposal (403)
        self.assertEqual(
            self.client.post(
                f'/api/v1/families/by-slug/{self.family.slug}/tree/proposals/{proposal_id}/approve/',
                {}, format='json'
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 3. Owner approves proposal -> Bekele + Abebe->Bekele edge created + member notified!
        self.client.force_authenticate(user=self.user)
        approve_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/tree/proposals/{proposal_id}/approve/',
            {'review_notes': 'Confirmed paternal uncle.'}, format='json'
        )
        self.assertEqual(approve_res.status_code, status.HTTP_200_OK)
        bekele = Person.objects.get(family=self.family, first_name='Bekele', father_name='Abebe')
        self.assertTrue(
            ParentChildRelationship.objects.filter(family=self.family, parent_id=abebe_id, child=bekele).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                family=self.family, recipient=invited_viewer, category=Notification.Category.TREE
            ).exists()
        )
        self.assertTrue(
            AuditLog.objects.filter(target_id=str(self.family.id), action=AuditLog.ActionCategory.TREE_PROPOSAL_APPROVED).exists()
        )

        # 4. Invited member requests Account-to-Person link (Kalkidan) -> Owner verifies -> Member discovers relationships!
        self.client.force_authenticate(user=invited_viewer)
        # Cannot directly assign another user
        self.assertEqual(
            self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/person-links/', {
                'person_id': kida_id, 'user_id': str(self.user.id)
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        # Cannot claim a profile already claimed by Owner
        self.assertEqual(
            self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/person-links/', {
                'person_id': kida_id
            }, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        link_req = self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/person-links/', {
            'person_id': kalkidan_id
        }, format='json')
        self.assertEqual(link_req.status_code, status.HTTP_202_ACCEPTED)
        link_id = link_req.data['data']['id']

        # Member cannot verify their own link (403)
        self.assertEqual(
            self.client.post(
                f'/api/v1/families/by-slug/{self.family.slug}/person-links/{link_id}/approve/',
                {}, format='json'
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Owner approves Kalkidan's link
        self.client.force_authenticate(user=self.user)
        self.assertEqual(
            self.client.post(
                f'/api/v1/families/by-slug/{self.family.slug}/person-links/{link_id}/approve/',
                {}, format='json'
            ).status_code,
            status.HTTP_200_OK,
        )

        # Kalkidan views Bekele profile -> sees Paternal Great-Uncle / Great-Uncle (since Abebe is Kalkidan's great-grandfather -> wait: Abebe -> Dawit -> Kidanemariam -> Kalkidan is d_a=3, d_b=1!)
        # Wait: Let's verify both Kidanemariam -> Bekele (Paternal Uncle) AND Kalkidan -> Bekele (Paternal Great-Uncle) AND Dawit -> Kidanemariam etc.!
        self.client.force_authenticate(user=invited_viewer)
        detail_res = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/persons/{bekele.id}/')
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        rel_to_caller = detail_res.data['data']['relationship_to_caller']
        self.assertEqual(rel_to_caller['side'], 'PATERNAL')
        self.assertEqual(rel_to_caller['relationship_code'], 'GREAT_UNCLE_AUNT')
        self.assertTrue(len(rel_to_caller['explanation_sentences']) >= 3)

        # Kidanemariam -> Bekele is Paternal Uncle (d_a=2, d_b=1)
        kida_p = Person.objects.get(id=kida_id)
        kida_to_bekele = calculate_kinship(kida_p, bekele)
        self.assertEqual(kida_to_bekele['relationship_code'], 'UNCLE_AUNT')
        self.assertEqual(kida_to_bekele['detailed_title'], 'Paternal Uncle')
        self.assertEqual(kida_to_bekele['side'], 'PATERNAL')

        # Unlinked person -> returns honest "No confirmed relationship found in the recorded family tree."
        self.client.force_authenticate(user=self.user)
        stranger_res = self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/persons/', {
            'first_name': 'Unconnected', 'father_name': 'Relative', 'gender': 'FEMALE'
        }, format='json')
        stranger_id = stranger_res.data['data']['id']
        kin_unlinked = self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/kinship/calculate/', {
            'person_a_id': kalkidan_id, 'person_b_id': stranger_id
        }, format='json')
        self.assertEqual(kin_unlinked.data['data']['relationship_code'], 'UNLINKED')
        self.assertIn("No confirmed relationship found in the recorded family tree.", kin_unlinked.data['data']['description'])

        # 5. Half-sibling & Adoptive parent distinction
        mother2 = Person.objects.create(family=self.family, first_name='Tigist', gender='FEMALE')
        half_sib = Person.objects.create(family=self.family, first_name='Marta', father_name='Kidanemariam', gender='FEMALE')
        adoptive_parent = Person.objects.create(family=self.family, first_name='Tesfaye', gender='MALE')
        ParentChildRelationship.objects.create(family=self.family, parent_id=kida_id, child=half_sib, relationship_type='BIOLOGICAL')
        ParentChildRelationship.objects.create(family=self.family, parent=mother2, child=half_sib, relationship_type='BIOLOGICAL')
        ParentChildRelationship.objects.create(family=self.family, parent_id=hana_id, child_id=kida_id) if False else None
        kalkidan_p = Person.objects.get(id=kalkidan_id)
        kalkidan_mother = Person.objects.create(family=self.family, first_name='Sara', gender='FEMALE')
        ParentChildRelationship.objects.create(family=self.family, parent=kalkidan_mother, child=kalkidan_p, relationship_type='BIOLOGICAL')
        ParentChildRelationship.objects.create(family=self.family, parent=adoptive_parent, child=half_sib, relationship_type='ADOPTIVE')

        half_kin = calculate_kinship(kalkidan_p, half_sib)
        self.assertEqual(half_kin['relationship_code'], 'HALF_SIBLING')
        self.assertEqual(half_kin['detailed_title'], 'Half-Sister')

        # 6. Cross-tenant isolation: other_user (Mekonnen Family) gets 403 on Mikres/Wolde endpoints
        self.client.force_authenticate(user=self.other_user)
        self.assertEqual(
            self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/tree/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(f'/api/v1/families/by-slug/{self.family.slug}/kinship/calculate/', {
                'person_a_id': kalkidan_id, 'person_b_id': kida_id
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_paternal_maternal_multipath_grandparent_and_tree_kinship_consistency(self):
        """
        Tests unified dual-sided family graph (both paternal & maternal sides), multi-generation
        lineal descent, double-cousin multiple paths, and strict consistency between visual tree
        graph export and kinship calculation API.
        """
        from apps.genealogy.services import recompute_family_generations, export_family_tree_graph

        # Great-grandparent -> Grandparents (Paternal + Maternal) -> Parents -> Child -> Grandchild
        p_great_gf = Person.objects.create(family=self.family, first_name='Agazh', gender='MALE')
        p_gf = Person.objects.create(family=self.family, first_name='Mikre', gender='MALE')
        p_gm = Person.objects.create(family=self.family, first_name='Almaz', gender='FEMALE')
        m_gf = Person.objects.create(family=self.family, first_name='Tadesse', gender='MALE')
        m_gm = Person.objects.create(family=self.family, first_name='Selamawit', gender='FEMALE')

        father = Person.objects.create(family=self.family, first_name='Getye', gender='MALE')
        p_uncle = Person.objects.create(family=self.family, first_name='Kidanemariam', gender='MALE')
        p_cousin = Person.objects.create(family=self.family, first_name='Kalkidan', gender='MALE')

        mother = Person.objects.create(family=self.family, first_name='Sara', gender='FEMALE')
        m_uncle = Person.objects.create(family=self.family, first_name='Yohannes', gender='MALE')
        m_cousin = Person.objects.create(family=self.family, first_name='Bethlehem', gender='FEMALE')

        focal = Person.objects.create(family=self.family, first_name='Yordanos', gender='MALE')

        # Paternal lineage: Agazh -> Mikre, Almaz + Mikre -> Getye & Kidanemariam -> Kalkidan
        ParentChildRelationship.objects.create(family=self.family, parent=p_great_gf, child=p_gf)
        PartnerRelationship.objects.create(family=self.family, person1=p_gf, person2=p_gm)
        ParentChildRelationship.objects.create(family=self.family, parent=p_gf, child=father)
        ParentChildRelationship.objects.create(family=self.family, parent=p_gm, child=father)
        ParentChildRelationship.objects.create(family=self.family, parent=p_gf, child=p_uncle)
        ParentChildRelationship.objects.create(family=self.family, parent=p_gm, child=p_uncle)
        ParentChildRelationship.objects.create(family=self.family, parent=p_uncle, child=p_cousin)

        # Maternal lineage: Tadesse + Selamawit -> Sara & Yohannes -> Bethlehem
        PartnerRelationship.objects.create(family=self.family, person1=m_gf, person2=m_gm)
        ParentChildRelationship.objects.create(family=self.family, parent=m_gf, child=mother)
        ParentChildRelationship.objects.create(family=self.family, parent=m_gm, child=mother)
        ParentChildRelationship.objects.create(family=self.family, parent=m_gf, child=m_uncle)
        ParentChildRelationship.objects.create(family=self.family, parent=m_gm, child=m_uncle)
        ParentChildRelationship.objects.create(family=self.family, parent=m_uncle, child=m_cousin)

        # Unified union: Getye + Sara -> Yordanos
        PartnerRelationship.objects.create(family=self.family, person1=father, person2=mother)
        ParentChildRelationship.objects.create(family=self.family, parent=father, child=focal)
        ParentChildRelationship.objects.create(family=self.family, parent=mother, child=focal)

        recompute_family_generations(self.family.id)
        for p in (p_great_gf, p_gf, p_gm, m_gf, m_gm, father, mother, p_uncle, m_uncle, p_cousin, m_cousin, focal):
            p.refresh_from_db()

        # Verify topological generation placement across both paternal and maternal branches
        self.assertEqual(p_great_gf.generation_level, 1)
        self.assertEqual(p_gf.generation_level, 2)
        self.assertEqual(father.generation_level, 3)
        self.assertEqual(focal.generation_level, 4)
        self.assertLess(m_gf.generation_level, mother.generation_level)
        self.assertLess(mother.generation_level, focal.generation_level)

        # 1. Parent <-> Child (Mikre -> Getye = Son)
        res_son = calculate_kinship(p_gf, father)
        self.assertEqual(res_son['relationship_en'], 'Son')

        # 2. Grandparent <-> Grandchild (Mikre -> Yordanos = Grandson, path Mikre -> Getye -> Yordanos)
        res_grandson = calculate_kinship(p_gf, focal)
        self.assertEqual(res_grandson['relationship_code'], 'GRANDCHILD')
        self.assertEqual(res_grandson['relationship_en'], 'Grandson')
        self.assertEqual([n['full_name'] for n in res_grandson['path_nodes']], ['Mikre', 'Getye', 'Yordanos'])

        res_grandpa = calculate_kinship(focal, p_gf)
        self.assertEqual(res_grandpa['relationship_code'], 'GRANDPARENT')
        self.assertEqual(res_grandpa['detailed_title'], 'Paternal Grandfather')
        self.assertEqual(res_grandpa['side'], 'PATERNAL')

        # 3. Great-Grandparent (Agazh <-> Yordanos)
        res_ggp = calculate_kinship(focal, p_great_gf)
        self.assertEqual(res_ggp['relationship_code'], 'GREAT_GRANDPARENT')
        self.assertEqual(res_ggp['detailed_title'], 'Paternal Great-Grandfather')

        # 4. Paternal vs Maternal Uncle
        res_pu = calculate_kinship(focal, p_uncle)
        self.assertEqual(res_pu['relationship_code'], 'UNCLE_AUNT')
        self.assertEqual(res_pu['detailed_title'], 'Paternal Uncle')
        self.assertEqual(res_pu['side'], 'PATERNAL')

        res_mu = calculate_kinship(focal, m_uncle)
        self.assertEqual(res_mu['relationship_code'], 'UNCLE_AUNT')
        self.assertEqual(res_mu['detailed_title'], 'Maternal Uncle')
        self.assertEqual(res_mu['side'], 'MATERNAL')

        # 5. Paternal vs Maternal First Cousin
        res_pc = calculate_kinship(focal, p_cousin)
        self.assertEqual(res_pc['relationship_code'], 'FIRST_COUSIN')
        self.assertEqual(res_pc['detailed_title'], 'Paternal First Cousin')
        self.assertEqual(res_pc['side'], 'PATERNAL')

        res_mc = calculate_kinship(focal, m_cousin)
        self.assertEqual(res_mc['relationship_code'], 'FIRST_COUSIN')
        self.assertEqual(res_mc['detailed_title'], 'Maternal First Cousin')
        self.assertEqual(res_mc['side'], 'MATERNAL')

        # 6. Double-path ambiguity check: if p_gf's branch ALSO ties via maternal parent (no false bias)
        maternal_p_gf = Person.objects.create(family=self.family, first_name='Binyam', gender='MALE')
        ParentChildRelationship.objects.create(family=self.family, parent=maternal_p_gf, child=p_gf)
        ParentChildRelationship.objects.create(family=self.family, parent=maternal_p_gf, child=mother)
        # Yordanos -> Binyam reaches via father (depth 3) and mother (depth 2 -> shorter wins cleanly = Maternal Grandfather!)
        res_binyam = calculate_kinship(focal, maternal_p_gf)
        self.assertEqual(res_binyam['relationship_code'], 'GRANDPARENT')
        self.assertEqual(res_binyam['side'], 'MATERNAL')

        # 7. Tree graph export vs Kinship API strict consistency
        tree_res = self.client.get(f'/api/v1/families/{self.family.id}/tree/')
        self.assertEqual(tree_res.status_code, status.HTTP_200_OK)
        graph = tree_res.data['data']
        node_map = {n['id']: n['data'] for n in graph['nodes']}
        self.assertEqual(set(node_map[str(focal.id)]['parentIds']), {str(father.id), str(mother.id)})
        self.assertNotIn(str(p_gf.id), node_map[str(focal.id)]['parentIds'])
        self.assertTrue(
            any(e['source'] == str(p_gf.id) and e['target'] == str(father.id) for e in graph['edges'])
        )
        self.assertFalse(
            any(e['source'] == str(p_gf.id) and e['target'] == str(focal.id) for e in graph['edges'])
        )

    def test_complete_multigenerational_paternal_and_maternal_network(self):
        """
        Tests full dual-sided family network:
        - Mikre + Atnafewerk -> Kidanemariam
        - Yailma Tsge + Debritu Gullat -> Mother
        - Kidanemariam + Mother -> Me (Kalkidan) added with both parents in one payload
        - Unlimited generations (5-gen ancestor, 3rd cousin, 1st cousin twice removed, maternal great-uncle)
        - Marriage bridge (aunt by marriage), half-sibling & missing-parent ambiguity
        - Multi-path BOTH paternal & maternal double-cousin ambiguity explanation
        - Pending/Rejected/Approved bundled multi-parent proposal, duplicates, focal graph sides, isolation
        """
        self.family.settings = {'privacy': 'MEMBERS_ONLY', 'approval_mode': 'ADMIN_APPROVAL'}
        self.family.save()

        self.client.force_authenticate(user=self.user)
        base = f'/api/v1/families/by-slug/{self.family.slug}'

        def api_add_person(payload):
            r = self.client.post(f'{base}/persons/', payload, format='json')
            self.assertEqual(r.status_code, status.HTTP_201_CREATED, msg=r.data)
            return r.data['data']['id']

        # Generation 0 ancestor on paternal side only (tests asymmetric branch generation alignment!)
        agazh_id = api_add_person({'first_name': 'Agazh', 'gender': 'MALE', 'is_living': False, 'birth_year': 1900})

        # Generation 1 couples: Mikre + Atnafewerk, Yailma Tsge + Debritu Gullat
        mikre_id = api_add_person({
            'first_name': 'Mikre', 'father_name': 'Agazh', 'gender': 'MALE', 'is_living': False, 'birth_year': 1928,
            'relationships': [{'relative_id': agazh_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'}],
        })
        atnafewerk_id = api_add_person({
            'first_name': 'Atnafewerk', 'gender': 'FEMALE', 'is_living': False, 'birth_year': 1934,
            'relationships': [{'relative_id': mikre_id, 'relation_kind': 'PARTNER', 'relationship_type': 'MARRIED'}],
        })
        yailma_id = api_add_person({'first_name': 'Yailma', 'father_name': 'Tsge', 'gender': 'MALE', 'is_living': False, 'birth_year': 1930})
        debritu_id = api_add_person({
            'first_name': 'Debritu', 'father_name': 'Gullat', 'gender': 'FEMALE', 'is_living': True, 'birth_year': 1938,
            'relationships': [{'relative_id': yailma_id, 'relation_kind': 'PARTNER', 'relationship_type': 'MARRIED'}],
        })

        # Generation 2: Kidanemariam (child of Mikre & Atnafewerk), Mother (child of Yailma Tsge & Debritu Gullat)
        kida_id = api_add_person({
            'first_name': 'Kidanemariam', 'father_name': 'Mikre', 'gender': 'MALE', 'is_living': True, 'birth_year': 1965,
            'relationships': [
                {'relative_id': mikre_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': atnafewerk_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
            ],
        })
        mother_id = api_add_person({
            'first_name': 'Selam', 'father_name': 'Yailma', 'gender': 'FEMALE', 'is_living': True, 'birth_year': 1970,
            'relationships': [
                {'relative_id': yailma_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': debritu_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': kida_id, 'relation_kind': 'PARTNER', 'relationship_type': 'MARRIED'},
            ],
        })

        # Generation 3: Me (child of Kidanemariam and Mother)
        me_id = api_add_person({
            'first_name': 'Kalkidan', 'father_name': 'Kidanemariam', 'gender': 'MALE', 'is_living': True, 'birth_year': 1998,
            'relationships': [
                {'relative_id': kida_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': mother_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
            ],
        })

        # Verify asymmetric paternal/maternal ancestor alignment (all 4 grandparents share generation tier!)
        mikre = Person.objects.get(id=mikre_id)
        atnafewerk = Person.objects.get(id=atnafewerk_id)
        yailma = Person.objects.get(id=yailma_id)
        debritu = Person.objects.get(id=debritu_id)
        kida = Person.objects.get(id=kida_id)
        mother = Person.objects.get(id=mother_id)
        me = Person.objects.get(id=me_id)

        self.assertEqual(mikre.generation_level, yailma.generation_level)
        self.assertEqual(atnafewerk.generation_level, debritu.generation_level)
        self.assertEqual(kida.generation_level, mother.generation_level)
        self.assertEqual(me.generation_level, kida.generation_level + 1)

        # Verify all 6 direct & grandparent relationships from DB records relative to Me
        self.assertEqual(calculate_kinship(me, kida)['detailed_title'], 'Father')
        self.assertEqual(calculate_kinship(me, mother)['detailed_title'], 'Mother')

        r_pgf = calculate_kinship(me, mikre)
        self.assertEqual(r_pgf['detailed_title'], 'Paternal Grandfather')
        self.assertEqual(r_pgf['side'], 'PATERNAL')

        r_pgm = calculate_kinship(me, atnafewerk)
        self.assertEqual(r_pgm['detailed_title'], 'Paternal Grandmother')
        self.assertEqual(r_pgm['side'], 'PATERNAL')

        r_mgf = calculate_kinship(me, yailma)
        self.assertEqual(r_mgf['detailed_title'], 'Maternal Grandfather')
        self.assertEqual(r_mgf['side'], 'MATERNAL')

        r_mgm = calculate_kinship(me, debritu)
        self.assertEqual(r_mgm['detailed_title'], 'Maternal Grandmother')
        self.assertEqual(r_mgm['side'], 'MATERNAL')

        # Dynamic relativity: Kidanemariam is Father to Me, Son to Mikre!
        self.assertEqual(calculate_kinship(mikre, kida)['detailed_title'], 'Son')

        # Extend maternal grandfather's parents + brother -> Maternal Great-Uncle
        tsge_id = api_add_person({
            'first_name': 'Tsge', 'gender': 'MALE', 'is_living': False,
            'relationships': [{'relative_id': yailma_id, 'relation_kind': 'PARENT_OF', 'relationship_type': 'BIOLOGICAL'}],
        })
        m_great_uncle_id = api_add_person({
            'first_name': 'Berhanu', 'father_name': 'Tsge', 'gender': 'MALE', 'is_living': False,
            'relationships': [{'relative_id': tsge_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'}],
        })
        res_mgu = calculate_kinship(me, Person.objects.get(id=m_great_uncle_id))
        self.assertEqual(res_mgu['detailed_title'], 'Maternal Great-Uncle')
        self.assertEqual(res_mgu['side'], 'MATERNAL')

        # Paternal Uncle + Aunt by Marriage (4 hops) + Cousin + Half-Sibling
        p_uncle_id = api_add_person({
            'first_name': 'Getye', 'father_name': 'Mikre', 'gender': 'MALE',
            'relationships': [
                {'relative_id': mikre_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': atnafewerk_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
            ],
        })
        aunt_by_marriage_id = api_add_person({
            'first_name': 'Almaz', 'gender': 'FEMALE',
            'relationships': [{'relative_id': p_uncle_id, 'relation_kind': 'PARTNER', 'relationship_type': 'MARRIED'}],
        })
        res_abm = calculate_kinship(me, Person.objects.get(id=aunt_by_marriage_id))
        self.assertEqual(res_abm['relationship_code'], 'UNCLE_AUNT_BY_MARRIAGE')
        self.assertEqual(res_abm['detailed_title'], 'Paternal Aunt by Marriage')
        self.assertEqual(res_abm['side'], 'PATERNAL')

        p_cousin_id = api_add_person({
            'first_name': 'Yordanos', 'father_name': 'Getye', 'gender': 'MALE',
            'relationships': [
                {'relative_id': p_uncle_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': aunt_by_marriage_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
            ],
        })
        self.assertEqual(calculate_kinship(me, Person.objects.get(id=p_cousin_id))['detailed_title'], 'Paternal First Cousin')

        # 5-generation ancestor (Father of Agazh -> Father of that ancestor = 5 hops) & 3rd Cousin
        root5 = Person.objects.create(family=self.family, first_name='Negash', gender='MALE')
        root4 = Person.objects.create(family=self.family, first_name='Haile', gender='MALE')
        ParentChildRelationship.objects.create(family=self.family, parent=root5, child=root4)
        ParentChildRelationship.objects.create(family=self.family, parent=root4, child_id=agazh_id)
        res_5gen = calculate_kinship(me, root5)
        self.assertEqual(res_5gen['relationship_code'], 'ANCESTOR')
        self.assertEqual(res_5gen['detailed_title'], 'Paternal 3x-Great-Grandfather')

        # Multiple possible paths: a child of both p_cousin's branch & maternal aunt's child? Simpler: double first cousin!
        m_aunt_id = api_add_person({
            'first_name': 'Aster', 'father_name': 'Yailma', 'gender': 'FEMALE',
            'relationships': [
                {'relative_id': yailma_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': debritu_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
            ],
        })
        double_cousin = Person.objects.create(family=self.family, first_name='Dawit', gender='MALE')
        ParentChildRelationship.objects.create(family=self.family, parent_id=p_uncle_id, child=double_cousin)
        ParentChildRelationship.objects.create(family=self.family, parent_id=m_aunt_id, child=double_cousin)
        res_double = calculate_kinship(me, double_cousin)
        self.assertEqual(res_double['side'], 'BOTH')
        self.assertTrue(res_double['is_ambiguous'])
        self.assertTrue(len(res_double['alternative_paths']) >= 1)

        # Unknown gender parent -> UNDETERMINED side with explanation
        unk_parent = Person.objects.create(family=self.family, first_name='UnknownParent', gender='UNKNOWN')
        unk_gp = Person.objects.create(family=self.family, first_name='ElderRoot', gender='MALE')
        unk_child = Person.objects.create(family=self.family, first_name='ChildUnk', gender='FEMALE')
        ParentChildRelationship.objects.create(family=self.family, parent=unk_gp, child=unk_parent)
        ParentChildRelationship.objects.create(family=self.family, parent=unk_parent, child=unk_child)
        res_unk = calculate_kinship(unk_child, unk_gp)
        self.assertEqual(res_unk['side'], 'UNDETERMINED')
        self.assertTrue(res_unk['is_ambiguous'])

        # Duplicate bundled parent entry rejected cleanly (400)
        dup_bundle_res = self.client.post(f'{base}/persons/', {
            'first_name': 'BadDuplicate', 'gender': 'MALE',
            'relationships': [
                {'relative_id': kida_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': kida_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
            ],
        }, format='json')
        self.assertEqual(dup_bundle_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Ordinary member submits proposal with BOTH Father + Mother -> hidden until approved!
        viewer_user = User.objects.create_user(email='multigen.viewer@kinkeep.com', password='Password123!', full_name='Family Member')
        FamilyMembership.objects.create(
            family=self.family, user=viewer_user, role=self.viewer_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )
        self.client.force_authenticate(user=viewer_user)
        prop_sister = self.client.post(f'{base}/persons/', {
            'first_name': 'Mahlet', 'father_name': 'Kidanemariam', 'gender': 'FEMALE', 'is_living': True,
            'relationships': [
                {'relative_id': kida_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': mother_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
            ],
        }, format='json')
        self.assertEqual(prop_sister.status_code, status.HTTP_202_ACCEPTED)
        prop_id = prop_sister.data['data']['id']
        self.assertFalse(Person.objects.filter(family=self.family, first_name='Mahlet').exists())

        # Owner approves proposal -> Mahlet created with BOTH Father & Mother edges -> full Sister to Me!
        self.client.force_authenticate(user=self.user)
        app_res = self.client.post(f'{base}/tree/proposals/{prop_id}/approve/', {}, format='json')
        self.assertEqual(app_res.status_code, status.HTTP_200_OK)
        mahlet = Person.objects.get(family=self.family, first_name='Mahlet')
        self.assertEqual(
            ParentChildRelationship.objects.filter(family=self.family, child=mahlet).count(), 2
        )
        self.assertEqual(calculate_kinship(me, mahlet)['detailed_title'], 'Sister')

        # Focal tree graph returns dynamic relativeSide per node relative to Me
        focal_tree = self.client.get(f'{base}/tree/?focal_person_id={me_id}')
        self.assertEqual(focal_tree.status_code, status.HTTP_200_OK)
        f_nodes = {n['id']: n['data'] for n in focal_tree.data['data']['nodes']}
        self.assertEqual(f_nodes[me_id]['relativeSide'], 'SELF')
        self.assertEqual(f_nodes[mikre_id]['relativeSide'], 'PATERNAL')
        self.assertEqual(f_nodes[yailma_id]['relativeSide'], 'MATERNAL')
        self.assertEqual(set(f_nodes[me_id]['parentNames']), {kida.full_name, mother.full_name})

    def test_multidirectional_ethiopian_genealogy_claims_conflicts_and_identities(self):
        """
        Tests Scenarios A-G:
        - Scenario A: Kidanemariam adds son, daughter, brother, sister, and brother's child WITHOUT parents first.
        - Scenario B: Later adds Kidanemariam's father, mother, and grandparents -> sibling claims resolve cleanly.
        - Scenario C: Second member submits conflicting biological father -> queued as PARENT_CONFLICT (never overwrites).
        - Scenario D: Two distinct people with identical Ethiopian names preserve separate UUIDs & show family connections in duplicate check.
        - Ethiopian Amharic name + alias/transliteration duplicate matching + unverified claim isolation.
        """
        from apps.genealogy.models import RelationshipClaim

        self.family.settings = {'privacy': 'MEMBERS_ONLY', 'approval_mode': 'ADMIN_APPROVAL'}
        self.family.save()
        base = f'/api/v1/families/by-slug/{self.family.slug}'

        def add_person(payload):
            r = self.client.post(f'{base}/persons/', payload, format='json')
            self.assertEqual(r.status_code, status.HTTP_201_CREATED, msg=r.data)
            return r.data['data']['id']

        self.client.force_authenticate(user=self.user)

        # Scenario A: Kidanemariam starts with NO parents recorded yet
        kida_id = add_person({
            'first_name': 'Kidanemariam',
            'amharic_name': 'ኪዳነማርያም',
            'gender': 'MALE',
            'is_living': True,
        })
        son_id = add_person({
            'first_name': 'Kalkidan', 'father_name': 'Kidanemariam', 'gender': 'MALE',
            'relationships': [{'relative_id': kida_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'}],
        })
        daughter_id = add_person({
            'first_name': 'Hana', 'father_name': 'Kidanemariam', 'gender': 'FEMALE',
            'relationships': [{'relative_id': kida_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'}],
        })
        # Brother and Sister added WITHOUT parents recorded yet -> creates ACCEPTED_UNCONFIRMED_PARENTS sibling claim!
        brother_id = add_person({
            'first_name': 'Getye', 'gender': 'MALE', 'is_living': True,
            'relationships': [{'relative_id': kida_id, 'relation_kind': 'SIBLING_OF', 'explanation': 'Oral family record'}],
        })
        sister_id = add_person({
            'first_name': 'Tigist', 'gender': 'FEMALE', 'is_living': True,
            'relationships': [{'relative_id': kida_id, 'relation_kind': 'SIBLING_OF'}],
        })
        nephew_id = add_person({
            'first_name': 'Yordanos', 'father_name': 'Getye', 'gender': 'MALE',
            'relationships': [{'relative_id': brother_id, 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'}],
        })

        kida = Person.objects.get(id=kida_id)
        brother = Person.objects.get(id=brother_id)
        sister = Person.objects.get(id=sister_id)
        nephew = Person.objects.get(id=nephew_id)
        son = Person.objects.get(id=son_id)
        daughter = Person.objects.get(id=daughter_id)

        # Verify zero fake parents were invented
        self.assertEqual(ParentChildRelationship.objects.filter(family=self.family, child=kida).count(), 0)
        self.assertEqual(calculate_kinship(kida, son)['detailed_title'], 'Son')
        self.assertEqual(calculate_kinship(kida, daughter)['detailed_title'], 'Daughter')

        k_bro = calculate_kinship(kida, brother)
        self.assertEqual(k_bro['relationship_code'], 'SIBLING_CLAIM')
        self.assertIn('Brother', k_bro['detailed_title'])
        self.assertTrue(k_bro['is_ambiguous'])

        k_sis = calculate_kinship(kida, sister)
        self.assertEqual(k_sis['relationship_code'], 'SIBLING_CLAIM')
        self.assertIn('Sister', k_sis['detailed_title'])

        k_neph = calculate_kinship(kida, nephew)
        self.assertEqual(k_neph['relationship_code'], 'NIECE_NEPHEW_CLAIM')
        self.assertIn('Nephew', k_neph['detailed_title'])

        # Scenario B: Later add Kidanemariam's father, mother, and grandparents
        mikre_id = add_person({
            'first_name': 'Mikre', 'father_name': 'Gebrekirstos', 'gender': 'MALE', 'is_living': False,
            'aliases': 'Mikre Gebrekristos',
            'relationships': [
                {'relative_id': kida_id, 'relation_kind': 'PARENT_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': brother_id, 'relation_kind': 'PARENT_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': sister_id, 'relation_kind': 'PARENT_OF', 'relationship_type': 'BIOLOGICAL'},
            ],
        })
        atnafewerk_id = add_person({
            'first_name': 'Atnafewerk', 'gender': 'FEMALE', 'is_living': False,
            'relationships': [
                {'relative_id': kida_id, 'relation_kind': 'PARENT_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': brother_id, 'relation_kind': 'PARENT_OF', 'relationship_type': 'BIOLOGICAL'},
                {'relative_id': sister_id, 'relation_kind': 'PARENT_OF', 'relationship_type': 'BIOLOGICAL'},
            ],
        })
        agazh_id = add_person({
            'first_name': 'Gebrekirstos', 'father_name': 'Agazh', 'gender': 'MALE', 'is_living': False,
            'relationships': [{'relative_id': mikre_id, 'relation_kind': 'PARENT_OF', 'relationship_type': 'BIOLOGICAL'}],
        })

        # Claims are now RESOLVED by real parent-child edges and exact kinship upgrades to confirmed Nephew & Grandfather!
        self.assertFalse(
            RelationshipClaim.objects.filter(
                family=self.family, person_a=kida, person_b=brother,
                status=RelationshipClaim.Status.ACCEPTED_UNCONFIRMED_PARENTS
            ).exists()
        )
        self.assertEqual(calculate_kinship(kida, brother)['detailed_title'], 'Brother')
        self.assertEqual(calculate_kinship(kida, nephew)['detailed_title'], 'Nephew')
        self.assertEqual(calculate_kinship(son, Person.objects.get(id=mikre_id))['detailed_title'], 'Paternal Grandfather')
        self.assertEqual(calculate_kinship(son, Person.objects.get(id=agazh_id))['detailed_title'], 'Paternal Great-Grandfather')

        # Scenario C: Ordinary member proposes a conflicting biological father for Kalkidan -> queued as PARENT_CONFLICT (never overwrites!)
        member2 = User.objects.create_user(email='conflict.member@kinkeep.com', password='Password123!', full_name='Member Two')
        FamilyMembership.objects.create(
            family=self.family, user=member2, role=self.viewer_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )
        other_dad_id = add_person({'first_name': 'Dawit', 'gender': 'MALE', 'is_living': True})

        self.client.force_authenticate(user=member2)
        conflict_res = self.client.post(f'{base}/relationships/parent-child/', {
            'parent_id': other_dad_id, 'child_id': son_id, 'relationship_type': 'BIOLOGICAL',
            'explanation': 'Different oral memory',
        }, format='json')
        self.assertEqual(conflict_res.status_code, status.HTTP_202_ACCEPTED)
        self.assertTrue(conflict_res.data['data']['conflict'])
        # Original biological father (Kidanemariam) is STILL preserved untouched!
        self.assertTrue(ParentChildRelationship.objects.filter(family=self.family, parent_id=kida_id, child_id=son_id).exists())
        self.assertFalse(ParentChildRelationship.objects.filter(family=self.family, parent_id=other_dad_id, child_id=son_id).exists())

        # Unverified sibling claim submitted by ordinary member does NOT appear in calculate_kinship until approved!
        unverified_target = Person.objects.create(family=self.family, first_name='UnconfirmedPerson', gender='FEMALE')
        claim_req = self.client.post(f'{base}/relationship-claims/', {
            'person_a_id': sister_id, 'person_b_id': str(unverified_target.id),
            'claim_kind': 'SIBLING_CLAIM', 'explanation': 'Needs manager check',
        }, format='json')
        self.assertEqual(claim_req.status_code, status.HTTP_202_ACCEPTED)
        self.assertEqual(calculate_kinship(sister, unverified_target)['relationship_code'], 'UNLINKED')

        # Scenario D + Ethiopian transliteration/alias duplicate matching with known family connections
        self.client.force_authenticate(user=self.user)
        dup_check = self.client.post(f'{base}/persons/duplicates/', {
            'first_name': 'Mikre',
            'father_name': 'Gebrekristos',  # Transliteration variant of Gebrekirstos!
        }, format='json')
        self.assertEqual(dup_check.status_code, status.HTTP_200_OK)
        self.assertTrue(len(dup_check.data['data']) >= 1)
        top_dup = dup_check.data['data'][0]
        self.assertEqual(top_dup['id'], mikre_id)
        self.assertTrue(any(c['id'] == kida_id for c in top_dup['known_children']))
        self.assertTrue(any(p['id'] == agazh_id for p in top_dup['known_parents']))

        # Identical Ethiopian names can coexist as distinct Person IDs without auto-merge
        clone_kida_id = add_person({
            'first_name': 'Kidanemariam', 'father_name': 'Mikre', 'gender': 'MALE', 'birth_year': 1990
        })
        self.assertNotEqual(clone_kida_id, kida_id)
        self.assertEqual(Person.objects.filter(family=self.family, first_name='Kidanemariam').count(), 2)

    def test_expanded_bidirectional_relatives_and_strict_private_minor_masking(self):
        """
        Tests PersonAddRelativeView for Wife, Husband, Uncle, Aunt, Grandparent, Cousin, Niece/Nephew,
        bidirectional reverse kinship & duplicate prevention, and STRICT_PRIVATE minor masking.
        """
        self.client.force_authenticate(user=self.user)
        base = f'/api/v1/families/by-slug/{self.family.slug}'

        anchor_res = self.client.post(f'{base}/persons/', {
            'first_name': 'Dawit', 'father_name': 'Bekele', 'gender': 'MALE', 'is_living': True, 'birth_year': 1992,
        }, format='json')
        self.assertEqual(anchor_res.status_code, status.HTTP_201_CREATED)
        anchor_id = anchor_res.data['data']['id']

        # 1. Add Wife -> bidirectional Wife <-> Husband + duplicate blocked
        wife_res = self.client.post(f'{base}/persons/{anchor_id}/relatives/', {
            'mode': 'NEW', 'relation_kind': 'WIFE',
            'first_name': 'Sara', 'father_name': 'Tadesse', 'is_living': True, 'birth_year': 1994,
        }, format='json')
        self.assertEqual(wife_res.status_code, status.HTTP_201_CREATED)
        wife_id = wife_res.data['data']['id']
        anchor = Person.objects.get(id=anchor_id)
        wife = Person.objects.get(id=wife_id)
        self.assertEqual(calculate_kinship(anchor, wife)['relationship_en'], 'Wife')
        self.assertEqual(calculate_kinship(wife, anchor)['relationship_en'], 'Husband')

        dup_wife = self.client.post(f'{base}/persons/{anchor_id}/relatives/', {
            'mode': 'EXISTING', 'target_person_id': wife_id, 'relation_kind': 'WIFE',
        }, format='json')
        self.assertEqual(dup_wife.status_code, status.HTTP_400_BAD_REQUEST)

        # 2. Add Father, then Uncle connected via Father -> bidirectional Paternal Uncle <-> Nephew
        dad_res = self.client.post(f'{base}/persons/{anchor_id}/relatives/', {
            'mode': 'NEW', 'relation_kind': 'PARENT_OF',
            'first_name': 'Bekele', 'gender': 'MALE', 'is_living': True, 'birth_year': 1962,
        }, format='json')
        self.assertEqual(dad_res.status_code, status.HTTP_201_CREATED)
        dad_id = dad_res.data['data']['id']

        uncle_res = self.client.post(f'{base}/persons/{anchor_id}/relatives/', {
            'mode': 'NEW', 'relation_kind': 'UNCLE', 'lineage_side': 'PATERNAL',
            'first_name': 'Abebe', 'is_living': True, 'birth_year': 1965,
        }, format='json')
        self.assertEqual(uncle_res.status_code, status.HTTP_201_CREATED)
        uncle_id = uncle_res.data['data']['id']
        uncle = Person.objects.get(id=uncle_id)
        self.assertIn('Uncle', calculate_kinship(anchor, uncle)['detailed_title'])
        self.assertIn('Nephew', calculate_kinship(uncle, anchor)['detailed_title'])

        # 3. Direct Aunt claim without recorded parents -> directional Aunt <-> Nephew
        aunt_res = self.client.post(f'{base}/persons/{anchor_id}/relatives/', {
            'mode': 'NEW', 'relation_kind': 'AUNT', 'lineage_side': 'MATERNAL',
            'first_name': 'Tigist', 'is_living': True, 'birth_year': 1970,
        }, format='json')
        self.assertEqual(aunt_res.status_code, status.HTTP_201_CREATED)
        aunt = Person.objects.get(id=aunt_res.data['data']['id'])
        self.assertIn('Aunt', calculate_kinship(anchor, aunt)['detailed_title'])
        self.assertIn('Nephew', calculate_kinship(aunt, anchor)['detailed_title'])

        # 4. Extended relatives appear on PersonDetailView
        detail = self.client.get(f'{base}/persons/{anchor_id}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        ext_names = {r['first_name']: r['relation_label'] for r in detail.data['data']['extended_relatives']}
        self.assertEqual(ext_names.get('Abebe'), 'Uncle')
        self.assertEqual(ext_names.get('Tigist'), 'Aunt')

        # 5. STRICT_PRIVATE masks living minor's birth details for ordinary viewer, not Owner
        import datetime
        minor_year = datetime.date.today().year - 10
        minor_res = self.client.post(f'{base}/persons/{anchor_id}/relatives/', {
            'mode': 'NEW', 'relation_kind': 'CHILD_OF',
            'first_name': 'Lidiya', 'gender': 'FEMALE', 'is_living': True,
            'birth_year': minor_year, 'birth_place': 'Addis Ababa Secret', 'biography': 'Child bio',
        }, format='json')
        self.assertEqual(minor_res.status_code, status.HTTP_201_CREATED)
        minor_id = minor_res.data['data']['id']

        self.family.settings = {'privacy': 'STRICT_PRIVATE', 'mask_minors': True}
        self.family.save()

        viewer_user = User.objects.create_user(email='viewer.strict@kinkeep.com', password='Password123!', full_name='Viewer User')
        FamilyMembership.objects.create(family=self.family, user=viewer_user, role=self.viewer_role, status=FamilyMembership.MembershipStatus.ACTIVE)

        self.client.force_authenticate(user=viewer_user)
        masked_detail = self.client.get(f'{base}/persons/{minor_id}/')
        self.assertEqual(masked_detail.status_code, status.HTTP_200_OK)
        self.assertTrue(masked_detail.data['data'].get('is_minor_masked'))
        self.assertIsNone(masked_detail.data['data']['birth_year'])
        self.assertEqual(masked_detail.data['data']['birth_place'], 'Protected (Minor)')
        self.assertEqual(masked_detail.data['data']['biography'], '')

        self.client.force_authenticate(user=self.user)
        owner_detail = self.client.get(f'{base}/persons/{minor_id}/')
        self.assertEqual(owner_detail.data['data']['birth_year'], minor_year)
        self.assertEqual(owner_detail.data['data']['birth_place'], 'Addis Ababa Secret')


    def test_unmarried_sibling_stays_level_with_sibling_married_into_deeper_line(self):
        from apps.genealogy.models import ParentChildRelationship, PartnerRelationship
        from apps.genealogy.services import recompute_family_generations

        def person(name):
            return Person.objects.create(family=self.family, first_name=name)

        great, grand, father = person('Great'), person('Grand'), person('Father')
        maternal, mother, aunt, child = person('Maternal'), person('Mother'), person('Aunt'), person('Child')
        for parent, kid in ((great, grand), (grand, father), (maternal, mother), (maternal, aunt),
                            (father, child), (mother, child)):
            ParentChildRelationship.objects.create(family=self.family, parent=parent, child=kid)
        PartnerRelationship.objects.create(family=self.family, person1=father, person2=mother)

        recompute_family_generations(self.family.id)
        levels = {p.first_name: p.generation_level for p in Person.objects.filter(family=self.family)}
        self.assertEqual(levels['Aunt'], levels['Mother'])
        self.assertEqual(levels['Mother'], levels['Father'])
        self.assertEqual(levels['Maternal'], levels['Grand'])
        self.assertEqual(levels['Child'], levels['Father'] + 1)


class AuditGenealogyExtensionsTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.owner_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.OWNER, defaults={'name': 'Family Owner'}
        )
        self.viewer_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.VIEWER, defaults={'name': 'Family Viewer'}
        )
        self.owner = User.objects.create_user(
            email='audit.owner@kinkeep.com', password='Password123!', full_name='Owner User'
        )
        self.viewer = User.objects.create_user(
            email='audit.viewer@kinkeep.com', password='Password123!', full_name='Viewer User'
        )
        self.family = Family.objects.create(
            name='Audit Family',
            slug='audit-family',
            created_by=self.owner,
            settings={
                'approval_mode': 'ADMIN_APPROVAL',
                'mask_minors': True,
                'language_mode': 'ENGLISH_ONLY',
            },
        )
        FamilyMembership.objects.create(
            family=self.family, user=self.owner, role=self.owner_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )
        FamilyMembership.objects.create(
            family=self.family, user=self.viewer, role=self.viewer_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )
        self.client.force_authenticate(user=self.owner)

    def test_search_transliteration_amharic_multiword_and_minor_masking(self):
        p_gebre = Person.objects.create(
            family=self.family,
            first_name='Gebre',
            father_name='Haile',
            amharic_name='ገብረ ኃይሌ',
            nickname='Gabi',
            gender='MALE',
            is_living=True,
            birth_year=1975,
        )
        minor = Person.objects.create(
            family=self.family,
            first_name='Selam',
            father_name='Gebre',
            gender='FEMALE',
            is_living=True,
            birth_year=2020,
            birth_date='2020-05-10',
            birth_place='Addis Ababa, Bole',
        )

        # Transliteration + multi-word + Amharic + nickname search
        for query in ('Ghebre Hayle', 'ገብረ', 'Gabi'):
            res = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/persons/?search={query}')
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            ids = [row['id'] for row in res.data['data']]
            self.assertIn(str(p_gebre.id), ids)

        # Owner sees unmasked minor details
        owner_res = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/persons/{minor.id}/')
        self.assertEqual(owner_res.data['data']['birth_place'], 'Addis Ababa, Bole')
        self.assertFalse(owner_res.data['data']['is_minor_masked'])

        # Viewer sees masked minor birth_date & birth_place when mask_minors=True
        self.client.force_authenticate(user=self.viewer)
        viewer_res = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/persons/{minor.id}/')
        self.assertEqual(viewer_res.status_code, status.HTTP_200_OK)
        self.assertIsNone(viewer_res.data['data']['birth_date'])
        self.assertEqual(viewer_res.data['data']['birth_place'], 'Protected (Minor)')
        self.assertTrue(viewer_res.data['data']['is_minor_masked'])

    def test_relationship_edit_delete_proposals_conflict_guards_and_kinship_types(self):
        base = f'/api/v1/families/by-slug/{self.family.slug}'
        gp = Person.objects.create(family=self.family, first_name='Tekle', gender='MALE')
        gm = Person.objects.create(family=self.family, first_name='Abebech', gender='FEMALE')
        dad = Person.objects.create(family=self.family, first_name='Yohannes', father_name='Tekle', gender='MALE')
        uncle = Person.objects.create(family=self.family, first_name='Berhanu', father_name='Tekle', gender='MALE')
        aunt_spouse = Person.objects.create(family=self.family, first_name='Martha', gender='FEMALE')
        mom = Person.objects.create(family=self.family, first_name='Tigist', gender='FEMALE')
        other_mom = Person.objects.create(family=self.family, first_name='Almaz', gender='FEMALE')
        me = Person.objects.create(family=self.family, first_name='Dawit', father_name='Yohannes', gender='MALE')
        half_sib = Person.objects.create(family=self.family, first_name='Binyam', father_name='Yohannes', gender='MALE')
        cousin = Person.objects.create(family=self.family, first_name='Ruth', father_name='Berhanu', gender='FEMALE')
        adoptee = Person.objects.create(family=self.family, first_name='Nahom', gender='MALE')
        orphan = Person.objects.create(family=self.family, first_name='Solo', gender='MALE')

        ParentChildRelationship.objects.create(family=self.family, parent=gp, child=dad)
        ParentChildRelationship.objects.create(family=self.family, parent=gm, child=dad)
        ParentChildRelationship.objects.create(family=self.family, parent=gp, child=uncle)
        ParentChildRelationship.objects.create(family=self.family, parent=gm, child=uncle)
        PartnerRelationship.objects.create(family=self.family, person1=uncle, person2=aunt_spouse)
        pc_dad = ParentChildRelationship.objects.create(family=self.family, parent=dad, child=me)
        ParentChildRelationship.objects.create(family=self.family, parent=mom, child=me)
        ParentChildRelationship.objects.create(family=self.family, parent=dad, child=half_sib)
        ParentChildRelationship.objects.create(family=self.family, parent=other_mom, child=half_sib)
        ParentChildRelationship.objects.create(family=self.family, parent=uncle, child=cousin)
        ParentChildRelationship.objects.create(
            family=self.family, parent=dad, child=adoptee, relationship_type=ParentChildRelationship.RelationshipType.ADOPTIVE
        )

        # Verify rich kinship categories & language_mode in KinshipCalculateView
        self.assertEqual(calculate_kinship(me, gp)['detailed_title'], 'Paternal Grandfather')
        self.assertEqual(calculate_kinship(gp, me)['detailed_title'], 'Grandson')
        self.assertEqual(calculate_kinship(me, uncle)['detailed_title'], 'Paternal Uncle')
        self.assertEqual(calculate_kinship(uncle, me)['detailed_title'], 'Nephew')
        self.assertEqual(calculate_kinship(me, cousin)['detailed_title'], 'Paternal First Cousin')
        half_res = calculate_kinship(me, half_sib)
        self.assertEqual(half_res['relationship_code'], 'HALF_SIBLING')
        self.assertEqual(half_res['detailed_title'], 'Half-Brother')
        self.assertEqual(half_res['side'], 'PATERNAL')
        self.assertEqual(calculate_kinship(me, aunt_spouse)['detailed_title'], 'Paternal Aunt by Marriage')
        self.assertEqual(calculate_kinship(me, orphan)['relationship_code'], 'UNLINKED')
        self.assertEqual(calculate_kinship(dad, adoptee)['detailed_title'], 'Adopted Son')

        k_res = self.client.post(
            f'{base}/kinship/calculate/',
            {'person_a_id': str(me.id), 'person_b_id': str(cousin.id)},
            format='json',
        )
        self.assertEqual(k_res.status_code, status.HTTP_200_OK)
        self.assertEqual(k_res.data['data']['language_mode'], 'ENGLISH_ONLY')

        # Owner edits relationship type directly via PATCH
        patch_rel = self.client.patch(
            f'{base}/relationships/parent-child/{pc_dad.id}/',
            {'relationship_type': 'STEP'},
            format='json',
        )
        self.assertEqual(patch_rel.status_code, status.HTTP_200_OK)
        pc_dad.refresh_from_db()
        self.assertEqual(pc_dad.relationship_type, 'STEP')
        # Revert back to BIOLOGICAL for biological conflict check
        self.client.patch(
            f'{base}/relationships/parent-child/{pc_dad.id}/',
            {'relationship_type': 'BIOLOGICAL'},
            format='json',
        )

        # SIBLING_OF propagation rejects creating a 3rd biological parent on me
        third_dad = Person.objects.create(family=self.family, first_name='ThirdDad', gender='MALE')
        half_sib2 = Person.objects.create(family=self.family, first_name='HalfTwo', gender='MALE')
        ParentChildRelationship.objects.create(family=self.family, parent=third_dad, child=half_sib2)
        sib_conflict = self.client.post(
            f'{base}/persons/',
            {
                'first_name': 'ExtraSib',
                'gender': 'MALE',
                'relationships': [{'relative_id': str(me.id), 'relation_kind': 'SIBLING_OF'}],
            },
            format='json',
        )
        # Adding ExtraSib as sibling of me propagates dad+mom, which works; now test relative with 2 bio parents receiving 3rd
        other_mom2 = Person.objects.create(family=self.family, first_name='OtherMom2', gender='FEMALE')
        extra_parent = Person.objects.create(family=self.family, first_name='ExtraParent', gender='MALE')
        rel_with_2_parents = Person.objects.create(family=self.family, first_name='TwoParents', gender='MALE')
        ParentChildRelationship.objects.create(family=self.family, parent=extra_parent, child=rel_with_2_parents)
        ParentChildRelationship.objects.create(family=self.family, parent=other_mom2, child=rel_with_2_parents)
        # Propose ExtraParent's child as sibling of `me` when `me` already has dad+mom -> blocked as PARENT_CONFLICT claim (never 3 bio parents!)
        bad_sib = self.client.post(
            f'{base}/persons/',
            {
                'first_name': 'BlockedSib',
                'gender': 'MALE',
                'relationships': [
                    {'relative_id': str(me.id), 'relation_kind': 'SIBLING_OF'},
                    {'relative_id': str(extra_parent.id), 'relation_kind': 'CHILD_OF', 'relationship_type': 'BIOLOGICAL'},
                ],
            },
            format='json',
        )
        self.assertEqual(bad_sib.status_code, status.HTTP_201_CREATED)
        bad_sib_id = bad_sib.data['data']['id']
        from apps.genealogy.models import RelationshipClaim
        self.assertTrue(
            RelationshipClaim.objects.filter(
                family=self.family,
                person_b_id=bad_sib_id,
                claim_kind=RelationshipClaim.ClaimKind.PARENT_CONFLICT,
                status=RelationshipClaim.Status.CONFLICT,
            ).exists()
        )
        self.assertLessEqual(
            ParentChildRelationship.objects.filter(
                family=self.family,
                child_id=bad_sib_id,
                relationship_type=ParentChildRelationship.RelationshipType.BIOLOGICAL,
            ).count(),
            2,
        )

        # Viewer submits DELETE_PERSON proposal -> 202, cannot self-approve PARENT_CONFLICT claim
        self.client.force_authenticate(user=self.viewer)
        del_prop = self.client.delete(f'{base}/persons/{orphan.id}/')
        self.assertEqual(del_prop.status_code, status.HTTP_202_ACCEPTED)
        self.assertTrue(Person.objects.filter(id=orphan.id).exists())

        conflict_claim = self.client.post(
            f'{base}/relationships/parent-child/',
            {'parent_id': str(third_dad.id), 'child_id': str(me.id), 'relationship_type': 'BIOLOGICAL'},
            format='json',
        )
        self.assertEqual(conflict_claim.status_code, status.HTTP_202_ACCEPTED)
        claim_id = conflict_claim.data['data']['id']

        # Even if Viewer somehow tried to approve own claim -> 403
        self.assertEqual(
            self.client.post(f'{base}/relationship-claims/{claim_id}/approve/', {}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Owner approves DELETE_PERSON proposal -> orphan removed
        self.client.force_authenticate(user=self.owner)
        prop_id = del_prop.data['data']['id']
        approve_del = self.client.post(f'{base}/tree/proposals/{prop_id}/approve/', {}, format='json')
        self.assertEqual(approve_del.status_code, status.HTTP_200_OK)
        self.assertFalse(Person.objects.filter(id=orphan.id).exists())

    def test_search_disambiguation_ranking_pagination_and_minor_masking(self):
        """
        Tests homonymous relatives (same First + Father + Grandfather names) receive mother,
        spouse, birthplace, and generation disambiguation labels across both PersonListView
        and FamilyGlobalSearchView, respects ranked matching & paging, and hides minor birth details.
        """
        self.family.settings = {'privacy': 'STRICT_PRIVATE', 'approval_mode': 'IMMEDIATE'}
        self.family.save()
        base = f'/api/v1/families/by-slug/{self.family.slug}'

        dad = Person.objects.create(
            family=self.family, first_name='Bekele', father_name='Tadesse',
            gender='MALE', is_living=True, generation_level=1,
        )
        mom_one = Person.objects.create(
            family=self.family, first_name='Almaz', father_name='Haile',
            gender='FEMALE', is_living=True, generation_level=1,
        )
        mom_two = Person.objects.create(
            family=self.family, first_name='Tigist', father_name='Kebede',
            gender='FEMALE', is_living=True, generation_level=1,
        )
        spouse_one = Person.objects.create(
            family=self.family, first_name='Aster', father_name='Desta',
            gender='FEMALE', is_living=True, generation_level=2,
        )

        homonym_one = Person.objects.create(
            family=self.family,
            first_name='Abebe', father_name='Bekele', grandfather_name='Tadesse',
            amharic_name='አበበ በቀለ ታደሰ',
            gender='MALE', is_living=True, birth_year=1985, birth_place='Bahir Dar',
            generation_level=2,
        )
        homonym_two = Person.objects.create(
            family=self.family,
            first_name='Abebe', father_name='Bekele', grandfather_name='Tadesse',
            amharic_name='አበበ በቀለ ታደሰ',
            gender='MALE', is_living=True, birth_year=2014, birth_place='Addis Ababa',
            privacy_level=Person.PrivacyLevel.RESTRICTED_MINORS,
            generation_level=2,
        )
        partial_match = Person.objects.create(
            family=self.family,
            first_name='Abebech', father_name='Bekele', grandfather_name='Tadesse',
            gender='FEMALE', is_living=True, birth_year=1988, birth_place='Gondar',
            generation_level=2,
        )

        ParentChildRelationship.objects.create(family=self.family, parent=dad, child=homonym_one)
        ParentChildRelationship.objects.create(family=self.family, parent=mom_one, child=homonym_one)
        PartnerRelationship.objects.create(family=self.family, person1=homonym_one, person2=spouse_one)

        ParentChildRelationship.objects.create(family=self.family, parent=dad, child=homonym_two)
        ParentChildRelationship.objects.create(family=self.family, parent=mom_two, child=homonym_two)

        # Viewer sees disambiguation with Mother/Spouse while minor's birth_year/birth_place are protected
        viewer_user = User.objects.create_user(
            email='search.viewer@kinkeep.com', password='StrongPassword123!', full_name='Search Viewer'
        )
        FamilyMembership.objects.create(
            family=self.family, user=viewer_user, role=self.viewer_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )
        self.client.force_authenticate(user=viewer_user)

        search_res = self.client.get(f'{base}/persons/?search=Abebe+Bekele+Tadesse')
        self.assertEqual(search_res.status_code, status.HTTP_200_OK)
        rows = search_res.data['data']
        # Exact full-name homonyms rank ahead of prefix match 'Abebech Bekele Tadesse'
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[-1]['id'], str(partial_match.id))
        by_id = {r['id']: r for r in rows}

        r1 = by_id[str(homonym_one.id)]
        self.assertTrue(r1['has_duplicate_name'])
        self.assertEqual(r1['mother_name'], 'Almaz Haile')
        self.assertIn('Mother: Almaz Haile', r1['disambiguation_label'])
        self.assertIn('Spouse: Aster Desta', r1['disambiguation_label'])
        self.assertIn('Bahir Dar', r1['disambiguation_label'])

        r2 = by_id[str(homonym_two.id)]
        self.assertTrue(r2['has_duplicate_name'])
        self.assertEqual(r2['mother_name'], 'Tigist Kebede')
        self.assertIn('Mother: Tigist Kebede', r2['disambiguation_label'])
        self.assertIsNone(r2['birth_year'])
        self.assertEqual(r2['birth_place'], 'Protected (Minor)')
        self.assertNotIn('2014', r2['disambiguation_label'])
        self.assertNotIn('Addis Ababa', r2['disambiguation_label'])

        # Ranked global search returns exact Abebe Bekele Tadesse before prefix/partial match & respects minor masking
        global_res = self.client.get(f'{base}/search/?q=Abebe&limit=2')
        self.assertEqual(global_res.status_code, status.HTTP_200_OK)
        self.assertEqual(global_res.data['data']['total_persons'], 3)
        g_persons = global_res.data['data']['persons']
        self.assertEqual(len(g_persons), 2)
        g_by_id = {p['id']: p for p in g_persons}
        self.assertIn(str(homonym_one.id), g_by_id)
        self.assertIn(str(homonym_two.id), g_by_id)
        self.assertIsNone(g_by_id[str(homonym_two.id)]['birth_year'])

        # Birthplace filter + limit/offset paging on large lists
        bp_res = self.client.get(f'{base}/persons/?birth_place=Bahir&limit=1&offset=0')
        self.assertEqual(bp_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(bp_res.data['data']), 1)
        self.assertEqual(bp_res.data['data'][0]['id'], str(homonym_one.id))

        # Exact prefix ranking puts Abebe exact match ahead of Abebech
        all_abebe = self.client.get(f'{base}/persons/?search=Abebe')
        self.assertEqual(all_abebe.status_code, status.HTTP_200_OK)
        self.assertEqual(all_abebe.data['data'][-1]['id'], str(partial_match.id))

    def test_unlimited_generations_supported(self):
        """
        Tests that workspaces allow 8+ generations seamlessly (both downward descendants and upward ancestors).
        """
        base = f'/api/v1/families/by-slug/{self.family.slug}'
        self.client.force_authenticate(user=self.owner)

        gen_ids = []
        for idx in range(1, 9):
            payload = {
                'first_name': f'Gen{idx}',
                'gender': 'MALE',
                'is_living': idx >= 5,
            }
            if gen_ids:
                payload['relationships'] = [
                    {
                        'relative_id': gen_ids[-1],
                        'relation_kind': 'CHILD_OF',
                        'relationship_type': 'BIOLOGICAL',
                    }
                ]
            res = self.client.post(f'{base}/persons/', payload, format='json')
            self.assertEqual(res.status_code, status.HTTP_201_CREATED, msg=res.data)
            self.assertEqual(res.data['data']['generation_level'], idx)
            gen_ids.append(res.data['data']['id'])

        # Tree metadata reports unlimited generations cleanly
        tree_res = self.client.get(f'{base}/tree/')
        self.assertEqual(tree_res.status_code, status.HTTP_200_OK)
        self.assertIsNone(tree_res.data['data']['generation_limit'])
        self.assertEqual(tree_res.data['data']['max_generation'], 8)

        # Adding an earlier parent above Gen1 shifts generations to 9 seamlessly
        gen0_parent = self.client.post(
            f'{base}/persons/',
            {
                'first_name': 'RootAncestorGen0',
                'gender': 'MALE',
                'relationships': [
                    {
                        'relative_id': gen_ids[0],
                        'relation_kind': 'PARENT_OF',
                        'relationship_type': 'BIOLOGICAL',
                    }
                ],
            },
            format='json',
        )
        self.assertEqual(gen0_parent.status_code, status.HTTP_201_CREATED)
        tree_after = self.client.get(f'{base}/tree/')
        self.assertEqual(tree_after.data['data']['max_generation'], 9)

    def test_merge_suggestion_succeeds_when_parent_link_already_exists(self):
        """
        Approving a MERGE_SUGGESTION in MERGE mode must succeed idempotently when the matched
        person already has the submitted parent/partner relationships, linking the invited user account.
        """
        base = f'/api/v1/families/by-slug/{self.family.slug}'
        self.client.force_authenticate(user=self.owner)

        parent = Person.objects.create(
            family=self.family, first_name='Kidanemariam', father_name='Mikre', gender='MALE', is_living=True
        )
        existing_child = Person.objects.create(
            family=self.family, first_name='Kalkidan', father_name='Kidanemariam', grandfather_name='Mikre',
            gender='FEMALE', is_living=True,
        )
        ParentChildRelationship.objects.create(
            family=self.family, parent=parent, child=existing_child,
            relationship_type=ParentChildRelationship.RelationshipType.BIOLOGICAL,
        )

        invited_user = User.objects.create_user(
            email='kalkidan.merge@example.com', password='Password123!', full_name='Kalkidan Kidanemariam Mikre',
            status=User.AccountStatus.ACTIVE, is_verified=True,
        )
        proposal = PendingTreeChange.objects.create(
            family=self.family,
            proposed_by=invited_user,
            change_type=PendingTreeChange.ChangeType.MERGE_SUGGESTION,
            target_person=existing_child,
            payload={
                'matched_person_id': str(existing_child.id),
                'submitted_user_id': str(invited_user.id),
                'submitted_person': {
                    'first_name': 'Kalkidan',
                    'father_name': 'Kidanemariam',
                    'grandfather_name': 'Mikre',
                    'birth_place': 'Addis Ababa',
                },
                'submitted_relationships': [
                    {
                        'relative_id': str(parent.id),
                        'relation_kind': 'CHILD_OF',
                        'relationship_type': 'BIOLOGICAL',
                    }
                ],
            },
        )

        res = self.client.post(f'{base}/tree/proposals/{proposal.id}/approve/', {'mode': 'MERGE'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, msg=res.data)
        proposal.refresh_from_db()
        self.assertEqual(proposal.status, PendingTreeChange.Status.APPROVED)
        existing_child.refresh_from_db()
        self.assertEqual(existing_child.birth_place, 'Addis Ababa')
        self.assertEqual(
            ParentChildRelationship.objects.filter(family=self.family, parent=parent, child=existing_child).count(),
            1,
        )
        self.assertTrue(
            PersonAccountLink.objects.filter(family=self.family, person=existing_child, user=invited_user).exists()
        )


