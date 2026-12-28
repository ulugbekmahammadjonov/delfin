from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    ReplyKeyboardMarkup,
)


def fmt_sum(val: float | int) -> str:
    return f"{int(round(val or 0)):,}".replace(',', ' ')


def phone_request_kb() -> ReplyKeyboardMarkup:
    return ReplyKeyboardMarkup(
        keyboard=[[KeyboardButton(text='📱 Telefon raqamni yuborish', request_contact=True)]],
        resize_keyboard=True,
        one_time_keyboard=True,
    )


def cancel_kb() -> ReplyKeyboardMarkup:
    return ReplyKeyboardMarkup(
        keyboard=[[KeyboardButton(text='❌ Bekor qilish')]],
        resize_keyboard=True,
    )


def owner_menu_kb() -> ReplyKeyboardMarkup:
    return ReplyKeyboardMarkup(
        keyboard=[
            [KeyboardButton(text='📊 Bugungi holat'), KeyboardButton(text='🔥 Faol seanslar')],
            [KeyboardButton(text='📅 Bugungi bronlar'), KeyboardButton(text='👥 Ishdagi xodimlar')],
            [KeyboardButton(text='📋 Oylik hisobot'), KeyboardButton(text='💵 Avans berish')],
        ],
        resize_keyboard=True,
    )


def staff_menu_kb(is_working: bool, is_on_break: bool) -> ReplyKeyboardMarkup:
    if not is_working:
        rows = [
            [KeyboardButton(text='🟢 Keldim')],
            [KeyboardButton(text='📈 Mening hisobim')],
        ]
    elif is_on_break:
        rows = [
            [KeyboardButton(text='▶️ Ishga qaytdim')],
            [KeyboardButton(text='🔴 Ketdim')],
            [KeyboardButton(text='📈 Mening hisobim')],
        ]
    else:
        rows = [
            [KeyboardButton(text='☕ Tanaffusga chiqdim'), KeyboardButton(text='🔴 Ketdim')],
            [KeyboardButton(text='📈 Mening hisobim')],
        ]
    return ReplyKeyboardMarkup(keyboard=rows, resize_keyboard=True)


def advance_employees_inline_kb(members: list[dict]) -> InlineKeyboardMarkup:
    buttons = []
    for m in members:
        buttons.append(
            [InlineKeyboardButton(text=f"👤 {m['name']}", callback_data=f"adv_emp:{m['id']}")]
        )
    buttons.append([InlineKeyboardButton(text='❌ Bekor qilish', callback_data='adv_cancel')])
    return InlineKeyboardMarkup(inline_keyboard=buttons)


def advance_confirm_inline_kb() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text='✅ Tasdiqlash', callback_data='adv_confirm'),
                InlineKeyboardButton(text='❌ Bekor qilish', callback_data='adv_cancel'),
            ]
        ]
    )
