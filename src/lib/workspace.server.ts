import { getSql } from "@/lib/db";
import { iso, num } from "@/lib/format";
import { getInstrument, pnlUsd, type Quote } from "@/lib/instruments";
import { loadBoard } from "@/lib/market-data.server";
import { WIDGETS } from "@/lib/widgets";

const ALLOWED = new Set<string>(WIDGETS.map((item) => item.id));

type ListRow = { id: number; name: string; sort: number };
type ItemRow = { watchlist_id: number; symbol: string; sort: number };

let schemaReady: Promise<void> | null = null;

function ensureSchema() {
  schemaReady ??= (async () => {
    const sql = await getSql();
    await sql.query(`
      create table if not exists watchlists (
        id serial primary key,
        user_id text not null,
        name text not null,
        sort integer not null default 0,
        created_at timestamptz not null default now()
      )
    `);
    await sql.query(`create index if not exists watchlists_user_idx on watchlists (user_id, sort)`);
    await sql.query(`
      create table if not exists watchlist_items (
        watchlist_id integer not null references watchlists (id) on delete cascade,
        user_id text not null,
        symbol text not null,
        sort integer not null default 0,
        primary key (watchlist_id, symbol)
      )
    `);
    await sql.query(`
      create table if not exists price_alerts (
        id serial primary key,
        user_id text not null,
        symbol text not null,
        price numeric not null,
        direction text not null,
        paused boolean not null default false,
        fired_at timestamptz,
        created_at timestamptz not null default now()
      )
    `);
    await sql.query(`create index if not exists price_alerts_user_idx on price_alerts (user_id, created_at desc)`);
    await sql.query(`
      create table if not exists manual_holdings (
        id serial primary key,
        user_id text not null,
        symbol text not null,
        quantity numeric not null,
        entry_price numeric not null,
        note text not null default '',
        created_at timestamptz not null default now()
      )
    `);
    await sql.query(`
      create table if not exists ideas (
        id serial primary key,
        user_id text not null,
        symbol text not null,
        title text not null,
        body text not null default '',
        created_at timestamptz not null default now()
      )
    `);
    await sql.query(`alter table preferences add column if not exists widgets text not null default ''`);
    await sql.query(`
      create table if not exists desks (
        id serial primary key,
        user_id text not null,
        name text not null,
        widgets text not null default '',
        sort integer not null default 0,
        created_at timestamptz not null default now()
      )
    `);
    await sql.query(`create index if not exists desks_user_idx on desks (user_id, sort)`);
    await sql.query(`
      create table if not exists chart_templates (
        id serial primary key,
        user_id text not null,
        name text not null,
        payload text not null,
        created_at timestamptz not null default now()
      )
    `);
    await sql.query(`
      create table if not exists recent_markets (
        user_id text not null,
        symbol text not null,
        seen_at timestamptz not null default now(),
        primary key (user_id, symbol)
      )
    `);
    await sql.query(`alter table price_alerts add column if not exists kind text not null default 'price'`);
    await sql.query(`alter table price_alerts add column if not exists change_pct numeric`);
    await sql.query(`alter table price_alerts add column if not exists expires_at timestamptz`);
  })().catch((err) => {
    schemaReady = null;
    throw err;
  });
  return schemaReady;
}

async function requireUser(userId: string) {
  await ensureSchema();
  const { ensureAccount } = await import("./engine.server");
  const profile = await ensureAccount(userId);
  if (profile.status === "suspended") throw new Error("This account is suspended");
}

async function ensurePrimary(userId: string) {
  const sql = await getSql();
  const existing = await sql<{ id: number }>`select id from watchlists where user_id = ${userId} limit 1`;
  if (existing.length) return;
  const created = await sql<{ id: number }>`
    insert into watchlists (user_id, name, sort) values (${userId}, 'Primary', 0) returning id
  `;
  const id = created[0]?.id;
  if (!id) return;
  const favs = await sql<{ symbol: string }>`select symbol from favorites where user_id = ${userId}`;
  let sort = 0;
  for (const row of favs) {
    if (!getInstrument(row.symbol)) continue;
    await sql`
      insert into watchlist_items (watchlist_id, user_id, symbol, sort)
      values (${id}, ${userId}, ${row.symbol}, ${sort})
      on conflict do nothing
    `;
    sort += 1;
  }
}

function mids(quotes: Quote[]) {
  const map: Record<string, number> = {};
  for (const row of quotes) if (row.mid != null) map[row.symbol] = row.mid;
  return map;
}

