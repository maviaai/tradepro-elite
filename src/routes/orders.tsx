import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { cancelOrder, getOrders, getTrades } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt, fmtPx, fmtQty, fmtTime } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/orders")({ component: OrdersPage });

function OrdersPage() {
  const { user } = useCurrentUserState();
  const [tab, setTab] = useState<"open" | "history" | "trades">("open");
  const open = usePoll(`${user?.id ?? "x"}:open:${tab}`, 8000, () => getOrders({ data: { scope: "open" } }));
  const history = usePoll(`${user?.id ?? "x"}:hist`, 12000, () => getOrders({ data: { scope: "history" } }));
  const trades = usePoll(`${user?.id ?? "x"}:trades`, 12000, () => getTrades());

  async function onCancel(id: number) {
    try {
      await cancelOrder({ data: { id } });
      toast.success("Order cancelled");
      open.reload();
      history.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel");
    }
  }

  return (
    <AppShell requireAuth>
      <div className="rise space-y-4">
        <h1 className="text-2xl font-semibold">Orders</h1>
        <div className="flex gap-2">
          {(
            [
              ["open", "Open"],
              ["history", "History"],
              ["trades", "Trades"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={tab === id ? "h-11 rounded-md bg-gold px-3 text-sm font-semibold text-bg" : "h-11 rounded-md border border-line px-3 text-sm"}
            >
              {label}
            </button>
          ))}
        </div>
        {(open.error || history.error || trades.error) && (
          <p className="text-sm text-down">{open.error || history.error || trades.error}</p>
        )}
        {tab !== "trades" && (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-surface text-xs text-muted">
                <tr>
                  <th className="px-3 py-3 font-medium">Time</th>
                  <th className="px-3 py-3 font-medium">Market</th>
                  <th className="px-3 py-3 font-medium">Side</th>
                  <th className="px-3 py-3 font-medium">Type</th>
                  <th className="px-3 py-3 font-medium">Price</th>
                  <th className="px-3 py-3 font-medium">Qty</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium"> </th>
                </tr>
              </thead>
              <tbody>
                {(tab === "open" ? open.data : history.data)?.map((order) => (
                  <tr key={order.id} className="border-t border-line">
                    <td className="px-3 py-3 text-muted">{fmtTime(order.createdAt)}</td>
                    <td className="px-3 py-3">{order.symbol}</td>
                    <td className={order.side === "buy" ? "px-3 py-3 text-up" : "px-3 py-3 text-down"}>{order.side}</td>
                    <td className="px-3 py-3 capitalize">{order.orderType}</td>
                    <td className="num px-3 py-3">{order.price ? fmtPx(order.price) : "Market"}</td>
                    <td className="num px-3 py-3">{fmtQty(order.quantity)}</td>
                    <td className="px-3 py-3 capitalize">{order.status}</td>
                    <td className="px-3 py-3">
                      {order.status === "open" && (
                        <button type="button" className="h-9 rounded-md border border-line px-3 text-xs" onClick={() => void onCancel(order.id)}>
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(tab === "open" ? open.data : history.data)?.length === 0 && <p className="p-4 text-sm text-muted">Nothing here yet.</p>}
          </div>
        )}
        {tab === "trades" && (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-surface text-xs text-muted">
                <tr>
                  <th className="px-3 py-3 font-medium">Time</th>
                  <th className="px-3 py-3 font-medium">Market</th>
                  <th className="px-3 py-3 font-medium">Side</th>
                  <th className="px-3 py-3 font-medium">Price</th>
                  <th className="px-3 py-3 font-medium">Qty</th>
                  <th className="px-3 py-3 font-medium">Fee</th>
                  <th className="px-3 py-3 font-medium">Realized</th>
                </tr>
              </thead>
              <tbody>
                {trades.data?.map((trade) => (
                  <tr key={trade.id} className="border-t border-line">
                    <td className="px-3 py-3 text-muted">{fmtTime(trade.createdAt)}</td>
                    <td className="px-3 py-3">{trade.symbol}</td>
                    <td className={trade.side === "buy" ? "px-3 py-3 text-up" : "px-3 py-3 text-down"}>{trade.side}</td>
                    <td className="num px-3 py-3">{fmtPx(trade.price)}</td>
                    <td className="num px-3 py-3">{fmtQty(trade.quantity)}</td>
                    <td className="num px-3 py-3">{fmt(trade.fee, 4)}</td>
                    <td className={trade.realizedPnl >= 0 ? "num px-3 py-3 text-up" : "num px-3 py-3 text-down"}>{fmt(trade.realizedPnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {trades.data?.length === 0 && <p className="p-4 text-sm text-muted">No fills yet.</p>}
          </div>
        )}
      </div>
    </AppShell>
  );
}
