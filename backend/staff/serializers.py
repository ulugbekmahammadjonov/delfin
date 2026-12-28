from rest_framework import serializers
from .models import StaffMember, StaffShift


class StaffMemberSerializer(serializers.ModelSerializer):
    role = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')

    class Meta:
        model = StaffMember
        fields = ('id', 'name', 'role', 'phone', 'hourly_rate', 'debt_amount', 'status', 'hire_date', 'notes')
        read_only_fields = ('id', 'debt_amount')


class StaffShiftSerializer(serializers.ModelSerializer):
    class Meta:
        model = StaffShift
        fields = (
            'id',
            'employee',
            'employee_name',
            'date',
            'check_in_time',
            'check_out_time',
            'break_hours',
            'break_reason',
            'regular_hours',
            'bonus_hours',
            'total_work_hours',
            'hourly_rate',
            'bonus_hourly_rate',
            'earned_amount',
            'cash_advance',
            'balance',
            'debt_amount',
            'notes',
            'recorded_by',
            'created_at',
        )
        read_only_fields = (
            'id',
            'employee_name',
            'regular_hours',
            'bonus_hours',
            'total_work_hours',
            'bonus_hourly_rate',
            'earned_amount',
            'balance',
            'debt_amount',
            'created_at',
        )
