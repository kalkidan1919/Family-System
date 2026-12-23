from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
import tempfile

from apps.families.models import Family, FamilyRole, FamilyMembership
from apps.memories.models import Memory, Album, AlbumMemoryLink
from apps.genealogy.models import Person

User = get_user_model()


class MemoryTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.owner_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.OWNER, defaults={'name': 'Family Owner'}
        )
        self.user = User.objects.create_user(
            email='vault.curator@kinkeep.com', password='Password123!', full_name='Vault Curator'
        )
        self.family = Family.objects.create(
            name='Bekele Vault Family', slug='bekele-vault-family', created_by=self.user
        )
        self.membership = FamilyMembership.objects.create(
            family=self.family, user=self.user, role=self.owner_role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

        self.client.force_authenticate(user=self.user)

    def test_create_memory_in_vault(self):
        """Tests adding a verified photograph to the family vault with person tagging."""
        person = Person.objects.create(family=self.family, first_name='Aster', father_name='Gebre')

        url = f'/api/v1/families/{self.family.id}/memories/'
        payload = {
            'title': 'Aster at the Axum Harvest',
            'description': 'Historical photograph in traditional embroidered dress.',
            'media_type': 'IMAGE',
            'media_url': 'https://storage.kinkeep.com/vault/aster_harvest.jpg',
            'thumbnail_url': 'https://storage.kinkeep.com/thumbnails/aster_harvest.webp',
            'taken_year': 1965,
            'taken_at_is_approximate': True,
            'location_name': 'Axum, Tigray',
            'linked_person_ids': [str(person.id)]
        }
        res = self.client.post(url, payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['data']['title'], payload['title'])
        self.assertEqual(len(res.data['data']['linked_persons']), 1)

    def test_create_album_and_add_memories_without_duplication(self):
        """Tests creating an album and adding existing memories without duplicating files."""
        m1 = Memory.objects.create(
            family=self.family, created_by=self.user,
            title='Wedding Step 1', media_type='IMAGE',
            media_url='https://storage.kinkeep.com/m1.jpg'
        )
        m2 = Memory.objects.create(
            family=self.family, created_by=self.user,
            title='Wedding Step 2', media_type='IMAGE',
            media_url='https://storage.kinkeep.com/m2.jpg'
        )

        # Create album
        album_url = f'/api/v1/families/{self.family.id}/albums/'
        res_album = self.client.post(album_url, {
            'title': 'Wedding Commemoration Album',
            'description': 'Chronicle of the 1988 celebration in Addis Ababa.',
            'initial_memory_ids': [str(m1.id)]
        }, format='json')
        self.assertEqual(res_album.status_code, status.HTTP_201_CREATED)
        album_id = res_album.data['data']['id']

        # Add second memory without duplicating file
        add_url = f'/api/v1/families/{self.family.id}/albums/{album_id}/add-memories/'
        res_add = self.client.post(add_url, {'memory_ids': [str(m2.id)]}, format='json')
        self.assertEqual(res_add.status_code, status.HTTP_200_OK)

        # Inspect album
        detail_url = f'/api/v1/families/{self.family.id}/albums/{album_id}/'
        res_detail = self.client.get(detail_url)
        self.assertEqual(len(res_detail.data['data']['memories']), 2)

    def test_trash_and_restore_memory(self):
        """Tests moving memory to trash, inspecting trash, and restoring."""
        m = Memory.objects.create(
            family=self.family, created_by=self.user,
            title='Accidental Duplicate Photo', media_type='IMAGE',
            media_url='https://storage.kinkeep.com/dup.jpg',
            status=Memory.MemoryStatus.PUBLISHED
        )

        # Move to trash
        del_url = f'/api/v1/families/{self.family.id}/memories/{m.id}/'
        res_del = self.client.delete(del_url)
        self.assertEqual(res_del.status_code, status.HTTP_200_OK)

        m.refresh_from_db()
        self.assertEqual(m.status, Memory.MemoryStatus.TRASHED)

        # Restore from trash
        restore_url = f'/api/v1/families/{self.family.id}/memories/trash/{m.id}/restore/'
        res_restore = self.client.post(restore_url)
        self.assertEqual(res_restore.status_code, status.HTTP_200_OK)

        m.refresh_from_db()
        self.assertEqual(m.status, Memory.MemoryStatus.PUBLISHED)

    def test_moderation_queue_workflow(self):
        """Tests reviewing and approving unmoderated guest uploads."""
        unreviewed = Memory.objects.create(
            family=self.family,
            title='Guest Photo from Reception',
            media_type='IMAGE',
            media_url='https://storage.kinkeep.com/guest_upload.jpg',
            status=Memory.MemoryStatus.PENDING_REVIEW,
            moderation_status=Memory.ModerationStatus.PENDING
        )

        # Inspect moderation queue
        mod_queue_url = f'/api/v1/families/{self.family.id}/memories/moderation/'
        res_queue = self.client.get(mod_queue_url)
        self.assertEqual(res_queue.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_queue.data['data']), 1)

        # Approve memory
        action_url = f'/api/v1/families/{self.family.id}/memories/moderation/{unreviewed.id}/'
        res_approve = self.client.post(action_url, {'action': 'APPROVE', 'notes': 'Verified guest photo'}, format='json')
        self.assertEqual(res_approve.status_code, status.HTTP_200_OK)

        unreviewed.refresh_from_db()
        self.assertEqual(unreviewed.status, Memory.MemoryStatus.PUBLISHED)
        self.assertEqual(unreviewed.moderation_status, Memory.ModerationStatus.APPROVED)

    def test_upload_serve_patch_and_purge_all_memory(self):
        """Tests real memory file upload, serving, metadata edit with Ethiopian date, and empty trash."""
        with tempfile.TemporaryDirectory() as tmpdir:
            with override_settings(MEDIA_ROOT=tmpdir):
                img = SimpleUploadedFile('wedding.png', b'\x89PNG\r\n\x1a\nfakepng', content_type='image/png')
                upload_url = f'/api/v1/families/by-slug/{self.family.slug}/memories/upload/'
                res_up = self.client.post(upload_url, {'file': img}, format='multipart')
                self.assertEqual(res_up.status_code, status.HTTP_201_CREATED)
                media_url = res_up.data['data']['url']
                self.assertIn(f'/api/v1/families/by-slug/{self.family.slug}/memories/media/', media_url)

                album = Album.objects.create(family=self.family, created_by=self.user, title='Heritage')
                create_url = f'/api/v1/families/by-slug/{self.family.slug}/memories/'
                res_create = self.client.post(
                    create_url,
                    {
                        'title': 'Uploaded Heritage Photo',
                        'media_type': 'IMAGE',
                        'media_url': media_url,
                        'thumbnail_url': media_url,
                        'media_asset': res_up.data['data']['media_asset_id'],
                        'taken_at': '2026-12-15',
                    },
                    format='json',
                )
                self.assertEqual(res_create.status_code, status.HTTP_201_CREATED)
                mem_id = res_create.data['data']['id']
                self.assertIsNotNone(res_create.data['data']['ethiopian_date'])

                patch_url = f'/api/v1/families/by-slug/{self.family.slug}/memories/{mem_id}/'
                res_patch = self.client.patch(
                    patch_url,
                    {'title': 'Updated Title', 'album_id': str(album.id)},
                    format='json',
                )
                self.assertEqual(res_patch.status_code, status.HTTP_200_OK)
                self.assertEqual(res_patch.data['data']['title'], 'Updated Title')
                self.assertEqual(res_patch.data['data']['albums'][0]['id'], str(album.id))

                self.client.delete(patch_url)
                purge_res = self.client.post(
                    f'/api/v1/families/by-slug/{self.family.slug}/memories/trash/',
                    {'action': 'purge_all'},
                    format='json',
                )
                self.assertEqual(purge_res.status_code, status.HTTP_200_OK)
                self.assertEqual(Memory.objects.filter(id=mem_id).count(), 0)

                res_serve = self.client.get(media_url)
                self.assertEqual(res_serve.status_code, status.HTTP_404_NOT_FOUND)
                from apps.media_storage.services import get_family_storage_usage_bytes
                self.assertEqual(get_family_storage_usage_bytes(self.family), 0)

    def test_heic_blob_upload_range_serve_and_viewer_rbac(self):
        """Tests extensionless HEIC camera blob upload, 206 Range serving, and Viewer 403 upload rejection."""
        viewer_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.VIEWER, defaults={'name': 'Family Viewer'}
        )
        viewer = User.objects.create_user(
            email='mem.viewer@kinkeep.com', password='Password123!', full_name='Mem Viewer'
        )
        FamilyMembership.objects.create(
            family=self.family, user=viewer, role=viewer_role, status=FamilyMembership.MembershipStatus.ACTIVE
        )

        with tempfile.TemporaryDirectory() as tmpdir:
            with override_settings(MEDIA_ROOT=tmpdir):
                heic_bytes = b'\x00\x00\x00\x18ftypheic\x00\x00\x00\x00heicmif1TESTDATA'
                blob = SimpleUploadedFile('blob', heic_bytes, content_type='application/octet-stream')
                upload_url = f'/api/v1/families/by-slug/{self.family.slug}/memories/upload/'
                res_up = self.client.post(upload_url, {'file': blob}, format='multipart')
                self.assertEqual(res_up.status_code, status.HTTP_201_CREATED)
                self.assertTrue(res_up.data['data']['filename'].endswith('.heic'))

                range_res = self.client.get(res_up.data['data']['url'], HTTP_RANGE='bytes=0-7')
                self.assertEqual(range_res.status_code, 206)
                self.assertEqual(range_res.content, heic_bytes[:8])

        self.client.force_authenticate(user=viewer)
        self.assertEqual(
            self.client.post(
                f'/api/v1/families/by-slug/{self.family.slug}/albums/',
                {'title': 'Blocked Album'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

