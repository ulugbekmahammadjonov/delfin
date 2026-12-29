import hmac
import html
import logging
import re
from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from cashier.models import Expense
from cashier.views import _compute_today_cashier_summary
from clients.models import Client
from orders.models import Order
from rooms.models import Room
from settings_app.models import ActionLog, StaffPayrollSettings
from staff.models import StaffBreak, StaffMember, StaffShift
from staff.views import sync_member_debt
from users.models import User

from .models import BotProcessedUpdate, BotState
from .telegram_notify import (
    answer_callback_query,
    edit_message_text,
    send_message,
)
from .views import (
    _actor_payload,
    _close_break_obj,
    _get_attendance_topic,
    _get_open_break,
    _get_open_shift,
    _get_owner_telegram_ids,
    _normalize_phone,
    _recalculate_shift_from_breaks,
    _resolve_actor,
)

logger = logging.getLogger(__name__)


# ---- Formatting & Keyboards ----

def _fmt_sum(val) -> str:
    return f"{int(round(float(val or 0))):,}".replace(',', ' ')


def _esc(val) -> str:
    return html.escape(str(val or ''))


def _parse_amount(text: str) -> int:
    digits = re.sub(r'\D', '', text or '')
    return int(digits) if digits else 0


def _extract_command(text: str) -> str:
    t = (text or '').strip()
    if not t.startswith('/'):
        return ''
    return t.split()[0].split('@')[0].lower()


def _phone_request_kb() -> dict:
    return {
        'keyboard': [[{'text': '📱 Telefon raqamni yuborish', 'request_contact': True}]],
        'resize_keyboard': True,
        'one_time_keyboard': True,
    }


def _cancel_kb() -> dict:
    return {
        'keyboard': [[{'text': '❌ Bekor qilish'}]],
        'resize_keyboard': True,
    }


def _owner_menu_kb() -> dict:
    return {
        'keyboard': [
            [{'text': '📊 Bugungi holat'}, {'text': '🔥 Faol seanslar'}],
            [{'text': '📅 Bugungi bronlar'}, {'text': '👥 Ishdagi xodimlar'}],
            [{'text': '📋 Oylik hisobot'}, {'text': '💵 Avans berish'}],
        ],
        'resize_keyboard': True,
    }


def _staff_menu_kb(is_working: bool, is_on_break: bool) -> dict:
    if not is_working:
        rows = [
            [{'text': '🟢 Keldim'}],
            [{'text': '📈 Mening hisobim'}],
        ]
    elif is_on_break:
        rows = [
            [{'text': '▶️ Ishga qaytdim'}],
            [{'text': '🔴 Ketdim'}],
            [{'text': '📈 Mening hisobim'}],
        ]
    else:
        rows = [
            [{'text': '☕ Tanaffusga chiqdim'}, {'text': '🔴 Ketdim'}],
            [{'text': '📈 Mening hisobim'}],
        ]
    return {'keyboard': rows, 'resize_keyboard': True}


def _advance_employees_inline_kb(members: list[StaffMember]) -> dict:
    buttons = [[{'text': f"👤 {m.name}", 'callback_data': f"adv_emp:{m.id}"}] for m in members]
    buttons.append([{'text': '❌ Bekor qilish', 'callback_data': 'adv_cancel'}])
    return {'inline_keyboard': buttons}


def _advance_confirm_inline_kb() -> dict:
    return {
        'inline_keyboard': [
            [
                {'text': '✅ Tasdiqlash', 'callback_data': 'adv_confirm'},
                {'text': '❌ Bekor qilish', 'callback_data': 'adv_cancel'},
            ]
        ]
    }


# ---- Persistent FSM State ----

def _get_state(tid: int) -> tuple[str, dict]:
    obj = BotState.objects.filter(telegram_id=tid).first()
    if not obj:
        return '', {}
    return obj.state or '', dict(obj.data or {})


def _set_state(tid: int, state: str, data: dict | None = None) -> None:
    BotState.objects.update_or_create(
        telegram_id=tid,
        defaults={'state': state, 'data': data if data is not None else {}},
    )


def _clear_state(tid: int) -> None:
    BotState.objects.filter(telegram_id=tid).delete()


# ---- Notification Fan-out ----

def _notify_attendance(text: str) -> None:
    for oid in _get_owner_telegram_ids():
        send_message(oid, text)

    topic = _get_attendance_topic()
    if topic and topic.get('chat_id'):
        send_message(
            int(topic['chat_id']),
            text,
            message_thread_id=topic.get('message_thread_id'),
        )


# ---- Group Handlers ----

