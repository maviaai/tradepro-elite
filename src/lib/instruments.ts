export type AssetClass =
  | "major"
  | "minor"
  | "exotic"
  | "metal"
  | "metal-future"
  | "index"
  | "crypto"
  | "commodity";

export type MarginClass = "fx" | "metal" | "index" | "crypto" | "commodity";

export type Instrument = {
  symbol: string;
  display: string;
  name: string;
  base: string;
  quote: string;
  class: AssetClass;
  yahoo: string;
  /** When set, candles come from a different Yahoo series than the quoted instrument. */
  chartNote: string | null;
  swiss: { base: string; quote: string } | null;
  pip: number;
  digits: number;
  /** Units in one standard lot. CFD-style size is still entered in units. */
  lot: number;
  maxLeverage: number;
  marginClass: MarginClass;
};

export const INTERVALS = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w", "1mo"] as const;
export type Interval = (typeof INTERVALS)[number];

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type QuoteQuality = "bbo" | "delayed" | "reference" | "unavailable";

export type Quote = {
  symbol: string;
  display: string;
  name: string;
  class: AssetClass;
  bid: number | null;
  ask: number | null;
  mid: number | null;
  spread: number | null;
  spreadPips: number | null;
  changePct: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  volumePublished: boolean;
  quality: QuoteQuality;
  source: string;
  asOf: string | null;
  session: string;
  chartNote: string | null;
};

const fx = (
  symbol: string,
  base: string,
  quote: string,
  klass: "major" | "minor" | "exotic",
  swiss: boolean,
): Instrument => ({
  symbol,
  display: `${base}/${quote}`,
  name: `${base}/${quote}`,
  base,
  quote,
  class: klass,
  yahoo: `${base}${quote}=X`,
  chartNote: null,
  swiss: swiss ? { base, quote } : null,
  pip: quote === "JPY" ? 0.01 : 0.0001,
  digits: quote === "JPY" ? 3 : 5,
  lot: 100_000,
  maxLeverage: klass === "exotic" ? 20 : 100,
  marginClass: "fx",
});

