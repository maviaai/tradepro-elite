import {
  INSTRUMENTS,
  activeSessions,
  fxMarketOpen,
  getInstrument,
  sessionLabel,
  type Candle,
  type Instrument,
  type Interval,
  type Quote,
  type QuoteQuality,
} from "./instruments";

const UA = "TradeProElite/1.0 (educational paper terminal)";
const CACHE = new Map<string, { exp: number; value: unknown }>();
const FLIGHT = new Map<string, Promise<unknown>>();

export type FeedCheck = { ok: boolean; latencyMs: number; checkedAt: string; detail: string };

export type FeedHealth = {
  yahoo: FeedCheck;
  swissquote: FeedCheck;
  frankfurter: FeedCheck;
  calendar: FeedCheck;
  news: FeedCheck;
};

const health: FeedHealth = {
  yahoo: idle("Not checked yet"),
  swissquote: idle("Not checked yet"),
  frankfurter: idle("Not checked yet"),
  calendar: idle("Not checked yet"),
  news: idle("Not checked yet"),
};

function idle(detail: string): FeedCheck {
  return { ok: false, latencyMs: 0, checkedAt: "", detail };
}

function mark(slot: keyof FeedHealth, ok: boolean, started: number, detail: string) {
  health[slot] = {
    ok,
    latencyMs: Date.now() - started,
    checkedAt: new Date().toISOString(),
    detail: detail.slice(0, 240),
  };
  if (!ok) void logFailure(slot, detail);
}

const logGate = new Map<string, number>();

async function logFailure(source: string, message: string) {
  const now = Date.now();
  if ((logGate.get(source) ?? 0) > now) return;
  logGate.set(source, now + 5 * 60_000);
  try {
    const { getSql } = await import("./db");
    const sql = await getSql();
    await sql`
      insert into app_events (level, source, message)
      values ('error', ${source}, ${message.slice(0, 500)})
    `;
  } catch {
    /* table may not exist during the first boot */
  }
}

export function feedHealth(): FeedHealth {
  return health;
}

function recall<T>(key: string): T | null {
  const hit = CACHE.get(key);
  if (!hit || hit.exp < Date.now()) return null;
  return hit.value as T;
}

function remember<T>(key: string, ttl: number, value: T): T {
  CACHE.set(key, { exp: Date.now() + ttl, value });
  return value;
}

function singleFlight<T>(key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
  const hit = recall<T>(key);
  if (hit) return Promise.resolve(hit);
  const pending = FLIGHT.get(key) as Promise<T> | undefined;
  if (pending) return pending;
  const run = fn()
    .then((value) => {
      FLIGHT.delete(key);
      return remember(key, ttl, value);
    })
    .catch((err) => {
      FLIGHT.delete(key);
      throw err;
    });
  FLIGHT.set(key, run);
  return run;
}

