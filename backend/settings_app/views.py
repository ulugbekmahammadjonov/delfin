from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.views import APIView
from core.responses import api_success, api_error
from .models import TariffSettings, StaffPayrollSettings, ActionLog
from .serializers import (
    TariffSettingsSerializer,
    StaffPayrollSettingsSerializer,
    ActionLogSerializer,
)


def _is_super_admin(user) -> bool:
    return bool(user and (getattr(user, 'role', '') == 'super_admin' or user.is_superuser))


class TariffSettingsView(APIView):
    def get(self, request):
        obj = TariffSettings.get_solo()
        return api_success(data=TariffSettingsSerializer(obj).data)

    def patch(self, request):
        if not _is_super_admin(request.user):
            return api_error(
                message="Tariflarni faqat Super Admin o'zgartira oladi",
                code='forbidden',
                status_code=status.HTTP_403_FORBIDDEN,
            )
        obj = TariffSettings.get_solo()
        serializer = TariffSettingsSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return api_success(data=serializer.data)


class StaffPayrollSettingsView(APIView):
    def get(self, request):
        obj = StaffPayrollSettings.get_solo()
        return api_success(data=StaffPayrollSettingsSerializer(obj).data)

    def patch(self, request):
        if not _is_super_admin(request.user):
            return api_error(
                message="Xodimlar stavkasini faqat Super Admin o'zgartira oladi",
                code='forbidden',
                status_code=status.HTTP_403_FORBIDDEN,
            )
        obj = StaffPayrollSettings.get_solo()
        serializer = StaffPayrollSettingsSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            serializer.save()
            from staff.views import recalculate_current_month_shifts
            recalculated = recalculate_current_month_shifts()
        data = dict(serializer.data)
        data['recalculated_shifts_count'] = recalculated
        return api_success(data=data)


class ActionLogListView(APIView):
    def get(self, request):
        logs = ActionLog.objects.all()[:100]
        return api_success(data=ActionLogSerializer(logs, many=True).data)


class ActionLogCreateView(APIView):
    def post(self, request):
        serializer = ActionLogSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        now = timezone.localtime(timezone.now())
        author = request.data.get('author') or (
            'Super Admin' if _is_super_admin(request.user) else request.user.username
        )
        log = serializer.save(author=author, time_str=now.strftime('%H:%M'))
        return api_success(data=ActionLogSerializer(log).data)
