from django.urls import path
from .views import (
    OrderListView,
    OrderRegistrationView,
    OrderUpdateView,
    OrderAddBarView,
    OrderAddChargeView,
    OrderCancelView,
    OrderExtendView,
    OrderPayDebtView,
    OrderFinishView,
    OrderStartBookingView,
    OrderDashboardStatsView,
)

urlpatterns = [
    path('list/', OrderListView.as_view(), name='order-list'),
    path('dashboard/', OrderDashboardStatsView.as_view(), name='order-dashboard'),
    path('registration/', OrderRegistrationView.as_view(), name='order-registration'),
    path('<int:pk>/update/', OrderUpdateView.as_view(), name='order-update'),
    path('<int:pk>/add-bar/', OrderAddBarView.as_view(), name='order-add-bar'),
    path('<int:pk>/add-charge/', OrderAddChargeView.as_view(), name='order-add-charge'),
    path('<int:pk>/cancel/', OrderCancelView.as_view(), name='order-cancel'),
    path('<int:pk>/extend/', OrderExtendView.as_view(), name='order-extend'),
    path('<int:pk>/pay-debt/', OrderPayDebtView.as_view(), name='order-pay-debt'),
    path('<int:pk>/finish/', OrderFinishView.as_view(), name='order-finish'),
    path('<int:pk>/start-booking/', OrderStartBookingView.as_view(), name='order-start-booking'),
]
