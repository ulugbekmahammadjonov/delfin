from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from cashier.models import Expense
from settings_app.models import StaffPayrollSettings
from staff.models import StaffBreak, StaffMember, StaffShift
from users.models import User


@override_settings(BOT_API_SECRET='test-bot-secret')
class BotApiTests(TestCase):
    def setUp(self):
        self.api = APIClient()
        self.headers = {'HTTP_X_BOT_SECRET': 'test-bot-secret'}
        self.owner = User.objects.create_user(
            username='boss',
            password='secret',
            role='super_admin',
            phone='+998901000001',
        )
        self.member = StaffMember.objects.create(
            name='Ali Xodim',
            role='',
            phone='+998901000002',
            hourly_rate=20000,
            status='active',
        )
        payroll = StaffPayrollSettings.get_solo()
        payroll.bonus_enabled = False
        payroll.save()

    def test_missing_or_wrong_secret_rejected(self):
        res = self.api.get('/bot/api/auth/me/?telegram_id=12345')
        self.assertEqual(res.status_code, 403)
        res_bad = self.api.get('/bot/api/auth/me/?telegram_id=12345', HTTP_X_BOT_SECRET='wrong')
        self.assertEqual(res_bad.status_code, 403)

    def test_link_owner_and_staff_by_phone(self):
        res_owner = self.api.post(
            '/bot/api/auth/link/',
            {'telegram_id': 111, 'username': 'boss_tg', 'phone': '901000001'},
            format='json',
            **self.headers,
        )
        self.assertEqual(res_owner.status_code, 200)
        self.assertEqual(res_owner.data['data']['role'], 'owner')

        res_staff = self.api.post(
            '/bot/api/auth/link/',
            {'telegram_id': 222, 'username': 'ali_tg', 'phone': '+998 90 100 00 02'},
            format='json',
            **self.headers,
        )
        self.assertEqual(res_staff.status_code, 200)
        self.assertEqual(res_staff.data['data']['role'], 'staff')

        res_unknown = self.api.post(
            '/bot/api/auth/link/',
            {'telegram_id': 999, 'username': 'stranger', 'phone': '+998999999999'},
            format='json',
            **self.headers,
        )
        self.assertEqual(res_unknown.status_code, 404)

    def test_staff_check_in_break_check_out_and_owner_advance(self):
        self.owner.telegram_id = 111
        self.owner.save()
        self.member.telegram_id = 222
        self.member.save()

        # Staff cannot access owner overview
        res_forbid = self.api.get('/bot/api/owner/overview/?telegram_id=222', **self.headers)
        self.assertEqual(res_forbid.status_code, 403)

        # Owner records advance before check-in -> creates advance-only shift (no fake check_in_time)
        res_adv = self.api.post(
            '/bot/api/owner/advance/',
            {
                'telegram_id': 111,
                'employee_id': self.member.id,
                'amount': 120000,
                'note': 'Naqd berildi',
            },
            format='json',
            **self.headers,
        )
        self.assertEqual(res_adv.status_code, 200)
        self.assertEqual(res_adv.data['data']['total_debt_amount'], 120000.0)
        self.assertEqual(Expense.objects.count(), 1)
        shift = StaffShift.objects.get(pk=res_adv.data['data']['shift_id'])
        self.assertEqual(shift.check_in_time, '')
        self.assertEqual(shift.cash_advance, 120000.0)

        # Check-in reuses today's advance-only shift
        # Owner binds forum attendance topic first
        res_bind = self.api.post(
            '/bot/api/owner/attendance-topic/',
            {'telegram_id': 111, 'chat_id': -1001234567890, 'message_thread_id': 42},
            format='json',
            **self.headers,
        )
        self.assertEqual(res_bind.status_code, 200)
        self.assertEqual(res_bind.data['data']['chat_id'], -1001234567890)
        self.assertEqual(res_bind.data['data']['message_thread_id'], 42)

        # Staff cannot bind/unbind topic
        res_staff_bind = self.api.post(
            '/bot/api/owner/attendance-topic/',
            {'telegram_id': 222, 'chat_id': -100123, 'message_thread_id': 1},
            format='json',
            **self.headers,
        )
        self.assertEqual(res_staff_bind.status_code, 403)

        res_in = self.api.post(
            '/bot/api/staff/check-in/',
            {'telegram_id': 222},
            format='json',
            **self.headers,
        )
        self.assertEqual(res_in.status_code, 200)
        self.assertEqual(res_in.data['data']['shift_id'], shift.id)
        self.assertEqual(res_in.data['data']['owner_telegram_ids'], [111])
        self.assertEqual(
            res_in.data['data']['attendance_topic'],
            {'chat_id': -1001234567890, 'message_thread_id': 42},
        )

        # Start and end break
        res_b1 = self.api.post(
            '/bot/api/staff/break/start/',
            {'telegram_id': 222, 'reason': 'Tushlik'},
            format='json',
            **self.headers,
        )
        self.assertEqual(res_b1.status_code, 200)
        self.assertEqual(StaffBreak.objects.count(), 1)

        res_b2 = self.api.post(
            '/bot/api/staff/break/end/',
            {'telegram_id': 222},
            format='json',
            **self.headers,
        )
        self.assertEqual(res_b2.status_code, 200)

        # Check-out closes shift
        res_out = self.api.post(
            '/bot/api/staff/check-out/',
            {'telegram_id': 222},
            format='json',
            **self.headers,
        )
        self.assertEqual(res_out.status_code, 200)
        shift.refresh_from_db()
        self.assertTrue(bool(shift.check_out_time))

        # Staff my-stats omits salary/rate/debt
        res_stats = self.api.get('/bot/api/staff/my-stats/?telegram_id=222', **self.headers)
        self.assertEqual(res_stats.status_code, 200)
        self.assertEqual(res_stats.data['data']['cash_advance'], 120000.0)
        self.assertNotIn('earned_amount', res_stats.data['data'])
        self.assertNotIn('hourly_rate', res_stats.data['data'])
        self.assertNotIn('debt_amount', res_stats.data['data'])

        # Owner overview & staff list work
        res_ov = self.api.get('/bot/api/owner/overview/?telegram_id=111', **self.headers)
        self.assertEqual(res_ov.status_code, 200)
        self.assertEqual(res_ov.data['data']['staff']['total_active'], 1)


