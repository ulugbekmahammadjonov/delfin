from django.contrib import admin
from .models import Order, OrderExtraCharge


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ('id', 'client_name', 'client_phone', 'room', 'order_type', 'status', 'price', 'extra_debt', 'payment_status')
    list_filter = ('status', 'order_type', 'payment_status', 'room')
    search_fields = ('client_name', 'client_phone')


@admin.register(OrderExtraCharge)
class OrderExtraChargeAdmin(admin.ModelAdmin):
    list_display = ('id', 'order', 'charge_type', 'title', 'amount', 'created_at')
    list_filter = ('charge_type',)
