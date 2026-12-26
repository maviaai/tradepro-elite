import {
  INTERVALS,
  PAIRS,
  type BookLevel,
  type Candle,
  type Interval,
  type MarketPayload,
  type MarketSource,
  type Pair,
  type PublicTrade,
  type Ticker,
  getPair,
} from "./pairs";

const BINANCE_HOSTS = ["https://data-api.binance.vision", "https://api.binance.com"];
const CACHE = new Map<string, { exp: number; value: unknown }>();

const ILLUSTRATIVE: Record<string, { price: number; mcap: number }> = {
  BTCUSDT: { price: 94250, mcap: 1.87e12 },
  ETHUSDT: { price: 3320, mcap: 400e9 },
  SOLUSDT: { price: 178, mcap: 86e9 },
  BNBUSDT: { price: 648, mcap: 94e9 },
  XRPUSDT: { price: 2.18, mcap: 125e9 },
  DOGEUSDT: { price: 0.318, mcap: 47e9 },
  ADAUSDT: { price: 0.84, mcap: 30e9 },
  AVAXUSDT: { price: 37.4, mcap: 15e9 },
  LINKUSDT: { price: 22.1, mcap: 14e9 },
  DOTUSDT: { price: 7.4, mcap: 11e9 },
  TONUSDT: { price: 5.6, mcap: 14e9 },
  LTCUSDT: { price: 108, mcap: 8.2e9 },
  SUIUSDT: { price: 3.35, mcap: 11e9 },
  NEARUSDT: { price: 5.05, mcap: 6.1e9 },
};

const NOTES: Record<MarketSource, string> = {
  binance: "Live public market data from Binance. Not investment advice. Paper orders are not sent to the exchange.",
  coingecko: "Delayed public market data from CoinGecko. Not investment advice. Paper orders are not sent to any exchange.",
  simulated: "Live feeds are unavailable. Prices below are simulated illustrations, not real market data.",
};

function notesFor(source: MarketSource): string {
  return NOTES[source];
}

async function fetchJson(url: string, ms = 7000): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(ms),
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function remember<T>(key: string, ttlMs: number, value: T): T {
  CACHE.set(key, { exp: Date.now() + ttlMs, value });
  return value;
}

function recall<T>(key: string): T | null {
  const hit = CACHE.get(key);
  if (!hit || hit.exp < Date.now()) return null;
  return hit.value as T;
}

function roundPx(n: number): number {
  if (n >= 1000) return Math.round(n * 100) / 100;
  if (n >= 1) return Math.round(n * 10000) / 10000;
  return Math.round(n * 1e6) / 1e6;
}

function wobble(symbol: string, bucket: number): number {
  const seed = symbol.split("").reduce((s, c) => s + c.charCodeAt(0), 0);
  return 1 + Math.sin(bucket / 2 + seed) * 0.006 + Math.cos(bucket / 5 + seed / 3) * 0.003;
}

function simulatedTickers(): Ticker[] {
  const bucket = Math.floor(Date.now() / 30_000);
  return PAIRS.map((p) => {
    const base = ILLUSTRATIVE[p.symbol] ?? { price: 1, mcap: 0 };
    const price = roundPx(base.price * wobble(p.symbol, bucket));
    const changePct = Math.round(Math.sin(bucket / 3 + p.symbol.length) * 340) / 100;
    return {
      symbol: p.symbol,
      base: p.base,
      quote: p.quote,
      name: p.name,
      price,
      changePct,
      high: roundPx(price * 1.012),
      low: roundPx(price * 0.988),
      volume: Math.round(base.mcap * 0.04),
      marketCap: base.mcap,
      marketCapIllustrative: true,
      enabled: true,
    };
  });
}

function asTicker(pair: Pair, row: Partial<Ticker> & { price: number }): Ticker {
  return {
    symbol: pair.symbol,
    base: pair.base,
    quote: pair.quote,
    name: pair.name,
    price: row.price,
    changePct: row.changePct ?? 0,
    high: row.high ?? row.price,
    low: row.low ?? row.price,
    volume: row.volume ?? 0,
    marketCap: row.marketCap ?? null,
    marketCapIllustrative: row.marketCapIllustrative ?? false,
    enabled: true,
  };
}

