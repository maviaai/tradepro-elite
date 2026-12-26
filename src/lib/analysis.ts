import type { Candle, Quote } from "./instruments";
import { adx, atr, bollinger, closes, lastFinite, macd, rsi, sma, swingLevels } from "./indicators";

export type Bias = "bullish" | "bearish" | "mixed";

export type FrameRead = {
  interval: string;
  bias: Bias;
  close: number | null;
  sma20: number | null;
  sma50: number | null;
  rsi: number | null;
  macdHist: number | null;
  adx: number | null;
  atr: number | null;
  note: string;
};

const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "CHF", "AUD", "NZD", "CAD"] as const;

export function currencyStrength(quotes: Quote[]): { currency: string; score: number }[] {
  const acc = new Map<string, { sum: number; n: number }>();
  for (const c of CURRENCIES) acc.set(c, { sum: 0, n: 0 });
  for (const q of quotes) {
    if (q.changePct == null || q.quality === "unavailable") continue;
    if (!["major", "minor"].includes(q.class)) continue;
    const [base, quote] = [q.symbol.slice(0, 3), q.symbol.slice(3)];
    if (acc.has(base)) {
      const row = acc.get(base)!;
      row.sum += q.changePct;
      row.n += 1;
    }
    if (acc.has(quote)) {
      const row = acc.get(quote)!;
      row.sum -= q.changePct;
      row.n += 1;
    }
  }
  return CURRENCIES.map((currency) => {
    const row = acc.get(currency)!;
    return { currency, score: row.n ? row.sum / row.n : 0 };
  }).sort((a, b) => b.score - a.score);
}

export function readFrame(interval: string, candles: Candle[]): FrameRead {
  const values = closes(candles);
  const close = values.at(-1) ?? null;
  const sma20 = lastFinite(sma(values, 20));
  const sma50 = lastFinite(sma(values, 50));
  const rsiV = lastFinite(rsi(values, 14));
  const macdV = lastFinite(macd(values).hist);
  const adxV = lastFinite(adx(candles, 14));
  const atrV = lastFinite(atr(candles, 14));
  let bull = 0;
  let bear = 0;
  if (close != null && sma20 != null) {
    if (close > sma20) bull += 1;
    else bear += 1;
  }
  if (sma20 != null && sma50 != null) {
    if (sma20 > sma50) bull += 1;
    else bear += 1;
  }
  if (rsiV != null) {
    if (rsiV >= 55) bull += 1;
    else if (rsiV <= 45) bear += 1;
  }
  if (macdV != null) {
    if (macdV > 0) bull += 1;
    else if (macdV < 0) bear += 1;
  }
  const bias: Bias = bull > bear ? "bullish" : bear > bull ? "bearish" : "mixed";
  const note =
    bias === "bullish"
      ? "More of the checked measures sit on the upside. That is a description, not a signal."
      : bias === "bearish"
        ? "More of the checked measures sit on the downside. That is a description, not a signal."
        : "The checked measures disagree. Conditions are mixed.";
  return { interval, bias, close, sma20, sma50, rsi: rsiV, macdHist: macdV, adx: adxV, atr: atrV, note };
}

export function ruleSummary(symbol: string, frame: FrameRead, candles: Candle[]): string {
  const levels = swingLevels(candles);
  const bb = bollinger(closes(candles), 20, 2);
  const width = lastFinite(bb.width);
  const lines = [
    `${symbol} on ${frame.interval}: rule-based read is ${frame.bias}. ${frame.note}`,
    frame.rsi != null ? `RSI(14) is ${frame.rsi.toFixed(1)}. Above 70 is often called stretched; below 30 is often called washed out. Neither is a reversal promise.` : "RSI needs more bars.",
    frame.macdHist != null
      ? `MACD histogram is ${frame.macdHist >= 0 ? "positive" : "negative"} (${frame.macdHist.toFixed(5)}).`
      : "MACD is not ready.",
    frame.adx != null ? `ADX(14) is ${frame.adx.toFixed(1)}. Readings under 20 often mean a weak trend.` : "ADX is not ready.",
    frame.atr != null && frame.close
      ? `ATR(14) is ${frame.atr.toFixed(5)}, about ${((frame.atr / frame.close) * 100).toFixed(2)}% of price.`
      : "ATR is not ready.",
    width != null ? `Bollinger width is ${(width * 100).toFixed(2)}% of the middle band.` : "Bollinger width is not ready.",
    levels.resistance.length
      ? `Recent swing highs (possible resistance, not guaranteed): ${levels.resistance.map((n) => n.toPrecision(6)).join(", ")}.`
      : "Not enough swings to mark resistance.",
    levels.support.length
      ? `Recent swing lows (possible support, not guaranteed): ${levels.support.map((n) => n.toPrecision(6)).join(", ")}.`
      : "Not enough swings to mark support.",
    "Bullish case: price holds above the shorter average and momentum stays positive. Bearish case: price loses the shorter average and momentum stays negative. Both can fail. This is not a forecast and not a trade recommendation.",
  ];
  return lines.join(" ");
}

export function breadth(quotes: Quote[]): { up: number; down: number; flat: number } {
  let up = 0;
  let down = 0;
  let flat = 0;
  for (const q of quotes) {
    if (q.changePct == null || q.quality === "unavailable") continue;
    if (q.changePct > 0.01) up += 1;
    else if (q.changePct < -0.01) down += 1;
    else flat += 1;
  }
  return { up, down, flat };
}
