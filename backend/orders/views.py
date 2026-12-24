from datetime import datetime, time, timedelta
from django.db import transaction
from django.db.models import Q, prefetch_related_objects
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.views import APIView
from clients.models import Client
from core.responses import api_success, api_error
from minibar.models import Product, OrderBarItem
from rooms.models import Room
from rooms.serializers import RoomDetailSerializer
from .models import Order, OrderExtraCharge
from .serializers import OrderListSerializer, QuickRegistrationSerializer


def _compute_client_metrics(client: Client):
    """Single-query computation of debt_amount, cancelled_count, latest_visit_date, and has_active_history."""
    orders_debt = 0.0
    cancelled_count = 0
    latest_visit_date = None
    has_non_cancelled = False

    rows = client.orders.values_list(
        'status',
        'payment_status',
        'price',
        'discount',
        'payment_amount',
        'extra_debt',
        'start_datatime',
        'created_at',
    )
    for st, payment_status, price, discount, payment_amount, extra_debt, start_dt, created_dt in rows:
        if st == 'cancelled':
            cancelled_count += 1
            continue
        has_non_cancelled = True
        dt = start_dt or created_dt
        if dt:
            local_d = timezone.localtime(dt).date() if timezone.is_aware(dt) else dt.date()
            if latest_visit_date is None or local_d > latest_visit_date:
                latest_visit_date = local_d
        if st != 'booking':
            if payment_status != 'full_paid':
                final_total = max(0.0, float(price or 0) - float(discount or 0))
                orders_debt += max(0.0, final_total - float(payment_amount or 0))
            orders_debt += float(extra_debt or 0)

    debt_amount = round(max(0.0, float(client.manual_debt or 0) + orders_debt), 2)
    return debt_amount, cancelled_count, latest_visit_date, has_non_cancelled


def _sync_client_and_metrics(client: Client, update_last_visit: bool = False, extra_save_fields=None):
    """Sync client debt (and optionally last_visit_date & status) in 1 SELECT + at most 1 UPDATE."""
    debt_amount, cancelled_count, latest_visit_date, has_non_cancelled = _compute_client_metrics(client)
    fields = set(extra_save_fields or ())

    if client.debt_amount != debt_amount:
        client.debt_amount = debt_amount
        fields.add('debt_amount')

    if update_last_visit:
        if latest_visit_date is not None and client.last_visit_date != latest_visit_date:
            client.last_visit_date = latest_visit_date
            fields.add('last_visit_date')
        elif client.visits_count == 0 and not has_non_cancelled and client.last_visit_date is not None:
            client.last_visit_date = None
            fields.add('last_visit_date')

    if fields:
        client.save(update_fields=list(fields))
    return cancelled_count


def _serialize_client_brief(client: Client | None, cancelled_count: int = 0):
    if client is None:
        return None
    return {
        'id': client.id,
        'phone': client.phone,
        'name': client.name,
        'visits_count': client.visits_count,
        'total_spent': client.total_spent,
        'last_visit_date': client.last_visit_date.isoformat() if client.last_visit_date else None,
        'debt_amount': client.debt_amount,
        'status': client.status,
        'is_blacklisted': client.is_blacklisted,
        'blacklist_reason': client.blacklist_reason,
        'notes': client.notes,
        'registered_date': client.registered_date.isoformat() if client.registered_date else None,
        'cancelled_count': cancelled_count,
    }


def _build_order_mutation_response(
    order: Order,
    now=None,
    client_cancelled_count: int | None = None,
    prefetch_relations: bool = True,
    extra: dict | None = None,
):
    now = now or timezone.now()
    if prefetch_relations:
        prefetch_related_objects([order], 'bar_items', 'extra_charges')
    data = dict(OrderListSerializer(order, context={'now': now}).data)
    data['_room'] = RoomDetailSerializer(order.room).data if order.room_id else None
    if order.client_id:
        if client_cancelled_count is None:
            client_cancelled_count = order.client.orders.filter(status='cancelled').count()
        data['_client'] = _serialize_client_brief(order.client, client_cancelled_count)
    if extra:
        data.update(extra)
    return data


def _get_order_unpaid(order: Order) -> float:
    if order.status in ('cancelled', 'booking'):
        return 0.0
    final_total = max(0.0, float(order.price or 0) - float(order.discount or 0))
    if order.payment_status == 'full_paid':
        base_unpaid = 0.0
    else:
        base_unpaid = max(0.0, final_total - float(order.payment_amount or 0))
    return round(base_unpaid + float(order.extra_debt or 0), 2)