async function fromBinance(): Promise<Ticker[]> {
  const symbols = encodeURIComponent(JSON.stringify(PAIRS.map((p) => p.symbol)));
  let payload: unknown = null;
  let last = "unreachable";
  for (const host of BINANCE_HOSTS) {
    try {
      payload = await fetchJson(`${host}/api/v3/ticker/24hr?symbols=${symbols}`);
      break;
    } catch (err) {
      last = err instanceof Error ? err.message : "failed";
    }
  }
  if (!Array.isArray(payload)) throw new Error(last);
  const bySymbol = new Map<string, Record<string, string>>();
  for (const row of payload) {
    if (row && typeof row === "object" && "symbol" in row) {
      bySymbol.set(String((row as { symbol: string }).symbol), row as Record<string, string>);
    }
  }
  return PAIRS.map((pair) => {
    const row = bySymbol.get(pair.symbol);
    if (!row) throw new Error(`Missing ${pair.symbol}`);
    return asTicker(pair, {
      price: Number(row.lastPrice),
      changePct: Number(row.priceChangePercent),
      high: Number(row.highPrice),
      low: Number(row.lowPrice),
      volume: Number(row.quoteVolume),
      marketCap: null,
      marketCapIllustrative: false,
    });
  });
}

async function fromCoinGecko(): Promise<Ticker[]> {
  const ids = PAIRS.map((p) => p.coingeckoId).join(",");
  const payload = await fetchJson(
    `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&order=market_cap_desc&price_change_percentage=24h&precision=full`,
  );
  if (!Array.isArray(payload)) throw new Error("Unexpected CoinGecko payload");
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of payload) {
    if (row && typeof row === "object" && "id" in row) byId.set(String((row as { id: string }).id), row as Record<string, unknown>);
  }
  return PAIRS.map((pair) => {
    const row = byId.get(pair.coingeckoId);
    if (!row) throw new Error(`Missing ${pair.coingeckoId}`);
    const price = Number(row.current_price);
    return asTicker(pair, {
      price,
      changePct: Number(row.price_change_percentage_24h ?? 0),
      high: Number(row.high_24h ?? price),
      low: Number(row.low_24h ?? price),
      volume: Number(row.total_volume ?? 0),
      marketCap: row.market_cap == null ? null : Number(row.market_cap),
      marketCapIllustrative: false,
    });
  });
}

async function capsByBase(): Promise<Map<string, number>> {
  const payload = await fetchJson("https://api.coinpaprika.com/v1/tickers?quotes=USD", 4000);
  if (!Array.isArray(payload)) throw new Error("Unexpected market-cap payload");
  const wanted = new Set(PAIRS.map((pair) => pair.base));
  const caps = new Map<string, number>();
  for (const row of payload) {
    if (!row || typeof row !== "object") continue;
    const symbol = String((row as { symbol?: string }).symbol ?? "");
    if (!wanted.has(symbol) || caps.has(symbol)) continue;
    const cap = Number(
      (row as { quotes?: { USD?: { market_cap?: number } } }).quotes?.USD?.market_cap,
    );
    if (cap > 0) caps.set(symbol, cap);
  }
  if (caps.size < 5) throw new Error("Market caps incomplete");
  return caps;
}

function applyCaps(tickers: Ticker[], caps: Map<string, number>): Ticker[] {
  return tickers.map((ticker) => ({
    ...ticker,
    marketCap: caps.get(ticker.base) ?? ticker.marketCap,
    marketCapIllustrative: false,
  }));
}

