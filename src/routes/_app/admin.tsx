import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { adminClearTotp, adminPostAnnouncement, adminSetMarket, adminSetRole, adminSetStatus, adminToggleAnnouncement, getAdmin } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt, fmtTime } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/admin")({ component: AdminPage });

function AdminPage() {
  const { user } = useCurrentUserState();
  const admin = usePoll(user?.id ?? "admin", 20000, () => getAdmin());
  const data = admin.data;
  const [query, setQuery] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const people = (data?.users ?? []).filter((person) => {
    const hay = `${person.displayName} ${person.email ?? ""}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });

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
        <p className="text-sm text-muted">Only an account with the admin role can load this page. The server rejects everyone else.</p>
        {admin.error && <p className="text-sm text-down">{admin.error}</p>}
        {data && (
          <>
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Stat label="Users" value={String(data.stats.users)} />
              <Stat label="New 7 days" value={String(data.users.filter((person) => Date.now() - new Date(person.createdAt).getTime() < 7 * 86_400_000).length)} />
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
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-3 py-2">
                <h2 className="font-semibold">Users</h2>
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or email" className="h-10 w-full max-w-xs rounded-md border border-line bg-bg px-3 text-sm sm:w-56" />
              </div>
              <table className="w-full min-w-[48rem] text-left text-sm">
                <thead className="bg-surface text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">User</th>
                    <th className="px-3 py-2 font-medium">Role</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Free USD</th>
                    <th className="px-3 py-2 font-medium">Security</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((person) => (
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
                      <td className="px-3 py-2">
                        <button type="button" className="h-9 text-xs text-muted" onClick={() => void run(() => adminClearTotp({ data: { userId: person.userId } }))}>
                          Clear authenticator
                        </button>
                      </td>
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
            <section className="rounded-lg border border-line p-4">
              <h2 className="font-semibold">Announcements</h2>
              <form
                className="mt-3 space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () => {
                    await adminPostAnnouncement({ data: { title, body } });
                    setTitle("");
                    setBody("");
                  });
                }}
              >
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="h-11 w-full rounded-md border border-line bg-bg px-3 text-sm" />
                <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Shown in every inbox while it is live" className="min-h-20 w-full rounded-md border border-line bg-bg px-3 py-2 text-sm" />
                <button type="submit" className="h-10 rounded-md bg-gold px-3 text-sm font-semibold text-bg">Publish</button>
              </form>
              <ul className="mt-3 divide-y divide-line text-sm">
                {data.announcements.map((note) => (
                  <li key={note.id} className="flex items-center justify-between gap-3 py-2">
                    <span>{note.title} <span className="text-faint">{note.active ? "live" : "hidden"}</span></span>
                    <button type="button" className="text-xs text-gold" onClick={() => void run(() => adminToggleAnnouncement({ data: { id: note.id, active: !note.active } }))}>
                      {note.active ? "Hide" : "Show"}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-lg border border-line">
              <h2 className="border-b border-line px-3 py-2 font-semibold">Sign-in activity</h2>
              <ul className="divide-y divide-line text-sm">
                {data.signIns.map((row) => (
                  <li key={row.id} className="px-3 py-2">
                    <span className={row.success ? "text-up" : "text-down"}>{row.success ? "Success" : "Failed"}</span>
                    <span className="text-muted"> · {row.email} · {row.detail} · {fmtTime(row.createdAt)}</span>
                  </li>
                ))}
                {data.signIns.length === 0 && <li className="px-3 py-3 text-muted">No sign-in events yet.</li>}
              </ul>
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