def _sync_client_debt(order: Order, before_unpaid: float = 0.0) -> int | None:
    if order.client_id:
        return _sync_client_and_metrics(order.client, update_last_visit=False)
    return None


class OrderListView(APIView):
    def get(self, request):
        now = timezone.now()
        include_all = request.query_params.get('include_all') in ('1', 'true', 'yes')
        qs = Order.objects.select_related('room').prefetch_related('bar_items', 'extra_charges')

        if not include_all:
            cutoff = now - timedelta(hours=24)
            qs = qs.filter(
                Q(status__in=['active', 'overtime', 'booking'])
                | Q(status__in=['completed', 'cancelled'], finished_datatime__gte=cutoff)
                | Q(
                    status__in=['completed', 'cancelled'],
                    finished_datatime__isnull=True,
                    updated_at__gte=cutoff,
                )
            )

        active_or_other = []
        bookings = []
        completed = []
        for order in qs:
            if order.status == 'booking':
                bookings.append(order)
            elif order.status in ('completed', 'cancelled'):
                completed.append(order)
            else:
                active_or_other.append(order)

        bookings.sort(key=lambda o: (o.start_datatime or o.created_at, o.id))
        completed.sort(
            key=lambda o: (
                o.finished_datatime or o.updated_at or o.created_at,
                o.updated_at or o.created_at,
                o.id,
            ),
            reverse=True,
        )

        orders = active_or_other + bookings + completed
        serializer = OrderListSerializer(orders, many=True, context={'now': now})
        return api_success(data=serializer.data)


class OrderRegistrationView(APIView):
    def post(self, request):
        serializer = QuickRegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        room = get_object_or_404(Room, pk=data['room_id'])
        phone = data['phone_number'].strip()
        name = data['client_name'].strip()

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

        # Single lightweight query for room overlap + instant room status recalculation
        is_exclusive = bool(data.get('is_exclusive', False))
        room_rows = list(
            Order.objects.filter(room=room, status__in=['active', 'overtime', 'booking']).values(
                'status',
                'is_exclusive',
                'person_count',
                'start_datatime',
                'end_datatime',
                'created_at',
                'duration_hours',
            )
        )
        overlapping = []
        active_has_exclusive = False
        active_guests_total = 0
        for row in room_rows:
            if row['status'] in ('active', 'overtime'):
                if row['is_exclusive']:
                    active_has_exclusive = True
                active_guests_total += int(row['person_count'] or 0)
            ex_start = row['start_datatime'] or row['created_at']
            ex_end = row['end_datatime'] or (ex_start + timedelta(hours=float(row['duration_hours'] or 1.5)))
            if row['status'] in ('active', 'overtime') and ex_end < now:
                ex_end = now
            if ex_start < end_dt and ex_end > start_dt:
                overlapping.append(row)

        if any(o['is_exclusive'] for o in overlapping):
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
        person_count = data.get('person_count', 1)

        with transaction.atomic():
            client, created = Client.objects.get_or_create(
                phone=phone,
                defaults={'name': name},
            )
            if not created and name:
                client.name = name

            order = Order.objects.create(
                client=client,
                client_name=name,
                client_phone=phone,
                room=room,
                order_type=order_type,
                status=order_status,
                person_count=person_count,
                duration_hours=duration,
                start_datatime=start_dt,
                end_datatime=end_dt,
                is_exclusive=is_exclusive,
                is_vip=data.get('is_vip', False),
                is_bonus=(custom_price == 0),
                price=computed_price,
                discount=discount,
                payment_amount=float(data.get('paid_amount') or 0),
                payment_status=data['payment_status'],
                description=data.get('description', ''),
            )

            unpaid_on_create = _get_order_unpaid(order)
            client.visits_count += 1
            client.total_spent += final_total
            client.last_visit_date = now.date()
            client.sync_status()
            save_fields = ['name', 'visits_count', 'total_spent', 'last_visit_date', 'status']

            if created:
                if unpaid_on_create > 0:
                    client.debt_amount = round(unpaid_on_create, 2)
                    save_fields.append('debt_amount')
                client.save(update_fields=save_fields)
                cancelled_count = 0
            elif unpaid_on_create > 0:
                cancelled_count = _sync_client_and_metrics(
                    client, update_last_visit=False, extra_save_fields=save_fields
                )
            else:
                client.save(update_fields=save_fields)
                cancelled_count = client.orders.filter(status='cancelled').count()

            # Compute room status in-memory from already-fetched room_rows
            if order_status == 'active':
                active_guests_total += int(person_count or 0)
                if is_exclusive:
                    active_has_exclusive = True
            if active_guests_total == 0:
                new_room_status = 'empty'
            elif active_has_exclusive or active_guests_total >= room.capacity:
                new_room_status = 'in_full_use'
            else:
                new_room_status = 'in_partial_user'
            if room.status != new_room_status:
                room.status = new_room_status
                room.save(update_fields=['status'])

        order._prefetched_objects_cache = {'bar_items': [], 'extra_charges': []}
        return api_success(
            data=_build_order_mutation_response(
                order,
                now=now,
                client_cancelled_count=cancelled_count,
                prefetch_relations=False,
            )
        )


