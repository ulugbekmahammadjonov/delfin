from typing import Any
import httpx
from config import API_BASE_URL, BOT_API_SECRET


class BotApiError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class DelfinBotClient:
    def __init__(self) -> None:
        self._client = httpx.AsyncClient(
            base_url=API_BASE_URL,
            timeout=20.0,
            headers={'X-Bot-Secret': BOT_API_SECRET},
        )

    async def close(self) -> None:
        await self._client.aclose()

    async def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        try:
            resp = await self._client.request(method, path, **kwargs)
        except httpx.RequestError as exc:
            raise BotApiError(f"Serverga ulanib bo'lmadi: {exc}", 503) from exc

        try:
            payload = resp.json()
        except ValueError:
            payload = {}

        if resp.status_code >= 400 or not payload.get('success', False):
            err_msg = (
                payload.get('message')
                or payload.get('detail')
                or f"Xatolik ({resp.status_code})"
            )
            raise BotApiError(str(err_msg), resp.status_code)
        return payload.get('data')

    async def get_me(self, telegram_id: int) -> dict[str, Any]:
        return await self._request('GET', '/bot/api/auth/me/', params={'telegram_id': telegram_id})

    async def link_phone(self, telegram_id: int, username: str, phone: str) -> dict[str, Any]:
        return await self._request(
            'POST',
            '/bot/api/auth/link/',
            json={'telegram_id': telegram_id, 'username': username or '', 'phone': phone},
        )

    # Owner
    async def owner_overview(self, telegram_id: int) -> dict[str, Any]:
        return await self._request('GET', '/bot/api/owner/overview/', params={'telegram_id': telegram_id})

    async def owner_sessions(self, telegram_id: int) -> list[dict[str, Any]]:
        return await self._request('GET', '/bot/api/owner/sessions/', params={'telegram_id': telegram_id})

    async def owner_bookings(self, telegram_id: int) -> list[dict[str, Any]]:
        return await self._request('GET', '/bot/api/owner/bookings/', params={'telegram_id': telegram_id})

    async def owner_staff(self, telegram_id: int, month: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {'telegram_id': telegram_id}
        if month:
            params['month'] = month
        return await self._request('GET', '/bot/api/owner/staff/', params=params)

    async def owner_give_advance(
        self,
        telegram_id: int,
        employee_id: int,
        amount: float,
        note: str = '',
        sync_to_cashier: bool = True,
    ) -> dict[str, Any]:
        return await self._request(
            'POST',
            '/bot/api/owner/advance/',
            json={
                'telegram_id': telegram_id,
                'employee_id': employee_id,
                'amount': amount,
                'note': note,
                'sync_to_cashier': sync_to_cashier,
            },
        )

    async def owner_bind_attendance_topic(
        self,
        telegram_id: int,
        chat_id: int,
        message_thread_id: int | None = None,
    ) -> dict[str, Any]:
        return await self._request(
            'POST',
            '/bot/api/owner/attendance-topic/',
            json={
                'telegram_id': telegram_id,
                'chat_id': chat_id,
                'message_thread_id': message_thread_id,
            },
        )

    async def owner_unbind_attendance_topic(self, telegram_id: int) -> dict[str, Any]:
        return await self._request(
            'DELETE',
            '/bot/api/owner/attendance-topic/',
            json={'telegram_id': telegram_id},
        )

    # Staff
    async def staff_check_in(self, telegram_id: int) -> dict[str, Any]:
        return await self._request('POST', '/bot/api/staff/check-in/', json={'telegram_id': telegram_id})

    async def staff_check_out(self, telegram_id: int) -> dict[str, Any]:
        return await self._request('POST', '/bot/api/staff/check-out/', json={'telegram_id': telegram_id})

    async def staff_break_start(self, telegram_id: int, reason: str = '') -> dict[str, Any]:
        return await self._request(
            'POST',
            '/bot/api/staff/break/start/',
            json={'telegram_id': telegram_id, 'reason': reason},
        )

    async def staff_break_end(self, telegram_id: int) -> dict[str, Any]:
        return await self._request('POST', '/bot/api/staff/break/end/', json={'telegram_id': telegram_id})

    async def staff_my_stats(self, telegram_id: int, month: str | None = None) -> dict[str, Any]:
        params: dict[str, Any] = {'telegram_id': telegram_id}
        if month:
            params['month'] = month
        return await self._request('GET', '/bot/api/staff/my-stats/', params=params)


api = DelfinBotClient()
