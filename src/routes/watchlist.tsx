import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { tone } from "@/components/quote-bits";
import { Quality } from "@/routes/index";
import { getBoard, getDashboard, toggleFavorite } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmtPct } from "@/lib/format";
import { INSTRUMENTS, fmtDigits, getInstrument } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/watchlist")({ component: WatchlistPage });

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
