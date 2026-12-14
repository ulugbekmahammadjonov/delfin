from django.contrib import admin
from .models import Product, OrderBarItem


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'category', 'price', 'stock', 'icon')
    list_filter = ('category',)
    search_fields = ('name',)


@admin.register(OrderBarItem)
class OrderBarItemAdmin(admin.ModelAdmin):
    list_display = ('id', 'order', 'product_name', 'quantity', 'price')
