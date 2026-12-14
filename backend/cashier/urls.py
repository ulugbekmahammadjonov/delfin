from django.urls import path
from .views import (
    ExpenseListView,
    ExpenseCreateView,
    CashierSummaryView,
    CloseShiftView,
)

urlpatterns = [
    path('expenses/', ExpenseListView.as_view(), name='expense-list'),
    path('expenses/create/', ExpenseCreateView.as_view(), name='expense-create'),
    path('summary/', CashierSummaryView.as_view(), name='cashier-summary'),
    path('close-shift/', CloseShiftView.as_view(), name='close-shift'),
]
