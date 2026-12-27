import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { askAnalysis, getCandles } from "@/lib/api";
import { readFrame } from "@/lib/analysis";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { INSTRUMENTS } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/analysis")({ component: AnalysisPage });

function AnalysisPage() {
  const { user } = useCurrentUserState();
  const [symbol, setSymbol] = useState("XAUUSD");
  const [note, setNote] = useState<string | null>(null);
  const [rules, setRules] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const m15 = usePoll(`an:${symbol}:15m`, 60000, () => getCandles({ data: { symbol, interval: "15m" } }));
  const h1 = usePoll(`an:${symbol}:1h`, 60000, () => getCandles({ data: { symbol, interval: "1h" } }));
  const h4 = usePoll(`an:${symbol}:4h`, 60000, () => getCandles({ data: { symbol, interval: "4h" } }));
  const d1 = usePoll(`an:${symbol}:1d`, 60000, () => getCandles({ data: { symbol, interval: "1d" } }));
  const packs = [
    { interval: "15m", query: m15 },
    { interval: "1h", query: h1 },
    { interval: "4h", query: h4 },
    { interval: "1d", query: d1 },
  ];

  async function ask() {
    setPending(true);
    setError(null);
    try {
      const result = await askAnalysis({ data: { symbol, interval: "1h" } });
      setRules(result.rules);
      if (result.ok) setNote(result.text);
      else {
        setNote(null);
        setError(result.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request commentary");
    } finally {
      setPending(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Analysis</h1>
            <p className="text-sm text-muted">Rule-based reads from the published candles. Not a signal service.</p>
          </div>
          <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className="h-11 rounded-md border border-line bg-surface px-3">
            {INSTRUMENTS.map((item) => (
              <option key={item.symbol} value={item.symbol}>{item.display}</option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {packs.map(({ interval, query }) => {
            const frame = query.data ? readFrame(interval, query.data.candles) : null;
            return (
              <article key={interval} className="rounded-lg border border-line bg-surface p-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">{interval}</h2>
                  <span className={frame?.bias === "bullish" ? "text-up" : frame?.bias === "bearish" ? "text-down" : "text-muted"}>{frame?.bias ?? "…"}</span>
                </div>
                {query.error && <p className="mt-2 text-sm text-down">{query.error}</p>}
                {frame && (
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div><dt className="text-muted">Close</dt><dd className="num">{frame.close?.toPrecision(6) ?? "—"}</dd></div>
                    <div><dt className="text-muted">SMA 20 / 50</dt><dd className="num">{frame.sma20?.toPrecision(6) ?? "—"} / {frame.sma50?.toPrecision(6) ?? "—"}</dd></div>
                    <div><dt className="text-muted">RSI</dt><dd className="num">{frame.rsi?.toFixed(1) ?? "—"}</dd></div>
                    <div><dt className="text-muted">MACD hist</dt><dd className="num">{frame.macdHist?.toPrecision(4) ?? "—"}</dd></div>
                    <div><dt className="text-muted">ADX</dt><dd className="num">{frame.adx?.toFixed(1) ?? "—"}</dd></div>
                    <div><dt className="text-muted">ATR</dt><dd className="num">{frame.atr?.toPrecision(4) ?? "—"}</dd></div>
                  </dl>
                )}
                {frame && <p className="mt-2 text-xs text-faint">{frame.note}</p>}
              </article>
            );
          })}
        </div>
        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Commentary</h2>
          <p className="mt-1 text-sm text-muted">Optional model note for signed-in users. It can be wrong. It is not a recommendation and it does not promise a result.</p>
          {user ? (
            <button type="button" disabled={pending} onClick={() => void ask()} className="mt-3 h-11 rounded-md bg-gold px-4 font-semibold text-bg disabled:opacity-60">
              {pending ? "Writing…" : "Summarize the 1h conditions"}
            </button>
          ) : (
            <p className="mt-3 text-sm text-muted">Sign in to request a written summary. The table above does not need an account.</p>
          )}
          {rules && <p className="mt-3 text-sm">{rules}</p>}
          {note && <p className="mt-3 text-sm text-fg">{note}</p>}
          {error && <p className="mt-3 text-sm text-down">{error}</p>}
        </section>
      </div>
    </AppShell>
  );
}
