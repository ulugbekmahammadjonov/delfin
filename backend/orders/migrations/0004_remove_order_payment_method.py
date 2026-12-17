from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('orders', '0003_orderextracharge'),
    ]

    operations = [
        migrations.RemoveField(
            model_name='order',
            name='payment_method',
        ),
    ]
