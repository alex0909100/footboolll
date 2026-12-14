import os
import sys
import hashlib
import hmac
import json
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest

from app import create_app
from extensions import db
from models import AppSetting, Game, GameSession, Tournament, TournamentEntry, Transaction
from services import GAME_SEEDS, _cascading_slots_round, _cluster_pays_round, find_cluster_pays_clusters, seed_data


@pytest.fixture()
def client(tmp_path):
    app = create_app(
        {
            "TESTING": True,
            "SECRET_KEY": "test-secret",
            "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 'test.db'}",
            "TEST_AUTH_ENABLED": True,
            "APP_ENV": "development",
            "ADMIN_USERNAME": "admin",
            "ADMIN_PASSWORD": "secure-test-password",
            "DAILY_BONUS_AMOUNT": 100,
            "RATELIMIT_ENABLED": False,
        }
    )
    with app.app_context():
        db.create_all()
        seed_data()
    with app.test_client() as client:
        yield client
    with app.app_context():
        db.drop_all()


def login(client, telegram_id="12345", start_param=""):
    response = client.post("/api/auth/telegram", json={
        "devUser": {"id": telegram_id, "first_name": "Mia"},
        "startParam": start_param,
    })
    assert response.status_code == 200


def test_invalid_telegram_auth_is_rejected(client):
    response = client.post("/api/auth/telegram", json={"initData": "fake"})
    assert response.status_code == 401


def test_telegram_init_data_signature_is_verified(client):
    from auth import validate_telegram_init_data

    fields = {
        "auth_date": str(int(time.time())),
        "user": json.dumps({"id": 789, "first_name": "Sam"}),
        "start_param": "ref_123",
    }
    data_check = "\n".join(f"{key}={value}" for key, value in sorted(fields.items()))
    secret = hmac.new(b"WebAppData", b"test-bot-token", hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, data_check.encode(), hashlib.sha256).hexdigest()
    init_data = urlencode(fields)

    assert validate_telegram_init_data(init_data, "test-bot-token")["_start_param"] == "ref_123"
    assert validate_telegram_init_data(init_data + "x", "test-bot-token") is None


def test_daily_bonus_cannot_be_claimed_twice(client):
    login(client)
    first = client.post("/api/bonus/daily")
    second = client.post("/api/bonus/daily")
    assert first.status_code == 200
    assert first.json["award"] == 100
    assert second.status_code == 409


def test_game_play_is_server_resolved_and_idempotent(client):
    login(client)
    result = client.post("/api/games/luxe-slots/play", json={"bet": 10, "idempotencyKey": "match-12345678"})
    duplicate = client.post("/api/games/luxe-slots/play", json={"bet": 10, "idempotencyKey": "match-12345678"})
    assert result.status_code == 200
    assert duplicate.status_code == 200
    assert duplicate.json["session"]["id"] == result.json["session"]["id"]
    assert duplicate.json["session"]["result"] == result.json["session"]["result"]


def _cluster_test_board():
    return [[f"empty-{row}-{column}" for column in range(5)] for row in range(5)]


def test_cluster_pays_finds_horizontal_cluster():
    board = _cluster_test_board()
    board[2] = ["ball"] * 5

    clusters = find_cluster_pays_clusters(board)

    assert clusters == [{"symbol": "ball", "count": 5, "cells": [10, 11, 12, 13, 14]}]


def test_cluster_pays_finds_vertical_cluster():
    board = _cluster_test_board()
    for row in range(5):
        board[row][3] = "cup"

    clusters = find_cluster_pays_clusters(board)

    assert clusters == [{"symbol": "cup", "count": 5, "cells": [3, 8, 13, 18, 23]}]


def test_cluster_pays_keeps_separated_groups_independent():
    board = _cluster_test_board()
    board[0] = ["ball"] * 5
    board[4] = ["ball"] * 5

    clusters = find_cluster_pays_clusters(board)

    assert [cluster["cells"] for cluster in clusters] == [
        [0, 1, 2, 3, 4],
        [20, 21, 22, 23, 24],
    ]


def test_cluster_pays_can_find_multiple_symbols_in_one_round():
    board = _cluster_test_board()
    board[0] = ["ball"] * 5
    board[4] = ["cup"] * 5

    clusters = find_cluster_pays_clusters(board)

    assert [(cluster["symbol"], cluster["count"]) for cluster in clusters] == [
        ("ball", 5),
        ("cup", 5),
    ]


def test_cluster_pays_does_not_count_diagonal_adjacency():
    board = _cluster_test_board()
    for index in range(5):
        board[index][index] = "ball"

    assert find_cluster_pays_clusters(board) == []


def test_cluster_pays_minimum_cluster_size_is_configurable():
    board = _cluster_test_board()
    board[0][:4] = ["ball"] * 4

    assert find_cluster_pays_clusters(board) == []
    assert find_cluster_pays_clusters(board, minimum_cluster=4)[0]["count"] == 4


