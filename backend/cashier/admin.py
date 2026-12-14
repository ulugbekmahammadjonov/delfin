from django.contrib import admin
from .models import Expense, ShiftCloseReport


@admin.register(Expense)
class ExpenseAdmin(admin.ModelAdmin):
    list_display = ('id', 'category', 'amount', 'author', 'time_str', 'created_at')
    list_filter = ('category',)
    search_fields = ('category', 'note')


@admin.register(ShiftCloseReport)
class ShiftCloseReportAdmin(admin.ModelAdmin):
    list_display = ('id', 'total_income', 'total_expenses', 'net_profit', 'closed_by', 'created_at')
