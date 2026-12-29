import html
import json
import logging
import threading
import urllib.request
from django.conf import settings
from settings_app.models import StaffPayrollSettings

logger = logging.getLogger(__name__)


def _post_telegram_message(token: str, chat_id: int, message_thread_id: int | None, text: str) -> None:
    url = f'https://api.telegram.org/bot{token}/sendMessage'
    payload = {
        'chat_id': int(chat_id),
        'text': text,
        'parse_mode': 'HTML',
    }
    if message_thread_id:
        payload['message_thread_id'] = int(message_thread_id)

    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            resp.read()
    except Exception as exc:
        logger.warning('Telegram group notification failed: %s', exc)


def send_attendance_group_notification(text: str) -> bool:
    """Send attendance message ONLY to the bound Telegram forum group topic in a background thread."""
    token = (getattr(settings, 'BOT_TOKEN', '') or '').strip()
    if not token or not text:
        return False

    payroll = StaffPayrollSettings.get_solo()
    chat_id = payroll.telegram_group_chat_id
    if not chat_id:
        return False

    thread_id = payroll.telegram_attendance_thread_id
    t = threading.Thread(
        target=_post_telegram_message,
        args=(token, int(chat_id), thread_id, text),
        daemon=True,
    )
    t.start()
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
