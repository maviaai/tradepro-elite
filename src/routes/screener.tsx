import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Quality } from "@/routes/index";
import { getBoard } from "@/lib/api";
import { fmtPct } from "@/lib/format";
import { CLASS_LABEL, fmtDigits, getInstrument, type AssetClass } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/screener")({ component: ScreenerPage });

function rangePct(high: number | null, low: number | null, mid: number | null) {
  if (high == null || low == null || mid == null || mid === 0) return null;
  return ((high - low) / mid) * 100;
}

function ScreenerPage() {
  const board = usePoll("board", 20000, () => getBoard());
  const [query, setQuery] = useState("");
  const [klass, setKlass] = useState<"all" | AssetClass>("all");
  const [minChange, setMinChange] = useState("");
  const [maxChange, setMaxChange] = useState("");
  const [volumeOnly, setVolumeOnly] = useState(false);
  const [sort, setSort] = useState<"change" | "range" | "name">("change");

  const rows = useMemo(() => {
    const min = minChange === "" ? null : Number(minChange);
    const max = maxChange === "" ? null : Number(maxChange);
    const list = (board.data?.quotes ?? []).filter((quote) => {
      if (klass !== "all" && quote.class !== klass) return false;
      if (volumeOnly && !quote.volumePublished) return false;
      if (min != null && Number.isFinite(min) && (quote.changePct == null || quote.changePct < min)) return false;
      if (max != null && Number.isFinite(max) && (quote.changePct == null || quote.changePct > max)) return false;
      const blob = `${quote.display} ${quote.name} ${quote.symbol}`.toLowerCase();
      return blob.includes(query.trim().toLowerCase());
    });
    return list.sort((a, b) => {
      if (sort === "name") return a.display.localeCompare(b.display);
      if (sort === "range") return (rangePct(b.high, b.low, b.mid) ?? -1) - (rangePct(a.high, a.low, a.mid) ?? -1);
      return (b.changePct ?? -999) - (a.changePct ?? -999);
    });
  }, [board.data, klass, minChange, maxChange, volumeOnly, query, sort]);

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-xl space-y-3 px-3 py-5">
        <div>
          <p className="kicker">Screener</p>
          <h1 className="mt-1 text-4xl">Published board</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Filters use the quotes already on the desk. Session range is high minus low, divided by the mid. It is not ATR, and blank volume means the feed did not publish volume.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" className="h-11 rounded-md border border-line bg-surface px-3 lg:col-span-2" />
          <select value={klass} onChange={(event) => setKlass(event.target.value as "all" | AssetClass)} className="h-11 rounded-md border border-line bg-surface px-3">
            <option value="all">All classes</option>
            {Object.entries(CLASS_LABEL).map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
          <input value={minChange} onChange={(event) => setMinChange(event.target.value)} inputMode="decimal" placeholder="Min change %" className="h-11 rounded-md border border-line bg-surface px-3" />
          <input value={maxChange} onChange={(event) => setMaxChange(event.target.value)} inputMode="decimal" placeholder="Max change %" className="h-11 rounded-md border border-line bg-surface px-3" />
          <select value={sort} onChange={(event) => setSort(event.target.value as "change" | "range" | "name")} className="h-11 rounded-md border border-line bg-surface px-3">
            <option value="change">Sort by change</option>
            <option value="range">Sort by range</option>
            <option value="name">Sort by name</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={volumeOnly} onChange={(event) => setVolumeOnly(event.target.checked)} />
          Only names with a published volume
        </label>
        {board.error && <p className="text-sm text-down">{board.error}</p>}
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Instrument</th>
                <th className="px-3 py-2 font-medium">Mid</th>
                <th className="px-3 py-2 font-medium">Change</th>
                <th className="px-3 py-2 font-medium">Range</th>
                <th className="px-3 py-2 font-medium">Volume</th>
                <th className="px-3 py-2 font-medium">Quote</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((quote) => {
                const range = rangePct(quote.high, quote.low, quote.mid);
                return (
                  <tr key={quote.symbol} className="border-t border-line">
                    <td className="px-3 py-2">
                      <Link to="/trade/$symbol" params={{ symbol: quote.symbol }} className="font-medium hover:text-gold">{quote.display}</Link>
                      <span className="mt-0.5 block text-xs text-faint">{CLASS_LABEL[quote.class]}</span>
                    </td>
                    <td className="num px-3 py-2">{quote.mid == null ? "—" : fmtDigits(quote.mid, getInstrument(quote.symbol)?.digits ?? 2)}</td>
                    <td className={quote.changePct != null && quote.changePct >= 0 ? "num px-3 py-2 text-up" : "num px-3 py-2 text-down"}>{quote.changePct == null ? "—" : fmtPct(quote.changePct)}</td>
                    <td className="num px-3 py-2">{range == null ? "—" : `${range.toFixed(2)}%`}</td>
                    <td className="num px-3 py-2">{quote.volumePublished && quote.volume != null ? quote.volume.toLocaleString() : "Unpublished"}</td>
                    <td className="px-3 py-2"><Quality quote={quote} /></td>
                  </tr>
                );
              })}
              {rows.length === 0 && board.data && (
                <tr><td colSpan={6} className="px-3 py-6 text-muted">Nothing matches these filters.</td></tr>
              )}
              {!board.data && !board.error && (
                <tr><td colSpan={6} className="px-3 py-6 text-muted">Reading the published board…</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
