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

export function tone(pct: number | null | undefined) {
  if (pct == null) return "num text-muted";
  return pct >= 0 ? "num text-up" : "num text-down";
}
