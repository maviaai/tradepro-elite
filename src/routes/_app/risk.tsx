import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getBoard, getDashboard, savePrefs } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt } from "@/lib/format";
import { INSTRUMENTS, getInstrument, notionalUsd, pipValueUsd } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/risk")({ component: RiskPage });

function RiskPage() {
  const { user } = useCurrentUserState();
  const board = usePoll("board", 30000, () => getBoard());
  const book = usePoll(user?.id ?? "risk", 30000, () => (user ? getDashboard() : Promise.resolve(null)));
  const [symbol, setSymbol] = useState("EURUSD");
  const [equity, setEquity] = useState("100000");
  const [riskPct, setRiskPct] = useState("1");
  const [stopPips, setStopPips] = useState("20");
  const [units, setUnits] = useState("10000");
  const [entry, setEntry] = useState("");
  const [exit, setExit] = useState("");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [leverage, setLeverage] = useState("30");
  const mids = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of board.data?.quotes ?? []) if (row.mid) map[row.symbol] = row.mid;
    return map;
  }, [board.data]);
  const inst = getInstrument(symbol)!;
  const quote = board.data?.quotes.find((row) => row.symbol === symbol);
  const eq = Number(equity) || book.data?.equity || 100000;
  const riskAmount = eq * ((Number(riskPct) || 0) / 100);
  const pipUnit = pipValueUsd(inst, mids, 1);
  const size = pipUnit && Number(stopPips) > 0 ? riskAmount / (Number(stopPips) * pipUnit) : null;
  const qty = Number(units) || 0;
  const px = Number(entry) || quote?.mid || 0;
  const notion = px && qty ? notionalUsd(inst, px, qty, mids) : null;
  const margin = notion != null ? notion / Math.max(1, Number(leverage) || 1) : null;
  const exitPx = Number(exit);
  const pnl = px && exitPx && qty && inst.quote === "USD"
    ? (side === "buy" ? exitPx - px : px - exitPx) * qty
    : null;
  const reward = stopPips && exit && entry ? Math.abs(Number(exit) - Number(entry)) / inst.pip : null;
  const rr = reward && Number(stopPips) > 0 ? reward / Number(stopPips) : null;
  const spreadCost = quote?.spreadPips != null && pipUnit ? quote.spreadPips * pipUnit * qty : null;

  return (
    <AppShell>
      <div className="mx-auto grid max-w-screen-lg gap-3 px-3 py-4 lg:grid-cols-2">
        <div>
          <h1 className="text-2xl font-semibold">Risk</h1>
          <p className="mt-1 text-sm text-muted">Calculators use the published mid and pip definition. They do not place orders. Account currency on this desk is USD.</p>
        </div>
        <form
          className="rounded-lg border border-line bg-surface p-4 text-sm lg:col-span-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!user) return;
            void savePrefs({ data: { riskPercent: Number(riskPct), leverage: Number(leverage) } })
              .then(() => toast.success("Risk preferences saved on this account"))
              .catch((err) => toast.error(err instanceof Error ? err.message : "Could not save"));
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Instrument">
              <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-2">
                {INSTRUMENTS.map((item) => <option key={item.symbol} value={item.symbol}>{item.display}</option>)}
              </select>
            </Field>
            <Field label="Equity USD"><input value={book.data ? String(Math.round(book.data.equity)) : equity} onChange={(e) => setEquity(e.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-2" /></Field>
            <Field label="Risk %"><input value={riskPct} onChange={(e) => setRiskPct(e.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-2" /></Field>
            <Field label="Stop, pips"><input value={stopPips} onChange={(e) => setStopPips(e.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-2" /></Field>
            <Field label="Units"><input value={units} onChange={(e) => setUnits(e.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-2" /></Field>
            <Field label="Entry"><input value={entry} placeholder={quote?.mid ? String(quote.mid) : ""} onChange={(e) => setEntry(e.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-2" /></Field>
            <Field label="Exit"><input value={exit} onChange={(e) => setExit(e.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-2" /></Field>
            <Field label="Leverage"><input value={leverage} onChange={(e) => setLeverage(e.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-2" /></Field>
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setSide("buy")} className={side === "buy" ? "h-9 rounded-md bg-up px-3 text-bg" : "h-9 rounded-md border border-line px-3"}>Buy</button>
            <button type="button" onClick={() => setSide("sell")} className={side === "sell" ? "h-9 rounded-md bg-down px-3 text-bg" : "h-9 rounded-md border border-line px-3"}>Sell</button>
            {user && <button type="submit" className="h-9 rounded-md bg-gold px-3 font-semibold text-bg">Save preferences</button>}
          </div>
        </form>
        <Result label="Position size for the risk" value={size == null ? "Need a pip value and a stop" : `${fmt(size, 0)} units`} hint={`Risk amount ${fmt(riskAmount)} USD. Pip value per unit ${pipUnit == null ? "—" : fmt(pipUnit, 5)} USD.`} />
        <Result label="Notional and margin" value={notion == null ? "—" : `${fmt(notion)} USD`} hint={margin == null ? "" : `Margin ${fmt(margin)} USD at ${leverage}x. Free margin is not checked here.`} />
        <Result label="Spread cost" value={spreadCost == null ? "Spread not published" : `${fmt(spreadCost)} USD`} hint="Indicative cost of the current published spread on this size. Not a commission schedule." />
        <Result label="Profit / loss and R" value={pnl == null ? "Enter entry and exit" : `${fmt(pnl)} USD`} hint={rr == null ? "USD P&L for quote-USD names. Crosses need the ticket." : `Reward/risk from prices is ${rr.toFixed(2)}.`} />
        {book.data && (
          <Result label="Account" value={`${fmt(book.data.equity)} USD equity`} hint={`Free margin ${fmt(book.data.freeMargin)} · used ${fmt(book.data.marginUsed)} · drawdown from peak ${book.data.drawdownPct.toFixed(2)}%.`} />
        )}
      </div>
    </AppShell>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-xs text-muted">{label}<div className="mt-1">{children}</div></label>;
}

function Result({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <h2 className="text-sm text-muted">{label}</h2>
      <p className="num mt-2 text-xl">{value}</p>
      <p className="mt-1 text-xs text-faint">{hint}</p>
    </article>
  );
}
