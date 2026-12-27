import type { Candle } from "./instruments";

export type Point = { time: number; value: number };

function closes(candles: Candle[]): number[] {
  return candles.map((c) => c.close);
}

export function sma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (period < 1) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i] ?? 0;
    if (i >= period) sum -= values[i - period] ?? 0;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i += 1) prev += values[i] ?? 0;
  prev /= period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i += 1) {
    prev = (values[i] ?? prev) * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Linear weighted average. The newest close in the window has the highest weight. */
export function wma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (period < 1) return out;
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < values.length; i += 1) {
    let sum = 0;
    for (let j = 0; j < period; j += 1) sum += (values[i - j] ?? 0) * (period - j);
    out[i] = sum / denom;
  }
  return out;
}

export function stdev(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i += 1) {
    let sum = 0;
    for (let j = 0; j < period; j += 1) sum += values[i - j] ?? 0;
    const mean = sum / period;
    let acc = 0;
    for (let j = 0; j < period; j += 1) {
      const d = (values[i - j] ?? 0) - mean;
      acc += d * d;
    }
    out[i] = Math.sqrt(acc / period);
  }
  return out;
}

export function toPoints(candles: Candle[], series: (number | null)[]): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < candles.length; i += 1) {
    const value = series[i];
    if (value != null && Number.isFinite(value)) points.push({ time: candles[i]!.time, value });
  }
  return points;
}

export function rsi(values: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = (values[i] ?? 0) - (values[i - 1] ?? 0);
    if (diff >= 0) gain += diff;
    else loss -= diff;
  }
  gain /= period;
  loss /= period;
  const write = (i: number) => {
    const rs = loss === 0 ? 100 : gain / loss;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + rs);
  };
  write(period);
  for (let i = period + 1; i < values.length; i += 1) {
    const diff = (values[i] ?? 0) - (values[i - 1] ?? 0);
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    gain = (gain * (period - 1) + g) / period;
    loss = (loss * (period - 1) + l) / period;
    write(i);
  }
  return out;
}

export function macd(values: number[], fast = 12, slow = 26, signal = 9) {
  const fastE = ema(values, fast);
  const slowE = ema(values, slow);
  const line: (number | null)[] = values.map((_, i) =>
    fastE[i] != null && slowE[i] != null ? (fastE[i] as number) - (slowE[i] as number) : null,
  );
  const compact: number[] = [];
  const index: number[] = [];
  line.forEach((v, i) => {
    if (v != null) {
      compact.push(v);
      index.push(i);
    }
  });
  const sigCompact = ema(compact, signal);
  const signalLine: (number | null)[] = Array(values.length).fill(null);
  const hist: (number | null)[] = Array(values.length).fill(null);
  sigCompact.forEach((v, j) => {
    const i = index[j];
    if (i == null || v == null) return;
    signalLine[i] = v;
    hist[i] = (line[i] as number) - v;
  });
  return { line, signal: signalLine, hist };
}

export function stochastic(candles: Candle[], period = 14, smooth = 3) {
  const k: (number | null)[] = Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i += 1) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = 0; j < period; j += 1) {
      hh = Math.max(hh, candles[i - j]!.high);
      ll = Math.min(ll, candles[i - j]!.low);
    }
    const span = hh - ll;
    k[i] = span === 0 ? 50 : ((candles[i]!.close - ll) / span) * 100;
  }
  const filled = k.map((v) => v ?? 0);
  const dRaw = sma(filled, smooth);
  const d = dRaw.map((v, i) => (k[i] == null ? null : v));
  return { k, d };
}

export function cci(candles: Candle[], period = 20): (number | null)[] {
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3);
  const mean = sma(tp, period);
  const out: (number | null)[] = Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i += 1) {
    const m = mean[i];
    if (m == null) continue;
    let dev = 0;
    for (let j = 0; j < period; j += 1) dev += Math.abs((tp[i - j] ?? 0) - m);
    const md = dev / period;
    out[i] = md === 0 ? 0 : (tp[i]! - m) / (0.015 * md);
  }
  return out;
}

export function atr(candles: Candle[], period = 14): (number | null)[] {
  const tr: number[] = candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const prev = candles[i - 1]!.close;
    return Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
  });
  return ema(tr, period);
}

