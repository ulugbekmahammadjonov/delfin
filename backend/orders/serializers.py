from django.utils import timezone
from rest_framework import serializers
from rooms.models import Room
from .models import Order


class OrderListSerializer(serializers.ModelSerializer):
    room_name = serializers.CharField(source='room.name', read_only=True)
    is_full_booking = serializers.BooleanField(source='is_exclusive', read_only=True)
    remaining_seconds = serializers.SerializerMethodField()
    overtime_seconds = serializers.SerializerMethodField()
    is_overtime = serializers.SerializerMethodField()
    time_status = serializers.SerializerMethodField()
    bar_orders = serializers.SerializerMethodField()
    bar_total = serializers.SerializerMethodField()
    extra_charges = serializers.SerializerMethodField()
    base_unpaid = serializers.SerializerMethodField()
    current_debt = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = (
            'id',
            'client_name',
            'client_phone',
            'room_name',
            'time_status',
            'remaining_seconds',
            'overtime_seconds',
            'is_overtime',
            'created_at',
            'updated_at',
            'start_datatime',
            'end_datatime',
            'finished_datatime',
            'duration_hours',
            'is_vip',
            'status',
            'person_count',
            'is_full_booking',
            'order_type',
            'price',
            'extra_debt',
            'discount',
            'payment_amount',
            'payment_status',
            'payment_method',
            'description',
            'client',
            'room',
            'bar_orders',
            'bar_total',
            'extra_charges',
            'base_unpaid',
            'current_debt',
        )

    def get_bar_orders(self, obj):
        return [
            {
                'productId': str(item.product_id or ''),
                'name': item.product_name,
                'price': item.price,
                'quantity': item.quantity,
            }
            for item in obj.bar_items.all()
        ]

    def get_bar_total(self, obj):
        return sum(item.price * item.quantity for item in obj.bar_items.all())

    def get_extra_charges(self, obj):
        return [
            {
                'id': str(ch.id),
                'chargeType': ch.charge_type,
                'title': ch.title,
                'amount': float(ch.amount or 0),
                'createdAt': ch.created_at.isoformat() if ch.created_at else '',
            }
            for ch in obj.extra_charges.all()
        ]

    def get_base_unpaid(self, obj):
        if obj.status == 'cancelled' or obj.payment_status == 'full_paid':
            return 0.0
        final_total = max(0.0, float(obj.price or 0) - float(obj.discount or 0))
        return round(max(0.0, final_total - float(obj.payment_amount or 0)), 2)

    def get_current_debt(self, obj):
        if obj.status == 'cancelled':
            return 0.0
        return round(self.get_base_unpaid(obj) + float(obj.extra_debt or 0), 2)

    def _compute_timing(self, obj):
        if obj.status in ('completed', 'cancelled', 'booking') or not obj.end_datatime:
            return (0, 0, False)
        now = timezone.now()
        diff = int((obj.end_datatime - now).total_seconds())
        if diff >= 0:
            return (diff, 0, False)
        return (0, abs(diff), True)

    def get_remaining_seconds(self, obj):
        return self._compute_timing(obj)[0]

    def get_overtime_seconds(self, obj):
        return self._compute_timing(obj)[1]

    def get_is_overtime(self, obj):
        if obj.status == 'overtime':
            return True
        return self._compute_timing(obj)[2]

    def get_time_status(self, obj):
        if obj.status == 'completed':
            return 'completed'
        if obj.status == 'booking':
            return 'booking'
        if obj.status == 'cancelled':
            return 'cancelled'
        _, _, is_ot = self._compute_timing(obj)
        return 'overtime' if is_ot else 'active'


class QuickRegistrationSerializer(serializers.Serializer):
    phone_number = serializers.CharField(max_length=20)
    client_name = serializers.CharField(max_length=150)
    room_id = serializers.IntegerField()
    person_count = serializers.IntegerField(min_value=1, default=1)
    type = serializers.ChoiceField(choices=['instant', 'booking'])
    duration_hours = serializers.FloatField(default=1.5)
    booking_datetime = serializers.DateTimeField(required=False, allow_null=True, default=None)
    is_exclusive = serializers.BooleanField(default=False)
    is_vip = serializers.BooleanField(default=False)
    custom_price = serializers.FloatField(required=False, allow_null=True, default=None)
    discount = serializers.IntegerField(min_value=0, default=0)
    payment_status = serializers.ChoiceField(choices=['not_paid', 'partial_paid', 'full_paid'])
    payment_method = serializers.ChoiceField(choices=['cash', 'card'], default='cash')
    paid_amount = serializers.FloatField(default=0)
    description = serializers.CharField(required=False, allow_blank=True, default='')

    def validate_room_id(self, value):
        if not Room.objects.filter(pk=value, is_active=True).exists():
            raise serializers.ValidationError('Tanlangan sauna xonasi topilmadi.')
        return value