export async function loadMarkets(): Promise<MarketPayload> {
  const hit = recall<MarketPayload>("markets");
  if (hit) return hit;
  try {
    let tickers = await fromBinance();
    try {
      const caps = await capsByBase();
      tickers = applyCaps(tickers, caps);
    } catch {
      /* prices still valid without market cap */
    }
    return remember("markets", 12_000, {
      source: "binance",
      note: notesFor("binance"),
      updatedAt: new Date().toISOString(),
      tickers,
    });
  } catch {
    /* try coingecko alone */
  }
  try {
    const tickers = await fromCoinGecko();
    return remember("markets", 20_000, {
      source: "coingecko",
      note: notesFor("coingecko"),
      updatedAt: new Date().toISOString(),
      tickers,
    });
  } catch {
    /* fall through */
  }
  return remember("markets", 8_000, {
    source: "simulated",
    note: notesFor("simulated"),
    updatedAt: new Date().toISOString(),
    tickers: simulatedTickers(),
  });
}

export async function priceOf(symbol: string): Promise<{ price: number; source: MarketSource } | null> {
  const pair = getPair(symbol);
  if (!pair) return null;
  const markets = await loadMarkets();
  const ticker = markets.tickers.find((t) => t.symbol === pair.symbol);
  if (!ticker || !(ticker.price > 0)) return null;
  return { price: ticker.price, source: markets.source };
}

function intervalMs(interval: Interval): number {
  switch (interval) {
    case "1m":
      return 60_000;
    case "5m":
      return 300_000;
    case "15m":
      return 900_000;
    case "1h":
      return 3_600_000;
    case "4h":
      return 14_400_000;
    case "1d":
      return 86_400_000;
    case "1w":
      return 604_800_000;
  }
}

function simulatedCandles(symbol: string, interval: Interval): Candle[] {
  const base = ILLUSTRATIVE[symbol]?.price ?? 1;
  const step = intervalMs(interval);
  const now = Math.floor(Date.now() / step) * step;
  const count = 180;
  let price = base * 0.92;
  const candles: Candle[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const t = now - i * step;
    const drift = Math.sin(i / 9 + symbol.length) * 0.004;
    const open = price;
    const close = open * (1 + drift + Math.cos(i / 5) * 0.002);
    const high = Math.max(open, close) * (1 + 0.0015);
    const low = Math.min(open, close) * (1 - 0.0015);
    candles.push({
      time: Math.floor(t / 1000),
      open: roundPx(open),
      high: roundPx(high),
      low: roundPx(low),
      close: roundPx(close),
      volume: Math.round(base * 20 * (1 + Math.abs(Math.sin(i)))),
    });
    price = close;
  }
  return candles;
}

function parseKlines(payload: unknown): Candle[] {
  if (!Array.isArray(payload)) throw new Error("Bad klines");
  const candles: Candle[] = [];
  for (const row of payload) {
    if (!Array.isArray(row) || row.length < 6) continue;
    candles.push({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    });
  }
  if (candles.length < 10) throw new Error("Not enough candles");
  return candles;
}

export async function loadCandles(
  symbol: string,
  interval: string,
): Promise<{ source: MarketSource; note: string; candles: Candle[] }> {
  const pair = getPair(symbol);
  if (!pair) throw new Error("Unknown market");
  if (!INTERVALS.includes(interval as Interval)) throw new Error("Unknown timeframe");
  const iv = interval as Interval;
  const key = `k:${pair.symbol}:${iv}`;
  const hit = recall<{ source: MarketSource; note: string; candles: Candle[] }>(key);
  if (hit) return hit;
  for (const host of BINANCE_HOSTS) {
    try {
      const payload = await fetchJson(
        `${host}/api/v3/klines?symbol=${pair.symbol}&interval=${iv}&limit=300`,
      );
      return remember(key, 15_000, {
        source: "binance",
        note: notesFor("binance"),
        candles: parseKlines(payload),
      });
    } catch {
      /* next host */
    }
  }
  return remember(key, 15_000, {
    source: "simulated",
    note: "Candles are simulated because exchange klines could not be loaded. They are not real prices.",
    candles: simulatedCandles(pair.symbol, iv),
  });
}

