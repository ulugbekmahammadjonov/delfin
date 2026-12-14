from django.db import models


class Client(models.Model):
    phone = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=150)
    visits_count = models.PositiveIntegerField(default=0)
    total_spent = models.FloatField(default=0)
    last_visit_date = models.DateField(null=True, blank=True)
    debt_amount = models.FloatField(default=0)
    status = models.CharField(max_length=50, default='Yangi mijoz')
    is_blacklisted = models.BooleanField(default=False)
    blacklist_reason = models.TextField(null=True, blank=True)
    notes = models.TextField(blank=True, default='')
    registered_date = models.DateField(auto_now_add=True)

    def __str__(self):
        return f'{self.name} ({self.phone})'
