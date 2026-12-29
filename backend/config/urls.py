from django.contrib import admin
from django.urls import path, include
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from bot_api.webhook import BotWebhookView

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/auth/', include('users.urls')),
    path('rooms/', include('rooms.urls')),
    path('order/', include('orders.urls')),
    path('client/', include('clients.urls')),
    path('products/', include('minibar.urls')),
    path('cashier/', include('cashier.urls')),
    path('staff/', include('staff.urls')),
    path('tariff_settings/', include('settings_app.urls')),
    path('bot/webhook/', BotWebhookView.as_view(), name='bot-webhook'),
    path('bot/api/', include('bot_api.urls')),
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
]
