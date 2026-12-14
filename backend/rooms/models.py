from django.db import models


class Room(models.Model):
    STATUS_CHOICES = (
        ('empty', 'Empty'),
        ('in_partial_user', 'In Partial User'),
        ('in_full_use', 'In Full Use'),
    )

    name = models.CharField(max_length=255)
    capacity = models.PositiveIntegerField(default=7)
    status = models.CharField(max_length=32, choices=STATUS_CHOICES, default='empty')
    price = models.FloatField(default=180000)
    vip_price = models.FloatField(default=500000)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def recalculate_status(self):
        active_orders = self.orders.filter(status__in=['active', 'overtime'])
        if not active_orders.exists():
            self.status = 'empty'
        else:
            has_exclusive = active_orders.filter(is_exclusive=True).exists()
            total_guests = sum(o.person_count for o in active_orders)
            if has_exclusive or total_guests >= self.capacity:
                self.status = 'in_full_use'
            else:
                self.status = 'in_partial_user'
        self.save(update_fields=['status'])

    def __str__(self):
        return f'{self.name} ({self.capacity} kishilik)'
