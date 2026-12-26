# TradePro

Paper-trading terminal inspired by professional crypto exchanges. It is a full web app: accounts, a virtual wallet, live public market data, candlestick charts, order entry, and an admin desk.

**This app does not place real orders and does not custody real funds.** Balances, deposits, and withdrawals are simulated and labeled as such.

## What you can do

- Sign up and sign in with email and password, Google, or X
- Reset a password with an on-screen code (no mail server is wired into this deployment)
- Verify an email address with an on-screen code for the same reason
- Start with **100,000 virtual USDT**
- Watch BTC, ETH, SOL, BNB, XRP, and other pairs
- Chart 1m, 5m, 15m, 1h, 4h, 1d, and 1w candles
- Place market and limit orders, attach stop-loss and take-profit on buys, and cancel working orders
- Review the order book, recent public trades, your fills, and wallet history
- Administer users, halt markets, and read platform stats if your account is an admin

The first account created becomes the admin. Regular users cannot open admin data; the server checks the role.

## Market data

Prices, candles, books, and trades are loaded from public Binance market-data endpoints (no API key, no trading permission). If that feed fails, the app falls back to CoinGecko, then to clearly labeled **simulated** prices. The interface shows which source is active.

## Stack

- TanStack Start (React) and Tailwind CSS
- Better Auth (email/password hashing plus Google and X)
- Postgres (Neon when `DATABASE_URL` is set, embedded Postgres in local preview)
- TradingView Lightweight Charts
- Public Binance and CoinGecko market data

## Setup

```bash
npm install
npm run dev
```

The dev server listens on port 8080. You do not need a `.env` file for local preview.

Copy `.env.example` if you want to point a deployment at your own Postgres. Never commit real secrets. `.gitignore` already excludes `.env`.

Useful scripts:

- `npm run dev` — development server
- `npm run build` — production build and database migrations
- `npm run typecheck` — TypeScript
- `npm run db:migrate` — apply `migrations/*.sql`

## Database

Schema lives in `migrations/`. `0001_auth.sql` is the auth provider schema. `0002_tradepro.sql` is the paper wallet, orders, trades, and admin tables. Applied files are not edited in place; add a new numbered file for later changes.

## Security notes

- Passwords are hashed by Better Auth. The app never stores them in plaintext.
- Every balance, order, and profile query is scoped to the signed-in user on the server.
- Admin actions check the profile role on the server.
- Suspended accounts cannot trade or move virtual funds.
- Do not connect an exchange trading key to this codebase. It is paper-only by design.

## Project layout

- `src/routes` — pages and the auth API route
- `src/lib/api.ts` — server functions the UI calls
- `src/lib/engine.server.ts` — paper matching, wallet, and admin rules
- `src/lib/market-data.server.ts` — public market feeds and the simulated fallback
- `src/components` — shell, chart, and auth layout