async function getText(url: string, ms = 8000): Promise<string> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(ms),
    headers: { accept: "application/json, text/plain, */*", "user-agent": UA },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).host}`);
  return res.text();
}

async function getJson<T>(url: string, ms = 8000): Promise<T> {
  return JSON.parse(await getText(url, ms)) as T;
}

async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await fn(items[index]!);
    }
  });
  await Promise.all(workers);
  return out;
}

type YahooMeta = {
  symbol?: string;
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  regularMarketVolume?: number;
  regularMarketTime?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  shortName?: string;
};

type Spark = {
  spark?: {
    result?: { symbol: string; response?: { meta?: YahooMeta }[] }[];
    error?: unknown;
  };
};

export type Board = {
  updatedAt: string;
  fxOpen: boolean;
  session: string;
  sessions: string[];
  disclaimer: string;
  health: FeedHealth;
  quotes: Quote[];
};

const DISCLAIMER =
  "Prices are polled public quotes, not a live broker stream and not an order-book feed. Swissquote figures are that firm's published best bid/offer. Yahoo figures are delayed chart prints. Nothing here is a solicitation or a guarantee. Paper orders stay inside this app.";

export async function loadBoard(): Promise<Board> {
  return singleFlight("board", 15_000, buildBoard);
}

async function buildBoard(): Promise<Board> {
  const yahoo = await yahooSpark(INSTRUMENTS.map((item) => item));
  const swissSymbols = INSTRUMENTS.filter((item) => item.swiss);
  const swiss = await swissQuotes(swissSymbols);
  const now = new Date();
  const open = fxMarketOpen(now);
  const quotes = INSTRUMENTS.map((inst) => mergeQuote(inst, yahoo.get(inst.symbol), swiss.get(inst.symbol), now, open));
  const missingFx = quotes.filter((q) => q.quality === "unavailable" && q.class !== "index" && ["major", "minor", "exotic"].includes(q.class));
  if (missingFx.length) {
    const ref = await frankfurterMids();
    if (ref) {
      for (const q of quotes) {
        if (q.quality !== "unavailable") continue;
        const mid = ref.mids[q.symbol];
        if (!(mid > 0)) continue;
        q.mid = mid;
        q.quality = "reference";
        q.source = "Frankfurter ECB reference";
        q.asOf = ref.date;
        q.session = sessionLabel(now);
      }
    }
  }
  return {
    updatedAt: new Date().toISOString(),
    fxOpen: open,
    session: sessionLabel(now),
    sessions: activeSessions(now),
    disclaimer: DISCLAIMER,
    health,
    quotes,
  };
}

function mergeQuote(
  inst: Instrument,
  yahoo: YahooPrint | undefined,
  swiss: SwissPrint | undefined,
  now: Date,
  open: boolean,
): Quote {
  const session = inst.marginClass === "fx" || inst.class === "metal" ? (open ? sessionLabel(now) : "FX closed") : "See exchange hours";
  let bid = swiss?.bid ?? null;
  let ask = swiss?.ask ?? null;
  let mid = swiss && bid != null && ask != null ? (bid + ask) / 2 : yahoo?.price ?? null;
  let quality: QuoteQuality = "unavailable";
  let source = "Unavailable";
  let asOf: string | null = null;
  if (swiss && bid != null && ask != null) {
    quality = "bbo";
    source = "Swissquote public BBO";
    asOf = swiss.asOf;
  } else if (yahoo?.price) {
    quality = "delayed";
    source = "Yahoo Finance";
    asOf = yahoo.asOf;
    bid = null;
    ask = null;
    mid = yahoo.price;
  }
  const spread = bid != null && ask != null ? ask - bid : null;
  let changePct =
    yahoo?.previous && yahoo.price ? ((yahoo.price - yahoo.previous) / yahoo.previous) * 100 : null;
  if (changePct != null && mid && yahoo?.price && Math.abs(yahoo.price - mid) / mid > 0.002) {
    // Day change is from the chart series. Hide it when that series is not this quote (spot vs futures).
    changePct = null;
  }
  const volume = yahoo && yahoo.volume > 0 ? yahoo.volume : null;
  return {
    symbol: inst.symbol,
    display: inst.display,
    name: inst.name,
    class: inst.class,
    bid,
    ask,
    mid,
    spread,
    spreadPips: spread != null ? spread / inst.pip : null,
    changePct: changePct == null || !Number.isFinite(changePct) ? null : changePct,
    high: yahoo?.high ?? null,
    low: yahoo?.low ?? null,
    volume,
    volumePublished: volume != null,
    quality,
    source,
    asOf,
    session,
    chartNote: inst.chartNote,
  };
}

type YahooPrint = { price: number; previous: number | null; high: number | null; low: number | null; volume: number; asOf: string | null };
type SwissPrint = { bid: number; ask: number; asOf: string | null };

async function yahooSpark(list: Instrument[]): Promise<Map<string, YahooPrint>> {
  const started = Date.now();
  const out = new Map<string, YahooPrint>();
  try {
    const chunks: Instrument[][] = [];
    for (let i = 0; i < list.length; i += 12) chunks.push(list.slice(i, i + 12));
    for (const chunk of chunks) {
      const symbols = chunk.map((item) => item.yahoo).join(",");
      const url = `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${encodeURIComponent(symbols)}&range=1d&interval=1d`;
      const payload = await getJson<Spark>(url, 9000);
      const rows = payload.spark?.result ?? [];
      const byYahoo = new Map(rows.map((row) => [row.symbol, row.response?.[0]?.meta]));
      for (const inst of chunk) {
        const meta = byYahoo.get(inst.yahoo);
        const price = num(meta?.regularMarketPrice);
        if (!(price > 0)) continue;
        const time = meta?.regularMarketTime;
        out.set(inst.symbol, {
          price,
          previous: num(meta?.chartPreviousClose) || null,
          high: num(meta?.regularMarketDayHigh) || null,
          low: num(meta?.regularMarketDayLow) || null,
          volume: num(meta?.regularMarketVolume),
          asOf: time ? new Date(time * 1000).toISOString() : null,
        });
      }
    }
    if (out.size < 8) throw new Error(`Yahoo returned ${out.size} quotes`);
    mark("yahoo", true, started, `${out.size} symbols`);
  } catch (err) {
    mark("yahoo", false, started, err instanceof Error ? err.message : "Yahoo failed");
  }
  return out;
}

async function swissQuotes(list: Instrument[]): Promise<Map<string, SwissPrint>> {
  const started = Date.now();
  const out = new Map<string, SwissPrint>();
  try {
    const rows = await pool(list, 6, async (inst) => {
      if (!inst.swiss) return null;
      const url = `https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/${inst.swiss.base}/${inst.swiss.quote}`;
      try {
        const payload = await getJson<SqRow[]>(url, 8000);
        const book = payload?.[0];
        const profiles = book?.spreadProfilePrices ?? [];
        const pick =
          profiles.find((p) => p.spreadProfile === "elite") ??
          profiles.find((p) => p.spreadProfile === "prime") ??
          profiles.find((p) => p.spreadProfile === "premium") ??
          profiles[0];
        if (!pick || !(pick.bid > 0) || !(pick.ask > 0)) return null;
        return {
          symbol: inst.symbol,
          bid: pick.bid,
          ask: pick.ask,
          asOf: book?.ts ? new Date(book.ts).toISOString() : null,
        };
      } catch {
        return null;
      }
    });
    for (const row of rows) {
      if (row) out.set(row.symbol, row);
    }
    if (!out.size) throw new Error("Swissquote returned no quotes");
    mark("swissquote", true, started, `${out.size} bid/ask pairs`);
  } catch (err) {
    mark("swissquote", false, started, err instanceof Error ? err.message : "Swissquote failed");
  }
  return out;
}

type SqRow = { ts?: number; spreadProfilePrices?: { spreadProfile: string; bid: number; ask: number }[] };

async function frankfurterMids(): Promise<{ date: string; mids: Record<string, number> } | null> {
  const started = Date.now();
  try {
    const payload = await getJson<{ date: string; rates: Record<string, number> }>(
      "https://api.frankfurter.app/latest?from=USD",
      8000,
    );
    const rates = payload.rates ?? {};
    const mids: Record<string, number> = {};
    const usd = (ccy: string) => (ccy === "USD" ? 1 : rates[ccy]);
    for (const inst of INSTRUMENTS) {
      if (inst.marginClass !== "fx") continue;
      const b = usd(inst.base);
      const q = usd(inst.quote);
      if (b && q) mids[inst.symbol] = q / b;
    }
    mark("frankfurter", true, started, `ECB ${payload.date}`);
    return { date: `${payload.date}T16:00:00.000Z`, mids };
  } catch (err) {
    mark("frankfurter", false, started, err instanceof Error ? err.message : "Frankfurter failed");
    return null;
  }
}

const RANGE: Record<Interval, { interval: string; range: string; bucket?: number }> = {
  "1m": { interval: "1m", range: "5d" },
  "3m": { interval: "1m", range: "5d", bucket: 180 },
  "5m": { interval: "5m", range: "5d" },
  "15m": { interval: "15m", range: "1mo" },
  "30m": { interval: "30m", range: "1mo" },
  "1h": { interval: "60m", range: "3mo" },
  "2h": { interval: "60m", range: "3mo", bucket: 7200 },
  "4h": { interval: "60m", range: "6mo", bucket: 14400 },
  "1d": { interval: "1d", range: "5y" },
  "1w": { interval: "1wk", range: "10y" },
  "1mo": { interval: "1mo", range: "max" },
};

export type CandlePayload = {
  symbol: string;
  interval: Interval;
  source: string;
  note: string;
  updatedAt: string;
  volumePublished: boolean;
  candles: Candle[];
};

export async function loadCandles(symbol: string, interval: Interval): Promise<CandlePayload> {
  const inst = getInstrument(symbol);
  if (!inst) throw new Error("Unknown market");
  return singleFlight(`c:${inst.symbol}:${interval}`, interval.endsWith("m") || interval.endsWith("h") ? 45_000 : 5 * 60_000, () =>
    fetchCandles(inst, interval),
  );
}

async function fetchCandles(inst: Instrument, interval: Interval): Promise<CandlePayload> {
  const spec = RANGE[interval];
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(inst.yahoo)}?interval=${spec.interval}&range=${spec.range}&includePrePost=false`;
  const payload = await getJson<{
    chart?: {
      result?: {
        timestamp?: number[];
        indicators?: { quote?: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }[] };
      }[];
      error?: { description?: string } | null;
    };
  }>(url, 10000);
  const result = payload.chart?.result?.[0];
  if (!result?.timestamp?.length) {
    throw new Error(payload.chart?.error?.description || "No candles from Yahoo Finance");
  }
  const quote = result.indicators?.quote?.[0];
  const candles: Candle[] = [];
  result.timestamp.forEach((time, i) => {
    const open = quote?.open?.[i];
    const high = quote?.high?.[i];
    const low = quote?.low?.[i];
    const close = quote?.close?.[i];
    if (open == null || high == null || low == null || close == null) return;
    if (![open, high, low, close].every((n) => Number.isFinite(n) && n > 0)) return;
    candles.push({
      time,
      open,
      high,
      low,
      close,
      volume: Number(quote?.volume?.[i] ?? 0) || 0,
    });
  });
  const series = spec.bucket ? resample(candles, spec.bucket) : candles;
  if (series.length < 2) throw new Error("Yahoo returned too few candles");
  const volumePublished = series.some((c) => c.volume > 0);
  const note = [
    `OHLC from Yahoo Finance (${inst.yahoo}), polled ${new Date().toISOString()}.`,
    volumePublished ? "Volume is the figure Yahoo published." : "This feed did not publish volume. Volume indicators stay off rather than showing a made-up series.",
    inst.chartNote ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    symbol: inst.symbol,
    interval,
    source: "Yahoo Finance",
    note,
    updatedAt: new Date().toISOString(),
    volumePublished,
    candles: series,
  };
}

