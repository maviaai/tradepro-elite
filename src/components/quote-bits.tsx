import type { CSSProperties } from "react";

export function heatStyle(pct: number | null): CSSProperties {
  if (pct == null) return { background: "var(--color-raised)", color: "var(--color-muted)" };
  const mix = Math.round(14 + Math.min(1, Math.abs(pct) / 0.85) * 58);
  const ink = pct >= 0 ? "var(--color-up)" : "var(--color-down)";
  return {
    background: `color-mix(in oklab, ${ink} ${mix}%, var(--color-surface))`,
    color: "var(--color-fg)",
  };
}

/** Null is unpublished, not a loss. Zero and above are up; below is down. */
export function tone(pct: number | null | undefined) {
  if (pct == null || Number.isNaN(pct)) return "num text-muted";
  return pct >= 0 ? "num text-up" : "num text-down";
}

type SampleQuote = { symbol: string; class: string; changePct: number | null; quality: string };

/** How many majors/minors actually contributed to a currency-strength row. */
export function fxSamples(quotes: SampleQuote[], currency: string) {
  let n = 0;
  for (const quote of quotes) {
    if (quote.changePct == null || quote.quality === "unavailable") continue;
    if (quote.class !== "major" && quote.class !== "minor") continue;
    if (quote.symbol.slice(0, 3) === currency || quote.symbol.slice(3, 6) === currency) n += 1;
  }
  return n;
}

export function plainError(message: string) {
  if (/fetch failed|failed to fetch|networkerror|load failed/i.test(message)) {
    return "The market service did not answer. No price was filled in.";
  }
  return message;
}

const FEED: Record<string, string> = {
  bbo: "BBO",
  delayed: "Delayed",
  reference: "Reference",
  unavailable: "No quote",
};

export function Quality({ quote }: { quote?: { quality: string; source: string } | null }) {
  if (!quote) return <span className="text-xs text-faint">…</span>;
  const label = FEED[quote.quality] ?? "No quote";
  return (
    <span className="feed-badge" title={quote.source}>
      <span className="feed-dot" aria-hidden />
      {label}
    </span>
  );
}
