from django.db import models


class Expense(models.Model):
    category = models.CharField(max_length=150)
    amount = models.FloatField(default=0)
    note = models.TextField(blank=True, default='')
    author = models.CharField(max_length=150, default='Administrator')
    time_str = models.CharField(max_length=10, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.category} - {self.amount}'


class ShiftCloseReport(models.Model):
    cash_total = models.FloatField(default=0)
    card_total = models.FloatField(default=0)
    qr_total = models.FloatField(default=0)
    total_income = models.FloatField(default=0)
    total_expenses = models.FloatField(default=0)
    net_profit = models.FloatField(default=0)
    notes = models.TextField(blank=True, default='')
    closed_by = models.CharField(max_length=150, default='Administrator')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'Smena #{self.id} - {self.total_income} ({self.created_at.strftime("%Y-%m-%d %H:%M")})'
