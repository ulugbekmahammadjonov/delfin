import re
from aiogram import Bot, F, Router
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, Message

from api_client import BotApiError, api
from keyboards import (
    advance_confirm_inline_kb,
    advance_employees_inline_kb,
    cancel_kb,
    fmt_sum,
    owner_menu_kb,
)

router = Router()
router.message.filter(F.chat.type == 'private')


class AdvanceForm(StatesGroup):
    choosing_employee = State()
    entering_amount = State()
    entering_note = State()
    confirming = State()


def _parse_amount(text: str) -> int:
    digits = re.sub(r'\D', '', text or '')
    return int(digits) if digits else 0


@router.message(F.text == '❌ Bekor qilish')
async def cancel_any(message: Message, state: FSMContext) -> None:
    cur = await state.get_state()
    if cur is None:
        return
    await state.clear()
    await message.answer("Amal bekor qilindi.", reply_markup=owner_menu_kb())


@router.message(F.text == '📊 Bugungi holat')
async def owner_overview(message: Message) -> None:
    try:
        data = await api.owner_overview(message.from_user.id)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}")
        return

    rooms = data['rooms']
    ses = data['sessions']
    fin = data['finance']
    st = data['staff']

    text = (
        f"📊 <b>Sauna holati ({data['date']})</b>\n\n"
        f"🚪 <b>Xonalar:</b> {rooms['total']} ta\n"
        f"  • Bo'sh: <b>{rooms['empty']}</b> | Qisman: <b>{rooms['partial']}</b> | Band: <b>{rooms['full']}</b>\n\n"
        f"🔥 <b>Seanslar:</b>\n"
        f"  • Faol: <b>{ses['active_count']}</b> | Vaqti o'tgan: <b>{ses['overtime_count']}</b>\n"
        f"  • Bugungi bronlar: <b>{ses['booking_today_count']}</b> | Yakunlangan: <b>{ses['completed_today_count']}</b>\n\n"
        f"💰 <b>Bugungi moliya:</b>\n"
        f"  • Tushum: <b>{fmt_sum(fin['total_revenue'])} so'm</b>\n"
        f"  • Xarajat: <b>{fmt_sum(fin['total_expenses'])} so'm</b>\n"
        f"  • Sof foyda: <b>{fmt_sum(fin['net_profit'])} so'm</b>\n"
        f"  • Mijozlar qarzi (jami): <b>{fmt_sum(data['clients_total_debt'])} so'm</b>\n\n"
        f"👥 <b>Xodimlar:</b>\n"
        f"  • Faol: <b>{st['total_active']}</b> | Hozir ishda: <b>{st['working_now']}</b> | Tanaffusda: <b>{st['on_break_now']}</b>\n"
        f"  • Oylik avans qarzi: <b>{fmt_sum(st['total_month_debt'])} so'm</b>"
    )
    await message.answer(text, reply_markup=owner_menu_kb(), parse_mode='HTML')


@router.message(F.text == '🔥 Faol seanslar')
async def owner_sessions(message: Message) -> None:
    try:
        items = await api.owner_sessions(message.from_user.id)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}")
        return

    if not items:
        await message.answer("Hozirda faol seanslar yo'q.", reply_markup=owner_menu_kb())
        return

    lines = [f"🔥 <b>Faol seanslar ({len(items)} ta)</b>\n"]
    for idx, o in enumerate(items, 1):
        status_icon = '⏰' if o['status'] == 'overtime' else '🟢'
        lines.append(
            f"{idx}. {status_icon} <b>{o['client_name']}</b> ({o['person_count']} kishi)\n"
            f"   {o['room_name']} | {o['start_time']} – {o['end_time']}\n"
            f"   Summa: {fmt_sum(o['total_amount'])} | To'landi: {fmt_sum(o['paid_amount'])}"
            + (f" | Qarz: <b>{fmt_sum(o['debt_amount'])}</b>" if o['debt_amount'] > 0 else '')
        )
    await message.answer('\n'.join(lines), reply_markup=owner_menu_kb(), parse_mode='HTML')