export const INSTRUMENTS: readonly Instrument[] = [
  fx("EURUSD", "EUR", "USD", "major", true),
  fx("GBPUSD", "GBP", "USD", "major", true),
  fx("USDJPY", "USD", "JPY", "major", true),
  fx("USDCHF", "USD", "CHF", "major", true),
  fx("AUDUSD", "AUD", "USD", "major", true),
  fx("NZDUSD", "NZD", "USD", "major", true),
  fx("USDCAD", "USD", "CAD", "major", true),
  fx("EURGBP", "EUR", "GBP", "minor", true),
  fx("EURJPY", "EUR", "JPY", "minor", true),
  fx("GBPJPY", "GBP", "JPY", "minor", true),
  fx("EURAUD", "EUR", "AUD", "minor", true),
  fx("GBPCHF", "GBP", "CHF", "minor", true),
  fx("AUDJPY", "AUD", "JPY", "minor", true),
  fx("CADJPY", "CAD", "JPY", "minor", true),
  fx("USDPKR", "USD", "PKR", "exotic", false),
  fx("USDTRY", "USD", "TRY", "exotic", true),
  fx("USDZAR", "USD", "ZAR", "exotic", true),
  fx("USDMXN", "USD", "MXN", "exotic", true),
  {
    symbol: "XAUUSD",
    display: "XAU/USD",
    name: "Gold spot",
    base: "XAU",
    quote: "USD",
    class: "metal",
    yahoo: "GC=F",
    chartNote:
      "Candles are COMEX gold futures (front month, GC). Yahoo does not publish an XAU/USD candle series. Bid and ask are Swissquote XAU/USD spot.",
    swiss: { base: "XAU", quote: "USD" },
    pip: 0.01,
    digits: 2,
    lot: 100,
    maxLeverage: 20,
    marginClass: "metal",
  },
  {
    symbol: "XAGUSD",
    display: "XAG/USD",
    name: "Silver spot",
    base: "XAG",
    quote: "USD",
    class: "metal",
    yahoo: "SI=F",
    chartNote:
      "Candles are COMEX silver futures (front month, SI). Yahoo does not publish an XAG/USD candle series. Bid and ask are Swissquote XAG/USD spot.",
    swiss: { base: "XAG", quote: "USD" },
    pip: 0.001,
    digits: 3,
    lot: 5000,
    maxLeverage: 20,
    marginClass: "metal",
  },
  {
    symbol: "GCF",
    display: "GC",
    name: "Gold futures",
    base: "GC",
    quote: "USD",
    class: "metal-future",
    yahoo: "GC=F",
    chartNote: "COMEX gold futures, front month, via Yahoo Finance. Not an OTC spot quote.",
    swiss: null,
    pip: 0.1,
    digits: 2,
    lot: 100,
    maxLeverage: 20,
    marginClass: "metal",
  },
  {
    symbol: "SIF",
    display: "SI",
    name: "Silver futures",
    base: "SI",
    quote: "USD",
    class: "metal-future",
    yahoo: "SI=F",
    chartNote: "COMEX silver futures, front month, via Yahoo Finance. Not an OTC spot quote.",
    swiss: null,
    pip: 0.005,
    digits: 3,
    lot: 5000,
    maxLeverage: 15,
    marginClass: "metal",
  },
  idx("SPX", "S&P 500", "^GSPC"),
  idx("DJI", "Dow Jones", "^DJI"),
  idx("IXIC", "Nasdaq Composite", "^IXIC"),
  idx("FTSE", "FTSE 100", "^FTSE"),
  idx("N225", "Nikkei 225", "^N225"),
  idx("DAX", "DAX", "^GDAXI"),
  idx("DXY", "US Dollar Index", "DX-Y.NYB"),
  coin("BTCUSD", "Bitcoin", "BTC-USD"),
  coin("ETHUSD", "Ethereum", "ETH-USD"),
  coin("SOLUSD", "Solana", "SOL-USD"),
  cmd("WTI", "WTI crude", "CL=F", 0.01, 2),
  cmd("BRENT", "Brent crude", "BZ=F", 0.01, 2),
  cmd("COPPER", "Copper", "HG=F", 0.0005, 4),
];

function idx(symbol: string, name: string, yahoo: string): Instrument {
  return {
    symbol,
    display: symbol,
    name,
    base: symbol,
    quote: "USD",
    class: "index",
    yahoo,
    chartNote: "Index level from Yahoo Finance. Cash index, not a futures contract, except where the symbol is a published index future proxy.",
    swiss: null,
    pip: 1,
    digits: 2,
    lot: 1,
    maxLeverage: 20,
    marginClass: "index",
  };
}

function coin(symbol: string, name: string, yahoo: string): Instrument {
  return {
    symbol,
    display: symbol.replace("USD", "/USD"),
    name,
    base: symbol.replace("USD", ""),
    quote: "USD",
    class: "crypto",
    yahoo,
    chartNote: "Crypto spot from Yahoo Finance. Delayed public print, not an exchange order book.",
    swiss: null,
    pip: symbol.startsWith("BTC") ? 1 : 0.01,
    digits: symbol.startsWith("BTC") ? 2 : 2,
    lot: 1,
    maxLeverage: 5,
    marginClass: "crypto",
  };
}

function cmd(symbol: string, name: string, yahoo: string, pip: number, digits: number): Instrument {
  return {
    symbol,
    display: symbol,
    name,
    base: symbol,
    quote: "USD",
    class: "commodity",
    yahoo,
    chartNote: "Front-month futures via Yahoo Finance.",
    swiss: null,
    pip,
    digits,
    lot: 1,
    maxLeverage: 10,
    marginClass: "commodity",
  };
}

export const INSTRUMENT_MAP: Record<string, Instrument> = Object.fromEntries(
  INSTRUMENTS.map((item) => [item.symbol, item]),
);

export function getInstrument(symbol: string): Instrument | null {
  return INSTRUMENT_MAP[symbol.toUpperCase()] ?? null;
}

