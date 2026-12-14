from django.contrib import admin
from .models import Client


@admin.register(Client)
class ClientAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'phone', 'visits_count', 'total_spent', 'is_blacklisted')
    search_fields = ('name', 'phone')
    list_filter = ('is_blacklisted',)
