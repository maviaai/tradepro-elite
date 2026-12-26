import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { getDashboard } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/dashboard")({ component: DashboardPage });

function DashboardPage() {
  const { user } = useCurrentUserState();
  const book = usePoll(user?.id ?? "dash", 15000, () => getDashboard());
  const data = book.data;

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Account</h1>
            <p className="text-sm text-muted">{data ? data.profile.displayName : "Paper book"} · virtual USD</p>
          </div>
          <Link to="/trade/$symbol" params={{ symbol: "EURUSD" }} className="inline-flex h-11 items-center rounded-md bg-gold px-4 text-sm font-semibold text-bg">
            Trade
          </Link>
        </div>
        {book.error && <p className="text-sm text-down">{book.error}</p>}
        {data?.profile.status === "suspended" && <p className="rounded-md border border-down/40 px-3 py-2 text-sm text-down">This account is suspended. New paper orders are blocked.</p>}
        {data && (
          <>
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Equity" value={`${fmt(data.equity)} USD`} />
              <Stat label="Free margin" value={`${fmt(data.freeMargin)} USD`} />
              <Stat label="Used margin" value={`${fmt(data.marginUsed)} USD`} />
              <Stat label="Open P&L" value={`${fmt(data.unrealized)} USD`} />
              <Stat label="Drawdown from peak" value={`${data.drawdownPct.toFixed(2)}%`} />
              <Stat label="Peak equity" value={`${fmt(data.peakEquity)} USD`} />
              <Stat label="Default risk" value={`${data.riskPercent}%`} />
              <Stat label="Closed trades" value={String(data.analytics.trades)} />
            </section>
            <section className="rounded-lg border border-line">
              <h2 className="border-b border-line px-3 py-2 font-semibold">Open positions</h2>
              <ul className="divide-y divide-line text-sm">
                {data.positions.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <Link to="/trade/$symbol" params={{ symbol: row.symbol }} className="font-medium">{row.display}</Link>
                    <span className="capitalize text-muted">{row.side} {row.quantity}</span>
                    <span className={row.pnl != null && row.pnl >= 0 ? "num text-up" : "num text-down"}>{row.pnl == null ? "—" : fmt(row.pnl)}</span>
                  </li>
                ))}
                {data.positions.length === 0 && <li className="px-3 py-3 text-muted">No open paper positions.</li>}
              </ul>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-lg border border-line bg-surface p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="num mt-1 text-lg">{value}</p>
    </article>
  );
}
