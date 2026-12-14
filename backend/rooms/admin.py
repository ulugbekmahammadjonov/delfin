from django.contrib import admin
from .models import Room


@admin.register(Room)
class RoomAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'capacity', 'status', 'price', 'vip_price', 'is_active')
    list_filter = ('status', 'is_active')
