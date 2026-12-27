import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getTimeframes } from "@/lib/api";
import { INSTRUMENTS } from "@/lib/instruments";

export const Route = createFileRoute("/_app/mtf")({ component: MtfPage });

function MtfPage() {
  const [symbol, setSymbol] = useState("XAUUSD");
  const [pending, setPending] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof getTimeframes>> | null>(null);

  async function run(next = symbol) {
    setPending(true);
    try {
      setData(await getTimeframes({ data: { symbol: next } }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The read did not finish");
    } finally {
      setPending(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Timeframes</p>
          <h1 className="mt-1 text-4xl">Same market, five windows</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            15 minutes, 1 hour, 4 hours, daily, and weekly. RSI 14, MACD histogram, SMA 20 against SMA 50, ATR as a percent of the last close, and the nearest swing high and low. One minute stays on the chart, where you can see the bars.
          </p>
        </div>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run();
          }}
        >
          <select value={symbol} onChange={(event) => setSymbol(event.target.value)} className="h-11 min-w-48 rounded-md border border-line bg-surface px-3">
            {INSTRUMENTS.map((item) => (
              <option key={item.symbol} value={item.symbol}>{item.display}</option>
            ))}
          </select>
          <button type="submit" disabled={pending} className="h-11 rounded-full bg-gold px-4 text-sm text-bg disabled:opacity-60">{pending ? "Reading…" : "Read"}</button>
          <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => { setSymbol("XAUUSD"); void run("XAUUSD"); }}>Gold</button>
        </form>
        {data && (
          <>
            <p className="text-xs text-faint">{data.caution}</p>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[46rem] text-left text-sm">
                <thead className="bg-surface text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Frame</th>
                    <th className="px-3 py-2 font-medium">RSI</th>
                    <th className="px-3 py-2 font-medium">MACD hist</th>
                    <th className="px-3 py-2 font-medium">Averages</th>
                    <th className="px-3 py-2 font-medium">ATR</th>
                    <th className="px-3 py-2 font-medium">Swing</th>
                  </tr>
                </thead>
                <tbody>
                  {data.frames.map((frame) => (
                    <tr key={frame.interval} className="border-t border-line">
                      <td className="px-3 py-2">
                        <Link to="/trade/$symbol" params={{ symbol: data.symbol }} className="font-medium hover:text-gold">{frame.interval}</Link>
                        <span className="mt-0.5 block text-xs text-faint">{frame.bars} bars</span>
                      </td>
                      <td className="num px-3 py-2">{frame.rsi == null ? "—" : frame.rsi.toFixed(1)}</td>
                      <td className="num px-3 py-2">{frame.macdHist == null ? "—" : frame.macdHist.toFixed(4)}</td>
                      <td className="px-3 py-2 text-muted">{frame.smaState ?? "—"}</td>
                      <td className="num px-3 py-2">{frame.atrPct == null ? "—" : `${frame.atrPct.toFixed(2)}%`}</td>
                      <td className="num px-3 py-2 text-xs text-muted">{frame.support ?? "—"} / {frame.resistance ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
