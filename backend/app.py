import copy
import hmac
import logging
import os
import secrets
import time
from datetime import date, datetime, timezone

from dotenv import load_dotenv
from flask import Flask, g, jsonify, request, session
from flask_cors import CORS
from flask_migrate import Migrate
from sqlalchemy import func
from sqlalchemy import inspect

load_dotenv()

from auth import admin_required, authenticate_routes, login_required
from config import Config
from extensions import db, limiter
from models import (
    DailyBonus,
    Game,
    GameSession,
    PromoActivation,
    PromoCode,
    Referral,
    Task,
    Transaction,
    Tournament,
    TournamentEntry,
    User,
    UserAchievement,
    AppSetting,
    UserTask,
    WheelSpin,
)
from services import (
    add_transaction,
    apply_daily_bonus,
    check_achievements,
    claim_referral_reward,
    cascading_slots_public_config,
    cluster_pays_public_config,
    play_game,
    settle_expired_tournaments,
    seed_data,
)
from gameplay import (
    STATEFUL_GAMES,
    WORLD_LEAGUE_JACKPOT_CHANCE,
    WORLD_LEAGUE_MULTIPLIERS,
    WORLD_LEAGUE_TEAMS,
    advance_stateful_game,
    start_stateful_game,
)


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)
    if app.config["APP_ENV"] == "production" and app.config["TEST_AUTH_ENABLED"]:
        raise RuntimeError("TEST_AUTH_ENABLED cannot be enabled in production")
    if app.config["APP_ENV"] == "production":
        if len(app.config["SECRET_KEY"]) < 32 or "replace-with" in app.config["SECRET_KEY"] or app.config["SECRET_KEY"] == "local-only-change-before-deploy":
            raise RuntimeError("Set a random SECRET_KEY of at least 32 characters in production")
        if not app.config["TELEGRAM_BOT_TOKEN"]:
            raise RuntimeError("Set TELEGRAM_BOT_TOKEN in production")
        if not app.config["ADMIN_USERNAME"] or len(app.config["ADMIN_PASSWORD"]) < 16 or app.config["ADMIN_PASSWORD"] == "change-this-password":
            raise RuntimeError("Set an admin username and a unique password of at least 16 characters")
        if not app.config["SESSION_COOKIE_SECURE"]:
            raise RuntimeError("Set COOKIE_SECURE=true in production")
        if not app.config["CORS_ORIGINS"] or any(not origin.startswith("https://") for origin in app.config["CORS_ORIGINS"]):
            raise RuntimeError("Configure HTTPS CORS_ORIGINS in production")
        if app.config["RATELIMIT_STORAGE_URI"].startswith("memory://"):
            raise RuntimeError("Configure a shared RATELIMIT_STORAGE_URI such as Redis in production")

    logging.basicConfig(level=logging.INFO)
    db.init_app(app)
    Migrate(app, db)
    limiter.init_app(app)
    CORS(app, origins=app.config["CORS_ORIGINS"], supports_credentials=True)

    @app.errorhandler(429)
    def rate_limited(_error):
        return jsonify(error="Too many requests. Please try again shortly."), 429

    @app.errorhandler(500)
    def internal_error(error):
        app.logger.exception("Unhandled request error: %s", error)
        db.session.rollback()
        return jsonify(error="An unexpected server error occurred"), 500

    @app.before_request
    def initialize_demo_data():
        if not app.config.get("_demo_data_ready") and inspect(db.engine).has_table("users"):
            seed_data()
            app.config["_demo_data_ready"] = True

    @app.before_request
    def protect_session():
        if request.method not in ("GET", "HEAD", "OPTIONS") and (session.get("user_id") or session.get("is_admin")):
            origin = request.headers.get("Origin")
            allowed = app.config["CORS_ORIGINS"]
            if origin and origin.rstrip("/") not in [item.rstrip("/") for item in allowed]:
                return jsonify(error="Untrusted request origin"), 403
        if session.get("user_id"):
            user = db.session.get(User, session["user_id"])
            if user and user.is_blocked and request.endpoint not in ("logout",):
                session.clear()
                return jsonify(error="Account is blocked"), 403

    authenticate_routes(app)

    @app.get("/api/health")
    def health():
        return jsonify(status="ok")

    @app.post("/api/telegram/webhook")
    def telegram_webhook():
        expected_secret = os.getenv("TELEGRAM_WEBHOOK_SECRET", "")
        supplied_secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
        if not expected_secret or not hmac.compare_digest(supplied_secret, expected_secret):
            return jsonify(error="Unauthorized"), 401
        update = request.get_json(silent=True) or {}
        message = update.get("message") or {}
        chat = message.get("chat") or {}
        if not str(message.get("text", "")).startswith("/start") or chat.get("type") != "private":
            return jsonify(ok=True)
        return jsonify(
            method="sendMessage",
            chat_id=chat["id"],
            text="Добро пожаловать в Football Champions! Нажми «Играть», чтобы открыть игру.",
            reply_markup={"inline_keyboard": [[{
                "text": "⚽ Играть",
                "web_app": {"url": "https://footboolll-production.up.railway.app"},
            }]]},
        )

    @app.get("/api/games")
    @login_required
    def games():
        entries = Game.query.filter_by(is_active=True).order_by(Game.id).all()
        return jsonify(games=[{"slug": x.slug, "title": x.title, "description": x.description, "minBet": x.min_bet, "maxBet": x.max_bet} for x in entries])

    @app.get("/api/games/cluster-pays/config")
    @login_required
    def cluster_pays_config():
        return jsonify(clusterPays=cluster_pays_public_config(app.config["CLUSTER_PAYS_CONFIG"]))

    @app.get("/api/games/cascading-slots/config")
    @login_required
    def cascading_slots_config():
        return jsonify(cascadingSlots=cascading_slots_public_config(app.config["CASCADING_SLOTS_CONFIG"]))

    @app.get("/api/games/world-league/config")
    @login_required
    def world_league_config():
        setting = db.session.get(AppSetting, "world_league_jackpot_bank")
        jackpot_bank = int(setting.value) if setting else 5000
        return jsonify(worldLeague={
            "jackpotChance": WORLD_LEAGUE_JACKPOT_CHANCE,
            "jackpotBank": jackpot_bank,
            "teams": [
                {"name": team[0], "winChance": team[1], "multiplier": WORLD_LEAGUE_MULTIPLIERS[index]}
                for index, team in enumerate(WORLD_LEAGUE_TEAMS)
            ],
        })

    @app.get("/api/me")
    @login_required
    def me():
        user = g.current_user
        transactions = Transaction.query.filter_by(user_id=user.id).order_by(Transaction.created_at.desc()).limit(12).all()
        achievements = UserAchievement.query.filter_by(user_id=user.id).all()
        referral_count = Referral.query.filter_by(inviter_id=user.id).count()
        return jsonify(
            user={
                "telegramId": user.telegram_id,
                "firstName": user.first_name,
                "lastName": user.last_name,
                "username": user.username,
                "photoUrl": user.photo_url,
                "balance": user.balance,
                "gamesPlayed": user.games_played,
                "streak": user.streak,
                "createdAt": user.created_at.isoformat(),
                "dailyClaimed": user.last_daily_date == datetime.now().date(),
                "referralCode": user.telegram_id,
                "referralCount": referral_count,
                "achievements": [{"title": item.achievement.title, "description": item.achievement.description} for item in achievements],
                "activity": [{"amount": x.amount, "kind": x.kind, "description": x.description, "createdAt": x.created_at.isoformat()} for x in transactions],
            }
        )

    @app.get("/api/wallet")
    @login_required
    def wallet():
        rows = Transaction.query.filter_by(user_id=g.current_user.id).order_by(Transaction.created_at.desc()).limit(100).all()
        return jsonify(
            balance=g.current_user.balance,
            transactions=[{"amount": row.amount, "kind": row.kind, "description": row.description, "createdAt": row.created_at.isoformat()} for row in rows],
        )

    @app.get("/api/wheel")
    @login_required
    def wheel_status():
        spin = WheelSpin.query.filter_by(user_id=g.current_user.id, spin_date=date.today()).first()
        return jsonify(
            available=spin is None,
            lastSpin=None if spin is None else {"segment": spin.segment, "reward": spin.reward},
            segments=[{"id": "zero", "label": "Промах", "reward": 0}, {"id": "25", "label": "25 FC", "reward": 25},
                      {"id": "50", "label": "50 FC", "reward": 50}, {"id": "100", "label": "100 FC", "reward": 100},
                      {"id": "250", "label": "250 FC", "reward": 250}, {"id": "500", "label": "500 FC", "reward": 500}],
        )

    @app.post("/api/wheel/spin")
    @login_required
    @limiter.limit("5 per minute")
    def wheel_spin():
        user = User.query.filter_by(id=g.current_user.id).with_for_update().populate_existing().first()
        today = date.today()
        if WheelSpin.query.filter_by(user_id=user.id, spin_date=today).first():
            return jsonify(error="Today's virtual wheel spin has already been used"), 409
        segment, reward = secrets.SystemRandom().choices(
            [("zero", 0), ("25", 25), ("50", 50), ("100", 100), ("250", 250), ("500", 500)],
            weights=[35, 25, 18, 12, 7, 3],
            k=1,
        )[0]
        db.session.add(WheelSpin(user_id=user.id, spin_date=today, segment=segment, reward=reward))
        add_transaction(user, reward, "wheel", f"Daily wheel · {segment}", f"wheel:{user.id}:{today.isoformat()}")
        db.session.commit()
        return jsonify(segment=segment, reward=reward, balance=user.balance)

    @app.post("/api/bonus/daily")
    @login_required
    @limiter.limit("5 per minute")
    def daily_bonus():
        user = User.query.filter_by(id=g.current_user.id).with_for_update().populate_existing().first()
        setting = db.session.get(AppSetting, "daily_bonus_amount")
        amount = int(setting.value) if setting else app.config["DAILY_BONUS_AMOUNT"]
        award = apply_daily_bonus(user, amount)
        if award is None:
            return jsonify(error="Today's bonus has already been claimed"), 409
        db.session.commit()
        return jsonify(award=award, balance=user.balance, streak=user.streak)

    @app.post("/api/games/<slug>/play")
    @login_required
    @limiter.limit("30 per minute")
    def game_play(slug):
        payload = request.get_json(silent=True) or {}
        key = payload.get("idempotencyKey")
        bet = payload.get("bet")
        if not isinstance(key, str) or not 8 <= len(key) <= 80:
            return jsonify(error="A valid idempotency key is required"), 400
        if isinstance(bet, bool) or not isinstance(bet, int):
            return jsonify(error="Bet must be a whole number of coins"), 400
        previous = GameSession.query.filter_by(user_id=g.current_user.id, idempotency_key=key).first()
        if previous:
            return jsonify(session=_session_json(previous, g.current_user.balance))
        game = Game.query.filter_by(slug=slug, is_active=True).first()
        if not game:
            return jsonify(error="Game not found"), 404
        if slug in STATEFUL_GAMES:
            return jsonify(error="Start this game through its interactive round endpoint"), 409
        if bet < game.min_bet or bet > game.max_bet:
            return jsonify(error=f"Bet must be between {game.min_bet} and {game.max_bet}"), 400
        user = User.query.filter_by(id=g.current_user.id).with_for_update().populate_existing().first()
        previous = GameSession.query.filter_by(user_id=user.id, idempotency_key=key).first()
        if previous:
            return jsonify(session=_session_json(previous, user.balance))
        if user.balance < bet:
            return jsonify(error="Not enough coins"), 400
        choice = payload.get("choice")
        if choice is not None and not (
            isinstance(choice, str)
            or isinstance(choice, list) and len(choice) <= 6
            or isinstance(choice, dict) and len(choice) <= 8
        ):
            return jsonify(error="Invalid game choice"), 400
        try:
            result, payout = play_game(user, game, bet, choice)
        except ValueError as error:
            return jsonify(error=str(error)), 400
        session_id = secrets.token_urlsafe(18)
        user.balance -= bet
        db.session.add(Transaction(user_id=user.id, amount=-bet, balance_after=user.balance, kind="game_bet", description=f"{game.title} stake", reference_id=session_id))
        user.balance += payout
        if payout:
            db.session.add(Transaction(user_id=user.id, amount=payout, balance_after=user.balance, kind="game_payout", description=f"{game.title} result", reference_id=session_id))
        user.games_played += 1
        record = GameSession(user_id=user.id, game_id=game.id, idempotency_key=key, bet=bet, payout=payout, result=result)
        db.session.add(record)
        check_achievements(user)
        claim_referral_reward(user)
        db.session.commit()
        return jsonify(session=_session_json(record, user.balance))

    @app.post("/api/games/<slug>/start")
    @login_required
    @limiter.limit("20 per minute")
    def game_start(slug):
        payload = request.get_json(silent=True) or {}
        key, bet = payload.get("idempotencyKey"), payload.get("bet")
        if not isinstance(key, str) or not 8 <= len(key) <= 80:
            return jsonify(error="A valid idempotency key is required"), 400
        if isinstance(bet, bool) or not isinstance(bet, int):
            return jsonify(error="Bet must be a whole number of coins"), 400
        existing = GameSession.query.filter_by(user_id=g.current_user.id, idempotency_key=key).first()
        if existing:
            return jsonify(session=_session_json(existing, g.current_user.balance))
        game = Game.query.filter_by(slug=slug, is_active=True).first()
        if not game:
            return jsonify(error="Game not found"), 404
        if slug not in STATEFUL_GAMES:
            return jsonify(error="This game uses a single-step round"), 409
        if bet < game.min_bet or bet > game.max_bet:
            return jsonify(error=f"Bet must be between {game.min_bet} and {game.max_bet}"), 400
        user = User.query.filter_by(id=g.current_user.id).with_for_update().populate_existing().first()
        existing = GameSession.query.filter_by(user_id=user.id, idempotency_key=key).first()
        if existing:
            return jsonify(session=_session_json(existing, user.balance))
        active_round = GameSession.query.filter_by(user_id=user.id, status="active").first()
        if active_round and slug == "world-league" and active_round.game.slug == "world-league":
            return jsonify(session=_session_json(active_round, user.balance))
        if active_round and slug != "world-league":
            return jsonify(error="Finish your active game round first"), 409
        if user.balance < bet:
            return jsonify(error="Not enough coins"), 400
        try:
            state, result = start_stateful_game(slug, bet, payload.get("choice"))
        except ValueError as error:
            return jsonify(error=str(error)), 400
        if slug == "crash":
            previous_crashes = GameSession.query.join(Game).filter(
                GameSession.user_id == user.id,
                Game.slug == "crash",
                GameSession.status == "completed",
            ).order_by(GameSession.created_at.desc()).limit(8).all()
            result["history"] = [
                float(row.result.get("multiplier", 0))
                for row in previous_crashes
                if isinstance(row.result, dict) and isinstance(row.result.get("multiplier"), (int, float))
            ]
        if slug == "world-league":
            jackpot_setting = db.session.query(AppSetting).filter_by(key="world_league_jackpot_bank").with_for_update().first()
            if jackpot_setting is None:
                jackpot_setting = AppSetting(key="world_league_jackpot_bank", value="5000")
                db.session.add(jackpot_setting)
            result["jackpotBank"] = int(jackpot_setting.value)
        record = GameSession(
            user_id=user.id,
            game_id=game.id,
            idempotency_key=key,
            bet=bet,
            payout=0,
            result=result,
            state=state,
            status="active",
        )
        user.balance -= bet
        db.session.add(record)
        db.session.flush()
        db.session.add(Transaction(
            user_id=user.id,
            amount=-bet,
            balance_after=user.balance,
            kind="game_bet",
            description=f"{game.title} stake",
            reference_id=str(record.id),
        ))
        db.session.commit()
        return jsonify(session=_session_json(record, user.balance))

    @app.get("/api/games/active")
    @login_required
    def active_game_sessions():
        rows = GameSession.query.filter_by(user_id=g.current_user.id, status="active").order_by(GameSession.created_at.desc()).all()
        return jsonify(sessions=[_session_json(row, g.current_user.balance) for row in rows])

    @app.get("/api/game-sessions/<int:session_id>")
    @login_required
    def game_session_status(session_id):
        record = GameSession.query.filter_by(id=session_id, user_id=g.current_user.id).with_for_update().first()
        if not record:
            return jsonify(error="Game session not found"), 404
        if record.status == "active" and record.game.slug == "crash" and isinstance(record.state, dict):
            state = copy.deepcopy(record.state)
            elapsed = max(0, time.time() - state["startedAt"])
            current = round(1 + elapsed * 0.35, 2)
            if current >= state["crashPoint"]:
                result = {
                    "stage": "crashed",
                    "multiplier": state["crashPoint"],
                    "crashPoint": state["crashPoint"],
                    "message": "The multiplier crashed before cash out.",
                    "history": list(record.result.get("history", []))[-7:] + [state["crashPoint"]],
                }
                record.status = "completed"
                record.result = result
                record.state = {"actionKeys": list(state.get("actionKeys", []))}
                record.payout = 0
                user = User.query.filter_by(id=g.current_user.id).with_for_update().populate_existing().first()
                user.games_played += 1
                check_achievements(user)
                claim_referral_reward(user)
                db.session.commit()
            else:
                result = {**record.result, "multiplier": current}
                return jsonify(session={**_session_json(record, g.current_user.balance), "result": result})
        return jsonify(session=_session_json(record, g.current_user.balance))

    @app.post("/api/game-sessions/<int:session_id>/action")
    @login_required
    @limiter.limit("60 per minute")
    def game_action(session_id):
        payload = request.get_json(silent=True) or {}
        action_key = payload.get("actionKey")
        action = payload.get("action")
        if not isinstance(action_key, str) or not 8 <= len(action_key) <= 80:
            return jsonify(error="A valid action key is required"), 400
        if not isinstance(action, str) or len(action) > 16:
            return jsonify(error="Invalid game action"), 400
        record = GameSession.query.filter_by(id=session_id, user_id=g.current_user.id).with_for_update().first()
        if not record:
            return jsonify(error="Game session not found"), 404
        if isinstance(record.state, dict) and action_key in record.state.get("actionKeys", []):
            return jsonify(session=_session_json(record, g.current_user.balance))
        if record.status != "active" or not isinstance(record.state, dict):
            return jsonify(error="This game round is already complete"), 409
        user = User.query.filter_by(id=g.current_user.id).with_for_update().populate_existing().first()
        round_state = copy.deepcopy(record.state)
        try:
            state, result, payout, complete, extra_bet = advance_stateful_game(
                record.game.slug, round_state, record.result, record.bet, action, payload.get("choice")
            )
        except ValueError as error:
            return jsonify(error=str(error)), 400
        if record.game.slug == "world-league" and action == "jackpot" and complete:
            jackpot_setting = db.session.query(AppSetting).filter_by(key="world_league_jackpot_bank").with_for_update().first()
            if jackpot_setting is None:
                jackpot_setting = AppSetting(key="world_league_jackpot_bank", value="5000")
                db.session.add(jackpot_setting)
            bank_before = int(jackpot_setting.value)
            if result.get("jackpotWon"):
                payout = bank_before // 2
                jackpot_setting.value = str(bank_before - payout)
                result["jackpotPayout"] = payout
                result["jackpotBank"] = bank_before - payout
            else:
                payout = 0
                result["jackpotPayout"] = 0
                result["jackpotBank"] = bank_before
        if record.game.slug == "world-league" and complete and result.get("stage") in ("lost", "jackpot-loss"):
            jackpot_setting = db.session.query(AppSetting).filter_by(key="world_league_jackpot_bank").with_for_update().first()
            if jackpot_setting is None:
                jackpot_setting = AppSetting(key="world_league_jackpot_bank", value="5000")
                db.session.add(jackpot_setting)
            project_balance = db.session.query(AppSetting).filter_by(key="world_league_project_balance").with_for_update().first()
            if project_balance is None:
                project_balance = AppSetting(key="world_league_project_balance", value="0")
                db.session.add(project_balance)
            jackpot_share = record.bet * 80 // 100
            project_share = record.bet - jackpot_share
            jackpot_setting.value = str(int(jackpot_setting.value) + jackpot_share)
            project_balance.value = str(int(project_balance.value) + project_share)
            result["lossToJackpot"] = jackpot_share
            result["jackpotBank"] = int(jackpot_setting.value)
        if record.game.slug == "crash" and complete:
            previous_history = record.result.get("history", []) if isinstance(record.result, dict) else []
            valid_history = [value for value in previous_history if isinstance(value, (int, float))]
            result["history"] = valid_history[-7:] + [float(result["multiplier"])]
        if extra_bet and user.balance < extra_bet:
            return jsonify(error="Not enough coins for this action"), 400
        if extra_bet:
            user.balance -= extra_bet
            record.bet += extra_bet
            db.session.add(Transaction(
                user_id=user.id,
                amount=-extra_bet,
                balance_after=user.balance,
                kind="game_bet",
                description=f"{record.game.title} additional stake",
                reference_id=f"{record.id}:extra:{action_key[:40]}",
            ))
        state.setdefault("actionKeys", []).append(action_key)
        record.result = result
        if complete:
            record.status = "completed"
            record.state = {"actionKeys": list(state["actionKeys"])}
            record.payout = payout
            if payout:
                user.balance += payout
                db.session.add(Transaction(
                    user_id=user.id,
                    amount=payout,
                    balance_after=user.balance,
                    kind="game_payout",
                    description=f"{record.game.title} result",
                    reference_id=str(record.id),
                ))
            user.games_played += 1
            check_achievements(user)
            claim_referral_reward(user)
        else:
            record.state = dict(state)
        db.session.commit()
        return jsonify(session=_session_json(record, user.balance))

    @app.get("/api/games/history")
    @login_required
    def game_history():
        rows = GameSession.query.filter_by(user_id=g.current_user.id, status="completed").order_by(GameSession.created_at.desc()).limit(20).all()
        return jsonify(history=[{"game": x.game.title, "bet": x.bet, "payout": x.payout, "result": x.result, "createdAt": x.created_at.isoformat()} for x in rows])

    @app.get("/api/tournaments")
    @login_required
    def tournament_list():
        settle_expired_tournaments()
        db.session.commit()
        now = datetime.now(timezone.utc)
        entries = Tournament.query.filter_by(is_active=True).filter(Tournament.ends_at > now).order_by(Tournament.ends_at).all()
        response = []
        for tournament in entries:
            participants = TournamentEntry.query.filter_by(tournament_id=tournament.id).all()
            scores = []
            for entry in participants:
                total = GameSession.query.filter(
                    GameSession.user_id == entry.user_id,
                    GameSession.created_at >= tournament.starts_at,
                    GameSession.created_at <= tournament.ends_at,
                ).count()
                participant = db.session.get(User, entry.user_id)
                scores.append((total, entry.user_id, participant.first_name))
            scores.sort(key=lambda item: (-item[0], item[1]))
            joined = next((entry for entry in participants if entry.user_id == g.current_user.id), None)
            position = next((index + 1 for index, (_, uid, _) in enumerate(scores) if uid == g.current_user.id), None)
            leaders = [
                {"rank": index + 1, "firstName": first_name, "score": score, "isYou": uid == g.current_user.id}
                for index, (score, uid, first_name) in enumerate(scores[:5])
            ]
            if position and position > 5:
                own_score = next(item for item in scores if item[1] == g.current_user.id)
                leaders.append({"rank": position, "firstName": own_score[2], "score": own_score[0], "isYou": True})
            response.append({
                "slug": tournament.slug, "title": tournament.title, "description": tournament.description,
                "prize": tournament.prize, "endsAt": tournament.ends_at.isoformat(),
                "joined": joined is not None, "participants": len(participants), "position": position,
                "leaderboard": leaders,
            })
        return jsonify(tournaments=response)

    @app.post("/api/tournaments/<slug>/join")
    @login_required
    def tournament_join(slug):
        tournament = Tournament.query.filter_by(slug=slug, is_active=True).first()
        if not tournament:
            return jsonify(error="Tournament is not open"), 404
        ends_at = tournament.ends_at
        if ends_at and ends_at.tzinfo is None:
            ends_at = ends_at.replace(tzinfo=timezone.utc)
        if not ends_at or ends_at <= datetime.now(timezone.utc):
            return jsonify(error="Tournament is not open"), 404
        if TournamentEntry.query.filter_by(tournament_id=tournament.id, user_id=g.current_user.id).first():
            return jsonify(error="You have already joined"), 409
        db.session.add(TournamentEntry(tournament_id=tournament.id, user_id=g.current_user.id))
        db.session.commit()
        return jsonify(joined=True)

    @app.post("/api/promos/activate")
    @login_required
    @limiter.limit("10 per minute")
    def activate_promo():
        payload = request.get_json(silent=True) or {}
        code = payload.get("code")
        if not isinstance(code, str) or not 3 <= len(code) <= 32:
            return jsonify(error="Enter a valid promo code"), 400
        promo = PromoCode.query.filter_by(code=code.strip().upper(), is_active=True).with_for_update().first()
        now = datetime.now(timezone.utc)
        if not promo or promo.uses >= promo.max_uses or (promo.expires_at and promo.expires_at < now):
            return jsonify(error="Promo code is invalid or expired"), 404
        if PromoActivation.query.filter_by(user_id=g.current_user.id, promo_code_id=promo.id).first():
            return jsonify(error="You have already used this promo code"), 409
        db.session.add(PromoActivation(user_id=g.current_user.id, promo_code_id=promo.id))
        promo.uses += 1
        add_transaction(g.current_user, promo.reward, "promo", f"Promo code {promo.code}", f"promo:{g.current_user.id}:{promo.id}")
        db.session.commit()
        return jsonify(award=promo.reward, balance=g.current_user.balance)

    @app.get("/api/tasks")
    @login_required
    def tasks():
        entries = Task.query.filter_by(is_active=True).all()
        completed_ids = {row.task_id for row in UserTask.query.filter_by(user_id=g.current_user.id).all()}
        return jsonify(tasks=[{
            "id": x.id,
            "title": x.title,
            "description": x.description,
            "reward": x.reward,
            "requiredGames": x.required_games,
            "progress": min(g.current_user.games_played, x.required_games),
            "canClaim": g.current_user.games_played >= x.required_games,
            "completed": x.id in completed_ids,
        } for x in entries])

    @app.post("/api/tasks/<int:task_id>/claim")
    @login_required
    def claim_task(task_id):
        task = Task.query.filter_by(id=task_id, is_active=True).first()
        if not task:
            return jsonify(error="Task not found"), 404
        if g.current_user.games_played < task.required_games:
            return jsonify(error=f"Play {task.required_games} games to complete this challenge"), 409
        if UserTask.query.filter_by(user_id=g.current_user.id, task_id=task.id).first():
            return jsonify(error="Task reward already claimed"), 409
        db.session.add(UserTask(user_id=g.current_user.id, task_id=task.id))
        add_transaction(g.current_user, task.reward, "task", f"Task: {task.title}", f"task:{g.current_user.id}:{task.id}")
        db.session.commit()
        return jsonify(award=task.reward, balance=g.current_user.balance)

    @app.get("/api/referrals")
    @login_required
    def referrals():
        invitees = Referral.query.filter_by(inviter_id=g.current_user.id).all()
        return jsonify(count=len(invitees), rewarded=sum(1 for item in invitees if item.reward_granted), rewardPerInvite=200, referralCode=g.current_user.telegram_id)

    register_admin_routes(app)

    return app


