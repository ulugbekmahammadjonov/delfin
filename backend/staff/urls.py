from django.urls import path
from .views import (
    StaffMemberListView,
    StaffMemberCreateView,
    StaffMemberUpdateView,
    StaffMemberDeleteView,
    StaffShiftListView,
    StaffShiftCreateView,
    StaffShiftUpdateView,
    StaffShiftDeleteView,
)

urlpatterns = [
    path('members/', StaffMemberListView.as_view(), name='staff-member-list'),
    path('members/create/', StaffMemberCreateView.as_view(), name='staff-member-create'),
    path('members/<int:pk>/update/', StaffMemberUpdateView.as_view(), name='staff-member-update'),
    path('members/<int:pk>/delete/', StaffMemberDeleteView.as_view(), name='staff-member-delete'),
    path('shifts/', StaffShiftListView.as_view(), name='staff-shift-list'),
    path('shifts/create/', StaffShiftCreateView.as_view(), name='staff-shift-create'),
    path('shifts/<int:pk>/update/', StaffShiftUpdateView.as_view(), name='staff-shift-update'),
    path('shifts/<int:pk>/delete/', StaffShiftDeleteView.as_view(), name='staff-shift-delete'),
]
