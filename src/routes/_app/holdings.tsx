import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { addHolding, deleteHolding, getWorkspace } from "@/lib/api";
import { fmt } from "@/lib/format";
import { INSTRUMENTS } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/holdings")({ component: HoldingsPage });

function HoldingsPage() {
  const desk = usePoll("holdings", 20000, () => getWorkspace());
  const [symbol, setSymbol] = useState("XAUUSD");
  const [quantity, setQuantity] = useState("");
  const [entry, setEntry] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = desk.data?.holdings ?? [];
  const total = rows.reduce((sum, row) => sum + (row.pnl ?? 0), 0);
  const notionals = rows.map((row) => ({ ...row, notional: row.mark != null ? row.quantity * row.mark : 0 }));
  const notionalSum = notionals.reduce((sum, row) => sum + row.notional, 0);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await addHolding({ data: { symbol, quantity: Number(quantity), entry: Number(entry), note } });
      setQuantity("");
      setEntry("");
      setNote("");
      await desk.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the holding");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Manual book</p>
          <h1 className="mt-1 text-4xl">Holdings you record</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            These rows are notes you enter. They are not a broker account and they are not the paper-trading positions on <Link to="/dashboard" className="text-gold">Account</Link>. Mark-to-market uses the published mid when one exists, valued as a long.
          </p>
        </div>
        <p className="num text-sm text-muted">Open difference on recorded longs: {fmt(total)} USD</p>
        {notionalSum > 0 && (
          <section className="panel p-4">
            <h2 className="text-lg">Recorded exposure</h2>
            <p className="mt-1 text-xs text-faint">Share of quantity times the published mid. Not a broker allocation.</p>
            <ul className="mt-3 space-y-2">
              {notionals.filter((row) => row.notional > 0).map((row) => (
                <li key={row.id} className="grid grid-cols-[6rem_1fr_4rem] items-center gap-2 text-sm">
                  <span>{row.display}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-raised">
                    <span className="block h-full bg-gold" style={{ width: `${Math.max(4, (row.notional / notionalSum) * 100)}%` }} />
                  </span>
                  <span className="num text-right text-muted">{((row.notional / notionalSum) * 100).toFixed(0)}%</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <form onSubmit={onSubmit} className="panel grid gap-2 p-4 sm:grid-cols-2">
          <select value={symbol} onChange={(event) => setSymbol(event.target.value)} className="h-11 rounded-md border border-line bg-bg px-3">
            {INSTRUMENTS.map((item) => (
              <option key={item.symbol} value={item.symbol}>{item.display}</option>
            ))}
          </select>
          <input value={quantity} onChange={(event) => setQuantity(event.target.value)} required inputMode="decimal" placeholder="Quantity" className="h-11 rounded-md border border-line bg-bg px-3" />
          <input value={entry} onChange={(event) => setEntry(event.target.value)} required inputMode="decimal" placeholder="Entry price" className="h-11 rounded-md border border-line bg-bg px-3" />
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note" className="h-11 rounded-md border border-line bg-bg px-3" />
          <button type="submit" disabled={busy} className="h-11 rounded-full bg-gold px-4 text-sm text-bg disabled:opacity-60 sm:col-span-2">Record holding</button>
        </form>
        {desk.error && <p className="text-sm text-down">{desk.error}</p>}
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 bg-surface px-3 py-3 text-sm">
              <div>
                <Link to="/trade/$symbol" params={{ symbol: row.symbol }} className="font-medium hover:text-gold">{row.display}</Link>
                <p className="text-xs text-faint">{row.quantity} @ {row.entry}{row.note ? ` · ${row.note}` : ""}</p>
              </div>
              <div className="text-right">
                <p className="num">{row.mark == null ? "No mid" : row.mark}</p>
                <p className={row.pnl != null && row.pnl >= 0 ? "num text-up" : "num text-down"}>{row.pnl == null ? "—" : fmt(row.pnl)}</p>
              </div>
              <button type="button" className="text-xs text-down" onClick={() => void deleteHolding({ data: { id: row.id } }).then(() => desk.reload())}>Remove</button>
            </li>
          ))}
          {desk.data && rows.length === 0 && <li className="px-3 py-6 text-sm text-muted">No manual holdings yet.</li>}
        </ul>
      </div>
    </AppShell>
  );
}
