import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { deleteStrategy, getStrategies, runBacktest, saveStrategy } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { INSTRUMENTS, INTERVALS, type Interval } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/lab")({ component: LabPage });

function LabPage() {
  const { user } = useCurrentUserState();
  const saved = usePoll(user?.id ?? "lab-off", 30000, () => (user ? getStrategies() : Promise.resolve([])));
  const [symbol, setSymbol] = useState("XAUUSD");
  const [interval, setInterval] = useState<Interval>("1d");
  const [rule, setRule] = useState<"sma-cross" | "rsi">("sma-cross");
  const [fast, setFast] = useState("10");
  const [slow, setSlow] = useState("30");
  const [buy, setBuy] = useState("30");
  const [sell, setSell] = useState("70");
  const [cost, setCost] = useState("2");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof runBacktest>> | null>(null);

  async function run() {
    setPending(true);
    try {
      setResult(await runBacktest({
        data: { symbol, interval, rule, fast: Number(fast), slow: Number(slow), buy: Number(buy), sell: Number(sell), costBps: Number(cost), rsiPeriod: 14 },
      }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The simulation did not finish");
    } finally {
      setPending(false);
    }
  }

  const peak = Math.max(1, ...(result?.equity.map((point) => point.value) ?? [1]));

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Lab</p>
          <h1 className="mt-1 text-4xl">A rule on past bars</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Long only. The SMA rule buys when the fast average crosses above the slow one and sells on the cross back. The RSI rule buys when RSI crosses under the buy level and sells when it crosses over the sell level. Fills use the bar close. This is a simulation, not a track record.
          </p>
        </div>
        <form
          className="panel grid gap-2 p-4 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run();
          }}
        >
          <select value={symbol} onChange={(event) => setSymbol(event.target.value)} className="h-11 rounded-md border border-line bg-bg px-3">
            {INSTRUMENTS.map((item) => <option key={item.symbol} value={item.symbol}>{item.display}</option>)}
          </select>
          <select value={interval} onChange={(event) => setInterval(event.target.value as Interval)} className="h-11 rounded-md border border-line bg-bg px-3">
            {INTERVALS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <select value={rule} onChange={(event) => setRule(event.target.value as "sma-cross" | "rsi")} className="h-11 rounded-md border border-line bg-bg px-3">
            <option value="sma-cross">SMA cross</option>
            <option value="rsi">RSI cross</option>
          </select>
          <input value={fast} onChange={(event) => setFast(event.target.value)} className="h-11 rounded-md border border-line bg-bg px-3" aria-label="Fast average" />
          <input value={slow} onChange={(event) => setSlow(event.target.value)} className="h-11 rounded-md border border-line bg-bg px-3" aria-label="Slow average" />
          <input value={cost} onChange={(event) => setCost(event.target.value)} className="h-11 rounded-md border border-line bg-bg px-3" aria-label="Cost in basis points" />
          {rule === "rsi" && (
            <>
              <input value={buy} onChange={(event) => setBuy(event.target.value)} className="h-11 rounded-md border border-line bg-bg px-3" aria-label="RSI buy level" />
              <input value={sell} onChange={(event) => setSell(event.target.value)} className="h-11 rounded-md border border-line bg-bg px-3" aria-label="RSI sell level" />
            </>
          )}
          <button type="submit" disabled={pending} className="h-11 rounded-full bg-gold px-4 text-sm text-bg disabled:opacity-60 sm:col-span-3">{pending ? "Running…" : "Run on published candles"}</button>
        </form>
        {result && (
          <section className="panel space-y-3 p-4">
            <h2 className="text-lg">{result.display} · {result.interval}</h2>
            <p className="text-xs text-faint">{result.disclaimer} {result.bars} closes. {result.note}</p>
            <div className="grid gap-3 sm:grid-cols-4">
              <Stat label="Closed trades" value={String(result.tradeCount)} />
              <Stat label="Win rate" value={`${result.winRate.toFixed(1)}%`} />
              <Stat label="Profit factor" value={result.profitFactor == null ? "—" : result.profitFactor.toFixed(2)} />
              <Stat label="Max drawdown" value={`${result.maxDrawdownPct.toFixed(2)}%`} />
            </div>
            <div className="flex h-16 items-end gap-1">
              {result.equity.map((point) => (
                <span key={point.time} className="flex-1 rounded-sm bg-gold/80" style={{ height: `${Math.max(8, (point.value / peak) * 100)}%` }} title={point.value.toFixed(3)} />
              ))}
            </div>
            <p className="text-xs text-faint">Equity starts at 1. Bars show the path, not a promise. {result.openAtEnd ? "A position was still open at the last bar and is not counted as a trade." : "No position was left open."}</p>
            {user && (
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveStrategy({ data: { name, symbol, interval, rule, params: JSON.stringify({ fast, slow, buy, sell, cost }) } })
                    .then(() => {
                      setName("");
                      toast.success("Saved on this account");
                      return saved.reload();
                    })
                    .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not save"));
                }}
              >
                <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name this run" className="h-11 flex-1 rounded-md border border-line bg-bg px-3" />
                <button type="submit" className="h-11 rounded-full border border-line px-4 text-sm">Save</button>
              </form>
            )}
            {!user && <p className="text-sm text-muted">Sign in to keep the rule. The simulation itself does not need an account.</p>}
          </section>
        )}
        {user && (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line text-sm">
            {(saved.data ?? []).map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 bg-surface px-3 py-2">
                <Link to="/trade/$symbol" params={{ symbol: row.symbol }} className="hover:text-gold">{row.name}</Link>
                <span className="text-xs text-faint">{row.display} · {row.interval} · {row.rule}</span>
                <button type="button" className="text-xs text-down" onClick={() => void deleteStrategy({ data: { id: row.id } }).then(() => saved.reload())}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="num text-lg">{value}</p>
    </div>
  );
}
