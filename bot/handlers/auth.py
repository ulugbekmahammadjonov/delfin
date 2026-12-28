from aiogram import F, Router
from aiogram.filters import CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.types import Message

from api_client import BotApiError, api
from keyboards import owner_menu_kb, phone_request_kb, staff_menu_kb

router = Router()
router.message.filter(F.chat.type == 'private')


@router.message(CommandStart())
async def cmd_start(message: Message, state: FSMContext) -> None:
    await state.clear()
    tid = message.from_user.id
    try:
        me = await api.get_me(tid)
    except BotApiError as exc:
        if exc.status_code == 404:
            await message.answer(
                "👋 <b>Delfin Sauna</b> tizimiga xush kelibsiz!\n\n"
                "Kirish uchun pastdagi tugma orqali telefon raqamingizni yuboring:",
                reply_markup=phone_request_kb(),
                parse_mode='HTML',
            )
            return
        await message.answer(f"⚠️ Xatolik: {exc.message}")
        return

    if me.get('role') == 'owner':
        await message.answer(
            f"👋 Assalomu alaykum, <b>{me['name']}</b>!\n"
            "Boshliq boshqaruv menyusi tayyor.",
            reply_markup=owner_menu_kb(),
            parse_mode='HTML',
        )
    else:
        await message.answer(
            f"👋 Assalomu alaykum, <b>{me['name']}</b>!\n"
            "Xodim menyusi tayyor.",
            reply_markup=staff_menu_kb(
                is_working=bool(me.get('is_working')),
                is_on_break=bool(me.get('is_on_break')),
            ),
            parse_mode='HTML',
        )


@router.message(F.contact)
async def handle_contact(message: Message, state: FSMContext) -> None:
    await state.clear()
    contact = message.contact
    if not contact or not contact.phone_number:
        await message.answer("Telefon raqami olinmadi. Qayta urinib ko'ring.", reply_markup=phone_request_kb())
        return
    if contact.user_id and contact.user_id != message.from_user.id:
        await message.answer(
            "⚠️ Iltimos, o'zingizning telefon raqamingizni yuboring.",
            reply_markup=phone_request_kb(),
        )
        return

    try:
        me = await api.link_phone(
            telegram_id=message.from_user.id,
            username=message.from_user.username or '',
            phone=contact.phone_number,
        )
    except BotApiError as exc:
        await message.answer(f"❌ {exc.message}", reply_markup=phone_request_kb())
        return

    if me.get('role') == 'owner':
        await message.answer(
            f"✅ Muvaffaqiyatli ulandingiz, <b>{me['name']}</b>!\n"
            "Endi sauna holatini kuzatishingiz va xodimlarga avans kiritishingiz mumkin.",
            reply_markup=owner_menu_kb(),
            parse_mode='HTML',
        )
    else:
        await message.answer(
            f"✅ Muvaffaqiyatli ulandingiz, <b>{me['name']}</b>!\n"
            "Endi ishga kelish/ketish va tanaffuslarni bot orqali belgilashingiz mumkin.",
            reply_markup=staff_menu_kb(
                is_working=bool(me.get('is_working')),
                is_on_break=bool(me.get('is_on_break')),
            ),
            parse_mode='HTML',
        )