def _handle_group_message(message: dict) -> None:
    text = message.get('text') or ''
    cmd = _extract_command(text)
    if cmd not in ('/bind_davomat', '/unbind_davomat'):
        return

    from_user = message.get('from') or {}
    tid = from_user.get('id')
    chat = message.get('chat') or {}
    chat_id = chat.get('id')
    msg_id = message.get('message_id')
    thread_id = message.get('message_thread_id')
    if not tid or not chat_id:
        return

    role, owner = _resolve_actor(int(tid))
    if role != 'owner':
        send_message(
            chat_id,
            "❌ Bu amal faqat boshliq uchun.",
            message_thread_id=thread_id,
            reply_to_message_id=msg_id,
        )
        return

    payroll = StaffPayrollSettings.get_solo()
    if cmd == '/bind_davomat':
        payroll.telegram_group_chat_id = int(chat_id)
        payroll.telegram_attendance_thread_id = int(thread_id) if thread_id else None
        payroll.save(update_fields=['telegram_group_chat_id', 'telegram_attendance_thread_id'])
        ActionLog.objects.create(
            time_str=timezone.localtime(timezone.now()).strftime('%H:%M'),
            author=f"Boshliq ({owner.username})",
            action=f"BOT: Davomat mavzusi bog'landi (chat_id={chat_id}, thread_id={thread_id})",
        )
        thread_info = f"mavzu ID: <code>{thread_id}</code>" if thread_id else 'General (asosiy mavzu)'
        send_message(
            chat_id,
            "✅ <b>Davomat mavzusi ulandi!</b>\n\n"
            f"Guruh: <b>{_esc(chat.get('title'))}</b> ({thread_info})\n"
            "Endi xodimlar <i>Keldim / Ketdim / Tanaffus</i> bosganda hamda tizimdan belgilanganda shu mavzuga xabar keladi.",
            message_thread_id=thread_id,
            reply_to_message_id=msg_id,
        )
    else:
        payroll.telegram_group_chat_id = None
        payroll.telegram_attendance_thread_id = None
        payroll.save(update_fields=['telegram_group_chat_id', 'telegram_attendance_thread_id'])
        ActionLog.objects.create(
            time_str=timezone.localtime(timezone.now()).strftime('%H:%M'),
            author=f"Boshliq ({owner.username})",
            action="BOT: Davomat mavzusi uzildi",
        )
        send_message(
            chat_id,
            "✅ Davomat xabarlarini guruh mavzusiga yuborish to'xtatildi.",
            message_thread_id=thread_id,
            reply_to_message_id=msg_id,
        )


# ---- Auth Handlers ----

def _handle_start(chat_id: int, tid: int) -> None:
    _clear_state(tid)
    role, actor = _resolve_actor(tid)
    if not role:
        send_message(
            chat_id,
            "👋 <b>Delfin Sauna</b> tizimiga xush kelibsiz!\n\n"
            "Kirish uchun pastdagi tugma orqali telefon raqamingizni yuboring:",
            reply_markup=_phone_request_kb(),
        )
        return

    payload = _actor_payload(role, actor)
    if role == 'owner':
        send_message(
            chat_id,
            f"👋 Assalomu alaykum, <b>{_esc(payload['name'])}</b>!\n"
            "Boshliq boshqaruv menyusi tayyor.",
            reply_markup=_owner_menu_kb(),
        )
    else:
        send_message(
            chat_id,
            f"👋 Assalomu alaykum, <b>{_esc(payload['name'])}</b>!\n"
            "Xodim menyusi tayyor.",
            reply_markup=_staff_menu_kb(
                is_working=bool(payload.get('is_working')),
                is_on_break=bool(payload.get('is_on_break')),
            ),
        )