def test_cluster_pays_calculates_each_cluster_from_configured_tables():
    config = {
        "rows": 5,
        "columns": 5,
        "minimum_cluster": 5,
        "jackpot_display": 250000,
        "symbols": [{"id": "cup", "label": "КУБОК", "weight": 1, "payout_multiplier": 2}],
        "size_multipliers": {str(size): 1 + (size - 5) * 0.25 for size in range(1, 26)},
    }

    class FixedSymbol:
        def choices(self, population, weights, k):
            return [population[0]] * k

    result, payout = _cluster_pays_round(10, config, FixedSymbol())

    assert result["grid"] == [["cup"] * 5 for _ in range(5)]
    assert result["clusters"] == [{
        "symbol": "cup",
        "count": 25,
        "cells": list(range(25)),
        "multiplier": 12,
        "payout": 120,
    }]
    assert result["totalPayout"] == payout == 120


def test_cluster_pays_sums_separate_cluster_payouts():
    symbols = [
        {"id": symbol, "label": symbol.upper(), "weight": 1, "payout_multiplier": multiplier}
        for symbol, multiplier in (
            ("ball", 1), ("cup", 2), ("boot", 0.5), ("jersey", 0.5), ("medal", 0.5),
            ("glove", 0.5), ("stadium", 0.5), ("crown", 0.5), ("fc-crest", 0.5), ("whistle", 0.5),
        )
    ]
    config = {
        "rows": 5,
        "columns": 5,
        "minimum_cluster": 5,
        "jackpot_display": 250000,
        "symbols": symbols,
        "size_multipliers": {str(size): 1 for size in range(1, 26)},
    }
    board = [
        ["ball"] * 5,
        ["boot", "jersey", "medal", "glove", "stadium"],
        ["crown", "fc-crest", "whistle", "boot", "jersey"],
        ["medal", "glove", "stadium", "crown", "fc-crest"],
        ["cup"] * 5,
    ]

    class FixedBoard:
        def choices(self, population, weights, k):
            return [symbol for row in board for symbol in row]

    result, payout = _cluster_pays_round(10, config, FixedBoard())

    assert [(cluster["symbol"], cluster["payout"]) for cluster in result["clusters"]] == [
        ("ball", 10),
        ("cup", 20),
    ]
    assert result["totalPayout"] == payout == 30


def test_cluster_pays_api_config_and_round_are_idempotent(client):
    login(client)
    config = client.get("/api/games/cluster-pays/config")
    assert config.status_code == 200
    assert config.json["clusterPays"]["minimumCluster"] == 5
    assert len(config.json["clusterPays"]["symbols"]) == 10
    assert "weight" not in config.json["clusterPays"]["symbols"][0]

    first = client.post("/api/games/cluster-pays/play", json={
        "bet": 10, "idempotencyKey": "cluster-pays-round-1234",
    })
    duplicate = client.post("/api/games/cluster-pays/play", json={
        "bet": 10, "idempotencyKey": "cluster-pays-round-1234",
    })
    assert first.status_code == 200
    assert duplicate.status_code == 200
    session = first.json["session"]
    assert len(session["result"]["grid"]) == 5
    assert all(len(row) == 5 for row in session["result"]["grid"])
    assert session["result"]["totalPayout"] == sum(
        cluster["payout"] for cluster in session["result"]["clusters"]
    )
    assert duplicate.json["session"]["id"] == session["id"]
    assert duplicate.json["session"]["result"] == session["result"]
    assert duplicate.json["session"]["balance"] == session["balance"]
    with client.application.app_context():
        assert GameSession.query.filter_by(idempotency_key="cluster-pays-round-1234").count() == 1


def _cascading_test_config(max_cascades=10, max_multiplier=5):
    return {
        "rows": 5,
        "columns": 5,
        "jackpot_display": 250000,
        "max_cascades": max_cascades,
        "max_multiplier": max_multiplier,
        "paylines": [[2, 2, 2, 2, 2]],
        "symbols": [
            {"id": "ball", "label": "МЯЧ", "weight": 1, "payouts": {"3": 1, "4": 2, "5": 3}},
            {"id": "cup", "label": "КУБОК", "weight": 1, "payouts": {"3": 2, "4": 4, "5": 6}},
            {"id": "boot", "label": "БУТСА", "weight": 1, "payouts": {"3": 0.5, "4": 1, "5": 2}},
            {"id": "jersey", "label": "ФОРМА", "weight": 1, "payouts": {"3": 0.5, "4": 1, "5": 2}},
            {"id": "medal", "label": "МЕДАЛЬ", "weight": 1, "payouts": {"3": 0.5, "4": 1, "5": 2}},
            {"id": "glove", "label": "ПЕРЧАТКА", "weight": 1, "payouts": {"3": 0.5, "4": 1, "5": 2}},
            {"id": "stadium", "label": "СТАДИОН", "weight": 1, "payouts": {"3": 0.5, "4": 1, "5": 2}},
            {"id": "crown", "label": "КОРОНА", "weight": 1, "payouts": {"3": 0.5, "4": 1, "5": 2}},
            {"id": "fc-crest", "label": "ЭМБЛЕМА FC", "weight": 1, "payouts": {"3": 0.5, "4": 1, "5": 2}},
            {"id": "whistle", "label": "СВИСТОК", "weight": 1, "payouts": {"3": 0.5, "4": 1, "5": 2}},
        ],
    }