@router.message(F.text == '📅 Bugungi bronlar')
async def owner_bookings(message: Message) -> None:
    try:
        items = await api.owner_bookings(message.from_user.id)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}")
        return

    if not items:
        await message.answer("Bugunga bronlar yo'q.", reply_markup=owner_menu_kb())
        return

    lines = [f"📅 <b>Bugungi bronlar ({len(items)} ta)</b>\n"]
    for idx, o in enumerate(items, 1):
        lines.append(
            f"{idx}. <b>{o['client_name']}</b> ({o['client_phone']})\n"
            f"   {o['room_name']} | {o['booking_time']} | {o['person_count']} kishi | {o['duration_hours']} soat"
        )
    await message.answer('\n'.join(lines), reply_markup=owner_menu_kb(), parse_mode='HTML')


@router.message(F.text == '👥 Ishdagi xodimlar')
async def owner_working_staff(message: Message) -> None:
    try:
        data = await api.owner_overview(message.from_user.id)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}")
        return

    working = data.get('working_staff_list') or []
    if not working:
        await message.answer("Hozircha hech bir xodim ishda emas.", reply_markup=owner_menu_kb())
        return

    lines = [f"👥 <b>Hozir ishda ({len(working)} kishi)</b>\n"]
    for idx, w in enumerate(working, 1):
        if w['on_break']:
            extra = f"☕ Tanaffusda ({w['break_since']} dan" + (f", {w['break_reason']}" if w['break_reason'] else '') + ')'
        else:
            extra = '🟢 Ishda'
        lines.append(f"{idx}. <b>{w['name']}</b> — keldi: <code>{w['check_in_time']}</code> | {extra}")
    await message.answer('\n'.join(lines), reply_markup=owner_menu_kb(), parse_mode='HTML')


@router.message(F.text == '📋 Oylik hisobot')
async def owner_monthly_report(message: Message) -> None:
    try:
        items = await api.owner_staff(message.from_user.id)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}")
        return

    if not items:
        await message.answer("Faol xodimlar topilmadi.", reply_markup=owner_menu_kb())
        return

    month = items[0]['month']
    lines = [f"📋 <b>Oylik hisobot ({month})</b>\n"]
    for m in items:
        live = '🟢' if m['is_working'] and not m['is_on_break'] else ('☕' if m['is_on_break'] else '⚪')
        tg = '📲' if m['telegram_linked'] else '—'
        lines.append(
            f"{live} <b>{m['name']}</b> (TG: {tg})\n"
            f"   Kun: {m['days']} | Soat: {m['work_hours']} | Ish haqi: {fmt_sum(m['earned_amount'])}\n"
            f"   Avans: {fmt_sum(m['cash_advance'])} | Qoldiq: <b>{fmt_sum(m['payable_amount'])}</b>"
            + (f" | Qarz: <b>{fmt_sum(m['month_debt_amount'])}</b>" if m['month_debt_amount'] > 0 else '')
        )
    await message.answer('\n'.join(lines), reply_markup=owner_menu_kb(), parse_mode='HTML')


# ---- Direct Advance Entry by Owner (no approval flow) ----

@router.message(F.text == '💵 Avans berish')
async def owner_advance_start(message: Message, state: FSMContext) -> None:
    try:
        members = await api.owner_staff(message.from_user.id)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}")
        return

    if not members:
        await message.answer("Faol xodimlar topilmadi.", reply_markup=owner_menu_kb())
        return

    await state.clear()
    await state.set_state(AdvanceForm.choosing_employee)
    await state.update_data(members={str(m['id']): m['name'] for m in members})
    await message.answer(
        "💵 Qaysi xodimga avans beryapsiz?",
        reply_markup=advance_employees_inline_kb(members),
    )


@router.callback_query(F.data == 'adv_cancel')
async def owner_advance_cancel(call: CallbackQuery, state: FSMContext) -> None:
    await state.clear()
    await call.message.edit_text("Avans kiritish bekor qilindi.")
    await call.message.answer("Boshliq menyusi:", reply_markup=owner_menu_kb())
    await call.answer()


