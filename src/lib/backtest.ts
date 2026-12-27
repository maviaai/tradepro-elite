import { rsi, sma } from "./indicators.ts";

export type Bar = { time: number; close: number };

export type SimTrade = {
  entryTime: number;
  exitTime: number;
  entry: number;
  exit: number;
  returnPct: number;
};

export type SimResult = {
  trades: SimTrade[];
  tradeCount: number;
  openAtEnd: boolean;
  winRate: number;
  profitFactor: number | null;
  maxDrawdownPct: number;
  avgReturnPct: number;
  equity: { time: number; value: number }[];
};

export type SimParams = {
  fast: number;
  slow: number;
  rsiPeriod: number;
  buy: number;
  sell: number;
  /** Round-trip cost in basis points, taken from the position return. */
  costBps: number;
};

/** Long-only simulation. A signal on a bar is filled at that bar's close. */
export function simulate(bars: Bar[], rule: "sma-cross" | "rsi", params: SimParams): SimResult {
  const closes = bars.map((bar) => bar.close);
  const fast = sma(closes, params.fast);
  const slow = sma(closes, params.slow);
  const oscillator = rsi(closes, params.rsiPeriod);
  const cost = Math.min(500, Math.max(0, params.costBps)) / 10_000;
  const trades: SimTrade[] = [];
  let position: { entry: number; entryTime: number } | null = null;
  let equity = 1;
  let peak = 1;
  let maxDrawdownPct = 0;
  const curve: { time: number; value: number }[] = [];

  for (let i = 1; i < bars.length; i += 1) {
    const enter = rule === "sma-cross" ? crossedUp(fast, slow, i) : crossedBelowLevel(oscillator, params.buy, i);
    const exit = rule === "sma-cross" ? crossedDown(fast, slow, i) : crossedAboveLevel(oscillator, params.sell, i);
    if (position && exit) {
      const raw = (bars[i]!.close - position.entry) / position.entry;
      const ret = raw - cost * 2;
      trades.push({
        entryTime: position.entryTime,
        exitTime: bars[i]!.time,
        entry: position.entry,
        exit: bars[i]!.close,
        returnPct: ret * 100,
      });
      equity *= 1 + ret;
      position = null;
    } else if (!position && enter && bars[i]!.close > 0) {
      position = { entry: bars[i]!.close, entryTime: bars[i]!.time };
    }
    peak = Math.max(peak, equity);
    maxDrawdownPct = Math.max(maxDrawdownPct, peak > 0 ? ((peak - equity) / peak) * 100 : 0);
    if (curve.length === 0 || i === bars.length - 1 || i % Math.max(1, Math.floor(bars.length / 24)) === 0) {
      curve.push({ time: bars[i]!.time, value: equity });
    }
  }

  const wins = trades.filter((trade) => trade.returnPct > 0);
  const losses = trades.filter((trade) => trade.returnPct <= 0);
  const grossWin = wins.reduce((sum, trade) => sum + trade.returnPct, 0);
  const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + trade.returnPct, 0));
  return {
    trades: trades.slice(-40),
    tradeCount: trades.length,
    openAtEnd: position != null,
    winRate: trades.length ? (wins.length / trades.length) * 100 : 0,
    profitFactor: grossLoss === 0 ? null : grossWin / grossLoss,
    maxDrawdownPct,
    avgReturnPct: trades.length ? trades.reduce((sum, trade) => sum + trade.returnPct, 0) / trades.length : 0,
    equity: curve,
  };
}

function crossedUp(fast: (number | null)[], slow: (number | null)[], i: number): boolean {
  const prevFast = fast[i - 1];
  const prevSlow = slow[i - 1];
  const nextFast = fast[i];
  const nextSlow = slow[i];
  if (prevFast == null || prevSlow == null || nextFast == null || nextSlow == null) return false;
  return prevFast <= prevSlow && nextFast > nextSlow;
}

function crossedDown(fast: (number | null)[], slow: (number | null)[], i: number): boolean {
  const prevFast = fast[i - 1];
  const prevSlow = slow[i - 1];
  const nextFast = fast[i];
  const nextSlow = slow[i];
  if (prevFast == null || prevSlow == null || nextFast == null || nextSlow == null) return false;
  return prevFast >= prevSlow && nextFast < nextSlow;
}

function crossedBelowLevel(series: (number | null)[], level: number, i: number): boolean {
  const prev = series[i - 1];
  const next = series[i];
  if (prev == null || next == null) return false;
  return prev >= level && next < level;
}

function crossedAboveLevel(series: (number | null)[], level: number, i: number): boolean {
  const prev = series[i - 1];
  const next = series[i];
  if (prev == null || next == null) return false;
  return prev <= level && next > level;
}