class ScriptedCascadeRng:
    def __init__(self, batches):
        self.batches = iter(batches)

    def choices(self, population, weights, k):
        batch = next(self.batches)
        assert len(batch) == k
        return batch


def test_cascading_slots_resolves_sequential_cascades_and_multiplier_payouts():
    initial_grid = [
        ["ball", "boot", "jersey", "medal", "glove"],
        ["cup", "cup", "cup", "medal", "glove"],
        ["ball", "ball", "ball", "boot", "jersey"],
        ["medal", "glove", "stadium", "crown", "whistle"],
        ["stadium", "whistle", "fc-crest", "crown", "boot"],
    ]
    rng = ScriptedCascadeRng([
        [symbol for row in initial_grid for symbol in row],
        ["whistle", "crown", "stadium"],
        ["ball", "boot", "medal"],
    ])

    result, payout = _cascading_slots_round(10, _cascading_test_config(), rng)

    assert [cascade["multiplier"] for cascade in result["cascades"]] == [1, 2]
    assert [cascade["lineWins"][0]["symbol"] for cascade in result["cascades"]] == ["ball", "cup"]
    assert [cascade["payout"] for cascade in result["cascades"]] == [10, 40]
    assert [cascade["cumulativePayout"] for cascade in result["cascades"]] == [10, 50]
    assert len(result["cascades"][0]["fallingSymbols"]) == 6
    assert [refill["toCell"] for refill in result["cascades"][0]["refillSymbols"]] == [0, 1, 2]
    assert result["cascades"][0]["nextGrid"][2][:3] == ["cup", "cup", "cup"]
    assert result["cascadeCount"] == 2
    assert result["finalGrid"][2][:3] == ["ball", "boot", "jersey"]
    assert payout == result["totalPayout"] == 50


def test_cascading_slots_no_win_preserves_the_initial_grid():
    grid = [
        ["ball", "cup", "boot", "jersey", "medal"],
        ["cup", "ball", "glove", "stadium", "crown"],
        ["ball", "cup", "ball", "boot", "jersey"],
        ["medal", "glove", "stadium", "crown", "whistle"],
        ["stadium", "whistle", "fc-crest", "crown", "boot"],
    ]
    result, payout = _cascading_slots_round(
        10,
        _cascading_test_config(),
        ScriptedCascadeRng([[symbol for row in grid for symbol in row]]),
    )

    assert result["cascades"] == []
    assert result["cascadeCount"] == 0
    assert result["initialGrid"] == result["finalGrid"] == grid
    assert result["limitReached"] is False
    assert payout == 0


def test_cascading_slots_stops_at_configured_cascade_limit():
    config = _cascading_test_config(max_cascades=2)
    rng = ScriptedCascadeRng([
        ["ball"] * 25,
        ["ball"] * 5,
        ["ball"] * 5,
    ])

    result, payout = _cascading_slots_round(10, config, rng)

    assert result["cascadeCount"] == 2
    assert [cascade["multiplier"] for cascade in result["cascades"]] == [1, 2]
    assert result["limitReached"] is True
    assert payout == 90


def test_cascading_slots_caps_multiplier_from_configuration():
    result, _ = _cascading_slots_round(
        10,
        _cascading_test_config(max_cascades=5, max_multiplier=3),
        ScriptedCascadeRng([["ball"] * 25] + [["ball"] * 5] * 5),
    )

    assert [cascade["multiplier"] for cascade in result["cascades"]] == [1, 2, 3, 3, 3]
    assert result["maxMultiplier"] == 3


def test_cascading_slots_uses_configured_cap_from_fifth_cascade_onward():
    result, _ = _cascading_slots_round(
        10,
        _cascading_test_config(max_cascades=6, max_multiplier=7),
        ScriptedCascadeRng([["ball"] * 25] + [["ball"] * 5] * 6),
    )

    assert [cascade["multiplier"] for cascade in result["cascades"]] == [1, 2, 3, 4, 7, 7]


def test_cascading_slots_default_multiplier_schedule_plateaus_at_five():
    result, _ = _cascading_slots_round(
        10,
        _cascading_test_config(max_cascades=6),
        ScriptedCascadeRng([["ball"] * 25] + [["ball"] * 5] * 6),
    )

    assert [cascade["multiplier"] for cascade in result["cascades"]] == [1, 2, 3, 4, 5, 5]


