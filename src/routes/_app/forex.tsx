import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Quality, fxSamples, heatStyle, tone } from "@/components/quote-bits";
import { getBoard } from "@/lib/api";
import { currencyStrength } from "@/lib/analysis";
import { fmtPct, fmtPx } from "@/lib/format";
import { activeSessions, fmtDigits, fxMarketOpen, getInstrument, type Quote } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/forex")({ component: ForexPage });

const GROUPS = [
  { id: "major", label: "Majors" },
  { id: "minor", label: "Minors" },
  { id: "exotic", label: "Exotics" },
] as const;

function ForexPage() {
  const board = usePoll("board", 20000, () => getBoard());
  const [group, setGroup] = useState<(typeof GROUPS)[number]["id"] | "all">("all");
  const [query, setQuery] = useState("");
  const quotes = (board.data?.quotes ?? []).filter((row) => row.class === "major" || row.class === "minor" || row.class === "exotic");
  const strength = currencyStrength(board.data?.quotes ?? []);
  const now = new Date();
  const open = fxMarketOpen(now);
  const sessions = activeSessions(now);
  const rows = useMemo(() => {
    return quotes
      .filter((row) => (group === "all" ? true : row.class === group))
      .filter((row) => `${row.display} ${row.symbol}`.toLowerCase().includes(query.trim().toLowerCase()))
      .sort((a, b) => a.display.localeCompare(b.display));
  }, [quotes, group, query]);

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-xl space-y-4 px-3 py-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="kicker">Foreign exchange</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Forex board</h1>
            <p className="mt-1 text-sm text-muted">
              {open ? "The weekly FX window is open." : "The weekly FX window is closed."} {sessions.length ? `Active sessions: ${sessions.join(", ")}.` : "No cash session is in its usual window."}
            </p>
          </div>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a pair" className="h-11 w-full rounded-md border border-line bg-surface px-3 sm:w-56" />
        </div>
        {board.data && <p className="text-xs text-faint">{board.data.disclaimer}</p>}
        {board.error && <p className="text-sm text-down">{board.error}</p>}
        <section>
          <h2 className="mb-2 text-sm text-muted">Day change</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {quotes.filter((row) => row.class === "major").map((row) => (
              <Link key={row.symbol} to="/trade/$symbol" params={{ symbol: row.symbol }} className="rounded-md px-3 py-3" style={heatStyle(row.changePct)}>
                <span className="block text-sm font-medium">{row.display}</span>
                <span className="num mt-1 block text-sm">{row.mid == null ? "—" : fmtPx(row.mid)}</span>
                <span className="num block text-xs">{row.changePct == null ? "—" : fmtPct(row.changePct)}</span>
              </Link>
            ))}
          </div>
        </section>
        <section className="panel p-4">
          <h2 className="text-sm text-muted">Currency strength</h2>
          <p className="mt-1 text-xs text-faint">Average day change where the currency is the base, minus where it is the quote. Majors and minors only.</p>
          <div className="mt-3 space-y-2">
            {strength.map((row) => {
              const samples = fxSamples(board.data?.quotes ?? [], row.currency);
              return (
              <div key={row.currency} className="grid grid-cols-[3rem_1fr_4.5rem] items-center gap-2 text-xs">
                <span>{row.currency}</span>
                <span className="relative h-1.5 overflow-hidden rounded-full bg-raised">
                  {samples > 0 && (
                    <span className={row.score >= 0 ? "absolute start-1/2 top-0 h-full bg-up" : "absolute end-1/2 top-0 h-full bg-down"} style={{ width: `${Math.min(50, Math.abs(row.score) * 20)}%` }} />
                  )}
                </span>
                <span className={samples > 0 ? `${tone(row.score)} text-end` : "num text-end text-muted"}>{samples > 0 ? fmtPct(row.score) : "—"}</span>
              </div>
              );
            })}
          </div>
        </section>
        <div className="flex flex-wrap gap-1">
          <Filter on={group === "all"} onClick={() => setGroup("all")}>All pairs</Filter>
          {GROUPS.map((item) => (
            <Filter key={item.id} on={group === item.id} onClick={() => setGroup(item.id)}>{item.label}</Filter>
          ))}
        </div>
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Pair</th>
                <th className="px-3 py-2 font-medium">Bid</th>
                <th className="px-3 py-2 font-medium">Ask</th>
                <th className="px-3 py-2 font-medium">Spread</th>
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 font-medium">High / low</th>
                <th className="px-3 py-2 font-medium">Quality</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <FxRow key={row.symbol} quote={row} />
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-4 text-muted">No pairs match.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

function Filter({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className={on ? "h-9 rounded-md bg-raised px-3 text-sm" : "h-9 rounded-md px-3 text-sm text-muted"}>
      {children}
    </button>
  );
}

function FxRow({ quote }: { quote: Quote }) {
  const digits = getInstrument(quote.symbol)?.digits ?? 5;
  return (
    <tr className="border-t border-line">
      <td className="px-3 py-2">
        <Link to="/trade/$symbol" params={{ symbol: quote.symbol }} className="font-medium hover:text-gold">{quote.display}</Link>
        <div className="text-xs capitalize text-faint">{quote.class}</div>
      </td>
      <td className="num px-3 py-2">{quote.bid == null ? "—" : fmtDigits(quote.bid, digits)}</td>
      <td className="num px-3 py-2">{quote.ask == null ? "—" : fmtDigits(quote.ask, digits)}</td>
      <td className="num px-3 py-2">{quote.spreadPips == null ? "—" : quote.spreadPips.toFixed(1)}</td>
      <td className={"px-3 py-2 " + tone(quote.changePct)}>{quote.changePct == null ? "—" : fmtPct(quote.changePct)}</td>
      <td className="num px-3 py-2 text-xs">{quote.low == null || quote.high == null ? "—" : `${fmtDigits(quote.low, digits)} / ${fmtDigits(quote.high, digits)}`}</td>
      <td className="px-3 py-2"><Quality quote={quote} /></td>
    </tr>
  );
}
