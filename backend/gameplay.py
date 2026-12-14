import itertools
import math
import secrets
import time


STATEFUL_GAMES = {"crash", "blackjack", "mines", "minedrop", "slon-poker", "world-league"}
CRASH_HAZARD_RATE = 0.12
SUITS = ("♣", "♦", "♥", "♠")
RANK_LABELS = {11: "J", 12: "Q", 13: "K", 14: "A"}

WORLD_LEAGUE_TEAMS = (
    ("REAL MADRID", 88),
    ("MANCHESTER CITY", 78),
    ("BAYERN MUNICH", 68),
    ("LIVERPOOL", 58),
    ("BARCELONA", 48),
    ("PSG", 38),
    ("ARSENAL", 28),
    ("INTER", 18),
    ("AC MILAN", 14),
    ("JUVENTUS", 8),
)
WORLD_LEAGUE_MULTIPLIERS = (1.08, 1.20, 1.35, 1.55, 1.85, 2.30, 2.90, 4.00, 5.00, 7.00)
WORLD_LEAGUE_JACKPOT_CHANCE = 3


def _deck():
    cards = [{"rank": rank, "suit": suit} for suit in SUITS for rank in range(2, 15)]
    secrets.SystemRandom().shuffle(cards)
    return cards


def _label(card):
    return f"{RANK_LABELS.get(card['rank'], card['rank'])}{card['suit']}"


def _blackjack_value(cards):
    value = sum(11 if card["rank"] == 14 else min(card["rank"], 10) for card in cards)
    aces = sum(card["rank"] == 14 for card in cards)
    while value > 21 and aces:
        value -= 10
        aces -= 1
    return value


def _blackjack_settle(state, bet):
    player_value = _blackjack_value(state["player"])
    dealer_value = _blackjack_value(state["dealer"])
    while dealer_value < 17:
        state["dealer"].append(state["deck"].pop())
        dealer_value = _blackjack_value(state["dealer"])
    if player_value > 21:
        outcome, multiplier = "bust", 0
    elif dealer_value > 21 or player_value > dealer_value:
        outcome, multiplier = "win", 2
    elif player_value == dealer_value:
        outcome, multiplier = "push", 1
    else:
        outcome, multiplier = "loss", 0
    result = {
        "stage": "complete",
        "playerCards": [_label(card) for card in state["player"]],
        "dealerCards": [_label(card) for card in state["dealer"]],
        "playerValue": player_value,
        "dealerValue": dealer_value,
        "outcome": outcome,
        "multiplier": multiplier,
    }
    return result, int(bet * multiplier)


def _rank_counts(ranks):
    counts = {}
    for rank in ranks:
        counts[rank] = counts.get(rank, 0) + 1
    return counts


def _straight_high(ranks):
    unique = sorted(set(ranks), reverse=True)
    if 14 in unique:
        unique.append(1)
    for index in range(len(unique) - 4):
        run = unique[index:index + 5]
        if run[0] - run[4] == 4:
            return run[0]
    return 0


def _five_card_rank(cards):
    ranks = [card["rank"] for card in cards]
    counts = sorted(((count, rank) for rank, count in _rank_counts(ranks).items()), reverse=True)
    flush = len({card["suit"] for card in cards}) == 1
    straight = _straight_high(ranks)
    if flush and straight:
        return (8, straight)
    if counts[0][0] == 4:
        return (7, counts[0][1], counts[1][1])
    if counts[0][0] == 3 and counts[1][0] == 2:
        return (6, counts[0][1], counts[1][1])
    if flush:
        return (5, *sorted(ranks, reverse=True))
    if straight:
        return (4, straight)
    if counts[0][0] == 3:
        return (3, counts[0][1], *sorted((rank for rank in ranks if rank != counts[0][1]), reverse=True))
    pairs = sorted((rank for count, rank in counts if count == 2), reverse=True)
    if len(pairs) == 2:
        return (2, *pairs, max(rank for rank in ranks if rank not in pairs))
    if len(pairs) == 1:
        return (1, pairs[0], *sorted((rank for rank in ranks if rank != pairs[0]), reverse=True))
    return (0, *sorted(ranks, reverse=True))


