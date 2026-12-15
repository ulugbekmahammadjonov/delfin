from django.contrib import admin
from .models import TariffSettings, StaffPayrollSettings, ActionLog


@admin.register(TariffSettings)
class TariffSettingsAdmin(admin.ModelAdmin):
    list_display = ('id', 'hour1', 'hour1_5', 'hour2', 'vip')


@admin.register(StaffPayrollSettings)
class StaffPayrollSettingsAdmin(admin.ModelAdmin):
    list_display = ('id', 'default_hourly_rate', 'bonus_enabled', 'bonus_start_time', 'bonus_end_time', 'bonus_hourly_rate')


@admin.register(ActionLog)
class ActionLogAdmin(admin.ModelAdmin):
    list_display = ('id', 'time_str', 'author', 'action', 'created_at')
    search_fields = ('author', 'action')
