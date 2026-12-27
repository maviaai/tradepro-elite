import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getDashboard, saveJournal } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/journal")({ component: JournalPage });

function JournalPage() {
  const { user } = useCurrentUserState();
  const book = usePoll(user?.id ?? "journal", 20000, () => getDashboard());
  const data = book.data;
  const [query, setQuery] = useState("");
  const rows = (data?.closed ?? []).filter((trade) => `${trade.symbol} ${trade.display} ${trade.strategy} ${trade.notes}`.toLowerCase().includes(query.trim().toLowerCase()));

  function downloadCsv() {
    const header = ["symbol", "side", "quantity", "entry", "exit", "pnl", "strategy", "opened", "closed", "hours"];
    const lines = rows.map((trade) => {
      const hours = trade.openedAt ? ((new Date(trade.closedAt).getTime() - new Date(trade.openedAt).getTime()) / 3_600_000).toFixed(2) : "";
      return [trade.symbol, trade.side, trade.quantity, trade.entry, trade.exit ?? "", trade.pnl, trade.strategy, trade.openedAt, trade.closedAt, hours]
        .map((value) => `"${String(value).replaceAll('"', '""')}"`)
        .join(",");
    });
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "tradepro-journal.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold">Journal</h1>
          <div className="flex gap-2">
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search symbol or note" className="h-10 rounded-md border border-line bg-surface px-3 text-sm" />
            <button type="button" onClick={downloadCsv} className="h-10 rounded-full border border-line px-3 text-sm">CSV</button>
          </div>
        </div>
        <p className="text-xs text-faint">These rows are paper fills on this account, not a broker statement. CSV is generated in the browser.</p>
        {data && (
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Win rate" value={`${data.analytics.winRate.toFixed(1)}%`} />
            <Stat label="Closed P&L" value={`${fmt(data.analytics.totalPnl)} USD`} />
            <Stat label="Max drawdown" value={`${data.analytics.maxDrawdownPct.toFixed(2)}%`} />
            <Stat label="Payoff" value={data.analytics.payoff == null ? "—" : data.analytics.payoff.toFixed(2)} />
          </section>
        )}
        {data && data.analytics.months.length > 0 && (
          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="font-semibold">Month by month</h2>
            <ul className="mt-2 grid gap-2 sm:grid-cols-3">
              {data.analytics.months.map((row) => (
                <li key={row.month} className="flex justify-between text-sm">
                  <span className="text-muted">{row.month}</span>
                  <span className={row.pnl >= 0 ? "num text-up" : "num text-down"}>{fmt(row.pnl)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="space-y-3">
          {rows.map((trade) => (
            <Entry key={trade.id} trade={trade} onSaved={() => book.reload()} />
          ))}
          {data && rows.length === 0 && <p className="text-sm text-muted">No closed paper trades match.</p>}
        </section>
        <p className="text-xs text-faint">
          Chart screenshots download from the chart toolbar onto this device. They are not stored on the server. <Link to="/trade/$symbol" params={{ symbol: "EURUSD" }} className="text-gold">Open a chart</Link>
        </p>
      </div>
    </AppShell>
  );
}

function Entry({
  trade,
  onSaved,
}: {
  trade: {
    id: number;
    display: string;
    symbol: string;
    side: string;
    quantity: number;
    entry: number;
    exit: number | null;
    stopLoss: number | null;
    takeProfit: number | null;
    pnl: number;
    strategy: string;
    notes: string;
    openedAt: string;
    closedAt: string;
  };
  onSaved: () => void;
}) {
  const [notes, setNotes] = useState(trade.notes);
  const [strategy, setStrategy] = useState(trade.strategy);
  const planned = trade.stopLoss && trade.takeProfit ? Math.abs(trade.takeProfit - trade.entry) / Math.abs(trade.entry - trade.stopLoss) : null;
  const hours = trade.openedAt ? (new Date(trade.closedAt).getTime() - new Date(trade.openedAt).getTime()) / 3_600_000 : null;
  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          <Link to="/trade/$symbol" params={{ symbol: trade.symbol }} className="hover:text-gold">{trade.display}</Link>
          <span className="ml-2 text-sm capitalize text-muted">{trade.side}</span>
        </h2>
        <span className={trade.pnl >= 0 ? "num text-up" : "num text-down"}>{fmt(trade.pnl)} USD</span>
      </div>
      <p className="mt-1 text-xs text-muted">
        {trade.quantity} units · entry {trade.entry} · exit {trade.exit ?? "—"} · stop {trade.stopLoss ?? "—"} · target {trade.takeProfit ?? "—"}
        {planned != null && Number.isFinite(planned) ? ` · planned R ${planned.toFixed(2)}` : ""}
        {hours != null && Number.isFinite(hours) ? ` · ${hours.toFixed(1)}h open` : ""}
        · {trade.closedAt.slice(0, 16).replace("T", " ")}
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr]">
        <input value={strategy} onChange={(e) => setStrategy(e.target.value)} placeholder="Strategy" className="h-11 rounded-md border border-line bg-bg px-3 text-sm" />
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What you saw, and what you would repeat." className="min-h-20 rounded-md border border-line bg-bg px-3 py-2 text-sm" />
      </div>
      <button
        type="button"
        className="mt-2 h-10 rounded-md bg-raised px-3 text-sm"
        onClick={() => {
          void saveJournal({ data: { id: trade.id, notes, strategy } })
            .then(() => {
              toast.success("Note saved");
              onSaved();
            })
            .catch((err) => toast.error(err instanceof Error ? err.message : "Could not save"));
        }}
      >
        Save note
      </button>
    </article>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-lg border border-line bg-surface p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="num mt-1 text-xl">{value}</p>
    </article>
  );
}
