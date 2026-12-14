from django.urls import path
from .views import (
    TariffSettingsView,
    StaffPayrollSettingsView,
    ActionLogListView,
    ActionLogCreateView,
)

urlpatterns = [
    path('tariffs/', TariffSettingsView.as_view(), name='tariff-settings'),
    path('payroll/', StaffPayrollSettingsView.as_view(), name='payroll-settings'),
    path('logs/', ActionLogListView.as_view(), name='logs-list'),
    path('logs/create/', ActionLogCreateView.as_view(), name='logs-create'),
]
