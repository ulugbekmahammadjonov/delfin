import html
import json
import logging
import threading
import urllib.error
import urllib.request
from django.conf import settings
from settings_app.models import StaffPayrollSettings

logger = logging.getLogger(__name__)


def call_telegram(method: str, payload: dict, timeout: int = 8) -> dict | None:
    token = (getattr(settings, 'BOT_TOKEN', '') or '').strip()
    if not token:
        logger.warning('Telegram call skipped (%s): BOT_TOKEN is empty', method)
        return None

    url = f'https://api.telegram.org/bot{token}/{method}'
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode('utf-8'))
    except urllib.error.HTTPError as exc:
        body = ''
        try:
            body = exc.read().decode('utf-8', errors='replace')
        except Exception:
            pass
        logger.warning('Telegram %s HTTP %s: %s', method, exc.code, body[:300])
        return None
    except Exception as exc:
        logger.warning('Telegram %s failed: %s', method, exc)
        return None


def send_message(
    chat_id: int,
    text: str,
    reply_markup: dict | None = None,
    message_thread_id: int | None = None,
    reply_to_message_id: int | None = None,
    parse_mode: str = 'HTML',
) -> dict | None:
    payload: dict = {
        'chat_id': int(chat_id),
        'text': text,
        'parse_mode': parse_mode,
    }
    if reply_markup is not None:
        payload['reply_markup'] = reply_markup
    if message_thread_id:
        payload['message_thread_id'] = int(message_thread_id)
    if reply_to_message_id:
        payload['reply_to_message_id'] = int(reply_to_message_id)
    return call_telegram('sendMessage', payload)


def edit_message_text(
    chat_id: int,
    message_id: int,
    text: str,
    reply_markup: dict | None = None,
    parse_mode: str = 'HTML',
) -> dict | None:
    payload: dict = {
        'chat_id': int(chat_id),
        'message_id': int(message_id),
        'text': text,
        'parse_mode': parse_mode,
    }
    if reply_markup is not None:
        payload['reply_markup'] = reply_markup
    return call_telegram('editMessageText', payload)


def answer_callback_query(
    callback_query_id: str,
    text: str = '',
    show_alert: bool = False,
) -> dict | None:
    payload: dict = {'callback_query_id': callback_query_id}
    if text:
        payload['text'] = text
    if show_alert:
        payload['show_alert'] = True
    return call_telegram('answerCallbackQuery', payload)


def send_message_async(
    chat_id: int,
    text: str,
    reply_markup: dict | None = None,
    message_thread_id: int | None = None,
) -> None:
    threading.Thread(
        target=send_message,
        kwargs={
            'chat_id': chat_id,
            'text': text,
            'reply_markup': reply_markup,
            'message_thread_id': message_thread_id,
        },
        daemon=True,
    ).start()


def send_attendance_group_notification(text: str) -> bool:
    """Send attendance message ONLY to the bound Telegram forum group topic in a background thread."""
    token = (getattr(settings, 'BOT_TOKEN', '') or '').strip()
    if not token or not text:
        return False

    payroll = StaffPayrollSettings.get_solo()
    chat_id = payroll.telegram_group_chat_id
    if not chat_id:
        return False

    send_message_async(
        chat_id=int(chat_id),
        text=text,
        message_thread_id=payroll.telegram_attendance_thread_id,
    )
    return True


def format_web_shift_created_message(shift) -> str | None:
    name = html.escape(str(shift.employee_name or ''))
    check_in = (shift.check_in_time or '').strip()
    check_out = (shift.check_out_time or '').strip()
    if not check_in:
        return None

    if check_out:
        brk = float(shift.break_hours or 0)
        brk_line = f"\n☕ Tanaffus: <b>{brk} soat</b>" if brk > 0 else ''
        return (
            f"🟢🔴 <b>{name}</b> ({html.escape(str(shift.date))})\n"
            f"🕒 Keldi: <b>{html.escape(check_in)}</b> | Ketdi: <b>{html.escape(check_out)}</b>\n"
            f"⏱ Sof ish vaqti: <b>{float(shift.total_work_hours or 0)} soat</b>"
            f"{brk_line}"
        )

    return f"🟢 <b>{name}</b> ishga keldi (<b>{html.escape(check_in)}</b>, {html.escape(str(shift.date))})."


def format_web_shift_updated_message(
    shift,
    old_check_in: str,
    old_check_out: str,
    old_break_hours: float,
    old_break_reason: str,
) -> str | None:
    name = html.escape(str(shift.employee_name or ''))
    new_in = (shift.check_in_time or '').strip()
    new_out = (shift.check_out_time or '').strip()
    new_brk = float(shift.break_hours or 0)
    new_brk_reason = (shift.break_reason or '').strip()

    if not old_check_out and new_out:
        brk_line = f"\n☕ Tanaffus: <b>{new_brk} soat</b>" if new_brk > 0 else ''
        return (
            f"🔴 <b>{name}</b> ishdan ketdi ({html.escape(new_in)}–{html.escape(new_out)}, "
            f"sof: <b>{float(shift.total_work_hours or 0)} soat</b>)."
            f"{brk_line}"
        )

    if not old_check_in and new_in:
        return f"🟢 <b>{name}</b> ishga keldi (<b>{html.escape(new_in)}</b>, {html.escape(str(shift.date))})."

    if new_brk > 0 and (new_brk != float(old_break_hours or 0) or new_brk_reason != (old_break_reason or '').strip()):
        reason_part = f" — {html.escape(new_brk_reason)}" if new_brk_reason else ''
        return f"☕ <b>{name}</b> tanaffus: <b>{new_brk} soat</b>{reason_part}"

    return None
