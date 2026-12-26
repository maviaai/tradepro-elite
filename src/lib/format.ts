export function fmt(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtPx(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1000) return fmt(n, 2);
  if (abs >= 1) return fmt(n, 4);
  if (abs >= 0.01) return fmt(n, 5);
  return fmt(n, 6);
}

export function fmtQty(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1000) return fmt(n, 2);
  if (abs >= 1) return fmt(n, 4);
  return fmt(n, 6);
}

export function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${fmt(n / 1e12, 2)}T`;
  if (abs >= 1e9) return `${fmt(n / 1e9, 2)}B`;
  if (abs >= 1e6) return `${fmt(n / 1e6, 2)}M`;
  if (abs >= 1e3) return `${fmt(n / 1e3, 2)}K`;
  return fmt(n, 2);
}

export function fmtPct(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${fmt(n, 2)}%`;
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function passwordError(pw: string): string | null {
  if (pw.length < 8) return "Use at least 8 characters";
  if (pw.length > 72) return "Password is too long";
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Include a letter and a number";
  return null;
}

export function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string") {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
    return v;
  }
  return new Date().toISOString();
}