class OrderUpdateView(APIView):
    def patch(self, request, pk):
        order = get_object_or_404(Order.objects.select_related('room', 'client'), pk=pk)
        old_room = order.room
        old_client = order.client
        old_final_total = (
            0.0
            if order.status == 'cancelled'
            else max(0.0, float(order.price or 0) - float(order.discount or 0))
        )
        data = request.data or {}
        now = timezone.now()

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
                    order.status = 'overtime' if order.end_datatime <= now else 'active'
        if start_dt_raw:
            from django.utils.dateparse import parse_datetime
            dt = parse_datetime(str(start_dt_raw))
            if dt:
                if timezone.is_naive(dt):
                    dt = timezone.make_aware(dt, timezone.get_current_timezone())
                order.start_datatime = dt
                order.end_datatime = dt + timedelta(hours=order.duration_hours)
                if order.status in ('active', 'overtime'):
                    order.status = 'overtime' if order.end_datatime <= now else 'active'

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
        if 'description' in data:
            order.description = str(data['description'])

        new_final_total = (
            0.0
            if order.status == 'cancelled'
            else max(0.0, float(order.price or 0) - float(order.discount or 0))
        )

        old_cancelled_count = None
        target_cancelled_count = 0
        with transaction.atomic():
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
                old_client.sync_status()
                old_cancelled_count = _sync_client_and_metrics(
                    old_client,
                    update_last_visit=True,
                    extra_save_fields=['visits_count', 'total_spent', 'status'],
                )

            if target_client is not None:
                save_fields = {'status'}
                if new_name:
                    target_client.name = new_name
                    save_fields.add('name')
                if not reassigned_client and new_phone and new_phone == target_client.phone:
                    save_fields.add('phone')
                if reassigned_client:
                    if order.status != 'cancelled':
                        target_client.visits_count = int(target_client.visits_count or 0) + 1
                        target_client.total_spent = round(max(0.0, float(target_client.total_spent or 0) + new_final_total), 2)
                        save_fields.update(['visits_count', 'total_spent'])
                else:
                    delta_total = new_final_total - old_final_total
                    if delta_total != 0 and order.status != 'cancelled':
                        target_client.total_spent = round(max(0.0, float(target_client.total_spent or 0) + delta_total), 2)
                        save_fields.add('total_spent')
                target_client.sync_status()
                target_cancelled_count = _sync_client_and_metrics(
                    target_client,
                    update_last_visit=True,
                    extra_save_fields=save_fields,
                )

            if old_room.id != order.room.id:
                old_room.recalculate_status()
            order.room.recalculate_status()

        extra = {}
        if old_room.id != order.room.id:
            extra['_old_room'] = RoomDetailSerializer(old_room).data
        if reassigned_client and old_client is not None:
            extra['_old_client'] = _serialize_client_brief(old_client, old_cancelled_count or 0)

        return api_success(
            data=_build_order_mutation_response(
                order,
                now=now,
                client_cancelled_count=target_cancelled_count,
                extra=extra,
            )
        )


class OrderAddBarView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order.objects.select_related('room', 'client'), pk=pk)
        data = request.data or {}
        qty = max(1, int(data.get('quantity') or 1))

        with transaction.atomic():
            product = get_object_or_404(Product.objects.select_for_update(), pk=data.get('product_id'))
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
            cancelled_count = _sync_client_debt(order)

        return api_success(
            data=_build_order_mutation_response(
                order,
                client_cancelled_count=cancelled_count,
                extra={'_product': {'id': product.id, 'stock': product.stock}},
            )
        )


class OrderAddChargeView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order.objects.select_related('room', 'client'), pk=pk)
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

        with transaction.atomic():
            OrderExtraCharge.objects.create(
                order=order,
                charge_type='purchase',
                title=title,
                amount=amount,
            )
            order.extra_debt = float(order.extra_debt or 0) + amount
            order.save(update_fields=['extra_debt', 'updated_at'])
            cancelled_count = _sync_client_debt(order)

        return api_success(
            data=_build_order_mutation_response(order, client_cancelled_count=cancelled_count)
        )


