from decimal import Decimal
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.families.models import Family, FamilyRole, FamilyMembership, Permission, RolePermission
from apps.subscriptions.models import Plan, FamilySubscription, Invoice
from apps.subscriptions.services import seed_default_plans
from apps.payments.models import PaymentTransaction
from apps.payments.services import (
    initiate_subscription_checkout, process_payment_webhook
)


class PaymentAndCheckoutTests(TestCase):
    def setUp(self):
        seed_default_plans()
        self.owner = User.objects.create_user(
            email='payowner@kinkeep.com',
            password='SecurePassword123!',
            full_name='Payment Admin'
        )
        self.family = Family.objects.create(
            name='Payment Family Workspace',
            slug='pay-family',
            created_by=self.owner
        )
        role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.OWNER,
            defaults={'name': 'Family Owner', 'is_system': True}
        )
        FamilyMembership.objects.create(
            family=self.family,
            user=self.owner,
            role=role,
            status=FamilyMembership.MembershipStatus.ACTIVE
        )

        self.client = APIClient()
        self.client.force_authenticate(user=self.owner)

    def test_initiate_checkout_chapa(self):
        """Verifies unconfigured Chapa refuses fake checkout and configured Chapa test key initializes checkout.chapa.co."""
        import json
        import os
        from io import BytesIO
        from unittest.mock import patch

        plan = Plan.objects.get(slug='family-roots')

        # Unconfigured CHAPA_SECRET_KEY never fakes a sandbox Chapa checkout
        with patch.dict(os.environ, {"CHAPA_SECRET_KEY": "", "PAYMENT_SANDBOX_MODE": "True"}):
            with self.assertRaises(ValueError):
                initiate_subscription_checkout(
                    family=self.family,
                    user=self.owner,
                    plan=plan,
                    provider_name='CHAPA',
                )

        class FakeHTTPResponse:
            def __init__(self, body_dict):
                self._buf = BytesIO(json.dumps(body_dict).encode('utf-8'))

            def read(self):
                return self._buf.read()

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        with patch.dict(os.environ, {"CHAPA_SECRET_KEY": "CHASECK_TEST-unitkey123", "PAYMENT_SANDBOX_MODE": "True"}):
            with patch('urllib.request.urlopen', return_value=FakeHTTPResponse({
                "status": "success",
                "data": {"checkout_url": "https://checkout.chapa.co/checkout/payment/unit-session"},
            })):
                res = initiate_subscription_checkout(
                    family=self.family,
                    user=self.owner,
                    plan=plan,
                    provider_name='CHAPA'
                )

        self.assertIn('KK-TX-', res['reference'])
        self.assertEqual(res['currency'], 'ETB')
        self.assertEqual(res['checkout_url'], 'https://checkout.chapa.co/checkout/payment/unit-session')

        # Verify persisted in database
        tx = PaymentTransaction.objects.get(reference=res['reference'])
        self.assertEqual(tx.status, PaymentTransaction.TransactionStatus.PENDING)
        self.assertEqual(tx.amount, Decimal('350.00'))

    def test_chapa_is_the_only_online_gateway(self):
        """Direct Telebirr/Stripe checkouts and webhooks are refused and create nothing."""
        for name in ('TELEBIRR', 'STRIPE'):
            res = self.client.post(
                f"/api/v1/families/by-slug/{self.family.slug}/payments/checkout/",
                {"plan_slug": "family-roots", "provider": name},
                format="json",
            )
            self.assertEqual(res.status_code, 400)
            ok, _, _ = process_payment_webhook(name, b'{}', {"tx_ref": "KK-TX-X", "status": "success"}, {})
            self.assertFalse(ok)
        self.assertEqual(PaymentTransaction.objects.count(), 0)

    def _pending_chapa_tx(self, reference, plan_slug='family-roots'):
        plan = Plan.objects.get(slug=plan_slug)
        return PaymentTransaction.objects.create(
            family=self.family, user=self.owner, plan=plan, provider='CHAPA', reference=reference,
            idempotency_key=f"idem-{reference}", amount=plan.price_etb, currency='ETB',
            status=PaymentTransaction.TransactionStatus.PENDING,
        )

    def _verify_with(self, tx, result):
        from unittest.mock import patch
        with patch('apps.payments.providers.chapa.ChapaPaymentProvider.verify_transaction_status', return_value=result):
            return self.client.post(
                f"/api/v1/families/by-slug/{self.family.slug}/payments/verify/",
                {"reference": tx.reference}, format="json",
            )

    def test_verify_separates_pending_unreachable_and_failed(self):
        tx = self._pending_chapa_tx('KK-TX-STATES')
        cases = [('PENDING', 409, 'PAYMENT_PENDING', 'PENDING'),
                 ('UNREACHABLE', 503, 'GATEWAY_UNREACHABLE', 'PENDING'),
                 ('FAILED', 400, 'PAYMENT_FAILED', 'FAILED')]
        for state, http_status, code, tx_status in cases:
            res = self._verify_with(tx, (False, state, {"gateway_state": state}))
            self.assertEqual(res.status_code, http_status)
            self.assertEqual(res.data['error']['code'], code)
            tx.refresh_from_db()
            self.assertEqual(tx.status, tx_status)
        self.assertFalse(FamilySubscription.objects.filter(family=self.family).exists())

    def test_chapa_http_responses_map_to_gateway_states(self):
        import io
        import os
        import urllib.error
        from unittest.mock import patch
        from apps.payments.providers import get_payment_provider

        def http_error(code):
            return urllib.error.HTTPError('u', code, 'x', {}, io.BytesIO(b'{"message":"x"}'))

        with patch.dict(os.environ, {"CHAPA_SECRET_KEY": "CHASECK_TEST-unitkey123"}):
            for exc, expected in ((http_error(404), 'PENDING'), (http_error(401), 'UNREACHABLE'),
                                  (http_error(500), 'UNREACHABLE'), (TimeoutError(), 'UNREACHABLE')):
                with patch('urllib.request.urlopen', side_effect=exc):
                    ok, _, details = get_payment_provider('CHAPA').verify_transaction_status('KK-TX-1')
                self.assertFalse(ok)
                self.assertEqual(details['gateway_state'], expected)

    def test_webhook_keeps_payment_open_when_chapa_unreachable(self):
        from unittest.mock import patch
        tx = self._pending_chapa_tx('KK-TX-HOOK')
        target = 'apps.payments.providers.chapa.ChapaPaymentProvider'
        with patch(f'{target}.verify_webhook_signature', return_value=(True, '')), patch(
            f'{target}.verify_transaction_status', return_value=(False, 'down', {"gateway_state": "UNREACHABLE"})
        ):
            ok, _, _ = process_payment_webhook('CHAPA', b'{}', {"tx_ref": tx.reference, "status": "success"}, {})
        self.assertFalse(ok)
        tx.refresh_from_db()
        self.assertEqual(tx.status, PaymentTransaction.TransactionStatus.PENDING)

    def test_early_renewal_keeps_remaining_days_and_plan_switch_starts_today(self):
        from datetime import timedelta
        paid = {"gateway_state": "PAID", "amount": "9999", "currency": "ETB", "reference": "AP1"}
        self.assertEqual(self._verify_with(self._pending_chapa_tx('KK-TX-R1'), (True, 'ok', paid)).status_code, 200)
        sub = FamilySubscription.objects.get(family=self.family)
        first_start, first_end = sub.current_period_start, sub.current_period_end

        self.assertEqual(self._verify_with(self._pending_chapa_tx('KK-TX-R2'), (True, 'ok', paid)).status_code, 200)
        sub.refresh_from_db()
        self.assertEqual(sub.current_period_start, first_start)
        self.assertEqual(sub.current_period_end, first_end + timedelta(days=30))
        renewal = PaymentTransaction.objects.get(reference='KK-TX-R2').invoice
        self.assertEqual(renewal.billing_period_start, first_end)

        upgrade = self._pending_chapa_tx('KK-TX-R3', 'dynasty-legacy')
        self.assertEqual(self._verify_with(upgrade, (True, 'ok', paid)).status_code, 200)
        sub.refresh_from_db()
        self.assertEqual(sub.plan.slug, 'dynasty-legacy')
        self.assertLess(sub.current_period_end, timezone.now() + timedelta(days=31))

    def test_webhook_processing_activates_subscription(self):
        """Validates that a verified webhook completes the transaction, creates an invoice, and activates subscription."""
        import json
        import os
        from io import BytesIO
        from unittest.mock import patch

        class FakeHTTPResponse:
            def __init__(self, body_dict):
                self._buf = BytesIO(json.dumps(body_dict).encode('utf-8'))

            def read(self):
                return self._buf.read()

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        plan = Plan.objects.get(slug='family-roots')
        with patch.dict(os.environ, {"CHAPA_SECRET_KEY": "CHASECK_TEST-unitkey123", "PAYMENT_SANDBOX_MODE": "True"}):
            with patch('urllib.request.urlopen', return_value=FakeHTTPResponse({
                "status": "success",
                "data": {"checkout_url": "https://checkout.chapa.co/checkout/payment/webhook-test"},
            })):
                checkout = initiate_subscription_checkout(
                    family=self.family,
                    user=self.owner,
                    plan=plan,
                    provider_name='CHAPA'
                )
            ref = checkout['reference']

            # Simulate webhook callback from Chapa + outbound verify API response
            payload = {
                "event": "charge.success",
                "tx_ref": ref,
                "status": "success",
                "amount": "350.00",
                "currency": "ETB"
            }

            with patch('urllib.request.urlopen', return_value=FakeHTTPResponse({
                "status": "success",
                "data": {"tx_ref": ref, "status": "success", "amount": "350.00", "currency": "ETB"},
            })):
                success, msg, details = process_payment_webhook(
                    provider_name='CHAPA',
                    raw_payload=b'{}',
                    payload_dict=payload,
                    headers={}
                )

        self.assertTrue(success)
        self.assertEqual(details['subscription_status'], 'ACTIVE')

        # Check transaction status
        tx = PaymentTransaction.objects.get(reference=ref)
        self.assertEqual(tx.status, PaymentTransaction.TransactionStatus.COMPLETED)
        self.assertIsNotNone(tx.completed_at)

        # Check subscription was activated
        self.family.refresh_from_db()
        self.assertTrue(self.family.subscription.is_active_subscription)
        self.assertEqual(self.family.subscription.plan.slug, 'family-roots')

        # Check Invoice generated
        self.assertEqual(self.family.invoices.count(), 1)
        invoice = self.family.invoices.first()
        self.assertEqual(invoice.status, Invoice.InvoiceStatus.PAID)
        self.assertEqual(invoice.amount, Decimal('350.00'))

    def test_idempotent_duplicate_webhook_prevention(self):
        """Ensures that repeated webhook deliveries do not duplicate invoices or charges."""
        from unittest.mock import patch
        tx = self._pending_chapa_tx('KK-TX-IDEMP')
        payload = {"tx_ref": tx.reference, "status": "success"}
        paid = (True, 'ok', {"gateway_state": "PAID", "amount": "350.00", "currency": "ETB"})
        target = 'apps.payments.providers.chapa.ChapaPaymentProvider'
        with patch(f'{target}.verify_webhook_signature', return_value=(True, '')), patch(
            f'{target}.verify_transaction_status', return_value=paid
        ):
            success1, _, _ = process_payment_webhook('CHAPA', b'', payload, {})
            self.assertTrue(success1)
            self.assertEqual(self.family.invoices.count(), 1)

            success2, msg2, _ = process_payment_webhook('CHAPA', b'', payload, {})
        self.assertTrue(success2)
        self.assertIn("idempotently", msg2)
        self.assertEqual(self.family.invoices.count(), 1)  # Still exactly 1 invoice!

    def test_billing_and_payment_endpoints_restricted_to_owner_or_billing_admin(self):
        """
        Proves Account A (Owner) manages subscription & billing, while Account B
        (invited Viewer or Admin) keeps workspace access with read-only plan status
        and gets 403 FORBIDDEN on billing/payment endpoints unless explicitly granted billing.manage.
        """
        plan = Plan.objects.get(slug='family-roots')
        now = timezone.now()
        FamilySubscription.objects.create(
            family=self.family,
            plan=plan,
            status=FamilySubscription.SubscriptionStatus.ACTIVE,
            current_period_start=now,
            current_period_end=now + timezone.timedelta(days=30),
        )

        # Invited member (initially FAMILY_ADMIN to verify even Admin cannot access owner billing by default)
        invited = User.objects.create_user(
            email='invitedmember@kinkeep.com',
            password='SecurePassword123!',
            full_name='Kal Unknown',
            status=User.AccountStatus.ACTIVE,
        )
        admin_role, _ = FamilyRole.objects.get_or_create(
            code=FamilyRole.SystemRole.ADMIN,
            defaults={'name': 'Family Administrator', 'is_system': True},
        )
        invited_membership = FamilyMembership.objects.create(
            family=self.family,
            user=invited,
            role=admin_role,
            status=FamilyMembership.MembershipStatus.ACTIVE,
        )

        # Owner accesses billing endpoints cleanly
        self.client.force_authenticate(user=self.owner)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/invoices/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/payments/transactions/").status_code, 200)
        owner_sub = self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/subscription/")
        self.assertEqual(owner_sub.status_code, 200)
        self.assertIn('currency', owner_sub.data['data'])

        # Invited member is blocked from all private billing & payment mutations/reads
        self.client.force_authenticate(user=invited)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/invoices/").status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/payments/transactions/").status_code, 403)
        self.assertEqual(
            self.client.post(f"/api/v1/families/by-slug/{self.family.slug}/payments/checkout/", {
                "plan_slug": "dynasty-legacy",
                "provider": "CHAPA",
            }, format='json').status_code,
            403,
        )
        self.assertEqual(
            self.client.post(f"/api/v1/families/by-slug/{self.family.slug}/payments/verify/", {
                "reference": "KK-TX-NONEXISTENT",
            }, format='json').status_code,
            403,
        )
        self.assertEqual(self.client.post(f"/api/v1/families/by-slug/{self.family.slug}/subscription/cancel/").status_code, 403)

        # Invited member retains read-only plan status (no billing/pricing details) & shared workspace access
        member_sub = self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/subscription/")
        self.assertEqual(member_sub.status_code, 200)
        self.assertEqual(member_sub.data['data']['plan']['name'], 'Family Roots')
        self.assertTrue(member_sub.data['data']['is_active_subscription'])
        self.assertNotIn('currency', member_sub.data['data'])
        self.assertNotIn('price_etb', member_sub.data['data']['plan'])
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/storage/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/dashboard-summary").status_code, 200)

        # Explicit billing.manage permission grants billing access to delegated billing admin
        billing_role = FamilyRole.objects.create(code='FAMILY_BILLING_ADMIN', name='Billing Admin', is_system=False)
        billing_perm = Permission.objects.create(code='billing.manage', name='Manage Billing', module='billing')
        RolePermission.objects.create(role=billing_role, permission=billing_perm)
        invited_membership.role = billing_role
        invited_membership.save(update_fields=['role'])

        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/invoices/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/payments/transactions/").status_code, 200)

    def test_bank_transfer_cannot_self_verify_and_webhook_rejects_amount_mismatch(self):
        """
        Ensures Bank Transfers stay PENDING until Super Admin verification,
        mismatched webhook amounts fail safely, and live mode rejects missing credentials.
        """
        import os
        from unittest.mock import patch

        self.client.force_authenticate(user=self.owner)
        bank_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family.slug}/payments/bank-transfer/",
            {
                "plan_slug": "dynasty-legacy",
                "bank_name": "Commercial Bank of Ethiopia (CBE)",
                "bank_reference": "FT2699887766",
                "currency": "ETB",
                "evidence_note": "Branch deposit receipt",
            },
            format="json",
        )
        self.assertEqual(bank_res.status_code, 201)
        ref = bank_res.data['data']['reference']
        self.assertEqual(bank_res.data['data']['status'], 'PENDING')

        # Billing admin cannot self-verify a Bank Transfer
        verify_res = self.client.post(
            f"/api/v1/families/by-slug/{self.family.slug}/payments/verify/",
            {"reference": ref},
            format="json",
        )
        self.assertEqual(verify_res.status_code, 400)
        self.assertEqual(verify_res.data['error']['code'], 'AWAITING_ADMIN_VERIFICATION')

        # Amount mismatch in Chapa webhook marks transaction FAILED without activating subscription
        import json
        import os
        from io import BytesIO
        from unittest.mock import patch

        class FakeHTTPResponse:
            def __init__(self, body_dict):
                self._buf = BytesIO(json.dumps(body_dict).encode('utf-8'))

            def read(self):
                return self._buf.read()

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        plan = Plan.objects.get(slug='dynasty-legacy')
        with patch.dict(os.environ, {"CHAPA_SECRET_KEY": "CHASECK_TEST-unitkey123", "PAYMENT_SANDBOX_MODE": "True"}):
            with patch('urllib.request.urlopen', return_value=FakeHTTPResponse({
                "status": "success",
                "data": {"checkout_url": "https://checkout.chapa.co/checkout/payment/mismatch-test"},
            })):
                checkout = initiate_subscription_checkout(self.family, self.owner, plan, 'CHAPA')
            with patch('urllib.request.urlopen', return_value=FakeHTTPResponse({
                "status": "success",
                "data": {"tx_ref": checkout['reference'], "status": "success", "amount": "1.00", "currency": "ETB"},
            })):
                ok_mismatch, msg_mismatch, _ = process_payment_webhook(
                    'CHAPA',
                    b'',
                    {"tx_ref": checkout['reference'], "amount": "1.00", "currency": "ETB"},
                    {},
                )
        self.assertFalse(ok_mismatch)
        self.assertIn("Amount mismatch", msg_mismatch)
        tx = PaymentTransaction.objects.get(reference=checkout['reference'])
        self.assertEqual(tx.status, PaymentTransaction.TransactionStatus.FAILED)

        # Strict live mode without credentials rejects checkout & signatureless webhooks
        with patch.dict(os.environ, {"PAYMENT_SANDBOX_MODE": "False", "CHAPA_SECRET_KEY": "", "CHAPA_WEBHOOK_SECRET": ""}):
            live_checkout = self.client.post(
                f"/api/v1/families/by-slug/{self.family.slug}/payments/checkout/",
                {"plan_slug": "family-roots", "provider": "CHAPA"},
                format="json",
            )
            self.assertEqual(live_checkout.status_code, 400)
            ok_sig, _, _ = process_payment_webhook('CHAPA', b'{}', {"tx_ref": checkout['reference']}, {})
            self.assertFalse(ok_sig)

        # Super Admin reconciling the pending Bank Transfer activates the family's subscription and creates Invoice
        from apps.platform_admin.services import reconcile_payment_transaction
        from apps.subscriptions.models import FamilySubscription, Invoice
        admin_user = User.objects.create_superuser(email='payadmin@kinkeep.com', password='AdminPassword123!', full_name='Pay Admin')
        bank_tx = PaymentTransaction.objects.get(reference=ref)
        reconcile_payment_transaction(
            payment_id=str(bank_tx.id),
            target_status='COMPLETED',
            reason='Verified CBE deposit slip',
            verification_reference='CBE-VERIFIED-99',
            actor=admin_user,
        )
        bank_tx.refresh_from_db()
        self.assertEqual(bank_tx.status, PaymentTransaction.TransactionStatus.COMPLETED)
        sub = FamilySubscription.objects.get(family=self.family)
        self.assertEqual(sub.plan.slug, 'dynasty-legacy')
        self.assertEqual(sub.status, FamilySubscription.SubscriptionStatus.ACTIVE)
        self.assertTrue(Invoice.objects.filter(family=self.family, status=Invoice.InvoiceStatus.PAID).exists())

    def test_chapa_return_verify_pdf_receipt_zip_export_and_get_webhook(self):
        """
        Proves VerifyPaymentStatusView succeeds with live webhook secret set,
        GET webhook verifies server-side, invoice PDF downloads %PDF-, and export returns ZIP.
        """
        import json
        import os
        import hmac
        import hashlib
        from io import BytesIO
        from unittest.mock import patch
        from apps.subscriptions.models import Invoice

        class FakeHTTPResponse:
            def __init__(self, body_dict):
                self._buf = BytesIO(json.dumps(body_dict).encode('utf-8'))

            def read(self):
                return self._buf.read()

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        self.client.force_authenticate(user=self.owner)
        with patch.dict(os.environ, {
            "PAYMENT_SANDBOX_MODE": "True",
            "CHAPA_SECRET_KEY": "CHASECK_TEST-unitkey123",
            "CHAPA_WEBHOOK_SECRET": "real-chapa-webhook-secret",
        }):
            with patch('urllib.request.urlopen', return_value=FakeHTTPResponse({
                "status": "success",
                "data": {"checkout_url": "https://checkout.chapa.co/checkout/payment/verify-test"},
            })):
                init_res = self.client.post(
                    f"/api/v1/families/by-slug/{self.family.slug}/payments/checkout/",
                    {"plan_slug": "family-roots", "provider": "CHAPA"},
                    format="json",
                )
            self.assertEqual(init_res.status_code, 200)
            ref = init_res.data['data']['reference']
            self.assertIn("checkout.chapa.co", init_res.data['data']['checkout_url'])

            # Return verify works via Chapa API verify even when CHAPA_WEBHOOK_SECRET is configured
            with patch('urllib.request.urlopen', return_value=FakeHTTPResponse({
                "status": "success",
                "data": {"tx_ref": ref, "status": "success", "amount": "350.00", "currency": "ETB"},
            })):
                ver_res = self.client.post(
                    f"/api/v1/families/by-slug/{self.family.slug}/payments/verify/",
                    {"reference": ref},
                    format="json",
                )
            self.assertEqual(ver_res.status_code, 200)
            self.assertEqual(ver_res.data['data']['status'], 'COMPLETED')

            # Signed Chapa POST webhook also succeeds & validates signature
            raw = b'{"tx_ref":"' + ref.encode('utf-8') + b'","status":"success"}'
            sig = hmac.new(b"real-chapa-webhook-secret", raw, hashlib.sha256).hexdigest()
            hook_res = self.client.post(
                "/api/v1/payments/webhooks/chapa/",
                data=raw,
                content_type="application/json",
                HTTP_CHAPA_SIGNATURE=sig,
            )
            self.assertEqual(hook_res.status_code, 200)

            # GET Chapa callback verification also succeeds idempotently
            get_hook = self.client.get(f"/api/v1/payments/webhooks/chapa/?trx_ref={ref}")
            self.assertEqual(get_hook.status_code, 200)

        # Download real generated PDF invoice receipt
        inv = Invoice.objects.filter(family=self.family).first()
        self.assertIsNotNone(inv)
        pdf_res = self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/invoices/{inv.id}/receipt/")
        self.assertEqual(pdf_res.status_code, 200)
        self.assertEqual(pdf_res['Content-Type'], 'application/pdf')
        self.assertTrue(pdf_res.content.startswith(b'%PDF-'))

        # Download real ZIP archive export
        zip_res = self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/export/")
        self.assertEqual(zip_res.status_code, 200)
        self.assertEqual(zip_res['Content-Type'], 'application/zip')
        self.assertTrue(zip_res.content.startswith(b'PK'))

    def test_chapa_real_gateway_omits_localhost_callback_and_status_endpoint(self):
        """Verifies real CHAPA_SECRET_KEY path calls api.chapa.co, omits localhost callback_url, and reports gateway-status."""
        import json
        import os
        from io import BytesIO
        from unittest.mock import patch

        plan = Plan.objects.get(slug='family-roots')
        captured_payloads = []

        class FakeHTTPResponse:
            def __init__(self, body_dict):
                self._buf = BytesIO(json.dumps(body_dict).encode('utf-8'))

            def read(self):
                return self._buf.read()

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        def fake_urlopen(req, timeout=20):
            if req.get_method() == 'GET' and '/transaction/verify/' in req.full_url:
                return FakeHTTPResponse({
                    "status": "success",
                    "message": "Payment details",
                    "data": {
                        "tx_ref": req.full_url.rsplit('/', 1)[-1],
                        "reference": "APQ1TESTRECEIPT99",
                        "status": "success",
                        "amount": "450.00",
                        "currency": "ETB",
                        "method": "telebirr",
                    },
                })
            body = json.loads(req.data.decode('utf-8'))
            captured_payloads.append((req.full_url, body))
            return FakeHTTPResponse({
                "status": "success",
                "message": "Hosted Link",
                "data": {"checkout_url": "https://checkout.chapa.co/checkout/payment/test-live-session"},
            })

        with patch.dict(os.environ, {
            "CHAPA_SECRET_KEY": "CHASECK_TEST-reallivekey123",
            "PAYMENT_SANDBOX_MODE": "False",
            "BACKEND_URL": "http://localhost:8000",
            "FRONTEND_URL": "http://localhost:3000",
        }):
            # Check gateway-status endpoint
            status_res = self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/payments/gateway-status/")
            self.assertEqual(status_res.status_code, 200)
            self.assertTrue(status_res.data['data']['chapa']['configured'])
            self.assertEqual(status_res.data['data']['chapa']['mode'], 'chapa_test_api')

            with patch('urllib.request.urlopen', side_effect=fake_urlopen):
                res = initiate_subscription_checkout(
                    family=self.family,
                    user=self.owner,
                    plan=plan,
                    provider_name='CHAPA',
                    callback_url='http://localhost:8000/api/v1/payments/webhooks/chapa/',
                    return_url='http://localhost:3000/pay-family/billing/checkout',
                )

            self.assertEqual(res['checkout_url'], 'https://checkout.chapa.co/checkout/payment/test-live-session')
            self.assertEqual(res['gateway_mode'], 'chapa_test_api')
            self.assertEqual(len(captured_payloads), 1)
            target_url, sent_payload = captured_payloads[0]
            self.assertEqual(target_url, 'https://api.chapa.co/v1/transaction/initialize')
            self.assertNotIn('callback_url', sent_payload)
            self.assertIn('return_url', sent_payload)
            self.assertEqual(sent_payload['tx_ref'], res['reference'])

            with patch('urllib.request.urlopen', side_effect=fake_urlopen):
                verify_res = self.client.post(
                    f"/api/v1/families/by-slug/{self.family.slug}/payments/verify/",
                    {"reference": res['reference']},
                    format='json',
                )
            self.assertEqual(verify_res.status_code, 200)
            tx_data = verify_res.data['data']
            self.assertEqual(tx_data['status'], 'COMPLETED')
            self.assertEqual(tx_data['provider_tx_id'], 'APQ1TESTRECEIPT99')
            # Test keys (CHASECK_TEST-...) omit chapa.link receipt URL because chapa.link only serves live receipts
            self.assertEqual(tx_data['chapa_receipt_url'], '')
            self.assertTrue(tx_data['invoice_id'])
            self.assertTrue(tx_data['invoice_number'].startswith('INV-'))
            self.assertIn(f"/invoices/{tx_data['invoice_id']}/receipt/", tx_data['invoice_pdf_url'])

            with patch.dict(os.environ, {"CHAPA_SECRET_KEY": "CHASECK_LIVE-livekey123"}):
                live_res = self.client.post(
                    f"/api/v1/families/by-slug/{self.family.slug}/payments/verify/",
                    {"reference": res['reference']},
                    format='json',
                )
                self.assertEqual(live_res.status_code, 200)
                self.assertEqual(
                    live_res.data['data']['chapa_receipt_url'],
                    'https://chapa.link/payment-receipt/APQ1TESTRECEIPT99',
                )

    def test_bank_transfer_reconcile_upgrades_existing_subscription_and_unconfigured_providers(self):
        """Approving a manual Bank Transfer for an upgrade updates existing FamilySubscription and issues a PAID invoice."""
        from apps.platform_admin.services import reconcile_payment_transaction
        from apps.subscriptions.models import FamilySubscription, Invoice

        self.client.force_authenticate(user=self.owner)
        gw = self.client.get(f"/api/v1/families/by-slug/{self.family.slug}/payments/gateway-status/")
        self.assertEqual(gw.status_code, 200)
        self.assertEqual(set(gw.data['data']), {'chapa'})

        free_plan = Plan.objects.create(
            name="Free Tier",
            slug="free-tier-upgrade-test",
            price_etb="0.00",
            price_usd="0.00",
            member_limit=10,
            storage_limit_bytes=500 * 1024 * 1024,
            is_active=True,
        )
        pro_plan = Plan.objects.create(
            name="Legacy Pro",
            slug="legacy-pro-upgrade-test",
            price_etb="450.00",
            price_usd="9.99",
            member_limit=50,
            storage_limit_bytes=10 * 1024 * 1024 * 1024,
            is_active=True,
        )
        from datetime import timedelta
        existing_sub = FamilySubscription.objects.create(
            family=self.family,
            plan=free_plan,
            status=FamilySubscription.SubscriptionStatus.ACTIVE,
            current_period_end=timezone.now() + timedelta(days=30),
        )
        tx = PaymentTransaction.objects.create(
            family=self.family,
            subscription=existing_sub,
            plan=pro_plan,
            user=self.owner,
            provider=PaymentTransaction.PaymentProvider.BANK_TRANSFER,
            reference="KK-TX-BANK-UPGRADE-01",
            idempotency_key="idem-bank-upgrade-01",
            amount="450.00",
            currency="ETB",
            status=PaymentTransaction.TransactionStatus.PENDING,
        )
        superadmin = User.objects.create_superuser(
            email="reconcile.admin@kinkeep.com", password="Password123!", full_name="Reconcile Admin"
        )
        reconcile_payment_transaction(
            payment_id=str(tx.id),
            target_status=PaymentTransaction.TransactionStatus.COMPLETED,
            reason="Verified CBE deposit slip",
            verification_reference="CBE-2026-8899",
            actor=superadmin,
        )
        existing_sub.refresh_from_db()
        tx.refresh_from_db()
        self.assertEqual(existing_sub.plan_id, pro_plan.id)
        self.assertEqual(existing_sub.status, FamilySubscription.SubscriptionStatus.ACTIVE)
        self.assertIsNotNone(tx.invoice_id)
        self.assertEqual(tx.invoice.status, Invoice.InvoiceStatus.PAID)
        self.assertEqual(tx.invoice.subscription_id, existing_sub.id)


