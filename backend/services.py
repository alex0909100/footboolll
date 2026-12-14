import secrets
from datetime import date, datetime, timedelta, timezone

from flask import current_app

from extensions import db
from models import (
    Achievement,
    AppSetting,
    DailyBonus,
    Game,
    GameSession,
    PromoActivation,
    PromoCode,
    Referral,
    Transaction,
    User,
    UserAchievement,
    Tournament,
    TournamentEntry,
    UserTask,
)


GAME_SEEDS = [
    ("world-league", "Лига Мира", "Пройди десять команд и выиграй долю общего джекпота.", 10, 500),
    ("luxe-slots", "The Luxe Slots", "Football reels, paylines and bonus spins.", 10, 500),
    ("cascading-slots", "CASCADING SLOTS 5×5", "Лови серии выигрышей, когда футбольные символы каскадом падают по игровым линиям.", 10, 500),
    ("cluster-pays", "CLUSTER PAYS 5×5", "Собирай группы одинаковых футбольных символов и выигрывай виртуальные FC.", 10, 500),
    ("egypt-treasures", "Egypt Treasures", "Five reels, ten paylines and Scatter bonuses.", 10, 500),
    ("crash", "Crash", "Watch the multiplier rise and cash out in time.", 10, 500),
    ("blackjack", "Blackjack", "Play your hand against the dealer.", 10, 500),
    ("mines", "Mines", "Reveal safe cells and cash out before a mine.", 10, 500),
    ("dice", "Dice", "Roll five dice against bots and compete for a virtual prize pool.", 10, 500),
    ("rock-paper-scissors", "Rock Paper Scissors", "Choose a move and challenge the keeper.", 10, 500),
    ("turtle-race", "Turtle Race", "Pick a racer and watch the three-lane finish.", 10, 500),
    ("minedrop", "Minedrop", "Guide the ball through a football-themed drop field.", 10, 500),
    ("slon-poker", "SlonPoker", "Texas Hold'em demo tables with virtual coins.", 10, 500),
]


def seed_data():
    active_slugs = {slug for slug, *_ in GAME_SEEDS}
    jackpot_setting = db.session.get(AppSetting, "world_league_jackpot_bank")
    if jackpot_setting is None:
        db.session.add(AppSetting(key="world_league_jackpot_bank", value="5000"))
    project_balance = db.session.get(AppSetting, "world_league_project_balance")
    if project_balance is None:
        db.session.add(AppSetting(key="world_league_project_balance", value="0"))
    for existing_game in Game.query.all():
        existing_game.is_active = existing_game.slug in active_slugs
    legacy_events = Tournament.query.filter(
        Tournament.slug.in_(("daily-kickoff", "champions-cup"))
    ).all()
    for event in legacy_events:
        event.is_active = False
        event.is_settled = True
    for slug, title, description, minimum, maximum in GAME_SEEDS:
        if not Game.query.filter_by(slug=slug).first():
            db.session.add(Game(slug=slug, title=title, description=description, min_bet=minimum, max_bet=maximum))
    achievements = [
        ("first-match", "First Match", "Play your first game", 25),
        ("hat-trick", "Hat-trick", "Play 3 games", 50),
        ("daily-streak", "On a Roll", "Claim the daily bonus 3 days in a row", 75),
    ]
    for code, title, description, reward in achievements:
        if not Achievement.query.filter_by(code=code).first():
            db.session.add(Achievement(code=code, title=title, description=description, reward=reward))
    now = datetime.now(timezone.utc)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    daily_slug = f"daily-{day_start:%Y%m%d}"
    if not Tournament.query.filter_by(slug=daily_slug).first():
        db.session.add(Tournament(
            slug=daily_slug,
            title="Daily Kickoff",
            description="Play matches today and climb the daily table.",
            prize=2500,
            starts_at=day_start,
            ends_at=day_start + timedelta(days=1),
        ))
    has_weekly_event = Tournament.query.filter(
        Tournament.slug.like("champions-%"), Tournament.ends_at > now
    ).first()
    if not has_weekly_event:
        db.session.add(Tournament(
            slug=f"champions-{day_start:%Y%m%d}",
            title="Champions Cup",
            description="A week of football. Make every match count.",
            prize=10000,
            starts_at=now,
            ends_at=now + timedelta(days=7),
        ))
    if not AppSetting.query.filter_by(key="daily_bonus_amount").first():
        db.session.add(AppSetting(key="daily_bonus_amount", value="100"))
    db.session.commit()