class OrderCancelView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order.objects.select_related('room', 'client'), pk=pk)
        now = timezone.now()
        with transaction.atomic():
            order.status = 'cancelled'
            order.finished_datatime = now
            order.save(update_fields=['status', 'finished_datatime', 'updated_at'])
            cancelled_count = _sync_client_debt(order)
            order.room.recalculate_status()
        return api_success(
            data=_build_order_mutation_response(
                order, now=now, client_cancelled_count=cancelled_count
            )
        )


class OrderExtendView(APIView):
    def post(self, request, pk):
        from settings_app.models import TariffSettings

        order = get_object_or_404(Order.objects.select_related('room', 'client'), pk=pk)
        now = timezone.now()
        extra_minutes = int(request.data.get('extra_minutes', 30)) if request.data else 30
        base_end = order.end_datatime or now
        order.end_datatime = base_end + timedelta(minutes=extra_minutes)
        order.duration_hours = round(order.duration_hours + (extra_minutes / 60.0), 2)
        order.status = 'active'

        tariff = TariffSettings.get_solo()
        billing_guests = (
            max(order.person_count, order.room.capacity)
            if order.is_exclusive
            else max(1, order.person_count)
        )
        per_person_cost = round(float(tariff.hour1) * (extra_minutes / 60.0))
        added_cost = per_person_cost * billing_guests
        per_person_label = f"{per_person_cost:,}".replace(',', ' ')

        with transaction.atomic():
            OrderExtraCharge.objects.create(
                order=order,
                charge_type='extra_time',
                title=f"+{extra_minutes} daq qo'shimcha vaqt ({billing_guests} kishi × {per_person_label})",
                amount=added_cost,
            )
            order.extra_debt = float(order.extra_debt or 0) + added_cost
            order.save(update_fields=['end_datatime', 'duration_hours', 'status', 'extra_debt', 'updated_at'])
            cancelled_count = _sync_client_debt(order)
            order.room.recalculate_status()

        return api_success(
            data=_build_order_mutation_response(
                order, now=now, client_cancelled_count=cancelled_count
            )
        )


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
        order = get_object_or_404(Order.objects.select_related('room', 'client'), pk=pk)
        raw_amount = (request.data or {}).get('amount')
        pay_amount = float(raw_amount) if raw_amount is not None else None
        with transaction.atomic():
            _apply_order_payment(order, pay_amount)
            order.save(update_fields=['price', 'payment_amount', 'payment_status', 'extra_debt', 'updated_at'])
            cancelled_count = _sync_client_debt(order)
        return api_success(
            data=_build_order_mutation_response(order, client_cancelled_count=cancelled_count)
        )


class OrderFinishView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order.objects.select_related('room', 'client'), pk=pk)
        data = request.data or {}
        leave_debt = bool(data.get('leave_debt', False))
        raw_pay_amount = data.get('pay_amount')
        now = timezone.now()

        with transaction.atomic():
            order.status = 'completed'
            order.finished_datatime = now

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

            cancelled_count = _sync_client_debt(order)
            order.room.recalculate_status()

        return api_success(
            data=_build_order_mutation_response(
                order, now=now, client_cancelled_count=cancelled_count
            )
        )


class OrderStartBookingView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(Order.objects.select_related('room', 'client'), pk=pk)
        now = timezone.now()
        booked_start = order.start_datatime or now
        # Erta kelsa bosilgan vaqtdan (now), kechiksa bron vaqtidan (booked_start) hisoblanadi
        actual_start = min(now, booked_start)
        actual_end = actual_start + timedelta(hours=float(order.duration_hours or 1.5))

        with transaction.atomic():
            order.start_datatime = actual_start
            order.end_datatime = actual_end
            order.status = 'overtime' if actual_end <= now else 'active'
            order.order_type = 'instant'
            order.save(update_fields=['status', 'order_type', 'start_datatime', 'end_datatime', 'updated_at'])
            cancelled_count = _sync_client_debt(order)
            order.room.recalculate_status()

        return api_success(
            data=_build_order_mutation_response(
                order, now=now, client_cancelled_count=cancelled_count
            )
        )


