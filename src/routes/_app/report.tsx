import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getResearchReport } from "@/lib/api";
import { fmtPct } from "@/lib/format";
import { INSTRUMENTS } from "@/lib/instruments";

export const Route = createFileRoute("/_app/report")({ component: ReportPage });

function ReportPage() {
  const [symbol, setSymbol] = useState("XAUUSD");
  const [pending, setPending] = useState(false);
  const [report, setReport] = useState<Awaited<ReturnType<typeof getResearchReport>> | null>(null);

  async function run() {
    setPending(true);
    try {
      setReport(await getResearchReport({ data: { symbol } }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The note could not be built");
    } finally {
      setPending(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-md space-y-4 px-3 py-5 print:max-w-none">
        <div className="print:hidden">
          <p className="kicker">Note</p>
          <h1 className="mt-1 text-4xl">Research note</h1>
          <p className="mt-2 text-sm text-muted">Built from the published quote, the daily candle calculation, the calendar file, and the news feeds. Use the browser’s print dialog to save a PDF. This page does not invent a document.</p>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void run();
            }}
          >
            <select value={symbol} onChange={(event) => setSymbol(event.target.value)} className="h-11 flex-1 rounded-md border border-line bg-surface px-3">
              {INSTRUMENTS.map((item) => <option key={item.symbol} value={item.symbol}>{item.display}</option>)}
            </select>
            <button type="submit" disabled={pending} className="h-11 rounded-full bg-gold px-4 text-sm text-bg disabled:opacity-60">{pending ? "Building…" : "Build"}</button>
            {report && <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => window.print()}>Print</button>}
          </form>
        </div>
        {report && (
          <article className="panel space-y-4 p-4">
            <header>
              <p className="text-xs text-faint">{report.generatedAt}</p>
              <h2 className="text-2xl">{report.display}</h2>
              <p className="text-sm text-muted">{report.name}</p>
            </header>
            <section>
              <h3 className="font-medium">Published quote</h3>
              {report.quote ? (
                <p className="mt-1 text-sm">Mid {report.quote.mid ?? "—"} · change {report.quote.changePct == null ? "—" : fmtPct(report.quote.changePct)} · {report.quote.quality} · {report.quote.source} · {report.quote.asOf ?? "no timestamp"} · {report.quote.session}</p>
              ) : <p className="mt-1 text-sm text-muted">No quote was published for this name.</p>}
            </section>
            <section>
              <h3 className="font-medium">Daily calculation</h3>
              <p className="mt-1 text-sm text-muted">{report.interpretation}</p>
              <p className="mt-1 text-sm">RSI {report.daily.rsi == null ? "—" : report.daily.rsi.toFixed(1)} · {report.daily.smaState ?? "averages unavailable"} · ATR {report.daily.atrPct == null ? "—" : `${report.daily.atrPct.toFixed(2)}% of the close`} · swing {report.daily.support ?? "—"} / {report.daily.resistance ?? "—"} · {report.daily.bars} bars.</p>
              <p className="mt-1 text-xs text-faint">{report.daily.note}</p>
            </section>
            <section>
              <h3 className="font-medium">Calendar lines that mention a related word</h3>
              <p className="mt-1 text-xs text-faint">{report.calendarSource}</p>
              <ul className="mt-2 space-y-1 text-sm">
                {report.events.map((event) => (
                  <li key={`${event.date}-${event.title}`}>{event.country} · {event.title} · {event.impact || "unrated"} · {event.date}</li>
                ))}
                {report.events.length === 0 && <li className="text-muted">No matching line in the current calendar file.</li>}
              </ul>
            </section>
            <section>
              <h3 className="font-medium">Headlines from the connected feeds</h3>
              <ul className="mt-2 space-y-1 text-sm">
                {report.headlines.map((item) => (
                  <li key={item.link}><a href={item.link} className="hover:text-gold" target="_blank" rel="noreferrer">{item.title}</a> <span className="text-xs text-faint">{item.source}</span></li>
                ))}
                {report.headlines.length === 0 && <li className="text-muted">No headline from the connected feeds matched this topic.</li>}
              </ul>
            </section>
          </article>
        )}
      </div>
    </AppShell>
  );
}
