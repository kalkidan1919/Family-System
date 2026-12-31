from decimal import Decimal
import uuid
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.families.models import FamilyMembership, FamilyRole
from apps.families.services import create_family_workspace, ensure_system_roles_exist
from apps.messaging.models import FamilyChatGroup, FamilyChatMember, FamilyChatMessage
from apps.subscriptions.models import FamilySubscription, Plan


@override_settings(STORAGE_BACKEND='local')
class FamilyMessagingTests(APITestCase):
    def setUp(self):
        ensure_system_roles_exist()
        self.owner = User.objects.create_user(
            email='owner@kinkeep.test',
            password='StrongPassword123!',
            full_name='Abebe Owner',
            is_verified=True,
        )
        self.relative = User.objects.create_user(
            email='relative@kinkeep.test',
            password='StrongPassword123!',
            full_name='Sara Relative',
            is_verified=True,
        )
        self.outsider = User.objects.create_user(
            email='outsider@kinkeep.test',
            password='StrongPassword123!',
            full_name='Outsider User',
            is_verified=True,
        )

        self.family = create_family_workspace(
            creator=self.owner,
            name='Tadesse Lineage',
            origin_city='Addis Ababa',
        )
        viewer_role = FamilyRole.objects.get(code=FamilyRole.SystemRole.VIEWER)
        FamilyMembership.objects.create(
            family=self.family,
            user=self.relative,
            role=viewer_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )

        plan = Plan.objects.create(
            name='Test Plan',
            slug=f'test-plan-{uuid.uuid4().hex[:6]}',
            price_etb=Decimal('0.00'),
            price_usd=Decimal('0.00'),
            storage_limit_bytes=20 * 1024 * 1024,
            member_limit=20,
        )
        FamilySubscription.objects.create(
            family=self.family,
            plan=plan,
            status=FamilySubscription.SubscriptionStatus.ACTIVE,
            current_period_end='2030-01-01T00:00:00Z',
        )

    def test_creator_becomes_default_group_admin_automatically(self):
        group = FamilyChatGroup.objects.filter(family=self.family, is_default=True).first()
        self.assertIsNotNone(group)
        admin_member = FamilyChatMember.objects.filter(group=group, user=self.owner).first()
        self.assertIsNotNone(admin_member)
        self.assertEqual(admin_member.role, FamilyChatMember.MemberRole.ADMIN)

    def test_admin_can_create_manage_group_and_add_or_remove_relatives(self):
        self.client.force_authenticate(user=self.owner)
        create_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/',
            {'name': 'Meskel Reunion Planning', 'description': 'Logistics & photos', 'visibility': 'PRIVATE'},
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        group_id = create_res.data['data']['id']

        # Relative cannot post before being added
        self.client.force_authenticate(user=self.relative)
        denied = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{group_id}/messages/',
            {'text': 'Hello?'},
            format='json',
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        # Admin adds relative
        self.client.force_authenticate(user=self.owner)
        add_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{group_id}/members/',
            {'user_id': str(self.relative.id)},
            format='json',
        )
        self.assertEqual(add_res.status_code, status.HTTP_201_CREATED)
        member_id = add_res.data['data']['id']

        # Admin cannot add outside non-family user
        outsider_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{group_id}/members/',
            {'user_id': str(self.outsider.id)},
            format='json',
        )
        self.assertEqual(outsider_res.status_code, status.HTTP_404_NOT_FOUND)

        # Relative sends a text message + owner sends an attachment
        self.client.force_authenticate(user=self.relative)
        msg_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{group_id}/messages/',
            {'text': 'Selam family!'},
            format='json',
        )
        self.assertEqual(msg_res.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(user=self.owner)
        png_bytes = b'\x89PNG\r\n\x1a\n' + b'\x00' * 64
        upload = SimpleUploadedFile('coffee.png', png_bytes, content_type='image/png')
        file_msg = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{group_id}/messages/',
            {'text': 'Look at this photo', 'file': upload},
            format='multipart',
        )
        self.assertEqual(file_msg.status_code, status.HTTP_201_CREATED)
        self.assertEqual(file_msg.data['data']['attachment_type'], 'IMAGE')
        self.assertIn('?sig=', file_msg.data['data']['attachment_url'])

        # Admin removes relative
        del_member = self.client.delete(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{group_id}/members/{member_id}/'
        )
        self.assertEqual(del_member.status_code, status.HTTP_200_OK)

        # Removed relative gets 403 and stays removed after listing groups
        self.client.force_authenticate(user=self.relative)
        groups_res = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/')
        self.assertEqual(groups_res.status_code, status.HTTP_200_OK)
        self.assertNotIn(group_id, [g['id'] for g in groups_res.data['data']['groups']])
        msg_after = self.client.get(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{group_id}/messages/'
        )
        self.assertEqual(msg_after.status_code, status.HTTP_403_FORBIDDEN)

    def test_everyone_can_create_public_and_private_groups_with_pin_and_reactions(self):
        # Regular Viewer member creates a PUBLIC group
        self.client.force_authenticate(user=self.relative)
        pub_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/',
            {'name': 'Holiday Brunch', 'visibility': 'PUBLIC'},
            format='json',
        )
        self.assertEqual(pub_res.status_code, status.HTTP_201_CREATED)
        pub_id = pub_res.data['data']['id']

        # Owner can discover & join the PUBLIC group
        self.client.force_authenticate(user=self.owner)
        join_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{pub_id}/join/',
            {},
            format='json',
        )
        self.assertEqual(join_res.status_code, status.HTTP_200_OK)

        # Joined member posts, pins, and reacts
        m_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{pub_id}/messages/',
            {'text': 'Coffee at 3pm!'},
            format='json',
        )
        self.assertEqual(m_res.status_code, status.HTTP_201_CREATED)
        msg_id = m_res.data['data']['id']

        react_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{pub_id}/messages/{msg_id}/react/',
            {'emoji': '❤️'},
            format='json',
        )
        self.assertEqual(react_res.status_code, status.HTTP_200_OK)
        self.assertIn('❤️', react_res.data['data']['reactions'])

        pin_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{pub_id}/messages/{msg_id}/pin/',
            {},
            format='json',
        )
        self.assertEqual(pin_res.status_code, status.HTTP_200_OK)
        self.assertTrue(pin_res.data['data']['is_pinned'])

    def test_frontend_attachment_key_current_user_id_and_edit_delete_flow(self):
        self.client.force_authenticate(user=self.owner)
        groups_res = self.client.get(f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/')
        self.assertEqual(groups_res.status_code, status.HTTP_200_OK)
        self.assertEqual(groups_res.data['data']['current_user_id'], str(self.owner.id))
        group_id = groups_res.data['data']['groups'][0]['id']

        png_bytes = b'\x89PNG\r\n\x1a\n' + b'\x00' * 64
        upload = SimpleUploadedFile('voice-or-img.png', png_bytes, content_type='image/png')
        send_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{group_id}/messages/',
            {'text': 'Uploaded via attachment key', 'attachment': upload},
            format='multipart',
        )
        self.assertEqual(send_res.status_code, status.HTTP_201_CREATED)
        msg_id = send_res.data['data']['id']
        self.assertEqual(send_res.data['data']['attachment_type'], 'IMAGE')

        edit_res = self.client.patch(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{group_id}/messages/{msg_id}/',
            {'text': 'Edited chat message'},
            format='json',
        )
        self.assertEqual(edit_res.status_code, status.HTTP_200_OK)
        self.assertEqual(edit_res.data['data']['text'], 'Edited chat message')
        self.assertIsNotNone(edit_res.data['data']['edited_at'])

        del_res = self.client.delete(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{group_id}/messages/{msg_id}/'
        )
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)

    def test_direct_messages_preferences_mark_read_and_group_avatar(self):
        # Owner starts a direct message with relative
        self.client.force_authenticate(user=self.owner)
        dm1 = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/direct/',
            {'user_id': str(self.relative.id)},
            format='json',
        )
        self.assertEqual(dm1.status_code, status.HTTP_200_OK)
        self.assertTrue(dm1.data['data']['is_direct'])
        dm_id = dm1.data['data']['id']

        # Relative opening DM returns the same canonical thread
        self.client.force_authenticate(user=self.relative)
        dm2 = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/direct/',
            {'user_id': str(self.owner.id)},
            format='json',
        )
        self.assertEqual(dm2.status_code, status.HTTP_200_OK)
        self.assertEqual(dm2.data['data']['id'], dm_id)

        # Cannot DM self or non-family outsider
        self_dm = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/direct/',
            {'user_id': str(self.relative.id)},
            format='json',
        )
        self.assertEqual(self_dm.status_code, status.HTTP_400_BAD_REQUEST)
        outsider_dm = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/direct/',
            {'user_id': str(self.outsider.id)},
            format='json',
        )
        self.assertEqual(outsider_dm.status_code, status.HTTP_404_NOT_FOUND)

        # Pin, mute, archive preference toggles on DM
        pref_res = self.client.patch(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{dm_id}/preferences/',
            {'is_pinned': True, 'is_muted': True, 'is_archived': True},
            format='json',
        )
        self.assertEqual(pref_res.status_code, status.HTTP_200_OK)
        self.assertTrue(pref_res.data['data']['is_pinned'])
        self.assertTrue(pref_res.data['data']['is_muted'])
        self.assertTrue(pref_res.data['data']['is_archived'])

        # Group avatar upload on create + serve endpoint
        self.client.force_authenticate(user=self.owner)
        png_bytes = b'\x89PNG\r\n\x1a\n' + b'\x00' * 64
        avatar_file = SimpleUploadedFile('circle.png', png_bytes, content_type='image/png')
        grp_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/',
            {'name': 'Recipes & Traditions', 'visibility': 'PUBLIC', 'avatar': avatar_file},
            format='multipart',
        )
        self.assertEqual(grp_res.status_code, status.HTTP_201_CREATED)
        first_avatar_url = grp_res.data['data']['avatar_url']
        self.assertIn('sig=', first_avatar_url)
        self.assertIn('?v=', first_avatar_url)
        new_grp_id = grp_res.data['data']['id']

        av_res = self.client.get(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{new_grp_id}/media/avatar/'
        )
        self.assertEqual(av_res.status_code, status.HTTP_200_OK)

        # Replacing avatar via PATCH returns a fresh cache-busted signed URL
        avatar_file_2 = SimpleUploadedFile('circle2.png', png_bytes, content_type='image/png')
        patch_av = self.client.patch(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/groups/{new_grp_id}/',
            {'avatar': avatar_file_2},
            format='multipart',
        )
        self.assertEqual(patch_av.status_code, status.HTTP_200_OK)
        self.assertIn('sig=', patch_av.data['data']['avatar_url'])
        self.assertNotEqual(patch_av.data['data']['avatar_url'], first_avatar_url)

        # Mark all read returns 200
        mark_res = self.client.post(
            f'/api/v1/families/by-slug/{self.family.slug}/chat/mark-read-all/',
            {},
            format='json',
        )
        self.assertEqual(mark_res.status_code, status.HTTP_200_OK)
