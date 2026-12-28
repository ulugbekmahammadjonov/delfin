import re
from django.db import transaction
from django.db.models import Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.views import APIView

from cashier.models import Expense
from cashier.views import _compute_today_cashier_summary
from clients.models import Client
from core.responses import api_error, api_success
from orders.models import Order
from rooms.models import Room
from settings_app.models import ActionLog, StaffPayrollSettings
from staff.models import StaffBreak, StaffMember, StaffShift
from staff.views import _parse_hhmm, calculate_shift_breakdown, sync_member_debt
from users.models import User
from .permissions import BotSecretPermission


def _normalize_phone(raw: str) -> str:
    digits = re.sub(r'\D', '', raw or '')
    if len(digits) == 9:
        return f'998{digits}'
    if len(digits) == 12 and digits.startswith('998'):
        return digits
    if digits.startswith('0') and len(digits) == 10:
        return f'998{digits[1:]}'
    return digits


def _phone_variants(raw: str) -> set[str]:
    norm = _normalize_phone(raw)
    if not norm:
        return set()
    variants = {norm, f'+{norm}'}
    if norm.startswith('998') and len(norm) == 12:
        variants.add(norm[3:])
    return variants


def _parse_telegram_id(val):
    try:
        tid = int(val)
        return tid if tid > 0 else None
    except (TypeError, ValueError):
        return None


def _get_owner_telegram_ids() -> list[int]:
    return list(
        User.objects.filter(role='super_admin', is_active=True, telegram_id__isnull=False)
        .values_list('telegram_id', flat=True)
    )


def _get_attendance_topic():
    payroll = StaffPayrollSettings.get_solo()
    if not payroll.telegram_group_chat_id:
        return None
    return {
        'chat_id': int(payroll.telegram_group_chat_id),
        'message_thread_id': payroll.telegram_attendance_thread_id,
    }


def _resolve_actor(telegram_id: int):
    owner = User.objects.filter(role='super_admin', is_active=True, telegram_id=telegram_id).first()
    if owner:
        return 'owner', owner
    member = StaffMember.objects.filter(status='active', telegram_id=telegram_id).first()
    if member:
        return 'staff', member
    return None, None


def _get_open_shift(member: StaffMember):
    """Return the employee's currently active (checked-in, not checked-out) shift."""
    return (
        StaffShift.objects.filter(employee=member, check_out_time='')
        .exclude(check_in_time='')
        .order_by('-date', '-created_at')
        .first()
    )


def _get_open_break(shift: StaffShift | None):
    if not shift:
        return None
    return shift.breaks.filter(end_time='').order_by('-created_at').first()


def _recalculate_shift_from_breaks(shift: StaffShift):
    closed_breaks = list(shift.breaks.exclude(end_time='').order_by('created_at', 'id'))
    total_mins = sum(int(b.duration_minutes or 0) for b in closed_breaks)
    shift.break_hours = round(total_mins / 60.0, 2)
    parts = []
    for b in closed_breaks:
        reason = (b.reason or '').strip()
        parts.append(f'[{b.start_time}–{b.end_time}] {reason}'.strip())
    shift.break_reason = '; '.join(parts)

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
    shift.save()


def _close_break_obj(brk: StaffBreak, end_hhmm: str):
    start_min = _parse_hhmm(brk.start_time)
    end_min = _parse_hhmm(end_hhmm)
    if end_min < start_min:
        end_min += 24 * 60
    brk.end_time = end_hhmm
    brk.duration_minutes = max(0, end_min - start_min)
    brk.save(update_fields=['end_time', 'duration_minutes'])


def _actor_payload(role: str, actor):
    if role == 'owner':
        name = actor.get_full_name().strip() or actor.username
        return {
            'role': 'owner',
            'user_id': actor.id,
            'name': name,
            'phone': actor.phone or '',
        }
    open_shift = _get_open_shift(actor)
    open_break = _get_open_break(open_shift)
    return {
        'role': 'staff',
        'member_id': actor.id,
        'name': actor.name,
        'phone': actor.phone or '',
        'is_working': open_shift is not None,
        'is_on_break': open_break is not None,
        'active_shift': {
            'id': open_shift.id,
            'date': open_shift.date,
            'check_in_time': open_shift.check_in_time,
            'break_hours': float(open_shift.break_hours or 0),
        }
        if open_shift
        else None,
        'open_break': {
            'id': open_break.id,
            'start_time': open_break.start_time,
            'reason': open_break.reason or '',
        }
        if open_break
        else None,
    }