def test_cascading_slots_configuration_and_play_are_idempotent(client):
    login(client)
    config = client.get("/api/games/cascading-slots/config")
    assert config.status_code == 200
    public_config = config.json["cascadingSlots"]
    assert public_config["maxMultiplier"] == 5
    assert public_config["maxCascades"] == 10
    assert len(public_config["symbols"]) == 10
    assert "weight" not in public_config["symbols"][0]
    assert [4, 4, 4, 4, 4] in public_config["paylines"]

    payload = {"bet": 10, "idempotencyKey": "cascading-slots-round-123"}
    first = client.post("/api/games/cascading-slots/play", json=payload)
    duplicate = client.post("/api/games/cascading-slots/play", json=payload)
    assert first.status_code == duplicate.status_code == 200
    session = first.json["session"]
    assert len(session["result"]["initialGrid"]) == 5
    assert all(len(row) == 5 for row in session["result"]["initialGrid"])
    assert len(session["result"]["cascades"]) <= public_config["maxCascades"]
    assert session["payout"] == session["result"]["totalPayout"]
    assert duplicate.json["session"]["id"] == session["id"]
    assert duplicate.json["session"]["result"] == session["result"]
    assert duplicate.json["session"]["balance"] == session["balance"]
    history = client.get("/api/games/history")
    saved_round = next(entry for entry in history.json["history"] if entry["game"] == "CASCADING SLOTS 5×5")
    assert saved_round["result"]["cascades"] == session["result"]["cascades"]
    with client.application.app_context():
        record = GameSession.query.filter_by(idempotency_key=payload["idempotencyKey"]).one()
        transactions = Transaction.query.filter(
            Transaction.user_id == record.user_id,
            Transaction.kind.in_(("game_bet", "game_payout")),
        ).all()
        assert GameSession.query.filter_by(idempotency_key=payload["idempotencyKey"]).count() == 1
        assert sum(transaction.amount for transaction in transactions) == session["payout"] - session["bet"]
        assert sum(transaction.kind == "game_bet" for transaction in transactions) == 1


def test_admin_panel_requires_credentials_and_can_create_promo(client):
    denied = client.get("/api/admin/overview")
    assert denied.status_code == 401
    logged_in = client.post("/api/admin/login", json={"username": "admin", "password": "secure-test-password"})
    assert logged_in.status_code == 200
    created = client.post("/api/admin/promos", json={"code": "GOAL10", "reward": 25, "maxUses": 10})
    assert created.status_code == 201


def test_promo_reward_is_single_use(client):
    login(client)
    client.post("/api/admin/login", json={"username": "admin", "password": "secure-test-password"})
    assert client.post("/api/admin/promos", json={"code": "WELCOME", "reward": 50, "maxUses": 10}).status_code == 201
    client.post("/api/admin/logout")
    login(client)

    assert client.post("/api/promos/activate", json={"code": "welcome"}).status_code == 200
    assert client.post("/api/promos/activate", json={"code": "WELCOME"}).status_code == 409


def test_referral_reward_requires_invitee_first_game_and_is_once(client):
    login(client, "111")
    client.post("/api/auth/logout")
    login(client, "222", "ref_111")
    first_match = client.post("/api/games/luxe-slots/play", json={
        "bet": 10, "idempotencyKey": "invitee-match-123",
    })
    assert first_match.status_code == 200

    login(client, "111")
    profile = client.get("/api/me").json["user"]
    assert profile["balance"] == 1200
    assert profile["referralCount"] == 1


def test_game_catalog_contains_reference_modes_and_preserves_legacy_rows(client):
    with client.application.app_context():
        legacy = Game(slug="football-slots", title="Legacy Football Slots", description="Old game", min_bet=10, max_bet=500)
        db.session.add(legacy)
        db.session.commit()
        seed_data()
        assert db.session.get(Game, legacy.id).is_active is False
    login(client)
    catalog = client.get("/api/games")
    assert catalog.status_code == 200
    assert len(catalog.json["games"]) == 13
    assert {game["slug"] for game in catalog.json["games"]} == {item[0] for item in GAME_SEEDS}

def test_single_step_reference_games_are_server_playable(client):
    login(client)
    games = {
        "luxe-slots": ({"grid", "lineWins", "multiplier"}, None),
        "cluster-pays": ({"grid", "clusters", "clusterCount", "minCluster", "multiplier", "totalPayout"}, None),
        "egypt-treasures": ({"grid", "lineWins", "scatterCount", "freeSpinsAwarded"}, None),
        "dice": ({"players", "playerCount", "winnerCount", "prizePool", "outcome"}, {"players": 2}),
        "rock-paper-scissors": ({"choice", "opponent", "outcome", "multiplier"}, "rock"),
        "turtle-race": ({"choice", "winner", "raceOrder", "multiplier"}, "red"),
    }
    for index, (slug, (result_keys, choice)) in enumerate(games.items()):
        response = client.post(f"/api/games/{slug}/play", json={
            "bet": 10, "idempotencyKey": f"game-mode-test-{index}", **({"choice": choice} if choice is not None else {}),
        })
        assert response.status_code == 200
        session = response.json["session"]
        assert result_keys.issubset(session["result"])
        assert session["payout"] >= 0
        if slug == "luxe-slots":
            grid = session["result"]["grid"]
            assert len(grid) == 5
            assert all(len(row) == 5 for row in grid)