def _date_to_aware_start(d):
    tz = timezone.get_current_timezone()
    return timezone.make_aware(datetime.combine(d, time.min), tz)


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

        start_bound = _date_to_aware_start(start_date)
        end_bound = _date_to_aware_start(today + timedelta(days=1))

        orders = list(
            Order.objects.prefetch_related('bar_items')
            .filter(created_at__gte=start_bound, created_at__lt=end_bound)
            .exclude(status__in=['cancelled', 'booking'])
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

        bar_sum_by_id = {}
        local_dt_by_id = {}
        local_created_date_by_id = {}

        for o in orders:
            groups_count += 1
            guests_count += int(o.person_count or 0)
            net_total = max(0.0, float(o.price or 0) - float(o.discount or 0))
            o_bar = sum(float(b.price) * int(b.quantity) for b in o.bar_items.all())
            bar_sum_by_id[o.id] = (net_total, o_bar)
            local_dt_by_id[o.id] = timezone.localtime(o.start_datatime or o.created_at)
            local_created_date_by_id[o.id] = timezone.localtime(o.created_at).date()

            bar_revenue += o_bar
            total_revenue += net_total

            if o.payment_status == 'not_paid':
                debt_amount += net_total
            elif o.payment_status == 'partial_paid':
                paid = float(o.payment_amount or 0)
                cash_amount += paid
                debt_amount += max(0.0, net_total - paid)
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

        visits_timeline = []
        revenue_timeline = []

        if period == 'bugun':
            yesterday = today - timedelta(days=1)
            y_start = _date_to_aware_start(yesterday)
            y_end = _date_to_aware_start(today)
            y_rows = list(
                Order.objects.filter(created_at__gte=y_start, created_at__lt=y_end)
                .exclude(status__in=['cancelled', 'booking'])
                .values_list('start_datatime', 'created_at', 'person_count')
            )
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
                for o in orders:
                    dt = local_dt_by_id[o.id]
                    if h_start <= dt.hour < h_end:
                        cur_guests += int(o.person_count or 0)
                        net, b_sum = bar_sum_by_id[o.id]
                        cur_bar += b_sum
                        cur_sauna += max(0.0, net - b_sum)
                for y_start_dt, y_created_dt, y_persons in y_rows:
                    dt = timezone.localtime(y_start_dt or y_created_dt)
                    if h_start <= dt.hour < h_end:
                        prev_guests += int(y_persons or 0)
                visits_timeline.append({'time': f'{h_start:02d}:00', 'joriy': cur_guests, 'oldingi': prev_guests})
                revenue_timeline.append({'day': label, 'sauna': cur_sauna, 'bar': cur_bar})
        elif period == 'hafta':
            day_names = ['Dush', 'Sesh', 'Chor', 'Pay', 'Juma', 'Shan', 'Yak']
            prev_start = start_date - timedelta(days=7)
            prev_rows = list(
                Order.objects.filter(
                    created_at__gte=_date_to_aware_start(prev_start),
                    created_at__lt=start_bound,
                )
                .exclude(status__in=['cancelled', 'booking'])
                .values_list('created_at', 'person_count')
            )
            prev_by_date = {}
            for p_created_dt, p_persons in prev_rows:
                pd = timezone.localtime(p_created_dt).date()
                prev_by_date[pd] = prev_by_date.get(pd, 0) + int(p_persons or 0)

            for i in range(7):
                d = start_date + timedelta(days=i)
                pd = prev_start + timedelta(days=i)
                label = day_names[d.weekday()]
                cur_guests = 0
                cur_sauna = 0.0
                cur_bar = 0.0
                for o in orders:
                    if local_created_date_by_id[o.id] == d:
                        cur_guests += int(o.person_count or 0)
                        net, b_sum = bar_sum_by_id[o.id]
                        cur_bar += b_sum
                        cur_sauna += max(0.0, net - b_sum)
                visits_timeline.append({'time': label, 'joriy': cur_guests, 'oldingi': prev_by_date.get(pd, 0)})
                revenue_timeline.append({'day': label, 'sauna': cur_sauna, 'bar': cur_bar})
        elif period == 'oy':
            for w in range(4):
                w_start = start_date + timedelta(days=w * 7)
                w_end = start_date + timedelta(days=(w + 1) * 7 - 1)
                label = f'{w + 1}-hafta'
                cur_guests = 0
                cur_sauna = 0.0
                cur_bar = 0.0
                for o in orders:
                    od = local_created_date_by_id[o.id]
                    if w_start <= od <= w_end:
                        cur_guests += int(o.person_count or 0)
                        net, b_sum = bar_sum_by_id[o.id]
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
                for o in orders:
                    if local_created_date_by_id[o.id].month == m:
                        cur_guests += int(o.person_count or 0)
                        net, b_sum = bar_sum_by_id[o.id]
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
