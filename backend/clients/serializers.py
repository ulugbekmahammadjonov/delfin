from django.utils import timezone
from rest_framework import serializers
from .models import Client


class ClientSerializer(serializers.ModelSerializer):
    visits_history = serializers.SerializerMethodField()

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
        )

    def get_visits_history(self, obj):
        orders = obj.orders.select_related('room').exclude(status='cancelled').order_by('-start_datatime', '-created_at')[:20]
        result = []
        for o in orders:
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
                'paymentMethod': 'Karta' if o.payment_method == 'card' else 'Naqd',
                'notes': o.description or '',
            })
        return result