def test_dice_match_scales_prize_and_uses_server_rolled_dice(client, monkeypatch):
    import services

    login(client)
    rolls = iter([5] * 5 + [0] * 5 + [5] * 5 + [0] * 20)
    monkeypatch.setattr(services.secrets, "randbelow", lambda stop: next(rolls))

    sessions = []
    for player_count in (2, 5):
        response = client.post("/api/games/dice/play", json={
            "bet": 10,
            "choice": {"players": player_count},
            "idempotencyKey": f"dice-match-{player_count}-test",
        })
        assert response.status_code == 200
        sessions.append(response.json["session"])

    two_player, five_player = sessions
    two_result = two_player["result"]
    five_result = five_player["result"]
    assert two_result["playerCount"] == 2
    assert two_result["prizePool"] == 19
    assert two_player["payout"] == 19
    assert five_result["playerCount"] == 5
    assert five_result["prizePool"] == 48
    assert five_player["payout"] == 48
    for result in (two_result, five_result):
        scores = [player["score"] for player in result["players"]]
        assert all(len(player["dice"]) == 5 for player in result["players"])
        assert all(all(1 <= die <= 6 for die in player["dice"]) for player in result["players"])
        assert all(player["score"] == sum(player["dice"]) for player in result["players"])
        assert result["players"][0]["winner"] is True
        assert result["players"][0]["score"] == max(scores)


def test_dice_match_shares_prize_when_player_ties(client, monkeypatch):
    import services

    login(client)
    monkeypatch.setattr(services.secrets, "randbelow", lambda stop: 5)
    response = client.post("/api/games/dice/play", json={
        "bet": 10,
        "choice": {"players": 2},
        "idempotencyKey": "dice-match-tie-test",
    })

    assert response.status_code == 200
    assert response.json["session"]["result"]["outcome"] == "draw"
    assert response.json["session"]["result"]["winnerCount"] == 2
    assert response.json["session"]["payout"] == 9


def test_stateful_reference_games_resolve_server_side_and_are_idempotent(client):
    login(client)
    crash = client.post("/api/games/crash/start", json={"bet": 10, "idempotencyKey": "crash-start-1234"})
    assert crash.status_code == 200
    crash_session = crash.json["session"]
    assert crash_session["status"] == "active"
    crash_action = client.post(f"/api/game-sessions/{crash_session['id']}/action", json={"action": "cashout", "actionKey": "crash-cashout-1234"})
    assert crash_action.status_code == 200
    assert crash_action.json["session"]["status"] == "completed"
    first_multiplier = crash_action.json["session"]["result"]["multiplier"]
    assert crash_action.json["session"]["result"]["history"] == [first_multiplier]
    repeated = client.post(f"/api/game-sessions/{crash_session['id']}/action", json={"action": "cashout", "actionKey": "crash-cashout-1234"})
    assert repeated.status_code == 200
    assert repeated.json["session"]["payout"] == crash_action.json["session"]["payout"]

    next_crash = client.post("/api/games/crash/start", json={"bet": 10, "idempotencyKey": "crash-start-next-1234"})
    assert next_crash.status_code == 200
    assert next_crash.json["session"]["result"]["history"] == [first_multiplier]
    client.post(f"/api/game-sessions/{next_crash.json['session']['id']}/action", json={"action": "cashout", "actionKey": "crash-cashout-next-1234"})

    blackjack = client.post("/api/games/blackjack/start", json={"bet": 10, "idempotencyKey": "blackjack-start-1234"})
    assert blackjack.status_code == 200
    hand = client.post(f"/api/game-sessions/{blackjack.json['session']['id']}/action", json={"action": "stand", "actionKey": "blackjack-stand-1234"})
    assert hand.status_code == 200


    assert hand.json["session"]["status"] == "completed"
    assert {"playerCards", "dealerCards", "outcome"}.issubset(hand.json["session"]["result"])
    assert hand.json["session"]["status"] == "completed"
    assert {"playerCards", "dealerCards", "outcome"}.issubset(hand.json["session"]["result"])

    mines = client.post("/api/games/mines/start", json={"bet": 10, "choice": {"mines": 1}, "idempotencyKey": "mines-start-1234"})
    assert mines.status_code == 200
    mine_session_id = mines.json["session"]["id"]
    reveal = client.post(f"/api/game-sessions/{mine_session_id}/action", json={"action": "reveal", "choice": 0, "actionKey": "mines-reveal-1234"})
    assert reveal.status_code == 200
    if reveal.json["session"]["status"] == "active":
        with client.application.app_context():
            saved_mines = db.session.get(GameSession, mine_session_id)
            assert saved_mines.state["revealed"] == reveal.json["session"]["result"]["revealed"]
        cashout = client.post(f"/api/game-sessions/{mine_session_id}/action", json={"action": "cashout", "actionKey": "mines-cashout-1234"})
        assert cashout.status_code == 200, cashout.json
        assert cashout.json["session"]["status"] == "completed"

    drop = client.post("/api/games/minedrop/start", json={"bet": 10, "idempotencyKey": "minedrop-start-1234"})
    assert drop.status_code == 200
    step = client.post(f"/api/game-sessions/{drop.json['session']['id']}/action", json={"action": "choose", "choice": 0, "actionKey": "minedrop-step-1234"})
    assert step.status_code == 200
    if step.json["session"]["status"] == "active":
        step = client.post(f"/api/game-sessions/{drop.json['session']['id']}/action", json={"action": "cashout", "actionKey": "minedrop-cashout-1234"})
        assert step.status_code == 200

    poker = client.post("/api/games/slon-poker/start", json={"bet": 10, "idempotencyKey": "poker-start-1234"})
    assert poker.status_code == 200
    poker_session = poker.json["session"]
    for index in range(4):
        response = client.post(f"/api/game-sessions/{poker_session['id']}/action", json={"action": "check", "actionKey": f"poker-check-{index}-1234"})
        assert response.status_code == 200
    assert response.json["session"]["status"] == "completed"
    assert {"playerHand", "opponentHand", "communityCards", "outcome"}.issubset(response.json["session"]["result"])