def _handle_contact(chat_id: int, tid: int, username: str, contact: dict) -> None:
    _clear_state(tid)
    raw_phone = (contact.get('phone_number') or '').strip()
    if not raw_phone:
        send_message(chat_id, "Telefon raqami olinmadi. Qayta urinib ko'ring.", reply_markup=_phone_request_kb())
        return
    if contact.get('user_id') and int(contact['user_id']) != tid:
        send_message(chat_id, "⚠️ Iltimos, o'zingizning telefon raqamingizni yuboring.", reply_markup=_phone_request_kb())
        return

    target_norm = _normalize_phone(raw_phone)
    if not target_norm:
        send_message(chat_id, "Telefon raqami noto'g'ri.", reply_markup=_phone_request_kb())
        return

    with transaction.atomic():
        for user in User.objects.filter(role='super_admin', is_active=True):
            if _normalize_phone(user.phone) == target_norm:
                if user.telegram_id and user.telegram_id != tid:
                    send_message(chat_id, "❌ Bu raqam boshqa Telegram akkauntiga ulangan.", reply_markup=_phone_request_kb())
                    return
                User.objects.filter(telegram_id=tid).exclude(pk=user.pk).update(telegram_id=None)
                StaffMember.objects.filter(telegram_id=tid).update(telegram_id=None)
                user.telegram_id = tid
                user.telegram_username = username[:150]
                user.save(update_fields=['telegram_id', 'telegram_username'])
                payload = _actor_payload('owner', user)
                send_message(
                    chat_id,
                    f"✅ Muvaffaqiyatli ulandingiz, <b>{_esc(payload['name'])}</b>!\n"
                    "Endi sauna holatini kuzatishingiz va xodimlarga avans kiritishingiz mumkin.",
                    reply_markup=_owner_menu_kb(),
                )
                return

        for member in StaffMember.objects.filter(status='active'):
            if _normalize_phone(member.phone) == target_norm:
                if member.telegram_id and member.telegram_id != tid:
                    send_message(chat_id, "❌ Bu raqam boshqa Telegram akkauntiga ulangan.", reply_markup=_phone_request_kb())
                    return
                StaffMember.objects.filter(telegram_id=tid).exclude(pk=member.pk).update(telegram_id=None)
                User.objects.filter(telegram_id=tid).update(telegram_id=None)
                member.telegram_id = tid
                member.telegram_username = username[:150]
                member.save(update_fields=['telegram_id', 'telegram_username'])
                payload = _actor_payload('staff', member)
                send_message(
                    chat_id,
                    f"✅ Muvaffaqiyatli ulandingiz, <b>{_esc(payload['name'])}</b>!\n"
                    "Endi ishga kelish/ketish va tanaffuslarni bot orqali belgilashingiz mumkin.",
                    reply_markup=_staff_menu_kb(
                        is_working=bool(payload.get('is_working')),
                        is_on_break=bool(payload.get('is_on_break')),
                    ),
                )
                return

    send_message(
        chat_id,
        "❌ Bu telefon raqami tizimda topilmadi. Administratorga murojaat qiling.",
        reply_markup=_phone_request_kb(),
    )


# ---- Owner Handlers ----

def _owner_overview(chat_id: int) -> None:
    today = timezone.localdate()
    current_month = today.strftime('%Y-%m')

    rooms = list(Room.objects.filter(is_active=True).values_list('status', flat=True))
    active_count = Order.objects.filter(status='active').count()
    overtime_count = Order.objects.filter(status='overtime').count()
    booking_today_count = Order.objects.filter(status='booking', start_datatime__date=today).count()
    completed_today_count = Order.objects.filter(status='completed', finished_datatime__date=today).count()

    fin = _compute_today_cashier_summary()
    clients_debt = float(Client.objects.aggregate(total=Sum('debt_amount'))['total'] or 0)

    total_active = StaffMember.objects.filter(status='active').count()
    open_shifts = list(
        StaffShift.objects.filter(check_out_time='').exclude(check_in_time='').prefetch_related('breaks')
    )
    on_break_count = sum(1 for sh in open_shifts if any(not b.end_time for b in sh.breaks.all()))

    month_totals = (
        StaffShift.objects.filter(date__startswith=current_month)
        .values('employee_id')
        .annotate(earned=Sum('earned_amount'), advance=Sum('cash_advance'))
    )
    total_month_debt = sum(
        max(0.0, float(r['advance'] or 0) - float(r['earned'] or 0)) for r in month_totals
    )

    text = (
        f"📊 <b>Sauna holati ({today.isoformat()})</b>\n\n"
        f"🚪 <b>Xonalar:</b> {len(rooms)} ta\n"
        f"  • Bo'sh: <b>{rooms.count('empty')}</b> | Qisman: <b>{rooms.count('in_partial_user')}</b> | Band: <b>{rooms.count('in_full_use')}</b>\n\n"
        f"🔥 <b>Seanslar:</b>\n"
        f"  • Faol: <b>{active_count}</b> | Vaqti o'tgan: <b>{overtime_count}</b>\n"
        f"  • Bugungi bronlar: <b>{booking_today_count}</b> | Yakunlangan: <b>{completed_today_count}</b>\n\n"
        f"💰 <b>Bugungi moliya:</b>\n"
        f"  • Tushum: <b>{_fmt_sum(fin['total_revenue'])} so'm</b>\n"
        f"  • Xarajat: <b>{_fmt_sum(fin['total_expenses'])} so'm</b>\n"
        f"  • Sof foyda: <b>{_fmt_sum(fin['net_profit'])} so'm</b>\n"
        f"  • Mijozlar qarzi (jami): <b>{_fmt_sum(clients_debt)} so'm</b>\n\n"
        f"👥 <b>Xodimlar:</b>\n"
        f"  • Faol: <b>{total_active}</b> | Hozir ishda: <b>{len(open_shifts)}</b> | Tanaffusda: <b>{on_break_count}</b>\n"
        f"  • Oylik avans qarzi: <b>{_fmt_sum(total_month_debt)} so'm</b>"
    )
    send_message(chat_id, text, reply_markup=_owner_menu_kb())


