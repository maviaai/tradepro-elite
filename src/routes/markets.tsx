import { createFileRoute, Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getDashboard, getMarkets, toggleFavorite } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmtCompact, fmtPct, fmtPx } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/markets")({ component: MarketsPage });

function MarketsPage() {
  const { user } = useCurrentUserState();
  const markets = usePoll("markets-page", 12000, () => getMarkets());
  const book = usePoll(user?.id ?? "anon", 20000, () => (user ? getDashboard() : Promise.resolve(null)));
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "gainers" | "losers" | "favorites">("all");
  const favorites = new Set(book.data?.favorites.map((t) => t.symbol) ?? []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (markets.data?.tickers ?? [])
      .filter((ticker) => !q || ticker.symbol.toLowerCase().includes(q) || ticker.name.toLowerCase().includes(q))
      .filter((ticker) => {
        if (filter === "gainers") return ticker.changePct > 0;
        if (filter === "losers") return ticker.changePct < 0;
        if (filter === "favorites") return favorites.has(ticker.symbol);
        return true;
      })
      .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  }, [markets.data, query, filter, book.data]);

  async function star(symbol: string) {
    if (!user) {
      toast.error("Sign in to save favorites");
      return;
    }
    try {
      await toggleFavorite({ data: { symbol } });
      book.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update favorite");
    }
  }

  return (
    <AppShell>
      <div className="rise space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Markets</h1>
            <p className="text-sm text-muted">{markets.data?.note ?? "Loading public prices…"}</p>
          </div>
          <span className="rounded-md border border-line px-2 py-1 text-xs uppercase tracking-wide text-muted">
            {markets.data?.source ?? "…"}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search BTC, Solana…"
            className="h-11 min-w-48 flex-1 rounded-md border border-line bg-surface px-3"
          />
          {(["all", "gainers", "losers", "favorites"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              className={filter === item ? "h-11 rounded-md bg-gold px-3 text-sm font-semibold capitalize text-bg" : "h-11 rounded-md border border-line px-3 text-sm capitalize text-muted"}
            >
              {item}
            </button>
          ))}
        </div>
        {markets.error && <p className="text-sm text-down">{markets.error}</p>}
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-3 py-3 font-medium">Pair</th>
                <th className="px-3 py-3 font-medium">Price</th>
                <th className="px-3 py-3 font-medium">24h</th>
                <th className="px-3 py-3 font-medium">Volume</th>
                <th className="px-3 py-3 font-medium">Market cap</th>
                <th className="px-3 py-3 font-medium"> </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((ticker) => (
                <tr key={ticker.symbol} className="border-t border-line hover:bg-surface">
                  <td className="px-3 py-3">
                    <Link to="/trade/$symbol" params={{ symbol: ticker.symbol }} className="font-medium">
                      {ticker.base}<span className="text-muted">/{ticker.quote}</span>
                    </Link>
                    <p className="text-xs text-faint">{ticker.name}{ticker.enabled ? "" : " · Halted"}</p>
                  </td>
                  <td className="num px-3 py-3">{fmtPx(ticker.price)}</td>
                  <td className={ticker.changePct >= 0 ? "num px-3 py-3 text-up" : "num px-3 py-3 text-down"}>{fmtPct(ticker.changePct)}</td>
                  <td className="num px-3 py-3">{fmtCompact(ticker.volume)}</td>
                  <td className="num px-3 py-3">
                    {ticker.marketCap == null ? "—" : fmtCompact(ticker.marketCap)}
                    {ticker.marketCapIllustrative ? " *" : ""}
                  </td>
                  <td className="px-3 py-3">
                    <button type="button" aria-label={`Favorite ${ticker.base}`} onClick={() => void star(ticker.symbol)} className="grid h-11 w-11 place-items-center rounded-md hover:bg-raised">
                      <Star className={favorites.has(ticker.symbol) ? "h-4 w-4 fill-gold text-gold" : "h-4 w-4 text-muted"} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {markets.data?.source === "simulated" && (
          <p className="text-xs text-faint">* Market caps in this mode are illustrative, not live figures.</p>
        )}
      </div>
    </AppShell>
  );
}