def settle_expired_tournaments():
    now = datetime.now(timezone.utc)
    expired = Tournament.query.filter(
        Tournament.is_active.is_(True), Tournament.ends_at <= now
    ).with_for_update().all()
    for tournament in expired:
        entries = TournamentEntry.query.filter_by(tournament_id=tournament.id).all()
        scores = []
        for entry in entries:
            score = GameSession.query.filter(
                GameSession.user_id == entry.user_id,
                GameSession.created_at >= tournament.starts_at,
                GameSession.created_at <= tournament.ends_at,
            ).count()
            if score:
                scores.append((score, entry.user_id, entry))
        scores.sort(key=lambda item: (-item[0], item[1]))
        winners = scores[:3]
        weights = [6, 3, 1][:len(winners)]
        weight_total = sum(weights)
        remaining_prize = tournament.prize
        for index, (_, user_id, entry) in enumerate(winners):
            award = remaining_prize if index == len(winners) - 1 else tournament.prize * weights[index] // weight_total
            remaining_prize -= award
            entry.prize_awarded = award
            add_transaction(
                db.session.get(User, user_id),
                award,
                "tournament",
                f"Tournament prize: {tournament.title}",
                f"tournament:{tournament.id}:{user_id}",
            )
        tournament.is_active = False
        tournament.is_settled = True


def add_transaction(user, amount, kind, description, reference_id):
    if amount == 0:
        return
    user.balance += amount
    db.session.add(
        Transaction(
            user_id=user.id,
            amount=amount,
            balance_after=user.balance,
            kind=kind,
            description=description,
            reference_id=reference_id,
        )
    )


def attach_referral(invitee, inviter_telegram_id):
    inviter = User.query.filter_by(telegram_id=str(inviter_telegram_id)).first()
    if not inviter or inviter.id == invitee.id or Referral.query.filter_by(invitee_id=invitee.id).first():
        return False
    db.session.add(Referral(inviter_id=inviter.id, invitee_id=invitee.id))
    db.session.commit()
    return True


SYMBOLS = [
    {"name": "Ball", "icon": "⚽", "weight": 30},
    {"name": "Boot", "icon": "👟", "weight": 20},
    {"name": "Cup", "icon": "🏆", "weight": 8},
    {"name": "Gloves", "icon": "🧤", "weight": 14},
    {"name": "Medal", "icon": "🥇", "weight": 12},
    {"name": "Jersey", "icon": "👕", "weight": 16},
]


def _slot_round(rows, cols, lines, scatter_enabled=False):
    rng = secrets.SystemRandom()
    symbols = SYMBOLS + ([{"name": "Scatter", "icon": "⭐", "weight": 4}] if scatter_enabled else [])
    grid = [[rng.choices(symbols, weights=[item["weight"] for item in symbols], k=1)[0] for _ in range(cols)] for _ in range(rows)]
    paytable = {"Ball": 2, "Boot": 3, "Cup": 10, "Gloves": 4, "Medal": 5, "Jersey": 3}
    line_wins = []
    for line_index, line in enumerate(lines, start=1):
        symbol = grid[line[0]][0]
        if symbol["name"] == "Scatter":
            continue
        count = 1
        for column in range(1, cols):
            candidate = grid[line[column]][column]
            if candidate["name"] != symbol["name"]:
                break
            count += 1
        if count >= 3:
            multiplier = paytable[symbol["name"]] * (count - 2)
            line_wins.append({"line": line_index, "symbol": symbol["icon"], "count": count, "multiplier": multiplier})
    scatter_count = sum(item["name"] == "Scatter" for row in grid for item in row)
    scatter_multiplier = 10 if scatter_count >= 3 else 0
    total_multiplier = sum(item["multiplier"] for item in line_wins) + scatter_multiplier
    return {
        "grid": [[item["icon"] for item in row] for row in grid],
        "lineWins": line_wins,
        "scatterCount": scatter_count,
        "scatterMultiplier": scatter_multiplier,
        "multiplier": total_multiplier,
    }


