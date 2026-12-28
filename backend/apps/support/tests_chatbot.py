from decimal import Decimal
import uuid
from rest_framework import status
from rest_framework.test import APITestCase

from apps.subscriptions.models import Plan


class VisitorChatbotTests(APITestCase):
    def test_public_visitor_chatbot_answers_pricing_and_chat_in_en_and_am(self):
        Plan.objects.create(
            name='Family Roots',
            slug=f'family-roots-{uuid.uuid4().hex[:6]}',
            price_etb=Decimal('350.00'),
            price_usd=Decimal('5.00'),
            storage_limit_bytes=25 * 1024 * 1024 * 1024,
            member_limit=25,
            is_active=True,
        )

        res = self.client.post(
            '/api/v1/support/chatbot/',
            {'message': 'What plans and pricing do you offer?', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('Family Roots', res.data['data']['reply'])
        self.assertIn('350 ETB', res.data['data']['reply'])

        res_am = self.client.post(
            '/api/v1/support/chatbot/',
            {'message': 'የቤተሰብ የቡድን ውይይት እንዴት ይሠራል?', 'language': 'am'},
            format='json',
        )
        self.assertEqual(res_am.status_code, status.HTTP_200_OK)
        self.assertIn('Telegram', res_am.data['data']['reply'])
