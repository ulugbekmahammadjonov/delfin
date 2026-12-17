import re
from django.db import migrations


def clean_room_names(apps, schema_editor):
    Room = apps.get_model('rooms', 'Room')
    for room in Room.objects.all():
        cleaned = re.sub(r'\s*\(\s*\d+\s*kishi(?:lik)?\s*\)', '', room.name, flags=re.IGNORECASE).strip()
        if cleaned and cleaned != room.name:
            room.name = cleaned
            room.save(update_fields=['name'])


class Migration(migrations.Migration):

    dependencies = [
        ('rooms', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(clean_room_names, migrations.RunPython.noop),
    ]
