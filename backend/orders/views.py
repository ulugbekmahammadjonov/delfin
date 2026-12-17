from datetime import timedelta
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from clients.models import Client
from core.responses import api_success, api_error
from minibar.models import Product, OrderBarItem
from rooms.models import Room
from .models import Order, OrderExtraCharge
from .serializers import OrderListSerializer, QuickRegistrationSerializer


class OrderListView(APIView):
    def get(self, request):
        base_qs = Order.objects.select_related('room', 'client').prefetch_related('bar_items', 'extra_charges')
        active_or_other = list(base_qs.exclude(status__in=['booking', 'completed', 'cancelled']))
        bookings = list(base_qs.filter(status='booking').order_by('start_datatime', 'id'))
        completed = list(
            base_qs.filter(status__in=['completed', 'cancelled']).order_by('-finished_datatime', '-updated_at', '-id')
        )
        orders = active_or_other + bookings + completed
        serializer = OrderListSerializer(orders, many=True)
        return api_success(data=serializer.data)


class OrderRegistrationView(APIView):
    def post(self, request):
        serializer = QuickRegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        room = get_object_or_404(Room, pk=data['room_id'])
        phone = data['phone_number'].strip()
        name = data['client_name'].strip()

        client, created = Client.objects.get_or_create(
            phone=phone,
            defaults={'name': name},
        )
        if not created and name:
            client.name = name

        duration = float(data.get('duration_hours') or 1.5)
        order_type = data['type']
        now = timezone.now()

        if order_type == 'booking':
            start_dt = data.get('booking_datetime') or now
            end_dt = start_dt + timedelta(hours=duration)
            order_status = 'booking'
        else:
            start_dt = now
            end_dt = now + timedelta(hours=duration)
            order_status = 'active'

        # Check time-range overlap with active & booking orders in the same room
        is_exclusive = bool(data.get('is_exclusive', False))
        room_orders = Order.objects.filter(room=room, status__in=['active', 'booking'])
        overlapping = []
        for existing in room_orders:
            ex_start = existing.start_datatime or existing.created_at
            ex_end = existing.end_datatime or (ex_start + timedelta(hours=float(existing.duration_hours or 1.5)))
            if existing.status == 'active' and ex_end < now:
                ex_end = now
            if ex_start < end_dt and ex_end > start_dt:
                overlapping.append(existing)

        if any(o.is_exclusive for o in overlapping):
            return api_error(
                message="Tanlangan vaqt oralig'ida sauna to'liq (eksklyuziv) band qilingan!",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if is_exclusive and overlapping:
            return api_error(
                message="Tanlangan vaqt oralig'ida boshqa mijozlar yoki bronlar mavjud. To'liq (eksklyuziv) band qilish uchun bu vaqt oralig'i bo'sh bo'lishi kerak!",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        custom_price = data.get('custom_price')
        if custom_price is not None:
            computed_price = float(custom_price)
        elif data.get('is_vip'):
            computed_price = float(room.vip_price)
        else:
            computed_price = float(room.price) * duration

        discount = int(data.get('discount') or 0)
        final_total = max(0.0, computed_price - discount)

        order = Order.objects.create(
            client=client,
            client_name=name,
            client_phone=phone,
            room=room,
            order_type=order_type,
            status=order_status,
            person_count=data.get('person_count', 1),
            duration_hours=duration,
            start_datatime=start_dt,
            end_datatime=end_dt,
            is_exclusive=data.get('is_exclusive', False),
            is_vip=data.get('is_vip', False),
            is_bonus=(custom_price == 0),
            price=computed_price,
            discount=discount,
            payment_amount=float(data.get('paid_amount') or 0),
            payment_status=data['payment_status'],
            payment_method=data.get('payment_method', 'cash'),
            description=data.get('description', ''),
        )

        unpaid_on_create = _get_order_unpaid(order)
        client.visits_count += 1
        client.total_spent += final_total
        client.last_visit_date = now.date()
        client.save()
        if unpaid_on_create > 0:
            client.recalculate_debt()

        room.recalculate_status()
        return Response(status=status.HTTP_200_OK)


def _get_order_unpaid(order: Order) -> float:
    if order.status == 'cancelled':
        return 0.0
    final_total = max(0.0, float(order.price or 0) - float(order.discount or 0))
    if order.payment_status == 'full_paid':
        base_unpaid = 0.0
    else:
        base_unpaid = max(0.0, final_total - float(order.payment_amount or 0))
    return round(base_unpaid + float(order.extra_debt or 0), 2)


def _sync_client_debt(order: Order, before_unpaid: float = 0.0) -> None:
    if order.client:
        order.client.recalculate_debt()


class OrderUpdateView(APIView):
    def patch(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        old_room = order.room
        old_client = order.client
        old_final_total = (
            0.0
            if order.status == 'cancelled'
            else max(0.0, float(order.price or 0) - float(order.discount or 0))
        )
        data = request.data or {}

        new_name = str(data['client_name']).strip() if 'client_name' in data else None
        if 'client_name' in data and new_name:
            order.client_name = new_name

        new_phone = str(data['client_phone']).strip() if 'client_phone' in data else None
        if 'client_phone' in data and new_phone:
            order.client_phone = new_phone

        if 'room_id' in data:
            new_room = get_object_or_404(Room, pk=data['room_id'])
            order.room = new_room
        if 'person_count' in data:
            order.person_count = max(1, int(data['person_count']))

        start_dt_raw = data.get('start_datetime') or data.get('booking_datetime')
        if 'duration_hours' in data:
            order.duration_hours = float(data['duration_hours'])
            if order.start_datatime and not start_dt_raw:
                order.end_datatime = order.start_datatime + timedelta(hours=order.duration_hours)
                if order.status in ('active', 'overtime'):
                    order.status = 'overtime' if order.end_datatime <= timezone.now() else 'active'
        if start_dt_raw:
            from django.utils.dateparse import parse_datetime
            dt = parse_datetime(str(start_dt_raw))
            if dt:
                if timezone.is_naive(dt):
                    dt = timezone.make_aware(dt, timezone.get_current_timezone())
                order.start_datatime = dt
                order.end_datatime = dt + timedelta(hours=order.duration_hours)
                if order.status in ('active', 'overtime'):
                    order.status = 'overtime' if order.end_datatime <= timezone.now() else 'active'

        if 'is_exclusive' in data:
            order.is_exclusive = bool(data['is_exclusive'])
        if 'price' in data:
            order.price = float(data['price'])
            if 'discount' not in data:
                order.discount = 0
        if 'discount' in data:
            order.discount = max(0, int(data['discount'] or 0))
        if 'paid_amount' in data:
            order.payment_amount = float(data['paid_amount'])
        if 'payment_status' in data:
            order.payment_status = data['payment_status']
        if 'payment_method' in data:
            pm = str(data['payment_method']).strip().lower()
            order.payment_method = 'card' if pm in ('card', 'qr') else 'cash'
        if 'description' in data:
            order.description = str(data['description'])

        new_final_total = (
            0.0
            if order.status == 'cancelled'
            else max(0.0, float(order.price or 0) - float(order.discount or 0))
        )

        # Resolve and synchronize CRM Client
        target_client = old_client
        reassigned_client = False
        if old_client is not None:
            if new_phone and new_phone != old_client.phone:
                existing_other = Client.objects.filter(phone=new_phone).exclude(pk=old_client.pk).first()
                if existing_other is not None:
                    target_client = existing_other
                    order.client = existing_other
                    reassigned_client = True
                else:
                    old_client.phone = new_phone
        elif order.client_phone:
            target_client, created_client = Client.objects.get_or_create(
                phone=order.client_phone,
                defaults={'name': order.client_name},
            )
            if not created_client and new_name:
                target_client.name = new_name
            order.client = target_client
            reassigned_client = True

        order.save()

        if reassigned_client and old_client is not None:
            if order.status != 'cancelled':
                old_client.visits_count = max(0, int(old_client.visits_count or 0) - 1)
                old_client.total_spent = round(max(0.0, float(old_client.total_spent or 0) - old_final_total), 2)
            old_client.sync_last_visit_date()
            if old_client.visits_count == 0 and not old_client.orders.exclude(status='cancelled').exists():
                old_client.last_visit_date = None
            old_client.save()
            old_client.recalculate_debt()

        if target_client is not None:
            if new_name:
                target_client.name = new_name
            if reassigned_client:
                if order.status != 'cancelled':
                    target_client.visits_count = int(target_client.visits_count or 0) + 1
                    target_client.total_spent = round(max(0.0, float(target_client.total_spent or 0) + new_final_total), 2)
            else:
                delta_total = new_final_total - old_final_total
                if delta_total != 0 and order.status != 'cancelled':
                    target_client.total_spent = round(max(0.0, float(target_client.total_spent or 0) + delta_total), 2)
            target_client.sync_last_visit_date()
            target_client.save()
            target_client.recalculate_debt()

        if old_room.id != order.room.id:
            old_room.recalculate_status()
        order.room.recalculate_status()
        return api_success(data=OrderListSerializer(order).data)


class OrderAddBarView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        before_unpaid = _get_order_unpaid(order)
        data = request.data or {}
        product = get_object_or_404(Product, pk=data.get('product_id'))
        qty = max(1, int(data.get('quantity') or 1))

        if product.stock < qty:
            return api_error(
                message=f"Omborda '{product.name}' yetarli emas (qoldiq: {product.stock})",
                code='invalid',
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        bar_item, created = OrderBarItem.objects.get_or_create(
            order=order,
            product=product,
            defaults={
                'product_name': product.name,
                'price': product.price,
                'quantity': qty,
            },
        )
        if not created:
            bar_item.quantity += qty
            bar_item.save(update_fields=['quantity'])

        product.stock -= qty
        product.save(update_fields=['stock'])

        added_bar_cost = float(product.price) * qty
        OrderExtraCharge.objects.create(
            order=order,
            charge_type='purchase',
            title=f'{product.name} ({qty}x)',
            amount=added_bar_cost,
        )
        order.extra_debt = float(order.extra_debt or 0) + added_bar_cost
        order.save(update_fields=['extra_debt', 'updated_at'])
        _sync_client_debt(order, before_unpaid)

        return api_success(data=OrderListSerializer(order).data)


class OrderAddChargeView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        data = request.data or {}
        title = str(data.get('title') or '').strip()
        try:
            amount = float(data.get('amount') or 0)
        except (TypeError, ValueError):
            amount = 0

        if not title:
            return api_error(
                message="Xarid yoki xizmat izohi kiritilishi shart.",
                code='invalid',
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if amount <= 0:
            return api_error(
                message="Summa 0 dan katta bo'lishi kerak.",
                code='invalid',
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        before_unpaid = _get_order_unpaid(order)
        OrderExtraCharge.objects.create(
            order=order,
            charge_type='purchase',
            title=title,
            amount=amount,
        )
        order.extra_debt = float(order.extra_debt or 0) + amount
        order.save(update_fields=['extra_debt', 'updated_at'])
        _sync_client_debt(order, before_unpaid)
        return api_success(data=OrderListSerializer(order).data)


class OrderCancelView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        before_unpaid = _get_order_unpaid(order)
        order.status = 'cancelled'
        order.finished_datatime = timezone.now()
        order.save(update_fields=['status', 'finished_datatime', 'updated_at'])
        _sync_client_debt(order, before_unpaid)
        order.room.recalculate_status()
        return Response(status=status.HTTP_200_OK)


class OrderExtendView(APIView):
    def post(self, request, pk):
        from settings_app.models import TariffSettings

        order = get_object_or_404(Order, pk=pk)
        before_unpaid = _get_order_unpaid(order)
        extra_minutes = int(request.data.get('extra_minutes', 30)) if request.data else 30
        base_end = order.end_datatime or timezone.now()
        order.end_datatime = base_end + timedelta(minutes=extra_minutes)
        order.duration_hours = round(order.duration_hours + (extra_minutes / 60.0), 2)
        order.status = 'active'

        tariff = TariffSettings.get_solo()
        billing_guests = (
            max(order.person_count, order.room.capacity)
            if order.is_exclusive
            else max(1, order.person_count)
        )
        added_cost = round(float(tariff.hour1) * (extra_minutes / 60.0) * billing_guests)
        OrderExtraCharge.objects.create(
            order=order,
            charge_type='extra_time',
            title=f"+{extra_minutes} daq qo'shimcha vaqt",
            amount=added_cost,
        )
        order.extra_debt = float(order.extra_debt or 0) + added_cost

        order.save(update_fields=['end_datatime', 'duration_hours', 'status', 'extra_debt', 'updated_at'])
        _sync_client_debt(order, before_unpaid)
        order.room.recalculate_status()
        return api_success(data=OrderListSerializer(order).data)


def _apply_order_payment(order: Order, pay_amount=None):
    """Apply full (pay_amount=None) or partial/zero payment toward an order's current debt."""
    extra = float(order.extra_debt or 0)
    if extra > 0:
        order.price = float(order.price or 0) + extra
        order.extra_debt = 0
        if order.client:
            order.client.total_spent = float(order.client.total_spent or 0) + extra
            order.client.save(update_fields=['total_spent'])

    final_total = max(0.0, float(order.price or 0) - float(order.discount or 0))
    current_paid = float(order.payment_amount or 0)
    remaining_due = max(0.0, final_total - current_paid)

    if pay_amount is None:
        applied = remaining_due
    else:
        applied = min(max(0.0, float(pay_amount)), remaining_due)

    order.payment_amount = round(current_paid + applied, 2)
    if order.payment_amount >= final_total - 0.01:
        order.payment_amount = final_total
        order.payment_status = 'full_paid'
    elif order.payment_amount > 0:
        order.payment_status = 'partial_paid'
    else:
        order.payment_status = 'not_paid'


class OrderPayDebtView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        before_unpaid = _get_order_unpaid(order)
        raw_amount = (request.data or {}).get('amount')
        pay_amount = float(raw_amount) if raw_amount is not None else None
        _apply_order_payment(order, pay_amount)
        order.save(update_fields=['price', 'payment_amount', 'payment_status', 'extra_debt', 'updated_at'])
        _sync_client_debt(order, before_unpaid)
        return api_success(data=OrderListSerializer(order).data)


class OrderFinishView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        before_unpaid = _get_order_unpaid(order)
        data = request.data or {}
        leave_debt = bool(data.get('leave_debt', False))
        raw_pay_amount = data.get('pay_amount')

        order.status = 'completed'
        order.finished_datatime = timezone.now()

        if raw_pay_amount is not None:
            _apply_order_payment(order, float(raw_pay_amount))
        elif leave_debt:
            _apply_order_payment(order, 0.0)
        else:
            _apply_order_payment(order, None)

        order.save(
            update_fields=[
                'status',
                'finished_datatime',
                'payment_status',
                'payment_amount',
                'price',
                'extra_debt',
                'updated_at',
            ]
        )

        _sync_client_debt(order, before_unpaid)
        order.room.recalculate_status()
        return Response(status=status.HTTP_200_OK)


class OrderStartBookingView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        now = timezone.now()
        booked_start = order.start_datatime or now
        # Erta kelsa bosilgan vaqtdan (now), kechiksa bron vaqtidan (booked_start) hisoblanadi
        actual_start = min(now, booked_start)
        actual_end = actual_start + timedelta(hours=float(order.duration_hours or 1.5))
        order.start_datatime = actual_start
        order.end_datatime = actual_end
        order.status = 'overtime' if actual_end <= now else 'active'
        order.order_type = 'instant'
        order.save(update_fields=['status', 'order_type', 'start_datatime', 'end_datatime', 'updated_at'])
        order.room.recalculate_status()
        return Response(status=status.HTTP_200_OK)


class OrderDashboardStatsView(APIView):
    def get(self, request):
        period = request.query_params.get('period', 'bugun')
        today = timezone.localdate()

        if period == 'hafta':
            start_date = today - timedelta(days=6)
        elif period == 'oy':
            start_date = today.replace(day=1)
        elif period == 'yil':
            start_date = today.replace(month=1, day=1)
        else:
            start_date = today

        qs = (
            Order.objects.prefetch_related('bar_items')
            .filter(created_at__date__gte=start_date, created_at__date__lte=today)
            .exclude(status='cancelled')
        )

        total_revenue = 0.0
        bar_revenue = 0.0
        guests_count = 0
        groups_count = 0
        cash_amount = 0.0
        card_amount = 0.0
        debt_amount = 0.0
        t_1 = 0
        t_1_5 = 0
        t_2 = 0
        t_vip = 0

        for o in qs:
            if o.status == 'booking':
                continue
            groups_count += 1
            guests_count += int(o.person_count or 0)
            net_total = max(0.0, float(o.price or 0) - float(o.discount or 0))
            o_bar = sum(float(b.price) * int(b.quantity) for b in o.bar_items.all())
            bar_revenue += o_bar
            total_revenue += net_total

            if o.payment_status == 'not_paid':
                debt_amount += net_total
            elif o.payment_status == 'partial_paid':
                paid = float(o.payment_amount or 0)
                if o.payment_method == 'card':
                    card_amount += paid
                else:
                    cash_amount += paid
                debt_amount += max(0.0, net_total - paid)
            else:
                if o.payment_method == 'card':
                    card_amount += net_total
                else:
                    cash_amount += net_total

            if o.is_vip:
                t_vip += 1
            elif o.duration_hours <= 1.0:
                t_1 += 1
            elif o.duration_hours <= 1.5:
                t_1_5 += 1
            else:
                t_2 += 1

        sauna_revenue = max(0.0, total_revenue - bar_revenue)

        # Build dynamic visits_timeline & revenue_timeline
        visits_timeline = []
        revenue_timeline = []

        if period == 'bugun':
            yesterday = today - timedelta(days=1)
            y_qs = Order.objects.filter(created_at__date=yesterday).exclude(status='cancelled')
            buckets = [
                ('09-12', 9, 12),
                ('12-15', 12, 15),
                ('15-18', 15, 18),
                ('18-21', 18, 21),
                ('21-00', 21, 24),
            ]
            for label, h_start, h_end in buckets:
                cur_guests = 0
                prev_guests = 0
                cur_sauna = 0.0
                cur_bar = 0.0
                for o in qs:
                    if o.status == 'booking':
                        continue
                    dt = timezone.localtime(o.start_datatime or o.created_at)
                    if h_start <= dt.hour < h_end:
                        cur_guests += int(o.person_count or 0)
                        net = max(0.0, float(o.price or 0) - float(o.discount or 0))
                        b_sum = sum(float(b.price) * int(b.quantity) for b in o.bar_items.all())
                        cur_bar += b_sum
                        cur_sauna += max(0.0, net - b_sum)
                for o in y_qs:
                    if o.status == 'booking':
                        continue
                    dt = timezone.localtime(o.start_datatime or o.created_at)
                    if h_start <= dt.hour < h_end:
                        prev_guests += int(o.person_count or 0)
                visits_timeline.append({'time': f'{h_start:02d}:00', 'joriy': cur_guests, 'oldingi': prev_guests})
                revenue_timeline.append({'day': label, 'sauna': cur_sauna, 'bar': cur_bar})
        elif period == 'hafta':
            day_names = ['Dush', 'Sesh', 'Chor', 'Pay', 'Juma', 'Shan', 'Yak']
            prev_start = start_date - timedelta(days=7)
            prev_end = start_date - timedelta(days=1)
            prev_qs = Order.objects.filter(created_at__date__gte=prev_start, created_at__date__lte=prev_end).exclude(status='cancelled')
            for i in range(7):
                d = start_date + timedelta(days=i)
                pd = prev_start + timedelta(days=i)
                label = day_names[d.weekday()]
                cur_guests = 0
                prev_guests = 0
                cur_sauna = 0.0
                cur_bar = 0.0
                for o in qs:
                    if o.status == 'booking':
                        continue
                    if timezone.localtime(o.created_at).date() == d:
                        cur_guests += int(o.person_count or 0)
                        net = max(0.0, float(o.price or 0) - float(o.discount or 0))
                        b_sum = sum(float(b.price) * int(b.quantity) for b in o.bar_items.all())
                        cur_bar += b_sum
                        cur_sauna += max(0.0, net - b_sum)
                for o in prev_qs:
                    if o.status == 'booking':
                        continue
                    if timezone.localtime(o.created_at).date() == pd:
                        prev_guests += int(o.person_count or 0)
                visits_timeline.append({'time': label, 'joriy': cur_guests, 'oldingi': prev_guests})
                revenue_timeline.append({'day': label, 'sauna': cur_sauna, 'bar': cur_bar})
        elif period == 'oy':
            for w in range(4):
                w_start = start_date + timedelta(days=w * 7)
                w_end = start_date + timedelta(days=(w + 1) * 7 - 1)
                label = f'{w + 1}-hafta'
                cur_guests = 0
                cur_sauna = 0.0
                cur_bar = 0.0
                for o in qs:
                    if o.status == 'booking':
                        continue
                    od = timezone.localtime(o.created_at).date()
                    if w_start <= od <= w_end:
                        cur_guests += int(o.person_count or 0)
                        net = max(0.0, float(o.price or 0) - float(o.discount or 0))
                        b_sum = sum(float(b.price) * int(b.quantity) for b in o.bar_items.all())
                        cur_bar += b_sum
                        cur_sauna += max(0.0, net - b_sum)
                visits_timeline.append({'time': label, 'joriy': cur_guests, 'oldingi': 0})
                revenue_timeline.append({'day': label, 'sauna': cur_sauna, 'bar': cur_bar})
        else:
            month_names = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek']
            for m in range(1, 13):
                label = month_names[m - 1]
                cur_guests = 0
                cur_sauna = 0.0
                cur_bar = 0.0
                for o in qs:
                    if o.status == 'booking':
                        continue
                    od = timezone.localtime(o.created_at).date()
                    if od.month == m:
                        cur_guests += int(o.person_count or 0)
                        net = max(0.0, float(o.price or 0) - float(o.discount or 0))
                        b_sum = sum(float(b.price) * int(b.quantity) for b in o.bar_items.all())
                        cur_bar += b_sum
                        cur_sauna += max(0.0, net - b_sum)
                visits_timeline.append({'time': label, 'joriy': cur_guests, 'oldingi': 0})
                revenue_timeline.append({'day': label, 'sauna': cur_sauna, 'bar': cur_bar})

        return api_success(
            data={
                'period': period,
                'revenue': total_revenue,
                'sauna_revenue': sauna_revenue,
                'bar_revenue': bar_revenue,
                'guests_count': guests_count,
                'groups_count': groups_count,
                'cash_amount': cash_amount,
                'card_amount': card_amount,
                'debt_amount': debt_amount,
                'tariffs': {
                    'hour1': t_1,
                    'hour1_5': t_1_5,
                    'hour2': t_2,
                    'vip': t_vip,
                },
                'visits_timeline': visits_timeline,
                'revenue_timeline': revenue_timeline,
            }
        )