def _owner_sessions(chat_id: int) -> None:
    qs = list(
        Order.objects.filter(status__in=['active', 'overtime'])
        .select_related('room')
        .order_by('end_datatime', 'start_datatime')
    )
    if not qs:
        send_message(chat_id, "Hozirda faol seanslar yo'q.", reply_markup=_owner_menu_kb())
        return

    lines = [f"🔥 <b>Faol seanslar ({len(qs)} ta)</b>\n"]
    for idx, o in enumerate(qs, 1):
        start_str = timezone.localtime(o.start_datatime).strftime('%H:%M') if o.start_datatime else ''
        end_str = timezone.localtime(o.end_datatime).strftime('%H:%M') if o.end_datatime else ''
        final_price = max(0.0, float(o.price or 0) - float(o.discount or 0))
        paid = float(o.payment_amount or 0)
        debt = 0.0 if o.payment_status == 'full_paid' else max(0.0, final_price - paid)
        debt += float(o.extra_debt or 0)
        status_icon = '⏰' if o.status == 'overtime' else '🟢'
        lines.append(
            f"{idx}. {status_icon} <b>{_esc(o.client_name)}</b> ({o.person_count} kishi)\n"
            f"   {_esc(o.room.name if o.room_id else '')} | {start_str} – {end_str}\n"
            f"   Summa: {_fmt_sum(final_price)} | To'landi: {_fmt_sum(paid)}"
            + (f" | Qarz: <b>{_fmt_sum(debt)}</b>" if debt > 0 else '')
        )
    send_message(chat_id, '\n'.join(lines), reply_markup=_owner_menu_kb())


def _owner_bookings(chat_id: int) -> None:
    today = timezone.localdate()
    qs = list(
        Order.objects.filter(status='booking', start_datatime__date=today)
        .select_related('room')
        .order_by('start_datatime')
    )
    if not qs:
        send_message(chat_id, "Bugunga bronlar yo'q.", reply_markup=_owner_menu_kb())
        return

    lines = [f"📅 <b>Bugungi bronlar ({len(qs)} ta)</b>\n"]
    for idx, o in enumerate(qs, 1):
        dt = timezone.localtime(o.start_datatime) if o.start_datatime else None
        bt = dt.strftime('%H:%M') if dt else ''
        lines.append(
            f"{idx}. <b>{_esc(o.client_name)}</b> ({_esc(o.client_phone)})\n"
            f"   {_esc(o.room.name if o.room_id else '')} | {bt} | {o.person_count} kishi | {float(o.duration_hours or 0)} soat"
        )
    send_message(chat_id, '\n'.join(lines), reply_markup=_owner_menu_kb())


def _owner_working_staff(chat_id: int) -> None:
    open_shifts = list(
        StaffShift.objects.filter(check_out_time='')
        .exclude(check_in_time='')
        .prefetch_related('breaks')
    )
    if not open_shifts:
        send_message(chat_id, "Hozircha hech bir xodim ishda emas.", reply_markup=_owner_menu_kb())
        return

    lines = [f"👥 <b>Hozir ishda ({len(open_shifts)} kishi)</b>\n"]
    for idx, sh in enumerate(open_shifts, 1):
        open_brk = next((b for b in sh.breaks.all() if not b.end_time), None)
        if open_brk:
            extra = f"☕ Tanaffusda ({open_brk.start_time} dan" + (f", {_esc(open_brk.reason)}" if open_brk.reason else '') + ')'
        else:
            extra = '🟢 Ishda'
        lines.append(f"{idx}. <b>{_esc(sh.employee_name)}</b> — keldi: <code>{_esc(sh.check_in_time)}</code> | {extra}")
    send_message(chat_id, '\n'.join(lines), reply_markup=_owner_menu_kb())


def _owner_monthly_report(chat_id: int) -> None:
    month = timezone.localdate().strftime('%Y-%m')
    members = list(StaffMember.objects.filter(status='active').order_by('name'))
    if not members:
        send_message(chat_id, "Faol xodimlar topilmadi.", reply_markup=_owner_menu_kb())
        return

    stats = {}
    for row in StaffShift.objects.filter(date__startswith=month).values(
        'employee_id', 'total_work_hours', 'earned_amount', 'cash_advance'
    ):
        acc = stats.setdefault(row['employee_id'], {'days': 0, 'hours': 0.0, 'earned': 0.0, 'advance': 0.0})
        acc['days'] += 1
        acc['hours'] += float(row['total_work_hours'] or 0)
        acc['earned'] += float(row['earned_amount'] or 0)
        acc['advance'] += float(row['cash_advance'] or 0)

    open_map = {}
    for sh in StaffShift.objects.filter(check_out_time='').exclude(check_in_time='').prefetch_related('breaks'):
        open_map[sh.employee_id] = any(not b.end_time for b in sh.breaks.all())

    lines = [f"📋 <b>Oylik hisobot ({month})</b>\n"]
    for m in members:
        st = stats.get(m.id, {'days': 0, 'hours': 0.0, 'earned': 0.0, 'advance': 0.0})
        if m.id in open_map:
            live = '☕' if open_map[m.id] else '🟢'
        else:
            live = '⚪'
        tg = '📲' if m.telegram_id else '—'
        payable = max(0.0, st['earned'] - st['advance'])
        debt = max(0.0, st['advance'] - st['earned'])
        lines.append(
            f"{live} <b>{_esc(m.name)}</b> (TG: {tg})\n"
            f"   Kun: {st['days']} | Soat: {round(st['hours'], 2)} | Ish haqi: {_fmt_sum(st['earned'])}\n"
            f"   Avans: {_fmt_sum(st['advance'])} | Qoldiq: <b>{_fmt_sum(payable)}</b>"
            + (f" | Qarz: <b>{_fmt_sum(debt)}</b>" if debt > 0 else '')
        )
    send_message(chat_id, '\n'.join(lines), reply_markup=_owner_menu_kb())


