from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from bot_api.telegram_notify import call_telegram


class Command(BaseCommand):
    help = 'Register, inspect, or delete the Telegram bot webhook pointing to Django.'

    def add_arguments(self, parser):
        parser.add_argument('--url', type=str, help='Full HTTPS webhook URL, e.g. https://your-app.onrender.com/bot/webhook/')
        parser.add_argument('--drop-pending', action='store_true', help='Drop pending updates when setting webhook.')
        parser.add_argument('--delete', action='store_true', help='Delete the current webhook.')
        parser.add_argument('--info', action='store_true', help='Show current Telegram getWebhookInfo output.')

    def handle(self, *args, **options):
        if not (getattr(settings, 'BOT_TOKEN', '') or '').strip():
            raise CommandError('BOT_TOKEN environment variable is not set.')

        if options['info']:
            res = call_telegram('getWebhookInfo', {})
            self.stdout.write(str(res))
            return

        if options['delete']:
            res = call_telegram('deleteWebhook', {'drop_pending_updates': bool(options['drop_pending'])})
            self.stdout.write(self.style.SUCCESS(f'deleteWebhook: {res}'))
            return

        url = (options.get('url') or getattr(settings, 'BOT_WEBHOOK_URL', '') or '').strip()
        if not url:
            raise CommandError('Provide --url https://<domain>/bot/webhook/ or set BOT_WEBHOOK_URL.')
        if not url.startswith('https://'):
            raise CommandError('Telegram requires an HTTPS webhook URL.')

        secret = (getattr(settings, 'BOT_WEBHOOK_SECRET', '') or '').strip()
        if not secret:
            raise CommandError('BOT_WEBHOOK_SECRET environment variable is not set.')

        res = call_telegram(
            'setWebhook',
            {
                'url': url,
                'secret_token': secret,
                'allowed_updates': ['message', 'callback_query'],
                'drop_pending_updates': bool(options['drop_pending']),
            },
        )
        if res and res.get('ok'):
            self.stdout.write(self.style.SUCCESS(f'Webhook set successfully: {url}'))
        else:
            raise CommandError(f'setWebhook failed: {res}')
