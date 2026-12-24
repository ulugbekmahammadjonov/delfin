from django.utils import timezone
from rest_framework import serializers
from .models import Client


class ClientLightSerializer(serializers.ModelSerializer):
    cancelled_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Client
        fields = (
            'id',
            'phone',
            'name',
            'visits_count',
            'total_spent',
            'last_visit_date',
            'debt_amount',
            'status',
            'is_blacklisted',
            'blacklist_reason',
            'notes',
            'registered_date',
            'cancelled_count',
        )


class ClientSerializer(serializers.ModelSerializer):
    visits_history = serializers.SerializerMethodField()
    cancelled_count = serializers.SerializerMethodField()
    cancelled_dates = serializers.SerializerMethodField()

    class Meta:
        model = Client
        fields = (
            'id',
            'phone',
            'name',
            'visits_count',
            'total_spent',
            'last_visit_date',
            'debt_amount',
            'status',
            'is_blacklisted',
            'blacklist_reason',
            'notes',
            'registered_date',
            'visits_history',
            'cancelled_count',
            'cancelled_dates',
        )

    def _get_prefetched_orders(self, obj):
        cache = getattr(obj, '_cached_orders_list', None)
        if cache is None:
            cache = list(obj.orders.all())
            obj._cached_orders_list = cache
        return cache

    def get_cancelled_count(self, obj):
        return sum(1 for o in self._get_prefetched_orders(obj) if o.status == 'cancelled')

    def get_cancelled_dates(self, obj):
        cancelled = [o for o in self._get_prefetched_orders(obj) if o.status == 'cancelled']
        cancelled.sort(
            key=lambda o: o.finished_datatime or o.updated_at or o.start_datatime or o.created_at,
            reverse=True,
        )
        result = []
        for o in cancelled[:20]:
            dt = o.finished_datatime or o.updated_at or o.start_datatime or o.created_at
            local_dt = timezone.localtime(dt) if dt and timezone.is_aware(dt) else dt
            booked_dt = o.start_datatime
            local_booked = timezone.localtime(booked_dt) if booked_dt and timezone.is_aware(booked_dt) else booked_dt
            result.append({
                'id': str(o.id),
                'date': local_dt.strftime('%Y-%m-%d') if local_dt else '',
                'time': local_dt.strftime('%H:%M') if local_dt else '',
                'bookingDate': local_booked.strftime('%Y-%m-%d') if local_booked else '',
                'bookingTime': local_booked.strftime('%H:%M') if local_booked else '',
                'roomName': o.room.name if o.room else 'Sauna',
            })
        return result

    def get_visits_history(self, obj):
        # Filter & sort in Python so we ALWAYS reuse prefetch_related('orders__room') (eliminates N+1!)
        orders = [o for o in self._get_prefetched_orders(obj) if o.status != 'cancelled']
        orders.sort(
            key=lambda o: (o.start_datatime or o.created_at, o.created_at),
            reverse=True,
        )
        result = []
        for o in orders[:20]:
            dt = o.start_datatime or o.created_at
            local_dt = timezone.localtime(dt) if dt and timezone.is_aware(dt) else dt
            result.append({
                'id': str(o.id),
                'date': local_dt.strftime('%Y-%m-%d') if local_dt else '',
                'time': local_dt.strftime('%H:%M') if local_dt else '',
                'roomName': o.room.name if o.room else 'Sauna',
                'guestsCount': o.person_count,
                'durationHours': o.duration_hours,
                'totalAmount': max(0, (o.price or 0) - (o.discount or 0)),
                'paymentStatus': 'full' if o.payment_status == 'full_paid' else ('deposit' if o.payment_status == 'partial_paid' else 'debt'),
                'notes': o.description or '',
            })
        return result