def test_crash_hazard_tuning_reduces_median_multiplier(monkeypatch):
    import gameplay

    class FixedRandom:
        def random(self):
            return 0.5

    monkeypatch.setattr(gameplay.secrets, "SystemRandom", lambda: FixedRandom())
    state, _ = gameplay.start_stateful_game("crash", 50)
    assert 6.7 <= state["crashPoint"] <= 6.9


def test_mines_hide_unrevealed_bombs_until_round_is_completed(client, monkeypatch):
    import gameplay

    login(client)

    class FixedRandom:
        def sample(self, population, count):
            return [24]

    monkeypatch.setattr(gameplay.secrets, "SystemRandom", lambda: FixedRandom())
    started = client.post("/api/games/mines/start", json={
        "bet": 10,
        "choice": {"mines": 1},
        "idempotencyKey": "mines-hidden-start-1",
    })
    assert started.status_code == 200
    session_id = started.json["session"]["id"]
    assert set(started.json["session"]["result"]["grid"]) == {"covered"}

    safe = client.post(f"/api/game-sessions/{session_id}/action", json={
        "action": "reveal",
        "choice": 0,
        "actionKey": "mines-hidden-safe-1",
    })
    assert safe.status_code == 200
    assert safe.json["session"]["status"] == "active"
    assert safe.json["session"]["result"]["grid"][0] == "safe"
    assert safe.json["session"]["result"]["grid"][24] == "covered"
    assert "mine" not in safe.json["session"]["result"]["grid"]

    with client.application.app_context():
        record = db.session.get(GameSession, session_id)
        leaked_result = dict(record.result)
        leaked_grid = list(leaked_result["grid"])
        leaked_grid[24] = "mine"
        leaked_result["grid"] = leaked_grid
        record.result = leaked_result
        db.session.commit()

    recovered = client.get("/api/games/active").json["sessions"][0]
    assert recovered["result"]["grid"][0] == "safe"
    assert recovered["result"]["grid"][24] == "covered"
    assert "mine" not in recovered["result"]["grid"]

    cashed_out = client.post(f"/api/game-sessions/{session_id}/action", json={
        "action": "cashout",
        "actionKey": "mines-hidden-cashout-1",
    })
    assert cashed_out.status_code == 200
    assert cashed_out.json["session"]["status"] == "completed"
    assert cashed_out.json["session"]["result"]["grid"][24] == "mine"

    next_started = client.post("/api/games/mines/start", json={
        "bet": 10,
        "choice": {"mines": 1},
        "idempotencyKey": "mines-hidden-start-2",
    })
    hit = client.post(f"/api/game-sessions/{next_started.json['session']['id']}/action", json={
        "action": "reveal",
        "choice": 24,
        "actionKey": "mines-hidden-hit-1",
    })
    assert hit.status_code == 200
    assert hit.json["session"]["status"] == "completed"
    assert hit.json["session"]["result"]["grid"][24] == "mine"


def test_game_inputs_are_validated_and_stateful_games_cannot_use_single_step_endpoint(client):
    login(client)
    invalid = client.post("/api/games/dice/play", json={"bet": 10, "choice": {"direction": "maybe", "target": 50}, "idempotencyKey": "dice-invalid-1234"})
    assert invalid.status_code == 400
    invalid_mines = client.post("/api/games/mines/start", json={"bet": 10, "choice": {"mines": 25}, "idempotencyKey": "mines-invalid-1234"})
    assert invalid_mines.status_code == 400
    invalid_dice = client.post("/api/games/dice/play", json={"bet": 10, "choice": {"players": 6}, "idempotencyKey": "dice-invalid-1234"})
    assert invalid_dice.status_code == 400
    wrong_endpoint = client.post("/api/games/crash/play", json={"bet": 10, "idempotencyKey": "crash-wrong-1234"})
    assert wrong_endpoint.status_code == 409