@override_settings(BOT_WEBHOOK_SECRET='wh-secret-123', BOT_TOKEN='dummy-token')
class BotWebhookTests(TestCase):
    def setUp(self):
        from unittest.mock import patch

        self.api = APIClient()
        self.headers = {'HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN': 'wh-secret-123'}
        self.owner = User.objects.create_user(
            username='boss_wh',
            password='secret',
            role='super_admin',
            phone='+998901000011',
        )
        self.member = StaffMember.objects.create(
            name='Vali Xodim',
            role='',
            phone='+998901000022',
            hourly_rate=20000,
            status='active',
        )
        payroll = StaffPayrollSettings.get_solo()
        payroll.bonus_enabled = False
        payroll.save()

        self._send_patch = patch('bot_api.webhook.send_message')
        self._edit_patch = patch('bot_api.webhook.edit_message_text')
        self._ans_patch = patch('bot_api.webhook.answer_callback_query')
        self.mock_send = self._send_patch.start()
        self.mock_edit = self._edit_patch.start()
        self.mock_ans = self._ans_patch.start()
        self.addCleanup(self._send_patch.stop)
        self.addCleanup(self._edit_patch.stop)
        self.addCleanup(self._ans_patch.stop)

    def _post(self, payload):
        return self.api.post('/bot/webhook/', payload, format='json', **self.headers)

    def test_webhook_rejects_bad_secret(self):
        res = self.api.post('/bot/webhook/', {'update_id': 1}, format='json')
        self.assertEqual(res.status_code, 403)
        res2 = self.api.post(
            '/bot/webhook/',
            {'update_id': 1},
            format='json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='wrong',
        )
        self.assertEqual(res2.status_code, 403)

    def test_webhook_deduplicates_update_id(self):
        payload = {
            'update_id': 5001,
            'message': {
                'chat': {'id': 777, 'type': 'private'},
                'from': {'id': 777, 'username': 'u1'},
                'text': '/start',
            },
        }
        r1 = self._post(payload)
        r2 = self._post(payload)
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r2.status_code, 200)
        self.assertTrue(r2.data.get('duplicate'))
        self.assertEqual(self.mock_send.call_count, 1)

    def test_webhook_full_owner_staff_and_group_flow(self):
        # Link owner and staff via contact messages
        self._post({
            'update_id': 10,
            'message': {
                'chat': {'id': 1001, 'type': 'private'},
                'from': {'id': 1001, 'username': 'owner_u'},
                'contact': {'phone_number': '+998901000011', 'user_id': 1001},
            },
        })
        self._post({
            'update_id': 11,
            'message': {
                'chat': {'id': 2002, 'type': 'private'},
                'from': {'id': 2002, 'username': 'vali_u'},
                'contact': {'phone_number': '901000022', 'user_id': 2002},
            },
        })
        self.owner.refresh_from_db()
        self.member.refresh_from_db()
        self.assertEqual(self.owner.telegram_id, 1001)
        self.assertEqual(self.member.telegram_id, 2002)

        # Owner binds forum group topic
        self._post({
            'update_id': 12,
            'message': {
                'chat': {'id': -100555666, 'type': 'supergroup', 'title': 'Delfin'},
                'from': {'id': 1001},
                'message_id': 99,
                'message_thread_id': 7,
                'text': '/bind_davomat@delfin_bot',
            },
        })
        payroll = StaffPayrollSettings.get_solo()
        self.assertEqual(payroll.telegram_group_chat_id, -100555666)
        self.assertEqual(payroll.telegram_attendance_thread_id, 7)

        # Staff checks in -> notifies owner + group topic
        self.mock_send.reset_mock()
        self._post({
            'update_id': 13,
            'message': {
                'chat': {'id': 2002, 'type': 'private'},
                'from': {'id': 2002},
                'text': '🟢 Keldim',
            },
        })
        sent_targets = [(c.args[0], c.kwargs.get('message_thread_id')) for c in self.mock_send.call_args_list]
        self.assertIn((2002, None), sent_targets)
        self.assertIn((1001, None), sent_targets)
        self.assertIn((-100555666, 7), sent_targets)

        # Staff break FSM persisted in DB
        self._post({
            'update_id': 14,
            'message': {'chat': {'id': 2002, 'type': 'private'}, 'from': {'id': 2002}, 'text': '☕ Tanaffusga chiqdim'},
        })
        self._post({
            'update_id': 15,
            'message': {'chat': {'id': 2002, 'type': 'private'}, 'from': {'id': 2002}, 'text': 'Tushlik'},
        })
        self.assertEqual(StaffBreak.objects.count(), 1)
        self.assertEqual(StaffBreak.objects.first().reason, 'Tushlik')

        # Staff ends break & checks out
        self._post({
            'update_id': 16,
            'message': {'chat': {'id': 2002, 'type': 'private'}, 'from': {'id': 2002}, 'text': '▶️ Ishga qaytdim'},
        })
        self._post({
            'update_id': 17,
            'message': {'chat': {'id': 2002, 'type': 'private'}, 'from': {'id': 2002}, 'text': '🔴 Ketdim'},
        })
        shift = StaffShift.objects.get(employee=self.member)
        self.assertTrue(bool(shift.check_out_time))

        # Owner direct advance FSM persisted in DB
        self._post({
            'update_id': 18,
            'message': {'chat': {'id': 1001, 'type': 'private'}, 'from': {'id': 1001}, 'text': '💵 Avans berish'},
        })
        self._post({
            'update_id': 19,
            'callback_query': {
                'id': 'cb1',
                'from': {'id': 1001},
                'data': f'adv_emp:{self.member.id}',
                'message': {'chat': {'id': 1001}, 'message_id': 50},
            },
        })
        self._post({
            'update_id': 20,
            'message': {'chat': {'id': 1001, 'type': 'private'}, 'from': {'id': 1001}, 'text': '150 000'},
        })
        self._post({
            'update_id': 21,
            'message': {'chat': {'id': 1001, 'type': 'private'}, 'from': {'id': 1001}, 'text': 'Naqd'},
        })
        self.mock_send.reset_mock()
        self._post({
            'update_id': 22,
            'callback_query': {
                'id': 'cb2',
                'from': {'id': 1001},
                'data': 'adv_confirm',
                'message': {'chat': {'id': 1001}, 'message_id': 51},
            },
        })
        shift.refresh_from_db()
        self.assertEqual(shift.cash_advance, 150000.0)
        self.assertEqual(Expense.objects.count(), 1)
        # Employee got notified privately about advance (without salary/debt words)
        emp_msgs = [c.args[1] for c in self.mock_send.call_args_list if c.args[0] == 2002]
        self.assertEqual(len(emp_msgs), 1)
        self.assertIn('150 000', emp_msgs[0])
        self.assertNotIn('qarz', emp_msgs[0].lower())
        self.assertNotIn('qoldiq', emp_msgs[0].lower())

        # Staff my-stats omits salary/debt
        self.mock_send.reset_mock()
        self._post({
            'update_id': 23,
            'message': {'chat': {'id': 2002, 'type': 'private'}, 'from': {'id': 2002}, 'text': '📈 Mening hisobim'},
        })
        stats_text = self.mock_send.call_args[0][1]
        self.assertIn('150 000', stats_text)
        self.assertNotIn('Ish haqi', stats_text)
        self.assertNotIn('Qarz', stats_text)
