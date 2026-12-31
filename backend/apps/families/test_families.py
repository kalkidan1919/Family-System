from unittest.mock import patch
from django.core import mail
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework import status
from apps.accounts.models import User
from apps.accounts.services import generate_access_token
from apps.families.models import Family, FamilyMembership, FamilyRole, FamilyInvitation, Permission, RolePermission
from apps.families.services import create_family_workspace, create_family_invitation

class MultiTenantWorkspaceTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Create two distinct users
        self.user_a = User.objects.create_user(
            email="owner_a@example.com",
            password="Password123!",
            full_name="Abebe Bikila",
            status=User.AccountStatus.ACTIVE
        )
        self.user_b = User.objects.create_user(
            email="viewer_b@example.com",
            password="Password123!",
            full_name="Derartu Tulu",
            status=User.AccountStatus.ACTIVE
        )

        # User A creates Family A
        self.family_a = create_family_workspace(
            creator=self.user_a,
            name="The Bikila Family",
            description="Our family archive from Arsi",
            origin_city="Asella",
            origin_country="Ethiopia"
        )

        # Tokens
        self.token_a = generate_access_token(self.user_a)
        self.token_b = generate_access_token(self.user_b)

    def test_workspace_creation_assigns_owner_role(self):
        membership = FamilyMembership.objects.get(family=self.family_a, user=self.user_a)
        self.assertEqual(membership.role.code, FamilyRole.SystemRole.OWNER)
        self.assertEqual(membership.status, FamilyMembership.MembershipStatus.ACTIVE)

    def test_cross_tenant_isolation_forbidden(self):
        """User B attempts to access Family A's workspace details without membership."""
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_b}')
        url = reverse('family-detail', kwargs={'id': self.family_a.id})
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_owner_can_access_workspace(self):
        """User A accesses their own workspace."""
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        url = reverse('family-detail', kwargs={'id': self.family_a.id})
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['data']['name'], "The Bikila Family")

    def test_invitation_and_acceptance_workflow(self):
        """User A invites User B to Family A as Editor, and User B accepts."""
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        invite_url = reverse('family-invitations', kwargs={'id': self.family_a.id})
        
        invite_resp = self.client.post(invite_url, {
            "email": "viewer_b@example.com",
            "role": FamilyRole.SystemRole.EDITOR
        }, format='json')
        self.assertEqual(invite_resp.status_code, status.HTTP_200_OK)
        raw_token = invite_resp.data['data']['invitation_token']

        # User B accepts the invitation
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_b}')
        accept_url = reverse('invitation-accept', kwargs={'token': raw_token})
        accept_resp = self.client.post(accept_url)
        self.assertEqual(accept_resp.status_code, status.HTTP_200_OK)

        # Now User B can access Family A
        detail_url = reverse('family-detail', kwargs={'id': self.family_a.id})
        access_resp = self.client.get(detail_url)
        self.assertEqual(access_resp.status_code, status.HTTP_200_OK)

        # Verify membership role is Editor
        membership_b = FamilyMembership.objects.get(family=self.family_a, user=self.user_b)
        self.assertEqual(membership_b.role.code, FamilyRole.SystemRole.EDITOR)

    def test_viewer_cannot_update_settings(self):
        """A user with VIEWER role cannot patch workspace settings."""
        # Add User B as viewer
        viewer_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.VIEWER)
        FamilyMembership.objects.create(
            family=self.family_a,
            user=self.user_b,
            role=viewer_role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_b}')
        patch_url = reverse('family-detail', kwargs={'id': self.family_a.id})
        response = self.client.patch(patch_url, {"name": "Hacked Family Name"}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_member_of_family_a_cannot_tamper_family_b(self):
        """User B creates Family B. Proves User A cannot access or modify Family B by changing IDs."""
        family_b = create_family_workspace(
            creator=self.user_b,
            name="The Tulu Family",
            description="Our family archive from Arsi Bekoji",
            origin_city="Bekoji",
            origin_country="Ethiopia"
        )

        # User A attempts to read Family B
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        url_b = reverse('family-detail', kwargs={'id': family_b.id})
        resp = self.client.get(url_b)
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

        # User A attempts to patch Family B name
        patch_resp = self.client.patch(url_b, {"name": "Tampered Name"}, format='json')
        self.assertEqual(patch_resp.status_code, status.HTTP_403_FORBIDDEN)

        # User A attempts to list Family B members
        members_url = reverse('family-members', kwargs={'id': family_b.id})
        members_resp = self.client.get(members_url)
        self.assertEqual(members_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_user_can_belong_to_multiple_families(self):
        """Proves a single user can have independent memberships in multiple family archives."""
        family_b = create_family_workspace(
            creator=self.user_b,
            name="The Tulu Family",
            description="Tulu Archive",
            origin_city="Bekoji",
            origin_country="Ethiopia"
        )
        # Add User A to Family B as Editor
        editor_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.EDITOR)
        FamilyMembership.objects.create(
            family=family_b,
            user=self.user_a,
            role=editor_role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

        # User A queries their family list
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        list_url = reverse('family-list-create')
        resp = self.client.get(list_url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data['data']), 2)

    def test_decline_invitation_revokes_token(self):
        """Proves an invited user can decline an invitation, rendering it revoked."""
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        invite_url = reverse('family-invitations', kwargs={'id': self.family_a.id})
        invite_resp = self.client.post(invite_url, {
            "email": "decline@example.com",
            "role": FamilyRole.SystemRole.MEMBER if hasattr(FamilyRole.SystemRole, 'MEMBER') else FamilyRole.SystemRole.VIEWER
        }, format='json')
        token = invite_resp.data['data']['invitation_token']

        # Decline invitation
        decline_url = reverse('invitation-decline', kwargs={'token': token})
        dec_resp = self.client.post(decline_url)
        self.assertEqual(dec_resp.status_code, status.HTTP_200_OK)

        # Re-inspecting should return 404/invalid
        inspect_url = reverse('invitation-inspect', kwargs={'token': token})
        insp_resp = self.client.get(inspect_url)
        self.assertEqual(insp_resp.status_code, status.HTTP_404_NOT_FOUND)

    def test_slug_based_access_with_tenant_isolation(self):
        """Proves slug-based routes enforce the same strict tenant isolation."""
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        slug_url = reverse('family-detail-by-slug', kwargs={'slug': self.family_a.slug})
        resp = self.client.get(slug_url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data['data']['slug'], self.family_a.slug)

        # User B should be forbidden
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_b}')
        b_resp = self.client.get(slug_url)
        self.assertEqual(b_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_invitation_sends_real_email_and_supports_list_resend_and_revoke(self):
        """Proves inviting a relative sends a real email, lists pending invitations, resends, and revokes."""
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        invite_url = reverse('family-invitations-by-slug', kwargs={'slug': self.family_a.slug})

        invite_resp = self.client.post(invite_url, {
            "email": "kalkalpro19@gmail.com",
            "full_name": "Kalkidan",
            "kinship": "Child",
            "role": "MEMBER",
            "personal_message": "Come join our family archive!"
        }, format='json')
        self.assertEqual(invite_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["kalkalpro19@gmail.com"])
        self.assertIn("/invitations/", mail.outbox[0].body)
        self.assertIn("Come join our family archive!", mail.outbox[0].body)
        invitation_id = invite_resp.data['data']['invitation_id']

        # List pending invitations
        list_resp = self.client.get(invite_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_resp.data['data']), 1)
        self.assertEqual(list_resp.data['data'][0]['email'], "kalkalpro19@gmail.com")

        # Resend invitation email
        resend_url = reverse(
            'family-invitation-resend-by-slug',
            kwargs={'slug': self.family_a.slug, 'invitation_id': invitation_id}
        )
        resend_resp = self.client.post(resend_url)
        self.assertEqual(resend_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 2)

        # Revoke invitation
        revoke_url = reverse(
            'family-invitation-detail-by-slug',
            kwargs={'slug': self.family_a.slug, 'invitation_id': invitation_id}
        )
        revoke_resp = self.client.delete(revoke_url)
        self.assertEqual(revoke_resp.status_code, status.HTTP_200_OK)

        list_after = self.client.get(invite_url)
        self.assertEqual(len(list_after.data['data']), 0)

    @patch('apps.accounts.services.EmailMultiAlternatives.send', side_effect=OSError("SMTP down"))
    def test_invitation_rolls_back_when_email_delivery_fails(self, _mock_send):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        invite_url = reverse('family-invitations-by-slug', kwargs={'slug': self.family_a.slug})

        resp = self.client.post(invite_url, {
            "email": "failed-invite@example.com",
            "role": "FAMILY_VIEWER"
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(resp.data['error']['code'], "EMAIL_DELIVERY_FAILED")
        self.assertFalse(FamilyInvitation.objects.filter(email="failed-invite@example.com").exists())

    def test_public_invitation_endpoints_match_frontend_paths(self):
        """Proves /api/v1/invitations/<token> inspect, accept, and decline routes resolve and work."""
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        invite_url = reverse('family-invitations-by-slug', kwargs={'slug': self.family_a.slug})
        invite_resp = self.client.post(invite_url, {
            "email": self.user_b.email,
            "role": "FAMILY_EDITOR",
        }, format='json')
        self.assertEqual(invite_resp.status_code, status.HTTP_200_OK)
        raw_token = invite_resp.data['data']['invitation_token']

        # Unauthenticated inspect using exact frontend API path
        self.client.credentials()
        inspect_resp = self.client.get(f"/api/v1/invitations/{raw_token}")
        self.assertEqual(inspect_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(inspect_resp.data['data']['family_name'], self.family_a.name)
        self.assertEqual(inspect_resp.data['data']['origin_city'], self.family_a.origin_city)
        self.assertEqual(inspect_resp.data['data']['origin_country'], self.family_a.origin_country)
        self.assertTrue(inspect_resp.data['data']['has_account'])

        # Unauthenticated accept returns JSON 401 so frontend can redirect to /login?next=...
        unauth_accept = self.client.post(f"/api/v1/invitations/{raw_token}/accept")
        self.assertEqual(unauth_accept.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(unauth_accept.data['error']['code'], "UNAUTHORIZED")

        # Wrong account (e.g. inviter still signed in on same browser) must NOT consume invitation
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        mismatch_resp = self.client.post(f"/api/v1/invitations/{raw_token}/accept")
        self.assertEqual(mismatch_resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(mismatch_resp.data['error']['code'], "INVITATION_EMAIL_MISMATCH")
        still_inspect = self.client.get(f"/api/v1/invitations/{raw_token}")
        self.assertEqual(still_inspect.status_code, status.HTTP_200_OK)

        # Authenticated accept by invited user joins the family and shows in members list
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_b}')
        accept_resp = self.client.post(f"/api/v1/invitations/{raw_token}/accept")
        self.assertEqual(accept_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(accept_resp.data['data']['family_slug'], self.family_a.slug)
        self.assertTrue(
            FamilyMembership.objects.filter(
                family=self.family_a,
                user=self.user_b,
                status=FamilyMembership.MembershipStatus.ACTIVE,
            ).exists()
        )
        # Owner checks members list and sees the accepted member
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        members_resp = self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/members")
        self.assertEqual(members_resp.status_code, status.HTTP_200_OK)
        member_emails = [m['user']['email'] for m in members_resp.data['data']]
        self.assertIn(self.user_b.email, member_emails)

    def test_expired_invitation_is_distinct_from_invalid_token(self):
        """Expired links answer 410 EXPIRED_TOKEN; unknown links stay 404 INVALID_TOKEN."""
        from datetime import timedelta
        from django.utils import timezone

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        invite_resp = self.client.post(
            reverse('family-invitations-by-slug', kwargs={'slug': self.family_a.slug}),
            {"email": self.user_b.email, "role": "FAMILY_EDITOR"},
            format='json',
        )
        raw_token = invite_resp.data['data']['invitation_token']
        FamilyInvitation.objects.filter(family=self.family_a).update(expires_at=timezone.now() - timedelta(minutes=1))

        self.client.credentials()
        expired = self.client.get(f"/api/v1/invitations/{raw_token}")
        self.assertEqual(expired.status_code, status.HTTP_410_GONE)
        self.assertEqual(expired.data['error']['code'], 'EXPIRED_TOKEN')
        unknown = self.client.get("/api/v1/invitations/not-a-real-token")
        self.assertEqual(unknown.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(unknown.data['error']['code'], 'INVALID_TOKEN')

    def test_create_family_supports_both_slash_and_noslash(self):
        """Proves POST /api/v1/families works whether trailing slash is preserved or stripped."""
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        resp_slash = self.client.post('/api/v1/families/', {
            "name": "Slash Family",
            "origin_country": "Ethiopia",
        }, format='json')
        self.assertEqual(resp_slash.status_code, status.HTTP_201_CREATED)

        resp_noslash = self.client.post('/api/v1/families', {
            "name": "NoSlash Family",
            "origin_country": "Ethiopia",
        }, format='json')
        self.assertEqual(resp_noslash.status_code, status.HTTP_201_CREATED)

    def test_owner_vs_invited_member_access_payload_and_directory_rbac(self):
        """Account A (Owner) and Account B (Invited Viewer/Admin) receive distinct RBAC access and directory permissions."""
        viewer_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.VIEWER)
        FamilyMembership.objects.create(
            family=self.family_a,
            user=self.user_b,
            role=viewer_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )

        # Owner check
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        owner_detail = self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}")
        self.assertEqual(owner_detail.status_code, status.HTTP_200_OK)
        self.assertTrue(owner_detail.data['data']['my_access']['is_owner'])
        self.assertTrue(owner_detail.data['data']['my_access']['can_manage_billing'])
        self.assertTrue(owner_detail.data['data']['my_access']['can_view_members'])
        self.assertTrue(owner_detail.data['data']['my_access']['can_manage_settings'])
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/members").status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/invitations").status_code, status.HTTP_200_OK)

        # Invited Viewer check: keeps workspace access, hides billing/members/settings
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_b}')
        viewer_detail = self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}")
        self.assertEqual(viewer_detail.status_code, status.HTTP_200_OK)
        self.assertFalse(viewer_detail.data['data']['my_access']['is_owner'])
        self.assertFalse(viewer_detail.data['data']['my_access']['can_manage_billing'])
        self.assertFalse(viewer_detail.data['data']['my_access']['can_view_members'])
        self.assertFalse(viewer_detail.data['data']['my_access']['can_manage_settings'])
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/dashboard-summary").status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/members").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/invitations").status_code, status.HTTP_403_FORBIDDEN)

        # Custom RolePermission grant adds members.view without promoting to owner or billing admin
        custom_role = FamilyRole.objects.create(code='FAMILY_CUSTOM_CURATOR', name='Curator', is_system=False)
        perm_view_members = Permission.objects.create(code='members.view', name='View Members', module='members')
        RolePermission.objects.create(role=custom_role, permission=perm_view_members)
        membership_b = FamilyMembership.objects.get(family=self.family_a, user=self.user_b)
        membership_b.role = custom_role
        membership_b.save(update_fields=['role'])

        custom_detail = self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}")
        self.assertTrue(custom_detail.data['data']['my_access']['can_view_members'])
        self.assertFalse(custom_detail.data['data']['my_access']['can_manage_billing'])
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/members").status_code, status.HTTP_200_OK)

    def test_family_settings_patch_persists_and_archives_cleanly(self):
        """Updating family settings persists real DB values and supports owner archiving."""
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        patch_res = self.client.patch(
            f"/api/v1/families/by-slug/{self.family_a.slug}",
            {
                "name": "Bekele Heritage House",
                "origin_city": "Lalibela",
                "description": "Rooted in stone and song.",
                "settings": {"privacy": "FAMILY_NETWORK", "foundation_year": "1955"},
            },
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['data']['name'], "Bekele Heritage House")
        self.assertEqual(patch_res.data['data']['origin_city'], "Lalibela")
        self.assertEqual(patch_res.data['data']['settings']['foundation_year'], "1955")
        self.assertIn('my_access', patch_res.data['data'])

        arch_res = self.client.patch(
            f"/api/v1/families/by-slug/{self.family_a.slug}",
            {"status": "ARCHIVED"},
            format="json",
        )
        self.assertEqual(arch_res.status_code, status.HTTP_200_OK)
        self.family_a.refresh_from_db()
        self.assertEqual(self.family_a.status, Family.FamilyStatus.ARCHIVED)

    def test_platform_superadmin_cannot_access_or_create_family_spaces(self):
        """Platform Super Admin accounts stay isolated from Family Spaces and must use a regular user account."""
        superadmin = User.objects.create_superuser(
            email="platform-only@example.com",
            password="Password123!",
            full_name="Platform Super Admin",
        )
        self.client.force_authenticate(user=superadmin)

        list_res = self.client.get("/api/v1/families/")
        self.assertEqual(list_res.status_code, status.HTTP_403_FORBIDDEN)

        create_res = self.client.post(
            "/api/v1/families/",
            {"name": "Restricted Space", "origin_city": "Addis Ababa"},
            format="json",
        )
        self.assertEqual(create_res.status_code, status.HTTP_403_FORBIDDEN)

        detail_res = self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}")
        self.assertEqual(detail_res.status_code, status.HTTP_403_FORBIDDEN)

        # Even if invited, a Super Admin cannot accept a Family Space invitation
        self.client.force_authenticate(user=self.user_a)
        inv_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family_a.slug}/invitations",
            {"email": "platform-only@example.com", "role": "FAMILY_EDITOR"},
            format="json",
        )
        self.assertEqual(inv_res.status_code, status.HTTP_200_OK)
        token = inv_res.data['data']['invitation_token']

        self.client.force_authenticate(user=superadmin)
        accept_res = self.client.post(f"/api/v1/invitations/{token}/accept", {}, format="json")
        self.assertEqual(accept_res.status_code, status.HTTP_403_FORBIDDEN)

    def test_global_search_member_role_update_invitation_metadata_and_granular_rbac(self):
        """Tests scoped workspace search, role assignment route, invitation focal person, and Viewer vs Editor RBAC."""
        from apps.genealogy.models import Person
        from apps.heritage.models import Story
        from apps.events.models import Event
        from django.utils import timezone
        from datetime import timedelta

        viewer_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.VIEWER)
        viewer_membership = FamilyMembership.objects.create(
            family=self.family_a,
            user=self.user_b,
            role=viewer_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )

        # Create searchable records in Family A and an isolated record in Family B
        focal = Person.objects.create(family=self.family_a, first_name="Abebe", father_name="Bikila")
        Story.objects.create(
            family=self.family_a, author=self.user_a, title="Abebe Marathon Story",
            content="Olympic heritage story", status=Story.StoryStatus.PUBLISHED
        )
        Event.objects.create(
            family=self.family_a, created_by=self.user_a, title="Abebe Gathering",
            event_type=Event.EventType.REUNION, start_datetime=timezone.now() + timedelta(days=5)
        )
        family_b = create_family_workspace(creator=self.user_b, name="Other Space", origin_city="Gondar")
        Person.objects.create(family=family_b, first_name="Abebe", father_name="SecretForeign")

        # Global search returns only Family A matches
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        s_res = self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/search/?q=Abebe")
        self.assertEqual(s_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(s_res.data['data']['persons']), 1)
        self.assertEqual(s_res.data['data']['persons'][0]['full_name'], "Abebe Bikila")
        self.assertEqual(len(s_res.data['data']['stories']), 1)
        self.assertEqual(len(s_res.data['data']['events']), 1)

        # Invitation stores focal person, kinship, invitee_name, personal_message, and maps CONTRIBUTOR -> FAMILY_EDITOR
        inv_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family_a.slug}/invitations",
            {
                "email": "cousin.invite@example.com",
                "full_name": "Aster Bikila",
                "kinship": "Daughter",
                "kinship_focal_person_id": str(focal.id),
                "personal_message": "Welcome to our family archive.",
                "role": "CONTRIBUTOR",
            },
            format="json",
        )
        self.assertEqual(inv_res.status_code, status.HTTP_200_OK)
        token = inv_res.data['data']['invitation_token']
        inspect_res = self.client.get(f"/api/v1/invitations/{token}")
        self.assertEqual(inspect_res.status_code, status.HTTP_200_OK)
        self.assertEqual(inspect_res.data['data']['role_name'], 'Family Editor')
        self.assertEqual(inspect_res.data['data']['kinship_focal_person_name'], "Abebe Bikila")
        self.assertEqual(inspect_res.data['data']['personal_message'], "Welcome to our family archive.")

        # VIEWER cannot post stories, milestones, albums, or events -> 403
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_b}')
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{self.family_a.slug}/stories/",
                {"title": "Blocked Story", "content": "No permission"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{self.family_a.slug}/events/",
                {"title": "Blocked Event", "event_type": "REUNION", "start_datetime": (timezone.now() + timedelta(days=2)).isoformat()},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Owner promotes User B to FAMILY_EDITOR via slug member route -> User B can now post story
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        role_res = self.client.patch(
            f"/api/v1/families/by-slug/{self.family_a.slug}/members/{viewer_membership.id}",
            {"role": FamilyRole.SystemRole.EDITOR, "nickname": "Cousin"},
            format="json",
        )
        self.assertEqual(role_res.status_code, status.HTTP_200_OK)

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token_b}')
        allowed_story = self.client.post(
            f"/api/v1/families/by-slug/{self.family_a.slug}/stories/",
            {"title": "Editor Story", "content": "Allowed after role update", "status": "PUBLISHED"},
            format="json",
        )
        self.assertEqual(allowed_story.status_code, status.HTTP_201_CREATED)

    def test_ethiopia_fixed_origin_privacy_discovery_join_requests_and_cover_upload(self):
        """Tests fixed Ethiopia country, RESTRICTED discovery/join requests, PRIVATE block, and cover image upload."""
        from django.core.files.uploadedfile import SimpleUploadedFile

        self.client.force_authenticate(user=self.user_a)

        # 1. Fixed country of origin: non-Ethiopia rejected
        bad_country_res = self.client.post(
            "/api/v1/families/",
            {"name": "Non Ethiopia Space", "origin_country": "Kenya", "privacy_level": "PRIVATE"},
            format="json",
        )
        self.assertEqual(bad_country_res.status_code, status.HTTP_400_BAD_REQUEST)

        # 2. RESTRICTED discoverable family + PRIVATE family
        disc_res = self.client.post(
            "/api/v1/families/",
            {"name": "Selamawit Lineage", "origin_city": "Gondar", "origin_country": "Ethiopia", "privacy_level": "RESTRICTED"},
            format="json",
        )
        self.assertEqual(disc_res.status_code, status.HTTP_201_CREATED)
        disc_slug = disc_res.data['data']['slug']
        self.assertEqual(disc_res.data['data']['origin_country'], 'Ethiopia')
        self.assertEqual(disc_res.data['data']['settings']['privacy'], 'RESTRICTED')
        self.assertTrue(disc_res.data['data']['settings']['allow_cross_space_discovery'])

        priv_res = self.client.post(
            "/api/v1/families/",
            {"name": "Hidden Private Vault", "origin_city": "Hawassa", "privacy_level": "PRIVATE"},
            format="json",
        )
        self.assertEqual(priv_res.status_code, status.HTTP_201_CREATED)
        priv_slug = priv_res.data['data']['slug']
        self.assertEqual(priv_res.data['data']['settings']['privacy'], 'PRIVATE')
        self.assertFalse(priv_res.data['data']['settings']['allow_cross_space_discovery'])

        # 3. Upload workspace cover image and verify it serves and updates summary
        png_bytes = (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
            b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc`\x00\x00"
            b"\x00\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82"
        )
        cover_file = SimpleUploadedFile("family-cover.png", png_bytes, content_type="image/png")
        up_res = self.client.post(
            f"/api/v1/families/by-slug/{disc_slug}/cover-image",
            {"file": cover_file},
            format="multipart",
        )
        self.assertEqual(up_res.status_code, status.HTTP_201_CREATED)
        cover_url = up_res.data['data']['cover_image_url']
        self.assertTrue(cover_url.startswith(f"/api/v1/families/by-slug/{disc_slug}/cover/"))

        serve_res = self.client.get(cover_url)
        self.assertEqual(serve_res.status_code, status.HTTP_200_OK)

        # 4. User B discovers RESTRICTED space but NEVER discovers PRIVATE space
        self.client.force_authenticate(user=self.user_b)
        search_res = self.client.get("/api/v1/families/discover")
        self.assertEqual(search_res.status_code, status.HTTP_200_OK)
        slugs = [item['slug'] for item in search_res.data['data']]
        self.assertIn(disc_slug, slugs)
        self.assertNotIn(priv_slug, slugs)

        # Attempting join request on PRIVATE space is blocked
        priv_join_res = self.client.post(
            f"/api/v1/families/by-slug/{priv_slug}/join-requests",
            {"kinship_note": "Cousin"},
            format="json",
        )
        self.assertEqual(priv_join_res.status_code, status.HTTP_403_FORBIDDEN)

        # Submitting join request on RESTRICTED space succeeds and owner can approve
        ok_join_res = self.client.post(
            f"/api/v1/families/by-slug/{disc_slug}/join-requests",
            {"kinship_note": "Maternal Cousin", "message": "Please let me join."},
            format="json",
        )
        self.assertEqual(ok_join_res.status_code, status.HTTP_201_CREATED)
        req_id = ok_join_res.data['data']['id']

        self.client.force_authenticate(user=self.user_a)
        approve_res = self.client.post(
            f"/api/v1/families/by-slug/{disc_slug}/join-requests/{req_id}/approve",
            {"role": "FAMILY_EDITOR"},
            format="json",
        )
        self.assertEqual(approve_res.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.user_b)
        summary_res = self.client.get(f"/api/v1/families/by-slug/{disc_slug}/dashboard-summary")
        self.assertEqual(summary_res.status_code, status.HTTP_200_OK)
        self.assertEqual(summary_res.data['data']['cover_image_url'], cover_url)
        self.assertEqual(summary_res.data['data']['privacy'], 'RESTRICTED')

    def test_cover_upload_mime_fallback_and_s3_error_handling(self):
        """Cover upload supports extensionless MIME blobs and surfaces S3 failures as clean JSON 502."""
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from unittest.mock import MagicMock

        self.client.force_authenticate(user=self.user_a)
        png_bytes = (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
            b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc`\x00\x00"
            b"\x00\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82"
        )
        blob_file = SimpleUploadedFile("blob", png_bytes, content_type="image/png")
        mime_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family_a.slug}/cover-image",
            {"file": blob_file},
            format="multipart",
        )
        self.assertEqual(mime_res.status_code, status.HTTP_201_CREATED)

        mock_s3 = MagicMock()
        mock_s3.put_object.side_effect = RuntimeError("InvalidArgument: unsupported checksum header")
        with override_settings(
            STORAGE_BACKEND='s3',
            S3_BUCKET_NAME='kinkeep-staging',
            S3_ACCESS_KEY_ID='test-key',
            S3_SECRET_ACCESS_KEY='test-secret',
        ):
            with patch('apps.media_storage.object_store.get_s3_client', return_value=mock_s3):
                err_file = SimpleUploadedFile("cover.png", png_bytes, content_type="image/png")
                err_res = self.client.post(
                    f"/api/v1/families/by-slug/{self.family_a.slug}/cover-image",
                    {"file": err_file},
                    format="multipart",
                )
        self.assertEqual(err_res.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertFalse(err_res.data['success'])
        self.assertEqual(err_res.data['error']['code'], 'STORAGE_ERROR')

    def test_ethiopia_location_search_endpoint_returns_ethiopia_results(self):
        """Authenticated users creating a family space can search Ethiopian towns with fallback coordinates."""
        import requests as py_requests

        self.client.force_authenticate(user=self.user_a)
        with patch('apps.common.locations.requests.get', side_effect=py_requests.Timeout("timeout")):
            res = self.client.get("/api/v1/families/locations/search?q=Gondar")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data['success'])
        self.assertGreaterEqual(len(res.data['data']), 1)
        self.assertEqual(res.data['data'][0]['city'], 'Gondar')
        self.assertEqual(res.data['data'][0]['country'], 'Ethiopia')

    def test_settings_rejects_storage_tampering_and_member_removal_revokes_access(self):
        self.client.force_authenticate(user=self.user_a)
        # Attempt to tamper with storage_limit_bytes via settings PATCH -> 400 rejected
        orig_limit = (self.family_a.settings or {}).get('storage_limit_bytes')
        tamper_res = self.client.patch(
            f"/api/v1/families/by-slug/{self.family_a.slug}",
            {
                "settings": {
                    "privacy": "STRICT_PRIVATE",
                    "storage_limit_bytes": 9999999999999,
                }
            },
            format="json",
        )
        self.assertEqual(tamper_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.family_a.refresh_from_db()
        self.assertEqual(self.family_a.settings.get('storage_limit_bytes'), orig_limit)

        # Valid STRICT_PRIVATE settings update persists
        patch_res = self.client.patch(
            f"/api/v1/families/by-slug/{self.family_a.slug}",
            {"settings": {"privacy": "STRICT_PRIVATE", "foundation_year": "1960"}},
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.family_a.refresh_from_db()
        self.assertEqual(self.family_a.settings.get('privacy'), 'STRICT_PRIVATE')
        self.assertEqual(self.family_a.settings.get('storage_limit_bytes'), orig_limit)

        # Add user_b as editor, then revoke access via DELETE /members/{member_id}
        editor_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.EDITOR)
        mem_b = FamilyMembership.objects.create(
            family=self.family_a,
            user=self.user_b,
            role=editor_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/families/by-slug/{self.family_a.slug}/members/{mem_b.id}").status_code,
            status.HTTP_200_OK,
        )
        mem_b.refresh_from_db()
        self.assertEqual(mem_b.status, FamilyMembership.MembershipStatus.LEFT)

        # Removed member loses access immediately
        self.client.force_authenticate(user=self.user_b)
        self.assertEqual(
            self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/dashboard-summary").status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_declined_join_request_cooldown_and_strict_private_blocks_guest_qr(self):
        from apps.events.models import Event
        from django.utils import timezone
        from datetime import timedelta

        # Create discoverable workspace & decline user_b -> 24h cooldown enforced
        self.client.force_authenticate(user=self.user_a)
        create_res = self.client.post(
            "/api/v1/families/",
            {"name": "Cooldown Family", "origin_country": "Ethiopia", "privacy_level": "RESTRICTED"},
            format="json",
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        slug = create_res.data['data']['slug']

        self.client.force_authenticate(user=self.user_b)
        jr1 = self.client.post(
            f"/api/v1/families/by-slug/{slug}/join-requests",
            {"kinship_note": "Cousin"},
            format="json",
        )
        self.assertEqual(jr1.status_code, status.HTTP_201_CREATED)
        req_id = jr1.data['data']['id']

        self.client.force_authenticate(user=self.user_a)
        self.assertEqual(
            self.client.post(
                f"/api/v1/families/by-slug/{slug}/join-requests/{req_id}/reject",
                {"review_notes": "Unknown"},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )

        self.client.force_authenticate(user=self.user_b)
        jr2 = self.client.post(
            f"/api/v1/families/by-slug/{slug}/join-requests",
            {"kinship_note": "Cousin"},
            format="json",
        )
        self.assertEqual(jr2.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        # STRICT_PRIVATE disables generating event guest QR upload tokens
        self.family_a.settings = {**(self.family_a.settings or {}), "privacy": "STRICT_PRIVATE"}
        self.family_a.save()
        ev = Event.objects.create(
            family=self.family_a,
            created_by=self.user_a,
            title="Private Dinner",
            start_datetime=timezone.now() + timedelta(days=5),
        )
        self.client.force_authenticate(user=self.user_a)
        qr_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family_a.slug}/events/{ev.id}/qr-tokens/",
            {"label": "Table"},
            format="json",
        )
        self.assertEqual(qr_res.status_code, status.HTTP_403_FORBIDDEN)

    def test_public_invitation_endpoints_support_with_and_without_trailing_slash(self):
        """Ensure invitation inspect/accept/decline endpoints succeed both with and without trailing slashes."""
        self.client.force_authenticate(user=self.user_a)
        inv_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family_a.slug}/invitations",
            {"email": self.user_b.email, "role": "FAMILY_EDITOR", "invitee_name": "Derartu Tulu"},
            format="json",
        )
        self.assertEqual(inv_res.status_code, status.HTTP_200_OK)
        token = inv_res.data['data']['invitation_token']

        # Anonymous inspect must work with or without trailing slash
        self.client.force_authenticate(user=None)
        res_no_slash = self.client.get(f"/api/v1/invitations/{token}")
        res_slash = self.client.get(f"/api/v1/invitations/{token}/")
        self.assertEqual(res_no_slash.status_code, status.HTTP_200_OK)
        self.assertEqual(res_slash.status_code, status.HTTP_200_OK)
        self.assertEqual(res_no_slash.data['data']['family_slug'], self.family_a.slug)

        # Authenticated accept with trailing slash works too
        self.client.force_authenticate(user=self.user_b)
        acc_res = self.client.post(f"/api/v1/invitations/{token}/accept/", {}, format="json")
        self.assertEqual(acc_res.status_code, status.HTTP_200_OK)
        self.assertEqual(acc_res.data['data']['family_slug'], self.family_a.slug)

    def test_smsethiopia_invitation_and_acceptance_notifications(self):
        """SMSEthiopia normalizes Ethiopian numbers and notifies invitee ('check your email') and inviter on accept."""
        from unittest.mock import patch, MagicMock
        from django.test import override_settings
        from apps.accounts.sms import normalize_msisdn

        self.assertEqual(normalize_msisdn("0911234567"), "251911234567")
        self.assertEqual(normalize_msisdn("+251911234567"), "251911234567")
        self.assertEqual(normalize_msisdn("0712345678"), "251712345678")

        self.user_a.phone_number = "+251911000011"
        self.user_a.save(update_fields=['phone_number'])

        mock_resp = MagicMock()
        mock_resp.ok = True
        mock_resp.json.return_value = {"status": "success", "message": "Accepted Successfully"}

        self.client.force_authenticate(user=self.user_a)
        with override_settings(SMSETHIOPIA_API_KEY='test-sms-key', SMSETHIOPIA_API_URL='https://smsethiopia.com/api/sms/send'):
            with patch('apps.accounts.sms.requests.post', return_value=mock_resp) as mock_post:
                inv_res = self.client.post(
                    f"/api/v1/families/by-slug/{self.family_a.slug}/invitations",
                    {
                        "email": self.user_b.email,
                        "phone_number": "0922334455",
                        "role": "FAMILY_EDITOR",
                        "invitee_name": "Tirunesh Dibaba",
                    },
                    format="json",
                )
                self.assertEqual(inv_res.status_code, status.HTTP_200_OK)
                self.assertTrue(inv_res.data['data']['sms_status']['sent'])
                self.assertEqual(inv_res.data['data']['sms_status']['channel'], 'smsethiopia')
                self.assertEqual(inv_res.data['data']['sms_status']['msisdn'], '251922334455')

                mock_post.assert_called_once()
                call_args = mock_post.call_args
                self.assertEqual(call_args[0][0], 'https://smsethiopia.com/api/sms/send')
                self.assertEqual(call_args[1]['headers']['KEY'], 'test-sms-key')
                self.assertEqual(call_args[1]['json']['msisdn'], '251922334455')
                self.assertIn('check your email', call_args[1]['json']['text'])

                token = inv_res.data['data']['invitation_token']
                self.client.force_authenticate(user=self.user_b)
                acc_res = self.client.post(f"/api/v1/invitations/{token}/accept/", {}, format="json")
                self.assertEqual(acc_res.status_code, status.HTTP_200_OK)
                self.assertEqual(mock_post.call_count, 2)
                accept_call = mock_post.call_args_list[1]
                self.assertEqual(accept_call[1]['json']['msisdn'], '251911000011')
                self.assertIn('accepted your invitation', accept_call[1]['json']['text'])

    def test_dashboard_steward_only_and_personal_permission_override(self):
        """Dashboard & analytics default to Steward/Owner only and support personal permission overrides."""
        self.client.force_authenticate(user=self.user_a)
        inv_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family_a.slug}/invitations",
            {"email": self.user_b.email, "role": "FAMILY_ADMIN"},
            format="json",
        )
        token = inv_res.data['data']['invitation_token']
        self.client.force_authenticate(user=self.user_b)
        self.client.post(f"/api/v1/invitations/{token}/accept/", {}, format="json")

        # Non-steward (even Admin) does not see Dashboard or access Analytics by default
        fam_detail = self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}")
        self.assertFalse(fam_detail.data['data']['my_access']['can_view_dashboard'])
        self.assertEqual(
            self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/analytics").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Steward/Owner grants personal dashboard.view override to user_b
        mem_b = FamilyMembership.objects.get(family=self.family_a, user=self.user_b)
        self.client.force_authenticate(user=self.user_a)
        patch_res = self.client.patch(
            f"/api/v1/families/by-slug/{self.family_a.slug}/members/{mem_b.id}",
            {
                "role": FamilyRole.SystemRole.ADMIN,
                "permission_overrides": {"grant": ["dashboard.view"], "revoke": []},
            },
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.user_b)
        fam_detail_after = self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}")
        self.assertTrue(fam_detail_after.data['data']['my_access']['can_view_dashboard'])
        self.assertEqual(
            self.client.get(f"/api/v1/families/by-slug/{self.family_a.slug}/analytics").status_code,
            status.HTTP_200_OK,
        )

    def test_invitation_profile_mismatch_notifications_rewrite_and_admin_approval(self):
        """
        Invited member submissions with tree mismatches notify both admin & invited member,
        allow the invited member to rewrite details, and apply their verified info upon admin approval.
        """
        from apps.genealogy.models import Person, PendingTreeChange, PersonAccountLink
        from apps.notifications.models import Notification

        existing = Person.objects.create(
            family=self.family_a,
            first_name="Abebe",
            father_name="Kebede",
            grandfather_name="Mekonnen",
            gender="MALE",
            birth_year=1985,
            birth_place="Gondar",
            created_by=self.user_a,
        )

        self.client.force_authenticate(user=self.user_a)
        inv_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family_a.slug}/invitations",
            {"email": self.user_b.email, "role": "FAMILY_EDITOR", "full_name": "Abebe Kebede Mekonnen"},
            format="json",
        )
        token = inv_res.data['data']['invitation_token']

        # Invited user submits info differing from Gondar / 1985
        self.client.force_authenticate(user=self.user_b)
        acc_res = self.client.post(
            f"/api/v1/invitations/{token}/accept/",
            {
                "profile": {
                    "first_name": "Abebe",
                    "father_name": "Kebede",
                    "grandfather_name": "Mekonnen",
                    "gender": "MALE",
                    "birth_year": 1988,
                    "birth_place": "Addis Ababa",
                }
            },
            format="json",
        )
        self.assertEqual(acc_res.status_code, status.HTTP_200_OK)
        out = acc_res.data['data']
        self.assertEqual(out['tree_outcome'], 'MERGE_SUGGESTED')
        self.assertTrue(out['has_mismatches'])
        self.assertEqual(len(out['mismatches']), 2)
        proposal_id = out['merge_proposal_id']

        # Both Admin/Owner and Invited User receive mismatch notifications
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.user_a, category=Notification.Category.TREE, title__icontains="Mismatch"
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.user_b, category=Notification.Category.TREE, title__icontains="Mismatch"
            ).exists()
        )

        # Invited member rewrites their info
        rw_res = self.client.patch(
            f"/api/v1/families/by-slug/{self.family_a.slug}/tree/proposals/{proposal_id}/rewrite/",
            {"first_name": "Abebe", "father_name": "Kebede", "grandfather_name": "Mekonnen", "birth_year": 1989, "birth_place": "Bahir Dar"},
            format="json",
        )
        self.assertEqual(rw_res.status_code, status.HTTP_200_OK)
        self.assertTrue(rw_res.data['data']['payload']['rewritten_by_invitee'])

        # Admin/Owner approves -> invited member's rewritten verified info overrides tree record
        self.client.force_authenticate(user=self.user_a)
        app_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family_a.slug}/tree/proposals/{proposal_id}/approve/",
            {"mode": "MERGE"},
            format="json",
        )
        self.assertEqual(app_res.status_code, status.HTTP_200_OK)
        existing.refresh_from_db()
        self.assertEqual(existing.birth_year, 1989)
        self.assertEqual(existing.birth_place, "Bahir Dar")
        self.assertTrue(
            PersonAccountLink.objects.filter(family=self.family_a, person=existing, user=self.user_b, is_verified=True).exists()
        )