def _session_json(record, balance):
    result = record.result
    if record.game.slug == "mines" and record.status == "active" and isinstance(result, dict):
        revealed = {
            index
            for index in result.get("revealed", [])
            if isinstance(index, int) and not isinstance(index, bool) and 0 <= index < 25
        }
        result = {
            **result,
            "grid": ["safe" if index in revealed else "covered" for index in range(25)],
        }
    return {"id": record.id, "game": record.game.slug, "bet": record.bet, "payout": record.payout, "net": record.payout - record.bet, "result": result, "balance": balance, "status": record.status}


def register_admin_routes(app):
    @app.post("/api/admin/login")
    @limiter.limit("5 per minute")
    def admin_login():
        payload = request.get_json(silent=True) or {}
        username = payload.get("username", "")
        password = payload.get("password", "")
        expected_user = app.config["ADMIN_USERNAME"]
        expected_password = app.config["ADMIN_PASSWORD"]
        if not expected_user or not expected_password or not secrets.compare_digest(str(username), expected_user) or not secrets.compare_digest(str(password), expected_password):
            return jsonify(error="Invalid admin credentials or admin is not configured"), 401
        session.clear()
        session["is_admin"] = True
        return jsonify(ok=True)

    @app.post("/api/admin/logout")
    @admin_required
    def admin_logout():
        session.clear()
        return jsonify(ok=True)

    @app.get("/api/admin/overview")
    @admin_required
    def admin_overview():
        project_balance = db.session.get(AppSetting, "world_league_project_balance")
        return jsonify(
            users=User.query.count(),
            games=GameSession.query.count(),
            transactions=Transaction.query.count(),
            coins=db.session.query(func.coalesce(func.sum(User.balance), 0)).scalar(),
            projectBalance=int(project_balance.value) if project_balance else 0,
        )

    @app.get("/api/admin/users")
    @admin_required
    def admin_users():
        query = User.query
        telegram_id = request.args.get("telegramId", "").strip()
        if telegram_id:
            query = query.filter(User.telegram_id.like(f"%{telegram_id}%"))
        rows = query.order_by(User.created_at.desc()).limit(100).all()
        return jsonify(users=[{"id": x.id, "telegramId": x.telegram_id, "firstName": x.first_name, "balance": x.balance, "gamesPlayed": x.games_played, "blocked": x.is_blocked} for x in rows])

    @app.post("/api/admin/users/<int:user_id>/block")
    @admin_required
    def admin_block_user(user_id):
        user = db.session.get(User, user_id)
        if not user:
            return jsonify(error="User not found"), 404
        user.is_blocked = not user.is_blocked
        db.session.commit()
        return jsonify(blocked=user.is_blocked)

    @app.get("/api/admin/transactions")
    @admin_required
    def admin_transactions():
        rows = Transaction.query.order_by(Transaction.created_at.desc()).limit(100).all()
        return jsonify(transactions=[{"telegramId": x.user.telegram_id, "amount": x.amount, "kind": x.kind, "description": x.description, "createdAt": x.created_at.isoformat()} for x in rows])

    @app.post("/api/admin/promos")
    @admin_required
    def admin_create_promo():
        payload = request.get_json(silent=True) or {}
        code = payload.get("code")
        reward, max_uses = payload.get("reward"), payload.get("maxUses", 100)
        if not isinstance(code, str) or not 3 <= len(code.strip()) <= 32 or isinstance(reward, bool) or not isinstance(reward, int) or not 1 <= reward <= 100000 or isinstance(max_uses, bool) or not isinstance(max_uses, int) or not 1 <= max_uses <= 100000:
            return jsonify(error="Provide a code, reward (1-100000), and maxUses (1-100000)"), 400
        normalized = code.strip().upper()
        if PromoCode.query.filter_by(code=normalized).first():
            return jsonify(error="Promo code already exists"), 409
        promo = PromoCode(code=normalized, reward=reward, max_uses=max_uses)
        db.session.add(promo)
        db.session.commit()
        return jsonify(code=promo.code, reward=promo.reward), 201

    @app.get("/api/admin/promos")
    @admin_required
    def admin_promos():
        return jsonify(promos=[{"code": x.code, "reward": x.reward, "uses": x.uses, "maxUses": x.max_uses, "active": x.is_active} for x in PromoCode.query.order_by(PromoCode.id.desc()).all()])

    @app.put("/api/admin/settings/daily-bonus")
    @admin_required
    def admin_daily_bonus():
        payload = request.get_json(silent=True) or {}
        amount = payload.get("amount")
        if isinstance(amount, bool) or not isinstance(amount, int) or not 1 <= amount <= 100000:
            return jsonify(error="Amount must be between 1 and 100000"), 400
        setting = db.session.get(AppSetting, "daily_bonus_amount")
        if setting is None:
            setting = AppSetting(key="daily_bonus_amount", value=str(amount))
            db.session.add(setting)
        else:
            setting.value = str(amount)
        db.session.commit()
        return jsonify(amount=amount)

    @app.post("/api/admin/tasks")
    @admin_required
    def admin_create_task():
        payload = request.get_json(silent=True) or {}
        title, description, reward = payload.get("title"), payload.get("description"), payload.get("reward")
        required_games = payload.get("requiredGames", 1)
        if not isinstance(title, str) or not title.strip() or not isinstance(description, str) or not description.strip() or isinstance(reward, bool) or not isinstance(reward, int) or not 1 <= reward <= 100000 or isinstance(required_games, bool) or not isinstance(required_games, int) or not 1 <= required_games <= 1000:
            return jsonify(error="Provide a title, description, reward (1-100000), and requiredGames (1-1000)"), 400
        task = Task(title=title.strip()[:100], description=description.strip()[:200], reward=reward, required_games=required_games)
        db.session.add(task)
        db.session.commit()
        return jsonify(id=task.id, title=task.title), 201

    @app.get("/api/admin/referrals")
    @admin_required
    def admin_referrals():
        return jsonify(referrals=Referral.query.count(), rewarded=Referral.query.filter_by(reward_granted=True).count())


if __name__ == "__main__":
    create_app().run(host="127.0.0.1", port=int(os.getenv("PORT", "5000")), debug=os.getenv("APP_ENV") != "production")
