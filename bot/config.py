import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / '.env')
load_dotenv(BASE_DIR.parent / '.env')

BOT_TOKEN = (os.getenv('BOT_TOKEN') or '').strip()
API_BASE_URL = (os.getenv('API_BASE_URL') or 'http://127.0.0.1:8000').rstrip('/')
BOT_API_SECRET = (os.getenv('BOT_API_SECRET') or '').strip()

if not BOT_TOKEN:
    raise RuntimeError("BOT_TOKEN topilmadi. bot/.env faylini to'ldiring.")
if not BOT_API_SECRET:
    raise RuntimeError("BOT_API_SECRET topilmadi. bot/.env va backend .env da bir xil kalit ko'rsating.")