def _owner_advance_start(chat_id: int, tid: int) -> None:
    members = list(StaffMember.objects.filter(status='active').order_by('name'))
    if not members:
        send_message(chat_id, "Faol xodimlar topilmadi.", reply_markup=_owner_menu_kb())
        return
    _set_state(tid, 'adv:employee', {})
    send_message(chat_id, "💵 Qaysi xodimga avans beryapsiz?", reply_markup=_advance_employees_inline_kb(members))


def _owner_save_advance(owner: User, employee_id: int, amount: float, note: str) -> dict:
    member = StaffMember.objects.get(pk=employee_id)
    today_str = timezone.localdate().isoformat()
    now_time = timezone.localtime(timezone.now()).strftime('%H:%M')
    author_name = f"Boshliq ({owner.username})"
    payroll = StaffPayrollSettings.get_solo()

    with transaction.atomic():
        shift = _get_open_shift(member)
        if not shift:
            shift = StaffShift.objects.filter(employee=member, date=today_str).order_by('-created_at').first()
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

        exp_note = f"{member.name} ga berilgan avans ({today_str})" + (f" — {note}" if note else '')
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

    month_agg = StaffShift.objects.filter(
        employee=member, date__startswith=today_str[:7]
    ).aggregate(earned=Sum('earned_amount'), advance=Sum('cash_advance'))
    m_earned = float(month_agg['earned'] or 0)
    m_advance = float(month_agg['advance'] or 0)
    return {
        'employee_name': member.name,
        'employee_telegram_id': member.telegram_id,
        'date': shift.date,
        'added_amount': amount,
        'shift_total_advance': float(shift.cash_advance or 0),
        'month_payable': max(0.0, m_earned - m_advance),
        'month_debt': max(0.0, m_advance - m_earned),
    }


def _handle_owner_message(chat_id: int, tid: int, owner: User, text: str) -> None:
    state, data = _get_state(tid)

    if text == '❌ Bekor qilish':
        _clear_state(tid)
        send_message(chat_id, "Amal bekor qilindi.", reply_markup=_owner_menu_kb())
        return

    if state == 'adv:amount':
        amount = _parse_amount(text)
        if amount <= 0:
            send_message(chat_id, "Iltimos, 0 dan katta raqam kiriting (masalan: 100000):")
            return
        data['amount'] = amount
        _set_state(tid, 'adv:note', data)
        send_message(
            chat_id,
            "Izoh kiriting (masalan: <i>Naqd berildi</i>) yoki <code>-</code> yuboring:",
            reply_markup=_cancel_kb(),
        )
        return

    if state == 'adv:note':
        raw = text.strip()
        note = '' if raw == '-' else raw
        data['note'] = note
        _set_state(tid, 'adv:confirm', data)
        send_message(
            chat_id,
            f"💵 <b>Avansni tasdiqlang:</b>\n\n"
            f"👤 Xodim: <b>{_esc(data.get('employee_name'))}</b>\n"
            f"💰 Summa: <b>{_fmt_sum(data.get('amount'))} so'm</b>\n"
            f"📝 Izoh: {_esc(note) or '—'}\n\n"
            "<i>Saqlanganda kassa xarajatiga va xodim tabeliga avtomatik yoziladi.</i>",
            reply_markup=_advance_confirm_inline_kb(),
        )
        return

    if text == '📊 Bugungi holat':
        _owner_overview(chat_id)
    elif text == '🔥 Faol seanslar':
        _owner_sessions(chat_id)
    elif text == '📅 Bugungi bronlar':
        _owner_bookings(chat_id)
    elif text == '👥 Ishdagi xodimlar':
        _owner_working_staff(chat_id)
    elif text == '📋 Oylik hisobot':
        _owner_monthly_report(chat_id)
    elif text == '💵 Avans berish':
        _owner_advance_start(chat_id, tid)
    else:
        send_message(chat_id, "Quyidagi menyudan kerakli bo'limni tanlang:", reply_markup=_owner_menu_kb())


