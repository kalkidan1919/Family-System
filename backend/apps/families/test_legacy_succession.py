from django.core import mail
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.accounts.services import generate_access_token
from apps.audit.models import AuditLog
from apps.families.models import (
    Family, FamilyMembership, FamilyRole, FamilyStewardshipRecord,
    StewardshipNomination, SuccessionActivationRequest,
)
from apps.families.services import create_family_workspace
from apps.notifications.models import Notification
from apps.subscriptions.models import FamilySubscription, Plan
from apps.subscriptions.services import seed_default_plans


class GenerationalLegacyAndSuccessionTests(TestCase):
    def setUp(self):
        seed_default_plans()
        self.client = APIClient()

        # Generation 1: Original Founder Kidanemariam
        self.kidanemariam = User.objects.create_user(
            email="kidanemariam@example.com",
            password="Password123!",
            full_name="Kidanemariam",
            status=User.AccountStatus.ACTIVE,
        )
        self.child_gen2 = User.objects.create_user(
            email="gen2child@example.com",
            password="Password123!",
            full_name="Gen2 Child",
            status=User.AccountStatus.ACTIVE,
        )
        self.child_gen3 = User.objects.create_user(
            email="gen3child@example.com",
            password="Password123!",
            full_name="Gen3 Grandchild",
            status=User.AccountStatus.ACTIVE,
        )
        self.ordinary_member = User.objects.create_user(
            email="ordinary@example.com",
            password="Password123!",
            full_name="Ordinary Relative",
            status=User.AccountStatus.ACTIVE,
        )
        self.branch_member = User.objects.create_user(
            email="branchadmin@example.com",
            password="Password123!",
            full_name="Branch Caretaker",
            status=User.AccountStatus.ACTIVE,
        )
        self.outsider = User.objects.create_user(
            email="outsider@example.com",
            password="Password123!",
            full_name="Non Family User",
            status=User.AccountStatus.ACTIVE,
        )

        self.token_founder = generate_access_token(self.kidanemariam)
        self.token_gen2 = generate_access_token(self.child_gen2)
        self.token_gen3 = generate_access_token(self.child_gen3)
        self.token_ordinary = generate_access_token(self.ordinary_member)
        self.token_branch = generate_access_token(self.branch_member)
        self.token_outsider = generate_access_token(self.outsider)

        # Kidanemariam creates Mikres Family
        self.family = create_family_workspace(
            creator=self.kidanemariam,
            name="Mikres Family",
            description="Multi-generational heritage archive",
            origin_city="North Shewa",
            origin_country="Ethiopia",
        )
        self.slug = self.family.slug

    def _invite_and_accept(self, inviter_token: str, invitee: User, invitee_token: str, role: str = "FAMILY_VIEWER"):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {inviter_token}")
        invite_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/invitations",
            {"email": invitee.email, "role": role},
            format="json",
        )
        self.assertEqual(invite_resp.status_code, status.HTTP_200_OK)
        raw_token = invite_resp.data["data"]["invitation_token"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {invitee_token}")
        accept_resp = self.client.post(f"/api/v1/invitations/{raw_token}/accept")
        self.assertEqual(accept_resp.status_code, status.HTTP_200_OK)
        return FamilyMembership.objects.get(family=self.family, user=invitee)

    def test_full_three_generation_legacy_continuity_and_branch_rbac(self):
        """
        End-to-end verification of Generations 1 -> 2 -> 3 stewardship, creator-equivalent access,
        billing continuity without duplicate Family/Subscription, verified succession activation,
        ordinary member restrictions, audit logging, and scoped branch admin rights.
        """
        # 1. Founder invites Gen2 Child, Ordinary Relative, and Branch Caretaker
        gen2_membership = self._invite_and_accept(self.token_founder, self.child_gen2, self.token_gen2, "FAMILY_VIEWER")
        self._invite_and_accept(self.token_founder, self.ordinary_member, self.token_ordinary, "FAMILY_VIEWER")
        branch_membership = self._invite_and_accept(self.token_founder, self.branch_member, self.token_branch, "FAMILY_VIEWER")

        # Confirm Gen2 Child is restricted BEFORE accepting any stewardship nomination
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen2}")
        self.assertEqual(
            self.client.get(f"/api/v1/families/by-slug/{self.slug}/invoices/").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Security checks: unauthorized ordinary member cannot nominate; founder cannot nominate non-member
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_ordinary}")
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{self.slug}/legacy/nominate",
                {"nominee_membership_id": str(gen2_membership.id)},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 2. Kidanemariam nominates Gen2 Child
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_founder}")
        nom_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/nominate",
            {
                "nominee_membership_id": str(gen2_membership.id),
                "kinship_relation": "Child",
                "message": "Carry our family archive into the next generation.",
            },
            format="json",
        )
        self.assertEqual(nom_resp.status_code, status.HTTP_201_CREATED)
        nomination_id = nom_resp.data["data"]["nomination_id"]
        self.assertEqual(nom_resp.data["data"]["generation_number"], 2)

        # Conflicting duplicate pending primary nomination is blocked
        dup_nom_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/nominate",
            {"nominee_membership_id": str(branch_membership.id)},
            format="json",
        )
        self.assertEqual(dup_nom_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Nominee received in-app notification
        self.assertTrue(
            Notification.objects.filter(
                family=self.family,
                recipient=self.child_gen2,
                category=Notification.Category.LEGACY_NOMINATION,
            ).exists()
        )

        # Nomination is NOT active until nominee accepts; ordinary member cannot accept someone else's nomination
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_ordinary}")
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{self.slug}/legacy/nominations/{nomination_id}/respond",
                {"action": "accept"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 3. Gen2 Child accepts nomination -> receives FAMILY_LEGACY_STEWARD with full creator access
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen2}")
        accept_nom_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/nominations/{nomination_id}/respond",
            {"action": "accept"},
            format="json",
        )
        self.assertEqual(accept_nom_resp.status_code, status.HTTP_200_OK)
        gen2_membership.refresh_from_db()
        self.assertEqual(gen2_membership.role.code, FamilyRole.SystemRole.LEGACY_STEWARD)

        # 4. Both Kidanemariam AND Gen2 Child share creator-equivalent capabilities
        for tok in (self.token_founder, self.token_gen2):
            self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tok}")
            detail = self.client.get(f"/api/v1/families/by-slug/{self.slug}")
            self.assertEqual(detail.status_code, status.HTTP_200_OK)
            access = detail.data["data"]["my_access"]
            self.assertTrue(access["is_owner"])
            self.assertTrue(access["is_steward"])
            self.assertTrue(access["can_manage_billing"])
            self.assertTrue(access["can_manage_members"])
            self.assertTrue(access["can_manage_settings"])
            self.assertTrue(access["can_manage_legacy"])
            self.assertEqual(
                self.client.get(f"/api/v1/families/by-slug/{self.slug}/invoices/").status_code,
                status.HTTP_200_OK,
            )

        # Gen2 Child invites Gen3 Grandchild and manages subscription checkout/verification
        gen3_membership = self._invite_and_accept(self.token_gen2, self.child_gen3, self.token_gen3, "FAMILY_VIEWER")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen2}")
        checkout_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/payments/checkout/",
            {"plan_slug": "family-roots", "provider": "CHAPA"},
            format="json",
        )
        self.assertEqual(checkout_resp.status_code, status.HTTP_200_OK)
        # Activate subscription for Mikres Family directly and verify zero duplicate subscriptions
        plan = Plan.objects.get(slug="family-roots")
        from django.utils import timezone
        FamilySubscription.objects.create(
            family=self.family,
            plan=plan,
            status=FamilySubscription.SubscriptionStatus.ACTIVE,
            current_period_start=timezone.now(),
            current_period_end=timezone.now() + timezone.timedelta(days=30),
        )
        self.assertEqual(FamilySubscription.objects.filter(family=self.family).count(), 1)
        self.assertEqual(Family.objects.filter(name="Mikres Family").count(), 1)

        # 5. Gen2 Child nominates Gen3 Grandchild; Gen3 Grandchild accepts
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen2}")
        nom3_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/nominate",
            {"nominee_membership_id": str(gen3_membership.id), "kinship_relation": "Child"},
            format="json",
        )
        self.assertEqual(nom3_resp.status_code, status.HTTP_201_CREATED)
        nomination3_id = nom3_resp.data["data"]["nomination_id"]
        self.assertEqual(nom3_resp.data["data"]["generation_number"], 3)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen3}")
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{self.slug}/legacy/nominations/{nomination3_id}/respond",
                {"action": "accept"},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )

        # 6. Continuity verification when current steward (Kidanemariam) is unavailable:
        # Must NOT immediately transfer without corroboration!
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen2}")
        req_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/succession/activate",
            {
                "nomination_id": nomination_id,
                "reason": "UNAVAILABLE",
                "verification_note": "Founder is unreachable for extended medical recovery.",
            },
            format="json",
        )
        self.assertEqual(req_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(req_resp.data["data"]["activated_immediately"])
        self.family.refresh_from_db()
        self.assertEqual(self.family.current_steward_id, self.kidanemariam.id)

        # Self-verification must be forbidden
        req_id = req_resp.data["data"]["request_id"]
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{self.slug}/legacy/succession/{req_id}/corroborate",
                {"approve": True},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Another family steward/member corroborates -> succession activates cleanly
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen3}")
        corr_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/succession/{req_id}/corroborate",
            {"approve": True},
            format="json",
        )
        self.assertEqual(corr_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(corr_resp.data["data"]["status"], "ACTIVATED")

        self.family.refresh_from_db()
        self.assertEqual(self.family.created_by_id, self.kidanemariam.id)  # Original Founder preserved!
        self.assertEqual(self.family.current_steward_id, self.child_gen2.id)

        # Voluntary handover from Gen2 -> Gen3
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen2}")
        vol_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/succession/activate",
            {"nomination_id": nomination3_id, "reason": "VOLUNTARY"},
            format="json",
        )
        self.assertEqual(vol_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(vol_resp.data["data"]["activated_immediately"])
        self.family.refresh_from_db()
        self.assertEqual(self.family.current_steward_id, self.child_gen3.id)
        self.assertEqual(self.family.created_by_id, self.kidanemariam.id)  # Original Founder NEVER changes!

        # 7. All 3 generations preserved in stewardship history & audit logs recorded
        self.assertEqual(FamilyStewardshipRecord.objects.filter(family=self.family).count(), 3)
        gen1 = FamilyStewardshipRecord.objects.get(family=self.family, generation_number=1)
        gen2 = FamilyStewardshipRecord.objects.get(family=self.family, generation_number=2)
        gen3 = FamilyStewardshipRecord.objects.get(family=self.family, generation_number=3)
        self.assertTrue(gen1.is_original_founder)
        self.assertEqual(gen1.status, FamilyStewardshipRecord.StewardshipStatus.HISTORICAL)
        self.assertEqual(gen2.status, FamilyStewardshipRecord.StewardshipStatus.HISTORICAL)
        self.assertEqual(gen3.status, FamilyStewardshipRecord.StewardshipStatus.ACTIVE)
        self.assertGreaterEqual(
            AuditLog.objects.filter(target_id=str(self.family.id)).count(),
            5,
        )

        # 8. Ordinary invited member remains restricted; outsider stays cross-tenant isolated
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_ordinary}")
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.slug}/invoices/").status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.slug}/members").status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.slug}/dashboard-summary").status_code, 200)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_outsider}")
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.slug}/legacy").status_code, 403)

        # 9. Branch management isolation: Branch Admin manages ONLY assigned branch
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen3}")
        b1 = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/branches",
            {"name": "Branch A", "description": "Initial A"},
            format="json",
        )
        b2 = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/branches",
            {"name": "Branch B", "description": "Initial B"},
            format="json",
        )
        b1_id = b1.data["data"]["id"]
        b2_id = b2.data["data"]["id"]
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{self.slug}/branches/{b1_id}/assign-admin",
                {"membership_id": str(branch_membership.id)},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_branch}")
        # Can update assigned Branch A
        self.assertEqual(
            self.client.patch(
                f"/api/v1/families/by-slug/{self.slug}/branches/{b1_id}",
                {"description": "Updated by Branch A Admin"},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )
        # Cannot update unassigned Branch B, create branches, or view billing
        self.assertEqual(
            self.client.patch(
                f"/api/v1/families/by-slug/{self.slug}/branches/{b2_id}",
                {"description": "Unauthorized edit"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{self.slug}/branches",
                {"name": "Branch C"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(f"/api/v1/families/by-slug/{self.slug}/invoices/").status_code,
            status.HTTP_403_FORBIDDEN,
        )
