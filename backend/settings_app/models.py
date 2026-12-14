from django.db import models


class TariffSettings(models.Model):
    hour1 = models.FloatField(default=180000)
    hour1_5 = models.FloatField(default=250000)
    hour2 = models.FloatField(default=320000)
    vip = models.FloatField(default=500000)
    extra_person_per_hour = models.FloatField(default=30000)
    included_guests_standard = models.PositiveIntegerField(default=4)

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self):
        return 'Sauna Tariflari'


class StaffPayrollSettings(models.Model):
    default_hourly_rate = models.FloatField(default=20000)
    bonus_enabled = models.BooleanField(default=True)
    bonus_start_time = models.CharField(max_length=10, default='20:00')
    bonus_end_time = models.CharField(max_length=10, default='06:00')
    bonus_hourly_rate = models.FloatField(default=25000)

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self):
        return 'Xodimlar Ish Haqi Sozlamalari'


class ActionLog(models.Model):
    time_str = models.CharField(max_length=10, blank=True, default='')
    author = models.CharField(max_length=150, default='System')
    action = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'[{self.time_str}] {self.author}: {self.action[:50]}'
