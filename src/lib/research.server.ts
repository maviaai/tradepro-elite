import { simulate, type SimParams } from "@/lib/backtest";
import { getSql } from "@/lib/db";
import { atr, lastFinite, macd, rsi, sma, swingLevels } from "@/lib/indicators";
import { getInstrument, INTERVALS, type Interval } from "@/lib/instruments";
import { loadBoard, loadCalendar, loadCandles, loadNews } from "@/lib/market-data.server";

const FRAMES: Interval[] = ["15m", "1h", "4h", "1d", "1w"];

let schemaReady: Promise<void> | null = null;

export function ensureResearchSchema() {
  return ensureSchema();
}

function ensureSchema() {
  schemaReady ??= (async () => {
    const sql = await getSql();
    await sql.query(`
      create table if not exists strategies (
        id serial primary key,
        user_id text not null,
        name text not null,
        symbol text not null,
        interval text not null,
        rule text not null,
        params text not null,
        created_at timestamptz not null default now()
      )
    `);
    await sql.query(`create index if not exists strategies_user_idx on strategies (user_id, created_at desc)`);
  })().catch((err) => {
    schemaReady = null;
    throw err;
  });
  return schemaReady;
}

async function frameRead(symbol: string, interval: Interval) {
  const frame = await loadCandles(symbol, interval);
  const closes = frame.candles.map((candle) => candle.close);
  const swings = swingLevels(frame.candles);
  const fast = lastFinite(sma(closes, 20));
  const slow = lastFinite(sma(closes, 50));
  const close = closes.at(-1) ?? null;
  const atrValue = lastFinite(atr(frame.candles, 14));
  return {
    interval,
    bars: frame.candles.length,
    close,
    rsi: lastFinite(rsi(closes, 14)),
    macdHist: lastFinite(macd(closes).hist),
    smaState: fast == null || slow == null ? null : fast >= slow ? "SMA 20 above SMA 50" : "SMA 20 below SMA 50",
    atr: atrValue,
    atrPct: atrValue != null && close ? (atrValue / close) * 100 : null,
    support: swings.support[0] ?? null,
    resistance: swings.resistance[0] ?? null,
    note: frame.note,
  };
}

export async function multiTimeframe(symbol: string) {
  const inst = getInstrument(symbol);
  if (!inst) throw new Error("Unknown market");
  const frames = [];
  for (const interval of FRAMES) {
    if (!INTERVALS.includes(interval)) continue;
    frames.push(await frameRead(inst.symbol, interval));
  }
  return {
    symbol: inst.symbol,
    display: inst.display,
    frames,
    caution: "Each row is calculated from that timeframe's published candles. A higher timeframe is not a prediction of the lower one.",
  };
}

export async function runBacktest(input: { symbol: string; interval: Interval; rule: "sma-cross" | "rsi"; params: SimParams }) {
  const inst = getInstrument(input.symbol);
  if (!inst) throw new Error("Unknown market");
  if (!INTERVALS.includes(input.interval)) throw new Error("Unknown timeframe");
  const frame = await loadCandles(inst.symbol, input.interval);
  const bars = frame.candles.map((candle) => ({ time: candle.time, close: candle.close })).filter((bar) => bar.close > 0);
  const result = simulate(bars, input.rule, input.params);
  return {
    symbol: inst.symbol,
    display: inst.display,
    interval: input.interval,
    bars: bars.length,
    note: frame.note,
    disclaimer: "Historical simulation. Fills are assumed at the bar close. The cost is a flat round trip in basis points, not a live spread. This is not a forecast.",
    ...result,
  };
}

export async function saveStrategy(userId: string, input: { name: string; symbol: string; interval: string; rule: string; params: string }) {
  const { ensureAccount } = await import("./engine.server");
  const profile = await ensureAccount(userId);
  if (profile.status === "suspended") throw new Error("This account is suspended");
  await ensureSchema();
  const inst = getInstrument(input.symbol);
  if (!inst) throw new Error("Unknown market");
  const name = input.name.trim().slice(0, 40);
  if (name.length < 2) throw new Error("Name the strategy");
  const sql = await getSql();
  const count = await sql<{ n: string }>`select count(*)::text as n from strategies where user_id = ${userId}`;
  const n = Number(count[0]?.n ?? 0);
  if (n >= 20) throw new Error("Twenty saved strategies is the limit");
  await sql`
    insert into strategies (user_id, name, symbol, interval, rule, params)
    values (${userId}, ${name}, ${inst.symbol}, ${input.interval}, ${input.rule}, ${input.params.slice(0, 500)})
  `;
}

export async function listStrategies(userId: string) {
  await ensureSchema();
  const sql = await getSql();
  const rows = await sql<{ id: number; name: string; symbol: string; interval: string; rule: string; created_at: unknown }>`
    select id, name, symbol, interval, rule, created_at from strategies
    where user_id = ${userId} order by id desc limit 20
  `;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    symbol: row.symbol,
    display: getInstrument(row.symbol)?.display ?? row.symbol,
    interval: row.interval,
    rule: row.rule,
    createdAt: new Date(String(row.created_at)).toISOString(),
  }));
}

export async function deleteStrategy(userId: string, id: number) {
  await ensureSchema();
  const sql = await getSql();
  await sql`delete from strategies where id = ${id} and user_id = ${userId}`;
}

export async function researchReport(symbol: string) {
  const inst = getInstrument(symbol);
  if (!inst) throw new Error("Unknown market");
  const [quote, daily, calendar, news] = await Promise.all([
    loadBoard().then((board) => board.quotes.find((row) => row.symbol === inst.symbol) ?? null),
    frameRead(inst.symbol, "1d"),
    loadCalendar().catch(() => null),
    loadNews().catch(() => null),
  ]);
  const needle = `${inst.base} ${inst.quote} ${inst.name}`.toLowerCase();
  const events = (calendar?.events ?? [])
    .filter((event) => {
      const blob = `${event.country} ${event.title}`.toLowerCase();
      if (inst.class === "metal") return /gold|xau|usd/.test(blob);
      if (inst.class === "crypto") return /crypto|bitcoin|fed|usd/.test(blob);
      return blob.includes(inst.base.toLowerCase()) || blob.includes(inst.quote.toLowerCase());
    })
    .slice(0, 6);
  const topic = inst.class === "metal" ? "gold" : inst.class === "crypto" ? "macro" : inst.marginClass === "fx" ? "forex" : "macro";
  const headlines = (news?.items ?? []).filter((item) => item.topic === topic || item.title.toLowerCase().includes(needle.slice(0, 3))).slice(0, 5);
  return {
    generatedAt: new Date().toISOString(),
    symbol: inst.symbol,
    display: inst.display,
    name: inst.name,
    quote: quote
      ? { mid: quote.mid, changePct: quote.changePct, quality: quote.quality, source: quote.source, asOf: quote.asOf, session: quote.session }
      : null,
    daily,
    events,
    calendarSource: calendar?.source ?? "Calendar unavailable",
    headlines: headlines.map((item) => ({ title: item.title, link: item.link, source: item.source, publishedAt: item.publishedAt })),
    interpretation:
      "Indicator lines below are calculations on the daily candles. They are not a recommendation to buy or sell, and they are not a forecast.",
  };
}
