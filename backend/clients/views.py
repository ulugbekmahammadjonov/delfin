from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.views import APIView
from core.responses import api_success, api_error
from .models import Client
from .serializers import ClientSerializer


class ClientListView(APIView):
    def get(self, request):
        clients = Client.objects.prefetch_related('orders__room').order_by('-visits_count', '-id')
        serializer = ClientSerializer(clients, many=True)
        return api_success(data=serializer.data)


class ClientBlacklistView(APIView):
    def post(self, request, pk):
        client = get_object_or_404(Client, pk=pk)
        reason = (request.data or {}).get('reason', "Sabab ko'rsatilmagan")
        client.is_blacklisted = True
        client.blacklist_reason = reason
        client.status = "Qora ro'yxat"
        client.save(update_fields=['is_blacklisted', 'blacklist_reason', 'status'])
        return api_success(data=ClientSerializer(client).data)


class ClientUnblacklistView(APIView):
    def post(self, request, pk):
        client = get_object_or_404(Client, pk=pk)
        client.is_blacklisted = False
        client.blacklist_reason = None
        client.status = 'Mijoz'
        client.save(update_fields=['is_blacklisted', 'blacklist_reason', 'status'])
        return api_success(data=ClientSerializer(client).data)


class ClientDebtView(APIView):
    def post(self, request, pk):
        client = get_object_or_404(Client, pk=pk)
        data = request.data or {}
        action = str(data.get('action', '')).strip().lower()
        try:
            amount = float(data.get('amount') or 0)
        except (TypeError, ValueError):
            amount = 0

        if action not in ('add', 'pay'):
            return api_error(
                message="action 'add' yoki 'pay' bo'lishi kerak.",
                code='invalid',
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if amount <= 0:
            return api_error(
                message="Summa 0 dan katta bo'lishi kerak.",
                code='invalid',
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        note = str(data.get('note') or '').strip()
        if action == 'add':
            client.manual_debt = float(client.manual_debt or 0) + amount
            if note:
                prefix = f"[Qarz +{int(amount)}] {note}"
                client.notes = f"{prefix}\n{client.notes}".strip() if client.notes else prefix
            client.save(update_fields=['manual_debt', 'notes'])
            client.recalculate_debt()
        else:
            from orders.views import _apply_order_payment, _get_order_unpaid

            pay_left = amount
            manual = float(client.manual_debt or 0)
            if manual > 0:
                used_manual = min(pay_left, manual)
                client.manual_debt = round(manual - used_manual, 2)
                pay_left -= used_manual

            if pay_left > 0.001:
                for o in client.orders.exclude(status='cancelled').order_by('created_at', 'id'):
                    due = _get_order_unpaid(o)
                    if due <= 0:
                        continue
                    applied = min(pay_left, due)
                    _apply_order_payment(o, applied)
                    o.save(
                        update_fields=[
                            'price',
                            'payment_amount',
                            'payment_status',
                            'extra_debt',
                            'updated_at',
                        ]
                    )
                    pay_left -= applied
                    if pay_left <= 0.001:
                        break

            if note:
                prefix = f"[To'lov -{int(amount)}] {note}"
                client.notes = f"{prefix}\n{client.notes}".strip() if client.notes else prefix
            client.save(update_fields=['manual_debt', 'notes'])
            client.recalculate_debt()

        return api_success(data=ClientSerializer(client).data)
