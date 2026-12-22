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
        self.second_member = User.objects.create_user(
            email="secondmember@example.com",
            password="Password123!",
            full_name="Second Relative",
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
        self.token_second = generate_access_token(self.second_member)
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

    def test_full_three_generation_legacy_continuity_and_option_a_nomination(self):
        """
        End-to-end verification of Generations 1 -> 2 -> 3 stewardship, creator-equivalent access,
        billing continuity without duplicate Family/Subscription, verified succession activation,
        ordinary member restrictions, and audit logging.
        """
        # 1. Founder invites Gen2 Child, Ordinary Relative, and Second Relative
        gen2_membership = self._invite_and_accept(self.token_founder, self.child_gen2, self.token_gen2, "FAMILY_VIEWER")
        self._invite_and_accept(self.token_founder, self.ordinary_member, self.token_ordinary, "FAMILY_VIEWER")
        second_membership = self._invite_and_accept(self.token_founder, self.second_member, self.token_second, "FAMILY_VIEWER")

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
            {"nominee_membership_id": str(second_membership.id)},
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
        import json
        import os
        from io import BytesIO
        from unittest.mock import patch

        class _FakeChapaResp:
            def __init__(self, body):
                self._buf = BytesIO(json.dumps(body).encode("utf-8"))

            def read(self):
                return self._buf.read()

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        with patch.dict(os.environ, {"CHAPA_SECRET_KEY": "CHASECK_TEST-stewardtest123"}):
            with patch(
                "urllib.request.urlopen",
                return_value=_FakeChapaResp({"status": "success", "data": {"checkout_url": "https://checkout.chapa.co/checkout/payment/steward-test"}}),
            ):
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

        # 6. Continuity verification for sensitive claim (INCAPACITATED):
        # Must NOT automatically approve without review safeguards!
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen2}")
        req_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/succession/activate",
            {
                "nomination_id": nomination_id,
                "reason": "INCAPACITATED",
                "verification_note": "Founder is unable to access the account during extended medical recovery.",
                "supporting_evidence": "Hospital admission verification letter #4412.",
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

        # 9. Confirm Family Branches feature is completely removed
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_gen3}")
        legacy_resp = self.client.get(f"/api/v1/families/by-slug/{self.slug}/legacy")
        self.assertEqual(legacy_resp.status_code, status.HTTP_200_OK)
        self.assertNotIn("branches", legacy_resp.data["data"])
        self.assertEqual(
            self.client.get(f"/api/v1/families/by-slug/{self.slug}/branches").status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_option_b_nominate_successor_during_invitation_and_revoke_change(self):
        """
        Verify Option B (Nominate During Member Invitation) and Option A Revoke / Change:
        - Non-steward FAMILY_ADMIN cannot nominate via invitation (403).
        - Unregistered invitee gets a pending StewardshipNomination with awaiting_invitation_acceptance=True.
        - Revoking or declining the invitation cancels/declines the linked nomination so they never become successor.
        - Accepting invitation links the user & sends in-app Notification, but does NOT transfer stewardship until
          explicitly accepted on Family Legacy.
        - Revoking a pending nomination allows changing/nominating someone else cleanly.
        """
        # 1. Non-steward FAMILY_ADMIN is forbidden from nominating via invitation
        self._invite_and_accept(self.token_founder, self.ordinary_member, self.token_ordinary, "FAMILY_ADMIN")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_ordinary}")
        denied_invite = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/invitations",
            {
                "full_name": "Future Steward Child",
                "email": "futurechild@example.com",
                "role": "FAMILY_VIEWER",
                "nominate_as_steward": True,
            },
            format="json",
        )
        self.assertEqual(denied_invite.status_code, status.HTTP_403_FORBIDDEN)

        # 2. Founder invites unregistered person with nominate_as_steward=True
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_founder}")
        inv_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/invitations",
            {
                "full_name": "Future Steward Child",
                "email": "futurechild@example.com",
                "role": "FAMILY_VIEWER",
                "kinship_relation": "Child",
                "nominate_as_steward": True,
            },
            format="json",
        )
        self.assertEqual(inv_resp.status_code, status.HTTP_200_OK)
        nom_id_1 = inv_resp.data["data"]["steward_nomination_id"]
        inv_id_1 = inv_resp.data["data"]["invitation_id"]
        self.assertIsNotNone(nom_id_1)

        # Duplicate pending primary nomination while invite-nomination is pending is blocked
        gen2_membership = self._invite_and_accept(self.token_founder, self.child_gen2, self.token_gen2, "FAMILY_VIEWER")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_founder}")
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{self.slug}/legacy/nominate",
                {"nominee_membership_id": str(gen2_membership.id)},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Legacy overview displays Pending + awaiting_invitation_acceptance=True + Revoked after invite deletion
        legacy_before = self.client.get(f"/api/v1/families/by-slug/{self.slug}/legacy")
        self.assertEqual(legacy_before.data["data"]["nominations"][0]["status_label"], "Pending")
        self.assertTrue(legacy_before.data["data"]["nominations"][0]["awaiting_invitation_acceptance"])

        # Inviting -> revoking invitation revokes the linked nomination
        del_resp = self.client.delete(f"/api/v1/families/by-slug/{self.slug}/invitations/{inv_id_1}")
        self.assertEqual(del_resp.status_code, status.HTTP_200_OK)
        nom_obj_1 = StewardshipNomination.objects.get(id=nom_id_1)
        self.assertEqual(nom_obj_1.status, StewardshipNomination.NominationStatus.REVOKED)

        # 3. Re-invite with nominate_as_steward=True, then future child registers & declines invitation -> nomination DECLINED
        inv_resp_2 = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/invitations",
            {
                "full_name": "Future Steward Child",
                "email": "futurechild@example.com",
                "role": "FAMILY_VIEWER",
                "nominate_as_steward": True,
            },
            format="json",
        )
        self.assertEqual(inv_resp_2.status_code, status.HTTP_200_OK)
        raw_token_2 = inv_resp_2.data["data"]["invitation_token"]
        nom_id_2 = inv_resp_2.data["data"]["steward_nomination_id"]

        future_child = User.objects.create_user(
            email="futurechild@example.com",
            password="Password123!",
            full_name="Future Steward Child",
            status=User.AccountStatus.ACTIVE,
        )
        token_future = generate_access_token(future_child)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_future}")
        self.assertEqual(
            self.client.post(f"/api/v1/invitations/{raw_token_2}/decline").status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            StewardshipNomination.objects.get(id=nom_id_2).status,
            StewardshipNomination.NominationStatus.DECLINED,
        )
        self.assertFalse(FamilyMembership.objects.filter(family=self.family, user=future_child).exists())

        # 4. Re-invite future child, accept invitation -> gets in-app notification, stays FAMILY_VIEWER until nomination accepted
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token_founder}")
        inv_resp_3 = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/invitations",
            {
                "full_name": "Future Steward Child",
                "email": "futurechild@example.com",
                "role": "FAMILY_VIEWER",
                "kinship_relation": "Child",
                "nominate_as_steward": True,
            },
            format="json",
        )
        self.assertEqual(inv_resp_3.status_code, status.HTTP_200_OK)
        raw_token_3 = inv_resp_3.data["data"]["invitation_token"]
        nom_id_3 = inv_resp_3.data["data"]["steward_nomination_id"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_future}")
        self.assertEqual(
            self.client.post(f"/api/v1/invitations/{raw_token_3}/accept").status_code,
            status.HTTP_200_OK,
        )
        future_membership = FamilyMembership.objects.get(family=self.family, user=future_child)
        self.assertEqual(future_membership.role.code, FamilyRole.SystemRole.VIEWER)
        self.assertEqual(
            self.client.get(f"/api/v1/families/by-slug/{self.slug}/invoices/").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertTrue(
            Notification.objects.filter(
                family=self.family,
                recipient=future_child,
                category=Notification.Category.LEGACY_NOMINATION,
            ).exists()
        )

        # Future child accepts the stewardship nomination -> receives full creator permissions!
        respond_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/nominations/{nom_id_3}/respond",
            {"action": "accept"},
            format="json",
        )
        self.assertEqual(respond_resp.status_code, status.HTTP_200_OK)
        future_membership.refresh_from_db()
        self.assertEqual(future_membership.role.code, FamilyRole.SystemRole.LEGACY_STEWARD)
        self.assertEqual(
            self.client.get(f"/api/v1/families/by-slug/{self.slug}/invoices/").status_code,
            status.HTTP_200_OK,
        )

        # 5. Promoted steward revokes a pending Option A nomination and nominates a different relative cleanly
        second_membership = self._invite_and_accept(self.token_founder, self.second_member, self.token_second, "FAMILY_VIEWER")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_future}")
        opt_a_1 = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/nominate",
            {"nominee_membership_id": str(gen2_membership.id), "kinship_relation": "Child"},
            format="json",
        )
        self.assertEqual(opt_a_1.status_code, status.HTTP_201_CREATED)
        opt_a_1_id = opt_a_1.data["data"]["nomination_id"]

        revoke_resp = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/nominations/{opt_a_1_id}/respond",
            {"action": "revoke"},
            format="json",
        )
        self.assertEqual(revoke_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            StewardshipNomination.objects.get(id=opt_a_1_id).status,
            StewardshipNomination.NominationStatus.REVOKED,
        )

        opt_a_2 = self.client.post(
            f"/api/v1/families/by-slug/{self.slug}/legacy/nominate",
            {"nominee_membership_id": str(second_membership.id), "kinship_relation": "Child"},
            format="json",
        )
        self.assertEqual(opt_a_2.status_code, status.HTTP_201_CREATED)

    def test_two_member_family_simplified_continuity_succession(self):
        """
        Verifies simplified continuity in a Family Space containing ONLY TWO active members
        (Original Founder + Accepted Successor):
        - No minimum member count or mandatory third-member corroboration.
        - UNAVAILABLE activates independently by accepted successor without blocking on another family member.
        - INCAPACITATED / DECEASED require supporting evidence, do not auto-approve, and can be reviewed &
          activated cleanly by a Platform Administrator while preserving founder, history, audit logs, and subscription.
        - VOLUNTARY direct transfer by current steward works cleanly in a 2-member family.
        """
        from django.utils import timezone
        founder = User.objects.create_user(
            email="twofounder@example.com",
            password="Password123!",
            full_name="Two Member Founder",
            status=User.AccountStatus.ACTIVE,
        )
        successor = User.objects.create_user(
            email="twosuccessor@example.com",
            password="Password123!",
            full_name="Two Member Successor",
            status=User.AccountStatus.ACTIVE,
        )
        platform_admin = User.objects.create_user(
            email="platadmin@example.com",
            password="Password123!",
            full_name="KinKeep Platform Admin",
            status=User.AccountStatus.ACTIVE,
            is_staff=True,
        )
        tok_founder = generate_access_token(founder)
        tok_successor = generate_access_token(successor)
        tok_padmin = generate_access_token(platform_admin)

        two_family = create_family_workspace(
            creator=founder,
            name="Selam Two Member Family",
            description="Minimal 2-member generational test",
            origin_city="Gondar",
            origin_country="Ethiopia",
        )
        plan = Plan.objects.get(slug="family-roots")
        FamilySubscription.objects.create(
            family=two_family,
            plan=plan,
            status=FamilySubscription.SubscriptionStatus.ACTIVE,
            current_period_start=timezone.now(),
            current_period_end=timezone.now() + timezone.timedelta(days=30),
        )

        # Invite ONLY successor (Option B) -> total active members = 2
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tok_founder}")
        inv_resp = self.client.post(
            f"/api/v1/families/by-slug/{two_family.slug}/invitations",
            {
                "full_name": "Two Member Successor",
                "email": "twosuccessor@example.com",
                "role": "FAMILY_VIEWER",
                "kinship_relation": "Child",
                "nominate_as_steward": True,
            },
            format="json",
        )
        self.assertEqual(inv_resp.status_code, status.HTTP_200_OK)
        raw_tok = inv_resp.data["data"]["invitation_token"]
        nom_id = inv_resp.data["data"]["steward_nomination_id"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tok_successor}")
        self.assertEqual(self.client.post(f"/api/v1/invitations/{raw_tok}/accept").status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{two_family.slug}/legacy/nominations/{nom_id}/respond",
                {"action": "accept"},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            FamilyMembership.objects.filter(family=two_family, status=FamilyMembership.MembershipStatus.ACTIVE).count(),
            2,
        )

        # A. Death claim WITHOUT supporting evidence must be rejected (400)
        missing_ev = self.client.post(
            f"/api/v1/families/by-slug/{two_family.slug}/legacy/succession/activate",
            {
                "nomination_id": nom_id,
                "reason": "DECEASED",
                "verification_note": "Founder passed away peacefully last week.",
            },
            format="json",
        )
        self.assertEqual(missing_ev.status_code, status.HTTP_400_BAD_REQUEST)

        # B. Death claim WITH supporting evidence -> created as PENDING_VERIFICATION (NOT auto-approved)
        death_req = self.client.post(
            f"/api/v1/families/by-slug/{two_family.slug}/legacy/succession/activate",
            {
                "nomination_id": nom_id,
                "reason": "DECEASED",
                "verification_note": "Founder passed away peacefully last week.",
                "supporting_evidence": "Civil registry death certificate attached for verification.",
                "evidence_reference": "CERT-ET-2026-8841",
                "request_platform_review": True,
            },
            format="json",
        )
        self.assertEqual(death_req.status_code, status.HTTP_200_OK)
        self.assertFalse(death_req.data["data"]["activated_immediately"])
        req_id = death_req.data["data"]["request_id"]
        two_family.refresh_from_db()
        self.assertEqual(two_family.current_steward_id, founder.id)

        # Non-staff family successor cannot call Platform Admin review endpoint (403)
        self.assertEqual(
            self.client.post(
                f"/api/v1/platform-admin/succession-requests/{req_id}/review/",
                {"approve": True},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Platform Admin reviews evidence and approves succession -> activates Gen 2 cleanly!
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tok_padmin}")
        q_resp = self.client.get("/api/v1/platform-admin/succession-requests/?status=PENDING_VERIFICATION")
        self.assertEqual(q_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(any(item["id"] == req_id for item in q_resp.data["data"]))

        review_resp = self.client.post(
            f"/api/v1/platform-admin/succession-requests/{req_id}/review/",
            {"approve": True, "review_note": "Death certificate CERT-ET-2026-8841 verified."},
            format="json",
        )
        self.assertEqual(review_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(review_resp.data["data"]["status"], "ACTIVATED")

        two_family.refresh_from_db()
        self.assertEqual(two_family.created_by_id, founder.id)  # Original founder identity preserved!
        self.assertEqual(two_family.current_steward_id, successor.id)
        self.assertEqual(FamilySubscription.objects.filter(family=two_family).count(), 1)
        self.assertEqual(FamilyStewardshipRecord.objects.filter(family=two_family).count(), 2)
        self.assertEqual(
            FamilyStewardshipRecord.objects.get(family=two_family, generation_number=1).status,
            FamilyStewardshipRecord.StewardshipStatus.HISTORICAL,
        )
        self.assertEqual(
            FamilyStewardshipRecord.objects.get(family=two_family, generation_number=2).status,
            FamilyStewardshipRecord.StewardshipStatus.ACTIVE,
        )
        self.assertGreaterEqual(
            AuditLog.objects.filter(target_id=str(two_family.id), action=AuditLog.ActionCategory.SUCCESSION_ACTIVATED).count(),
            1,
        )

        # Successor retains full creator-equivalent permissions after activation
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tok_successor}")
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{two_family.slug}/invoices/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{two_family.slug}/members").status_code, 200)

        # C. Test independent UNAVAILABLE continuity in a separate strictly 2-member Family Space
        founder2 = User.objects.create_user(
            email="unavailfounder@example.com",
            password="Password123!",
            full_name="Unavail Founder",
            status=User.AccountStatus.ACTIVE,
        )
        successor2 = User.objects.create_user(
            email="unavailsuccessor@example.com",
            password="Password123!",
            full_name="Unavail Successor",
            status=User.AccountStatus.ACTIVE,
        )
        tok_f2 = generate_access_token(founder2)
        tok_s2 = generate_access_token(successor2)
        unavail_fam = create_family_workspace(
            creator=founder2,
            name="Abebe Two Member Family",
            description="Independent unavailable test",
            origin_city="Bahir Dar",
            origin_country="Ethiopia",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tok_f2}")
        inv2 = self.client.post(
            f"/api/v1/families/by-slug/{unavail_fam.slug}/invitations",
            {
                "full_name": "Unavail Successor",
                "email": "unavailsuccessor@example.com",
                "role": "FAMILY_VIEWER",
                "nominate_as_steward": True,
            },
            format="json",
        )
        tok2_inv = inv2.data["data"]["invitation_token"]
        nom2_id = inv2.data["data"]["steward_nomination_id"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tok_s2}")
        self.client.post(f"/api/v1/invitations/{tok2_inv}/accept")
        self.client.post(
            f"/api/v1/families/by-slug/{unavail_fam.slug}/legacy/nominations/{nom2_id}/respond",
            {"action": "accept"},
            format="json",
        )
        # Only 2 active members, no third member required; UNAVAILABLE activates independently!
        self.assertEqual(
            FamilyMembership.objects.filter(family=unavail_fam, status=FamilyMembership.MembershipStatus.ACTIVE).count(),
            2,
        )
        unavail_resp = self.client.post(
            f"/api/v1/families/by-slug/{unavail_fam.slug}/legacy/succession/activate",
            {
                "nomination_id": nom2_id,
                "reason": "UNAVAILABLE",
                "verification_note": "Founder is traveling abroad long-term without internet access.",
                "request_platform_review": False,
            },
            format="json",
        )
        self.assertEqual(unavail_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(unavail_resp.data["data"]["activated_immediately"])
        unavail_fam.refresh_from_db()
        self.assertEqual(unavail_fam.current_steward_id, successor2.id)
        self.assertEqual(unavail_fam.created_by_id, founder2.id)
        self.assertTrue(
            Notification.objects.filter(
                family=unavail_fam, recipient=founder2, category=Notification.Category.LEGACY_SUCCESSION
            ).exists()
        )