def _poker_rank(cards):
    return max(_five_card_rank(list(combo)) for combo in itertools.combinations(cards, 5))


def _poker_label(rank):
    return {
        8: "straight flush", 7: "four of a kind", 6: "full house",
        5: "flush", 4: "straight", 3: "three of a kind",
        2: "two pair", 1: "one pair", 0: "high card",
    }[rank[0]]


def start_stateful_game(slug, bet, choice=None):
    rng = secrets.SystemRandom()
    if slug == "world-league":
        team = WORLD_LEAGUE_TEAMS[0]
        return {"level": 1, "accumulated": bet, "actionKeys": []}, {
            "stage": "playing",
            "level": 1,
            "team": team[0],
            "multiplier": WORLD_LEAGUE_MULTIPLIERS[0],
            "accumulated": bet,
            "startingBet": bet,
            "jackpotEnabled": False,
            "history": [],
        }
    if slug == "crash":
        crash_point = min(100.0, max(1.01, 1 + -math.log1p(-rng.random()) / CRASH_HAZARD_RATE))
        started_at = time.time()
        return {"crashPoint": round(crash_point, 2), "startedAt": started_at, "actionKeys": []}, {
            "stage": "running", "multiplier": 1.0, "startedAt": started_at, "history": [],
        }
    if slug == "blackjack":
        cards = _deck()
        state = {"deck": cards, "player": [cards.pop(), cards.pop()], "dealer": [cards.pop(), cards.pop()], "canDouble": True, "actionKeys": []}
        return state, {
            "stage": "player",
            "playerCards": [_label(card) for card in state["player"]],
            "dealerCards": [_label(state["dealer"][0]), "🂠"],
            "playerValue": _blackjack_value(state["player"]),
            "dealerValue": None,
        }
    if slug == "mines":
        mine_count = choice.get("mines", 5) if isinstance(choice, dict) else 5
        if isinstance(mine_count, bool) or not isinstance(mine_count, int) or not 1 <= mine_count <= 24:
            raise ValueError("Choose between 1 and 24 mines")
        return {
            "mines": rng.sample(range(25), mine_count), "mineCount": mine_count, "revealed": [], "actionKeys": [],
        }, {
            "stage": "playing", "grid": ["covered"] * 25, "revealed": [],
            "mineCount": mine_count, "multiplier": 1.0, "payout": 0,
        }
    if slug == "minedrop":
        return {"path": [rng.randrange(3) for _ in range(5)], "row": 0, "actionKeys": []}, {
            "stage": "playing", "row": 0, "path": [], "multiplier": 1.0,
        }
    if slug == "slon-poker":
        cards = _deck()
        state = {
            "deck": cards, "player": [cards.pop(), cards.pop()], "opponent": [cards.pop(), cards.pop()],
            "community": [], "stage": "preflop", "raises": 0, "actionKeys": [],
        }
        return state, {
            "stage": "preflop", "playerCards": [_label(card) for card in state["player"]],
            "opponentCards": ["🂠", "🂠"], "communityCards": [], "pot": bet * 2,
            "playerAction": "check, raise or fold",
        }
    raise ValueError("This game does not use a multi-step round")


def _mines_result_grid(state, reveal_mines=False):
    mines = set(state["mines"])
    revealed = set(state["revealed"])
    return [
        "mine" if reveal_mines and index in mines else "safe" if index in revealed else "covered"
        for index in range(25)
    ]


