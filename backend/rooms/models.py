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
        active_orders = list(
            self.orders.filter(status__in=['active', 'overtime']).values_list('is_exclusive', 'person_count')
        )
        if not active_orders:
            new_status = 'empty'
        else:
            has_exclusive = any(excl for excl, _ in active_orders)
            total_guests = sum(count for _, count in active_orders)
            if has_exclusive or total_guests >= self.capacity:
                new_status = 'in_full_use'
            else:
                new_status = 'in_partial_user'
        if self.status != new_status:
            self.status = new_status
            self.save(update_fields=['status'])
        return self.status

    def __str__(self):
        return self.name