# ---- Staff Handlers ----

def _staff_check_in(chat_id: int, member: StaffMember) -> None:
    now = timezone.localtime(timezone.now())
    today_str = now.date().isoformat()
    hhmm = now.strftime('%H:%M')
    payroll = StaffPayrollSettings.get_solo()

    with transaction.atomic():
        open_shift = _get_open_shift(member)
        if open_shift:
            send_message(
                chat_id,
                f"❌ Siz allaqachon ishdasiz ({open_shift.date}, {open_shift.check_in_time}).",
                reply_markup=_staff_menu_kb(True, _get_open_break(open_shift) is not None),
            )
            return

        adv_only = StaffShift.objects.filter(
            employee=member, date=today_str, check_in_time='', check_out_time=''
        ).first()
        if adv_only:
            adv_only.check_in_time = hhmm
            adv_only.recorded_by = f"Bot ({member.name})"
            adv_only.save(update_fields=['check_in_time', 'recorded_by'])
            shift = adv_only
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

    send_message(
        chat_id,
        f"✅ Ishga kelganingiz belgilandi!\n"
        f"📅 Sana: <code>{shift.date}</code>\n"
        f"🕒 Kelgan vaqt: <b>{shift.check_in_time}</b>",
        reply_markup=_staff_menu_kb(True, False),
    )
    _notify_attendance(f"🟢 <b>{_esc(member.name)}</b> ishga keldi ({shift.check_in_time}).")


def _staff_check_out(chat_id: int, member: StaffMember) -> None:
    hhmm = timezone.localtime(timezone.now()).strftime('%H:%M')
    with transaction.atomic():
        shift = _get_open_shift(member)
        if not shift:
            send_message(chat_id, "❌ Hozirda ochiq smena yo'q.", reply_markup=_staff_menu_kb(False, False))
            return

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

    send_message(
        chat_id,
        f"🔴 Ishdan ketganingiz belgilandi!\n"
        f"🕒 Vaqt: <b>{shift.check_in_time} – {shift.check_out_time}</b>\n"
        f"☕ Tanaffus: <b>{float(shift.break_hours or 0)} soat</b>\n"
        f"⏱ Sof ish vaqti: <b>{float(shift.total_work_hours or 0)} soat</b>",
        reply_markup=_staff_menu_kb(False, False),
    )
    _notify_attendance(
        f"🔴 <b>{_esc(member.name)}</b> ishdan ketdi ({shift.check_in_time}–{shift.check_out_time}, "
        f"sof: <b>{float(shift.total_work_hours or 0)} soat</b>)."
    )


def _staff_break_start(chat_id: int, member: StaffMember, reason: str) -> None:
    hhmm = timezone.localtime(timezone.now()).strftime('%H:%M')
    with transaction.atomic():
        shift = _get_open_shift(member)
        if not shift:
            send_message(chat_id, "❌ Avval 'Keldim' tugmasini bosing.", reply_markup=_staff_menu_kb(False, False))
            return
        if _get_open_break(shift):
            send_message(chat_id, "❌ Siz allaqachon tanaffusdasiz.", reply_markup=_staff_menu_kb(True, True))
            return
        brk = StaffBreak.objects.create(shift=shift, start_time=hhmm, end_time='', reason=reason)
        ActionLog.objects.create(
            time_str=hhmm,
            author=f"Bot ({member.name})",
            action=f"BOT: {member.name} ishdan tashqariga chiqdi ({hhmm})" + (f" — {reason}" if reason else ''),
        )

    send_message(
        chat_id,
        f"☕ Tanaffus boshlandi: <b>{brk.start_time}</b>\nSabab: {_esc(brk.reason) or '—'}",
        reply_markup=_staff_menu_kb(True, True),
    )
    _notify_attendance(
        f"☕ <b>{_esc(member.name)}</b> tanaffusga chiqdi ({brk.start_time})"
        + (f" — {_esc(brk.reason)}" if brk.reason else '')
    )


def _staff_break_end(chat_id: int, member: StaffMember) -> None:
    hhmm = timezone.localtime(timezone.now()).strftime('%H:%M')
    with transaction.atomic():
        shift = _get_open_shift(member)
        if not shift:
            send_message(chat_id, "❌ Hozirda ochiq smena yo'q.", reply_markup=_staff_menu_kb(False, False))
            return
        brk = _get_open_break(shift)
        if not brk:
            send_message(chat_id, "❌ Hozirda ochiq tanaffus yo'q.", reply_markup=_staff_menu_kb(True, False))
            return

        _close_break_obj(brk, hhmm)
        _recalculate_shift_from_breaks(shift)
        sync_member_debt([member.id])
        ActionLog.objects.create(
            time_str=hhmm,
            author=f"Bot ({member.name})",
            action=f"BOT: {member.name} ishga qaytdi ({brk.start_time}–{hhmm}, {brk.duration_minutes} daq)",
        )

    send_message(
        chat_id,
        f"▶️ Ishga qaytganingiz belgilandi!\n"
        f"🕒 Tanaffus: <b>{brk.start_time} – {brk.end_time}</b> ({brk.duration_minutes} daq)\n"
        f"Bugungi jami tanaffus: <b>{float(shift.break_hours or 0)} soat</b>",
        reply_markup=_staff_menu_kb(True, False),
    )
    _notify_attendance(
        f"▶️ <b>{_esc(member.name)}</b> ishga qaytdi ({brk.start_time}–{brk.end_time}, "
        f"{brk.duration_minutes} daq)."
    )


