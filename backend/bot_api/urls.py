from django.urls import path
from .views import (
    BotAuthLinkView,
    BotAuthMeView,
    BotOwnerAdvanceCreateView,
    BotOwnerAttendanceTopicView,
    BotOwnerBookingsView,
    BotOwnerOverviewView,
    BotOwnerSessionsView,
    BotOwnerStaffListView,
    BotStaffBreakEndView,
    BotStaffBreakStartView,
    BotStaffCheckInView,
    BotStaffCheckOutView,
    BotStaffMyStatsView,
)

urlpatterns = [
    path('auth/link/', BotAuthLinkView.as_view(), name='bot-auth-link'),
    path('auth/me/', BotAuthMeView.as_view(), name='bot-auth-me'),
    # Owner endpoints
    path('owner/overview/', BotOwnerOverviewView.as_view(), name='bot-owner-overview'),
    path('owner/sessions/', BotOwnerSessionsView.as_view(), name='bot-owner-sessions'),
    path('owner/bookings/', BotOwnerBookingsView.as_view(), name='bot-owner-bookings'),
    path('owner/staff/', BotOwnerStaffListView.as_view(), name='bot-owner-staff'),
    path('owner/advance/', BotOwnerAdvanceCreateView.as_view(), name='bot-owner-advance'),
    path('owner/attendance-topic/', BotOwnerAttendanceTopicView.as_view(), name='bot-owner-attendance-topic'),
    # Staff endpoints
    path('staff/check-in/', BotStaffCheckInView.as_view(), name='bot-staff-check-in'),
    path('staff/check-out/', BotStaffCheckOutView.as_view(), name='bot-staff-check-out'),
    path('staff/break/start/', BotStaffBreakStartView.as_view(), name='bot-staff-break-start'),
    path('staff/break/end/', BotStaffBreakEndView.as_view(), name='bot-staff-break-end'),
    path('staff/my-stats/', BotStaffMyStatsView.as_view(), name='bot-staff-my-stats'),
]
