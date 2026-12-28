from aiogram import F, Router
from aiogram.filters import Command
from aiogram.types import Message

from api_client import BotApiError, api

router = Router()
router.message.filter(F.chat.type.in_({'group', 'supergroup'}))


@router.message(Command('bind_davomat'))
async def cmd_bind_davomat(message: Message) -> None:
    try:
        res = await api.owner_bind_attendance_topic(
            telegram_id=message.from_user.id,
            chat_id=message.chat.id,
            message_thread_id=message.message_thread_id,
        )
    except BotApiError as exc:
        await message.reply(f"❌ {exc.message}")
        return

    thread_info = (
        f"mavzu ID: <code>{res['message_thread_id']}</code>"
        if res.get('message_thread_id')
        else 'General (asosiy mavzu)'
    )
    await message.reply(
        "✅ <b>Davomat mavzusi ulandi!</b>\n\n"
        f"Guruh: <b>{message.chat.title}</b> ({thread_info})\n"
        "Endi xodimlar <i>Keldim / Ketdim / Tanaffus</i> bosganda shu mavzuga avtomatik xabar keladi.",
        parse_mode='HTML',
    )


@router.message(Command('unbind_davomat'))
async def cmd_unbind_davomat(message: Message) -> None:
    try:
        await api.owner_unbind_attendance_topic(telegram_id=message.from_user.id)
    except BotApiError as exc:
        await message.reply(f"❌ {exc.message}")
        return

    await message.reply("✅ Davomat xabarlarini guruh mavzusiga yuborish to'xtatildi.")