async function sweepAlerts(userId: string, quotes: Quote[]) {
  const sql = await getSql();
  const open = await sql<{
    id: number;
    symbol: string;
    price: string;
    direction: string;
    kind: string | null;
    change_pct: string | null;
    expires_at: unknown;
  }>`
    select id, symbol, price::text, direction, kind, change_pct::text, expires_at
    from price_alerts
    where user_id = ${userId} and paused = false and fired_at is null
  `;
  const now = Date.now();
  for (const row of open) {
    if (row.expires_at && new Date(iso(row.expires_at)).getTime() < now) continue;
    const quote = quotes.find((item) => item.symbol === row.symbol);
    const kind = row.kind === "change" ? "change" : "price";
    let hit = false;
    let detail = "";
    if (kind === "change") {
      if (quote?.changePct == null || row.change_pct == null) continue;
      const level = num(row.change_pct);
      hit = row.direction === "above" ? quote.changePct >= level : quote.changePct <= level;
      detail = `Day change ${quote.changePct.toFixed(2)}% is ${row.direction} ${level}%.`;
    } else {
      if (quote?.mid == null) continue;
      const level = num(row.price);
      hit = row.direction === "above" ? quote.mid >= level : quote.mid <= level;
      detail = `Published mid ${quote.mid} is ${row.direction} ${level}.`;
    }
    if (!hit) continue;
    await sql`update price_alerts set fired_at = now() where id = ${row.id} and user_id = ${userId} and fired_at is null`;
    const name = getInstrument(row.symbol)?.display ?? row.symbol;
    await sql`
      insert into notifications (user_id, kind, title, body)
      values (${userId}, 'alert', ${`${name} alert`}, ${`${detail} This is not a broker alert.`})
    `;
  }
}

export async function workspace(userId: string) {
  await ensureSchema();
  await requireUser(userId);
  await ensurePrimary(userId);
  const board = await loadBoard();
  await sweepAlerts(userId, board.quotes);
  const sql = await getSql();
  const lists = await sql<ListRow>`select id, name, sort from watchlists where user_id = ${userId} order by sort, id`;
  const items = await sql<ItemRow>`
    select watchlist_id, symbol, sort from watchlist_items where user_id = ${userId} order by sort, symbol
  `;
  const alerts = await sql<{
    id: number;
    symbol: string;
    price: string;
    direction: string;
    paused: boolean;
    fired_at: unknown;
    kind: string | null;
    change_pct: string | null;
    expires_at: unknown;
  }>`
    select id, symbol, price::text, direction, paused, fired_at, kind, change_pct::text, expires_at
    from price_alerts where user_id = ${userId} order by fired_at nulls first, id desc
  `;
  const holdings = await sql<{
    id: number;
    symbol: string;
    quantity: string;
    entry_price: string;
    note: string;
  }>`
    select id, symbol, quantity::text, entry_price::text, note
    from manual_holdings where user_id = ${userId} order by id desc
  `;
  const ideas = await sql<{ id: number; symbol: string; title: string; body: string; created_at: unknown }>`
    select id, symbol, title, body, created_at from ideas where user_id = ${userId} order by id desc limit 50
  `;
  const prefs = await sql<{ widgets: string }>`select widgets from preferences where user_id = ${userId}`;
  const saved = (prefs[0]?.widgets ?? "").split(",").map((item) => item.trim()).filter((item) => ALLOWED.has(item));
  const widgets = saved.length ? [...new Set(saved)] : WIDGETS.map((item) => item.id);
  await sql`
    insert into desks (user_id, name, widgets, sort)
    select ${userId}, 'Main', ${widgets.join(",")}, 0
    where not exists (select 1 from desks where user_id = ${userId})
  `;
  const deskRows = await sql<{ id: number; name: string; widgets: string }>`
    select id, name, widgets from desks where user_id = ${userId} order by sort, id
  `;
  const recent = await sql<{ symbol: string; seen_at: unknown }>`
    select symbol, seen_at from recent_markets where user_id = ${userId} order by seen_at desc limit 8
  `;
  const templates = await sql<{ id: number; name: string; payload: string; created_at: unknown }>`
    select id, name, payload, created_at from chart_templates where user_id = ${userId} order by id desc limit 12
  `;
  const marks = mids(board.quotes);
  return {
    lists: lists.map((list) => ({
      id: list.id,
      name: list.name,
      symbols: items.filter((item) => item.watchlist_id === list.id).map((item) => item.symbol),
    })),
    alerts: alerts.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      display: getInstrument(row.symbol)?.display ?? row.symbol,
      price: num(row.price),
      direction: row.direction,
      paused: Boolean(row.paused),
      firedAt: row.fired_at ? iso(row.fired_at) : null,
      kind: row.kind === "change" ? "change" : "price",
      changePct: row.change_pct == null ? null : num(row.change_pct),
      expiresAt: row.expires_at ? iso(row.expires_at) : null,
    })),
    holdings: holdings.map((row) => {
      const inst = getInstrument(row.symbol);
      const mark = marks[row.symbol] ?? null;
      const quantity = num(row.quantity);
      const entry = num(row.entry_price);
      const pnl = inst && mark != null ? pnlUsd(inst, "buy", entry, mark, quantity, marks) : null;
      return {
        id: row.id,
        symbol: row.symbol,
        display: inst?.display ?? row.symbol,
        quantity,
        entry,
        mark,
        pnl,
        note: row.note,
      };
    }),
    ideas: ideas.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      display: getInstrument(row.symbol)?.display ?? row.symbol,
      title: row.title,
      body: row.body,
      createdAt: iso(row.created_at),
    })),
    widgets,
    desks: deskRows.map((row) => ({
      id: row.id,
      name: row.name,
      widgets: row.widgets.split(",").map((item) => item.trim()).filter((item) => ALLOWED.has(item)),
    })),
    recent: recent.map((row) => ({
      symbol: row.symbol,
      display: getInstrument(row.symbol)?.display ?? row.symbol,
      seenAt: iso(row.seen_at),
    })),
    templates: templates.map((row) => ({
      id: row.id,
      name: row.name,
      payload: row.payload,
      createdAt: iso(row.created_at),
    })),
    quotes: board.quotes,
  };
}

