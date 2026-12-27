import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getWorkspace, saveWidgets } from "@/lib/api";
import { usePoll } from "@/lib/use-poll";
import { WIDGETS } from "@/lib/widgets";

export const Route = createFileRoute("/workspace")({ component: WorkspacePage });

function WorkspacePage() {
  const desk = usePoll("workspace", 20000, () => getWorkspace());
  const shown = desk.data?.widgets ?? WIDGETS.map((item) => item.id);
  const hidden = WIDGETS.filter((item) => !shown.includes(item.id));

  async function commit(ids: string[]) {
    try {
      await saveWidgets({ data: { ids } });
      await desk.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the layout");
    }
  }

  function move(id: string, direction: -1 | 1) {
    const ids = [...shown];
    const index = ids.indexOf(id);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= ids.length) return;
    const swap = ids[next]!;
    ids[next] = ids[index]!;
    ids[index] = swap;
    void commit(ids);
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Workspace</p>
          <h1 className="mt-1 text-4xl">Your desk</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Arrange the sections you use. The order is stored on this account. Paper orders, quotes, and other people’s books are unchanged.
          </p>
        </div>
        {desk.error && <p className="text-sm text-down">{desk.error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((id) => {
            const item = WIDGETS.find((row) => row.id === id);
            if (!item) return null;
            return (
              <article key={id} className="panel flex flex-col p-4">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-lg">{item.title}</h2>
                  <div className="flex gap-1 text-xs text-muted">
                    <button type="button" className="rounded-md px-2 py-1 hover:text-fg" onClick={() => move(id, -1)}>Up</button>
                    <button type="button" className="rounded-md px-2 py-1 hover:text-fg" onClick={() => move(id, 1)}>Down</button>
                    <button type="button" className="rounded-md px-2 py-1 hover:text-fg" onClick={() => void commit(shown.filter((row) => row !== id))}>Hide</button>
                  </div>
                </div>
                <p className="mt-2 flex-1 text-sm text-muted">{item.text}</p>
                <DeskLink href={item.href} />
              </article>
            );
          })}
        </div>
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
