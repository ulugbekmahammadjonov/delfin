from django.test import TestCase
from rest_framework.test import APIClient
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
