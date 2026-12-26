import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { getDashboard } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt, fmtPct, fmtPx, fmtTime } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/dashboard")({ component: DashboardPage });

function DashboardPage() {
  const { user } = useCurrentUserState();
  const { data, error, loading } = usePoll(user?.id ?? "dash", 15000, () => getDashboard());

  return (
    <AppShell requireAuth>
      <div className="rise space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Dashboard</h1>
            <p className="text-sm text-muted">
              {data ? `Signed in as ${data.profile.displayName}` : "Your paper book"}
              {data?.profile.role === "admin" ? " · Admin" : ""}
            </p>
          </div>
          <Link to="/trade/$symbol" params={{ symbol: "BTCUSDT" }} className="rounded-md bg-gold px-4 py-2 text-sm font-semibold text-bg">
            Trade
          </Link>
        </div>
        {error && <p className="rounded-md border border-down/40 bg-down/10 px-3 py-2 text-sm text-down">{error}</p>}
        {loading && !data && <p className="text-sm text-muted">Loading balances…</p>}
        {data && (
          <>
            {data.profile.status === "suspended" && (
              <p className="rounded-md border border-down/40 px-3 py-2 text-sm text-down">This account is suspended. Trading is blocked.</p>
            )}
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Total equity" value={`${fmt(data.equity)} USDT`} />
              <Stat label="Available" value={`${fmt(data.availableValue)} USDT`} hint={`${fmt(data.usdtAvailable)} USDT free`} />
              <Stat label="Locked" value={`${fmt(data.lockedValue)} USDT`} />
              <Stat
                label="Total P&L"
                value={fmt(data.pnl)}
                hint={`${fmtPct(data.pnlPct)} · 24h realized ${fmt(data.dailyRealized)}`}
                tone={data.pnl >= 0 ? "up" : "down"}
              />
            </section>
            <p className="text-xs text-faint">{data.marketNote}</p>
            <div className="grid gap-3 lg:grid-cols-5">
              <section className="rounded-lg border border-line bg-surface p-4 lg:col-span-3">
                <h2 className="font-semibold">Holdings</h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-muted">
                      <tr>
                        <th className="py-2 font-medium">Asset</th>
                        <th className="py-2 font-medium">Amount</th>
                        <th className="py-2 font-medium">Price</th>
                        <th className="py-2 font-medium">Value</th>
                        <th className="py-2 font-medium">P&L</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.holdings.map((holding) => (
                        <tr key={holding.asset} className="border-t border-line">
                          <td className="py-2">{holding.asset}</td>
                          <td className="num py-2">{fmt(holding.total, holding.asset === "USDT" ? 2 : 6)}</td>
                          <td className="num py-2">{fmtPx(holding.price)}</td>
                          <td className="num py-2">{fmt(holding.value)}</td>
                          <td className={holding.pnl == null ? "num py-2 text-muted" : holding.pnl >= 0 ? "num py-2 text-up" : "num py-2 text-down"}>
                            {holding.pnl == null ? "—" : fmt(holding.pnl)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="rounded-lg border border-line bg-surface p-4 lg:col-span-2">
                <h2 className="font-semibold">Favorites</h2>
                <ul className="mt-3 space-y-2">
                  {data.favorites.length === 0 && <li className="text-sm text-muted">Star a market to pin it here.</li>}
                  {data.favorites.map((ticker) => (
                    <li key={ticker.symbol}>
                      <Link to="/trade/$symbol" params={{ symbol: ticker.symbol }} className="flex items-center justify-between rounded-md px-2 py-2 hover:bg-raised">
                        <span>{ticker.base}</span>
                        <span className="num">{fmtPx(ticker.price)}</span>
                        <span className={ticker.changePct >= 0 ? "num text-up" : "num text-down"}>{fmtPct(ticker.changePct)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <section className="rounded-lg border border-line bg-surface p-4">
                <h2 className="font-semibold">Recent transactions</h2>
                <ul className="mt-3 divide-y divide-line text-sm">
                  {data.recentLedger.map((row) => (
                    <li key={row.id} className="flex items-start justify-between gap-3 py-2">
                      <div>
                        <p className="capitalize">{row.kind}</p>
                        <p className="text-xs text-muted">{row.note}</p>
                      </div>
                      <div className="text-right">
                        <p className={row.amount >= 0 ? "num text-up" : "num text-down"}>
                          {row.amount >= 0 ? "+" : ""}
                          {fmt(row.amount)} {row.asset}
                        </p>
                        <p className="text-xs text-faint">{row.simulated ? "Simulated · " : ""}{fmtTime(row.createdAt)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="rounded-lg border border-line bg-surface p-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">Market overview</h2>
                  <Link to="/markets" className="text-sm text-gold">All markets</Link>
                </div>
                <ul className="mt-3 divide-y divide-line text-sm">
                  {data.tickers.slice(0, 6).map((ticker) => (
                    <li key={ticker.symbol} className="flex items-center justify-between py-2">
                      <span>{ticker.base}<span className="text-muted">/{ticker.quote}</span></span>
                      <span className="num">{fmtPx(ticker.price)}</span>
                      <span className={ticker.changePct >= 0 ? "num text-up" : "num text-down"}>{fmtPct(ticker.changePct)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "up" | "down" }) {
  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={tone === "up" ? "num mt-1 text-xl text-up" : tone === "down" ? "num mt-1 text-xl text-down" : "num mt-1 text-xl"}>{value}</p>
      {hint && <p className="mt-1 text-xs text-faint">{hint}</p>}
    </article>
  );
}
