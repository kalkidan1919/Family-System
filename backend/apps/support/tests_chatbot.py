from decimal import Decimal
import json
from unittest.mock import Mock, patch
import uuid

from django.core.cache import cache
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.subscriptions.models import Plan


class VisitorChatbotTests(APITestCase):
    def setUp(self):
        cache.clear()
        Plan.objects.create(
            name='Family Roots',
            slug=f'family-roots-{uuid.uuid4().hex[:6]}',
            price_etb=Decimal('350.00'),
            price_usd=Decimal('5.00'),
            storage_limit_bytes=25 * 1024 * 1024 * 1024,
            member_limit=25,
            is_active=True,
        )

    @override_settings(GEMINI_API_KEY='', OPENAI_API_KEY='', AI_PROVIDER='')
    def test_public_visitor_chatbot_fallback_answers_pricing_and_chat_in_en_and_am(self):
        res = self.client.post(
            '/api/v1/support/chatbot/',
            {'message': 'What plans and pricing do you offer?', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('Family Roots', res.data['data']['reply'])
        self.assertIn('350 ETB', res.data['data']['reply'])
        self.assertEqual(res.data['data']['mode'], 'guide')

        res_am = self.client.post(
            '/api/v1/support/chatbot/',
            {'message': 'የቤተሰብ የቡድን ውይይት እንዴት ይሠራል?', 'language': 'am'},
            format='json',
        )
        self.assertEqual(res_am.status_code, status.HTTP_200_OK)
        self.assertIn('Telegram', res_am.data['data']['reply'])

    @override_settings(GEMINI_API_KEY='test-gemini-key', OPENAI_API_KEY='', AI_PROVIDER='gemini')
    @patch('apps.common.ai_insights.requests.post')
    def test_visitor_chatbot_uses_gemini_api_with_history_and_live_context(self, mock_post):
        mock_resp = Mock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            'candidates': [
                {
                    'content': {
                        'parts': [
                            {
                                'text': json.dumps({
                                    'reply': 'Wedding guests can scan the printable table QR code to upload photos directly into your shared event album.',
                                    'action_keys': ['qr_vault', 'register'],
                                    'suggested_prompts': ['Does it cost anything?', 'How much storage do we get?'],
                                })
                            }
                        ]
                    }
                }
            ]
        }
        mock_post.return_value = mock_resp

        res = self.client.post(
            '/api/v1/support/chatbot/',
            {
                'message': 'Can wedding guests upload without creating an account?',
                'language': 'en',
                'history': [
                    {'role': 'user', 'content': 'Tell me about weddings'},
                    {'role': 'assistant', 'content': 'KinKeep creates event QR codes.'},
                ],
            },
            format='json',
        )

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        data = res.data['data']
        self.assertEqual(data['mode'], 'ai')
        self.assertEqual(data['provider'], 'gemini')
        self.assertIn('QR', data['reply'])
        self.assertEqual(data['quick_actions'][0]['href'], '/#qr-vault')
        self.assertTrue(mock_post.called)
        sent_payload = mock_post.call_args.kwargs['json']
        # Verify live DB plan context + history were injected into Gemini contents
        contents_text = json.dumps(sent_payload['contents'])
        self.assertIn('Family Roots', contents_text)
        self.assertIn('Tell me about weddings', contents_text)

    @override_settings(GEMINI_API_KEY='test-gemini-key', OPENAI_API_KEY='', AI_PROVIDER='gemini')
    @patch('apps.common.ai_insights.requests.post')
    def test_visitor_chatbot_degrades_gracefully_when_ai_provider_errors(self, mock_post):
        mock_resp = Mock()
        mock_resp.status_code = 503
        mock_resp.text = 'Service unavailable'
        mock_resp.json.return_value = {'error': {'status': 'UNAVAILABLE', 'message': 'Overloaded'}}
        mock_post.return_value = mock_resp

        res = self.client.post(
            '/api/v1/support/chatbot/',
            {'message': 'How does Family Group Chat work?', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['data']['mode'], 'guide')
        self.assertIn('Family Circle', res.data['data']['reply'])

    @override_settings(GEMINI_API_KEY='test-gemini-key', OPENAI_API_KEY='', AI_PROVIDER='gemini')
    @patch('apps.common.ai_insights.requests.get')
    @patch('apps.common.ai_insights.requests.post')
    def test_visitor_chatbot_fails_over_to_next_gemini_model_on_503(self, mock_post, mock_get):
        mock_get.return_value = Mock(status_code=200, json=lambda: {'models': []})
        resp_503 = Mock(status_code=503)
        resp_503.json.return_value = {'error': {'status': 'UNAVAILABLE', 'message': 'High demand'}}
        resp_200 = Mock(status_code=200)
        resp_200.json.return_value = {
            'candidates': [{'content': {'parts': [{'text': json.dumps({
                'reply': 'Your relatives in Gondar and Toronto collaborate inside one shared family space.',
                'action_keys': ['register'],
                'suggested_prompts': ['Is it free to start?'],
            })}]}}]
        }
        mock_post.side_effect = [resp_503, resp_200]

        res = self.client.post(
            '/api/v1/support/chatbot/',
            {'message': 'Gondar and Toronto collaboration?', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['data']['mode'], 'ai')
        self.assertEqual(res.data['data']['model'], 'gemini-2.5-flash-lite')

    @override_settings(GEMINI_API_KEY='', OPENAI_API_KEY='', AI_PROVIDER='')
    def test_visitor_chatbot_answers_greetings_and_small_talk_naturally(self):
        res_hi = self.client.post(
            '/api/v1/support/chatbot/',
            {'message': 'hi', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res_hi.status_code, status.HTTP_200_OK)
        self.assertIn('Selam!', res_hi.data['data']['reply'])
        self.assertIn('How can I help you today?', res_hi.data['data']['reply'])

        res_am = self.client.post(
            '/api/v1/support/chatbot/',
            {'message': 'ሰላም', 'language': 'am'},
            format='json',
        )
        self.assertEqual(res_am.status_code, status.HTTP_200_OK)
        self.assertIn('እንኳን በደህና መጡ', res_am.data['data']['reply'])

        res_thanks = self.client.post(
            '/api/v1/support/chatbot/',
            {'message': 'thank you', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res_thanks.status_code, status.HTTP_200_OK)
        self.assertIn('welcome', res_thanks.data['data']['reply'].lower())

        # Word-boundary guard: 'history' contains 'hi' and should NOT match greeting
        res_story = self.client.post(
            '/api/v1/support/chatbot/',
            {'message': 'Can we save family history stories?', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res_story.status_code, status.HTTP_200_OK)
        self.assertIn('voice memoirs', res_story.data['data']['reply'].lower())
