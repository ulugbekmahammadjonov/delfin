from django.db import transaction
from django.db.models import Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.views import APIView
from cashier.models import Expense
from core.responses import api_success
from settings_app.models import StaffPayrollSettings
from .models import StaffMember, StaffShift
from .serializers import StaffMemberSerializer, StaffShiftSerializer


def _parse_hhmm(val: str) -> int:
    try:
        h, m = val.strip().split(':')
        return int(h) * 60 + int(m)
    except Exception:
        return 0


def calculate_shift_breakdown(check_in: str, check_out: str, break_hours: float, regular_rate: float):
    payroll = StaffPayrollSettings.get_solo()
    check_in = (check_in or '').strip()
    check_out = (check_out or '').strip()
    if not check_in or not check_out:
        return {
            'regular_hours': 0.0,
            'bonus_hours': 0.0,
            'total_work_hours': 0.0,
            'bonus_hourly_rate': float(payroll.bonus_hourly_rate or regular_rate),
            'earned_amount': 0,
        }
    start_min = _parse_hhmm(check_in)
    end_min = _parse_hhmm(check_out)
    if end_min < start_min:
        end_min += 24 * 60

    gross_mins = max(0, end_min - start_min)
    break_num = max(0.0, float(break_hours or 0))

    if not payroll.bonus_enabled:
        net_hours = max(0.0, round((gross_mins / 60.0) - break_num, 2))
        earned = round(net_hours * regular_rate)
        return {
            'regular_hours': net_hours,
            'bonus_hours': 0.0,
            'total_work_hours': net_hours,
            'bonus_hourly_rate': payroll.bonus_hourly_rate,
            'earned_amount': earned,
        }

    b_start = _parse_hhmm(payroll.bonus_start_time or '20:00')
    b_end = _parse_hhmm(payroll.bonus_end_time or '06:00')

    def is_bonus_minute(m: int) -> bool:
        mod = m % (24 * 60)
        if b_start > b_end:
            return mod >= b_start or mod < b_end
        return b_start <= mod < b_end

    bonus_mins = 0
    regular_mins = 0
    for m in range(start_min, end_min):
        if is_bonus_minute(m):
            bonus_mins += 1
        else:
            regular_mins += 1

    total_mins = bonus_mins + regular_mins
    break_mins = break_num * 60.0
    net_reg_mins = float(regular_mins)
    net_bon_mins = float(bonus_mins)
    if total_mins > 0 and break_mins > 0:
        net_reg_mins = max(0.0, regular_mins - break_mins * (regular_mins / total_mins))
        net_bon_mins = max(0.0, bonus_mins - break_mins * (bonus_mins / total_mins))

    reg_hours = round(net_reg_mins / 60.0, 2)
    bon_hours = round(net_bon_mins / 60.0, 2)
    net_hours = round(reg_hours + bon_hours, 2)
    earned = round(reg_hours * regular_rate) + round(bon_hours * float(payroll.bonus_hourly_rate or regular_rate))

    return {
        'regular_hours': reg_hours,
        'bonus_hours': bon_hours,
        'total_work_hours': net_hours,
        'bonus_hourly_rate': float(payroll.bonus_hourly_rate or regular_rate),
        'earned_amount': earned,
    }


class StaffMemberListView(APIView):
    def get(self, request):
        members = StaffMember.objects.all()
        return api_success(data=StaffMemberSerializer(members, many=True).data)


class StaffMemberCreateView(APIView):
    def post(self, request):
        serializer = StaffMemberSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        member = serializer.save()
        return api_success(data=StaffMemberSerializer(member).data)


