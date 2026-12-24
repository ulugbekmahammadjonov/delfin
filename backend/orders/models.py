from django.db import models
from clients.models import Client
from rooms.models import Room


class Order(models.Model):
    ORDER_TYPE_CHOICES = (
        ('instant', 'Instant'),
        ('booking', 'Booking'),
    )
    STATUS_CHOICES = (
        ('booking', 'Booking'),
        ('active', 'Active'),
        ('overtime', 'Overtime'),
        ('completed', 'Completed'),
        ('cancelled', 'Cancelled'),
    )
    PAYMENT_STATUS_CHOICES = (
        ('not_paid', 'Not Paid'),
        ('partial_paid', 'Partial Paid'),
        ('full_paid', 'Full Paid'),
    )

    client = models.ForeignKey(Client, on_delete=models.SET_NULL, null=True, blank=True, related_name='orders')
    client_name = models.CharField(max_length=150)
    client_phone = models.CharField(max_length=20)
    room = models.ForeignKey(Room, on_delete=models.CASCADE, related_name='orders')
    order_type = models.CharField(max_length=20, choices=ORDER_TYPE_CHOICES, default='instant')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='active', db_index=True)
    person_count = models.PositiveIntegerField(default=1)
    duration_hours = models.FloatField(default=1.5)

    start_datatime = models.DateTimeField(null=True, blank=True, db_index=True)
    end_datatime = models.DateTimeField(null=True, blank=True)
    finished_datatime = models.DateTimeField(null=True, blank=True, db_index=True)

    is_exclusive = models.BooleanField(default=False)
    is_vip = models.BooleanField(default=False)
    is_bonus = models.BooleanField(default=False)

    price = models.FloatField(default=0)
    extra_debt = models.FloatField(default=0)
    discount = models.PositiveIntegerField(default=0)
    payment_amount = models.FloatField(default=0)
    payment_status = models.CharField(max_length=20, choices=PAYMENT_STATUS_CHOICES, default='not_paid')
    description = models.TextField(blank=True, default='')

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', 'start_datatime']),
            models.Index(fields=['status', 'finished_datatime']),
            models.Index(fields=['room', 'status']),
        ]

    def __str__(self):
        return f'Order #{self.id} - {self.client_name} ({self.room.name})'


class OrderExtraCharge(models.Model):
    CHARGE_TYPE_CHOICES = (
        ('purchase', 'Xarid / Buyurtma'),
        ('extra_time', "Qo'shimcha vaqt"),
    )

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name='extra_charges')
    charge_type = models.CharField(max_length=20, choices=CHARGE_TYPE_CHOICES, default='purchase')
    title = models.CharField(max_length=255)
    amount = models.FloatField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self):
        return f'{self.title} (+{self.amount})'
