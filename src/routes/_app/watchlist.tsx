import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { NameDialog } from "@/components/name-dialog";
import { Quality, tone } from "@/components/quote-bits";
import { addWatchSymbol, createWatchlist, deleteWatchlist, getBoard, getDashboard, getWorkspace, moveWatchSymbol, removeWatchSymbol, renameWatchlist, toggleFavorite } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmtPct } from "@/lib/format";
import { INSTRUMENTS, fmtDigits, getInstrument } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/watchlist")({ component: WatchlistPage });

const LOCAL_KEY = "tpe-watch";
const STARTER = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "XAGUSD", "USDPKR"];

function readLocal(): string[] {
  if (typeof window === "undefined") return STARTER;
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) return parsed;
  } catch {
    /* keep the starter list */
  }
  return STARTER;
}

function WatchlistPage() {
  const { user } = useCurrentUserState();
  const board = usePoll("board", 20000, () => getBoard());
  const book = usePoll(user?.id ?? "watch", 20000, () => (user ? getDashboard() : Promise.resolve(null)));
  const [local, setLocal] = useState<string[]>(STARTER);
  const [pick, setPick] = useState("EURUSD");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLocal(readLocal());
  }, []);

  const symbols = user ? (book.data?.favorites ?? []) : local;
  const rows = symbols
    .map((symbol) => ({ symbol, quote: board.data?.quotes.find((row) => row.symbol === symbol), inst: getInstrument(symbol) }))
    .filter((row) => row.inst);

  function saveLocal(next: string[]) {
    setLocal(next);
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
  }

  async function add() {
    if (user) {
      if (book.data?.favorites.includes(pick)) return;
      setBusy(true);
      try {
        await toggleFavorite({ data: { symbol: pick } });
        await book.reload();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not save the favorite");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (local.includes(pick)) return;
    saveLocal([...local, pick]);
  }

  async function remove(symbol: string) {
    if (user) {
      setBusy(true);
      try {
        await toggleFavorite({ data: { symbol } });
        await book.reload();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not update the favorite");
      } finally {
        setBusy(false);
      }
      return;
    }
    saveLocal(local.filter((item) => item !== symbol));
  }

  if (user) return <AccountWatch />;

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Watchlist</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{user ? "Account favorites" : "This browser"}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            {user
              ? "Favorites are stored on your paper account. Open a name to chart it."
              : "This list stays in this browser until you sign in. Account favorites are private to the signed-in book."}
          </p>
        </div>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <select value={pick} onChange={(event) => setPick(event.target.value)} className="h-11 min-w-48 flex-1 rounded-md border border-line bg-surface px-3">
            {INSTRUMENTS.map((item) => (
              <option key={item.symbol} value={item.symbol}>{item.display} · {item.name}</option>
            ))}
          </select>
          <button type="submit" disabled={busy} className="h-11 rounded-md bg-gold px-4 text-sm font-semibold text-bg disabled:opacity-60">
            Add
          </button>
        </form>
        {board.error && <p className="text-sm text-down">{board.error}</p>}
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
          {rows.map((row) => (
            <li key={row.symbol} className="flex flex-wrap items-center gap-3 bg-surface px-3 py-3">
              <Link to="/trade/$symbol" params={{ symbol: row.symbol }} className="min-w-36 font-medium hover:text-gold">
                {row.inst!.display}
                <span className="mt-0.5 block text-xs font-normal text-faint">{row.inst!.name}</span>
              </Link>
              <span className="num text-sm">{row.quote?.mid == null ? "—" : fmtDigits(row.quote.mid, row.inst!.digits)}</span>
              <span className={tone(row.quote?.changePct)}>{row.quote?.changePct == null ? "—" : fmtPct(row.quote.changePct)}</span>
              <Quality quote={row.quote} />
              <button type="button" disabled={busy} onClick={() => void remove(row.symbol)} className="ml-auto h-9 rounded-md px-3 text-sm text-muted">
                Remove
              </button>
            </li>
          ))}
          {rows.length === 0 && <li className="px-3 py-4 text-sm text-muted">Nothing on this list yet.</li>}
        </ul>
      </div>
    </AppShell>
  );
}

