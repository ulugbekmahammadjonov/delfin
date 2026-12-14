from django.contrib import admin
from .models import Order


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ('id', 'client_name', 'client_phone', 'room', 'order_type', 'status', 'price', 'payment_status')
    list_filter = ('status', 'order_type', 'payment_status', 'room')
    search_fields = ('client_name', 'client_phone')
