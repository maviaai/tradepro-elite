import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { heatStyle, fxSamples, plainError, tone } from "@/components/quote-bits";
import { getBoard, getCalendar } from "@/lib/api";
import { breadth, currencyStrength } from "@/lib/analysis";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmtPct, fmtPx } from "@/lib/format";
import { CLASS_LABEL, fmtDigits, type Quote } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/")({ component: Home });

function Home() {
  const { user, isPending } = useCurrentUserState();
  const [gate, setGate] = useState<"pending" | "board" | "welcome">("pending");
  const board = usePoll("board", 20000, () => getBoard());
  const calendar = usePoll("cal", 10 * 60_000, () => getCalendar());
  const quotes = board.data?.quotes ?? [];
  const tape = quotes.filter((q) => q.mid != null);
  const loop = tape.length ? [...tape, ...tape] : [];
  const gold = quotes.find((q) => q.symbol === "XAUUSD");
  const silver = quotes.find((q) => q.symbol === "XAGUSD");
  const ratio = gold?.mid && silver?.mid ? gold.mid / silver.mid : null;
  const ranked = [...quotes].filter((q) => q.changePct != null).sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0));
  const strength = currencyStrength(quotes);
  const mood = breadth(quotes);

  useEffect(() => {
    let entered = false;
    try {
      entered = sessionStorage.getItem("tpe-board") === "1";
    } catch {
      entered = false;
    }
    setGate(entered ? "board" : "welcome");
  }, []);

  const events = (calendar.data?.events ?? [])
    .filter((event) => event.impact === "High")
    .slice(0, 4);

  if (gate === "pending" || isPending) {
    return <div className="grid min-h-screen place-items-center bg-bg text-sm text-muted">Opening the desk…</div>;
  }
  if (!user && gate === "welcome") return <Navigate to="/welcome" />;

  return (
    <AppShell>
      <div className="ticker border-b border-line bg-surface">
        <div className="tape-track py-2">
          {loop.map((quote, index) => (
            <Link key={`${quote.symbol}-${index}`} to="/trade/$symbol" params={{ symbol: quote.symbol }} className="mx-3 inline-flex items-center gap-2 text-xs" aria-hidden={index >= tape.length ? true : undefined}>
              <span className="text-muted">{quote.display}</span>
              <span className="num">{quote.mid == null ? "—" : fmtPx(quote.mid)}</span>
              <span className={tone(quote.changePct)}>{quote.changePct == null ? "" : fmtPct(quote.changePct)}</span>
            </Link>
          ))}
          {board.loading && !board.data && <span className="px-4 text-xs text-muted">Loading published quotes…</span>}
          {!board.loading && loop.length === 0 && !board.error && <span className="px-4 text-xs text-muted">No published prices on the board.</span>}
          {!board.loading && loop.length === 0 && board.error && <span className="px-4 text-xs text-muted">{plainError(board.error)}</span>}
        </div>
      </div>
      <div className="mx-auto max-w-screen-xl space-y-4 px-3 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-xl">
            <p className="kicker">TradePro Elite</p>
            <h1 className="mt-3 max-w-xl text-4xl sm:text-5xl">A private paper desk for forex, gold, and silver.</h1>
            <p className="mt-3 max-w-md text-sm leading-6 text-muted">Published quotes, candle history, and a virtual USD book. Nothing on this screen is a live order.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/trade/$symbol" params={{ symbol: "XAUUSD" }} className="inline-flex h-11 items-center rounded-full bg-gold px-5 text-sm font-medium text-bg">
              Open gold chart
            </Link>
            <Link to="/forex" className="inline-flex h-11 items-center rounded-full border border-line px-5 text-sm">
              Forex board
            </Link>
          </div>
        </div>
        {board.data && <p className="text-xs text-faint">{board.data.disclaimer} Updated {board.data.updatedAt.slice(11, 19)} UTC.</p>}
        {board.error && <p className="rounded-md border border-down/40 px-3 py-2 text-sm text-down">{plainError(board.error)}</p>}
        <section className="grid gap-3 lg:grid-cols-2">
          <MetalCard quote={gold} title="Gold spot" />
          <MetalCard quote={silver} title="Silver spot" extra={ratio ? `Gold/silver ratio ${ratio.toFixed(2)}` : undefined} />
        </section>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <DeskLink to="/forex" title="Forex" copy="Majors, minors, exotics, and a currency strength read." />
          <DeskLink to="/gold" title="Gold" copy="Spot bid and ask beside the COMEX candle history." />
          <DeskLink to="/silver" title="Silver" copy="Spot silver, the gold ratio, and the futures print." />
          <DeskLink to="/analysis" title="Analysis" copy="Multi-timeframe rules, with optional model commentary." />
        </section>
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Major pair day change</h2>
            <Link to="/forex" className="text-sm text-gold">Full board</Link>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {quotes.filter((quote) => quote.class === "major").map((quote) => (
              <Link key={quote.symbol} to="/trade/$symbol" params={{ symbol: quote.symbol }} className="rounded-md px-3 py-3" style={heatStyle(quote.changePct)}>
                <span className="block text-sm font-medium">{quote.display}</span>
                <span className="num mt-1 block text-xs">{quote.changePct == null ? "—" : fmtPct(quote.changePct)}</span>
              </Link>
            ))}
          </div>
        </section>
        <section className="grid gap-3 lg:grid-cols-3">
          <article className="rounded-lg border border-line bg-surface p-4">
            <h2 className="text-sm text-muted">Board breadth</h2>
            <p className="mt-2 text-sm">
              <span className="text-up">{mood.up} up</span>
              <span className="text-muted"> · </span>
              <span className="text-down">{mood.down} down</span>
              <span className="text-muted"> · {mood.flat} flat</span>
            </p>
            <p className="mt-2 text-xs text-faint">Count of instruments on this board with a published day change. Not a sentiment survey.</p>
          </article>
          <article className="rounded-lg border border-line bg-surface p-4 lg:col-span-2">
            <h2 className="text-sm text-muted">Currency strength</h2>
            <p className="mt-2 text-xs text-faint">Average day change of majors and minors where the currency is base, minus where it is quote.</p>
            {!board.loading && !quotes.some((quote) => quote.changePct != null && (quote.class === "major" || quote.class === "minor")) ? (
              <p className="mt-3 text-sm text-muted">No published day changes yet.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {strength.map((row) => {
                  const samples = fxSamples(quotes, row.currency);
                  return (
                    <div key={row.currency} className="grid grid-cols-[3rem_1fr_4rem] items-center gap-2 text-xs">
                      <span>{row.currency}</span>
                      <span className="relative h-1.5 overflow-hidden rounded-full bg-raised">
                        {samples > 0 && (
                          <span
                            className={row.score >= 0 ? "absolute start-1/2 top-0 h-full bg-up" : "absolute end-1/2 top-0 h-full bg-down"}
                            style={{ width: `${Math.min(50, Math.abs(row.score) * 20)}%` }}
                          />
                        )}
                      </span>
                      <span className={samples > 0 ? `${tone(row.score)} text-end` : "num text-end text-muted"}>{samples > 0 ? fmtPct(row.score) : "—"}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </article>
        </section>
        <section className="grid gap-3 lg:grid-cols-2">
          <Movers title="Leaders" rows={ranked.slice(0, 6)} />
          <Movers title="Laggards" rows={[...ranked].reverse().slice(0, 6)} />
        </section>
        <section className="rounded-lg border border-line bg-surface p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">High-importance events</h2>
            <Link to="/calendar" className="text-sm text-gold">Calendar</Link>
          </div>
          {calendar.loading && !calendar.data && !calendar.error && <p className="mt-2 text-sm text-muted">Loading the calendar…</p>}
          {calendar.error && <p className="mt-2 text-sm text-down">{plainError(calendar.error)}</p>}
          {!calendar.error && (
          <ul className="mt-3 divide-y divide-line">
            {events.map((event) => (
              <li key={`${event.date}-${event.title}`} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                <span>{event.country} · {event.title}</span>
                <span className="num text-xs text-muted">{event.date}</span>
              </li>
            ))}
            {!calendar.loading && events.length === 0 && <li className="py-2 text-sm text-muted">No high-importance events in the current weekly file.</li>}
          </ul>
          )}
          {calendar.data && <p className="mt-2 text-xs text-faint">{calendar.data.source} Fetched {calendar.data.fetchedAt.slice(0, 16)} UTC.</p>}
        </section>
        <p className="text-xs text-faint">
          Classes on the board: {Object.values(CLASS_LABEL).join(", ")}. Paper trading uses virtual USD after you sign in. No order leaves this app.
        </p>
      </div>
    </AppShell>
  );
}

function DeskLink({ to, title, copy }: { to: "/forex" | "/gold" | "/silver" | "/analysis"; title: string; copy: string }) {
  return (
    <Link to={to} className="panel block p-4 hover:bg-raised">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted">{copy}</p>
    </Link>
  );
}

function MetalCard({ quote, title, extra }: { quote?: Quote; title: string; extra?: string }) {
  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <Quality quote={quote} />
      </div>
      <p className="num mt-3 text-3xl">{quote?.mid == null ? "—" : fmtDigits(quote.mid, 2)}</p>
      <p className={tone(quote?.changePct)}>
        {quote?.changePct == null ? "Day change unpublished" : fmtPct(quote.changePct)}
      </p>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div><dt className="text-muted">Bid</dt><dd className="num">{quote?.bid == null ? "—" : fmtDigits(quote.bid, 2)}</dd></div>
        <div><dt className="text-muted">Ask</dt><dd className="num">{quote?.ask == null ? "—" : fmtDigits(quote.ask, 2)}</dd></div>
        <div><dt className="text-muted">Day range</dt><dd className="num">{quote?.low == null || quote.high == null ? "—" : `${fmtDigits(quote.low, 2)}–${fmtDigits(quote.high, 2)}`}</dd></div>
      </dl>
      {extra && <p className="mt-2 text-sm text-gold">{extra}</p>}
      {quote && (
        <Link to="/trade/$symbol" params={{ symbol: quote.symbol }} className="mt-3 inline-flex h-11 items-center text-sm text-gold">
          Chart {quote.display}
        </Link>
      )}
    </article>
  );
}

function Movers({ title, rows }: { title: string; rows: Quote[] }) {
  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <h2 className="font-semibold">{title}</h2>
      <ul className="mt-2 divide-y divide-line">
        {rows.map((quote) => (
          <li key={quote.symbol}>
            <Link to="/trade/$symbol" params={{ symbol: quote.symbol }} className="flex items-center justify-between py-2 text-sm">
              <span>{quote.display}<span className="ml-2 text-xs text-faint">{quote.name}</span></span>
              <span className={tone(quote.changePct)}>{quote.changePct == null ? "—" : fmtPct(quote.changePct)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}

export function Quality({ quote }: { quote?: Quote | null }) {
  if (!quote) return <span className="text-xs text-faint">…</span>;
  const label = quote.quality === "bbo" ? "BBO" : quote.quality === "delayed" ? "Delayed" : quote.quality === "reference" ? "Reference" : "No quote";
  return <span className="feed-badge" title={quote.source}>{label}</span>;
}
