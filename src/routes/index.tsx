import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ShieldCheck, Wallet, CandlestickChart } from "lucide-react";
import { getMarkets } from "@/lib/api";
import { SignedIn, SignedOut } from "@/lib/auth/gates";
import { fmtCompact, fmtPct, fmtPx } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const { data } = usePoll("markets", 15000, () => getMarkets());
  const tickers = data?.tickers ?? [];
  const tape = tickers.length ? [...tickers, ...tickers] : [];
  const btc = tickers.find((t) => t.symbol === "BTCUSDT");

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="flex h-14 items-center justify-between px-4">
        <Link to="/" className="font-semibold tracking-tight">
          TradePro
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          <Link to="/markets" className="rounded-md px-3 py-2 text-muted hover:text-fg">
            Markets
          </Link>
          <SignedOut>
            <Link to="/login" className="rounded-md px-3 py-2 text-muted hover:text-fg">
              Sign in
            </Link>
            <Link to="/register" className="rounded-md bg-gold px-3 py-2 font-semibold text-bg">
              Open account
            </Link>
          </SignedOut>
          <SignedIn>
            <Link to="/dashboard" className="rounded-md bg-gold px-3 py-2 font-semibold text-bg">
              Open terminal
            </Link>
          </SignedIn>
        </nav>
      </header>

      <div className="overflow-hidden border-y border-line bg-surface">
        <div className="tape-track py-2">
          {tape.map((ticker, index) => (
            <span key={`${ticker.symbol}-${index}`} className="mx-4 inline-flex items-center gap-2 text-xs">
              <span className="text-muted">{ticker.base}</span>
              <span className="num">{fmtPx(ticker.price)}</span>
              <span className={ticker.changePct >= 0 ? "num text-up" : "num text-down"}>{fmtPct(ticker.changePct)}</span>
            </span>
          ))}
          {tape.length === 0 && <span className="px-4 text-xs text-muted">Loading market tape…</span>}
        </div>
      </div>

      <main className="mx-auto grid max-w-screen-xl gap-10 px-4 py-12 lg:grid-cols-[1.2fr_0.8fr] lg:py-20">
        <section className="rise">
          <p className="text-sm font-medium text-gold">Paper terminal</p>
          <h1 className="mt-3 max-w-xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Trade the board. Keep the risk fictional.
          </h1>
          <p className="mt-4 max-w-xl text-muted">
            TradePro is a full desk for virtual funds: live or delayed public prices, candlestick charts,
            order book, limit and market orders, stops, and an admin console. Nothing here moves real money.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/trade/$symbol" params={{ symbol: "BTCUSDT" }} className="inline-flex items-center gap-2 rounded-md bg-gold px-4 py-3 font-semibold text-bg">
              Trade BTC <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/markets" className="rounded-md border border-line px-4 py-3 font-medium hover:bg-raised">
              Browse markets
            </Link>
          </div>
          {data && <p className="mt-4 max-w-xl text-xs text-faint">{data.note}</p>}
        </section>

        <aside className="rise rounded-lg border border-line bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted">Bitcoin</p>
            <span className="rounded-sm bg-raised px-2 py-1 text-xs text-muted">{data?.source ?? "…"}</span>
          </div>
          <p className="num mt-3 text-3xl">{btc ? fmtPx(btc.price) : "—"}</p>
          <p className={btc && btc.changePct >= 0 ? "num text-up" : "num text-down"}>{btc ? fmtPct(btc.changePct) : ""}</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-md bg-bg p-3">
              <dt className="text-muted">24h high</dt>
              <dd className="num">{btc ? fmtPx(btc.high) : "—"}</dd>
            </div>
            <div className="rounded-md bg-bg p-3">
              <dt className="text-muted">24h low</dt>
              <dd className="num">{btc ? fmtPx(btc.low) : "—"}</dd>
            </div>
            <div className="rounded-md bg-bg p-3">
              <dt className="text-muted">Volume</dt>
              <dd className="num">{btc ? fmtCompact(btc.volume) : "—"}</dd>
            </div>
            <div className="rounded-md bg-bg p-3">
              <dt className="text-muted">Market cap</dt>
              <dd className="num">
                {btc?.marketCap ? fmtCompact(btc.marketCap) : "—"}
                {btc?.marketCapIllustrative ? " *" : ""}
              </dd>
            </div>
          </dl>
        </aside>
      </main>

      <section className="mx-auto grid max-w-screen-xl gap-4 px-4 pb-16 sm:grid-cols-3">
        {[
          { icon: CandlestickChart, title: "Real charts", copy: "Candles from 1 minute to 1 week, plus a live book and tape when the public feed answers." },
          { icon: Wallet, title: "100,000 USDT paper", copy: "Every new account starts with virtual funds. Fills, fees, and P&L stay inside this app." },
          { icon: ShieldCheck, title: "Accounts & admin", copy: "Email, Google, or X sign-in. Roles keep the admin desk away from regular traders." },
        ].map((item) => (
          <article key={item.title} className="rounded-lg border border-line bg-surface p-4">
            <item.icon className="h-5 w-5 text-gold" />
            <h2 className="mt-3 font-semibold">{item.title}</h2>
            <p className="mt-1 text-sm text-muted">{item.copy}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
