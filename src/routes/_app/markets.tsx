import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Quality, tone } from "@/components/quote-bits";
import { getBoard, toggleFavorite } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmtPct, fmtPx } from "@/lib/format";
import { CLASS_LABEL, fmtDigits, type AssetClass, type Quote } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";
import { getDashboard } from "@/lib/api";

export const Route = createFileRoute("/_app/markets")({ component: MarketsPage });

const FILTERS: { id: "all" | AssetClass; label: string }[] = [
  { id: "all", label: "All" },
  { id: "major", label: "Majors" },
  { id: "minor", label: "Minors" },
  { id: "exotic", label: "Exotics" },
  { id: "metal", label: "Metals" },
  { id: "metal-future", label: "Futures" },
  { id: "index", label: "Indices" },
  { id: "crypto", label: "Crypto" },
  { id: "commodity", label: "Commodities" },
];

function MarketsPage() {
  const { user } = useCurrentUserState();
  const board = usePoll("board", 20000, () => getBoard());
  const book = usePoll(user?.id ?? "guest-fav", 30000, () => (user ? getDashboard() : Promise.resolve(null)));
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [sort, setSort] = useState<"name" | "change" | "abs">("name");
  const [onlyFav, setOnlyFav] = useState(false);
  const favs = new Set(book.data?.favorites ?? []);

  const rows = useMemo(() => {
    const list = (board.data?.quotes ?? []).filter((quote) => {
      if (filter !== "all" && quote.class !== filter) return false;
      if (onlyFav && !favs.has(quote.symbol)) return false;
      const blob = `${quote.display} ${quote.name} ${quote.symbol}`.toLowerCase();
      return blob.includes(query.trim().toLowerCase());
    });
    return list.sort((a, b) => {
      if (sort === "change") return (b.changePct ?? -999) - (a.changePct ?? -999);
      if (sort === "abs") return Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0);
      return a.display.localeCompare(b.display);
    });
  }, [board.data, filter, query, sort, onlyFav, book.data?.favorites]);

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-xl space-y-3 px-3 py-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Markets</h1>
            <p className="text-sm text-muted">{board.data?.session ? `${board.data.session}. ` : ""}Click a row to open the chart.</p>
          </div>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search markets"
            placeholder="Search EUR, gold, DAX…"
            className="h-11 w-full rounded-xl border border-line-strong bg-surface px-3 sm:w-64"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((item) => (
            <button key={item.id} type="button" aria-pressed={item.id === filter} onClick={() => setFilter(item.id)} className={item.id === filter ? "h-11 rounded-full bg-raised px-3 text-sm text-fg ring-1 ring-gold/50" : "h-11 rounded-full px-3 text-sm text-muted"}>
              {item.label}
            </button>
          ))}
          <button type="button" aria-pressed={sort === "change"} onClick={() => setSort("change")} className={sort === "change" ? "h-11 rounded-full bg-raised px-3 text-sm ring-1 ring-gold/50" : "h-11 rounded-full px-3 text-sm text-muted"}>Sort change</button>
          <button type="button" aria-pressed={sort === "abs"} onClick={() => setSort("abs")} className={sort === "abs" ? "h-11 rounded-full bg-raised px-3 text-sm ring-1 ring-gold/50" : "h-11 rounded-full px-3 text-sm text-muted"}>Sort magnitude</button>
          <button type="button" aria-pressed={onlyFav} onClick={() => setOnlyFav((v) => !v)} className={onlyFav ? "h-11 rounded-full bg-raised px-3 text-sm ring-1 ring-gold/50" : "h-11 rounded-full px-3 text-sm text-muted"}>{onlyFav ? "All names" : "Favorites"}</button>
        </div>
        {board.error && <p className="text-sm text-down">{board.error}</p>}
        {board.loading && !board.data && <p className="text-sm text-muted">Loading published quotes…</p>}
        {board.data && rows.length === 0 && <p className="text-sm text-muted">No names match this filter.</p>}
        <ul className="space-y-2 md:hidden">
          {rows.map((quote) => (
            <li key={quote.symbol} className="rounded-2xl border border-line bg-surface p-3">
              <Link to="/trade/$symbol" params={{ symbol: quote.symbol }} className="flex items-center justify-between gap-3">
                <span>
                  <span className="block">{quote.display}</span>
                  <span className="text-xs text-faint">{quote.name}</span>
                </span>
                <span className="text-end">
                  <span className="num block">{quote.mid == null ? "—" : fmtPx(quote.mid)}</span>
                  <span className={tone(quote.changePct)}>{quote.changePct == null ? "—" : fmtPct(quote.changePct)}</span>
                </span>
              </Link>
              <details className="mt-2 text-xs text-muted">
                <summary className="h-11 cursor-pointer leading-[2.75rem]">Bid, ask, spread</summary>
                <p className="num">Bid {quote.bid == null ? "—" : fmtPx(quote.bid)} · Ask {quote.ask == null ? "—" : fmtPx(quote.ask)}</p>
                <p className="num">Spread {quote.spreadPips == null ? "—" : `${quote.spreadPips.toFixed(1)} pips`}</p>
                <div className="mt-2 flex items-center gap-2">
                  <Quality quote={quote} />
                  {user && (
                    <button type="button" className={favs.has(quote.symbol) ? "h-11 px-2 text-gold" : "h-11 px-2 text-faint"} onClick={() => { void toggleFavorite({ data: { symbol: quote.symbol } }).then(() => book.reload()); }} aria-label={favs.has(quote.symbol) ? "Remove favorite" : "Add favorite"}>
                      {favs.has(quote.symbol) ? "★" : "☆"}
                    </button>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto rounded-lg border border-line md:block">
          <table className="w-full min-w-[46rem] text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Instrument</th>
                <th className="px-3 py-2 font-medium">Bid</th>
                <th className="px-3 py-2 font-medium">Ask</th>
                <th className="px-3 py-2 font-medium">Mid</th>
                <th className="px-3 py-2 font-medium">Spread</th>
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 font-medium">Volume</th>
                <th className="px-3 py-2 font-medium">Feed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((quote) => (
                <Row key={quote.symbol} quote={quote} starred={favs.has(quote.symbol)} signedIn={Boolean(user)} onStar={() => book.reload()} />
              ))}
            </tbody>
          </table>
        </div>
        {board.data && <p className="text-xs text-faint">{board.data.disclaimer}</p>}
      </div>
    </AppShell>
  );
}

function Row({ quote, starred, signedIn, onStar }: { quote: Quote & { enabled?: boolean }; starred: boolean; signedIn: boolean; onStar: () => void }) {
  return (
    <tr className="border-t border-line">
      <td className="px-3 py-2">
        <Link to="/trade/$symbol" params={{ symbol: quote.symbol }} className="font-medium">
          {quote.display}
        </Link>
        <div className="text-xs text-faint">{quote.name} · {CLASS_LABEL[quote.class]} · {quote.session}</div>
      </td>
      <td className="num px-3 py-2">{quote.bid == null ? "—" : fmtDigits(quote.bid, quote.bid > 20 ? 2 : 5)}</td>
      <td className="num px-3 py-2">{quote.ask == null ? "—" : fmtDigits(quote.ask, quote.ask > 20 ? 2 : 5)}</td>
      <td className="num px-3 py-2">{quote.mid == null ? "—" : fmtPx(quote.mid)}</td>
      <td className="num px-3 py-2">{quote.spreadPips == null ? "—" : `${quote.spreadPips.toFixed(1)} pips`}</td>
      <td className={`px-3 py-2 ${tone(quote.changePct)}`}>
        {quote.changePct == null ? "—" : fmtPct(quote.changePct)}
      </td>
      <td className="num px-3 py-2 text-muted">{quote.volumePublished && quote.volume != null ? quote.volume.toLocaleString("en-US") : "n/a"}</td>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <Quality quote={quote} />
          {signedIn && (
            <button
              type="button"
              className={starred ? "text-gold" : "text-faint"}
              onClick={() => {
                void toggleFavorite({ data: { symbol: quote.symbol } }).then(onStar);
              }}
              aria-label={starred ? "Remove favorite" : "Add favorite"}
            >
              {starred ? "★" : "☆"}
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
