import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getBoard, scanIndicators } from "@/lib/api";
import { fmtPct } from "@/lib/format";
import { fmtDigits, getInstrument } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/scanner")({ component: ScannerPage });

const DEFAULT = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "XAGUSD", "BTCUSD", "SPX", "DAX"];

function rangePct(high: number | null, low: number | null, mid: number | null) {
  if (high == null || low == null || !mid) return null;
  return ((high - low) / mid) * 100;
}

function ScannerPage() {
  const board = usePoll("board", 20000, () => getBoard());
  const [minMove, setMinMove] = useState("0.3");
  const [mode, setMode] = useState<"movers" | "range" | "volume">("movers");
  const [scan, setScan] = useState<Awaited<ReturnType<typeof scanIndicators>> | null>(null);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const min = Number(minMove);
    const list = (board.data?.quotes ?? []).filter((quote) => {
      if (mode === "volume") return quote.volumePublished && quote.volume != null;
      if (mode === "movers") return quote.changePct != null && Math.abs(quote.changePct) >= (Number.isFinite(min) ? min : 0);
      return rangePct(quote.high, quote.low, quote.mid) != null;
    });
    return list.sort((a, b) => {
      if (mode === "volume") return (b.volume ?? 0) - (a.volume ?? 0);
      if (mode === "range") return (rangePct(b.high, b.low, b.mid) ?? 0) - (rangePct(a.high, a.low, a.mid) ?? 0);
      return Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0);
    }).slice(0, 25);
  }, [board.data, minMove, mode]);

  async function runScan() {
    const symbols = (rows.length ? rows.map((row) => row.symbol) : DEFAULT).slice(0, 8);
    setBusy(true);
    try {
      setScan(await scanIndicators({ data: { symbols } }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The scan did not finish");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-xl space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Scanner</p>
          <h1 className="mt-1 text-4xl">What moved</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Movers and session range use the published board. Volume only includes names whose feed published volume. The indicator read uses daily candles, at most eight names, and is a calculation on that history — not a signal.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["movers", "range", "volume"] as const).map((item) => (
            <button key={item} type="button" onClick={() => setMode(item)} className={mode === item ? "h-10 rounded-full bg-raised px-4 text-sm" : "h-10 rounded-full border border-line px-4 text-sm text-muted"}>
              {item === "movers" ? "Biggest move" : item === "range" ? "Widest range" : "Published volume"}
            </button>
          ))}
          {mode === "movers" && (
            <input value={minMove} onChange={(event) => setMinMove(event.target.value)} className="h-10 w-28 rounded-full border border-line bg-surface px-3 text-sm" aria-label="Minimum absolute percent" />
          )}
          <button type="button" disabled={busy} onClick={() => void runScan()} className="h-10 rounded-full bg-gold px-4 text-sm text-bg disabled:opacity-60">
            {busy ? "Reading candles…" : "Read RSI on these"}
          </button>
        </div>
        {board.error && <p className="text-sm text-down">{board.error}</p>}
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Instrument</th>
                <th className="px-3 py-2 font-medium">Mid</th>
                <th className="px-3 py-2 font-medium">Change</th>
                <th className="px-3 py-2 font-medium">Range</th>
                <th className="px-3 py-2 font-medium">Volume</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((quote) => (
                <tr key={quote.symbol} className="border-t border-line">
                  <td className="px-3 py-2">
                    <Link to="/trade/$symbol" params={{ symbol: quote.symbol }} className="font-medium hover:text-gold">{quote.display}</Link>
                  </td>
                  <td className="num px-3 py-2">{quote.mid == null ? "—" : fmtDigits(quote.mid, getInstrument(quote.symbol)?.digits ?? 2)}</td>
                  <td className={quote.changePct != null && quote.changePct >= 0 ? "num px-3 py-2 text-up" : "num px-3 py-2 text-down"}>{quote.changePct == null ? "—" : fmtPct(quote.changePct)}</td>
                  <td className="num px-3 py-2">{rangePct(quote.high, quote.low, quote.mid)?.toFixed(2) ?? "—"}%</td>
                  <td className="num px-3 py-2">{quote.volumePublished && quote.volume != null ? quote.volume.toLocaleString() : "Unpublished"}</td>
                </tr>
              ))}
              {board.data && rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-muted">Nothing matches.</td></tr>}
            </tbody>
          </table>
        </div>
        {scan && (
          <section className="panel p-4">
            <h2 className="text-lg">Daily indicator read</h2>
            <p className="mt-1 text-xs text-faint">{scan.scanned} names · {scan.interval}. RSI 14, SMA 20 against SMA 50, MACD histogram. Computed here from the candle response. Not a forecast.</p>
            <ul className="mt-3 divide-y divide-line text-sm">
              {scan.rows.map((row) => (
                <li key={row.symbol} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link to="/trade/$symbol" params={{ symbol: row.symbol }} className="font-medium hover:text-gold">{row.display}</Link>
                  <span className="num">RSI {row.rsi == null ? "—" : row.rsi.toFixed(1)}</span>
                  <span className="text-muted">{row.smaState ?? "SMA unavailable"}</span>
                  <span className="num text-muted">MACD {row.macdHist == null ? "—" : row.macdHist.toFixed(4)}</span>
                  <span className="text-xs text-faint">{row.bars} bars</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </AppShell>
  );
}
