from rest_framework import serializers
from .models import TariffSettings, StaffPayrollSettings, ActionLog


class TariffSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = TariffSettings
        fields = ('hour1', 'hour1_5', 'hour2', 'vip', 'extra_person_per_hour', 'included_guests_standard')


class StaffPayrollSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = StaffPayrollSettings
        fields = ('default_hourly_rate', 'bonus_enabled', 'bonus_start_time', 'bonus_end_time', 'bonus_hourly_rate')


class ActionLogSerializer(serializers.ModelSerializer):
    time = serializers.SerializerMethodField()

    class Meta:
        model = ActionLog
        fields = ('id', 'time', 'author', 'action', 'created_at')
        read_only_fields = ('id', 'time', 'created_at')

    def get_time(self, obj):
        if obj.time_str:
            return obj.time_str
        return obj.created_at.strftime('%H:%M') if obj.created_at else ''
