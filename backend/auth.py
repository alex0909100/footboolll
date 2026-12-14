import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl

from flask import current_app, g, jsonify, request, session
from sqlalchemy.exc import IntegrityError

from extensions import db
from models import Transaction, User


def validate_telegram_init_data(init_data, bot_token, max_age=86400):
    if not init_data or not bot_token:
        return None
    try:
        values = dict(parse_qsl(init_data, keep_blank_values=True, strict_parsing=True))
        received_hash = values.pop("hash")
        auth_date = int(values["auth_date"])
        age = time.time() - auth_date
        if age < -60 or age > max_age:
            return None
        data_check_string = "\n".join(f"{key}={value}" for key, value in sorted(values.items()))
        secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
        expected_hash = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(received_hash, expected_hash):
            return None
        user_data = json.loads(values["user"])
        if not isinstance(user_data, dict) or not str(user_data.get("id", "")).isdigit():
            return None
        user_data["_start_param"] = values.get("start_param", "")
        return user_data
    except (KeyError, ValueError, TypeError, json.JSONDecodeError):
        return None


def login_required(view):
    from functools import wraps

    @wraps(view)
    def wrapped(*args, **kwargs):
        if not session.get("user_id"):
            return jsonify(error="Authentication required"), 401
        user = db.session.get(User, session["user_id"])
        if user is None:
            session.clear()
            return jsonify(error="Authentication required"), 401
        if user.is_blocked:
            return jsonify(error="Account is blocked"), 403
        g.current_user = user
        return view(*args, **kwargs)

    return wrapped


def admin_required(view):
    from functools import wraps

    @wraps(view)
    def wrapped(*args, **kwargs):
        if not session.get("is_admin"):
            return jsonify(error="Administrator authentication required"), 401
        return view(*args, **kwargs)

    return wrapped


def authenticate_routes(app):
    @app.post("/api/auth/telegram")
    def telegram_login():
        payload = request.get_json(silent=True) or {}
        user_data = validate_telegram_init_data(
            payload.get("initData"), current_app.config["TELEGRAM_BOT_TOKEN"]
        )
        if user_data is None and current_app.config["TEST_AUTH_ENABLED"] and current_app.config["APP_ENV"] != "production":
            dev_user = payload.get("devUser")
            if not isinstance(dev_user, dict):
                return jsonify(error="Invalid Telegram authentication data"), 401
            user_data = {
                "id": str(dev_user.get("id", "10001")),
                "first_name": str(dev_user.get("first_name", "Alex")),
                "last_name": str(dev_user.get("last_name", "")),
                "username": str(dev_user.get("username", "captain")),
                "_start_param": str(payload.get("startParam", "")),
            }
        if user_data is None:
            return jsonify(error="Invalid or expired Telegram initData"), 401

        telegram_id = str(user_data["id"])
        user = User.query.filter_by(telegram_id=telegram_id).first()
        if user is None:
            user = User(
                telegram_id=telegram_id,
                first_name=str(user_data.get("first_name", "Champion"))[:80],
                last_name=str(user_data.get("last_name", ""))[:80],
                username=str(user_data.get("username", ""))[:80] or None,
                photo_url=str(user_data.get("photo_url", ""))[:500] or None,
            )
            db.session.add(user)
            try:
                db.session.flush()
            except IntegrityError:
                db.session.rollback()
                user = User.query.filter_by(telegram_id=telegram_id).first()
                if user is None:
                    raise
                user.first_name = str(user_data.get("first_name", user.first_name))[:80]
                user.last_name = str(user_data.get("last_name", user.last_name))[:80]
                user.username = str(user_data.get("username", user.username or ""))[:80] or None
                user.photo_url = str(user_data.get("photo_url", user.photo_url or ""))[:500] or None
            else:
                db.session.add(
                    Transaction(
                        user_id=user.id,
                        amount=user.balance,
                        balance_after=user.balance,
                        kind="welcome_bonus",
                        description="Welcome to Football Champions",
                        reference_id=f"welcome:{user.id}",
                    )
                )
        else:
            user.first_name = str(user_data.get("first_name", user.first_name))[:80]
            user.last_name = str(user_data.get("last_name", user.last_name))[:80]
            user.username = str(user_data.get("username", user.username or ""))[:80] or None
            user.photo_url = str(user_data.get("photo_url", user.photo_url or ""))[:500] or None
        db.session.commit()
        if user.is_blocked:
            return jsonify(error="Account is blocked"), 403
        session.clear()
        session["user_id"] = user.id

        start_param = user_data.get("_start_param")
        if isinstance(start_param, str) and start_param.startswith("ref_"):
            from services import attach_referral

            attach_referral(user, start_param[4:])
        return jsonify(user={"id": user.telegram_id, "firstName": user.first_name, "username": user.username})

    @app.post("/api/auth/logout")
    def logout():
        session.clear()
        return jsonify(ok=True)
