import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { adminSetMarket, adminSetRole, adminSetStatus, getAdmin } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt, fmtTime } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/admin")({ component: AdminPage });

function AdminPage() {
  const { user } = useCurrentUserState();
  const admin = usePoll(user?.id ?? "admin", 20000, () => getAdmin());
  const data = admin.data;

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      admin.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-xl space-y-4 px-3 py-4">
        <h1 className="text-2xl font-semibold">Admin</h1>
        {admin.error && <p className="text-sm text-down">{admin.error}</p>}
        {data && (
          <>
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Stat label="Users" value={String(data.stats.users)} />
              <Stat label="Active" value={String(data.stats.active)} />
              <Stat label="Orders" value={String(data.stats.orders)} />
              <Stat label="Open positions" value={String(data.stats.openPositions)} />
              <Stat label="24h |closed P&L|" value={fmt(data.stats.closedPnlAbs24h)} />
            </section>
            <section className="rounded-lg border border-line bg-surface p-4 text-sm">
              <h2 className="font-semibold">Data providers</h2>
              <ul className="mt-2 space-y-1">
                {Object.entries(data.health).map(([name, row]) => (
                  <li key={name} className="flex flex-wrap justify-between gap-2">
                    <span className="capitalize">{name}</span>
                    <span className={row.ok ? "text-up" : "text-down"}>{row.ok ? "ok" : "down"}</span>
                    <span className="text-faint">{row.detail} {row.checkedAt ? `· ${row.latencyMs} ms` : ""}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-faint">{data.billing}</p>
            </section>
            <section className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="bg-surface text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">User</th>
                    <th className="px-3 py-2 font-medium">Role</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Free USD</th>
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((person) => (
                    <tr key={person.userId} className="border-t border-line">
                      <td className="px-3 py-2">{person.displayName}<span className="block text-xs text-faint">{person.email}</span></td>
                      <td className="px-3 py-2">
                        <button type="button" className="h-9 text-gold" onClick={() => void run(() => adminSetRole({ data: { userId: person.userId, role: person.role === "admin" ? "user" : "admin" } }))}>
                          {person.role}
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <button type="button" className="h-9" onClick={() => void run(() => adminSetStatus({ data: { userId: person.userId, status: person.status === "active" ? "suspended" : "active" } }))}>
                          {person.status}
                        </button>
                      </td>
                      <td className="num px-3 py-2">{fmt(person.usdAvailable)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section className="rounded-lg border border-line p-4">
              <h2 className="font-semibold">Markets</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.markets.map((market) => (
                  <button key={market.symbol} type="button" onClick={() => void run(() => adminSetMarket({ data: { symbol: market.symbol, enabled: !market.enabled } }))} className={market.enabled ? "h-9 rounded-md border border-line px-2 text-xs" : "h-9 rounded-md border border-down/50 px-2 text-xs text-down"}>
                    {market.symbol} {market.enabled ? "on" : "halted"}
                  </button>
                ))}
              </div>
            </section>
            <section className="rounded-lg border border-line">
              <h2 className="border-b border-line px-3 py-2 font-semibold">Feed errors</h2>
              <ul className="divide-y divide-line text-sm">
                {data.logs.map((row) => (
                  <li key={row.id} className="px-3 py-2">
                    <span className="text-muted">{fmtTime(row.createdAt)} · {row.source}</span>
                    <p>{row.message}</p>
                  </li>
                ))}
                {data.logs.length === 0 && <li className="px-3 py-3 text-muted">No recorded feed errors.</li>}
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