def find_cluster_pays_clusters(grid, minimum_cluster=5):
    if len(grid) != 5 or any(len(row) != 5 for row in grid):
        raise ValueError("Cluster Pays board must be a 5x5 grid")
    if isinstance(minimum_cluster, bool) or not isinstance(minimum_cluster, int) or not 1 <= minimum_cluster <= 25:
        raise ValueError("Minimum cluster size must be from 1 to 25")

    visited = set()
    clusters = []
    for row in range(5):
        for column in range(5):
            start = row * 5 + column
            if start in visited:
                continue
            symbol = grid[row][column]
            component = []
            pending = [start]
            visited.add(start)
            while pending:
                index = pending.pop()
                component.append(index)
                current_row, current_column = divmod(index, 5)
                for next_row, next_column in (
                    (current_row - 1, current_column),
                    (current_row + 1, current_column),
                    (current_row, current_column - 1),
                    (current_row, current_column + 1),
                ):
                    if not (0 <= next_row < 5 and 0 <= next_column < 5):
                        continue
                    next_index = next_row * 5 + next_column
                    if next_index not in visited and grid[next_row][next_column] == symbol:
                        visited.add(next_index)
                        pending.append(next_index)
            if len(component) >= minimum_cluster:
                clusters.append({
                    "symbol": symbol,
                    "count": len(component),
                    "cells": sorted(component),
                })
    return clusters


def cluster_pays_public_config(config):
    return {
        "rows": config["rows"],
        "columns": config["columns"],
        "minimumCluster": config["minimum_cluster"],
        "jackpotDisplay": config["jackpot_display"],
        "symbols": [
            {
                "id": symbol["id"],
                "label": symbol["label"],
                "payoutMultiplier": symbol["payout_multiplier"],
            }
            for symbol in config["symbols"]
        ],
        "sizeMultipliers": [
            {"count": int(count), "multiplier": multiplier}
            for count, multiplier in sorted(config["size_multipliers"].items(), key=lambda entry: int(entry[0]))
        ],
    }


def _cluster_pays_round(bet, config, rng=None):
    rows, columns = config["rows"], config["columns"]
    if rows != 5 or columns != 5:
        raise ValueError("Cluster Pays is configured for a 5x5 board")
    symbols = config["symbols"]
    if not symbols or any(symbol["weight"] <= 0 for symbol in symbols):
        raise ValueError("Cluster Pays symbols must have positive configured weights")

    random_source = rng or secrets.SystemRandom()
    symbol_ids = [symbol["id"] for symbol in symbols]
    weights = [symbol["weight"] for symbol in symbols]
    flat_grid = random_source.choices(symbol_ids, weights=weights, k=rows * columns)
    grid = [flat_grid[row * columns:(row + 1) * columns] for row in range(rows)]
    payouts_by_symbol = {symbol["id"]: symbol["payout_multiplier"] for symbol in symbols}
    clusters = find_cluster_pays_clusters(grid, config["minimum_cluster"])
    total_payout = 0
    for cluster in clusters:
        size_multiplier = config["size_multipliers"].get(str(cluster["count"]))
        if size_multiplier is None:
            raise ValueError(f"No Cluster Pays multiplier configured for a {cluster['count']}-symbol cluster")
        multiplier = round(payouts_by_symbol[cluster["symbol"]] * size_multiplier, 2)
        cluster["multiplier"] = multiplier
        cluster["payout"] = int(bet * multiplier)
        total_payout += cluster["payout"]

    total_multiplier = round(total_payout / bet, 2) if bet else 0
    result = {
        "grid": grid,
        "clusters": clusters,
        "clusterCount": len(clusters),
        "minCluster": config["minimum_cluster"],
        "multiplier": total_multiplier,
        "totalPayout": total_payout,
        "jackpotDisplay": config["jackpot_display"],
        "message": "Winning clusters found." if clusters else "No winning clusters this round.",
    }
    return result, total_payout


def cascading_slots_public_config(config):
    return {
        "rows": config["rows"],
        "columns": config["columns"],
        "jackpotDisplay": config["jackpot_display"],
        "maxCascades": config["max_cascades"],
        "maxMultiplier": config["max_multiplier"],
        "paylines": config["paylines"],
        "symbols": [
            {
                "id": symbol["id"],
                "label": symbol["label"],
                "payouts": [
                    {"count": int(count), "multiplier": multiplier}
                    for count, multiplier in sorted(symbol["payouts"].items(), key=lambda entry: int(entry[0]))
                ],
            }
            for symbol in config["symbols"]
        ],
    }


