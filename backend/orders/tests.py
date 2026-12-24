from datetime import timedelta
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from clients.models import Client
from clients.serializers import ClientSerializer
from rooms.models import Room
from users.models import User
from .models import Order


class OrderUpdateCrmSyncTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='admin_test', password='secret', role='admin')
        self.api = APIClient()
        self.api.force_authenticate(user=self.user)

        self.room1 = Room.objects.create(name='Kichik sauna', capacity=7, price=75000, vip_price=150000)
        self.room2 = Room.objects.create(name='Katta sauna', capacity=30, price=120000, vip_price=250000)

        self.client_obj = Client.objects.create(
            phone='+998901112233',
            name='Ali Valiyev',
            visits_count=1,
            total_spent=150000,
            last_visit_date=timezone.localdate(),
            debt_amount=0,
        )
        now = timezone.now()
        self.order = Order.objects.create(
            client=self.client_obj,
            client_name='Ali Valiyev',
            client_phone='+998901112233',
            room=self.room1,
            order_type='instant',
            status='active',
            person_count=2,
            duration_hours=1.5,
            start_datatime=now,
            end_datatime=now + timedelta(hours=1.5),
            price=150000,
            discount=0,
            payment_amount=150000,
            payment_status='full_paid',
            description='Dastlabki izoh',
        )

    def test_edit_active_order_syncs_all_fields_to_crm(self):
        new_start = timezone.localtime(timezone.now()) - timedelta(days=1)
        new_start = new_start.replace(hour=14, minute=30, second=0, microsecond=0)
        payload = {
            'client_name': 'Alisher Karimov',
            'client_phone': '+998909998877',
            'room_id': self.room2.id,
            'person_count': 5,
            'duration_hours': 2.0,
            'start_datetime': new_start.isoformat(),
            'price': 300000,
            'payment_status': 'partial_paid',
            'paid_amount': 100000,
            'description': 'Yangilangan izoh',
        }
        res = self.api.patch(f'/order/{self.order.id}/update/', payload, format='json')
        self.assertEqual(res.status_code, 200)
        self.assertIn('_room', res.data['data'])
        self.assertIn('_client', res.data['data'])
        self.assertEqual(res.data['data']['_client']['name'], 'Alisher Karimov')

        self.order.refresh_from_db()
        self.client_obj.refresh_from_db()

        self.assertEqual(self.order.client_name, 'Alisher Karimov')
        self.assertEqual(self.order.client_phone, '+998909998877')
        self.assertEqual(self.order.status, 'overtime')

        # CRM Client fields updated
        self.assertEqual(self.client_obj.name, 'Alisher Karimov')
        self.assertEqual(self.client_obj.phone, '+998909998877')
        self.assertEqual(self.client_obj.total_spent, 300000)
        self.assertEqual(self.client_obj.debt_amount, 200000)
        self.assertEqual(self.client_obj.last_visit_date, new_start.date())

        serialized = ClientSerializer(self.client_obj).data
        self.assertEqual(len(serialized['visits_history']), 1)
        visit = serialized['visits_history'][0]
        self.assertEqual(visit['roomName'], 'Katta sauna')
        self.assertEqual(visit['guestsCount'], 5)
        self.assertEqual(visit['durationHours'], 2.0)
        self.assertEqual(visit['totalAmount'], 300000)
        self.assertEqual(visit['paymentStatus'], 'deposit')
        self.assertEqual(visit['notes'], 'Yangilangan izoh')
        self.assertEqual(visit['time'], '14:30')
        self.assertEqual(visit['date'], new_start.date().strftime('%Y-%m-%d'))

    def test_edit_phone_to_existing_client_reassigns_stats(self):
        other_client = Client.objects.create(
            phone='+998917776655',
            name='Bobur Hasanov',
            visits_count=2,
            total_spent=400000,
            last_visit_date=timezone.localdate() - timedelta(days=3),
            debt_amount=0,
        )
        res = self.api.patch(
            f'/order/{self.order.id}/update/',
            {
                'client_phone': '+998917776655',
                'client_name': 'Boburbek Hasanov',
                'price': 200000,
                'payment_status': 'not_paid',
                'paid_amount': 0,
            },
            format='json',
        )
        self.assertEqual(res.status_code, 200)

        self.order.refresh_from_db()
        self.client_obj.refresh_from_db()
        other_client.refresh_from_db()

        self.assertEqual(self.order.client_id, other_client.id)
        self.assertEqual(self.client_obj.visits_count, 0)
        self.assertEqual(self.client_obj.total_spent, 0)
        self.assertEqual(self.client_obj.debt_amount, 0)

        self.assertEqual(other_client.name, 'Boburbek Hasanov')
        self.assertEqual(other_client.visits_count, 3)
        self.assertEqual(other_client.total_spent, 600000)
        self.assertEqual(other_client.debt_amount, 200000)

    def test_cancelled_order_included_in_order_list_with_finished_time(self):
        res_cancel = self.api.post(f'/order/{self.order.id}/cancel/')
        self.assertEqual(res_cancel.status_code, 200)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, 'cancelled')
        self.assertIsNotNone(self.order.finished_datatime)

        res_list = self.api.get('/order/list/')
        self.assertEqual(res_list.status_code, 200)
        ids_and_statuses = [(o['id'], o['status']) for o in res_list.data['data']]
        self.assertIn((self.order.id, 'cancelled'), ids_and_statuses)

        client_data = ClientSerializer(self.client_obj).data
        self.assertEqual(client_data['cancelled_count'], 1)
        self.assertEqual(len(client_data['cancelled_dates']), 1)
        self.assertEqual(client_data['cancelled_dates'][0]['id'], str(self.order.id))

    def test_extend_order_charges_for_all_guests_with_breakdown(self):
        from settings_app.models import TariffSettings

        tariff = TariffSettings.get_solo()
        tariff.hour1 = 50000
        tariff.save()

        self.order.person_count = 3
        self.order.save(update_fields=['person_count'])

        res = self.api.post(f'/order/{self.order.id}/extend/', {'extra_minutes': 30}, format='json')
        self.assertEqual(res.status_code, 200)

        self.order.refresh_from_db()
        # 50 000 * 0.5 * 3 = 75 000
        self.assertEqual(self.order.extra_debt, 75000)
        charge = self.order.extra_charges.last()
        self.assertIsNotNone(charge)
        self.assertEqual(charge.amount, 75000)
        self.assertIn('3 kishi × 25 000', charge.title)

    def test_booking_unpaid_not_counted_as_debt_until_started(self):
        client = Client.objects.create(phone='+998905556677', name='Bron Mijoz', debt_amount=0)
        future = timezone.now() + timedelta(hours=2)
        res_reg = self.api.post(
            '/order/registration/',
            {
                'phone_number': '+998905556677',
                'client_name': 'Bron Mijoz',
                'room_id': self.room1.id,
                'person_count': 2,
                'type': 'booking',
                'duration_hours': 1.5,
                'booking_datetime': future.isoformat(),
                'custom_price': 150000,
                'payment_status': 'not_paid',
                'paid_amount': 0,
            },
            format='json',
        )
        self.assertEqual(res_reg.status_code, 200)
        self.assertIn('id', res_reg.data['data'])
        self.assertIn('_room', res_reg.data['data'])
        self.assertIn('_client', res_reg.data['data'])
        self.assertEqual(res_reg.data['data']['_client']['debt_amount'], 0)
        client.refresh_from_db()
        self.assertEqual(client.debt_amount, 0)

        booking = Order.objects.get(client=client)
        res_list = self.api.get('/order/list/')
        item = next(o for o in res_list.data['data'] if o['id'] == booking.id)
        self.assertEqual(item['current_debt'], 0)
        self.assertEqual(item['base_unpaid'], 0)

        # Click "Keldi" (start-booking)
        res_start = self.api.post(f'/order/{booking.id}/start-booking/')
        self.assertEqual(res_start.status_code, 200)
        self.assertEqual(res_start.data['data']['_client']['debt_amount'], 150000)
        client.refresh_from_db()
        self.assertEqual(client.debt_amount, 150000)

        res_list2 = self.api.get('/order/list/')
        item2 = next(o for o in res_list2.data['data'] if o['id'] == booking.id)
        self.assertEqual(item2['current_debt'], 150000)
