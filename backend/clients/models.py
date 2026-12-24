from django.db import models
from django.utils import timezone


class Client(models.Model):
    phone = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=150)
    visits_count = models.PositiveIntegerField(default=0)
    total_spent = models.FloatField(default=0)
    last_visit_date = models.DateField(null=True, blank=True)
    manual_debt = models.FloatField(default=0)
    debt_amount = models.FloatField(default=0)
    status = models.CharField(max_length=50, default='Yangi mijoz')
    is_blacklisted = models.BooleanField(default=False)
    blacklist_reason = models.TextField(null=True, blank=True)
    notes = models.TextField(blank=True, default='')
    registered_date = models.DateField(auto_now_add=True)

    def sync_status(self):
        if self.is_blacklisted:
            self.status = "Qora ro'yxat"
        elif int(self.visits_count or 0) >= 3:
            self.status = 'Doimiy mijoz'
        else:
            self.status = 'Yangi mijoz'
        return self.status

    def sync_last_visit_date(self):
        latest = None
        for o in self.orders.exclude(status='cancelled'):
            dt = o.start_datatime or o.created_at
            if dt:
                local_d = timezone.localtime(dt).date() if timezone.is_aware(dt) else dt.date()
                if latest is None or local_d > latest:
                    latest = local_d
        if latest is not None:
            self.last_visit_date = latest
        return self.last_visit_date

    def recalculate_debt(self):
        orders_debt = 0.0
        for o in self.orders.exclude(status__in=['cancelled', 'booking']):
            if o.payment_status != 'full_paid':
                final_total = max(0.0, float(o.price or 0) - float(o.discount or 0))
                orders_debt += max(0.0, final_total - float(o.payment_amount or 0))
            orders_debt += float(o.extra_debt or 0)
        self.debt_amount = round(max(0.0, float(self.manual_debt or 0) + orders_debt), 2)
        self.save(update_fields=['debt_amount'])
        return self.debt_amount

    def __str__(self):
        return f'{self.name} ({self.phone})'
