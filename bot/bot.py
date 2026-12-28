import asyncio
import logging

from aiogram import Bot, Dispatcher
from aiogram.fsm.storage.memory import MemoryStorage

from api_client import api
from config import BOT_TOKEN
from handlers.auth import router as auth_router
from handlers.group import router as group_router
from handlers.owner import router as owner_router
from handlers.staff import router as staff_router


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format='%(asctime)s [%(levelname)s] %(name)s: %(message)s')
    bot = Bot(token=BOT_TOKEN)
    dp = Dispatcher(storage=MemoryStorage())

    dp.include_router(group_router)
    dp.include_router(auth_router)
    dp.include_router(staff_router)
    dp.include_router(owner_router)

    try:
        logging.info("Delfin Sauna Telegram bot ishga tushmoqda...")
        await dp.start_polling(bot)
    finally:
        await api.close()
        await bot.session.close()


if __name__ == '__main__':
    asyncio.run(main())
