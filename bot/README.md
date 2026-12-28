# Delfin Sauna — Telegram Bot (Boshliq va Xodimlar)

Alohida `aiogram 3` servisi. Bazaga to'g'ridan-to'g'ri ulanmaydi — faqat Django backendning himoyalangan `/bot/api/...` endpointlari bilan ishlaydi.

## 1. Muhit o'zgaruvchilari (`.env`)

1. Backend `.env` fayliga qo'shing:
   ```env
   BOT_API_SECRET=ixtiyoriy-kuchli-maxfiy-kalit
   ```
2. `bot/.env` yarating (`bot/.env.example` dan nusxa oling):
   ```env
   BOT_TOKEN=123456:ABCDEF_botfather_bergan_token
   API_BASE_URL=http://127.0.0.1:8000
   BOT_API_SECRET=ixtiyoriy-kuchli-maxfiy-kalit
   ```

## 2. Telefon raqamlarini tekshirish

- **Boshliq:** `users.User` da `role='super_admin'` va `phone` to'ldirilgan bo'lishi kerak.
- **Xodim:** `staff.StaffMember` da `status='active'` va `phone` to'ldirilgan bo'lishi kerak.

Birinchi `/start` da bot **«Telefon raqamni yuborish»** tugmasini chiqaradi va `telegram_id` ni avtomatik bog'laydi.

## 3. O'rnatish va ishga tushirish

```powershell
cd d:\project\delfin\bot
python -m venv venv
.\venv\Scripts\pip install -r requirements.txt
.\venv\Scripts\python bot.py
```

## Mavjud imkoniyatlar

- **Boshliq:**
  - `📊 Bugungi holat` (xonalar, faol/bron seanslar, tushum, xarajat, foyda, mijoz/xodim qarzlari)
  - `🔥 Faol seanslar`
  - `📅 Bugungi bronlar`
  - `👥 Ishdagi xodimlar`
  - `📋 Oylik hisobot`
  - `💵 Avans berish` (boshliq xodim va summani to'g'ridan-to'g'ri kiritadi; kassa xarajati va tabelga avtomatik yoziladi)
- **Xodim:**
  - `🟢 Keldim` / `🔴 Ketdim`
  - `☕ Tanaffusga chiqdim` / `▶️ Ishga qaytdim` (sabab bilan)
  - `📈 Mening hisobim` (ishlagan kun, soat, tanaffus, olingan avans)