@router.callback_query(AdvanceForm.choosing_employee, F.data.startswith('adv_emp:'))
async def owner_advance_pick_employee(call: CallbackQuery, state: FSMContext) -> None:
    emp_id = call.data.split(':', 1)[1]
    data = await state.get_data()
    emp_name = (data.get('members') or {}).get(emp_id)
    if not emp_name:
        await call.answer("Xodim topilmadi", show_alert=True)
        return

    await state.update_data(employee_id=int(emp_id), employee_name=emp_name)
    await state.set_state(AdvanceForm.entering_amount)
    await call.message.edit_text(f"👤 Xodim: <b>{emp_name}</b>", parse_mode='HTML')
    await call.message.answer(
        "Summani kiriting (so'mda, masalan: <code>100000</code>):",
        reply_markup=cancel_kb(),
        parse_mode='HTML',
    )
    await call.answer()


@router.message(AdvanceForm.entering_amount)
async def owner_advance_amount(message: Message, state: FSMContext) -> None:
    amount = _parse_amount(message.text or '')
    if amount <= 0:
        await message.answer("Iltimos, 0 dan katta raqam kiriting (masalan: 100000):")
        return

    await state.update_data(amount=amount)
    await state.set_state(AdvanceForm.entering_note)
    await message.answer(
        "Izoh kiriting (masalan: <i>Naqd berildi</i>) yoki <code>-</code> yuboring:",
        reply_markup=cancel_kb(),
        parse_mode='HTML',
    )


@router.message(AdvanceForm.entering_note)
async def owner_advance_note(message: Message, state: FSMContext) -> None:
    raw = (message.text or '').strip()
    note = '' if raw == '-' else raw
    await state.update_data(note=note)
    data = await state.get_data()
    await state.set_state(AdvanceForm.confirming)

    await message.answer(
        f"💵 <b>Avansni tasdiqlang:</b>\n\n"
        f"👤 Xodim: <b>{data['employee_name']}</b>\n"
        f"💰 Summa: <b>{fmt_sum(data['amount'])} so'm</b>\n"
        f"📝 Izoh: {note or '—'}\n\n"
        "<i>Saqlanganda kassa xarajatiga va xodim tabeliga avtomatik yoziladi.</i>",
        reply_markup=advance_confirm_inline_kb(),
        parse_mode='HTML',
    )


@router.callback_query(AdvanceForm.confirming, F.data == 'adv_confirm')
async def owner_advance_confirm(call: CallbackQuery, state: FSMContext, bot: Bot) -> None:
    data = await state.get_data()
    await state.clear()

    try:
        res = await api.owner_give_advance(
            telegram_id=call.from_user.id,
            employee_id=int(data['employee_id']),
            amount=float(data['amount']),
            note=data.get('note', ''),
            sync_to_cashier=True,
        )
    except BotApiError as exc:
        await call.message.edit_text(f"❌ Xatolik: {exc.message}")
        await call.message.answer("Boshliq menyusi:", reply_markup=owner_menu_kb())
        await call.answer()
        return

    await call.message.edit_text(
        f"✅ <b>Avans saqlandi!</b>\n\n"
        f"👤 {res['employee_name']}\n"
        f"➕ Qo'shildi: <b>{fmt_sum(res['added_amount'])} so'm</b>\n"
        f"📅 Bugungi jami avans: <b>{fmt_sum(res['shift_total_advance'])} so'm</b>\n"
        f"📊 Oylik qoldiq: <b>{fmt_sum(res['month_payable'])} so'm</b>\n"
        f"⚠️ Oylik qarz: <b>{fmt_sum(res['month_debt'])} so'm</b>",
        parse_mode='HTML',
    )
    await call.message.answer("Boshliq menyusi:", reply_markup=owner_menu_kb())

    # Notify employee if linked (do not expose salary/debt to employee)
    emp_tid = res.get('employee_telegram_id')
    if emp_tid:
        try:
            await bot.send_message(
                emp_tid,
                f"💵 Sizga <b>{fmt_sum(res['added_amount'])} so'm</b> avans yozildi ({res['date']}).",
                parse_mode='HTML',
            )
        except Exception:
            pass
    await call.answer()
