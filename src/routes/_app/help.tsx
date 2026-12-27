import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { createTicket, getTickets, replyTicket, setTicketStatus } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { HELP } from "@/lib/help";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/help")({ component: HelpPage });

function HelpPage() {
  const { user } = useCurrentUserState();
  const tickets = usePoll(user?.id ?? "help-off", 20000, () => (user ? getTickets() : Promise.resolve(null)));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("account");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const articles = HELP.filter((article) => `${article.title} ${article.body} ${article.category}`.toLowerCase().includes(query.trim().toLowerCase()));

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await createTicket({ data: { category, subject, body } });
      setSubject("");
      setBody("");
      toast.success("Ticket sent");
      await tickets.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the ticket");
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-md space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Help</p>
          <h1 className="mt-1 text-4xl">How the desk works</h1>
          <p className="mt-2 text-sm text-muted">These notes describe this application. A ticket is stored on your account. There is no file store here, so a screenshot cannot be attached. Describe what you see instead.</p>
        </div>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search help" className="h-11 w-full rounded-md border border-line bg-surface px-3" />
        <ul className="space-y-3">
          {articles.map((article) => (
            <li key={article.id} className="panel p-4">
              <p className="text-xs text-faint">{article.category}</p>
              <h2 className="text-lg">{article.title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted">{article.body}</p>
            </li>
          ))}
          {articles.length === 0 && <li className="text-sm text-muted">No article matches.</li>}
        </ul>
        {user ? (
          <form onSubmit={submit} className="panel space-y-2 p-4">
            <h2 className="text-lg">Contact the desk</h2>
            <select value={category} onChange={(event) => setCategory(event.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-3">
              <option value="account">Account</option>
              <option value="charts">Charts</option>
              <option value="markets">Markets</option>
              <option value="paper">Paper trading</option>
              <option value="other">Something else</option>
            </select>
            <input value={subject} onChange={(event) => setSubject(event.target.value)} required placeholder="Subject" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
            <textarea value={body} onChange={(event) => setBody(event.target.value)} required rows={4} placeholder="What happened, and what you expected." className="w-full rounded-md border border-line bg-bg px-3 py-2" />
            <button type="submit" className="h-11 rounded-full bg-gold px-4 text-sm text-bg">Send ticket</button>
          </form>
        ) : (
          <p className="text-sm text-muted">Sign in to send a ticket.</p>
        )}
        <ul className="space-y-3">
          {(tickets.data?.tickets ?? []).map((ticket) => (
            <li key={ticket.id} className="panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg">{ticket.subject}</h2>
                <span className="text-xs text-faint">{ticket.status} · {ticket.category}{tickets.data?.canModerate ? ` · ${ticket.author}` : ""}</span>
              </div>
              <ul className="mt-2 space-y-1 text-sm">
                {ticket.messages.map((message) => (
                  <li key={message.id}><span className="text-muted">{message.author}.</span> {message.body}</li>
                ))}
              </ul>
              <Reply id={ticket.id} onDone={() => tickets.reload()} />
              {tickets.data?.canModerate && (
                <div className="mt-2 flex gap-2 text-xs">
                  {["open", "answered", "closed"].map((status) => (
                    <button key={status} type="button" className="text-muted" onClick={() => void setTicketStatus({ data: { id: ticket.id, status } }).then(() => tickets.reload())}>{status}</button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  );
}

function Reply({ id, onDone }: { id: number; onDone: () => void }) {
  const [body, setBody] = useState("");
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void replyTicket({ data: { id, body } })
          .then(() => {
            setBody("");
            onDone();
          })
          .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not reply"));
      }}
    >
      <input value={body} onChange={(event) => setBody(event.target.value)} placeholder="Reply" className="h-10 flex-1 rounded-md border border-line bg-bg px-3 text-sm" />
      <button type="submit" className="h-10 rounded-full border border-line px-3 text-sm">Reply</button>
    </form>
  );
}
