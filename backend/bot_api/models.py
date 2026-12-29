from django.db import models


class BotState(models.Model):
    """Persistent FSM state for Telegram webhook (survives Render restarts/multiple workers)."""

    telegram_id = models.BigIntegerField(unique=True, db_index=True)
    state = models.CharField(max_length=100, blank=True, default='')
    data = models.JSONField(default=dict, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'TG {self.telegram_id}: {self.state or "idle"}'


class BotProcessedUpdate(models.Model):
    """Deduplicate Telegram webhook retries by update_id."""

    update_id = models.BigIntegerField(unique=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'Update #{self.update_id}'