def advance_stateful_game(slug, state, result, bet, action, choice=None):
    if slug == "world-league":
        if action == "cashout":
            accumulated = int(state["accumulated"])
            if accumulated <= 0:
                raise ValueError("There is no accumulated win to cash out")
            return state, {
                **result,
                "stage": "cashed-out",
                "accumulated": accumulated,
                "payout": accumulated,
                "message": "Win successfully collected.",
            }, accumulated, True, 0
        if action == "jackpot":
            if state["level"] != 10:
                raise ValueError("The jackpot is available only after level 10")
            rng = secrets.SystemRandom()
            won = rng.randrange(100) < WORLD_LEAGUE_JACKPOT_CHANCE
            accumulated = int(state["accumulated"])
            return state, {
                **result,
                "stage": "jackpot-won" if won else "jackpot-loss",
                "jackpotEnabled": True,
                "jackpotWon": won,
                "accumulated": accumulated,
                "payout": 0,
                "score": [0, 1] if won else [1, 0],
            }, 0, True, 0
        if action != "play":
            raise ValueError("Choose Play or Cash Out")
        level = int(state["level"])
        if level < 1 or level > 10:
            raise ValueError("Invalid tournament level")
        team, chance = WORLD_LEAGUE_TEAMS[level - 1]
        won = secrets.SystemRandom().randrange(100) < chance
        history = [*result.get("history", [])]
        history.append({"level": level, "team": team, "won": won})
        if not won:
            state["accumulated"] = 0
            return state, {
                **result,
                "stage": "lost",
                "level": level,
                "team": team,
                "accumulated": 0,
                "payout": 0,
                "history": history,
                "message": "The team was defeated. The accumulated win was lost.",
                "score": [1, 0],
            }, 0, True, 0
        accumulated = int(round(state["accumulated"] * WORLD_LEAGUE_MULTIPLIERS[level - 1]))
        state["accumulated"] = accumulated
        if level == 10:
            state["level"] = 10
            return state, {
                **result,
                "stage": "jackpot-ready",
                "level": 11,
                "team": "JACKPOT",
                "accumulated": accumulated,
                "payout": 0,
                "jackpotEnabled": True,
                "history": history,
                "message": "Ten teams cleared. The final jackpot attempt is unlocked.",
                "score": [0, 1],
            }, 0, False, 0
        next_level = level + 1
        state["level"] = next_level
        next_team, _ = WORLD_LEAGUE_TEAMS[next_level - 1]
        return state, {
            **result,
            "stage": "won",
            "level": next_level,
            "team": next_team,
            "multiplier": WORLD_LEAGUE_MULTIPLIERS[next_level - 1],
            "accumulated": accumulated,
            "payout": 0,
            "jackpotEnabled": False,
            "history": history,
            "message": f"{team} defeated.",
            "score": [0, 1],
        }, 0, False, 0

    if slug == "crash":
        if action != "cashout":
            raise ValueError("Choose cash out")
        elapsed = max(0, time.time() - state["startedAt"])
        current = round(1 + elapsed * 0.35, 2)
        if current >= state["crashPoint"]:
            return state, {
                "stage": "crashed", "multiplier": state["crashPoint"],
                "crashPoint": state["crashPoint"], "message": "The multiplier crashed before cash out.",
            }, 0, True, 0
        return state, {
            "stage": "cashed-out", "multiplier": current, "crashPoint": state["crashPoint"],
            "message": "Cash out successful.",
        }, int(bet * current), True, 0

    if slug == "blackjack":
        if action == "hit":
            state["player"].append(state["deck"].pop())
            state["canDouble"] = False
            value = _blackjack_value(state["player"])
            if value > 21:
                final, _ = _blackjack_settle(state, bet)
                return state, final, 0, True, 0
            return state, {
                "stage": "player", "playerCards": [_label(card) for card in state["player"]],
                "dealerCards": [_label(state["dealer"][0]), "🂠"], "playerValue": value, "dealerValue": None,
            }, 0, False, 0
        if action == "stand":
            final, payout = _blackjack_settle(state, bet)
            return state, final, payout, True, 0
        if action == "double" and state["canDouble"]:
            state["player"].append(state["deck"].pop())
            state["canDouble"] = False
            final, _ = _blackjack_settle(state, bet * 2)
            return state, final, int(bet * 2 * final["multiplier"]), True, bet
        raise ValueError("Choose Hit, Stand, or Double on the first action")

    if slug == "mines":
        if action == "cashout":
            if not state["revealed"]:
                raise ValueError("Reveal at least one safe cell before cashing out")
            payout = int(bet * result["multiplier"])
            return state, {
                **result,
                "stage": "cashed-out",
                "grid": _mines_result_grid(state, reveal_mines=True),
                "payout": payout,
            }, payout, True, 0
        if action != "reveal" or isinstance(choice, bool) or not isinstance(choice, int) or not 0 <= choice < 25:
            raise ValueError("Choose a covered cell")
        if choice in state["revealed"]:
            raise ValueError("That cell is already open")
        if choice in state["mines"]:
            grid = _mines_result_grid(state, reveal_mines=True)
            return state, {**result, "stage": "mine-hit", "grid": grid, "hit": choice, "multiplier": 0, "payout": 0}, 0, True, 0
        state["revealed"].append(choice)
        count = len(state["revealed"])
        probability = math.comb(25 - state["mineCount"], count) / math.comb(25, count)
        multiplier = round(0.97 / probability, 2)
        grid = _mines_result_grid(state)
        return state, {**result, "grid": grid, "revealed": list(state["revealed"]), "multiplier": multiplier, "payout": int(bet * multiplier)}, 0, False, 0

    if slug == "minedrop":
        if action == "cashout":
            if state["row"] == 0:
                raise ValueError("Complete at least one row before cashing out")
            payout = int(bet * result["multiplier"])
            return state, {**result, "stage": "cashed-out", "payout": payout}, payout, True, 0
        if action != "choose" or isinstance(choice, bool) or not isinstance(choice, int) or not 0 <= choice <= 2:
            raise ValueError("Choose one of the three lanes")
        row = state["row"]
        path = [*result["path"], choice]
        if choice != state["path"][row]:
            return state, {**result, "stage": "missed", "row": row + 1, "path": path, "multiplier": 0, "payout": 0}, 0, True, 0
        state["row"] += 1
        multiplier = round(1.5 ** state["row"], 2)
        updated = {"stage": "playing", "row": state["row"], "path": path, "multiplier": multiplier}
        if state["row"] >= len(state["path"]):
            payout = int(bet * multiplier)
            updated.update(stage="complete", payout=payout)
            return state, updated, payout, True, 0
        return state, updated, 0, False, 0

    if slug == "slon-poker":
        if action == "fold":
            return state, {**result, "stage": "folded", "outcome": "fold"}, 0, True, 0
        if action not in ("check", "call", "raise"):
            raise ValueError("Choose Check, Call, Raise, or Fold")
        extra_bet = 0
        if action == "raise":
            if state["raises"] >= 2:
                raise ValueError("The demo table allows at most two raises")
            state["raises"] += 1
            extra_bet = bet
        stage = state["stage"]
        if stage == "preflop":
            state["community"] = [state["deck"].pop() for _ in range(3)]
            state["stage"] = "flop"
        elif stage in ("flop", "turn"):
            state["community"].append(state["deck"].pop())
            state["stage"] = "turn" if stage == "flop" else "river"
        else:
            player_rank = _poker_rank(state["player"] + state["community"])
            opponent_rank = _poker_rank(state["opponent"] + state["community"])
            if player_rank > opponent_rank:
                outcome, multiplier = "win", 2
            elif player_rank == opponent_rank:
                outcome, multiplier = "tie", 1
            else:
                outcome, multiplier = "loss", 0
            return state, {
                "stage": "showdown",
                "playerCards": [_label(card) for card in state["player"]],
                "opponentCards": [_label(card) for card in state["opponent"]],
                "communityCards": [_label(card) for card in state["community"]],
                "pot": (bet + extra_bet) * 2, "outcome": outcome,
                "playerHand": _poker_label(player_rank), "opponentHand": _poker_label(opponent_rank),
                "multiplier": multiplier,
            }, int((bet + extra_bet) * multiplier), True, extra_bet
        return state, {
            "stage": state["stage"], "playerCards": [_label(card) for card in state["player"]],
            "opponentCards": ["🂠", "🂠"], "communityCards": [_label(card) for card in state["community"]],
            "pot": (bet + extra_bet) * 2, "playerAction": "check, raise or fold",
        }, 0, False, extra_bet

    raise ValueError("Unknown game")