async function ownedList(userId: string, id: number) {
  const sql = await getSql();
  const rows = await sql<{ id: number }>`select id from watchlists where id = ${id} and user_id = ${userId}`;
  if (!rows.length) throw new Error("That list is not on this account");
}

export async function createWatchlist(userId: string, name: string) {
  await requireUser(userId);
  const clean = name.trim().slice(0, 40);
  if (clean.length < 2) throw new Error("Name the list");
  const sql = await getSql();
  const count = await sql<{ n: string }>`select count(*)::text as n from watchlists where user_id = ${userId}`;
  if (num(count[0]?.n) >= 12) throw new Error("Twelve lists is the limit");
  await sql`insert into watchlists (user_id, name, sort) values (${userId}, ${clean}, ${num(count[0]?.n)})`;
}

export async function renameWatchlist(userId: string, id: number, name: string) {
  await requireUser(userId);
  const clean = name.trim().slice(0, 40);
  if (clean.length < 2) throw new Error("Name the list");
  const sql = await getSql();
  const rows = await sql`update watchlists set name = ${clean} where id = ${id} and user_id = ${userId} returning id`;
  if (!rows.length) throw new Error("That list is not on this account");
}

export async function deleteWatchlist(userId: string, id: number) {
  await requireUser(userId);
  const sql = await getSql();
  const rows = await sql`delete from watchlists where id = ${id} and user_id = ${userId} returning id`;
  if (!rows.length) throw new Error("That list is not on this account");
}

export async function addWatchSymbol(userId: string, id: number, symbol: string) {
  await requireUser(userId);
  const inst = getInstrument(symbol);
  if (!inst) throw new Error("Unknown market");
  await ownedList(userId, id);
  const sql = await getSql();
  const count = await sql<{ n: string }>`select count(*)::text as n from watchlist_items where watchlist_id = ${id}`;
  await sql`
    insert into watchlist_items (watchlist_id, user_id, symbol, sort)
    values (${id}, ${userId}, ${inst.symbol}, ${num(count[0]?.n)})
    on conflict (watchlist_id, symbol) do nothing
  `;
}

export async function removeWatchSymbol(userId: string, id: number, symbol: string) {
  await requireUser(userId);
  const sql = await getSql();
  await sql`delete from watchlist_items where watchlist_id = ${id} and user_id = ${userId} and symbol = ${symbol}`;
}

export async function moveWatchSymbol(userId: string, id: number, symbol: string, direction: "up" | "down") {
  await requireUser(userId);
  await ownedList(userId, id);
  const sql = await getSql();
  const rows = await sql<{ symbol: string }>`
    select symbol from watchlist_items where watchlist_id = ${id} and user_id = ${userId} order by sort, symbol
  `;
  const index = rows.findIndex((row) => row.symbol === symbol);
  const swap = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swap < 0 || swap >= rows.length) return;
  const order = rows.map((row) => row.symbol);
  const next = order[swap];
  order[swap] = order[index]!;
  order[index] = next!;
  for (let i = 0; i < order.length; i += 1) {
    await sql`update watchlist_items set sort = ${i} where watchlist_id = ${id} and symbol = ${order[i]}`;
  }
}