def _find_cascading_slot_wins(grid, config, bet, cascade_multiplier):
    symbols = {symbol["id"]: symbol for symbol in config["symbols"]}
    wins = []
    for line_index, line in enumerate(config["paylines"], start=1):
        symbol_id = grid[line[0]][0]
        count = 1
        for column in range(1, config["columns"]):
            if grid[line[column]][column] != symbol_id:
                break
            count += 1
        if count < 3:
            continue
        symbol = symbols.get(symbol_id)
        if symbol is None or str(count) not in symbol["payouts"]:
            raise ValueError(f"No Cascading Slots payout configured for {symbol_id} with {count} symbols")
        symbol_multiplier = symbol["payouts"][str(count)]
        multiplier = round(symbol_multiplier * cascade_multiplier, 2)
        wins.append({
            "line": line_index,
            "symbol": symbol_id,
            "count": count,
            "symbolMultiplier": symbol_multiplier,
            "cascadeMultiplier": cascade_multiplier,
            "multiplier": multiplier,
            "payout": int(bet * multiplier),
            "cells": [line[column] * config["columns"] + column for column in range(count)],
        })
    return wins


def _cascade_drop_grid(grid, winning_cells, config, random_source, symbol_ids, weights):
    columns = config["columns"]
    rows = config["rows"]
    winning = set(winning_cells)
    remaining_by_column = []
    refill_count = 0
    for column in range(columns):
        remaining = [
            (grid[row][column], row)
            for row in range(rows)
            if row * columns + column not in winning
        ]
        remaining_by_column.append(remaining)
        refill_count += rows - len(remaining)

    refills = iter(random_source.choices(symbol_ids, weights=weights, k=refill_count))
    next_grid = [[None] * columns for _ in range(rows)]
    falling_symbols = []
    refill_symbols = []
    for column, remaining in enumerate(remaining_by_column):
        first_survivor_row = rows - len(remaining)
        for offset, (symbol, source_row) in enumerate(remaining):
            target_row = first_survivor_row + offset
            next_grid[target_row][column] = symbol
            if source_row != target_row:
                falling_symbols.append({
                    "fromCell": source_row * columns + column,
                    "toCell": target_row * columns + column,
                    "symbol": symbol,
                })
        for target_row in range(first_survivor_row):
            symbol = next(refills)
            next_grid[target_row][column] = symbol
            refill_symbols.append({
                "toCell": target_row * columns + column,
                "symbol": symbol,
            })
    return next_grid, falling_symbols, refill_symbols