def test_wheel_is_virtual_and_can_be_claimed_once_per_day(client):
    login(client)
    status = client.get("/api/wheel")
    assert status.status_code == 200
    assert status.json["available"] is True
    spin = client.post("/api/wheel/spin", json={})
    assert spin.status_code == 200
    assert spin.json["reward"] in {0, 25, 50, 100, 250, 500}
    assert client.post("/api/wheel/spin", json={}).status_code == 409
    assert client.get("/api/wheel").json["available"] is False


def test_tournament_join_is_persisted_and_unique(client):
    login(client)
    tournaments = client.get("/api/tournaments").json["tournaments"]
    assert tournaments
    slug = tournaments[0]["slug"]

    assert client.post(f"/api/tournaments/{slug}/join").status_code == 200
    assert client.post(f"/api/tournaments/{slug}/join").status_code == 409
    refreshed = client.get("/api/tournaments").json["tournaments"]
    assert next(item for item in refreshed if item["slug"] == slug)["joined"] is True


def test_tournament_prize_is_settled_once_after_event(client):
    login(client)
    tournament = client.get("/api/tournaments").json["tournaments"][0]
    client.post(f"/api/tournaments/{tournament['slug']}/join")
    client.post("/api/games/luxe-slots/play", json={
        "bet": 10, "idempotencyKey": "champions-cup-round-1",
    })
    with client.application.app_context():
        now = datetime.now(timezone.utc)
        event = Tournament.query.filter_by(slug=tournament["slug"]).first()
        entry = TournamentEntry.query.filter_by(tournament_id=event.id).first()
        game = GameSession.query.filter_by(user_id=entry.user_id).first()
        event.starts_at = now - timedelta(days=2)
        event.ends_at = now - timedelta(days=1)
        game.created_at = now - timedelta(days=1, hours=12)
        db.session.commit()

    client.get("/api/tournaments")
    client.get("/api/tournaments")
    with client.application.app_context():
        event = Tournament.query.filter_by(slug=tournament["slug"]).first()
        entry = TournamentEntry.query.filter_by(tournament_id=event.id).first()
        assert event.is_settled is True
        assert entry.prize_awarded == event.prize
        assert Transaction.query.filter_by(
            user_id=entry.user_id, kind="tournament", reference_id=f"tournament:{event.id}:{entry.user_id}"
        ).count() == 1


def test_world_league_starts_independently_of_legacy_active_game(client):
    login(client)
    poker = client.post("/api/games/slon-poker/start", json={
        "bet": 10, "idempotencyKey": "legacy-poker-active-1234",
    })
    assert poker.status_code == 200
    assert poker.json["session"]["status"] == "active"

    league = client.post("/api/games/world-league/start", json={
        "bet": 50, "idempotencyKey": "world-league-with-poker-1234",
    })
    assert league.status_code == 200
    assert league.json["session"]["status"] == "active"
    assert league.json["session"]["game"] == "world-league"


def test_world_league_config_uses_server_rules_and_live_jackpot_bank(client):
    login(client)
    response = client.get("/api/games/world-league/config")
    assert response.status_code == 200
    config = response.json["worldLeague"]
    assert config["jackpotChance"] == 3
    assert config["jackpotBank"] == 5000
    assert len(config["teams"]) == 10
    assert config["teams"][0] == {"name": "REAL MADRID", "winChance": 88, "multiplier": 1.08}
    with client.application.app_context():
        db.session.get(AppSetting, "world_league_jackpot_bank").value = "8123"
        db.session.commit()
    assert client.get("/api/games/world-league/config").json["worldLeague"]["jackpotBank"] == 8123


def test_world_league_restores_existing_active_round(client):
    login(client)
    started = client.post("/api/games/world-league/start", json={
        "bet": 50, "idempotencyKey": "world-league-restored-1234",
    })
    assert started.status_code == 200

    restored = client.post("/api/games/world-league/start", json={
        "bet": 50, "idempotencyKey": "world-league-other-key-1234",
    })
    assert restored.status_code == 200
    assert restored.json["session"]["id"] == started.json["session"]["id"]
    assert restored.json["session"]["status"] == "active"


def test_world_league_starts_cashout_and_is_idempotent(client):
    login(client)
    started = client.post("/api/games/world-league/start", json={
        "bet": 50, "idempotencyKey": "world-league-start-1234",
    })
    assert started.status_code == 200
    session = started.json["session"]
    assert session["status"] == "active"
    assert session["result"]["level"] == 1
    assert session["result"]["team"] == "REAL MADRID"
    assert session["result"]["accumulated"] == 50
    assert "chance" not in session["result"]

    duplicate = client.post("/api/games/world-league/start", json={
        "bet": 50, "idempotencyKey": "world-league-start-1234",
    })
    assert duplicate.status_code == 200
    assert duplicate.json["session"]["id"] == session["id"]

    cashed = client.post(f"/api/game-sessions/{session['id']}/action", json={
        "action": "cashout", "actionKey": "world-league-cashout-1234",
    })
    assert cashed.status_code == 200
    assert cashed.json["session"]["status"] == "completed"
    assert cashed.json["session"]["payout"] == 50