export const PAPER_SEED_USD = 100_000;
export const CLASS_LABEL: Record<AssetClass, string> = {
  major: "Major",
  minor: "Minor",
  exotic: "Exotic",
  metal: "Metal",
  "metal-future": "Futures",
  index: "Index",
  crypto: "Crypto",
  commodity: "Commodity",
};

const QUOTE_TO_USD: Record<string, { symbol: string; invert: boolean } | "usd"> = {
  USD: "usd",
  JPY: { symbol: "USDJPY", invert: true },
  CHF: { symbol: "USDCHF", invert: true },
  CAD: { symbol: "USDCAD", invert: true },
  TRY: { symbol: "USDTRY", invert: true },
  ZAR: { symbol: "USDZAR", invert: true },
  MXN: { symbol: "USDMXN", invert: true },
  PKR: { symbol: "USDPKR", invert: true },
  EUR: { symbol: "EURUSD", invert: false },
  GBP: { symbol: "GBPUSD", invert: false },
  AUD: { symbol: "AUDUSD", invert: false },
  NZD: { symbol: "NZDUSD", invert: false },
};

export function usdPerQuote(quote: string, mids: Record<string, number>): number | null {
  const spec = QUOTE_TO_USD[quote];
  if (!spec) return null;
  if (spec === "usd") return 1;
  const mid = mids[spec.symbol];
  if (!(mid > 0)) return null;
  return spec.invert ? 1 / mid : mid;
}

export function notionalUsd(inst: Instrument, price: number, qty: number, mids: Record<string, number>): number | null {
  if (!(price > 0) || !(qty > 0)) return null;
  if (inst.base === "USD" && inst.marginClass === "fx") return qty;
  const perQuote = usdPerQuote(inst.quote, mids);
  if (perQuote == null) return null;
  return qty * price * perQuote;
}

export function pnlUsd(
  inst: Instrument,
  side: "buy" | "sell",
  entry: number,
  exit: number,
  qty: number,
  mids: Record<string, number>,
): number | null {
  if (!(entry > 0) || !(exit > 0) || !(qty > 0)) return null;
  const dir = side === "buy" ? 1 : -1;
  if (inst.base === "USD" && inst.marginClass === "fx") {
    return dir * qty * ((exit - entry) / exit);
  }
  const perQuote = usdPerQuote(inst.quote, mids);
  if (perQuote == null) return null;
  return dir * qty * (exit - entry) * perQuote;
}

export function pipValueUsd(inst: Instrument, mids: Record<string, number>, units = 1): number | null {
  const perQuote = usdPerQuote(inst.quote, mids);
  if (perQuote == null) return null;
  if (inst.base === "USD" && inst.marginClass === "fx") {
    const mid = mids[inst.symbol];
    if (!(mid > 0)) return null;
    return (inst.pip / mid) * units;
  }
  return inst.pip * perQuote * units;
}

export type SessionName = "Sydney" | "Tokyo" | "London" | "New York";

export function fxMarketOpen(now = new Date()): boolean {
  const day = now.getUTCDay();
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  if (day === 6) return false;
  if (day === 0 && mins < 22 * 60) return false;
  if (day === 5 && mins >= 22 * 60) return false;
  return true;
}

export function activeSessions(now = new Date()): SessionName[] {
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  const inWindow = (start: number, end: number) =>
    start < end ? mins >= start && mins < end : mins >= start || mins < end;
  const sessions: SessionName[] = [];
  if (inWindow(21 * 60, 6 * 60)) sessions.push("Sydney");
  if (inWindow(0, 9 * 60)) sessions.push("Tokyo");
  if (inWindow(7 * 60, 16 * 60)) sessions.push("London");
  if (inWindow(12 * 60, 21 * 60)) sessions.push("New York");
  return sessions;
}

export function sessionLabel(now = new Date()): string {
  if (!fxMarketOpen(now)) return "FX closed";
  const sessions = activeSessions(now);
  return sessions.length ? sessions.join(" · ") : "Between sessions";
}

export function fmtDigits(n: number, digits: number): string {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