function syntheticBook(price: number): { bids: BookLevel[]; asks: BookLevel[] } {
  const bids: BookLevel[] = [];
  const asks: BookLevel[] = [];
  for (let i = 1; i <= 14; i += 1) {
    const spread = price * 0.00018 * i;
    const size = Math.round((0.4 + (i % 5) * 0.35) * (price > 1000 ? 0.8 : price > 10 ? 12 : 800) * 1000) / 1000;
    bids.push({ price: roundPx(price - spread), size });
    asks.push({ price: roundPx(price + spread), size: Math.round(size * 0.92 * 1000) / 1000 });
  }
  return { bids, asks };
}

export async function loadBook(symbol: string): Promise<{
  source: MarketSource;
  note: string;
  bids: BookLevel[];
  asks: BookLevel[];
}> {
  const pair = getPair(symbol);
  if (!pair) throw new Error("Unknown market");
  const key = `book:${pair.symbol}`;
  const hit = recall<{ source: MarketSource; note: string; bids: BookLevel[]; asks: BookLevel[] }>(key);
  if (hit) return hit;
  for (const host of BINANCE_HOSTS) {
    try {
      const payload = (await fetchJson(`${host}/api/v3/depth?symbol=${pair.symbol}&limit=20`)) as {
        bids?: [string, string][];
        asks?: [string, string][];
      };
      const bids = (payload.bids ?? []).slice(0, 14).map(([p, s]) => ({ price: Number(p), size: Number(s) }));
      const asks = (payload.asks ?? []).slice(0, 14).map(([p, s]) => ({ price: Number(p), size: Number(s) }));
      if (!bids.length || !asks.length) throw new Error("empty book");
      return remember(key, 5_000, {
        source: "binance",
        note: notesFor("binance"),
        bids,
        asks,
      });
    } catch {
      /* next */
    }
  }
  const px = (await priceOf(pair.symbol))?.price ?? ILLUSTRATIVE[pair.symbol]?.price ?? 1;
  const book = syntheticBook(px);
  return remember(key, 5_000, {
    source: "simulated",
    note: "Order book is simulated because exchange depth could not be loaded.",
    ...book,
  });
}

export async function loadTape(symbol: string): Promise<{
  source: MarketSource;
  note: string;
  trades: PublicTrade[];
}> {
  const pair = getPair(symbol);
  if (!pair) throw new Error("Unknown market");
  const key = `tape:${pair.symbol}`;
  const hit = recall<{ source: MarketSource; note: string; trades: PublicTrade[] }>(key);
  if (hit) return hit;
  for (const host of BINANCE_HOSTS) {
    try {
      const payload = (await fetchJson(`${host}/api/v3/trades?symbol=${pair.symbol}&limit=30`)) as {
        price: string;
        qty: string;
        time: number;
        isBuyerMaker: boolean;
      }[];
      if (!Array.isArray(payload) || payload.length === 0) throw new Error("empty tape");
      const trades: PublicTrade[] = payload
        .map((row) => ({
          price: Number(row.price),
          quantity: Number(row.qty),
          time: Number(row.time),
          side: (row.isBuyerMaker ? "sell" : "buy") as "buy" | "sell",
        }))
        .reverse();
      return remember(key, 5_000, { source: "binance", note: notesFor("binance"), trades });
    } catch {
      /* next */
    }
  }
  const px = (await priceOf(pair.symbol))?.price ?? 1;
  const trades: PublicTrade[] = Array.from({ length: 18 }, (_, i) => {
    const side = i % 2 === 0 ? "buy" : "sell";
    return {
      price: roundPx(px * (1 + (i - 9) * 0.00008)),
      quantity: Math.round((0.02 + (i % 4) * 0.03) * 1000) / 1000,
      time: Date.now() - i * 4000,
      side,
    };
  });
  return remember(key, 5_000, {
    source: "simulated",
    note: "Recent trades are simulated because the public trade feed could not be loaded.",
    trades,
  });
}
