from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from django.utils import timezone
from cashier.models import Expense
from clients.models import Client
from minibar.models import Product
from rooms.models import Room
from settings_app.models import TariffSettings, StaffPayrollSettings, ActionLog
from staff.models import StaffMember

User = get_user_model()


class Command(BaseCommand):
    help = "Delfin Sauna boshlang'ich barcha ma'lumotlarini yaratadi"

    def handle(self, *args, **options):
        if not User.objects.filter(username='admin').exists():
            User.objects.create_superuser(
                username='admin',
                email='admin@delfin.uz',
                password='admin',
                role='super_admin',
                first_name='Super',
                last_name='Admin',
            )
            self.stdout.write(self.style.SUCCESS("Superuser yaratildi: login='admin', parol='admin'"))

        if not User.objects.filter(role='admin').exists():
            User.objects.create_user(
                username='kassir',
                email='kassir@delfin.uz',
                password='kassir123',
                role='admin',
                first_name='Administrator (Kassir)',
            )
            self.stdout.write(self.style.SUCCESS("Kassir yaratildi: login='kassir', parol='kassir123'"))

        if not Room.objects.exists():
            Room.objects.create(
                name='Kichik sauna (7 kishilik)',
                capacity=7,
                status='empty',
                price=180000,
                vip_price=350000,
                is_active=True,
            )
            Room.objects.create(
                name='Katta sauna (30 kishilik)',
                capacity=30,
                status='empty',
                price=320000,
                vip_price=500000,
                is_active=True,
            )
            self.stdout.write(self.style.SUCCESS('2 ta sauna xonasi yaratildi.'))

        if not Client.objects.exists():
            today = timezone.localdate()
            Client.objects.create(
                phone='+998912223344',
                name='Otabek Xoliqov',
                visits_count=8,
                total_spent=3450000,
                last_visit_date=today,
                status='VIP (8-tashrif)',
                notes='Keyingi 9-tashrif bepul bonus!',
            )
            Client.objects.create(
                phone='+998901234567',
                name='Sardor Alimov',
                visits_count=3,
                total_spent=980000,
                last_visit_date=today,
                status='Doimiy mijoz',
            )
            self.stdout.write(self.style.SUCCESS('Boshlangich mijozlar yaratildi.'))

        if not Product.objects.exists():
            products = [
                ('Ko\'k choy (choynak)', 'Ichimliklar', 15000, 40, '🫖'),
                ('Qora choy (limonli)', 'Ichimliklar', 18000, 35, '🍋'),
                ('Mineral suv 1.5L', 'Ichimliklar', 8000, 60, '💧'),
                ('Eman venik (Supurgi)', 'Sauna anjomlari', 45000, 25, '🌿'),
                ('Bir martalik tapochka', 'Gigiyena', 12000, 50, '🩴'),
                ('Meva assorti', 'Oshxona', 85000, 12, '🍇'),
            ]
            for name, cat, price, stock, icon in products:
                Product.objects.create(name=name, category=cat, price=price, stock=stock, icon=icon)
            self.stdout.write(self.style.SUCCESS('Mini-bar mahsulotlari yaratildi.'))

        if not StaffMember.objects.exists():
            today = timezone.localdate()
            members = [
                ('Alisher Mahmudov', 'Sauna operatori / Texnik', '+998 90 111-22-33', 20000),
                ('Dilnoza Rahimova', 'Farrosh / Tozalovchi', '+998 93 444-55-66', 20000),
                ('Jasur Usmonov', 'Massajchi / Bannik', '+998 97 777-88-99', 20000),
                ('Madina Qodirova', 'Oshpaz / Choyxona', '+998 99 222-33-11', 20000),
            ]
            for name, role, phone, rate in members:
                StaffMember.objects.create(
                    name=name,
                    role=role,
                    phone=phone,
                    hourly_rate=rate,
                    status='active',
                    hire_date=today,
                )
            self.stdout.write(self.style.SUCCESS('4 ta xodim yaratildi.'))

        if not Expense.objects.exists():
            Expense.objects.create(
                category='Kommunal / Elektr',
                amount=250000,
                note='Qozonxona elektr va gaz xarajati',
                author='Super Admin',
                time_str='10:00',
            )

        TariffSettings.get_solo()
        StaffPayrollSettings.get_solo()

        if not ActionLog.objects.exists():
            ActionLog.objects.create(
                time_str=timezone.localtime(timezone.now()).strftime('%H:%M'),
                author='System',
                action='Delfin Sauna backend tizimi ishga tushirildi',
            )
