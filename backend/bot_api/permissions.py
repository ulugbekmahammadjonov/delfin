import hmac
from django.conf import settings
from rest_framework.permissions import BasePermission


class BotSecretPermission(BasePermission):
    """Fail-closed shared-secret auth for internal Telegram bot -> Django calls."""

    message = 'Bot autentifikatsiyasi muvaffaqiyatsiz.'

    def has_permission(self, request, view):
        expected = (getattr(settings, 'BOT_API_SECRET', '') or '').strip()
        if not expected:
            return False
        provided = (request.headers.get('X-Bot-Secret') or '').strip()
        if not provided:
            return False
        return hmac.compare_digest(expected, provided)
