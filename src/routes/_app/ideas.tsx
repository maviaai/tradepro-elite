import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { addIdea, deleteIdea, getWorkspace } from "@/lib/api";
import { INSTRUMENTS } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/ideas")({ component: IdeasPage });

function IdeasPage() {
  const desk = usePoll("ideas", 30000, () => getWorkspace());
  const [symbol, setSymbol] = useState("EURUSD");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await addIdea({ data: { symbol, title, body } });
      setTitle("");
      setBody("");
      await desk.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the note");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-md space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Notes</p>
          <h1 className="mt-1 text-4xl">Your ideas</h1>
          <p className="mt-2 text-sm text-muted">Private notes on this account. They are not signals, and they are not visible to anyone else.</p>
        </div>
        <form onSubmit={onSubmit} className="panel space-y-2 p-4">
          <select value={symbol} onChange={(event) => setSymbol(event.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-3">
            {INSTRUMENTS.map((item) => (
              <option key={item.symbol} value={item.symbol}>{item.display}</option>
            ))}
          </select>
          <input value={title} onChange={(event) => setTitle(event.target.value)} required placeholder="Title" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
          <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={4} placeholder="What you are watching" className="w-full rounded-md border border-line bg-bg px-3 py-2" />
          <button type="submit" disabled={busy} className="h-11 rounded-full bg-gold px-4 text-sm text-bg disabled:opacity-60">Save note</button>
        </form>
        {desk.error && <p className="text-sm text-down">{desk.error}</p>}
        <ul className="space-y-3">
          {(desk.data?.ideas ?? []).map((idea) => (
            <li key={idea.id} className="panel p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Link to="/trade/$symbol" params={{ symbol: idea.symbol }} className="text-xs text-gold">{idea.display}</Link>
                  <h2 className="text-lg">{idea.title}</h2>
                </div>
                <button type="button" className="text-xs text-down" onClick={() => void deleteIdea({ data: { id: idea.id } }).then(() => desk.reload())}>Remove</button>
              </div>
              {idea.body && <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{idea.body}</p>}
              <p className="mt-2 text-xs text-faint">{new Date(idea.createdAt).toLocaleString()}</p>
            </li>
          ))}
          {desk.data && desk.data.ideas.length === 0 && <li className="text-sm text-muted">No notes yet.</li>}
        </ul>
      </div>
    </AppShell>
  );
}
