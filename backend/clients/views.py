import math
from datetime import datetime
from django.db.models import Q, Sum, Value
from django.db.models.functions import Mod
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.views import APIView
from core.responses import api_success, api_error
from .models import Client
from .serializers import ClientSerializer


class ClientListView(APIView):
    def get(self, request):
        params = request.query_params
        is_paginated = 'page' in params or 'page_size' in params

        base_qs = Client.objects.all()

        if not is_paginated:
            clients = base_qs.prefetch_related('orders__room').order_by('-visits_count', '-id')
            serializer = ClientSerializer(clients, many=True)
            return api_success(data=serializer.data)

        # Summary stats across the full database for KPI cards & tabs
        stats_bonus = (
            base_qs.filter(is_blacklisted=False)
            .annotate(visit_mod=Mod('visits_count', Value(9)))
            .filter(visit_mod=8)
            .count()
        )
        debtors_qs = base_qs.filter(debt_amount__gt=0)
        stats = {
            'all': base_qs.count(),
            'bonus_eligible': stats_bonus,
            'most_visits': base_qs.filter(is_blacklisted=False, visits_count__gte=5).count(),
            'debtors': debtors_qs.count(),
            'total_debt_sum': round(float(debtors_qs.aggregate(total=Sum('debt_amount'))['total'] or 0), 2),
            'blacklist': base_qs.filter(is_blacklisted=True).count(),
        }

        qs = base_qs

        # Search by name or phone
        search = (params.get('search') or '').strip()
        if search:
            digits = ''.join(ch for ch in search if ch.isdigit())
            search_q = Q(name__icontains=search) | Q(phone__icontains=search)
            if digits:
                search_q |= Q(phone__icontains=digits)
            qs = qs.filter(search_q)

        # Date filter (YYYY-MM-DD)
        date_str = (params.get('date') or '').strip()
        if date_str:
            try:
                parsed_date = datetime.strptime(date_str, '%Y-%m-%d').date()
                qs = qs.filter(
                    Q(last_visit_date=parsed_date)
                    | Q(registered_date=parsed_date)
                    | Q(
                        ~Q(orders__status='cancelled'),
                        Q(orders__start_datatime__date=parsed_date)
                        | Q(orders__created_at__date=parsed_date),
                    )
                ).distinct()
            except ValueError:
                pass

        # Tab filter & sorting
        tab = (params.get('tab') or 'all').strip().lower()
        if tab == 'bonus_eligible':
            qs = (
                qs.filter(is_blacklisted=False)
                .annotate(visit_mod=Mod('visits_count', Value(9)))
                .filter(visit_mod=8)
                .order_by('-visits_count', '-id')
            )
        elif tab == 'most_visits':
            qs = qs.filter(is_blacklisted=False, visits_count__gte=5).order_by('-visits_count', '-id')
        elif tab == 'debtors':
            qs = qs.filter(debt_amount__gt=0).order_by('-debt_amount', '-id')
        elif tab == 'blacklist':
            qs = qs.filter(is_blacklisted=True).order_by('-visits_count', '-id')
        else:
            qs = qs.order_by('-visits_count', '-id')

        try:
            page_size = int(params.get('page_size') or 10)
        except (TypeError, ValueError):
            page_size = 10
        page_size = max(1, min(page_size, 100))

        total_count = qs.count()
        total_pages = max(1, math.ceil(total_count / page_size))

        try:
            page = int(params.get('page') or 1)
        except (TypeError, ValueError):
            page = 1
        page = max(1, min(page, total_pages))

        offset = (page - 1) * page_size
        page_items = list(
            qs.prefetch_related('orders__room')[offset : offset + page_size]
        )
        serializer = ClientSerializer(page_items, many=True)

        return api_success(
            data={
                'results': serializer.data,
                'count': total_count,
                'page': page,
                'page_size': page_size,
                'total_pages': total_pages,
                'has_next': page < total_pages,
                'has_prev': page > 1,
                'stats': stats,
            }
        )


class ClientBlacklistView(APIView):
    def post(self, request, pk):
        client = get_object_or_404(Client, pk=pk)
        reason = (request.data or {}).get('reason', "Sabab ko'rsatilmagan")
        client.is_blacklisted = True
        client.blacklist_reason = reason
        client.sync_status()
        client.save(update_fields=['is_blacklisted', 'blacklist_reason', 'status'])
        return api_success(data=ClientSerializer(client).data)


class ClientUnblacklistView(APIView):
    def post(self, request, pk):
        client = get_object_or_404(Client, pk=pk)
        client.is_blacklisted = False
        client.blacklist_reason = None
        client.sync_status()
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
                for o in client.orders.exclude(status__in=['cancelled', 'booking']).order_by('created_at', 'id'):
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
