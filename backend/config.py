import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent


class Config:
    MAX_CONTENT_LENGTH = 16 * 1024
    SECRET_KEY = os.getenv("SECRET_KEY", "local-only-change-before-deploy")
    SQLALCHEMY_DATABASE_URI = os.getenv(
        "DATABASE_URL", f"sqlite:///{BASE_DIR / 'football_champions.db'}"
    ).replace("postgresql://", "postgresql+psycopg://", 1)
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = os.getenv("SESSION_COOKIE_SAMESITE", "Lax")
    SESSION_COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"
    TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
    TEST_AUTH_ENABLED = os.getenv("TEST_AUTH_ENABLED", "false").lower() == "true"
    APP_ENV = os.getenv("APP_ENV", "development")
    ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "")
    ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")
    DAILY_BONUS_AMOUNT = int(os.getenv("DAILY_BONUS_AMOUNT", "100"))
    CORS_ORIGINS = os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    RATELIMIT_STORAGE_URI = os.getenv("RATELIMIT_STORAGE_URI", "memory://")
    CLUSTER_PAYS_CONFIG = {
        "rows": 5,
        "columns": 5,
        "minimum_cluster": 5,
        "jackpot_display": 250000,
        "symbols": [
            {"id": "ball", "label": "МЯЧ", "weight": 24, "payout_multiplier": 0.35},
            {"id": "boot", "label": "БУТСА", "weight": 16, "payout_multiplier": 0.45},
            {"id": "jersey", "label": "ФОРМА", "weight": 14, "payout_multiplier": 0.55},
            {"id": "glove", "label": "ПЕРЧАТКА", "weight": 12, "payout_multiplier": 0.65},
            {"id": "medal", "label": "МЕДАЛЬ", "weight": 10, "payout_multiplier": 0.8},
            {"id": "stadium", "label": "СТАДИОН", "weight": 8, "payout_multiplier": 1.0},
            {"id": "whistle", "label": "СВИСТОК", "weight": 3, "payout_multiplier": 1.1},
            {"id": "fc-crest", "label": "ЭМБЛЕМА FC", "weight": 4, "payout_multiplier": 1.25},
            {"id": "crown", "label": "КОРОНА", "weight": 4, "payout_multiplier": 1.5},
            {"id": "cup", "label": "КУБОК", "weight": 5, "payout_multiplier": 1.75},
        ],
        "size_multipliers": {
            str(size): round(max(0.25, 1 + (size - 5) * 0.25), 2)
            for size in range(1, 26)
        },
    }
    CASCADING_SLOTS_CONFIG = {
        "rows": 5,
        "columns": 5,
        "jackpot_display": 250000,
        "max_cascades": 10,
        "max_multiplier": 5,
        "paylines": [
            [0, 0, 0, 0, 0], [1, 1, 1, 1, 1], [2, 2, 2, 2, 2], [3, 3, 3, 3, 3],
            [4, 4, 4, 4, 4], [0, 1, 2, 1, 0], [4, 3, 2, 3, 4], [0, 1, 1, 1, 0],
            [4, 3, 3, 3, 4], [1, 0, 1, 0, 1],
        ],
        "symbols": [
            {"id": "ball", "label": "МЯЧ", "weight": 24, "payouts": {"3": 0.2, "4": 0.75, "5": 2}},
            {"id": "boot", "label": "БУТСА", "weight": 16, "payouts": {"3": 0.3, "4": 1.1, "5": 3}},
            {"id": "jersey", "label": "ФОРМА", "weight": 14, "payouts": {"3": 0.4, "4": 1.5, "5": 4}},
            {"id": "glove", "label": "ПЕРЧАТКА", "weight": 12, "payouts": {"3": 0.5, "4": 2, "5": 5}},
            {"id": "medal", "label": "МЕДАЛЬ", "weight": 10, "payouts": {"3": 0.7, "4": 2.5, "5": 7}},
            {"id": "stadium", "label": "СТАДИОН", "weight": 8, "payouts": {"3": 0.8, "4": 3, "5": 8}},
            {"id": "whistle", "label": "СВИСТОК", "weight": 3, "payouts": {"3": 1, "4": 4, "5": 10}},
            {"id": "fc-crest", "label": "ЭМБЛЕМА FC", "weight": 4, "payouts": {"3": 1.2, "4": 5, "5": 12}},
            {"id": "crown", "label": "КОРОНА", "weight": 4, "payouts": {"3": 1.5, "4": 6, "5": 15}},
            {"id": "cup", "label": "КУБОК", "weight": 5, "payouts": {"3": 2, "4": 8, "5": 20}},
        ],
    }
