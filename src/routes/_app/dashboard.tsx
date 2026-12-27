import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { getDashboard, getRecentMarkets } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/dashboard")({ component: DashboardPage });

function windowPnl(rows: { pnl: number; closedAt: string }[], days: number) {
  const cut = Date.now() - days * 86_400_000;
  return rows.filter((row) => new Date(row.closedAt).getTime() >= cut).reduce((sum, row) => sum + row.pnl, 0);
}

function DashboardPage() {
  const { user } = useCurrentUserState();
  const book = usePoll(user?.id ?? "dash", 15000, () => getDashboard());
  const recent = usePoll(user?.id ? `${user.id}:recent` : "recent-off", 30000, () => (user ? getRecentMarkets() : Promise.resolve([])));
  const data = book.data;
  const day = data ? windowPnl(data.closed, 1) : 0;
  const week = data ? windowPnl(data.closed, 7) : 0;
  const month = data ? windowPnl(data.closed, 30) : 0;
  const monthMax = Math.max(1, ...(data?.analytics.months.map((row) => Math.abs(row.pnl)) ?? [1]));

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="kicker">Paper account</p>
            <div className="mt-2 flex items-center gap-3">
              <Avatar name={data?.profile.displayName ?? "Trader"} src={data?.profile.avatar} />
              <div>
                <h1 className="text-3xl font-semibold tracking-tight">
                  {data ? `Welcome, ${data.profile.displayName}` : "Account"}
                </h1>
                <p className="text-sm text-muted">
                  {data?.profile.username ? `@${data.profile.username}` : "Set a username in Profile"}
                  {data?.profile.country ? ` · ${data.profile.country}` : ""}
                  {data ? ` · ${data.profile.status}` : ""}
                </p>
              </div>
            </div>
            <p className="mt-2 text-sm text-muted">Virtual USD. Closed P&L counts filled paper trades only. Your book is not visible to other accounts.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/inbox" className="inline-flex h-11 items-center rounded-md border border-line px-4 text-sm">Inbox</Link>
            <Link to="/profile" className="inline-flex h-11 items-center rounded-md border border-line px-4 text-sm">Profile</Link>
            <Link to="/trade/$symbol" params={{ symbol: "EURUSD" }} className="inline-flex h-11 items-center rounded-md bg-gold px-4 text-sm font-semibold text-bg">
              Trade
            </Link>
          </div>
        </div>
        {book.error && <p className="text-sm text-down">{book.error}</p>}
        {data?.profile.status === "suspended" && <p className="rounded-md border border-down/40 px-3 py-2 text-sm text-down">This account is suspended. New paper orders are blocked.</p>}
        {data && (
          <>
            <section className="panel p-4 sm:p-5">
              <p className="kicker">Equity</p>
              <p className="num mt-2 text-4xl">{fmt(data.equity)} <span className="text-base text-muted">USD</span></p>
              <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div><p className="text-xs text-muted">Balance</p><p className="num">{fmt(data.balance)}</p></div>
                <div><p className="text-xs text-muted">Free margin</p><p className="num">{fmt(data.freeMargin)}</p></div>
                <div><p className="text-xs text-muted">Used margin</p><p className="num">{fmt(data.marginUsed)}</p></div>
              </div>
            </section>
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Open P&L" value={`${fmt(data.unrealized)} USD`} signed={data.unrealized} />
              <Stat label="Closed today" value={`${fmt(day)} USD`} signed={day} />
              <Stat label="Closed 7 days" value={`${fmt(week)} USD`} signed={week} />
              <Stat label="Closed 30 days" value={`${fmt(month)} USD`} signed={month} />
            </section>
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Win rate" value={`${data.analytics.winRate.toFixed(1)}%`} />
              <Stat label="Closed trades" value={String(data.analytics.trades)} />
              <Stat label="Average win" value={`${fmt(data.analytics.avgWin)} USD`} />
              <Stat label="Average loss" value={`${fmt(data.analytics.avgLoss)} USD`} />
              <Stat label="Drawdown from peak" value={`${data.drawdownPct.toFixed(2)}%`} />
              <Stat label="Peak equity" value={`${fmt(data.peakEquity)} USD`} />
              <Stat label="Max closed drawdown" value={`${data.analytics.maxDrawdownPct.toFixed(2)}%`} />
              <Stat label="Default risk" value={`${data.riskPercent}%`} />
            </section>
            <section className="panel p-4">
              <h2 className="font-semibold">Monthly closed P&L</h2>
              <ul className="mt-3 space-y-2">
                {data.analytics.months.map((row) => (
                  <li key={row.month} className="grid grid-cols-[5rem_1fr_6rem] items-center gap-2 text-sm">
                    <span className="text-muted">{row.month}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-raised">
                      <span className={row.pnl >= 0 ? "block h-full bg-up" : "block h-full bg-down"} style={{ width: `${Math.max(4, (Math.abs(row.pnl) / monthMax) * 100)}%` }} />
                    </span>
                    <span className={row.pnl >= 0 ? "num text-right text-up" : "num text-right text-down"}>{fmt(row.pnl)}</span>
                  </li>
                ))}
                {data.analytics.months.length === 0 && <li className="text-sm text-muted">No closed paper trades yet.</li>}
              </ul>
            </section>
            <section className="rounded-lg border border-line">
              <h2 className="border-b border-line px-3 py-2 font-semibold">Recently viewed</h2>
              <div className="flex flex-wrap gap-2 px-3 py-3">
                {(recent.data ?? []).map((row) => (
                  <Link key={row.symbol} to="/trade/$symbol" params={{ symbol: row.symbol }} className="rounded-full border border-line px-3 py-1 text-sm hover:text-gold">
                    {row.display}
                  </Link>
                ))}
                {(recent.data ?? []).length === 0 && <p className="text-sm text-muted">Charts you open while signed in show up here.</p>}
              </div>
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
            <section className="grid gap-3 lg:grid-cols-2">
              <section className="rounded-lg border border-line">
                <h2 className="border-b border-line px-3 py-2 font-semibold">Working orders</h2>
                <ul className="divide-y divide-line text-sm">
                  {data.orders.map((row) => (
                    <li key={row.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span>{row.display} · {row.side} {row.orderType}</span>
                      <span className="num text-muted">{row.quantity}</span>
                    </li>
                  ))}
                  {data.orders.length === 0 && <li className="px-3 py-3 text-muted">No working orders.</li>}
                </ul>
              </section>
              <section className="rounded-lg border border-line">
                <div className="flex items-center justify-between border-b border-line px-3 py-2">
                  <h2 className="font-semibold">Favorites</h2>
                  <Link to="/watchlist" className="text-sm text-gold">Edit</Link>
                </div>
                <ul className="divide-y divide-line text-sm">
                  {data.favorites.map((symbol) => (
                    <li key={symbol}>
                      <Link to="/trade/$symbol" params={{ symbol }} className="block px-3 py-2 hover:bg-raised">{symbol}</Link>
                    </li>
                  ))}
                  {data.favorites.length === 0 && <li className="px-3 py-3 text-muted">No favorites yet.</li>}
                </ul>
              </section>
            </section>
            <section className="rounded-lg border border-line">
              <h2 className="border-b border-line px-3 py-2 font-semibold">Recent ledger</h2>
              <ul className="divide-y divide-line text-sm">
                {data.ledger.slice(0, 8).map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="capitalize">{row.kind.replaceAll("-", " ")}</span>
                    <span className="text-xs text-faint">{row.note}</span>
                    <span className="num">{fmt(row.amount)}</span>
                  </li>
                ))}
                {data.ledger.length === 0 && <li className="px-3 py-3 text-muted">No ledger entries.</li>}
              </ul>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

function Avatar({ name, src }: { name: string; src?: string }) {
  if (src) return <img src={src} alt="" className="h-12 w-12 rounded-full object-cover" />;
  return <span className="grid h-12 w-12 place-items-center rounded-full bg-raised text-sm font-semibold">{name.slice(0, 1).toUpperCase()}</span>;
}

function Stat({ label, value, signed }: { label: string; value: string; signed?: number }) {
  const color = signed == null || signed === 0 ? "" : signed > 0 ? "text-up" : "text-down";
  return (
    <article className="panel p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={`num mt-1 text-lg ${color}`}>{value}</p>
    </article>
  );
}