export function adx(candles: Candle[], period = 14): (number | null)[] {
  const len = candles.length;
  const plusDM: number[] = Array(len).fill(0);
  const minusDM: number[] = Array(len).fill(0);
  const tr: number[] = Array(len).fill(0);
  for (let i = 1; i < len; i += 1) {
    const up = candles[i]!.high - candles[i - 1]!.high;
    const down = candles[i - 1]!.low - candles[i]!.low;
    plusDM[i] = up > down && up > 0 ? up : 0;
    minusDM[i] = down > up && down > 0 ? down : 0;
    const prev = candles[i - 1]!.close;
    tr[i] = Math.max(candles[i]!.high - candles[i]!.low, Math.abs(candles[i]!.high - prev), Math.abs(candles[i]!.low - prev));
  }
  const smooth = (src: number[]) => {
    const out: (number | null)[] = Array(len).fill(null);
    if (len <= period) return out;
    let acc = 0;
    for (let i = 1; i <= period; i += 1) acc += src[i] ?? 0;
    out[period] = acc;
    for (let i = period + 1; i < len; i += 1) {
      acc = acc - acc / period + (src[i] ?? 0);
      out[i] = acc;
    }
    return out;
  };
  const trS = smooth(tr);
  const pS = smooth(plusDM);
  const mS = smooth(minusDM);
  const dx: number[] = Array(len).fill(0);
  const dxMask: boolean[] = Array(len).fill(false);
  for (let i = 0; i < len; i += 1) {
    if (trS[i] == null || pS[i] == null || mS[i] == null || trS[i] === 0) continue;
    const pdi = (100 * (pS[i] as number)) / (trS[i] as number);
    const mdi = (100 * (mS[i] as number)) / (trS[i] as number);
    const sum = pdi + mdi;
    dx[i] = sum === 0 ? 0 : (100 * Math.abs(pdi - mdi)) / sum;
    dxMask[i] = true;
  }
  const out: (number | null)[] = Array(len).fill(null);
  const start = period * 2;
  if (len <= start) return out;
  let acc = 0;
  let count = 0;
  for (let i = period; i < start; i += 1) {
    if (dxMask[i]) {
      acc += dx[i] ?? 0;
      count += 1;
    }
  }
  if (!count) return out;
  let prev = acc / count;
  out[start - 1] = prev;
  for (let i = start; i < len; i += 1) {
    if (!dxMask[i]) continue;
    prev = (prev * (period - 1) + (dx[i] ?? 0)) / period;
    out[i] = prev;
  }
  return out;
}

export function vwap(candles: Candle[]): (number | null)[] {
  const out: (number | null)[] = Array(candles.length).fill(null);
  const hasVolume = candles.some((c) => c.volume > 0);
  if (!hasVolume) return out;
  let pv = 0;
  let vol = 0;
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i]!;
    const typical = (c.high + c.low + c.close) / 3;
    pv += typical * c.volume;
    vol += c.volume;
    if (vol > 0) out[i] = pv / vol;
  }
  return out;
}

export function obv(candles: Candle[]): (number | null)[] {
  const out: (number | null)[] = Array(candles.length).fill(null);
  if (!candles.some((c) => c.volume > 0)) return out;
  let acc = 0;
  out[0] = 0;
  for (let i = 1; i < candles.length; i += 1) {
    const diff = candles[i]!.close - candles[i - 1]!.close;
    if (diff > 0) acc += candles[i]!.volume;
    else if (diff < 0) acc -= candles[i]!.volume;
    out[i] = acc;
  }
  return out;
}

export function bollinger(values: number[], period = 20, mult = 2) {
  const mid = sma(values, period);
  const sd = stdev(values, period);
  const upper = mid.map((m, i) => (m == null || sd[i] == null ? null : m + mult * (sd[i] as number)));
  const lower = mid.map((m, i) => (m == null || sd[i] == null ? null : m - mult * (sd[i] as number)));
  const width = mid.map((m, i) =>
    m == null || upper[i] == null || m === 0 ? null : ((upper[i] as number) - (lower[i] as number)) / m,
  );
  return { mid, upper, lower, width };
}

export function ichimoku(candles: Candle[]) {
  const donchian = (period: number, shift: number) => {
    const out: Point[] = [];
    const step = barStep(candles);
    for (let i = period - 1; i < candles.length; i += 1) {
      let hh = -Infinity;
      let ll = Infinity;
      for (let j = 0; j < period; j += 1) {
        hh = Math.max(hh, candles[i - j]!.high);
        ll = Math.min(ll, candles[i - j]!.low);
      }
      out.push({ time: candles[i]!.time + shift * step, value: (hh + ll) / 2 });
    }
    return dedupeTimes(out);
  };
  const tenkan = donchian(9, 0);
  const kijun = donchian(26, 0);
  const spanB = donchian(52, 26);
  const step = barStep(candles);
  const spanAraw: Point[] = [];
  const kijunMap = new Map(kijun.map((p) => [p.time, p.value]));
  for (const t of tenkan) {
    const k = kijunMap.get(t.time);
    if (k == null) continue;
    spanAraw.push({ time: t.time + 26 * step, value: (t.value + k) / 2 });
  }
  const chikou: Point[] = candles.map((c) => ({ time: c.time - 26 * step, value: c.close })).filter((p) => p.time > 0);
  return { tenkan, kijun, spanA: dedupeTimes(spanAraw), spanB, chikou: dedupeTimes(chikou) };
}

