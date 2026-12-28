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
