import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { NameDialog } from "@/components/name-dialog";
import { createDesk, deleteDesk, getWorkspace, renameDesk, saveWidgets } from "@/lib/api";
import { usePoll } from "@/lib/use-poll";
import { WIDGETS } from "@/lib/widgets";

export const Route = createFileRoute("/_app/workspace")({ component: WorkspacePage });

function WorkspacePage() {
  const desk = usePoll("workspace", 20000, () => getWorkspace());
  const desks = desk.data?.desks ?? [];
  const [active, setActive] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const current = desks.find((row) => row.id === active) ?? desks[0];
  const shown = current?.widgets.length ? current.widgets : (desk.data?.widgets ?? WIDGETS.map((item) => item.id));
  const hidden = WIDGETS.filter((item) => !shown.includes(item.id));

  async function commit(ids: string[]) {
    try {
      await saveWidgets({ data: { ids, deskId: current?.id } });
      await desk.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the layout");
    }
  }

  function reorder(from: string, to: string) {
    if (!from || from === to) return;
    const ids = [...shown];
    const a = ids.indexOf(from);
    const b = ids.indexOf(to);
    if (a < 0 || b < 0) return;
    ids.splice(a, 1);
    ids.splice(b, 0, from);
    void commit(ids);
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Workspace</p>
          <h1 className="mt-1 text-4xl">Your desks</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Drag a card onto another to reorder this workspace. Each named desk is stored on your account. Quotes and paper orders are unchanged.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {desks.map((row) => (
            <button key={row.id} type="button" onClick={() => setActive(row.id)} className={(current?.id === row.id ? "bg-raised text-fg" : "text-muted") + " h-9 rounded-full border border-line px-3 text-sm"}>
              {row.name}
            </button>
          ))}
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void createDesk({ data: { name } })
                .then(() => {
                  setName("");
                  return desk.reload();
                })
                .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not create the desk"));
            }}
          >
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="New desk" className="h-9 w-36 rounded-full border border-line bg-surface px-3 text-sm" />
            <button type="submit" className="h-9 rounded-full bg-gold px-3 text-sm text-bg">Add</button>
          </form>
          {current && (
            <>
              <button
                type="button"
                className="h-9 px-2 text-xs text-muted"
                onClick={() => setRenaming(true)}
              >
                Rename
              </button>
              <button type="button" className="h-9 px-2 text-xs text-down" onClick={() => void deleteDesk({ data: { id: current.id } }).then(() => desk.reload()).catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not delete"))}>
                Delete
              </button>
            </>
          )}
        </div>
        {(desk.data?.recent.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="text-faint">Recent</span>
            {desk.data?.recent.map((row) => (
              <Link key={row.symbol} to="/trade/$symbol" params={{ symbol: row.symbol }} className="rounded-full border border-line px-3 py-1 hover:text-gold">
                {row.display}
              </Link>
            ))}
          </div>
        )}
        {desk.error && <p className="text-sm text-down">{desk.error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((id) => {
            const item = WIDGETS.find((row) => row.id === id);
            if (!item) return null;
            return (
              <article
                key={id}
                draggable
                onDragStart={(event) => event.dataTransfer.setData("text/plain", id)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  reorder(event.dataTransfer.getData("text/plain"), id);
                }}
                className="panel flex cursor-grab flex-col p-4 active:cursor-grabbing"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-lg">{item.title}</h2>
                  <button type="button" className="text-xs text-muted" onClick={() => void commit(shown.filter((row) => row !== id))}>Hide</button>
                </div>
                <p className="mt-2 flex-1 text-sm text-muted">{item.text}</p>
                <DeskLink href={item.href} />
              </article>
            );
          })}
        </div>
        {(desk.data?.templates.length ?? 0) > 0 && (
          <section className="panel p-4">
            <h2 className="text-lg">Chart templates</h2>
            <ul className="mt-2 space-y-1 text-sm">
              {desk.data?.templates.map((row) => {
                let symbol = "XAUUSD";
                try {
                  symbol = (JSON.parse(row.payload) as { symbol?: string }).symbol || symbol;
                } catch {
                  /* keep the fallback */
                }
                return (
                  <li key={row.id}>
                    <Link to="/trade/$symbol" params={{ symbol }} className="hover:text-gold">{row.name}</Link>
                    <span className="ml-2 text-xs text-faint">{row.createdAt.slice(0, 10)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {hidden.length > 0 && (
          <section className="panel p-4">
            <h2 className="text-lg">Hidden</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {hidden.map((item) => (
                <button key={item.id} type="button" className="h-9 rounded-full border border-line px-3 text-sm" onClick={() => void commit([...shown, item.id])}>
                  Show {item.title}
                </button>
              ))}
            </div>
          </section>
        )}
        <NameDialog
          open={renaming && Boolean(current)}
          title="Rename desk"
          label="Desk name"
          initial={current?.name ?? ""}
          onCancel={() => setRenaming(false)}
          onSubmit={(next) => {
            const id = current?.id;
            setRenaming(false);
            if (id == null) return;
            void renameDesk({ data: { id, name: next } }).then(() => desk.reload()).catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not rename"));
          }}
        />
      </div>
    </AppShell>
  );
}

function DeskLink({ href }: { href: string }) {
  if (href.startsWith("/trade/")) {
    const symbol = href.split("/")[2] ?? "EURUSD";
    return (
      <Link to="/trade/$symbol" params={{ symbol }} className="mt-4 text-sm text-gold">
        Open
      </Link>
    );
  }
  return (
    <Link to={href as "/"} className="mt-4 text-sm text-gold">
      Open
    </Link>
  );
}
