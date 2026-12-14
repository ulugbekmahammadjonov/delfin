from django.db import models
from orders.models import Order


class Product(models.Model):
    name = models.CharField(max_length=150)
    category = models.CharField(max_length=100, default='Ichimliklar')
    price = models.FloatField(default=0)
    stock = models.PositiveIntegerField(default=0)
    icon = models.CharField(max_length=20, blank=True, default='📦')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']

    def __str__(self):
        return f'{self.name} ({self.stock} dona)'


class OrderBarItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name='bar_items')
    product = models.ForeignKey(Product, on_delete=models.SET_NULL, null=True, blank=True)
    product_name = models.CharField(max_length=150)
    price = models.FloatField(default=0)
    quantity = models.PositiveIntegerField(default=1)

    def __str__(self):
        return f'{self.product_name} x{self.quantity} (Order #{self.order_id})'
