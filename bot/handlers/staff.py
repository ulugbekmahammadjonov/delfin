from aiogram import Bot, F, Router
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message

from api_client import BotApiError, api
from keyboards import cancel_kb, fmt_sum, staff_menu_kb

router = Router()
router.message.filter(F.chat.type == 'private')


class BreakForm(StatesGroup):
    entering_reason = State()


async def _notify_attendance(bot: Bot, res: dict, text: str) -> None:
    for oid in res.get('owner_telegram_ids') or []:
        try:
            await bot.send_message(oid, text, parse_mode='HTML')
        except Exception:
            pass

    topic = res.get('attendance_topic')
    if topic and topic.get('chat_id'):
        kwargs = {'parse_mode': 'HTML'}
        if topic.get('message_thread_id'):
            kwargs['message_thread_id'] = int(topic['message_thread_id'])
        try:
            await bot.send_message(int(topic['chat_id']), text, **kwargs)
        except Exception:
            pass


@router.message(F.text == '🟢 Keldim')
async def staff_check_in(message: Message, bot: Bot) -> None:
    try:
        res = await api.staff_check_in(message.from_user.id)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}")
        return

    await message.answer(
        f"✅ Ishga kelganingiz belgilandi!\n"
        f"📅 Sana: <code>{res['date']}</code>\n"
        f"🕒 Kelgan vaqt: <b>{res['check_in_time']}</b>",
        reply_markup=staff_menu_kb(is_working=True, is_on_break=False),
        parse_mode='HTML',
    )
    await _notify_attendance(
        bot,
        res,
        f"🟢 <b>{res['employee_name']}</b> ishga keldi ({res['check_in_time']}).",
    )


@router.message(F.text == '🔴 Ketdim')
async def staff_check_out(message: Message, bot: Bot) -> None:
    try:
        res = await api.staff_check_out(message.from_user.id)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}")
        return

    await message.answer(
        f"🔴 Ishdan ketganingiz belgilandi!\n"
        f"🕒 Vaqt: <b>{res['check_in_time']} – {res['check_out_time']}</b>\n"
        f"☕ Tanaffus: <b>{res['break_hours']} soat</b>\n"
        f"⏱ Sof ish vaqti: <b>{res['total_work_hours']} soat</b>",
        reply_markup=staff_menu_kb(is_working=False, is_on_break=False),
        parse_mode='HTML',
    )
    await _notify_attendance(
        bot,
        res,
        f"🔴 <b>{res['employee_name']}</b> ishdan ketdi ({res['check_in_time']}–{res['check_out_time']}, "
        f"sof: <b>{res['total_work_hours']} soat</b>).",
    )


@router.message(F.text == '☕ Tanaffusga chiqdim')
async def staff_break_start_ask(message: Message, state: FSMContext) -> None:
    await state.set_state(BreakForm.entering_reason)
    await message.answer(
        "Chiqish sababini yozing (masalan: <i>Tushlik</i>, <i>Shaxsiy ish</i>) yoki <code>-</code> yuboring:",
        reply_markup=cancel_kb(),
        parse_mode='HTML',
    )


@router.message(BreakForm.entering_reason)
async def staff_break_start_submit(message: Message, state: FSMContext, bot: Bot) -> None:
    raw = (message.text or '').strip()
    if raw == '❌ Bekor qilish':
        await state.clear()
        await message.answer("Bekor qilindi.", reply_markup=staff_menu_kb(is_working=True, is_on_break=False))
        return

    reason = '' if raw == '-' else raw
    await state.clear()
    try:
        res = await api.staff_break_start(message.from_user.id, reason=reason)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}", reply_markup=staff_menu_kb(is_working=True, is_on_break=False))
        return

    await message.answer(
        f"☕ Tanaffus boshlandi: <b>{res['start_time']}</b>\n"
        f"Sabab: {res['reason'] or '—'}",
        reply_markup=staff_menu_kb(is_working=True, is_on_break=True),
        parse_mode='HTML',
    )
    await _notify_attendance(
        bot,
        res,
        f"☕ <b>{res['employee_name']}</b> tanaffusga chiqdi ({res['start_time']})"
        + (f" — {res['reason']}" if res['reason'] else ''),
    )


@router.message(F.text == '▶️ Ishga qaytdim')
async def staff_break_end(message: Message, bot: Bot) -> None:
    try:
        res = await api.staff_break_end(message.from_user.id)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}")
        return

    await message.answer(
        f"▶️ Ishga qaytganingiz belgilandi!\n"
        f"🕒 Tanaffus: <b>{res['start_time']} – {res['end_time']}</b> ({res['duration_minutes']} daq)\n"
        f"Bugungi jami tanaffus: <b>{res['total_break_hours']} soat</b>",
        reply_markup=staff_menu_kb(is_working=True, is_on_break=False),
        parse_mode='HTML',
    )
    await _notify_attendance(
        bot,
        res,
        f"▶️ <b>{res['employee_name']}</b> ishga qaytdi ({res['start_time']}–{res['end_time']}, "
        f"{res['duration_minutes']} daq).",
    )


@router.message(F.text == '📈 Mening hisobim')
async def staff_my_stats(message: Message) -> None:
    try:
        data = await api.staff_my_stats(message.from_user.id)
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}")
        return

    if data['is_on_break']:
        status_text = f"☕ Tanaffusda ({data['open_break_start']} dan)"
    elif data['is_working']:
        status_text = f"🟢 Ishda ({data['today_check_in']} dan)"
    else:
        status_text = '⚪ Ishda emas'

    text = (
        f"📈 <b>{data['employee_name']} — {data['month']}</b>\n\n"
        f"Holat: {status_text}\n"
        f"📅 Ishlagan kunlar: <b>{data['days_worked']} kun</b>\n"
        f"⏱ Jami sof soat: <b>{data['work_hours']} soat</b>\n"
        f"☕ Tanaffuslar: <b>{data['break_hours']} soat</b>\n"
        f"💵 Olingan avans: <b>{fmt_sum(data['cash_advance'])} so'm</b>"
    )
    await message.answer(
        text,
        reply_markup=staff_menu_kb(
            is_working=bool(data['is_working']),
            is_on_break=bool(data['is_on_break']),
        ),
        parse_mode='HTML',
    )