def _staff_my_stats(chat_id: int, member: StaffMember) -> None:
    month = timezone.localdate().strftime('%Y-%m')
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
    open_brk = _get_open_break(open_shift)

    if open_brk:
        status_text = f"☕ Tanaffusda ({open_brk.start_time} dan)"
    elif open_shift:
        status_text = f"🟢 Ishda ({open_shift.check_in_time} dan)"
    else:
        status_text = '⚪ Ishda emas'

    text = (
        f"📈 <b>{_esc(member.name)} — {month}</b>\n\n"
        f"Holat: {status_text}\n"
        f"📅 Ishlagan kunlar: <b>{days_worked} kun</b>\n"
        f"⏱ Jami sof soat: <b>{round(float(agg['work_hours'] or 0), 2)} soat</b>\n"
        f"☕ Tanaffuslar: <b>{round(float(agg['break_hours'] or 0), 2)} soat</b>\n"
        f"💵 Olingan avans: <b>{_fmt_sum(agg['cash_advance'])} so'm</b>"
    )
    send_message(
        chat_id,
        text,
        reply_markup=_staff_menu_kb(open_shift is not None, open_brk is not None),
    )


def _handle_staff_message(chat_id: int, tid: int, member: StaffMember, text: str) -> None:
    state, _ = _get_state(tid)

    if text == '❌ Bekor qilish':
        _clear_state(tid)
        open_shift = _get_open_shift(member)
        send_message(
            chat_id,
            "Bekor qilindi.",
            reply_markup=_staff_menu_kb(open_shift is not None, _get_open_break(open_shift) is not None),
        )
        return

    if state == 'break:reason':
        _clear_state(tid)
        reason = '' if text.strip() == '-' else text.strip()
        _staff_break_start(chat_id, member, reason)
        return

    if text == '🟢 Keldim':
        _staff_check_in(chat_id, member)
    elif text == '🔴 Ketdim':
        _staff_check_out(chat_id, member)
    elif text == '☕ Tanaffusga chiqdim':
        _set_state(tid, 'break:reason', {})
        send_message(
            chat_id,
            "Chiqish sababini yozing (masalan: <i>Tushlik</i>, <i>Shaxsiy ish</i>) yoki <code>-</code> yuboring:",
            reply_markup=_cancel_kb(),
        )
    elif text == '▶️ Ishga qaytdim':
        _staff_break_end(chat_id, member)
    elif text == '📈 Mening hisobim':
        _staff_my_stats(chat_id, member)
    else:
        open_shift = _get_open_shift(member)
        send_message(
            chat_id,
            "Quyidagi tugmalardan birini tanlang:",
            reply_markup=_staff_menu_kb(open_shift is not None, _get_open_break(open_shift) is not None),
        )


# ---- Callback Query Handler ----