function barStep(candles: Candle[]): number {
  if (candles.length < 2) return 60;
  const diffs: number[] = [];
  for (let i = 1; i < candles.length; i += 1) diffs.push(candles[i]!.time - candles[i - 1]!.time);
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)] || 60;
}

function dedupeTimes(points: Point[]): Point[] {
  const map = new Map<number, number>();
  for (const p of points) map.set(p.time, p.value);
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([time, value]) => ({ time, value }));
}

export function pivotLevels(candles: Candle[], lookback = 20) {
  const prior = candles.slice(0, -1).slice(-Math.max(2, lookback));
  if (prior.length < 2) return null;
  const high = Math.max(...prior.map((c) => c.high));
  const low = Math.min(...prior.map((c) => c.low));
  const close = prior.at(-1)!.close;
  const pp = (high + low + close) / 3;
  const range = high - low;
  return { pp, r1: 2 * pp - low, s1: 2 * pp - high, r2: pp + range, s2: pp - range };
}

/** Close-only bricks. Times are synthetic so the chart can plot them. Not an exchange Renko feed. */
export function renkoBricks(candles: Candle[]): Candle[] {
  if (candles.length < 2) return candles;
  const high = Math.max(...candles.map((c) => c.high));
  const low = Math.min(...candles.map((c) => c.low));
  const brick = (high - low) / 16;
  if (!(brick > 0)) return candles;
  const step = barStep(candles);
  const out: Candle[] = [];
  let price = candles[0]!.close;
  let time = candles[0]!.time;
  const push = (open: number, close: number) => {
    time += step;
    out.push({
      time,
      open,
      close,
      high: Math.max(open, close),
      low: Math.min(open, close),
      volume: 0,
    });
  };
  for (const candle of candles) {
    let guard = 0;
    while (candle.close >= price + brick && guard < 40) {
      const open = price;
      price += brick;
      push(open, price);
      guard += 1;
    }
    guard = 0;
    while (candle.close <= price - brick && guard < 40) {
      const open = price;
      price -= brick;
      push(open, price);
      guard += 1;
    }
  }
  return out.length ? out : candles;
}

export function volumeBins(candles: Candle[], bins = 24) {
  if (!candles.length) return null;
  const hi = Math.max(...candles.map((c) => c.high));
  const lo = Math.min(...candles.map((c) => c.low));
  const span = hi - lo || 1;
  const published = candles.some((c) => c.volume > 0);
  const buckets = Array.from({ length: bins }, () => 0);
  for (const candle of candles) {
    const typical = (candle.high + candle.low + candle.close) / 3;
    const index = Math.min(bins - 1, Math.max(0, Math.floor(((typical - lo) / span) * bins)));
    buckets[index] += published ? candle.volume : 1;
  }
  return { lo, hi, span, bins, buckets, published };
}

export function heikinAshi(candles: Candle[]): Candle[] {
  const out: Candle[] = [];
  for (const c of candles) {
    const close = (c.open + c.high + c.low + c.close) / 4;
    const prev = out.at(-1);
    const open = prev ? (prev.open + prev.close) / 2 : (c.open + c.close) / 2;
    out.push({
      time: c.time,
      open,
      close,
      high: Math.max(c.high, open, close),
      low: Math.min(c.low, open, close),
      volume: c.volume,
    });
  }
  return out;
}

export function lastFinite(series: (number | null)[]): number | null {
  for (let i = series.length - 1; i >= 0; i -= 1) {
    const v = series[i];
    if (v != null && Number.isFinite(v)) return v;
  }
  return null;
}

export function swingLevels(candles: Candle[], lookback = 4): { support: number[]; resistance: number[] } {
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = lookback; i < candles.length - lookback; i += 1) {
    const window = candles.slice(i - lookback, i + lookback + 1);
    const high = candles[i]!.high;
    const low = candles[i]!.low;
    if (window.every((c) => c.high <= high)) highs.push(high);
    if (window.every((c) => c.low >= low)) lows.push(low);
  }
  const cluster = (levels: number[]) => {
    const sorted = [...levels].sort((a, b) => a - b);
    const groups: number[] = [];
    for (const level of sorted) {
      const prev = groups.at(-1);
      if (prev == null || Math.abs(level - prev) / prev > 0.0015) groups.push(level);
      else groups[groups.length - 1] = (prev + level) / 2;
    }
    return groups.slice(-3);
  };
  return { resistance: cluster(highs), support: cluster(lows) };
}

export { closes };
