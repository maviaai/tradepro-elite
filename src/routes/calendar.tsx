import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { getCalendar } from "@/lib/api";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/calendar")({ component: CalendarPage });

function CalendarPage() {
  const calendar = usePoll("cal", 10 * 60_000, () => getCalendar());
  const [impact, setImpact] = useState("All");
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    return (calendar.data?.events ?? []).filter((event) => {
      if (impact !== "All" && event.impact !== impact) return false;
      const blob = `${event.title} ${event.country}`.toLowerCase();
      return blob.includes(query.trim().toLowerCase());
    });
  }, [calendar.data, impact, query]);

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-xl space-y-3 px-3 py-4">
        <h1 className="text-2xl font-semibold">Economic calendar</h1>
        <div className="flex flex-wrap gap-2">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search CPI, NFP, Fed…" className="h-11 flex-1 rounded-md border border-line bg-surface px-3 sm:max-w-xs" />
          {["All", "High", "Medium", "Low"].map((level) => (
            <button key={level} type="button" onClick={() => setImpact(level)} className={impact === level ? "h-11 rounded-md bg-raised px-3 text-sm" : "h-11 rounded-md px-3 text-sm text-muted"}>
              {level}
            </button>
          ))}
        </div>
        {calendar.error && <p className="text-sm text-down">{calendar.error}</p>}
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Region</th>
                <th className="px-3 py-2 font-medium">Event</th>
                <th className="px-3 py-2 font-medium">Importance</th>
                <th className="px-3 py-2 font-medium">Previous</th>
                <th className="px-3 py-2 font-medium">Forecast</th>
                <th className="px-3 py-2 font-medium">Actual</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((event) => (
                <tr key={`${event.date}-${event.title}`} className="border-t border-line">
                  <td className="num px-3 py-2 text-xs">{formatWhen(event.date)}</td>
                  <td className="px-3 py-2">{event.country}</td>
                  <td className="px-3 py-2">{event.title}</td>
                  <td className={event.impact === "High" ? "px-3 py-2 text-down" : "px-3 py-2 text-muted"}>{event.impact || "—"}</td>
                  <td className="num px-3 py-2">{event.previous || "—"}</td>
                  <td className="num px-3 py-2">{event.forecast || "—"}</td>
                  <td className="num px-3 py-2">{event.actual || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {calendar.data && (
          <p className="text-xs text-faint">
            {calendar.data.source} Fetched {calendar.data.fetchedAt}. Times are shown in your local zone. The publisher’s original timestamp is kept on each row’s source field.
          </p>
        )}
      </div>
    </AppShell>
  );
}

function formatWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
