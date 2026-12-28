from django.urls import path
from .views import (
    ClientListView,
    ClientBlacklistView,
    ClientUnblacklistView,
    ClientDebtView,
    ClientDeleteView,
)

urlpatterns = [
    path('list/', ClientListView.as_view(), name='client-list'),
    path('<int:pk>/blacklist/', ClientBlacklistView.as_view(), name='client-blacklist'),
    path('<int:pk>/unblacklist/', ClientUnblacklistView.as_view(), name='client-unblacklist'),
    path('<int:pk>/debt/', ClientDebtView.as_view(), name='client-debt'),
    path('<int:pk>/delete/', ClientDeleteView.as_view(), name='client-delete'),
]