def _handle_callback_query(cq: dict) -> None:
    cq_id = cq.get('id') or ''
    from_user = cq.get('from') or {}
    tid = from_user.get('id')
    cb_data = cq.get('data') or ''
    msg = cq.get('message') or {}
    chat_id = (msg.get('chat') or {}).get('id')
    msg_id = msg.get('message_id')
    if not tid or not chat_id:
        answer_callback_query(cq_id)
        return

    role, actor = _resolve_actor(int(tid))
    if role != 'owner':
        answer_callback_query(cq_id, "Bu amal faqat boshliq uchun.", show_alert=True)
        return

    if cb_data == 'adv_cancel':
        _clear_state(int(tid))
        if msg_id:
            edit_message_text(chat_id, msg_id, "Avans kiritish bekor qilindi.")
        send_message(chat_id, "Boshliq menyusi:", reply_markup=_owner_menu_kb())
        answer_callback_query(cq_id)
        return

    state, data = _get_state(int(tid))

    if cb_data.startswith('adv_emp:') and state == 'adv:employee':
        try:
            emp_id = int(cb_data.split(':', 1)[1])
        except ValueError:
            answer_callback_query(cq_id, "Xodim topilmadi", show_alert=True)
            return
        member = StaffMember.objects.filter(pk=emp_id, status='active').first()
        if not member:
            answer_callback_query(cq_id, "Xodim topilmadi", show_alert=True)
            return

        _set_state(int(tid), 'adv:amount', {'employee_id': member.id, 'employee_name': member.name})
        if msg_id:
            edit_message_text(chat_id, msg_id, f"👤 Xodim: <b>{_esc(member.name)}</b>")
        send_message(
            chat_id,
            "Summani kiriting (so'mda, masalan: <code>100000</code>):",
            reply_markup=_cancel_kb(),
        )
        answer_callback_query(cq_id)
        return

    if cb_data == 'adv_confirm' and state == 'adv:confirm':
        _clear_state(int(tid))
        try:
            res = _owner_save_advance(
                owner=actor,
                employee_id=int(data['employee_id']),
                amount=float(data['amount']),
                note=str(data.get('note') or ''),
            )
        except Exception as exc:
            logger.exception('Owner advance webhook failed: %s', exc)
            if msg_id:
                edit_message_text(chat_id, msg_id, "❌ Xatolik yuz berdi. Qayta urinib ko'ring.")
            send_message(chat_id, "Boshliq menyusi:", reply_markup=_owner_menu_kb())
            answer_callback_query(cq_id)
            return

        if msg_id:
            edit_message_text(
                chat_id,
                msg_id,
                f"✅ <b>Avans saqlandi!</b>\n\n"
                f"👤 {_esc(res['employee_name'])}\n"
                f"➕ Qo'shildi: <b>{_fmt_sum(res['added_amount'])} so'm</b>\n"
                f"📅 Bugungi jami avans: <b>{_fmt_sum(res['shift_total_advance'])} so'm</b>\n"
                f"📊 Oylik qoldiq: <b>{_fmt_sum(res['month_payable'])} so'm</b>\n"
                f"⚠️ Oylik qarz: <b>{_fmt_sum(res['month_debt'])} so'm</b>",
            )
        send_message(chat_id, "Boshliq menyusi:", reply_markup=_owner_menu_kb())

        emp_tid = res.get('employee_telegram_id')
        if emp_tid:
            send_message(
                int(emp_tid),
                f"💵 Sizga <b>{_fmt_sum(res['added_amount'])} so'm</b> avans yozildi ({res['date']}).",
            )
        answer_callback_query(cq_id)
        return

    answer_callback_query(cq_id)


# ---- Main Dispatch ----

def process_telegram_update(update: dict) -> None:
    if 'callback_query' in update and update['callback_query']:
        _handle_callback_query(update['callback_query'])
        return

    message = update.get('message')
    if not message:
        return

    chat = message.get('chat') or {}
    chat_type = chat.get('type') or ''
    if chat_type in ('group', 'supergroup'):
        _handle_group_message(message)
        return

    if chat_type != 'private':
        return

    chat_id = chat.get('id')
    from_user = message.get('from') or {}
    tid = from_user.get('id')
    if not chat_id or not tid:
        return
    tid = int(tid)

    if message.get('contact'):
        _handle_contact(chat_id, tid, from_user.get('username') or '', message['contact'])
        return

    text = (message.get('text') or '').strip()
    if not text:
        return

    if _extract_command(text) == '/start':
        _handle_start(chat_id, tid)
        return

    role, actor = _resolve_actor(tid)
    if role == 'owner':
        _handle_owner_message(chat_id, tid, actor, text)
    elif role == 'staff':
        _handle_staff_message(chat_id, tid, actor, text)
    else:
        send_message(
            chat_id,
            "👋 Kirish uchun telefon raqamingizni yuboring:",
            reply_markup=_phone_request_kb(),
        )


class BotWebhookView(APIView):
    """Telegram Bot Webhook receiver hosted directly inside Django/Gunicorn."""

    authentication_classes = []
    permission_classes = []

    def post(self, request):
        expected = (getattr(settings, 'BOT_WEBHOOK_SECRET', '') or '').strip()
        if not expected:
            return Response({'ok': False, 'detail': 'BOT_WEBHOOK_SECRET is not configured'}, status=status.HTTP_403_FORBIDDEN)

        provided = (request.headers.get('X-Telegram-Bot-Api-Secret-Token') or '').strip()
        if not provided or not hmac.compare_digest(expected, provided):
            return Response({'ok': False}, status=status.HTTP_403_FORBIDDEN)

        update = request.data if isinstance(request.data, dict) else {}
        update_id = update.get('update_id')
        if update_id is not None:
            try:
                BotProcessedUpdate.objects.create(update_id=int(update_id))
            except IntegrityError:
                return Response({'ok': True, 'duplicate': True}, status=status.HTTP_200_OK)
            except (TypeError, ValueError):
                pass

        try:
            process_telegram_update(update)
        except Exception as exc:
            logger.exception('Telegram webhook processing error: %s', exc)

        return Response({'ok': True}, status=status.HTTP_200_OK)