def test_world_league_loss_clears_accumulated(client, monkeypatch):
    import secrets
    login(client)
    monkeypatch.setattr(secrets.SystemRandom, "randrange", lambda self, stop: 99)
    started = client.post("/api/games/world-league/start", json={
        "bet": 40, "idempotencyKey": "world-league-loss-1234",
    })
    session = started.json["session"]
    lost = client.post(f"/api/game-sessions/{session['id']}/action", json={
        "action": "play", "actionKey": "world-league-play-1234",
    })
    assert lost.status_code == 200
    assert lost.json["session"]["status"] == "completed"
    assert lost.json["session"]["result"]["stage"] == "lost"
    assert lost.json["session"]["result"]["score"] == [1, 0]
    assert lost.json["session"]["result"]["accumulated"] == 0
    assert lost.json["session"]["payout"] == 0
    with client.application.app_context():
        assert db.session.get(AppSetting, "world_league_jackpot_bank").value == "5032"
        assert db.session.get(AppSetting, "world_league_project_balance").value == "8"
    client.post("/api/admin/login", json={"username": "admin", "password": "secure-test-password"})
    assert client.get("/api/admin/overview").json["projectBalance"] == 8


def test_world_league_jackpot_pays_half_and_leaves_half(client, monkeypatch):
    import secrets
    login(client)
    started = client.post("/api/games/world-league/start", json={
        "bet": 50, "idempotencyKey": "world-league-jackpot-1234",
    })
    session_id = started.json["session"]["id"]
    with client.application.app_context():
        record = db.session.get(GameSession, session_id)
        record.state = {"level": 10, "accumulated": 700, "actionKeys": []}
        record.result = {
            "stage": "playing",
            "level": 11,
            "team": "JACKPOT",
            "chance": 3,
            "accumulated": 700,
            "jackpotEnabled": True,
        }
        setting = db.session.get(AppSetting, "world_league_jackpot_bank")
        setting.value = "5000"
        db.session.commit()

    monkeypatch.setattr(secrets.SystemRandom, "randrange", lambda self, stop: 1)
    jackpot = client.post(f"/api/game-sessions/{session_id}/action", json={
        "action": "jackpot", "actionKey": "world-league-jackpot-action-1234",
    })
    assert jackpot.status_code == 200
    assert jackpot.json["session"]["status"] == "completed"
    assert jackpot.json["session"]["result"]["stage"] == "jackpot-won"
    assert jackpot.json["session"]["result"]["score"] == [0, 1]
    assert jackpot.json["session"]["result"]["jackpotPayout"] == 2500
    assert jackpot.json["session"]["result"]["jackpotBank"] == 2500
    assert jackpot.json["session"]["payout"] == 2500


def test_world_league_jackpot_loss_splits_stake_between_banks(client, monkeypatch):
    import secrets
    login(client)
    started = client.post("/api/games/world-league/start", json={
        "bet": 50, "idempotencyKey": "world-league-jackpot-loss-1234",
    })
    session_id = started.json["session"]["id"]
    with client.application.app_context():
        record = db.session.get(GameSession, session_id)
        record.state = {"level": 10, "accumulated": 700, "actionKeys": []}
        record.result = {"stage": "jackpot-ready", "level": 11, "team": "JACKPOT", "accumulated": 700, "jackpotEnabled": True}
        db.session.commit()

    monkeypatch.setattr(secrets.SystemRandom, "randrange", lambda self, stop: 99)
    response = client.post(f"/api/game-sessions/{session_id}/action", json={
        "action": "jackpot", "actionKey": "world-league-final-loss-1234",
    })
    assert response.status_code == 200
    assert response.json["session"]["result"]["stage"] == "jackpot-loss"
    with client.application.app_context():
        assert db.session.get(AppSetting, "world_league_jackpot_bank").value == "5040"
        assert db.session.get(AppSetting, "world_league_project_balance").value == "10"


def test_task_reward_requires_server_verified_match_progress(client):
    login(client)
    client.post("/api/admin/login", json={"username": "admin", "password": "secure-test-password"})
    created = client.post("/api/admin/tasks", json={
        "title": "Play two matches",
        "description": "Complete two games",
        "reward": 75,
        "requiredGames": 2,
    })
    assert created.status_code == 201
    client.post("/api/admin/logout")
    login(client)

    task = client.get("/api/tasks").json["tasks"][0]
    assert task["canClaim"] is False
    assert client.post(f"/api/tasks/{task['id']}/claim").status_code == 409
    for index in range(2):
        response = client.post("/api/games/luxe-slots/play", json={
            "bet": 10, "idempotencyKey": f"task-progress-game-{index}",
        })
        assert response.status_code == 200

    assert client.get("/api/tasks").json["tasks"][0]["canClaim"] is True
    assert client.post(f"/api/tasks/{task['id']}/claim").status_code == 200
    assert client.post(f"/api/tasks/{task['id']}/claim").status_code == 409
