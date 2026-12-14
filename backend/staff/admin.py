from django.contrib import admin
from .models import StaffMember, StaffShift


@admin.register(StaffMember)
class StaffMemberAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'role', 'hourly_rate', 'status', 'hire_date')
    list_filter = ('status',)
    search_fields = ('name', 'role')


@admin.register(StaffShift)
class StaffShiftAdmin(admin.ModelAdmin):
    list_display = ('id', 'employee_name', 'date', 'check_in_time', 'check_out_time', 'total_work_hours', 'earned_amount', 'cash_advance', 'balance')
    list_filter = ('date', 'employee')
