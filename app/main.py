import json
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

import aiosqlite
from aiogram import Bot, Dispatcher, F
from aiogram.filters import CommandStart, Command
from aiogram.types import (
    Message,
    CallbackQuery,
    InlineKeyboardMarkup,
    InlineKeyboardButton,
    WebAppInfo,
    ReplyKeyboardMarkup,
    KeyboardButton,
    Update,
)
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles


# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

load_dotenv()

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("gamehub")

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"

DATA_DIR = Path(os.getenv("DATA_DIR", "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = DATA_DIR / "gamehub.sqlite3"

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
BOT_USERNAME = os.getenv("BOT_USERNAME", "").strip().lstrip("@")

PUBLIC_URL = os.getenv("PUBLIC_URL", "").strip().rstrip("/")
CHANNEL_ID = os.getenv("CHANNEL_ID", "").strip()

WEBHOOK_SECRET = os.getenv("WEBHOOK_SECRET", "").strip()
CRON_SECRET = os.getenv("CRON_SECRET", "").strip()

DONATE_URL = os.getenv("DONATE_URL", "").strip()

DONATE_LABEL_RU = os.getenv(
    "DONATE_LABEL_RU", "Поддержать проект"
)
DONATE_LABEL_EN = os.getenv(
    "DONATE_LABEL_EN", "Support the project"
)

ADMIN_IDS = {
    int(x.strip())
    for x in os.getenv("ADMIN_IDS", "").split(",")
    if x.strip().isdigit()
}

bot = (
    Bot(BOT_TOKEN)
    if BOT_TOKEN and not BOT_TOKEN.startswith("PASTE_")
    else None
)

dp = Dispatcher() if bot else None

post_counters = {
    "game": 0,
    "riddle": 0,
    "poll": 0,
}


# --------------------------------------------------
# DATABASE
# --------------------------------------------------

async def init_db():
    async with aiosqlite.connect(DB_PATH) as db:

        await db.execute("""
            CREATE TABLE IF NOT EXISTS users (
                user_id INTEGER PRIMARY KEY,
                language TEXT NOT NULL DEFAULT 'ru',
                created_at TEXT NOT NULL,
                last_seen TEXT NOT NULL
            )
        """)

        await db.execute("""
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                event TEXT NOT NULL,
                game_id TEXT,
                language TEXT,
                created_at TEXT NOT NULL
            )
        """)

        await db.commit()


async def save_user(user_id: int, language: str = "ru"):
    now = datetime.now().isoformat(timespec="seconds")

    async with aiosqlite.connect(DB_PATH) as db:

        await db.execute("""
            INSERT INTO users(
                user_id, language, created_at, last_seen
            )
            VALUES(?,?,?,?)
            ON CONFLICT(user_id)
            DO UPDATE SET last_seen=excluded.last_seen
        """, (user_id, language, now, now))

        await db.commit()


async def set_language(user_id: int, language: str):
    async with aiosqlite.connect(DB_PATH) as db:

        await db.execute(
            "UPDATE users SET language=?, last_seen=? WHERE user_id=?",
            (
                language,
                datetime.now().isoformat(timespec="seconds"),
                user_id,
            ),
        )

        await db.commit()


async def get_language(user_id: int) -> str:
    async with aiosqlite.connect(DB_PATH) as db:

        cur = await db.execute(
            "SELECT language FROM users WHERE user_id=?",
            (user_id,),
        )

        row = await cur.fetchone()

        return row[0] if row else "ru"


# --------------------------------------------------
# LANGUAGES
# --------------------------------------------------

def tr(lang: str, key: str) -> str:

    data = {
        "ru": {
            "welcome": (
                "Добро пожаловать в GameHub! "
                "Здесь собраны простые игры, загадки и челленджи."
            ),
            "games": "🎮 Играть",
            "language": "🌐 Язык",
            "support": "❤️ Поддержать проект",
            "choose": "Выберите язык:",
            "catalog": "Выберите игру:",
            "support_text": (
                "Спасибо, что поддерживаете проект! "
                "Поддержка добровольная и помогает выпускать новые игры."
            ),
            "no_donate": (
                "Способы поддержки скоро появятся. "
                "Пока можно помочь проекту, играя и делясь каналом."
            ),
            "stats": "Пользователи: {users}\nЗапуски игр: {launches}",
        },

        "en": {
            "welcome": (
                "Welcome to GameHub! "
                "Discover simple games, riddles and challenges."
            ),
            "games": "🎮 Play",
            "language": "🌐 Language",
            "support": "❤️ Support the project",
            "choose": "Choose your language:",
            "catalog": "Choose a game:",
            "support_text": (
                "Thanks for supporting the project! "
                "Your support helps us create more games."
            ),
            "no_donate": (
                "Support options will be available soon. "
                "For now, play and share the channel."
            ),
            "stats": "Users: {users}\nGame launches: {launches}",
        },
    }

    return data.get(lang, data["ru"]).get(key, key)


# --------------------------------------------------
# TELEGRAM KEYBOARDS
# --------------------------------------------------

def main_keyboard(lang: str):

    return ReplyKeyboardMarkup(
        keyboard=[
            [
                KeyboardButton(
                    text=tr(lang, "games"),
                    web_app=WebAppInfo(
                        url=f"{PUBLIC_URL}/games?lang={lang}"
                    ),
                )
            ],
            [
                KeyboardButton(text=tr(lang, "language")),
                KeyboardButton(text=tr(lang, "support")),
            ],
        ],
        resize_keyboard=True,
    )


def games_inline(lang: str):

    names = {
        "ru": [
            ("⚡ Реакция", "reaction"),
            ("🔢 Угадай число", "guess"),
            ("🧠 Память", "memory"),
            ("🎯 Поймай цель", "target"),
            ("➕ Математический спринт", "math"),
        ],

        "en": [
            ("⚡ Reaction", "reaction"),
            ("🔢 Guess the number", "guess"),
            ("🧠 Memory", "memory"),
            ("🎯 Catch the target", "target"),
            ("➕ Math sprint", "math"),
        ],
    }

    rows = []

    for label, game_id in names[lang]:

        url = (
            f"{PUBLIC_URL}/games/game.html"
            f"?id={game_id}&lang={lang}"
        )

        rows.append([
            InlineKeyboardButton(
                text=label,
                web_app=WebAppInfo(url=url),
            )
        ])

    return InlineKeyboardMarkup(inline_keyboard=rows)


# --------------------------------------------------
# BOT HANDLERS
# --------------------------------------------------

if dp:

    @dp.message(CommandStart())
    async def start(message: Message):

        user_id = message.from_user.id

        lang = await get_language(user_id)

        await save_user(user_id, lang)

        await message.answer(
            tr(lang, "welcome"),
            reply_markup=main_keyboard(lang),
        )

        await message.answer(
            tr(lang, "catalog"),
            reply_markup=games_inline(lang),
        )


    @dp.message(Command("stats"))
    async def stats(message: Message):

        if message.from_user.id not in ADMIN_IDS:
            return

        async with aiosqlite.connect(DB_PATH) as db:

            cur = await db.execute(
                "SELECT COUNT(*) FROM users"
            )
            users = (await cur.fetchone())[0]

            cur = await db.execute(
                "SELECT COUNT(*) FROM events WHERE event='launch'"
            )
            launches = (await cur.fetchone())[0]

        await message.answer(
            tr("ru", "stats").format(
                users=users,
                launches=launches,
            )
        )


    @dp.message(F.text.in_({"🌐 Язык", "🌐 Language"}))
    async def language_menu(message: Message):

        kb = InlineKeyboardMarkup(
            inline_keyboard=[
                [
                    InlineKeyboardButton(
                        text="🇷🇺 Русский",
                        callback_data="lang:ru",
                    ),
                    InlineKeyboardButton(
                        text="🇬🇧 English",
                        callback_data="lang:en",
                    ),
                ]
            ]
        )

        await message.answer(
            "Выберите язык / Choose language:",
            reply_markup=kb,
        )


    @dp.callback_query(F.data.startswith("lang:"))
    async def language_set(callback: CallbackQuery):

        lang = callback.data.split(":", 1)[1]

        if lang not in ("ru", "en"):
            await callback.answer()
            return

        await save_user(callback.from_user.id, lang)
        await set_language(callback.from_user.id, lang)

        await callback.message.answer(
            tr(lang, "welcome"),
            reply_markup=main_keyboard(lang),
        )

        await callback.message.answer(
            tr(lang, "catalog"),
            reply_markup=games_inline(lang),
        )

        await callback.answer(
            "Saved" if lang == "en" else "Сохранено"
        )


    @dp.message(
        F.text.in_({
            "❤️ Поддержать проект",
            "❤️ Support the project",
        })
    )
    async def support(message: Message):

        lang = await get_language(message.from_user.id)

        text = tr(lang, "support_text")

        if DONATE_URL:

            label = (
                DONATE_LABEL_EN
                if lang == "en"
                else DONATE_LABEL_RU
            )

            kb = InlineKeyboardMarkup(
                inline_keyboard=[
                    [
                        InlineKeyboardButton(
                            text=label,
                            url=DONATE_URL,
                        )
                    ]
                ]
            )

            await message.answer(
                text,
                reply_markup=kb,
            )

        else:

            await message.answer(
                text + "\n\n" + tr(lang, "no_donate")
            )


    @dp.message(
        F.text.in_({"🎮 Играть", "🎮 Play"})
    )
    async def open_games(message: Message):

        lang = await get_language(message.from_user.id)

        await message.answer(
            tr(lang, "catalog"),
            reply_markup=games_inline(lang),
        )


# --------------------------------------------------
# CHANNEL CONTENT
# --------------------------------------------------

def load_content():

    with open(
        ROOT / "content" / "posts.json",
        encoding="utf-8",
    ) as f:

        return json.load(f)


async def publish_to_channel(text: str, reply_markup=None):

    if not bot or not CHANNEL_ID:

        raise RuntimeError(
            "BOT_TOKEN or CHANNEL_ID is not configured"
        )

    await bot.send_message(
        chat_id=CHANNEL_ID,
        text=text,
        reply_markup=reply_markup,
    )


async def post_game(lang="ru"):

    data = load_content()[lang]["game_posts"]

    item = data[
        post_counters["game"] % len(data)
    ]

    post_counters["game"] += 1

    text = (
        f"🎮 {item['title']}\n\n"
        f"{item['body']}"
    )

    keyboard = None

    if BOT_USERNAME:

        keyboard = InlineKeyboardMarkup(
            inline_keyboard=[
                [
                    InlineKeyboardButton(
                        text=(
                            "🎮 Играть"
                            if lang == "ru"
                            else "🎮 Play"
                        ),
                        url=(
    f"{PUBLIC_URL}/games/game.html"
    f"?id={item['game_id']}&lang={lang}"
),
                    )
                ]
            ]
        )

    await publish_to_channel(
        text,
        keyboard,
    )


async def post_riddle(lang="ru"):

    if not bot or not CHANNEL_ID:
        raise RuntimeError("Bot or channel not configured")

    items = load_content()[lang]["riddles"]

    item = items[
        post_counters["riddle"] % len(items)
    ]

    post_counters["riddle"] += 1

    await bot.send_poll(
        chat_id=CHANNEL_ID,
        question=item["question"],
        options=item["options"],
        type="quiz",
        correct_option_id=item["correct"],
        is_anonymous=True,
    )


async def post_poll(lang="ru"):

    if not bot or not CHANNEL_ID:
        raise RuntimeError("Bot or channel not configured")

    items = load_content()[lang]["polls"]

    item = items[
        post_counters["poll"] % len(items)
    ]

    post_counters["poll"] += 1

    await bot.send_poll(
        chat_id=CHANNEL_ID,
        question=item["question"],
        options=item["options"],
        is_anonymous=True,
    )


async def weekly_post():

    await publish_to_channel(
        "🏆 Итоги недели: спасибо, что играете с нами! "
        "На следующей неделе — новые игры и задания."
    )


# --------------------------------------------------
# FASTAPI LIFESPAN
# --------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):

    await init_db()

    if bot and dp:

        if not PUBLIC_URL or not WEBHOOK_SECRET:

            raise RuntimeError(
                "PUBLIC_URL and WEBHOOK_SECRET must be configured"
            )

        await bot.set_webhook(
            url=f"{PUBLIC_URL}/webhook/{WEBHOOK_SECRET}",
            secret_token=WEBHOOK_SECRET,
            drop_pending_updates=False,
        )

        log.info("Telegram webhook configured")

    else:

        log.warning("BOT_TOKEN is not configured")

    yield

    if bot:

        await bot.session.close()


# --------------------------------------------------
# FASTAPI APPLICATION
# --------------------------------------------------

app = FastAPI(lifespan=lifespan)


@app.get("/")
async def home():

    return FileResponse(
        STATIC / "index.html"
    )


@app.get("/games")
async def games():

    return FileResponse(
        STATIC / "index.html"
    )


@app.post("/webhook/{secret}")
async def telegram_webhook(
    secret: str,
    request: Request,
):

    if not WEBHOOK_SECRET or secret != WEBHOOK_SECRET:

        return JSONResponse(
            status_code=403,
            content={"ok": False},
        )

    telegram_secret = request.headers.get(
        "X-Telegram-Bot-Api-Secret-Token"
    )

    if telegram_secret != WEBHOOK_SECRET:

        return JSONResponse(
            status_code=403,
            content={"ok": False},
        )

    if not bot or not dp:

        return JSONResponse(
            status_code=503,
            content={"ok": False},
        )

    try:

        data = await request.json()

        update = Update.model_validate(
            data,
            context={"bot": bot},
        )

        await dp.feed_update(
            bot,
            update,
        )

        return {"ok": True}

    except Exception:

        log.exception("Webhook processing error")

        return JSONResponse(
            status_code=500,
            content={"ok": False},
        )


@app.get("/health")
async def health():

    return {"status": "ok"}


@app.post("/api/event")
async def record_event(request: Request):

    try:

        payload = await request.json()

        if not isinstance(payload, dict):
            return JSONResponse(
                {"ok": False},
                status_code=400,
            )

    except Exception:

        return JSONResponse(
            {"ok": False},
            status_code=400,
        )

    event = str(
        payload.get("event", "launch")
    )[:40]

    game_id = str(
        payload.get("game_id", "")
    )[:40]

    lang = (
        "en"
        if payload.get("lang") == "en"
        else "ru"
    )

    user_id = payload.get("user_id")

    try:

        user_id = (
            int(user_id)
            if user_id is not None
            else None
        )

    except (ValueError, TypeError):

        user_id = None

    async with aiosqlite.connect(DB_PATH) as db:

        await db.execute(
            """
            INSERT INTO events(
                user_id,
                event,
                game_id,
                language,
                created_at
            )
            VALUES(?,?,?,?,?)
            """,
            (
                user_id,
                event,
                game_id,
                lang,
                datetime.now().isoformat(timespec="seconds"),
            ),
        )

        await db.commit()

    return {"ok": True}


@app.get("/api/config")
async def config():

    return {
        "donate_enabled": bool(DONATE_URL),
        "donate_url": DONATE_URL,
        "bot_username": BOT_USERNAME,
        "public_url": PUBLIC_URL,
    }


# --------------------------------------------------
# EXTERNAL CRON
# --------------------------------------------------

@app.post("/cron/{job}/{secret}")
async def run_scheduled_job(
    job: str,
    secret: str,
):

    if not CRON_SECRET or secret != CRON_SECRET:

        return JSONResponse(
            {"ok": False},
            status_code=403,
        )

    if not bot or not CHANNEL_ID:

        return JSONResponse(
            {
                "ok": False,
                "error": "Bot or channel not configured",
            },
            status_code=503,
        )

    jobs = {
        "game": lambda: post_game("ru"),
        "riddle": lambda: post_riddle("ru"),
        "poll": lambda: post_poll("ru"),
        "weekly": weekly_post,
    }

    if job not in jobs:

        return JSONResponse(
            {
                "ok": False,
                "error": "Unknown job",
            },
            status_code=404,
        )

    try:

        await jobs[job]()

        return {
            "ok": True,
            "job": job,
        }

    except Exception:

        log.exception(
            "Scheduled job failed: %s",
            job,
        )

        return JSONResponse(
            {"ok": False},
            status_code=500,
        )


# --------------------------------------------------
# STATIC FILES — MUST BE LAST
# --------------------------------------------------

app.mount(
    "/",
    StaticFiles(directory=STATIC),
    name="static",
)
