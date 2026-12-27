import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { cancelOrder, closePosition, getDashboard } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt, fmtTime } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/orders")({ component: OrdersPage });

function OrdersPage() {
  const { user } = useCurrentUserState();
  const book = usePoll(user?.id ?? "orders", 15000, () => getDashboard());
  const data = book.data;

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      book.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    }
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-4">
        <h1 className="text-2xl font-semibold">Blotter</h1>
        <p className="text-sm text-muted">Working orders, open positions, and closed paper trades. Fills use the latest published quote.</p>
        {book.error && <p className="text-sm text-down">{book.error}</p>}
        <section className="rounded-lg border border-line">
          <h2 className="border-b border-line px-3 py-2 font-semibold">Working</h2>
          <ul className="divide-y divide-line text-sm">
            {data?.orders.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>{row.display} {row.orderType} {row.side} {row.quantity} @ {row.price}</span>
                <button type="button" className="h-9 text-gold" onClick={() => void run(() => cancelOrder({ data: { id: row.id } }))}>Cancel</button>
              </li>
            ))}
            {(data?.orders.length ?? 0) === 0 && <li className="px-3 py-3 text-muted">No working orders.</li>}
          </ul>
        </section>
        <section className="rounded-lg border border-line">
          <h2 className="border-b border-line px-3 py-2 font-semibold">Open</h2>
          <ul className="divide-y divide-line text-sm">
            {data?.positions.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="capitalize">{row.display} {row.side} {row.quantity}</span>
                <span className={row.pnl != null && row.pnl >= 0 ? "num text-up" : "num text-down"}>{row.pnl == null ? "—" : fmt(row.pnl)}</span>
                <button type="button" className="h-9 text-gold" onClick={() => void run(() => closePosition({ data: { id: row.id } }))}>Close</button>
              </li>
            ))}
            {(data?.positions.length ?? 0) === 0 && <li className="px-3 py-3 text-muted">Flat.</li>}
          </ul>
        </section>
        <section className="rounded-lg border border-line">
          <h2 className="border-b border-line px-3 py-2 font-semibold">History</h2>
          <ul className="divide-y divide-line text-sm">
            {data?.closed.map((row) => (
              <li key={row.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                <span>{row.display} {row.side} {fmtTime(row.closedAt)}</span>
                <span className={row.pnl >= 0 ? "num text-up" : "num text-down"}>{fmt(row.pnl)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