export async function createAlert(
  userId: string,
  symbol: string,
  price: number,
  direction: "above" | "below",
  extra?: { kind?: "price" | "change"; changePct?: number; hours?: number },
) {
  await requireUser(userId);
  const inst = getInstrument(symbol);
  if (!inst) throw new Error("Unknown market");
  const kind = extra?.kind === "change" ? "change" : "price";
  if (kind === "price" && (!(price > 0) || price > 1e9)) throw new Error("Enter a price above zero");
  const changePct = extra?.changePct;
  if (kind === "change" && (changePct == null || !Number.isFinite(changePct) || Math.abs(changePct) > 50)) {
    throw new Error("Enter a day-change between -50 and 50 percent");
  }
  const hours = extra?.hours;
  const expires = hours && hours > 0 && hours <= 24 * 90 ? new Date(Date.now() + hours * 3600_000).toISOString() : null;
  const sql = await getSql();
  const count = await sql<{ n: string }>`select count(*)::text as n from price_alerts where user_id = ${userId} and fired_at is null`;
  if (num(count[0]?.n) >= 30) throw new Error("Thirty open alerts is the limit");
  await sql`
    insert into price_alerts (user_id, symbol, price, direction, kind, change_pct, expires_at)
    values (${userId}, ${inst.symbol}, ${kind === "change" ? 0 : price}, ${direction}, ${kind}, ${kind === "change" ? changePct : null}, ${expires})
  `;
}

export async function setAlertPaused(userId: string, id: number, paused: boolean) {
  await requireUser(userId);
  const sql = await getSql();
  const rows = await sql`
    update price_alerts set paused = ${paused}
    where id = ${id} and user_id = ${userId} and fired_at is null
    returning id
  `;
  if (!rows.length) throw new Error("That alert is not open on this account");
}

export async function deleteAlert(userId: string, id: number) {
  await requireUser(userId);
  const sql = await getSql();
  await sql`delete from price_alerts where id = ${id} and user_id = ${userId}`;
}

export async function addHolding(userId: string, symbol: string, quantity: number, entry: number, note: string) {
  await requireUser(userId);
  const inst = getInstrument(symbol);
  if (!inst) throw new Error("Unknown market");
  if (!(quantity > 0) || quantity > 1e12) throw new Error("Quantity must be above zero");
  if (!(entry > 0) || entry > 1e9) throw new Error("Entry price must be above zero");
  const sql = await getSql();
  await sql`
    insert into manual_holdings (user_id, symbol, quantity, entry_price, note)
    values (${userId}, ${inst.symbol}, ${quantity}, ${entry}, ${note.trim().slice(0, 240)})
  `;
}

export async function deleteHolding(userId: string, id: number) {
  await requireUser(userId);
  const sql = await getSql();
  await sql`delete from manual_holdings where id = ${id} and user_id = ${userId}`;
}

export async function addIdea(userId: string, symbol: string, title: string, body: string) {
  await requireUser(userId);
  const inst = getInstrument(symbol);
  if (!inst) throw new Error("Unknown market");
  const clean = title.trim().slice(0, 80);
  if (clean.length < 2) throw new Error("Give the note a title");
  const sql = await getSql();
  await sql`
    insert into ideas (user_id, symbol, title, body)
    values (${userId}, ${inst.symbol}, ${clean}, ${body.trim().slice(0, 2000)})
  `;
}

export async function deleteIdea(userId: string, id: number) {
  await requireUser(userId);
  const sql = await getSql();
  await sql`delete from ideas where id = ${id} and user_id = ${userId}`;
}

export async function saveWidgets(userId: string, ids: string[], deskId?: number) {
  await requireUser(userId);
  const clean = [...new Set(ids.filter((id) => ALLOWED.has(id)))];
  if (!clean.length) throw new Error("Keep at least one section");
  const joined = clean.join(",");
  const sql = await getSql();
  await sql`
    insert into preferences (user_id, widgets) values (${userId}, ${joined})
    on conflict (user_id) do update set widgets = ${joined}, updated_at = now()
  `;
  if (deskId) {
    const rows = await sql`update desks set widgets = ${joined} where id = ${deskId} and user_id = ${userId} returning id`;
    if (!rows.length) throw new Error("That workspace is not on this account");
  }
}

