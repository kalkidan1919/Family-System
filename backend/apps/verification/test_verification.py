from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status

from apps.accounts.services import create_user_session
from apps.audit.models import AuditLog
from apps.notifications.models import Notification
from apps.verification.models import VerificationDocumentFile, VerificationSubmission

User = get_user_model()


class VerificationModuleTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            email="member.kyc@example.com",
            password="Password123!",
            full_name="Abebe Bikila",
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.other_user = User.objects.create_user(
            email="other.kyc@example.com",
            password="Password123!",
            full_name="Other Member",
            is_verified=True,
            status=User.AccountStatus.ACTIVE,
        )
        self.admin = User.objects.create_user(
            email="compliance.admin@example.com",
            password="AdminPassword123!",
            full_name="Compliance Admin",
            is_verified=True,
            is_staff=True,
            is_superuser=True,
            status=User.AccountStatus.ACTIVE,
        )
        _, self.user_token = create_user_session(self.user)
        _, self.other_token = create_user_session(self.other_user)
        _, self.admin_token = create_user_session(self.admin)

    def _png_upload(self, name="id_card.png"):
        png_bytes = (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
            b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc`\x00\x00"
            b"\x00\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82"
        )
        return SimpleUploadedFile(name, png_bytes, content_type="image/png")

    def test_optional_verification_submission_isolation_and_review_workflow(self):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.user_token}")
        submit_res = self.client.post(
            "/api/v1/verification/submissions/",
            {
                "subject_type": VerificationSubmission.SubjectType.USER_IDENTITY,
                "document_type": VerificationSubmission.DocumentType.NATIONAL_ID_FAYDA,
                "document_number_last4": "4821",
                "submission_note": "Optional Fayda check",
                "files": self._png_upload(),
            },
            format="multipart",
        )
        self.assertEqual(submit_res.status_code, status.HTTP_201_CREATED)
        sub_data = submit_res.data["data"]
        sub_id = sub_data["id"]
        file_id = sub_data["files"][0]["id"]
        self.assertEqual(sub_data["status"], VerificationSubmission.Status.PENDING)
        self.user.refresh_from_db()
        self.assertEqual(self.user.identity_verification_status, "PENDING")

        # Another user cannot list or download the isolated document
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.other_token}")
        other_list = self.client.get("/api/v1/verification/submissions/")
        self.assertEqual(other_list.status_code, status.HTTP_200_OK)
        self.assertEqual(len(other_list.data["data"]), 0)

        other_dl = self.client.get(f"/api/v1/verification/submissions/{sub_id}/files/{file_id}/")
        self.assertIn(other_dl.status_code, (status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND))

        # Compliance admin views document -> private cache + audit log; empty rejection reason rejected
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.admin_token}")
        admin_dl = self.client.get(f"/api/v1/platform-admin/verifications/{sub_id}/files/{file_id}/")
        self.assertEqual(admin_dl.status_code, status.HTTP_200_OK)
        self.assertIn("private", (admin_dl.get("Cache-Control") or "").lower())
        self.assertTrue(
            AuditLog.objects.filter(action=AuditLog.ActionCategory.VERIFICATION_DOC_VIEWED).exists()
        )

        bad_reject = self.client.post(
            f"/api/v1/platform-admin/verifications/{sub_id}/review/",
            {"decision": "REJECTED", "rejection_reason": ""},
            format="json",
        )
        self.assertEqual(bad_reject.status_code, status.HTTP_400_BAD_REQUEST)

        # Approve verification -> updates user identity_verification_status & notifies user
        approve_res = self.client.post(
            f"/api/v1/platform-admin/verifications/{sub_id}/review/",
            {"decision": "VERIFIED"},
            format="json",
        )
        self.assertEqual(approve_res.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertEqual(self.user.identity_verification_status, "VERIFIED")
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.user, category=Notification.Category.VERIFICATION
            ).exists()
        )

        # Verified submission cannot be withdrawn by user
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.user_token}")
        withdraw_verified = self.client.delete(f"/api/v1/verification/submissions/{sub_id}/")
        self.assertEqual(withdraw_verified.status_code, status.HTTP_400_BAD_REQUEST)

    def test_pending_verification_can_be_withdrawn(self):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.user_token}")
        submit_res = self.client.post(
            "/api/v1/verification/submissions/",
            {
                "subject_type": VerificationSubmission.SubjectType.GENEALOGY_RECORD,
                "document_type": VerificationSubmission.DocumentType.BIRTH_CERTIFICATE,
                "files": self._png_upload("birth.png"),
            },
            format="multipart",
        )
        self.assertEqual(submit_res.status_code, status.HTTP_201_CREATED)
        sub_id = submit_res.data["data"]["id"]

        del_res = self.client.delete(f"/api/v1/verification/submissions/{sub_id}/")
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        sub = VerificationSubmission.objects.get(id=sub_id)
        self.assertEqual(sub.status, VerificationSubmission.Status.WITHDRAWN)
        self.assertEqual(VerificationDocumentFile.objects.filter(submission_id=sub_id).count(), 0)

    def test_scan_document_validates_format_and_extracts_fields(self):
        from unittest.mock import MagicMock, patch
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.user_token}")

        fake_bad = SimpleUploadedFile("bad.exe", b"MZnotanimage", content_type="application/octet-stream")
        bad_res = self.client.post(
            "/api/v1/verification/scan-document/",
            {"file": fake_bad, "document_type": "PASSPORT"},
            format="multipart",
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": '{"first_name":"Selam","father_name":"Tadesse","grandfather_name":"Bekele","gender":"FEMALE","birth_year":"1996","birth_place":"Hawassa","document_number_last4":"7890","detected_document_type":"NATIONAL_ID_FAYDA"}'
                            }
                        ]
                    }
                }
            ]
        }

        with override_settings(GEMINI_API_KEY="test-gemini-key"):
            with patch("apps.verification.scanner.requests.post", return_value=mock_resp):
                scan_res = self.client.post(
                    "/api/v1/verification/scan-document/",
                    {"file": self._png_upload("id.png"), "document_type": "NATIONAL_ID_FAYDA"},
                    format="multipart",
                )
        self.assertEqual(scan_res.status_code, status.HTTP_200_OK)
        self.assertTrue(scan_res.data["data"]["scanned"])
        ext = scan_res.data["data"]["extracted"]
        self.assertEqual(ext["first_name"], "Selam")
        self.assertEqual(ext["father_name"], "Tadesse")
        self.assertEqual(ext["birth_year"], "1996")
        self.assertEqual(ext["document_number_last4"], "7890")
