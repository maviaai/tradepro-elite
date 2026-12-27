import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { createPriceAlert, deletePriceAlert, getWorkspace, setPriceAlertPaused } from "@/lib/api";
import { INSTRUMENTS } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/alerts")({ component: AlertsPage });

function AlertsPage() {
  const desk = usePoll("alerts", 20000, () => getWorkspace());
  const [symbol, setSymbol] = useState("XAUUSD");
  const [price, setPrice] = useState("");
  const [direction, setDirection] = useState<"above" | "below">("above");
  const [kind, setKind] = useState<"price" | "change">("price");
  const [hours, setHours] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await createPriceAlert({ data: { symbol, price: Number(price), direction, kind, changePct: kind === "change" ? Number(price) : null, hours: hours ? Number(hours) : null } });
      setPrice("");
      await desk.reload();
      toast.success("Alert saved on this account");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the alert");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-md space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Alerts</p>
          <h1 className="mt-1 text-4xl">Price levels</h1>
          <p className="mt-2 text-sm text-muted">
            A level fires when this desk next reads a published mid on that side of the price. It does not run while the app is closed, and it does not send email or a broker notice. Fired alerts land in Inbox.
          </p>
        </div>
        <form onSubmit={onSubmit} className="panel grid gap-2 p-4 sm:grid-cols-2">
          <select value={symbol} onChange={(event) => setSymbol(event.target.value)} className="h-11 rounded-md border border-line bg-bg px-3">
            {INSTRUMENTS.map((item) => (
              <option key={item.symbol} value={item.symbol}>{item.display}</option>
            ))}
          </select>
          <select value={kind} onChange={(event) => setKind(event.target.value as "price" | "change")} className="h-11 rounded-md border border-line bg-bg px-3">
            <option value="price">Price</option>
            <option value="change">Day %</option>
          </select>
          <input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" required placeholder={kind === "price" ? "Level" : "Percent"} className="h-11 rounded-md border border-line bg-bg px-3" />
          <select value={direction} onChange={(event) => setDirection(event.target.value as "above" | "below")} className="h-11 rounded-md border border-line bg-bg px-3">
            <option value="above">Above</option>
            <option value="below">Below</option>
          </select>
          <input value={hours} onChange={(event) => setHours(event.target.value)} inputMode="numeric" placeholder="Hours" className="h-11 rounded-md border border-line bg-bg px-3" />
          <button type="submit" disabled={busy} className="h-11 rounded-full bg-gold px-4 text-sm text-bg disabled:opacity-60">Set</button>
        </form>
        {desk.error && <p className="text-sm text-down">{desk.error}</p>}
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
          {(desk.data?.alerts ?? []).map((alert) => (
            <li key={alert.id} className="flex flex-wrap items-center justify-between gap-2 bg-surface px-3 py-3 text-sm">
              <span>
                <span className="font-medium">{alert.display}</span>
                <span className="ml-2 text-muted">
                  {alert.kind === "change" ? `${alert.direction} ${alert.changePct}% day` : `${alert.direction} ${alert.price}`}
                </span>
                {alert.expiresAt && <span className="ml-2 text-xs text-faint">until {new Date(alert.expiresAt).toLocaleDateString()}</span>}
                {alert.firedAt && <span className="ml-2 text-xs text-faint">Fired</span>}
                {alert.paused && !alert.firedAt && <span className="ml-2 text-xs text-faint">Paused</span>}
              </span>
              <span className="flex gap-3 text-xs">
                {!alert.firedAt && (
                  <button type="button" className="text-muted" onClick={() => void setPriceAlertPaused({ data: { id: alert.id, paused: !alert.paused } }).then(() => desk.reload())}>
                    {alert.paused ? "Resume" : "Pause"}
                  </button>
                )}
                <button type="button" className="text-down" onClick={() => void deletePriceAlert({ data: { id: alert.id } }).then(() => desk.reload())}>Remove</button>
              </span>
            </li>
          ))}
          {desk.data && desk.data.alerts.length === 0 && <li className="px-3 py-6 text-sm text-muted">No alerts on this account.</li>}
        </ul>
      </div>
    </AppShell>
  );
}