function AccountWatch() {
  const desk = usePoll("lists", 20000, () => getWorkspace());
  const [name, setName] = useState("");
  const [pick, setPick] = useState("EURUSD");
  const [busy, setBusy] = useState(false);
  const [rename, setRename] = useState<{ id: number; name: string } | null>(null);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
      await desk.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update the list");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Watchlist</p>
          <h1 className="mt-1 text-4xl">Named lists</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Lists stay on this account. Quotes are the same published board as the rest of the desk. The star on Markets still uses the older favorites row.
          </p>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => createWatchlist({ data: { name } }).then(() => setName("")));
          }}
        >
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="New list name" className="h-11 flex-1 rounded-md border border-line bg-surface px-3" />
          <button type="submit" disabled={busy} className="h-11 rounded-full bg-gold px-4 text-sm text-bg disabled:opacity-60">Create</button>
        </form>
        {desk.error && <p className="text-sm text-down">{desk.error}</p>}
        {(desk.data?.lists ?? []).map((list) => (
          <section key={list.id} className="panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg">{list.name}</h2>
              <div className="flex gap-3 text-xs">
                <button
                  type="button"
                  className="text-muted"
                  onClick={() => setRename({ id: list.id, name: list.name })}
                >
                  Rename
                </button>
                <button type="button" className="text-down" onClick={() => void run(() => deleteWatchlist({ data: { id: list.id } }))}>Delete</button>
              </div>
            </div>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void run(() => addWatchSymbol({ data: { id: list.id, symbol: pick } }));
              }}
            >
              <select value={pick} onChange={(event) => setPick(event.target.value)} className="h-10 min-w-0 flex-1 rounded-md border border-line bg-bg px-3 text-sm">
                {INSTRUMENTS.map((item) => (
                  <option key={item.symbol} value={item.symbol}>{item.display}</option>
                ))}
              </select>
              <button type="submit" disabled={busy} className="h-10 rounded-full border border-line px-3 text-sm">Add</button>
            </form>
            <ul className="mt-3 divide-y divide-line">
              {list.symbols.map((symbol) => {
                const inst = getInstrument(symbol);
                const quote = desk.data?.quotes.find((row) => row.symbol === symbol);
                return (
                  <li key={symbol} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                    <Link to="/trade/$symbol" params={{ symbol }} className="min-w-28 font-medium hover:text-gold">{inst?.display ?? symbol}</Link>
                    <span className="num">{quote?.mid == null || !inst ? "—" : fmtDigits(quote.mid, inst.digits)}</span>
                    <span className={tone(quote?.changePct)}>{quote?.changePct == null ? "—" : fmtPct(quote.changePct)}</span>
                    <Quality quote={quote} />
                    <span className="ml-auto flex gap-2 text-xs text-muted">
                      <button type="button" onClick={() => void run(() => moveWatchSymbol({ data: { id: list.id, symbol, direction: "up" } }))}>Up</button>
                      <button type="button" onClick={() => void run(() => moveWatchSymbol({ data: { id: list.id, symbol, direction: "down" } }))}>Down</button>
                      <button type="button" onClick={() => void run(() => removeWatchSymbol({ data: { id: list.id, symbol } }))}>Remove</button>
                    </span>
                  </li>
                );
              })}
              {list.symbols.length === 0 && <li className="py-3 text-sm text-muted">This list is empty.</li>}
            </ul>
          </section>
        ))}
        <NameDialog
          open={rename != null}
          title="Rename list"
          label="List name"
          initial={rename?.name ?? ""}
          onCancel={() => setRename(null)}
          onSubmit={(next) => {
            const id = rename?.id;
            setRename(null);
            if (id == null) return;
            void run(() => renameWatchlist({ data: { id, name: next } }));
          }}
        />
      </div>
    </AppShell>
  );
}
