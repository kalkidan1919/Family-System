from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.accounts.services import generate_access_token
from apps.audit.models import AuditLog
from apps.families.models import Family, FamilyMembership, FamilyRole, FamilyStewardshipRecord
from apps.families.services import create_family_workspace
from apps.genealogy.models import CrossSpacePersonLink, Person, PersonAccountLink
from apps.genealogy.services import calculate_kinship
from apps.notifications.models import Notification
from apps.subscriptions.models import FamilySubscription, Plan
from apps.subscriptions.services import seed_default_plans


class CrossSpacePersonIdentityLinkingTests(TestCase):
    def setUp(self):
        seed_default_plans()
        self.client = APIClient()

        # Users
        self.kidanemariam = User.objects.create_user(
            email="kidanemariam@example.com",
            password="Password123!",
            full_name="Kidanemariam Dawit",
            status=User.AccountStatus.ACTIVE,
        )
        self.atnafework_owner = User.objects.create_user(
            email="atnafework@example.com",
            password="Password123!",
            full_name="Atnafework Dagne",
            status=User.AccountStatus.ACTIVE,
        )
        self.viewer_user = User.objects.create_user(
            email="viewer@example.com",
            password="Password123!",
            full_name="Ordinary Viewer",
            status=User.AccountStatus.ACTIVE,
        )
        self.outsider_user = User.objects.create_user(
            email="outsider@example.com",
            password="Password123!",
            full_name="Outsider User",
            status=User.AccountStatus.ACTIVE,
        )

        # Space A: Mikres Family (Kidanemariam is Owner)
        self.mikres = create_family_workspace(
            creator=self.kidanemariam,
            name="Mikres Family",
            origin_city="North Shewa",
            origin_country="Ethiopia",
        )
        # Space B: Atnafework Dagne Family (Atnafework is Owner; Kidanemariam is an active member + Admin)
        self.atnafework = create_family_workspace(
            creator=self.atnafework_owner,
            name="Atnafework Dagne Family",
            origin_city="Gondar",
            origin_country="Ethiopia",
        )

        admin_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.ADMIN)
        viewer_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.VIEWER)

        FamilyMembership.objects.create(
            family=self.atnafework,
            user=self.kidanemariam,
            role=admin_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )
        FamilyMembership.objects.create(
            family=self.mikres,
            user=self.viewer_user,
            role=viewer_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )
        FamilyMembership.objects.create(
            family=self.atnafework,
            user=self.viewer_user,
            role=viewer_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )

        # Third inaccessible workspace
        self.private_other = create_family_workspace(
            creator=self.outsider_user,
            name="Private Other Space",
            origin_city="Jimma",
            origin_country="Ethiopia",
        )

        # Independent subscriptions
        plan = Plan.objects.get(slug="free-heritage")
        from django.utils import timezone
        FamilySubscription.objects.create(
            family=self.mikres, plan=plan, status=FamilySubscription.SubscriptionStatus.ACTIVE,
            current_period_start=timezone.now(), current_period_end=timezone.now() + timezone.timedelta(days=30),
        )
        FamilySubscription.objects.create(
            family=self.atnafework, plan=plan, status=FamilySubscription.SubscriptionStatus.ACTIVE,
            current_period_start=timezone.now(), current_period_end=timezone.now() + timezone.timedelta(days=30),
        )

        # Two separate Person records representing Kidanemariam in both spaces
        self.person_kida_mikres = Person.objects.create(
            family=self.mikres,
            first_name="Kidanemariam",
            father_name="Dawit",
            gender=Person.Gender.MALE,
            birth_year=1972,
            biography="Paternal archive profile.",
        )
        self.person_kida_atnafework = Person.objects.create(
            family=self.atnafework,
            first_name="Kidanemariam",
            father_name="Dawit",
            gender=Person.Gender.MALE,
            birth_year=1972,
            biography="Maternal archive profile.",
        )
        self.person_same_space = Person.objects.create(
            family=self.mikres,
            first_name="Bekele",
            father_name="Dawit",
            gender=Person.Gender.MALE,
        )
        self.person_outsider = Person.objects.create(
            family=self.private_other,
            first_name="External",
            father_name="Person",
        )

        # Existing PersonAccountLink stays completely separate per Family Space
        self.pal_mikres = PersonAccountLink.objects.create(
            family=self.mikres,
            person=self.person_kida_mikres,
            user=self.kidanemariam,
            is_verified=True,
        )

        self.tok_kida = generate_access_token(self.kidanemariam)
        self.tok_atnafework = generate_access_token(self.atnafework_owner)
        self.tok_viewer = generate_access_token(self.viewer_user)
        self.tok_outsider = generate_access_token(self.outsider_user)

    def _enable_cross_space(self, family: Family, linking=True, discovery=False):
        family.settings["allow_cross_space_linking"] = linking
        family.settings["allow_cross_space_discovery"] = discovery
        family.save(update_fields=["settings"])

    def test_defaults_and_model_database_constraints(self):
        """Verifies opt-in default False settings and model/PostgreSQL constraints."""
        self.assertFalse(self.mikres.settings.get("allow_cross_space_linking", True))
        self.assertFalse(self.mikres.settings.get("allow_cross_space_discovery", True))

        # Self-link disallowed
        with self.assertRaises(ValidationError):
            CrossSpacePersonLink.objects.create(
                person_a=self.person_kida_mikres,
                family_a=self.mikres,
                person_b=self.person_kida_mikres,
                family_b=self.atnafework,
                requested_by=self.kidanemariam,
            )

        # Same-family link disallowed
        with self.assertRaises(ValidationError):
            CrossSpacePersonLink.objects.create(
                person_a=self.person_kida_mikres,
                family_a=self.mikres,
                person_b=self.person_same_space,
                family_b=self.mikres,
                requested_by=self.kidanemariam,
            )

        # Mismatched person/family rejected by clean() AND PostgreSQL composite FK
        with self.assertRaises(ValidationError):
            CrossSpacePersonLink.objects.create(
                person_a=self.person_kida_mikres,
                family_a=self.atnafework,  # wrong family!
                person_b=self.person_kida_atnafework,
                family_b=self.mikres,
                requested_by=self.kidanemariam,
            )

    def test_settings_enforcement_and_full_two_sided_approval_and_revoke(self):
        """
        Tests disabled settings rejection, request creation, distinct two-sided approvals,
        duplicate & reverse-duplicate blocking, revocation, audit logs, and preservation
        of Person records, PersonAccountLink, succession, and subscriptions.
        """
        # 1. Blocked while settings are False on one or both spaces
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tok_kida}")
        disabled_res = self.client.post(
            "/api/v1/network/identity-links/",
            {
                "person_a_id": str(self.person_kida_mikres.id),
                "person_b_id": str(self.person_kida_atnafework.id),
            },
            format="json",
        )
        self.assertEqual(disabled_res.status_code, status.HTTP_403_FORBIDDEN)

        # Enable only Mikres -> still blocked because Atnafework has it disabled
        self._enable_cross_space(self.mikres, linking=True)
        one_side_res = self.client.post(
            "/api/v1/network/identity-links/",
            {
                "person_a_id": str(self.person_kida_mikres.id),
                "person_b_id": str(self.person_kida_atnafework.id),
            },
            format="json",
        )
        self.assertEqual(one_side_res.status_code, status.HTTP_403_FORBIDDEN)

        # Enable both spaces
        self._enable_cross_space(self.atnafework, linking=True)

        # 2. Cannot link inaccessible Person or same-space Person
        inaccessible_res = self.client.post(
            "/api/v1/network/identity-links/",
            {
                "person_a_id": str(self.person_kida_mikres.id),
                "person_b_id": str(self.person_outsider.id),
            },
            format="json",
        )
        self.assertEqual(inaccessible_res.status_code, status.HTTP_403_FORBIDDEN)

        same_fam_res = self.client.post(
            "/api/v1/network/identity-links/",
            {
                "person_a_id": str(self.person_kida_mikres.id),
                "person_b_id": str(self.person_same_space.id),
            },
            format="json",
        )
        self.assertEqual(same_fam_res.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. Kidanemariam submits valid link request across both his spaces
        create_res = self.client.post(
            "/api/v1/network/identity-links/",
            {
                "person_a_id": str(self.person_kida_mikres.id),
                "person_b_id": str(self.person_kida_atnafework.id),
                "verification_note": "Both profiles represent Kidanemariam Dawit across paternal and maternal spaces.",
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        link_id = create_res.data["data"]["id"]
        self.assertEqual(create_res.data["data"]["status"], "PENDING")
        self.assertFalse(create_res.data["data"]["approved_a"])
        self.assertFalse(create_res.data["data"]["approved_b"])

        # Duplicate and reverse-duplicate pending requests are blocked
        self.assertEqual(
            self.client.post(
                "/api/v1/network/identity-links/",
                {
                    "person_a_id": str(self.person_kida_mikres.id),
                    "person_b_id": str(self.person_kida_atnafework.id),
                },
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/network/identity-links/",
                {
                    "person_a_id": str(self.person_kida_atnafework.id),
                    "person_b_id": str(self.person_kida_mikres.id),
                },
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # 4. Unauthorized Viewer cannot approve (403); Outsider cannot list (403)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tok_viewer}")
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{self.mikres.slug}/cross-space-links/{link_id}/approve/",
                {}, format="json"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tok_outsider}")
        self.assertEqual(
            self.client.get(f"/api/v1/families/by-slug/{self.mikres.slug}/cross-space-links/").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 5. First space (Mikres) Owner approves -> still PENDING!
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tok_kida}")
        app_a = self.client.post(
            f"/api/v1/families/by-slug/{self.mikres.slug}/cross-space-links/{link_id}/approve/",
            {}, format="json"
        )
        self.assertEqual(app_a.status_code, status.HTTP_200_OK)
        self.assertEqual(app_a.data["data"]["status"], "PENDING")
        self.assertTrue(app_a.data["data"]["approved_a"])
        self.assertFalse(app_a.data["data"]["approved_b"])

        # Same user (Kidanemariam, who is also Admin in Atnafework) CANNOT self-approve the second side!
        same_user_second = self.client.post(
            f"/api/v1/families/by-slug/{self.atnafework.slug}/cross-space-links/{link_id}/approve/",
            {}, format="json"
        )
        self.assertEqual(same_user_second.status_code, status.HTTP_403_FORBIDDEN)

        # Distinct manager of second space (Atnafework Owner) approves -> becomes APPROVED!
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tok_atnafework}")
        app_b = self.client.post(
            f"/api/v1/families/by-slug/{self.atnafework.slug}/cross-space-links/{link_id}/approve/",
            {}, format="json"
        )
        self.assertEqual(app_b.status_code, status.HTTP_200_OK)
        self.assertEqual(app_b.data["data"]["status"], "APPROVED")
        self.assertTrue(app_b.data["data"]["approved_a"])
        self.assertTrue(app_b.data["data"]["approved_b"])

        # 6. Verify zero merging, preserved single-space kinship, subscriptions, succession, & PersonAccountLink
        self.assertEqual(Person.objects.filter(id__in=[self.person_kida_mikres.id, self.person_kida_atnafework.id]).count(), 2)
        self.assertEqual(self.person_kida_mikres.biography, "Paternal archive profile.")
        self.assertEqual(self.person_kida_atnafework.biography, "Maternal archive profile.")
        self.assertEqual(FamilySubscription.objects.count(), 2)
        self.assertEqual(FamilyStewardshipRecord.objects.filter(family=self.mikres).count(), 1)
        self.assertEqual(FamilyStewardshipRecord.objects.filter(family=self.atnafework).count(), 1)
        self.assertTrue(PersonAccountLink.objects.filter(id=self.pal_mikres.id, is_verified=True).exists())
        self.assertEqual(
            calculate_kinship(self.person_kida_mikres, self.person_kida_atnafework)["relationship_code"],
            "CROSS_FAMILY",
        )

        # Verify minimal privacy-safe list response (no private stories/contacts leaked)
        list_res = self.client.get(f"/api/v1/families/by-slug/{self.atnafework.slug}/cross-space-links/")
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        item = list_res.data["data"][0]
        self.assertNotIn("biography", item["person_a"])
        self.assertNotIn("email", str(item))

        # 7. Either space can revoke the approved link
        revoke_res = self.client.post(
            f"/api/v1/families/by-slug/{self.atnafework.slug}/cross-space-links/{link_id}/revoke/",
            {"review_note": "Testing revocation."}, format="json"
        )
        self.assertEqual(revoke_res.status_code, status.HTTP_200_OK)
        self.assertEqual(revoke_res.data["data"]["status"], "REVOKED")
        self.assertTrue(AuditLog.objects.filter(action=AuditLog.ActionCategory.CROSS_SPACE_LINK_REVOKED, target_id=link_id).exists())

    def test_rejection_flow_and_re_request(self):
        """Tests rejection by either space cleanly marks link REJECTED and allows a subsequent fresh request."""
        self._enable_cross_space(self.mikres, linking=True)
        self._enable_cross_space(self.atnafework, linking=True)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tok_kida}")
        req_res = self.client.post(
            "/api/v1/network/identity-links/",
            {
                "person_a_id": str(self.person_kida_mikres.id),
                "person_b_id": str(self.person_kida_atnafework.id),
            },
            format="json",
        )
        self.assertEqual(req_res.status_code, status.HTTP_201_CREATED)
        link_id = req_res.data["data"]["id"]

        # Reject from Atnafework space
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tok_atnafework}")
        rej_res = self.client.post(
            f"/api/v1/families/by-slug/{self.atnafework.slug}/cross-space-links/{link_id}/reject/",
            {"review_note": "Need birth year confirmation."}, format="json"
        )
        self.assertEqual(rej_res.status_code, status.HTTP_200_OK)
        self.assertEqual(rej_res.data["data"]["status"], "REJECTED")
        self.assertTrue(AuditLog.objects.filter(action=AuditLog.ActionCategory.CROSS_SPACE_LINK_REJECTED, target_id=link_id).exists())

        # Can re-request cleanly after rejection
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tok_kida}")
        re_req = self.client.post(
            "/api/v1/network/identity-links/",
            {
                "person_a_id": str(self.person_kida_mikres.id),
                "person_b_id": str(self.person_kida_atnafework.id),
                "verification_note": "Resubmitted with verified details.",
            },
            format="json",
        )
        self.assertEqual(re_req.status_code, status.HTTP_201_CREATED)