def sync_member_debt(member_ids=None):
    """Persist cumulative debt (max(0, total_advance - total_earned)) on StaffMember rows."""
    qs = StaffMember.objects.all()
    if member_ids is not None:
        ids = list(set(member_ids))
        if not ids:
            return
        qs = qs.filter(id__in=ids)

    totals_by_member = {
        row['employee_id']: (float(row['total_earned'] or 0), float(row['total_advance'] or 0))
        for row in StaffShift.objects.filter(employee__in=qs)
        .values('employee_id')
        .annotate(total_earned=Sum('earned_amount'), total_advance=Sum('cash_advance'))
    }

    members = list(qs)
    for member in members:
        earned, advance = totals_by_member.get(member.id, (0.0, 0.0))
        member.debt_amount = max(0.0, advance - earned)

    if members:
        StaffMember.objects.bulk_update(members, ['debt_amount'])


def recalculate_current_month_shifts(member_id=None, update_hourly_rate=None):
    """Recalculate shifts in the current month whenever bonus settings or a member's rate change."""
    current_month = timezone.localdate().strftime('%Y-%m')
    qs = StaffShift.objects.filter(date__startswith=current_month)
    if member_id is not None:
        qs = qs.filter(employee_id=member_id)

    shifts = list(qs)
    if not shifts:
        return 0

    affected_member_ids = set()
    for shift in shifts:
        affected_member_ids.add(shift.employee_id)
        if update_hourly_rate is not None:
            shift.hourly_rate = float(update_hourly_rate)
        calc = calculate_shift_breakdown(
            shift.check_in_time,
            shift.check_out_time,
            float(shift.break_hours or 0),
            float(shift.hourly_rate or 20000),
        )
        advance = float(shift.cash_advance or 0)
        shift.regular_hours = calc['regular_hours']
        shift.bonus_hours = calc['bonus_hours']
        shift.total_work_hours = calc['total_work_hours']
        shift.bonus_hourly_rate = calc['bonus_hourly_rate']
        shift.earned_amount = calc['earned_amount']
        shift.balance = calc['earned_amount'] - advance
        shift.debt_amount = max(0.0, advance - calc['earned_amount'])

    StaffShift.objects.bulk_update(
        shifts,
        [
            'hourly_rate',
            'regular_hours',
            'bonus_hours',
            'total_work_hours',
            'bonus_hourly_rate',
            'earned_amount',
            'balance',
            'debt_amount',
        ],
    )
    sync_member_debt(affected_member_ids)
    return len(shifts)


