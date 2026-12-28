from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from settings_app.models import StaffPayrollSettings
from users.models import User
from .models import StaffMember, StaffShift


class StaffMemberApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='admin_staff', password='secret', role='super_admin')
        self.api = APIClient()
        self.api.force_authenticate(user=self.user)

    def test_create_member_with_blank_role(self):
        res = self.api.post(
            '/staff/members/create/',
            {
                'name': 'Test Xodim',
                'role': '',
                'phone': '+998901234567',
                'hourly_rate': 20000,
                'status': 'active',
            },
            format='json',
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data['data']['name'], 'Test Xodim')
        self.assertEqual(res.data['data']['role'], '')

    def test_delete_member_cascades_shifts_and_returns_id(self):
        member = StaffMember.objects.create(name='Ali Xodim', role='', phone='+998901112233', hourly_rate=20000)
        StaffShift.objects.create(
            employee=member,
            employee_name=member.name,
            date='2026-12-28',
            check_in_time='08:00',
            check_out_time='16:00',
            total_work_hours=8,
            hourly_rate=20000,
            earned_amount=160000,
            balance=160000,
        )

        res = self.api.delete(f'/staff/members/{member.id}/delete/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data['data']['id'], member.id)
        self.assertFalse(StaffMember.objects.filter(pk=member.id).exists())
        self.assertFalse(StaffShift.objects.filter(employee_id=member.id).exists())

        res_404 = self.api.delete(f'/staff/members/{member.id}/delete/')
        self.assertEqual(res_404.status_code, 404)

    def test_create_shift_without_checkout_means_still_working(self):
        member = StaffMember.objects.create(name='Vali Xodim', role='', phone='+998901119988', hourly_rate=20000)
        res = self.api.post(
            '/staff/shifts/create/',
            {
                'employee': member.id,
                'date': '2026-12-28',
                'check_in_time': '09:00',
                'check_out_time': '',
                'break_hours': 0,
                'cash_advance': 50000,
                'sync_to_cashier': False,
            },
            format='json',
        )
        self.assertEqual(res.status_code, 200)
        data = res.data['data']
        self.assertEqual(data['check_in_time'], '09:00')
        self.assertEqual(data['check_out_time'], '')
        self.assertEqual(data['total_work_hours'], 0.0)
        self.assertEqual(data['earned_amount'], 0.0)
        self.assertEqual(data['balance'], -50000.0)

    def test_updating_bonus_recalculates_only_current_month_shifts(self):
        today = timezone.localdate()
        current_month_date = today.strftime('%Y-%m-%d')
        prev_year = today.year if today.month > 1 else today.year - 1
        prev_month = today.month - 1 if today.month > 1 else 12
        prev_month_date = f'{prev_year:04d}-{prev_month:02d}-15'

        payroll = StaffPayrollSettings.get_solo()
        payroll.bonus_enabled = False
        payroll.save()

        member = StaffMember.objects.create(name='Sardor Xodim', role='', phone='+998901112200', hourly_rate=20000)

        # Shift from 18:00 to 22:00 (4 hours total, 2h after 20:00)
        res_cur = self.api.post(
            '/staff/shifts/create/',
            {
                'employee': member.id,
                'date': current_month_date,
                'check_in_time': '18:00',
                'check_out_time': '22:00',
                'break_hours': 0,
                'cash_advance': 10000,
                'sync_to_cashier': False,
            },
            format='json',
        )
        res_prev = self.api.post(
            '/staff/shifts/create/',
            {
                'employee': member.id,
                'date': prev_month_date,
                'check_in_time': '18:00',
                'check_out_time': '22:00',
                'break_hours': 0,
                'cash_advance': 0,
                'sync_to_cashier': False,
            },
            format='json',
        )
        self.assertEqual(res_cur.data['data']['earned_amount'], 80000.0)
        self.assertEqual(res_prev.data['data']['earned_amount'], 80000.0)

        # Enable bonus: 20:00 - 05:00 at 30 000 so'm/soat
        res_patch = self.api.patch(
            '/tariff_settings/payroll/',
            {
                'bonus_enabled': True,
                'bonus_start_time': '20:00',
                'bonus_end_time': '05:00',
                'bonus_hourly_rate': 30000,
            },
            format='json',
        )
        self.assertEqual(res_patch.status_code, 200)
        self.assertEqual(res_patch.data['data']['recalculated_shifts_count'], 1)

        cur_shift = StaffShift.objects.get(pk=res_cur.data['data']['id'])
        prev_shift = StaffShift.objects.get(pk=res_prev.data['data']['id'])
        # 2h * 20 000 + 2h * 30 000 = 100 000; balance = 100 000 - 10 000 = 90 000
        self.assertEqual(cur_shift.bonus_hours, 2.0)
        self.assertEqual(cur_shift.regular_hours, 2.0)
        self.assertEqual(cur_shift.earned_amount, 100000.0)
        self.assertEqual(cur_shift.balance, 90000.0)
        # Previous month untouched
        self.assertEqual(prev_shift.earned_amount, 80000.0)

        # Disable bonus -> recalculates back to 80 000
        res_off = self.api.patch('/tariff_settings/payroll/', {'bonus_enabled': False}, format='json')
        self.assertEqual(res_off.status_code, 200)
        cur_shift.refresh_from_db()
        self.assertEqual(cur_shift.bonus_hours, 0.0)
        self.assertEqual(cur_shift.earned_amount, 80000.0)
        self.assertEqual(cur_shift.balance, 70000.0)

        # Update member individual hourly_rate to 25 000 -> recalculates current month shift to 100 000
        res_rate = self.api.patch(
            f'/staff/members/{member.id}/update/',
            {'hourly_rate': 25000},
            format='json',
        )
        self.assertEqual(res_rate.status_code, 200)
        cur_shift.refresh_from_db()
        prev_shift.refresh_from_db()
        self.assertEqual(cur_shift.earned_amount, 100000.0)
        self.assertEqual(cur_shift.balance, 90000.0)
        self.assertEqual(prev_shift.earned_amount, 80000.0)
