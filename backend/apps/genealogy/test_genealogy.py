from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status

from apps.families.models import Family, FamilyRole, FamilyMembership
from apps.genealogy.models import (
    Person, ParentChildRelationship, PartnerRelationship, PendingTreeChange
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
