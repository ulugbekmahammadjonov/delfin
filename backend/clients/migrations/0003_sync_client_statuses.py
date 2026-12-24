from django.db import migrations


def sync_client_statuses(apps, schema_editor):
    Client = apps.get_model('clients', 'Client')
    for client in Client.objects.all():
        if client.is_blacklisted:
            next_status = "Qora ro'yxat"
        elif int(client.visits_count or 0) >= 3:
            next_status = 'Doimiy mijoz'
        else:
            next_status = 'Yangi mijoz'
        if client.status != next_status:
            client.status = next_status
            client.save(update_fields=['status'])


class Migration(migrations.Migration):

    dependencies = [
        ('clients', '0002_client_manual_debt'),
    ]

    operations = [
        migrations.RunPython(sync_client_statuses, migrations.RunPython.noop),
    ]