function resample(candles: Candle[], seconds: number): Candle[] {
  const buckets = new Map<number, Candle>();
  for (const candle of candles) {
    const time = Math.floor(candle.time / seconds) * seconds;
    const prev = buckets.get(time);
    if (!prev) {
      buckets.set(time, { ...candle, time });
      continue;
    }
    prev.high = Math.max(prev.high, candle.high);
    prev.low = Math.min(prev.low, candle.low);
    prev.close = candle.close;
    prev.volume += candle.volume;
  }
  return [...buckets.values()].sort((a, b) => a.time - b.time);
}

export async function priceOf(symbol: string): Promise<Quote | null> {
  const board = await loadBoard();
  return board.quotes.find((q) => q.symbol === symbol) ?? null;
}

export async function midsOf(): Promise<Record<string, number>> {
  const board = await loadBoard();
  const mids: Record<string, number> = {};
  for (const q of board.quotes) {
    if (q.mid && q.mid > 0) mids[q.symbol] = q.mid;
  }
  return mids;
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export type CalendarEvent = {
  title: string;
  country: string;
  date: string;
  impact: string;
  forecast: string;
  previous: string;
  actual: string;
};

export async function loadCalendar(): Promise<{ source: string; fetchedAt: string; events: CalendarEvent[] }> {
  return singleFlight("calendar", 10 * 60_000, async () => {
    const started = Date.now();
    try {
      const payload = await getJson<Record<string, string>[]>(
        "https://nfs.faireconomy.media/ff_calendar_thisweek.json",
        8000,
      );
      const events = (Array.isArray(payload) ? payload : []).map((row) => ({
        title: String(row.title ?? ""),
        country: String(row.country ?? ""),
        date: String(row.date ?? ""),
        impact: String(row.impact ?? ""),
        forecast: String(row.forecast ?? ""),
        previous: String(row.previous ?? ""),
        actual: String(row.actual ?? ""),
      }));
      mark("calendar", true, started, `${events.length} events`);
      return {
        source:
          "Fair Economy Media weekly JSON (Forex Factory calendar). Actuals appear only when that file includes them. Not an official statistics-office feed.",
        fetchedAt: new Date().toISOString(),
        events,
      };
    } catch (err) {
      mark("calendar", false, started, err instanceof Error ? err.message : "Calendar failed");
      throw new Error("Economic calendar is unavailable right now");
    }
  });
}

export type NewsItem = {
  title: string;
  link: string;
  publishedAt: string;
  source: string;
  topic: "macro" | "gold" | "silver" | "forex" | "central-bank";
};

export async function loadNews(): Promise<{ fetchedAt: string; items: NewsItem[] }> {
  return singleFlight("news", 10 * 60_000, async () => {
    const started = Date.now();
    const feeds: { url: string; source: string; topic: NewsItem["topic"] }[] = [
      { url: "https://www.federalreserve.gov/feeds/press_all.xml", source: "Federal Reserve", topic: "central-bank" },
      { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=GC=F&region=US&lang=en-US", source: "Yahoo Finance", topic: "gold" },
      { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=SI=F&region=US&lang=en-US", source: "Yahoo Finance", topic: "silver" },
      { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=EURUSD=X&region=US&lang=en-US", source: "Yahoo Finance", topic: "forex" },
      { url: "https://feeds.bbci.co.uk/news/business/rss.xml", source: "BBC Business", topic: "macro" },
    ];
    const batches = await Promise.all(
      feeds.map(async (feed) => {
        try {
          const xml = await getText(feed.url, 8000);
          return parseRss(xml, feed.source, feed.topic).slice(0, 8);
        } catch {
          return [] as NewsItem[];
        }
      }),
    );
    const items = batches.flat().sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    if (!items.length) {
      mark("news", false, started, "All news feeds failed");
      throw new Error("News feeds are unavailable right now");
    }
    mark("news", true, started, `${items.length} headlines`);
    return { fetchedAt: new Date().toISOString(), items };
  });
}

function parseRss(xml: string, source: string, topic: NewsItem["topic"]): NewsItem[] {
  const chunks = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];
  return chunks
    .map((chunk) => {
      const title = decodeXml(strip(tag(chunk, "title")));
      const link = decodeXml(strip(tag(chunk, "link")));
      const publishedAt = strip(tag(chunk, "pubDate")) || new Date().toISOString();
      const parsed = Date.parse(publishedAt);
      return {
        title,
        link,
        publishedAt: Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString(),
        source,
        topic,
      };
    })
    .filter((item) => item.title && item.link.startsWith("http"));
}

function tag(chunk: string, name: string): string {
  const match = chunk.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return match?.[1] ?? "";
}

function strip(value: string): string {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "").trim();
}

function decodeXml(value: string): string {
  return value
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, '"')
    .replace(/&#39;/g, "'");
}