class BotBaseView(APIView):
    authentication_classes = []
    permission_classes = [BotSecretPermission]

    def _require_owner(self, request):
        tid = _parse_telegram_id(
            request.query_params.get('telegram_id')
            if request.method == 'GET'
            else request.data.get('telegram_id')
        )
        if not tid:
            return None, api_error("telegram_id ko'rsatilmagan.", status_code=status.HTTP_400_BAD_REQUEST)
        role, actor = _resolve_actor(tid)
        if role != 'owner':
            return None, api_error('Bu amal faqat boshliq uchun.', code='forbidden', status_code=status.HTTP_403_FORBIDDEN)
        return actor, None

    def _require_staff(self, request):
        tid = _parse_telegram_id(
            request.query_params.get('telegram_id')
            if request.method == 'GET'
            else request.data.get('telegram_id')
        )
        if not tid:
            return None, api_error("telegram_id ko'rsatilmagan.", status_code=status.HTTP_400_BAD_REQUEST)
        role, actor = _resolve_actor(tid)
        if role != 'staff':
            return None, api_error('Faol xodim topilmadi.', code='forbidden', status_code=status.HTTP_403_FORBIDDEN)
        return actor, None


class BotAuthLinkView(BotBaseView):
    def post(self, request):
        tid = _parse_telegram_id(request.data.get('telegram_id'))
        username = (request.data.get('username') or '').strip()[:150]
        raw_phone = (request.data.get('phone') or '').strip()
        if not tid or not raw_phone:
            return api_error('telegram_id va phone majburiy.', status_code=status.HTTP_400_BAD_REQUEST)

        target_norm = _normalize_phone(raw_phone)
        if not target_norm:
            return api_error("Telefon raqami noto'g'ri.", status_code=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            # 1. Check super_admin users first
            for user in User.objects.filter(role='super_admin', is_active=True):
                if _normalize_phone(user.phone) == target_norm:
                    if user.telegram_id and user.telegram_id != tid:
                        return api_error(
                            "Bu raqam boshqa Telegram akkauntiga ulangan.",
                            code='conflict',
                            status_code=status.HTTP_409_CONFLICT,
                        )
                    User.objects.filter(telegram_id=tid).exclude(pk=user.pk).update(telegram_id=None)
                    StaffMember.objects.filter(telegram_id=tid).update(telegram_id=None)
                    user.telegram_id = tid
                    user.telegram_username = username
                    user.save(update_fields=['telegram_id', 'telegram_username'])
                    return api_success(data=_actor_payload('owner', user))

            # 2. Check active staff members
            for member in StaffMember.objects.filter(status='active'):
                if _normalize_phone(member.phone) == target_norm:
                    if member.telegram_id and member.telegram_id != tid:
                        return api_error(
                            "Bu raqam boshqa Telegram akkauntiga ulangan.",
                            code='conflict',
                            status_code=status.HTTP_409_CONFLICT,
                        )
                    StaffMember.objects.filter(telegram_id=tid).exclude(pk=member.pk).update(telegram_id=None)
                    User.objects.filter(telegram_id=tid).update(telegram_id=None)
                    member.telegram_id = tid
                    member.telegram_username = username
                    member.save(update_fields=['telegram_id', 'telegram_username'])
                    return api_success(data=_actor_payload('staff', member))

        return api_error(
            "Bu telefon raqami tizimda topilmadi. Administratorga murojaat qiling.",
            code='not_found',
            status_code=status.HTTP_404_NOT_FOUND,
        )


class BotAuthMeView(BotBaseView):
    def get(self, request):
        tid = _parse_telegram_id(request.query_params.get('telegram_id'))
        if not tid:
            return api_error("telegram_id ko'rsatilmagan.", status_code=status.HTTP_400_BAD_REQUEST)
        role, actor = _resolve_actor(tid)
        if not role:
            return api_error('Foydalanuvchi tizimga ulanmagan.', code='not_found', status_code=status.HTTP_404_NOT_FOUND)
        return api_success(data=_actor_payload(role, actor))


class BotOwnerOverviewView(BotBaseView):
    def get(self, request):
        _, err = self._require_owner(request)
        if err:
            return err

        today = timezone.localdate()
        today_str = today.isoformat()
        current_month = today.strftime('%Y-%m')

        rooms = list(Room.objects.filter(is_active=True).values_list('status', flat=True))
        room_stats = {
            'total': len(rooms),
            'empty': rooms.count('empty'),
            'partial': rooms.count('in_partial_user'),
            'full': rooms.count('in_full_use'),
        }

        active_count = Order.objects.filter(status='active').count()
        overtime_count = Order.objects.filter(status='overtime').count()
        booking_today_count = Order.objects.filter(
            status='booking', start_datatime__date=today
        ).count()
        completed_today_count = Order.objects.filter(
            status='completed', finished_datatime__date=today
        ).count()

        finance = _compute_today_cashier_summary()
        clients_total_debt = float(
            Client.objects.aggregate(total=Sum('debt_amount'))['total'] or 0
        )

        active_members = list(StaffMember.objects.filter(status='active'))
        open_shifts = list(
            StaffShift.objects.filter(check_out_time='')
            .exclude(check_in_time='')
            .select_related('employee')
            .prefetch_related('breaks')
        )
        working_list = []
        on_break_count = 0
        for sh in open_shifts:
            open_brk = next((b for b in sh.breaks.all() if not b.end_time), None)
            if open_brk:
                on_break_count += 1
            working_list.append(
                {
                    'id': sh.employee_id,
                    'name': sh.employee_name,
                    'date': sh.date,
                    'check_in_time': sh.check_in_time,
                    'on_break': open_brk is not None,
                    'break_since': open_brk.start_time if open_brk else '',
                    'break_reason': open_brk.reason if open_brk else '',
                }
            )

        month_totals = (
            StaffShift.objects.filter(date__startswith=current_month)
            .values('employee_id')
            .annotate(earned=Sum('earned_amount'), advance=Sum('cash_advance'))
        )
        total_month_debt = sum(
            max(0.0, float(r['advance'] or 0) - float(r['earned'] or 0))
            for r in month_totals
        )

        return api_success(
            data={
                'date': today_str,
                'month': current_month,
                'rooms': room_stats,
                'sessions': {
                    'active_count': active_count,
                    'overtime_count': overtime_count,
                    'booking_today_count': booking_today_count,
                    'completed_today_count': completed_today_count,
                },
                'finance': finance,
                'clients_total_debt': clients_total_debt,
                'staff': {
                    'total_active': len(active_members),
                    'working_now': len(open_shifts),
                    'on_break_now': on_break_count,
                    'total_month_debt': total_month_debt,
                },
                'working_staff_list': working_list,
            }
        )


class BotOwnerSessionsView(BotBaseView):
    def get(self, request):
        _, err = self._require_owner(request)
        if err:
            return err

        qs = (
            Order.objects.filter(status__in=['active', 'overtime'])
            .select_related('room')
            .order_by('end_datatime', 'start_datatime')
        )
        items = []
        for o in qs:
            start_str = timezone.localtime(o.start_datatime).strftime('%H:%M') if o.start_datatime else ''
            end_str = timezone.localtime(o.end_datatime).strftime('%H:%M') if o.end_datatime else ''
            final_price = max(0.0, float(o.price or 0) - float(o.discount or 0))
            paid = float(o.payment_amount or 0)
            debt = 0.0 if o.payment_status == 'full_paid' else max(0.0, final_price - paid)
            debt += float(o.extra_debt or 0)
            items.append(
                {
                    'id': o.id,
                    'client_name': o.client_name,
                    'client_phone': o.client_phone,
                    'room_name': o.room.name if o.room_id else '',
                    'person_count': o.person_count,
                    'status': o.status,
                    'start_time': start_str,
                    'end_time': end_str,
                    'total_amount': final_price,
                    'paid_amount': paid,
                    'debt_amount': debt,
                    'payment_status': o.payment_status,
                }
            )
        return api_success(data=items)


class BotOwnerBookingsView(BotBaseView):
    def get(self, request):
        _, err = self._require_owner(request)
        if err:
            return err

        today = timezone.localdate()
        qs = (
            Order.objects.filter(status='booking', start_datatime__date=today)
            .select_related('room')
            .order_by('start_datatime')
        )
        items = []
        for o in qs:
            dt = timezone.localtime(o.start_datatime) if o.start_datatime else None
            items.append(
                {
                    'id': o.id,
                    'client_name': o.client_name,
                    'client_phone': o.client_phone,
                    'room_name': o.room.name if o.room_id else '',
                    'person_count': o.person_count,
                    'booking_date': dt.strftime('%d/%m/%y') if dt else '',
                    'booking_time': dt.strftime('%H:%M') if dt else '',
                    'duration_hours': float(o.duration_hours or 0),
                    'payment_status': o.payment_status,
                    'payment_amount': float(o.payment_amount or 0),
                }
            )
        return api_success(data=items)


class BotOwnerStaffListView(BotBaseView):
    def get(self, request):
        _, err = self._require_owner(request)
        if err:
            return err

        month = (request.query_params.get('month') or timezone.localdate().strftime('%Y-%m')).strip()
        members = list(StaffMember.objects.filter(status='active').order_by('name'))

        month_shifts = list(
            StaffShift.objects.filter(date__startswith=month).values(
                'employee_id', 'total_work_hours', 'break_hours', 'earned_amount', 'cash_advance'
            )
        )
        stats = {}
        for row in month_shifts:
            eid = row['employee_id']
            acc = stats.setdefault(
                eid,
                {'days': 0, 'hours': 0.0, 'break_hours': 0.0, 'earned': 0.0, 'advance': 0.0},
            )
            acc['days'] += 1
            acc['hours'] += float(row['total_work_hours'] or 0)
            acc['break_hours'] += float(row['break_hours'] or 0)
            acc['earned'] += float(row['earned_amount'] or 0)
            acc['advance'] += float(row['cash_advance'] or 0)

        open_map = {}
        for sh in (
            StaffShift.objects.filter(check_out_time='')
            .exclude(check_in_time='')
            .prefetch_related('breaks')
        ):
            open_brk = next((b for b in sh.breaks.all() if not b.end_time), None)
            open_map[sh.employee_id] = {
                'check_in_time': sh.check_in_time,
                'on_break': open_brk is not None,
                'break_since': open_brk.start_time if open_brk else '',
            }

        data = []
        for m in members:
            st = stats.get(m.id, {'days': 0, 'hours': 0.0, 'break_hours': 0.0, 'earned': 0.0, 'advance': 0.0})
            live = open_map.get(m.id)
            earned = st['earned']
            advance = st['advance']
            data.append(
                {
                    'id': m.id,
                    'name': m.name,
                    'phone': m.phone or '',
                    'hourly_rate': float(m.hourly_rate or 0),
                    'telegram_linked': m.telegram_id is not None,
                    'is_working': live is not None,
                    'is_on_break': live['on_break'] if live else False,
                    'check_in_time': live['check_in_time'] if live else '',
                    'break_since': live['break_since'] if live else '',
                    'month': month,
                    'days': st['days'],
                    'work_hours': round(st['hours'], 2),
                    'break_hours': round(st['break_hours'], 2),
                    'earned_amount': earned,
                    'cash_advance': advance,
                    'payable_amount': max(0.0, earned - advance),
                    'month_debt_amount': max(0.0, advance - earned),
                    'total_debt_amount': float(m.debt_amount or 0),
                }
            )
        return api_success(data=data)


class BotOwnerAdvanceCreateView(BotBaseView):
    def post(self, request):
        owner, err = self._require_owner(request)
        if err:
            return err

        employee_id = request.data.get('employee_id')
        try:
            amount = float(request.data.get('amount') or 0)
        except (TypeError, ValueError):
            amount = 0.0

        if not employee_id or amount <= 0:
            return api_error("Xodim va 0 dan katta summa kiriting.", status_code=status.HTTP_400_BAD_REQUEST)

        member = get_object_or_404(StaffMember, pk=employee_id)
        today_str = (request.data.get('date') or timezone.localdate().isoformat()).strip()
        note = (request.data.get('note') or '').strip()
        sync_to_cashier = bool(request.data.get('sync_to_cashier', True))
        now_time = timezone.localtime(timezone.now()).strftime('%H:%M')
        author_name = f"Boshliq ({owner.username})"
        payroll = StaffPayrollSettings.get_solo()

        with transaction.atomic():
            shift = _get_open_shift(member)
            if not shift:
                shift = (
                    StaffShift.objects.filter(employee=member, date=today_str)
                    .order_by('-created_at')
                    .first()
                )
            if shift:
                shift.cash_advance = float(shift.cash_advance or 0) + amount
                shift.balance = float(shift.earned_amount or 0) - shift.cash_advance
                shift.debt_amount = max(0.0, shift.cash_advance - float(shift.earned_amount or 0))
                if note:
                    shift.notes = f"{shift.notes}\n{note}".strip() if shift.notes else note
                shift.save(update_fields=['cash_advance', 'balance', 'debt_amount', 'notes'])
            else:
                rate = float(member.hourly_rate or payroll.default_hourly_rate or 20000)
                shift = StaffShift.objects.create(
                    employee=member,
                    employee_name=member.name,
                    date=today_str,
                    check_in_time='',
                    check_out_time='',
                    hourly_rate=rate,
                    bonus_hourly_rate=float(payroll.bonus_hourly_rate or rate),
                    earned_amount=0.0,
                    cash_advance=amount,
                    balance=-amount,
                    debt_amount=amount,
                    notes=note,
                    recorded_by=author_name,
                )

            sync_member_debt([member.id])
            member.refresh_from_db()

            if sync_to_cashier:
                exp_note = f"{member.name} ga berilgan avans ({today_str})"
                if note:
                    exp_note += f" — {note}"
                Expense.objects.create(
                    category='Xodimlarga avans / ish haqi',
                    amount=amount,
                    note=exp_note,
                    author=author_name,
                    time_str=now_time,
                )

            ActionLog.objects.create(
                time_str=now_time,
                author=author_name,
                action=f"BOT: {member.name} ga {int(amount):,} so'm avans berildi ({today_str})",
            )

        month_str = today_str[:7]
        month_agg = StaffShift.objects.filter(
            employee=member, date__startswith=month_str
        ).aggregate(earned=Sum('earned_amount'), advance=Sum('cash_advance'))
        m_earned = float(month_agg['earned'] or 0)
        m_advance = float(month_agg['advance'] or 0)

        return api_success(
            data={
                'employee_id': member.id,
                'employee_name': member.name,
                'employee_telegram_id': member.telegram_id,
                'shift_id': shift.id,
                'date': shift.date,
                'added_amount': amount,
                'shift_total_advance': float(shift.cash_advance or 0),
                'month_earned': m_earned,
                'month_advance': m_advance,
                'month_payable': max(0.0, m_earned - m_advance),
                'month_debt': max(0.0, m_advance - m_earned),
                'total_debt_amount': float(member.debt_amount or 0),
            }
        )


class BotOwnerAttendanceTopicView(BotBaseView):
    def get(self, request):
        _, err = self._require_owner(request)
        if err:
            return err
        return api_success(data=_get_attendance_topic() or {})

    def post(self, request):
        owner, err = self._require_owner(request)
        if err:
            return err

        raw_chat_id = request.data.get('chat_id')
        raw_thread_id = request.data.get('message_thread_id')
        try:
            chat_id = int(raw_chat_id)
        except (TypeError, ValueError):
            return api_error("chat_id noto'g'ri.", status_code=status.HTTP_400_BAD_REQUEST)

        thread_id = None
        if raw_thread_id not in (None, '', 0, '0'):
            try:
                thread_id = int(raw_thread_id)
            except (TypeError, ValueError):
                return api_error("message_thread_id noto'g'ri.", status_code=status.HTTP_400_BAD_REQUEST)

        payroll = StaffPayrollSettings.get_solo()
        payroll.telegram_group_chat_id = chat_id
        payroll.telegram_attendance_thread_id = thread_id
        payroll.save(update_fields=['telegram_group_chat_id', 'telegram_attendance_thread_id'])

        ActionLog.objects.create(
            time_str=timezone.localtime(timezone.now()).strftime('%H:%M'),
            author=f"Boshliq ({owner.username})",
            action=f"BOT: Davomat mavzusi bog'landi (chat_id={chat_id}, thread_id={thread_id})",
        )
        return api_success(data=_get_attendance_topic())

    def delete(self, request):
        owner, err = self._require_owner(request)
        if err:
            return err
        payroll = StaffPayrollSettings.get_solo()
        payroll.telegram_group_chat_id = None
        payroll.telegram_attendance_thread_id = None
        payroll.save(update_fields=['telegram_group_chat_id', 'telegram_attendance_thread_id'])
        ActionLog.objects.create(
            time_str=timezone.localtime(timezone.now()).strftime('%H:%M'),
            author=f"Boshliq ({owner.username})",
            action="BOT: Davomat mavzusi uzildi",
        )
        return api_success(data={})


class BotStaffCheckInView(BotBaseView):
    def post(self, request):
        member, err = self._require_staff(request)
        if err:
            return err

        now = timezone.localtime(timezone.now())
        today_str = now.date().isoformat()
        hhmm = now.strftime('%H:%M')
        payroll = StaffPayrollSettings.get_solo()

        with transaction.atomic():
            open_shift = _get_open_shift(member)
            if open_shift:
                return api_error(
                    f"Siz allaqachon ishdasiz ({open_shift.date}, {open_shift.check_in_time}).",
                    code='conflict',
                    status_code=status.HTTP_409_CONFLICT,
                )

            # Reuse today's advance-only shift (no check-in yet) if owner recorded an advance first
            advance_only = StaffShift.objects.filter(
                employee=member, date=today_str, check_in_time='', check_out_time=''
            ).first()
            if advance_only:
                advance_only.check_in_time = hhmm
                advance_only.recorded_by = f"Bot ({member.name})"
                advance_only.save(update_fields=['check_in_time', 'recorded_by'])
                shift = advance_only
            else:
                rate = float(member.hourly_rate or payroll.default_hourly_rate or 20000)
                shift = StaffShift.objects.create(
                    employee=member,
                    employee_name=member.name,
                    date=today_str,
                    check_in_time=hhmm,
                    check_out_time='',
                    hourly_rate=rate,
                    bonus_hourly_rate=float(payroll.bonus_hourly_rate or rate),
                    recorded_by=f"Bot ({member.name})",
                )

            ActionLog.objects.create(
                time_str=hhmm,
                author=f"Bot ({member.name})",
                action=f"BOT: {member.name} ishga keldi ({hhmm})",
            )

        return api_success(
            data={
                'shift_id': shift.id,
                'employee_name': member.name,
                'date': shift.date,
                'check_in_time': shift.check_in_time,
                'owner_telegram_ids': _get_owner_telegram_ids(),
                'attendance_topic': _get_attendance_topic(),
            }
        )


class BotStaffCheckOutView(BotBaseView):
    def post(self, request):
        member, err = self._require_staff(request)
        if err:
            return err

        now = timezone.localtime(timezone.now())
        hhmm = now.strftime('%H:%M')

        with transaction.atomic():
            shift = _get_open_shift(member)
            if not shift:
                return api_error("Hozirda ochiq smena yo'q.", code='not_found', status_code=status.HTTP_404_NOT_FOUND)

            open_brk = _get_open_break(shift)
            if open_brk:
                _close_break_obj(open_brk, hhmm)

            shift.check_out_time = hhmm
            _recalculate_shift_from_breaks(shift)
            sync_member_debt([member.id])

            ActionLog.objects.create(
                time_str=hhmm,
                author=f"Bot ({member.name})",
                action=f"BOT: {member.name} ishdan ketdi ({shift.check_in_time}–{hhmm}, {shift.total_work_hours} soat)",
            )

        return api_success(
            data={
                'shift_id': shift.id,
                'employee_name': member.name,
                'date': shift.date,
                'check_in_time': shift.check_in_time,
                'check_out_time': shift.check_out_time,
                'break_hours': float(shift.break_hours or 0),
                'total_work_hours': float(shift.total_work_hours or 0),
                'owner_telegram_ids': _get_owner_telegram_ids(),
                'attendance_topic': _get_attendance_topic(),
            }
        )


class BotStaffBreakStartView(BotBaseView):
    def post(self, request):
        member, err = self._require_staff(request)
        if err:
            return err

        reason = (request.data.get('reason') or '').strip()
        now = timezone.localtime(timezone.now())
        hhmm = now.strftime('%H:%M')

        with transaction.atomic():
            shift = _get_open_shift(member)
            if not shift:
                return api_error("Avval 'Keldim' tugmasini bosing.", code='conflict', status_code=status.HTTP_409_CONFLICT)
            if _get_open_break(shift):
                return api_error("Siz allaqachon tanaffusdasiz.", code='conflict', status_code=status.HTTP_409_CONFLICT)

            brk = StaffBreak.objects.create(
                shift=shift,
                start_time=hhmm,
                end_time='',
                reason=reason,
            )
            ActionLog.objects.create(
                time_str=hhmm,
                author=f"Bot ({member.name})",
                action=f"BOT: {member.name} ishdan tashqariga chiqdi ({hhmm})" + (f" — {reason}" if reason else ''),
            )

        return api_success(
            data={
                'break_id': brk.id,
                'employee_name': member.name,
                'start_time': brk.start_time,
                'reason': brk.reason,
                'owner_telegram_ids': _get_owner_telegram_ids(),
                'attendance_topic': _get_attendance_topic(),
            }
        )


class BotStaffBreakEndView(BotBaseView):
    def post(self, request):
        member, err = self._require_staff(request)
        if err:
            return err

        now = timezone.localtime(timezone.now())
        hhmm = now.strftime('%H:%M')

        with transaction.atomic():
            shift = _get_open_shift(member)
            if not shift:
                return api_error("Hozirda ochiq smena yo'q.", code='not_found', status_code=status.HTTP_404_NOT_FOUND)
            brk = _get_open_break(shift)
            if not brk:
                return api_error("Hozirda ochiq tanaffus yo'q.", code='not_found', status_code=status.HTTP_404_NOT_FOUND)

            _close_break_obj(brk, hhmm)
            _recalculate_shift_from_breaks(shift)
            sync_member_debt([member.id])

            ActionLog.objects.create(
                time_str=hhmm,
                author=f"Bot ({member.name})",
                action=f"BOT: {member.name} ishga qaytdi ({brk.start_time}–{hhmm}, {brk.duration_minutes} daq)",
            )

        return api_success(
            data={
                'break_id': brk.id,
                'employee_name': member.name,
                'start_time': brk.start_time,
                'end_time': brk.end_time,
                'duration_minutes': brk.duration_minutes,
                'total_break_hours': float(shift.break_hours or 0),
                'owner_telegram_ids': _get_owner_telegram_ids(),
                'attendance_topic': _get_attendance_topic(),
            }
        )


class BotStaffMyStatsView(BotBaseView):
    """Employee self-service summary (respects web rule: salary/rate/debt stay owner-only)."""

    def get(self, request):
        member, err = self._require_staff(request)
        if err:
            return err

        month = (request.query_params.get('month') or timezone.localdate().strftime('%Y-%m')).strip()
        agg = StaffShift.objects.filter(employee=member, date__startswith=month).aggregate(
            work_hours=Sum('total_work_hours'),
            break_hours=Sum('break_hours'),
            cash_advance=Sum('cash_advance'),
        )
        days_worked = (
            StaffShift.objects.filter(employee=member, date__startswith=month)
            .exclude(check_in_time='')
            .count()
        )
        open_shift = _get_open_shift(member)
        open_break = _get_open_break(open_shift)

        return api_success(
            data={
                'employee_name': member.name,
                'month': month,
                'days_worked': days_worked,
                'work_hours': round(float(agg['work_hours'] or 0), 2),
                'break_hours': round(float(agg['break_hours'] or 0), 2),
                'cash_advance': float(agg['cash_advance'] or 0),
                'is_working': open_shift is not None,
                'is_on_break': open_break is not None,
                'today_check_in': open_shift.check_in_time if open_shift else '',
                'open_break_start': open_break.start_time if open_break else '',
            }
        )
