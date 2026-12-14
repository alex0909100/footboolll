from datetime import datetime, timezone

from extensions import db
from sqlalchemy import false


def utcnow():
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    telegram_id = db.Column(db.String(32), unique=True, nullable=False, index=True)
    first_name = db.Column(db.String(80), nullable=False, default="Champion")
    last_name = db.Column(db.String(80), nullable=False, default="")
    username = db.Column(db.String(80))
    photo_url = db.Column(db.String(500))
    balance = db.Column(db.Integer, nullable=False, default=1000)
    games_played = db.Column(db.Integer, nullable=False, default=0)
    streak = db.Column(db.Integer, nullable=False, default=0)
    last_daily_date = db.Column(db.Date)
    is_blocked = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    transactions = db.relationship("Transaction", back_populates="user")
    game_sessions = db.relationship("GameSession", back_populates="user")


class Transaction(db.Model):
    __tablename__ = "transactions"
    __table_args__ = (
        db.UniqueConstraint("reference_id", "kind", name="uq_transaction_reference_kind"),
        db.Index("ix_transaction_user_created", "user_id", "created_at"),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    amount = db.Column(db.Integer, nullable=False)
    balance_after = db.Column(db.Integer, nullable=False)
    kind = db.Column(db.String(32), nullable=False)
    description = db.Column(db.String(160), nullable=False)
    reference_id = db.Column(db.String(80), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    user = db.relationship("User", back_populates="transactions")


class Game(db.Model):
    __tablename__ = "games"

    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(40), unique=True, nullable=False)
    title = db.Column(db.String(80), nullable=False)
    description = db.Column(db.String(240), nullable=False)
    min_bet = db.Column(db.Integer, nullable=False, default=10)
    max_bet = db.Column(db.Integer, nullable=False, default=500)
    is_active = db.Column(db.Boolean, nullable=False, default=True)


class GameSession(db.Model):
    __tablename__ = "game_sessions"
    __table_args__ = (db.UniqueConstraint("user_id", "idempotency_key", name="uq_game_idempotency"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    game_id = db.Column(db.Integer, db.ForeignKey("games.id"), nullable=False)
    idempotency_key = db.Column(db.String(80), nullable=False)
    bet = db.Column(db.Integer, nullable=False)
    payout = db.Column(db.Integer, nullable=False)
    result = db.Column(db.JSON, nullable=False)
    state = db.Column(db.JSON)
    status = db.Column(db.String(16), nullable=False, default="completed", server_default="completed", index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    user = db.relationship("User", back_populates="game_sessions")
    game = db.relationship("Game")


class WheelSpin(db.Model):
    __tablename__ = "wheel_spins"
    __table_args__ = (db.UniqueConstraint("user_id", "spin_date", name="uq_wheel_user_date"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    spin_date = db.Column(db.Date, nullable=False)
    segment = db.Column(db.String(32), nullable=False)
    reward = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)


class DailyBonus(db.Model):
    __tablename__ = "daily_bonuses"
    __table_args__ = (db.UniqueConstraint("user_id", "bonus_date", name="uq_daily_user_date"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    bonus_date = db.Column(db.Date, nullable=False)
    amount = db.Column(db.Integer, nullable=False)
    streak = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)


class PromoCode(db.Model):
    __tablename__ = "promo_codes"

    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(32), unique=True, nullable=False)
    reward = db.Column(db.Integer, nullable=False)
    max_uses = db.Column(db.Integer, nullable=False, default=100)
    uses = db.Column(db.Integer, nullable=False, default=0)
    expires_at = db.Column(db.DateTime(timezone=True))
    is_active = db.Column(db.Boolean, nullable=False, default=True)


class PromoActivation(db.Model):
    __tablename__ = "promo_activations"
    __table_args__ = (db.UniqueConstraint("user_id", "promo_code_id", name="uq_promo_user"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    promo_code_id = db.Column(db.Integer, db.ForeignKey("promo_codes.id"), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)


class Referral(db.Model):
    __tablename__ = "referrals"
    __table_args__ = (
        db.UniqueConstraint("invitee_id", name="uq_referral_invitee"),
        db.CheckConstraint("inviter_id != invitee_id", name="ck_referral_not_self"),
    )

    id = db.Column(db.Integer, primary_key=True)
    inviter_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    invitee_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    reward_granted = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)


class Achievement(db.Model):
    __tablename__ = "achievements"

    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(40), unique=True, nullable=False)
    title = db.Column(db.String(80), nullable=False)
    description = db.Column(db.String(180), nullable=False)
    reward = db.Column(db.Integer, nullable=False, default=0)


class UserAchievement(db.Model):
    __tablename__ = "user_achievements"
    __table_args__ = (db.UniqueConstraint("user_id", "achievement_id", name="uq_user_achievement"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    achievement_id = db.Column(db.Integer, db.ForeignKey("achievements.id"), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    achievement = db.relationship("Achievement")


class Task(db.Model):
    __tablename__ = "tasks"

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(100), nullable=False)
    description = db.Column(db.String(200), nullable=False)
    reward = db.Column(db.Integer, nullable=False, default=0)
    required_games = db.Column(db.Integer, nullable=False, default=1, server_default="1")
    is_active = db.Column(db.Boolean, nullable=False, default=True)


class UserTask(db.Model):
    __tablename__ = "user_tasks"
    __table_args__ = (db.UniqueConstraint("user_id", "task_id", name="uq_user_task"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    task_id = db.Column(db.Integer, db.ForeignKey("tasks.id"), nullable=False)
    completed_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)


class AdminUser(db.Model):
    __tablename__ = "admin_users"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)


class Tournament(db.Model):
    __tablename__ = "tournaments"

    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(40), unique=True, nullable=False)
    title = db.Column(db.String(100), nullable=False)
    description = db.Column(db.String(240), nullable=False)
    prize = db.Column(db.Integer, nullable=False, default=0)
    starts_at = db.Column(db.DateTime(timezone=True), nullable=False)
    ends_at = db.Column(db.DateTime(timezone=True), nullable=False)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    is_settled = db.Column(db.Boolean, nullable=False, default=False, server_default=false())


class TournamentEntry(db.Model):
    __tablename__ = "tournament_entries"
    __table_args__ = (db.UniqueConstraint("tournament_id", "user_id", name="uq_tournament_user"),)

    id = db.Column(db.Integer, primary_key=True)
    tournament_id = db.Column(db.Integer, db.ForeignKey("tournaments.id"), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    prize_awarded = db.Column(db.Integer, nullable=False, default=0, server_default="0")


class AppSetting(db.Model):
    __tablename__ = "app_settings"

    key = db.Column(db.String(80), primary_key=True)
    value = db.Column(db.String(200), nullable=False)
