from django.db import models


class StaffMember(models.Model):
    STATUS_CHOICES = (
        ('active', 'Active'),
        ('inactive', 'Inactive'),
    )

    name = models.CharField(max_length=150)
    role = models.CharField(max_length=150)
    phone = models.CharField(max_length=30, blank=True, default='')
    telegram_id = models.BigIntegerField(unique=True, null=True, blank=True)
    telegram_username = models.CharField(max_length=150, blank=True, default='')
    hourly_rate = models.FloatField(default=20000)
    debt_amount = models.FloatField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='active')
    hire_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']

    def __str__(self):
        return f'{self.name} ({self.role})'


class StaffShift(models.Model):
    employee = models.ForeignKey(StaffMember, on_delete=models.CASCADE, related_name='shifts')
    employee_name = models.CharField(max_length=150)
    date = models.CharField(max_length=20)
    check_in_time = models.CharField(max_length=10, blank=True, default='')
    check_out_time = models.CharField(max_length=10, blank=True, default='')
    break_hours = models.FloatField(default=0)
    break_reason = models.TextField(blank=True, default='')
    regular_hours = models.FloatField(default=0)
    bonus_hours = models.FloatField(default=0)
    total_work_hours = models.FloatField(default=0)
    hourly_rate = models.FloatField(default=20000)
    bonus_hourly_rate = models.FloatField(default=25000)
    earned_amount = models.FloatField(default=0)
    cash_advance = models.FloatField(default=0)
    balance = models.FloatField(default=0)
    debt_amount = models.FloatField(default=0)
    notes = models.TextField(blank=True, default='')
    recorded_by = models.CharField(max_length=150, blank=True, default='Admin')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date', '-created_at']

    def __str__(self):
        return f'{self.employee_name} - {self.date} ({self.total_work_hours}h)'


class StaffBreak(models.Model):
    shift = models.ForeignKey(StaffShift, on_delete=models.CASCADE, related_name='breaks')
    start_time = models.CharField(max_length=10)
    end_time = models.CharField(max_length=10, blank=True, default='')
    duration_minutes = models.PositiveIntegerField(default=0)
    reason = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self):
        return f'{self.shift.employee_name} {self.start_time}-{self.end_time or "..."}'