def _cascading_slots_round(bet, config, rng=None):
    rows, columns = config["rows"], config["columns"]
    if rows != 5 or columns != 5:
        raise ValueError("Cascading Slots is configured for a 5x5 board")
    if (
        isinstance(config["max_cascades"], bool)
        or not isinstance(config["max_cascades"], int)
        or not 1 <= config["max_cascades"] <= 100
    ):
        raise ValueError("Cascading Slots cascade limit must be from 1 to 100")
    if (
        isinstance(config["max_multiplier"], bool)
        or not isinstance(config["max_multiplier"], int)
        or not 1 <= config["max_multiplier"] <= 100
    ):
        raise ValueError("Cascading Slots maximum multiplier must be from 1 to 100")
    if any(len(line) != columns or any(not 0 <= row < rows for row in line) for line in config["paylines"]):
        raise ValueError("Cascading Slots paylines must contain five valid row indexes")

    symbols = config["symbols"]
    if not symbols or any(symbol["weight"] <= 0 for symbol in symbols):
        raise ValueError("Cascading Slots symbols must have positive configured weights")

    random_source = rng or secrets.SystemRandom()
    symbol_ids = [symbol["id"] for symbol in symbols]
    weights = [symbol["weight"] for symbol in symbols]
    flat_grid = random_source.choices(symbol_ids, weights=weights, k=rows * columns)
    grid = [flat_grid[row * columns:(row + 1) * columns] for row in range(rows)]
    initial_grid = [row[:] for row in grid]
    cascades = []
    total_payout = 0

    while len(cascades) < config["max_cascades"]:
        cascade_number = len(cascades) + 1
        cascade_multiplier = min(cascade_number, config["max_multiplier"]) if cascade_number < 5 else config["max_multiplier"]
        line_wins = _find_cascading_slot_wins(grid, config, bet, cascade_multiplier)
        if not line_wins:
            break
        winning_cells = sorted({cell for win in line_wins for cell in win["cells"]})
        cascade_payout = sum(win["payout"] for win in line_wins)
        next_grid, falling_symbols, refill_symbols = _cascade_drop_grid(
            grid, winning_cells, config, random_source, symbol_ids, weights
        )
        total_payout += cascade_payout
        cascades.append({
            "number": len(cascades) + 1,
            "grid": [row[:] for row in grid],
            "lineWins": line_wins,
            "winningCells": winning_cells,
            "multiplier": cascade_multiplier,
            "payout": cascade_payout,
            "cumulativePayout": total_payout,
            "nextGrid": [row[:] for row in next_grid],
            "fallingSymbols": falling_symbols,
            "refillSymbols": refill_symbols,
        })
        grid = next_grid

    limit_reached = len(cascades) == config["max_cascades"]
    result = {
        "initialGrid": initial_grid,
        "finalGrid": [row[:] for row in grid],
        "cascades": cascades,
        "cascadeCount": len(cascades),
        "maxCascades": config["max_cascades"],
        "maxMultiplier": config["max_multiplier"],
        "limitReached": limit_reached,
        "totalPayout": total_payout,
        "multiplier": round(total_payout / bet, 2) if bet else 0,
        "jackpotDisplay": config["jackpot_display"],
        "message": "Cascades complete." if cascades else "No winning lines this round.",
    }
    return result, total_payout


