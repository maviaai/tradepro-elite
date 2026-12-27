import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getInbox, markInbox } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmtTime } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/inbox")({ component: InboxPage });

function InboxPage() {
  const { user } = useCurrentUserState();
  const inbox = usePoll(user?.id ?? "inbox", 20000, () => getInbox());
  const data = inbox.data;

  async function read(id?: number) {
    try {
      await markInbox({ data: id == null ? { all: true } : { id } });
      inbox.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    }
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-2xl space-y-4 px-3 py-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="kicker">Account</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Inbox</h1>
          </div>
          <button type="button" className="h-10 rounded-md border border-line px-3 text-sm" onClick={() => void read()}>
            Mark all read
          </button>
        </div>
        <p className="text-sm text-muted">
          Welcome, security, price alerts, and verification notices live here. A price alert is written when the desk next reads a published quote. No mail is sent from this deployment.
        </p>
        {inbox.error && <p className="text-sm text-down">{inbox.error}</p>}
        <section className="rounded-lg border border-line">
          <h2 className="border-b border-line px-3 py-2 font-semibold">Notices</h2>
          <ul className="divide-y divide-line text-sm">
            {data?.items.map((item) => (
              <li key={item.id} className="px-3 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{item.title}</p>
                    <p className="mt-1 text-muted">{item.body}</p>
                    <p className="mt-1 text-xs text-faint">{item.kind} · {fmtTime(item.createdAt)}</p>
                  </div>
                  {!item.read && (
                    <button type="button" className="text-xs text-gold" onClick={() => void read(item.id)}>
                      Read
                    </button>
                  )}
                </div>
              </li>
            ))}
            {data && data.items.length === 0 && <li className="px-3 py-3 text-muted">No account notices yet.</li>}
          </ul>
        </section>
        <section className="rounded-lg border border-line">
          <h2 className="border-b border-line px-3 py-2 font-semibold">Platform</h2>
          <ul className="divide-y divide-line text-sm">
            {data?.announcements.map((item) => (
              <li key={item.id} className="px-3 py-3">
                <p className="font-medium">{item.title}</p>
                <p className="mt-1 text-muted">{item.body}</p>
                <p className="mt-1 text-xs text-faint">{fmtTime(item.createdAt)}</p>
              </li>
            ))}
            {data && data.announcements.length === 0 && <li className="px-3 py-3 text-muted">No active announcements.</li>}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