export async function createDesk(userId: string, name: string) {
  await requireUser(userId);
  const clean = name.trim().slice(0, 40);
  if (clean.length < 2) throw new Error("Name the workspace");
  const sql = await getSql();
  const count = await sql<{ n: string }>`select count(*)::text as n from desks where user_id = ${userId}`;
  if (num(count[0]?.n) >= 6) throw new Error("Six workspaces is the limit");
  await sql`
    insert into desks (user_id, name, widgets, sort)
    values (${userId}, ${clean}, ${WIDGETS.map((item) => item.id).join(",")}, ${num(count[0]?.n)})
  `;
}

export async function renameDesk(userId: string, id: number, name: string) {
  await requireUser(userId);
  const clean = name.trim().slice(0, 40);
  if (clean.length < 2) throw new Error("Name the workspace");
  const sql = await getSql();
  const rows = await sql`update desks set name = ${clean} where id = ${id} and user_id = ${userId} returning id`;
  if (!rows.length) throw new Error("That workspace is not on this account");
}

export async function deleteDesk(userId: string, id: number) {
  await requireUser(userId);
  const sql = await getSql();
  const count = await sql<{ n: string }>`select count(*)::text as n from desks where user_id = ${userId}`;
  if (num(count[0]?.n) <= 1) throw new Error("Keep at least one workspace");
  const rows = await sql`delete from desks where id = ${id} and user_id = ${userId} returning id`;
  if (!rows.length) throw new Error("That workspace is not on this account");
}

export async function listRecent(userId: string) {
  await requireUser(userId);
  const sql = await getSql();
  const recent = await sql<{ symbol: string; seen_at: unknown }>`
    select symbol, seen_at from recent_markets where user_id = ${userId} order by seen_at desc limit 8
  `;
  return recent.map((row) => ({
    symbol: row.symbol,
    display: getInstrument(row.symbol)?.display ?? row.symbol,
    seenAt: iso(row.seen_at),
  }));
}

export async function touchRecent(userId: string, symbol: string) {
  await requireUser(userId);
  const inst = getInstrument(symbol);
  if (!inst) return;
  const sql = await getSql();
  await sql`
    insert into recent_markets (user_id, symbol, seen_at) values (${userId}, ${inst.symbol}, now())
    on conflict (user_id, symbol) do update set seen_at = now()
  `;
}

export async function saveChartTemplate(userId: string, name: string, payload: string) {
  await requireUser(userId);
  const clean = name.trim().slice(0, 40);
  if (clean.length < 2) throw new Error("Name the template");
  const body = payload.slice(0, 4000);
  if (!body.startsWith("{")) throw new Error("The template could not be read");
  const sql = await getSql();
  const count = await sql<{ n: string }>`select count(*)::text as n from chart_templates where user_id = ${userId}`;
  if (num(count[0]?.n) >= 12) throw new Error("Twelve templates is the limit");
  await sql`insert into chart_templates (user_id, name, payload) values (${userId}, ${clean}, ${body})`;
}

export async function deleteChartTemplate(userId: string, id: number) {
  await requireUser(userId);
  const sql = await getSql();
  await sql`delete from chart_templates where id = ${id} and user_id = ${userId}`;
}

export async function scanIndicators(symbols: string[]) {
  const unique = [...new Set(symbols.map((symbol) => symbol.toUpperCase()))].filter((symbol) => getInstrument(symbol)).slice(0, 8);
  if (!unique.length) throw new Error("Choose at least one known market");
  const { loadCandles } = await import("./market-data.server");
  const { rsi, sma, macd, lastFinite } = await import("./indicators");
  const rows = [];
  for (const symbol of unique) {
    const frame = await loadCandles(symbol, "1d");
    const closes = frame.candles.map((candle) => candle.close);
    const macdHist = lastFinite(macd(closes).hist);
    const fast = lastFinite(sma(closes, 20));
    const slow = lastFinite(sma(closes, 50));
    rows.push({
      symbol,
      display: getInstrument(symbol)?.display ?? symbol,
      bars: frame.candles.length,
      rsi: lastFinite(rsi(closes, 14)),
      sma20: fast,
      sma50: slow,
      smaState: fast == null || slow == null ? null : fast >= slow ? "SMA 20 above SMA 50" : "SMA 20 below SMA 50",
      macdHist,
      note: frame.note,
    });
  }
  return { interval: "1d" as const, scanned: rows.length, rows };
}

