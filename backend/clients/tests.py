from datetime import timedelta
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from rooms.models import Room
from orders.models import Order
from users.models import User
from .models import Client


class ClientListPaginationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='admin_crm', password='secret', role='admin')
        self.api = APIClient()
        self.api.force_authenticate(user=self.user)

        today = timezone.localdate()
        self.c1 = Client.objects.create(
            phone='+998901110001',
            name='Ali Bonus',
            visits_count=8,
            total_spent=800000,
            last_visit_date=today,
            debt_amount=0,
        )
        self.c2 = Client.objects.create(
            phone='+998901110002',
            name='Vali Active',
            visits_count=6,
            total_spent=600000,
            last_visit_date=today - timedelta(days=2),
            debt_amount=150000,
        )
        self.c3 = Client.objects.create(
            phone='+998909998877',
            name='Salim Black',
            visits_count=3,
            total_spent=300000,
            last_visit_date=today - timedelta(days=5),
            debt_amount=50000,
            is_blacklisted=True,
            blacklist_reason='Test reason',
        )
        self.c4 = Client.objects.create(
            phone='+998901110004',
            name='Karim New',
            visits_count=1,
            total_spent=100000,
            last_visit_date=today,
            debt_amount=0,
        )

    def test_backwards_compatible_unpaginated_list(self):
        res = self.api.get('/client/list/')
        self.assertEqual(res.status_code, 200)
        self.assertIsInstance(res.data['data'], list)
        self.assertEqual(len(res.data['data']), 4)

    def test_paginated_response_and_stats(self):
        res = self.api.get('/client/list/?page=1&page_size=2')
        self.assertEqual(res.status_code, 200)
        data = res.data['data']
        self.assertEqual(data['count'], 4)
        self.assertEqual(data['page'], 1)
        self.assertEqual(data['page_size'], 2)
        self.assertEqual(data['total_pages'], 2)
        self.assertTrue(data['has_next'])
        self.assertFalse(data['has_prev'])
        self.assertEqual(len(data['results']), 2)
        self.assertEqual(data['results'][0]['name'], 'Ali Bonus')
        self.assertEqual(data['results'][1]['name'], 'Vali Active')

        stats = data['stats']
        self.assertEqual(stats['all'], 4)
        self.assertEqual(stats['bonus_eligible'], 1)
        self.assertEqual(stats['most_visits'], 2)
        self.assertEqual(stats['debtors'], 2)
        self.assertEqual(stats['total_debt_sum'], 200000.0)
        self.assertEqual(stats['blacklist'], 1)

        res2 = self.api.get('/client/list/?page=2&page_size=2')
        self.assertEqual(res2.status_code, 200)
        data2 = res2.data['data']
        self.assertEqual(data2['page'], 2)
        self.assertFalse(data2['has_next'])
        self.assertTrue(data2['has_prev'])
        self.assertEqual(len(data2['results']), 2)

    def test_search_and_tabs(self):
        res_search = self.api.get('/client/list/?page=1&page_size=10&search=9998877')
        self.assertEqual(res_search.data['data']['count'], 1)
        self.assertEqual(res_search.data['data']['results'][0]['name'], 'Salim Black')

        res_bonus = self.api.get('/client/list/?page=1&page_size=10&tab=bonus_eligible')
        self.assertEqual(res_bonus.data['data']['count'], 1)
        self.assertEqual(res_bonus.data['data']['results'][0]['name'], 'Ali Bonus')

        res_debtors = self.api.get('/client/list/?page=1&page_size=10&tab=debtors')
        self.assertEqual(res_debtors.data['data']['count'], 2)
        self.assertEqual(res_debtors.data['data']['results'][0]['name'], 'Vali Active')

        res_black = self.api.get('/client/list/?page=1&page_size=10&tab=blacklist')
        self.assertEqual(res_black.data['data']['count'], 1)
        self.assertEqual(res_black.data['data']['results'][0]['name'], 'Salim Black')

    def test_sync_status_rule(self):
        self.c4.visits_count = 2
        self.c4.sync_status()
        self.assertEqual(self.c4.status, 'Yangi mijoz')

        self.c4.visits_count = 3
        self.c4.sync_status()
        self.assertEqual(self.c4.status, 'Doimiy mijoz')

        self.c4.save()
        res_bl = self.api.post(f'/client/{self.c4.id}/blacklist/', {'reason': 'Test'}, format='json')
        self.assertEqual(res_bl.status_code, 200)
        self.assertEqual(res_bl.data['data']['status'], "Qora ro'yxat")

        res_unbl = self.api.post(f'/client/{self.c4.id}/unblacklist/', format='json')
        self.assertEqual(res_unbl.status_code, 200)
        self.assertEqual(res_unbl.data['data']['status'], 'Doimiy mijoz')

    def test_delete_client_preserves_orders_with_null_fk(self):
        room = Room.objects.create(name='Kichik sauna', capacity=7, price=75000, vip_price=150000)
        now = timezone.now()
        order = Order.objects.create(
            client=self.c4,
            client_name=self.c4.name,
            client_phone=self.c4.phone,
            room=room,
            order_type='instant',
            status='completed',
            person_count=2,
            duration_hours=1.5,
            start_datatime=now,
            end_datatime=now + timedelta(hours=1.5),
            finished_datatime=now + timedelta(hours=1.5),
            price=100000,
            payment_amount=100000,
            payment_status='full_paid',
        )

        res = self.api.delete(f'/client/{self.c4.id}/delete/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data['data']['id'], self.c4.id)
        self.assertFalse(Client.objects.filter(pk=self.c4.id).exists())

        order.refresh_from_db()
        self.assertIsNone(order.client_id)
        self.assertEqual(order.client_name, 'Karim New')

        res_404 = self.api.delete(f'/client/{self.c4.id}/delete/')
        self.assertEqual(res_404.status_code, 404)
