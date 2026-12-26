# TradePro Elite

Paper trading desk for forex, gold, silver, indices, and a short list of commodities and crypto. It is a full web app: accounts, a virtual USD book, published market quotes, candlestick charts, working orders, a journal, and an admin desk.

**This app does not place real orders and does not hold broker credentials.** Balances are simulated and labeled as such. Nothing is sent to a venue.

## What you can do

- Sign up with name, username, email, optional phone, and country, or sign in with email, username, Google, or X
- Reset a password with an on-screen code (no mail server is wired into this deployment)
- Optional authenticator codes (TOTP). There is no SMS factor. An admin can clear a lost authenticator.
- Start with **100,000 virtual USD**
- Watch majors, minors, exotics (including USD/PKR), gold, silver, COMEX futures, indices, and a few commodities and crypto names
- Open a dedicated forex board, a gold desk, and a silver desk
- Keep a watchlist on the account, or a browser list before you sign in
- Chart 1m through monthly bars as candlesticks, hollow candles, Heikin Ashi, bars, line, or area
- Add moving averages, VWAP, Bollinger, Ichimoku, RSI, MACD, stochastic, CCI, ADX, ATR, volume, and OBV when the feed publishes the inputs
- Draw horizontal lines, trendlines, and Fibonacci levels, then download a chart image
- Place paper market, limit, and stop orders with stop-loss, take-profit, leverage, and a confirmation step
- Size a position from account risk, and keep a private journal
- Read an economic calendar and headlines that link back to the publisher
- Administer users, halt a symbol, and read feed status if your account is an admin

The first account created becomes the admin. Regular users cannot open admin data; the server checks the role.

## Market data

Quotes and candles are **not invented**.

| What | Source | What it is |
| --- | --- | --- |
| Forex and metals bid/ask | Swissquote public best bid/offer | Polled, not a private stream |
| Last price, day range, OHLC | Yahoo Finance chart API | Delayed public print |
| Gold and silver candles | COMEX front month (`GC=F`, `SI=F`) | Exchange futures, not OTC spot history. Spot bid/ask stay on the Swissquote XAU/USD and XAG/USD quotes |
| Daily FX fallback | Frankfurter (ECB reference) | Used only if Yahoo has no print. Labeled reference |
| Calendar | Fair Economy Media weekly JSON | Forex Factory calendar file. Actuals only when that file includes them |
| News | Federal Reserve, Yahoo Finance, BBC Business | Original links and publication times |

If a feed fails, the symbol shows **No quote**. The desk does not substitute a random price.

USD/PKR has a Yahoo print and no Swissquote bid/ask, so spread is shown as unpublished.

Volume is shown only when the feed publishes it. FX volume is often blank.

## Stack

The running app is TanStack Start (React, TypeScript, Tailwind) on this host, not a separate Next.js project. Auth is Better Auth (email plus Google and X). Postgres is Neon when `DATABASE_URL` is set, and embedded Postgres in local preview. Charts use TradingView Lightweight Charts.

Optional chart commentary calls the xAI API from the server when `XAI_API_KEY` is present. It is user-initiated, capped, and worded as commentary rather than a signal. The rule-based read does not need that key.

## Setup

```bash
npm install
npm run dev
```

The dev server listens on port 8080. You do not need a `.env` file for local preview.

Copy `.env.example` if you point a deployment at your own Postgres. Never commit real secrets.

- `npm run dev` — development server
- `npm run build` — production build and database migrations
- `npm run typecheck` — TypeScript
- `npm run db:migrate` — apply `migrations/*.sql`

## Database

Schema lives in `migrations/`. `0001_auth.sql` is the auth provider schema. `0002_tradepro.sql` is the shared profile and ledger tables. `0003_elite.sql` is the forex paper book, preferences, and feed log. `0004_identity.sql` adds username, phone, country, notices, sign-in audit, and announcements. Applied files are not edited in place.

Opening the app shows a short TradePro Elite splash, then a welcome screen for a signed-out visitor. Returning visitors who choose the public board stay on the markets. After sign-in the account page greets that user. Verification and password-reset codes are shown on screen because this deployment has no outbound email credentials. Do not invent an SMTP password to make those codes look emailed.

## Security

- Passwords are hashed by Better Auth.
- Every balance, order, journal, and profile query is scoped to the signed-in user on the server.
- Admin actions check the profile role on the server.
- Suspended accounts cannot trade or move virtual funds.
- Provider credentials stay on the server. This build does not use a private market-data key.
- Do not connect an exchange trading key here. Live brokerage would need a regulated API and an explicit extra confirmation path that this version does not implement.

## Publishing

Production hosting for this workspace is the platform deploy (Vercel). Connect the repository from the host’s publish flow and let it inject `DATABASE_URL` and auth secrets. Do not put those values in the client bundle.

## Project layout

- `src/routes` — pages and the auth API route
- `src/lib/api.ts` — server functions the UI calls
- `src/lib/engine.server.ts` — paper margin book, journal, and admin rules
- `src/lib/market-data.server.ts` — public quotes, candles, calendar, and news
- `src/lib/indicators.ts` — indicator math on the candle series
- `src/components` — shell and chart