def play_game(user, game, bet, choice=None):
    if game.slug == "cascading-slots":
        return _cascading_slots_round(bet, current_app.config["CASCADING_SLOTS_CONFIG"])
    if game.slug == "cluster-pays":
        return _cluster_pays_round(bet, current_app.config["CLUSTER_PAYS_CONFIG"])
    if game.slug in ("luxe-slots", "egypt-treasures"):
        if game.slug == "luxe-slots":
            lines = [
                [0, 0, 0, 0, 0], [1, 1, 1, 1, 1], [2, 2, 2, 2, 2], [3, 3, 3, 3, 3],
                [0, 1, 2, 1, 0], [3, 2, 1, 2, 3], [0, 0, 1, 0, 0], [3, 3, 2, 3, 3],
                [1, 0, 1, 0, 1], [2, 3, 2, 3, 2],
            ]
            outcome = _slot_round(5, 5, lines)
            jackpots = {"mini": 25, "major": 100, "mega": 500, "maxwin": 1000}
            outcome["jackpots"] = jackpots
            if any(win["symbol"] == "🏆" and win["count"] == 5 for win in outcome["lineWins"]):
                tier = secrets.SystemRandom().choices(
                    tuple(jackpots), weights=(70, 20, 8, 2), k=1
                )[0]
                outcome["jackpot"] = tier
                outcome["multiplier"] += jackpots[tier]
        else:
            lines = [
                [0, 0, 0, 0, 0], [1, 1, 1, 1, 1], [2, 2, 2, 2, 2],
                [0, 1, 2, 1, 0], [2, 1, 0, 1, 2], [0, 0, 1, 2, 2],
                [2, 2, 1, 0, 0], [1, 0, 1, 0, 1], [1, 2, 1, 2, 1],
                [0, 2, 0, 2, 0],
            ]
            outcome = _slot_round(3, 5, lines, scatter_enabled=True)
            outcome["freeSpinsAwarded"] = 5 if outcome["scatterCount"] >= 3 else 0
            if outcome["freeSpinsAwarded"]:
                bonus_rounds = [_slot_round(3, 5, lines, scatter_enabled=True) for _ in range(5)]
                outcome["bonusRounds"] = bonus_rounds
                outcome["multiplier"] += sum(round_result["multiplier"] for round_result in bonus_rounds)
        outcome["message"] = "Winning combination!" if outcome["multiplier"] else "No winning line this round."
        return outcome, bet * outcome["multiplier"]
    if game.slug == "dice":
        if not isinstance(choice, dict):
            raise ValueError("Choose between 2 and 5 players")
        player_count = choice.get("players")
        if isinstance(player_count, bool) or not isinstance(player_count, int) or not 2 <= player_count <= 5:
            raise ValueError("Player count must be between 2 and 5")
        players = []
        for index in range(player_count):
            dice = [secrets.randbelow(6) + 1 for _ in range(5)]
            players.append({"dice": dice, "score": sum(dice)})
        high_score = max(player["score"] for player in players)
        winner_indices = [
            index for index, player in enumerate(players)
            if player["score"] == high_score
        ]
        prize_pool = int(bet * player_count * 0.97)
        payout = prize_pool // len(winner_indices) if 0 in winner_indices else 0
        player_won = 0 in winner_indices
        outcome = "draw" if player_won and len(winner_indices) > 1 else "win" if player_won else "loss"
        for index, player in enumerate(players):
            player["winner"] = index in winner_indices
        return {
            "players": players,
            "playerCount": player_count,
            "winnerCount": len(winner_indices),
            "prizePool": prize_pool,
            "playerWon": player_won,
            "outcome": outcome,
            "payout": payout,
            "multiplier": round(payout / bet, 2) if payout else 0,
            "message": "You win!" if outcome == "win" else "The prize is shared." if outcome == "draw" else "The bots win.",
        }, payout
    if game.slug == "rock-paper-scissors":
        if choice not in ("rock", "paper", "scissors"):
            raise ValueError("Choose rock, paper, or scissors")
        opponent = secrets.choice(("rock", "paper", "scissors"))
        tied = choice == opponent
        won = (choice, opponent) in {("rock", "scissors"), ("paper", "rock"), ("scissors", "paper")}
        multiplier = 2 if won else 1 if tied else 0
        return {"choice": choice, "opponent": opponent, "outcome": "draw" if tied else "win" if won else "loss", "multiplier": multiplier, "message": "Draw — stake returned." if tied else "Victory!" if won else "Opponent wins."}, bet * multiplier
    if game.slug == "turtle-race":
        if choice not in ("red", "blue", "yellow"):
            raise ValueError("Choose a racer")
        winner = secrets.choice(("red", "blue", "yellow"))
        won = choice == winner
        return {"choice": choice, "winner": winner, "multiplier": 3 if won else 0, "raceOrder": secrets.SystemRandom().sample(["red", "blue", "yellow"], 3), "message": f"{winner.title()} racer wins!"}, bet * 3 if won else 0
    raise ValueError("Unknown game")


def check_achievements(user):
    codes = []
    if user.games_played >= 1:
        codes.append("first-match")
    if user.games_played >= 3:
        codes.append("hat-trick")
    if user.streak >= 3:
        codes.append("daily-streak")
    for achievement in Achievement.query.filter(Achievement.code.in_(codes)).all():
        exists = UserAchievement.query.filter_by(user_id=user.id, achievement_id=achievement.id).first()
        if not exists:
            db.session.add(UserAchievement(user_id=user.id, achievement_id=achievement.id))
            add_transaction(user, achievement.reward, "achievement", f"Achievement: {achievement.title}", f"achievement:{user.id}:{achievement.code}")


def claim_referral_reward(user):
    referral = Referral.query.filter_by(invitee_id=user.id, reward_granted=False).with_for_update().first()
    if referral and user.games_played >= 1:
        inviter = db.session.get(User, referral.inviter_id)
        referral.reward_granted = True
        add_transaction(inviter, 200, "referral", "Friend played their first game", f"referral:{referral.id}")
        return True
    return False


def apply_daily_bonus(user, amount):
    today = date.today()
    existing = DailyBonus.query.filter_by(user_id=user.id, bonus_date=today).first()
    if existing:
        return None
    yesterday = today - timedelta(days=1)
    user.streak = user.streak + 1 if user.last_daily_date == yesterday else 1
    award = amount + min((user.streak - 1) * 10, 100)
    user.last_daily_date = today
    db.session.add(DailyBonus(user_id=user.id, bonus_date=today, amount=award, streak=user.streak))
    add_transaction(user, award, "daily_bonus", f"Daily bonus · day {user.streak}", f"daily:{user.id}:{today.isoformat()}")
    check_achievements(user)
    return award
