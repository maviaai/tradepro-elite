import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/app-shell";
import { adminSetMarket, adminSetRole, adminSetStatus, getAdmin } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt, fmtPx, fmtTime } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/admin")({ component: AdminPage });

function AdminPage() {
  const { user } = useCurrentUserState();
  const board = usePoll(user?.id ?? "admin", 15000, () => getAdmin());
  const [error, setError] = useState<string | null>(null);
  const data = board.data;

  async function run(task: () => Promise<unknown>) {
    setError(null);
    try {
      await task();
      board.reload();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Update failed";
      setError(message);
      toast.error(message);
    }
  }

  return (
    <AppShell requireAuth>
      <div className="rise space-y-4">
        <div>
          <h1 className="text-2xl font-semibold">Admin</h1>
          <p className="text-sm text-muted">Platform controls. Regular accounts cannot load this data.</p>
        </div>
        {(error || board.error) && <p className="text-sm text-down">{error || board.error}</p>}
        {!data && !board.error && <p className="text-sm text-muted">Loading platform stats…</p>}
        {data && (
          <>
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Users" value={fmt(data.stats.users, 0)} />
              <Stat label="Active" value={fmt(data.stats.active, 0)} />
              <Stat label="Open orders" value={fmt(data.stats.openOrders, 0)} />
              <Stat label="24h paper volume" value={`${fmt(data.stats.volume24h)} USDT`} />
            </section>
            <section className="rounded-lg border border-line bg-surface p-4">
              <h2 className="font-semibold">Volume by market</h2>
              <div className="mt-3 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.volumeBySymbol}>
                    <XAxis dataKey="symbol" stroke="#848e9c" fontSize={12} tickLine={false} />
                    <YAxis stroke="#848e9c" fontSize={12} tickLine={false} />
                    <Tooltip contentStyle={{ background: "#12161c", border: "1px solid #2b3139", color: "#eaecef" }} />
                    <Bar dataKey="quote" fill="#f0b90b" radius={4} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
            <section className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-surface text-xs text-muted">
                  <tr>
                    <th className="px-3 py-3 font-medium">User</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-3 py-3 font-medium">Role</th>
                    <th className="px-3 py-3 font-medium">USDT free</th>
                    <th className="px-3 py-3 font-medium"> </th>
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((person) => (
                    <tr key={person.userId} className="border-t border-line">
                      <td className="px-3 py-3">
                        <p>{person.displayName}</p>
                        <p className="text-xs text-faint">{person.email || person.userId}{person.emailVerified ? " · verified" : ""}</p>
                      </td>
                      <td className="px-3 py-3 capitalize">{person.status}</td>
                      <td className="px-3 py-3 capitalize">{person.role}</td>
                      <td className="num px-3 py-3">{fmt(person.usdtAvailable)}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="h-9 rounded-md border border-line px-2 text-xs"
                            onClick={() =>
                              void run(() =>
                                adminSetStatus({
                                  data: { userId: person.userId, status: person.status === "active" ? "suspended" : "active" },
                                }),
                              )
                            }
                          >
                            {person.status === "active" ? "Suspend" : "Activate"}
                          </button>
                          <button
                            type="button"
                            className="h-9 rounded-md border border-line px-2 text-xs"
                            onClick={() =>
                              void run(() =>
                                adminSetRole({
                                  data: { userId: person.userId, role: person.role === "admin" ? "user" : "admin" },
                                }),
                              )
                            }
                          >
                            {person.role === "admin" ? "Make user" : "Make admin"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section className="rounded-lg border border-line bg-surface p-4">
              <h2 className="font-semibold">Markets</h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {data.markets.map((market) => (
                  <li key={market.symbol} className="flex items-center justify-between rounded-md bg-bg px-3 py-2">
                    <span>{market.name}<span className="text-muted"> · {market.symbol}</span></span>
                    <button
                      type="button"
                      className="h-9 rounded-md border border-line px-3 text-xs"
                      onClick={() => void run(() => adminSetMarket({ data: { symbol: market.symbol, enabled: !market.enabled } }))}
                    >
                      {market.enabled ? "Halt" : "Enable"}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <div className="grid gap-3 lg:grid-cols-2">
              <section className="rounded-lg border border-line bg-surface p-4">
                <h2 className="font-semibold">Trading activity</h2>
                <ul className="mt-2 divide-y divide-line text-sm">
                  {data.trades.map((trade) => (
                    <li key={trade.id} className="flex justify-between py-2">
                      <span>{trade.side} {trade.symbol} @ {fmtPx(trade.price)}</span>
                      <span className="text-xs text-faint">{fmtTime(trade.createdAt)}</span>
                    </li>
                  ))}
                  {data.trades.length === 0 && <li className="py-2 text-muted">No fills yet.</li>}
                </ul>
              </section>
              <section className="rounded-lg border border-line bg-surface p-4">
                <h2 className="font-semibold">Transaction history</h2>
                <ul className="mt-2 divide-y divide-line text-sm">
                  {data.ledger.map((row) => (
                    <li key={row.id} className="py-2">
                      <div className="flex justify-between">
                        <span className="capitalize">{row.kind}</span>
                        <span className="num">{fmt(row.amount)}</span>
                      </div>
                      <p className="text-xs text-faint">{row.simulated ? "Simulated · " : ""}{row.note}</p>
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="num mt-1 text-xl">{value}</p>
    </article>
  );
}
