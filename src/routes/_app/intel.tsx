import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { AppShell } from "@/components/app-shell";
import { getBoard } from "@/lib/api";
import { fmtPct } from "@/lib/format";
import { CLASS_LABEL, type AssetClass, type Quote } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/intel")({ component: IntelPage });

const GROUPS: { id: string; label: string; classes: AssetClass[]; href: string }[] = [
  { id: "forex", label: "Forex", classes: ["major", "minor", "exotic"], href: "/forex" },
  { id: "metals", label: "Gold and silver", classes: ["metal", "metal-future"], href: "/gold" },
  { id: "crypto", label: "Crypto", classes: ["crypto"], href: "/markets" },
  { id: "indices", label: "Indices", classes: ["index"], href: "/markets" },
  { id: "commodities", label: "Commodities", classes: ["commodity"], href: "/markets" },
];

function rangePct(quote: Quote) {
  if (quote.high == null || quote.low == null || !quote.mid) return null;
  return ((quote.high - quote.low) / quote.mid) * 100;
}

function IntelPage() {
  const board = usePoll("board", 20000, () => getBoard());
  const cards = useMemo(() => {
    const quotes = board.data?.quotes ?? [];
    return GROUPS.map((group) => {
      const rows = quotes.filter((quote) => group.classes.includes(quote.class) && quote.changePct != null);
      const up = rows.filter((quote) => (quote.changePct ?? 0) > 0).length;
      const ranked = [...rows].sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0));
      const widest = [...quotes.filter((quote) => group.classes.includes(quote.class))].sort((a, b) => (rangePct(b) ?? 0) - (rangePct(a) ?? 0))[0];
      const avg = rows.length ? rows.reduce((sum, quote) => sum + (quote.changePct ?? 0), 0) / rows.length : null;
      return { ...group, count: rows.length, up, leader: ranked[0], avg, widest };
    });
  }, [board.data]);

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Intelligence</p>
          <h1 className="mt-1 text-4xl">What the board is doing</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Each card counts published names in that class. “Higher on the day” is the share of those names with a positive change. It is not a sentiment index, and it is not a forecast.
          </p>
        </div>
        {board.error && <p className="text-sm text-down">{board.error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {cards.map((card) => (
            <article key={card.id} className="panel p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-lg">{card.label}</h2>
                <Link to={card.href as "/forex"} className="text-sm text-gold">Open</Link>
              </div>
              <p className="mt-2 text-sm text-muted">
                {card.count === 0 ? "No published changes in this class yet." : `${card.up} of ${card.count} published names are higher on the day.`}
              </p>
              <p className="mt-2 text-sm">
                Average change {card.avg == null ? "—" : fmtPct(card.avg)}
                {card.leader && card.leader.changePct != null ? ` · largest move ${card.leader.display} ${fmtPct(card.leader.changePct)}` : ""}
              </p>
              {card.widest && rangePct(card.widest) != null && (
                <p className="mt-1 text-xs text-faint">Widest session range: {card.widest.display} {rangePct(card.widest)!.toFixed(2)}%. {CLASS_LABEL[card.widest.class]}.</p>
              )}
            </article>
          ))}
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link to="/mtf" className="text-gold">Multi-timeframe read</Link>
          <Link to="/lab" className="text-gold">Strategy lab</Link>
          <Link to="/report" className="text-gold">Research note</Link>
        </div>
      </div>
    </AppShell>
  );
}