class StaffMemberUpdateView(APIView):
    def patch(self, request, pk):
        member = get_object_or_404(StaffMember, pk=pk)
        old_rate = float(member.hourly_rate or 0)
        serializer = StaffMemberSerializer(member, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            member = serializer.save()
            new_rate = float(member.hourly_rate or 0)
            if 'hourly_rate' in request.data and new_rate != old_rate:
                recalculate_current_month_shifts(member_id=member.id, update_hourly_rate=new_rate)
        return api_success(data=serializer.data)


class StaffMemberDeleteView(APIView):
    def delete(self, request, pk):
        member = get_object_or_404(StaffMember, pk=pk)
        member_id = member.id
        member_name = member.name
        with transaction.atomic():
            member.delete()
        return api_success(
            data={'id': member_id, 'name': member_name},
            message="Xodim o'chirildi.",
        )


class StaffShiftListView(APIView):
    def get(self, request):
        shifts = StaffShift.objects.select_related('employee').all()
        return api_success(data=StaffShiftSerializer(shifts, many=True).data)


class StaffShiftCreateView(APIView):
    def post(self, request):
        data = request.data.copy()
        employee = get_object_or_404(StaffMember, pk=data.get('employee'))
        payroll = StaffPayrollSettings.get_solo()
        rate = float(data.get('hourly_rate') or employee.hourly_rate or payroll.default_hourly_rate)
        check_in_time = (data.get('check_in_time') or '').strip()
        check_out_time = (data.get('check_out_time') or '').strip()
        calc = calculate_shift_breakdown(
            check_in_time,
            check_out_time,
            float(data.get('break_hours') or 0),
            rate,
        )
        advance = float(data.get('cash_advance') or 0)
        balance = calc['earned_amount'] - advance
        debt_amount = max(0.0, advance - calc['earned_amount'])

        with transaction.atomic():
            shift = StaffShift.objects.create(
                employee=employee,
                employee_name=employee.name,
                date=data.get('date', timezone.localdate().isoformat()),
                check_in_time=check_in_time,
                check_out_time=check_out_time,
                break_hours=float(data.get('break_hours') or 0),
                break_reason=data.get('break_reason', ''),
                regular_hours=calc['regular_hours'],
                bonus_hours=calc['bonus_hours'],
                total_work_hours=calc['total_work_hours'],
                hourly_rate=rate,
                bonus_hourly_rate=calc['bonus_hourly_rate'],
                earned_amount=calc['earned_amount'],
                cash_advance=advance,
                balance=balance,
                debt_amount=debt_amount,
                notes=data.get('notes', ''),
                recorded_by=data.get('recorded_by') or request.user.username,
            )
            sync_member_debt([employee.id])

            if advance > 0 and data.get('sync_to_cashier', True):
                Expense.objects.create(
                    category='Xodimlarga avans / ish haqi',
                    amount=advance,
                    note=f"{employee.name} ga berilgan avans ({shift.date})",
                    author=shift.recorded_by,
                    time_str=timezone.localtime(timezone.now()).strftime('%H:%M'),
                )

        from bot_api.telegram_notify import (
            format_web_shift_created_message,
            send_attendance_group_notification,
        )
        msg = format_web_shift_created_message(shift)
        if msg:
            send_attendance_group_notification(msg)

        return api_success(data=StaffShiftSerializer(shift).data)


class StaffShiftUpdateView(APIView):
    def patch(self, request, pk):
        shift = get_object_or_404(StaffShift, pk=pk)
        old_check_in = (shift.check_in_time or '').strip()
        old_check_out = (shift.check_out_time or '').strip()
        old_break_hours = float(shift.break_hours or 0)
        old_break_reason = (shift.break_reason or '').strip()
        data = request.data
        check_in = (data.get('check_in_time', shift.check_in_time) or '').strip()
        check_out = (data.get('check_out_time', shift.check_out_time) or '').strip()
        break_hours = float(data.get('break_hours', shift.break_hours) or 0)
        rate = float(data.get('hourly_rate', shift.hourly_rate) or 20000)
        advance = float(data.get('cash_advance', shift.cash_advance) or 0)

        calc = calculate_shift_breakdown(check_in, check_out, break_hours, rate)
        with transaction.atomic():
            shift.date = data.get('date', shift.date)
            shift.check_in_time = check_in
            shift.check_out_time = check_out
            shift.break_hours = break_hours
            shift.break_reason = data.get('break_reason', shift.break_reason)
            shift.hourly_rate = rate
            shift.cash_advance = advance
            shift.notes = data.get('notes', shift.notes)
            shift.regular_hours = calc['regular_hours']
            shift.bonus_hours = calc['bonus_hours']
            shift.total_work_hours = calc['total_work_hours']
            shift.bonus_hourly_rate = calc['bonus_hourly_rate']
            shift.earned_amount = calc['earned_amount']
            shift.balance = calc['earned_amount'] - advance
            shift.debt_amount = max(0.0, advance - calc['earned_amount'])
            shift.save()
            sync_member_debt([shift.employee_id])

        from bot_api.telegram_notify import (
            format_web_shift_updated_message,
            send_attendance_group_notification,
        )
        msg = format_web_shift_updated_message(
            shift,
            old_check_in=old_check_in,
            old_check_out=old_check_out,
            old_break_hours=old_break_hours,
            old_break_reason=old_break_reason,
        )
        if msg:
            send_attendance_group_notification(msg)

        return api_success(data=StaffShiftSerializer(shift).data)


class StaffShiftDeleteView(APIView):
    def delete(self, request, pk):
        shift = get_object_or_404(StaffShift, pk=pk)
        employee_id = shift.employee_id
        with transaction.atomic():
            shift.delete()
            sync_member_debt([employee_id])
        return api_success(data={})
