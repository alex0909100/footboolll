# FOOTBALL CHAMPIONS

Football Champions is a Telegram Mini App for free-to-play football games. Coins are virtual demo points only: there are no deposits, withdrawals, cash prizes, or real-money bets.

The Telegram link alone does not expose the reference app's internal screens. Visible mechanics were taken from the supplied recording; mechanics or backend details that could not be verified are explicitly treated as demo assumptions below.

## What is included

- **React, TypeScript, Vite:** responsive Russian-language Mini App UI, Telegram WebApp SDK integration, five bottom-navigation sections (Home, Games, Wheel, Wallet, Profile), ten individual game screens, and a separate `/admin` console. Bonuses and tournaments remain reachable from Home and Profile.
- **Flask, SQLAlchemy, SQLite:** Telegram initData validation, user sessions, wallet ledger, server-generated game results, promo codes, tasks, referrals, tournaments, and admin APIs.
- **Safety:** fake client balances/results are never accepted; game payouts are calculated on the server. Daily rewards, promo redemptions, game plays, tasks, and tournament entries have database uniqueness constraints. Admin credentials are supplied through environment variables.
- **Automated tests:** Telegram auth rejection, bonus replay prevention, game idempotency, stateful game actions, daily Wheel limits, and admin access.

## Games and mechanics

The catalogue contains exactly ten games: The Luxe Slots, Egypt Treasures, Crash, Blackjack, Mines, Dice, Rock Paper Scissors, Turtle Race, Minedrop, and SlonPoker. Home features four popular games. The catalogue uses a two-column grid on mobile. Game actions, balance debits, payouts, and round state are processed by the backend; the client never supplies an authoritative result or payout.

Several exact rules were not discernible from the reference recording. These demo defaults are used and are not represented as verified original rules:

- Slots use demo paytables; Luxe Slots awards a jackpot when five cups align. Egypt Treasures awards five simulated free spins when a Scatter condition is met.
- Crash uses a server-generated crash point capped at 100x and a display growth rate of 0.35x per second.
- Blackjack uses a standard deck, dealer stands on 17, pushes return the stake, and Double is available on the opening hand.
- Mines uses a 5×5 field and a 0.97 payout coefficient. Minedrop uses five rows and three lanes.
- Dice uses 100 discrete outcomes. Rock Paper Scissors returns the stake on a draw; Turtle Race has three racers and a 3x winner payout.
- SlonPoker is a single-player Texas Hold'em demo against a server-controlled bot, not a multiplayer poker room. The Cash Games/Cash Tables selectors choose virtual buy-ins; Spin & Go starts a single demo hand, not a tournament bracket. Its Tournaments tab opens the existing Football Champions virtual tournaments.
- Wheel is a separate daily free spin with virtual rewards. It is not a real-money wheel.

All coins are free virtual FC. There are no deposits, withdrawals, real-money stakes, or cash prizes.

## Requirements

- Python 3.11 or later
- Node.js 20 or later
- A Telegram bot token for deployment. Local development can use the development-only test identity instead.

## Run on Windows

Open two PowerShell windows in this project folder.

### 1. Start the backend

```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
```

Open `backend\.env`. For local development, keep `APP_ENV=development` and `TEST_AUTH_ENABLED=true`. Change `ADMIN_PASSWORD` to a password of your choice. Do not enable test authentication in production.

Create/update the local database and start Flask:

```powershell
flask --app app db upgrade
python app.py
```

The API is available at `http://localhost:5000`. The checked-in initial migration creates the local SQLite schema.

### 2. Start the Mini App frontend

In the second PowerShell window, from the project root:

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:5173`. When running outside Telegram, the frontend uses a test identity only if the backend has `TEST_AUTH_ENABLED=true` and is not in production mode. The test identity is never accepted when `APP_ENV=production`.

The admin console is at `http://localhost:5173/admin`. Sign in with `ADMIN_USERNAME` and `ADMIN_PASSWORD` from `backend\.env`.

## Telegram setup

1. Create a bot with [@BotFather](https://t.me/BotFather) and set its Mini App URL to your HTTPS frontend URL.
2. Set `TELEGRAM_BOT_TOKEN` in `backend\.env`. Do not expose this token in frontend configuration.
3. Set `APP_ENV=production`, `TEST_AUTH_ENABLED=false`, `COOKIE_SECURE=true`, and replace `SECRET_KEY` with a random value of at least 32 characters. Set a unique admin password of at least 16 characters. Production startup rejects placeholder secrets, missing bot credentials, non-HTTPS CORS origins, insecure cookies, and the local in-memory rate-limit store.
4. Set `CORS_ORIGINS` to the exact HTTPS frontend origin and set `VITE_API_URL` to the backend URL when the API is hosted separately. If the frontend and API are on different sites, set `SESSION_COOKIE_SAMESITE=None` (secure cookies are required for this mode); otherwise keep `Lax`.
5. Set `VITE_BOT_USERNAME` to the bot username (without `@`) so referral links point to the correct bot.
6. Use HTTPS for both the Mini App and API. For PostgreSQL, set `DATABASE_URL` to a SQLAlchemy URL such as `postgresql+psycopg://user:password@host:5432/football_champions`.

Telegram user identity is accepted only after validating the WebApp initData HMAC using the bot token. The frontend does not send an authoritative Telegram ID. Admin sign-in uses a separate username/password session.

## Database migrations

Models include users, transactions, games, game sessions, bonuses, promo codes and activations, referrals, achievements, tasks, admin users, tournaments, tournament entries, and app settings, with foreign keys, uniqueness constraints, and indexes.

For schema changes, activate the backend virtual environment and run:

```powershell
flask --app app db migrate -m "describe the schema change"
flask --app app db upgrade
```

Review generated migration files before deploying. `db.create_all()` also provisions a fresh local database for a beginner-friendly first run; migrations are the production schema-change workflow.

The current stateful-game and Wheel features require the checked-in migration `9a0d4c7e21bf`. Before upgrading an existing database, make a backup, then run `flask --app app db upgrade` from `backend`. Existing game records and round history are retained; legacy games are deactivated rather than deleted.

## Tests and production build

From the project root:

```powershell
cd backend
python -m pytest
cd ..
npm run build
```

The frontend build output is written to `dist\`. Serve that directory behind an HTTPS web server and proxy API requests to the Flask service for deployment.

## Current implementation and next steps

**Implemented:** Home, the ten-game catalogue, individual game screens, Wallet, daily Wheel, Profile, bonuses, referrals, tournaments, and the admin console. Daily streak bonuses, promo redemption, server-checked task claims, achievements, referral rewards, tournament standings, Telegram initData auth, development-only local login, SQLite persistence, and automated backend tests remain available.

**Before public launch:** back up and migrate the production database, set up the Telegram bot and HTTPS hosting, configure production secrets and PostgreSQL, review the migration, and perform end-to-end testing inside Telegram clients on Android/iOS/Desktop. Multiplayer Poker, a true Spin & Go bracket, and any reference rules not visible in the recording are not implemented as verified original mechanics. This repository does not include bot provisioning or hosting credentials.
