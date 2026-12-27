import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { getSql } from "@/lib/db";
import { iso, num } from "@/lib/format";
import { countryError, phoneError, usernameError } from "@/lib/identity";
import { totpMatches, totpUri, randomBase32 } from "@/lib/totp.server";
import {
  INSTRUMENTS,
  PAPER_SEED_USD,
  getInstrument,
  notionalUsd,
  pnlUsd,
  type Instrument,
  type Quote,
} from "@/lib/instruments";
import { loadBoard, midsOf, priceOf } from "@/lib/market-data.server";

export type Side = "buy" | "sell";
export type OrderType = "market" | "limit" | "stop";

export type OrderInput = {
  symbol: string;
  side: Side;
  orderType: OrderType;
  quantity: number;
  price?: number;
  stopLoss?: number;
  takeProfit?: number;
  leverage?: number;
  confirmed?: boolean;
};

type Profile = {
  userId: string;
  displayName: string;
  username: string;
  phone: string;
  country: string;
  avatar: string;
  role: "user" | "admin";
  status: "active" | "suspended";
  email: string;
  emailVerified: boolean;
  createdAt: string;
  termsAccepted: boolean;
  totpEnabled: boolean;
  mfaFresh: boolean;
};

const attempts = new Map<string, { n: number; at: number }>();

function limited(key: string, max: number): boolean {
  const now = Date.now();
  const row = attempts.get(key);
  if (!row || now - row.at > 10 * 60_000) {
    attempts.set(key, { n: 1, at: now });
    return false;
  }
  row.n += 1;
  return row.n > max;
}

function hashCode(email: string, purpose: string, code: string): string {
  return createHash("sha256").update(`${purpose}:${email.toLowerCase()}:${code}`).digest("hex");
}

function codesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function round8(n: number): number {
  return Math.round(n * 1e8) / 1e8;
}

export async function marketFlags(): Promise<Record<string, boolean>> {
  const sql = await getSql();
  const rows = await sql<{ symbol: string; enabled: boolean }>`select symbol, enabled from market_settings`;
  const flags: Record<string, boolean> = {};
  for (const inst of INSTRUMENTS) flags[inst.symbol] = true;
  for (const row of rows) flags[row.symbol] = Boolean(row.enabled);
  return flags;
}

export async function setMarketEnabled(symbol: string, enabled: boolean): Promise<void> {
  const inst = getInstrument(symbol);
  if (!inst) throw new Error("Unknown market");
  const sql = await getSql();
  await sql`
    insert into market_settings (symbol, enabled) values (${inst.symbol}, ${enabled})
    on conflict (symbol) do update set enabled = ${enabled}
  `;
}

export async function ensureAccount(userId: string): Promise<Profile> {
  const sql = await getSql();
  const users = await sql<{ name: string; email: string; emailVerified: boolean }>`
    select name, email, "emailVerified" from "user" where id = ${userId} limit 1
  `;
  const name = users[0]?.name?.trim() || "Trader";
  const email = users[0]?.email ?? "";
  const emailVerified = Boolean(users[0]?.emailVerified);

  await sql`
    insert into profiles (user_id, display_name, role)
    select ${userId}, ${name},
      case when exists (select 1 from profiles where role = 'admin') then 'user' else 'admin' end
    where not exists (select 1 from profiles where user_id = ${userId})
  `;
  await sql`
    update profiles set display_name = ${name}, updated_at = now()
    where user_id = ${userId} and display_name = ''
  `;
  await sql`
    insert into wallets (user_id, asset, available, locked)
    select ${userId}, 'USD', ${PAPER_SEED_USD}, 0
    where not exists (select 1 from ledger where user_id = ${userId} and kind = 'seed-usd')
    on conflict (user_id, asset) do nothing
  `;
  await sql`
    insert into ledger (user_id, asset, kind, amount, status, note, simulated)
    select ${userId}, 'USD', 'seed-usd', ${PAPER_SEED_USD}, 'completed',
      'Opening paper balance — virtual USD, not a bank deposit', true
    where not exists (select 1 from ledger where user_id = ${userId} and kind = 'seed-usd')
  `;
  await sql`
    insert into preferences (user_id, peak_equity)
    values (${userId}, ${PAPER_SEED_USD})
    on conflict (user_id) do nothing
  `;
  await sql`update profiles set seeded = true where user_id = ${userId} and seeded = false`;

  const rows = await sql<{
    display_name: string;
    username: string | null;
    phone: string;
    country: string;
    avatar: string;
    role: "user" | "admin";
    status: "active" | "suspended";
    created_at: unknown;
    terms_accepted_at: unknown;
    totp_enabled: boolean;
    mfa_until: unknown;
  }>`
    select display_name, username, phone, country, avatar, role, status, created_at,
           terms_accepted_at, totp_enabled, mfa_until
    from profiles where user_id = ${userId}
  `;
  const row = rows[0];
  if (!row) throw new Error("Could not open your paper account");
  const totpEnabled = Boolean(row.totp_enabled);
  const until = row.mfa_until ? new Date(iso(row.mfa_until)).getTime() : 0;
  return {
    userId,
    displayName: row.display_name || name,
    username: row.username ?? "",
    phone: row.phone ?? "",
    country: row.country ?? "",
    avatar: row.avatar ?? "",
    role: row.role,
    status: row.status,
    email,
    emailVerified,
    createdAt: iso(row.created_at),
    termsAccepted: Boolean(row.terms_accepted_at),
    totpEnabled,
    mfaFresh: !totpEnabled || until > Date.now(),
  };
}

async function assertActive(userId: string): Promise<Profile> {
  const profile = await ensureAccount(userId);
  if (profile.status === "suspended") throw new Error("This account is suspended");
  return profile;
}

async function assertAdmin(userId: string): Promise<Profile> {
  const profile = await ensureAccount(userId);
  if (profile.role !== "admin") throw new Error("Forbidden");
  if (profile.status === "suspended") throw new Error("This account is suspended");
  return profile;
}

type PosRow = {
  id: number;
  symbol: string;
  side: Side;
  quantity: string;
  entry_price: string;
  stop_loss: string | null;
  take_profit: string | null;
  leverage: string;
  margin: string;
  strategy: string;
  notes: string;
  opened_at: unknown;
};

type OrdRow = {
  id: number;
  symbol: string;
  side: Side;
  order_type: "limit" | "stop";
  quantity: string;
  price: string;
  stop_loss: string | null;
  take_profit: string | null;
  leverage: string;
  margin: string;
  created_at: unknown;
};

async function lockMargin(userId: string, margin: number): Promise<void> {
  const sql = await getSql();
  const rows = await sql`
    update wallets
    set available = available - ${margin}, locked = locked + ${margin}
    where user_id = ${userId} and asset = 'USD' and available >= ${margin}
    returning available::text
  `;
  if (!rows.length) throw new Error("Not enough free margin");
}

async function releaseMargin(userId: string, margin: number, pnl: number): Promise<void> {
  const sql = await getSql();
  await sql`
    update wallets
    set locked = greatest(0, locked - ${margin}),
        available = available + ${margin} + ${pnl}
    where user_id = ${userId} and asset = 'USD'
  `;
  await sql`
    insert into ledger (user_id, asset, kind, amount, status, note, simulated)
    values (${userId}, 'USD', 'realized', ${round8(pnl)}, 'completed', 'Paper fill P&L in virtual USD', true)
  `;
}

function midsFrom(quotes: Quote[]): Record<string, number> {
  const mids: Record<string, number> = {};
  for (const q of quotes) if (q.mid && q.mid > 0) mids[q.symbol] = q.mid;
  return mids;
}

function fillPrice(quote: Quote, side: Side): number | null {
  if (side === "buy") return quote.ask ?? quote.mid;
  return quote.bid ?? quote.mid;
}

export async function syncUser(userId: string): Promise<void> {
  await ensureAccount(userId);
  const board = await loadBoard();
  const bySymbol = new Map(board.quotes.map((q) => [q.symbol, q]));
  const mids = midsFrom(board.quotes);
  const sql = await getSql();
  const orders = await sql<OrdRow>`
    select id, symbol, side, order_type, quantity::text, price::text, stop_loss::text, take_profit::text,
           leverage::text, margin::text, created_at
    from fx_orders where user_id = ${userId} and status = 'pending' order by id asc
  `;
  for (const order of orders) {
    const quote = bySymbol.get(order.symbol);
    const inst = getInstrument(order.symbol);
    if (!quote || !inst || quote.quality === "unavailable" || !(quote.mid && quote.mid > 0)) continue;
    const trigger = num(order.price);
    const buy = order.side === "buy";
    const hit =
      order.order_type === "limit"
        ? buy
          ? (quote.ask ?? quote.mid) <= trigger
          : (quote.bid ?? quote.mid) >= trigger
        : buy
          ? (quote.ask ?? quote.mid) >= trigger
          : (quote.bid ?? quote.mid) <= trigger;
    if (!hit) continue;
    const claimed = await sql`
      update fx_orders set status = 'filled', updated_at = now()
      where id = ${order.id} and user_id = ${userId} and status = 'pending'
      returning id
    `;
    if (!claimed.length) continue;
    const px = order.order_type === "limit" ? trigger : fillPrice(quote, order.side);
    if (!px) {
      await sql`update fx_orders set status = 'pending' where id = ${order.id}`;
      continue;
    }
    try {
      await openPosition(userId, inst, {
        side: order.side,
        quantity: num(order.quantity),
        price: px,
        stopLoss: order.stop_loss ? num(order.stop_loss) : undefined,
        takeProfit: order.take_profit ? num(order.take_profit) : undefined,
        leverage: num(order.leverage),
        margin: num(order.margin),
        mids,
        alreadyReserved: true,
      });
    } catch {
      await sql`update fx_orders set status = 'rejected', updated_at = now() where id = ${order.id}`;
      await releaseMargin(userId, num(order.margin), 0);
    }
  }

  const positions = await sql<PosRow>`
    select id, symbol, side, quantity::text, entry_price::text, stop_loss::text, take_profit::text,
           leverage::text, margin::text, strategy, notes, opened_at
    from fx_positions where user_id = ${userId} and status = 'open' order by id asc
  `;
  for (const pos of positions) {
    const quote = bySymbol.get(pos.symbol);
    const inst = getInstrument(pos.symbol);
    if (!quote || !inst || !(quote.mid && quote.mid > 0)) continue;
    const sl = pos.stop_loss == null ? null : num(pos.stop_loss);
    const tp = pos.take_profit == null ? null : num(pos.take_profit);
    const long = pos.side === "buy";
    const bid = quote.bid ?? quote.mid;
    const ask = quote.ask ?? quote.mid;
    const hitSl = sl != null && sl > 0 && (long ? bid <= sl : ask >= sl);
    const hitTp = tp != null && tp > 0 && (long ? bid >= tp : ask <= tp);
    if (!hitSl && !hitTp) continue;
    const exit = long ? bid : ask;
    if (!exit) continue;
    await closePosition(userId, pos.id, exit, mids, hitSl ? "Stop-loss" : "Take-profit");
  }
}

async function openPosition(
  userId: string,
  inst: Instrument,
  input: {
    side: Side;
    quantity: number;
    price: number;
    stopLoss?: number;
    takeProfit?: number;
    leverage: number;
    margin: number;
    mids: Record<string, number>;
    alreadyReserved: boolean;
  },
) {
  if (!input.alreadyReserved) await lockMargin(userId, input.margin);
  const sql = await getSql();
  const rows = await sql<{ id: number }>`
    insert into fx_positions (
      user_id, symbol, side, quantity, entry_price, stop_loss, take_profit, leverage, margin
    ) values (
      ${userId}, ${inst.symbol}, ${input.side}, ${round8(input.quantity)}, ${input.price},
      ${input.stopLoss ?? null}, ${input.takeProfit ?? null}, ${input.leverage}, ${input.margin}
    ) returning id
  `;
  await sql`
    insert into trades (user_id, symbol, side, price, quantity, quote_qty, fee, realized_pnl)
    values (${userId}, ${inst.symbol}, ${input.side}, ${input.price}, ${round8(input.quantity)}, ${input.margin}, 0, 0)
  `;
  return rows[0]?.id ?? 0;
}

async function closePosition(userId: string, id: number, exit: number, mids: Record<string, number>, reason: string) {
  const sql = await getSql();
  const rows = await sql<PosRow>`
    select id, symbol, side, quantity::text, entry_price::text, stop_loss::text, take_profit::text,
           leverage::text, margin::text, strategy, notes, opened_at
    from fx_positions where id = ${id} and user_id = ${userId} and status = 'open'
  `;
  const pos = rows[0];
  if (!pos) return;
  const inst = getInstrument(pos.symbol);
  if (!inst) return;
  const pnl = pnlUsd(inst, pos.side, num(pos.entry_price), exit, num(pos.quantity), mids);
  if (pnl == null) return;
  const claimed = await sql`
    update fx_positions
    set status = 'closed', exit_price = ${exit}, realized_pnl = ${round8(pnl)}, closed_at = now()
    where id = ${id} and user_id = ${userId} and status = 'open'
    returning id
  `;
  if (!claimed.length) return;
  await releaseMargin(userId, num(pos.margin), pnl);
  await sql`
    insert into trades (user_id, symbol, side, price, quantity, quote_qty, fee, realized_pnl)
    values (
      ${userId}, ${pos.symbol}, ${pos.side === "buy" ? "sell" : "buy"}, ${exit}, ${num(pos.quantity)},
      ${num(pos.margin)}, 0, ${round8(pnl)}
    )
  `;
}

export async function placeOrder(userId: string, input: OrderInput): Promise<{ id: number; status: string; message: string }> {
  if (!input.confirmed) throw new Error("Confirm the paper order before it is accepted");
  if (limited(`order:${userId}`, 30)) throw new Error("Too many orders. Wait a minute.");
  const inst = getInstrument(input.symbol);
  if (!inst) throw new Error("Unknown market");
  await assertActive(userId);
  await syncUser(userId);
  const flags = await marketFlags();
  if (flags[inst.symbol] === false) throw new Error("This market is halted by an admin");
  const quote = await priceOf(inst.symbol);
  if (!quote || quote.quality === "unavailable" || !(quote.mid && quote.mid > 0)) {
    throw new Error("No published price for this market. The order was not filled.");
  }
  const qty = round8(input.quantity);
  if (!(qty > 0) || qty > 1e9) throw new Error("Enter a position size");
  const leverage = Math.min(inst.maxLeverage, Math.max(1, Math.round(input.leverage || 30)));
  const mids = await midsOf();
  const ref = input.orderType === "market" ? fillPrice(quote, input.side) : input.price;
  if (!ref || !(ref > 0)) throw new Error("Enter a price");
  if (input.orderType !== "market" && (ref < quote.mid * 0.5 || ref > quote.mid * 1.5)) {
    throw new Error("That price is too far from the published quote");
  }
  validateProtection(input.side, ref, input.stopLoss, input.takeProfit);
  const notion = notionalUsd(inst, ref, qty, mids);
  if (notion == null) throw new Error("Cannot convert this position into USD with the current quotes");
  if (notion < 10) throw new Error("Minimum paper notional is 10 USD");
  const margin = round8(notion / leverage);
  if (input.orderType === "market") {
    const px = fillPrice(quote, input.side);
    if (!px) throw new Error("No fill price");
    const id = await openPosition(userId, inst, {
      side: input.side,
      quantity: qty,
      price: px,
      stopLoss: input.stopLoss,
      takeProfit: input.takeProfit,
      leverage,
      margin,
      mids,
      alreadyReserved: false,
    });
    const basis = quote.ask && quote.bid ? "bid/ask" : "mid, because this feed did not publish a spread";
    return {
      id,
      status: "filled",
      message: `Paper ${input.side} filled at ${px} on ${basis}. No order was sent to a broker. Virtual USD only.`,
    };
  }
  await lockMargin(userId, margin);
  const sql = await getSql();
  const rows = await sql<{ id: number }>`
    insert into fx_orders (user_id, symbol, side, order_type, quantity, price, stop_loss, take_profit, leverage, margin)
    values (
      ${userId}, ${inst.symbol}, ${input.side}, ${input.orderType}, ${qty}, ${ref},
      ${input.stopLoss ?? null}, ${input.takeProfit ?? null}, ${leverage}, ${margin}
    ) returning id
  `;
  return {
    id: rows[0]?.id ?? 0,
    status: "pending",
    message: `Paper ${input.orderType} working at ${ref}. It can fill only when a later published quote reaches it. Nothing is sent to a venue.`,
  };
}

function validateProtection(side: Side, ref: number, stopLoss?: number, takeProfit?: number) {
  if (stopLoss != null && !(stopLoss > 0)) throw new Error("Stop-loss must be a price");
  if (takeProfit != null && !(takeProfit > 0)) throw new Error("Take-profit must be a price");
  if (side === "buy") {
    if (stopLoss != null && !(stopLoss < ref)) throw new Error("For a buy, stop-loss must be below the entry");
    if (takeProfit != null && !(takeProfit > ref)) throw new Error("For a buy, take-profit must be above the entry");
  } else {
    if (stopLoss != null && !(stopLoss > ref)) throw new Error("For a sell, stop-loss must be above the entry");
    if (takeProfit != null && !(takeProfit < ref)) throw new Error("For a sell, take-profit must be below the entry");
  }
}

export async function cancelOrder(userId: string, orderId: number): Promise<void> {
  await assertActive(userId);
  const sql = await getSql();
  const rows = await sql<{ margin: string }>`
    update fx_orders set status = 'cancelled', updated_at = now()
    where id = ${orderId} and user_id = ${userId} and status = 'pending'
    returning margin::text
  `;
  if (!rows.length) throw new Error("Working order not found");
  await releaseMargin(userId, num(rows[0]?.margin), 0);
}

export async function closeTrade(userId: string, positionId: number): Promise<void> {
  await assertActive(userId);
  const sql = await getSql();
  const rows = await sql<{ symbol: string; side: Side }>`
    select symbol, side from fx_positions where id = ${positionId} and user_id = ${userId} and status = 'open'
  `;
  const pos = rows[0];
  if (!pos) throw new Error("Open position not found");
  const quote = await priceOf(pos.symbol);
  if (!quote?.mid) throw new Error("No published price to close against");
  const exit = pos.side === "buy" ? (quote.bid ?? quote.mid) : (quote.ask ?? quote.mid);
  if (!exit) throw new Error("No published price to close against");
  const mids = await midsOf();
  await closePosition(userId, positionId, exit, mids, "Manual close");
}

export async function updateJournal(
  userId: string,
  positionId: number,
  notes: string,
  strategy: string,
): Promise<void> {
  await assertActive(userId);
  const cleanNotes = notes.trim().slice(0, 2000);
  const cleanStrategy = strategy.trim().slice(0, 80);
  const sql = await getSql();
  const rows = await sql`
    update fx_positions set notes = ${cleanNotes}, strategy = ${cleanStrategy}
    where id = ${positionId} and user_id = ${userId}
    returning id
  `;
  if (!rows.length) throw new Error("Trade not found");
}

export async function savePreferences(
  userId: string,
  input: { riskPercent?: number; leverage?: number; chartLayout?: string },
): Promise<void> {
  await assertActive(userId);
  const sql = await getSql();
  const risk = input.riskPercent == null ? null : Math.min(10, Math.max(0.1, input.riskPercent));
  const lev = input.leverage == null ? null : Math.min(100, Math.max(1, Math.round(input.leverage)));
  const layout = input.chartLayout == null ? null : input.chartLayout.slice(0, 8000);
  await sql`
    insert into preferences (user_id) values (${userId})
    on conflict (user_id) do nothing
  `;
  if (risk != null) await sql`update preferences set risk_percent = ${risk}, updated_at = now() where user_id = ${userId}`;
  if (lev != null) await sql`update preferences set default_leverage = ${lev}, updated_at = now() where user_id = ${userId}`;
  if (layout != null) await sql`update preferences set chart_layout = ${layout}, updated_at = now() where user_id = ${userId}`;
}

export async function portfolio(userId: string) {
  const profile = await ensureAccount(userId);
  await syncUser(userId);
  const sql = await getSql();
  const board = await loadBoard();
  const mids = midsFrom(board.quotes);
  const cash = await sql<{ available: string; locked: string }>`
    select available::text, locked::text from wallets where user_id = ${userId} and asset = 'USD'
  `;
  const available = num(cash[0]?.available);
  const locked = num(cash[0]?.locked);
  const openRows = await sql<PosRow>`
    select id, symbol, side, quantity::text, entry_price::text, stop_loss::text, take_profit::text,
           leverage::text, margin::text, strategy, notes, opened_at
    from fx_positions where user_id = ${userId} and status = 'open' order by id desc
  `;
  const positions = openRows.map((row) => {
    const inst = getInstrument(row.symbol);
    const mid = mids[row.symbol] ?? null;
    const quote = board.quotes.find((q) => q.symbol === row.symbol);
    const mark = row.side === "buy" ? (quote?.bid ?? mid) : (quote?.ask ?? mid);
    const pnl = inst && mark ? pnlUsd(inst, row.side, num(row.entry_price), mark, num(row.quantity), mids) : null;
    return {
      id: row.id,
      symbol: row.symbol,
      display: inst?.display ?? row.symbol,
      side: row.side,
      quantity: num(row.quantity),
      entry: num(row.entry_price),
      mark,
      stopLoss: row.stop_loss == null ? null : num(row.stop_loss),
      takeProfit: row.take_profit == null ? null : num(row.take_profit),
      leverage: num(row.leverage),
      margin: num(row.margin),
      pnl,
      strategy: row.strategy,
      notes: row.notes,
      openedAt: iso(row.opened_at),
    };
  });
  const unrealized = positions.reduce((sum, p) => sum + (p.pnl ?? 0), 0);
  const equity = available + locked + unrealized;
  const prefs = await sql<{ risk_percent: string; default_leverage: string; peak_equity: string; chart_layout: string }>`
    select risk_percent::text, default_leverage::text, peak_equity::text, chart_layout
    from preferences where user_id = ${userId}
  `;
  let peak = num(prefs[0]?.peak_equity) || PAPER_SEED_USD;
  if (equity > peak) {
    peak = equity;
    await sql`update preferences set peak_equity = ${peak} where user_id = ${userId}`;
  }
  const orders = await sql<OrdRow & { status: string }>`
    select id, symbol, side, order_type, quantity::text, price::text, stop_loss::text, take_profit::text,
           leverage::text, margin::text, created_at
    from fx_orders where user_id = ${userId} and status = 'pending' order by id desc
  `;
  const closed = await sql<{
    id: number;
    symbol: string;
    side: Side;
    quantity: string;
    entry_price: string;
    exit_price: string | null;
    stop_loss: string | null;
    take_profit: string | null;
    realized_pnl: string | null;
    strategy: string;
    notes: string;
    opened_at: unknown;
    closed_at: unknown;
  }>`
    select id, symbol, side, quantity::text, entry_price::text, exit_price::text, stop_loss::text, take_profit::text,
           realized_pnl::text, strategy, notes, opened_at, closed_at
    from fx_positions where user_id = ${userId} and status = 'closed' order by closed_at desc limit 200
  `;
  const closedView = closed.map((row) => ({
    id: row.id,
    symbol: row.symbol,
    display: getInstrument(row.symbol)?.display ?? row.symbol,
    side: row.side,
    quantity: num(row.quantity),
    entry: num(row.entry_price),
    exit: row.exit_price == null ? null : num(row.exit_price),
    stopLoss: row.stop_loss == null ? null : num(row.stop_loss),
    takeProfit: row.take_profit == null ? null : num(row.take_profit),
    pnl: num(row.realized_pnl),
    strategy: row.strategy,
    notes: row.notes,
    openedAt: iso(row.opened_at),
    closedAt: iso(row.closed_at),
  }));
  const favs = await sql<{ symbol: string }>`select symbol from favorites where user_id = ${userId}`;
  const ledger = await sql<{ id: number; kind: string; amount: string; note: string; created_at: unknown; simulated: boolean }>`
    select id, kind, amount::text, note, created_at, simulated from ledger
    where user_id = ${userId} order by created_at desc limit 40
  `;
  const analytics = buildAnalytics(closedView, equity);
  return {
    profile,
    currency: "USD" as const,
    simulated: true,
    balance: available,
    marginUsed: locked,
    freeMargin: available,
    unrealized,
    equity,
    peakEquity: peak,
    drawdownPct: peak > 0 ? ((peak - equity) / peak) * 100 : 0,
    riskPercent: num(prefs[0]?.risk_percent) || 1,
    defaultLeverage: num(prefs[0]?.default_leverage) || 30,
    chartLayout: prefs[0]?.chart_layout || "",
    favorites: favs.map((f) => f.symbol),
    positions,
    orders: orders.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      display: getInstrument(row.symbol)?.display ?? row.symbol,
      side: row.side,
      orderType: row.order_type,
      quantity: num(row.quantity),
      price: num(row.price),
      stopLoss: row.stop_loss == null ? null : num(row.stop_loss),
      takeProfit: row.take_profit == null ? null : num(row.take_profit),
      leverage: num(row.leverage),
      margin: num(row.margin),
      createdAt: iso(row.created_at),
    })),
    closed: closedView,
    ledger: ledger.map((row) => ({
      id: row.id,
      kind: row.kind,
      amount: num(row.amount),
      note: row.note,
      simulated: Boolean(row.simulated),
      createdAt: iso(row.created_at),
    })),
    analytics,
  };
}

function buildAnalytics(
  closed: { pnl: number; entry: number; stopLoss: number | null; closedAt: string; side: Side }[],
  equity: number,
) {
  const wins = closed.filter((t) => t.pnl > 0);
  const losses = closed.filter((t) => t.pnl < 0);
  const rrSamples = closed
    .map((t) => {
      if (t.stopLoss == null || !(t.entry > 0)) return null;
      const riskDist = Math.abs(t.entry - t.stopLoss);
      if (!(riskDist > 0)) return null;
      const risk = riskDist;
      const reward = t.side === "buy" ? t.pnl : t.pnl;
      return risk === 0 ? null : reward / (risk * Math.max(1, Math.abs(t.pnl) > 0 ? 1 : 1));
    })
    .filter((n): n is number => n != null && Number.isFinite(n));
  // Risk/reward using price distances when both stops exist is computed in the UI from stored prices.
  let peak = PAPER_SEED_USD;
  let cursor = PAPER_SEED_USD;
  let maxDd = 0;
  const chronological = [...closed].reverse();
  const months = new Map<string, number>();
  for (const trade of chronological) {
    cursor += trade.pnl;
    peak = Math.max(peak, cursor);
    if (peak > 0) maxDd = Math.max(maxDd, ((peak - cursor) / peak) * 100);
    const month = trade.closedAt.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + trade.pnl);
  }
  if (equity > 0) {
    peak = Math.max(peak, equity);
    maxDd = Math.max(maxDd, ((peak - equity) / peak) * 100);
  }
  return {
    trades: closed.length,
    wins: wins.length,
    losses: losses.length,
    winRate: closed.length ? (wins.length / closed.length) * 100 : 0,
    totalPnl: closed.reduce((s, t) => s + t.pnl, 0),
    avgWin: wins.length ? wins.reduce((s, t) => s + t.pnl, 0) / wins.length : 0,
    avgLoss: losses.length ? losses.reduce((s, t) => s + t.pnl, 0) / losses.length : 0,
    payoff: losses.length && wins.length ? Math.abs(wins.reduce((s, t) => s + t.pnl, 0) / wins.length / (losses.reduce((s, t) => s + t.pnl, 0) / losses.length)) : null,
    maxDrawdownPct: maxDd,
    months: [...months.entries()].map(([month, pnl]) => ({ month, pnl })),
    rrNote: rrSamples.length ? "Planned R multiples are shown per trade from entry and stop distance." : "Add a stop-loss to measure risk.",
  };
}

export async function toggleFavorite(userId: string, symbol: string): Promise<{ favorited: boolean }> {
  const inst = getInstrument(symbol);
  if (!inst) throw new Error("Unknown market");
  await assertActive(userId);
  const sql = await getSql();
  const existing = await sql`select symbol from favorites where user_id = ${userId} and symbol = ${inst.symbol}`;
  if (existing.length) {
    await sql`delete from favorites where user_id = ${userId} and symbol = ${inst.symbol}`;
    return { favorited: false };
  }
  await sql`insert into favorites (user_id, symbol) values (${userId}, ${inst.symbol})`;
  return { favorited: true };
}

export async function deposit(userId: string, amount: number): Promise<void> {
  await assertActive(userId);
  if (!(amount >= 10) || amount > 1_000_000) throw new Error("Simulated deposits must be between 10 and 1,000,000 USD");
  const sql = await getSql();
  await sql`
    insert into wallets (user_id, asset, available, locked) values (${userId}, 'USD', ${amount}, 0)
    on conflict (user_id, asset) do update set available = wallets.available + ${amount}
  `;
  await sql`
    insert into ledger (user_id, asset, kind, amount, status, note, simulated)
    values (${userId}, 'USD', 'deposit', ${amount}, 'completed', 'Simulated deposit — no real funds were received', true)
  `;
}

export async function withdraw(userId: string, amount: number): Promise<void> {
  await assertActive(userId);
  if (!(amount >= 10) || amount > 1_000_000) throw new Error("Simulated withdrawals must be between 10 and 1,000,000 USD");
  const sql = await getSql();
  const rows = await sql`
    update wallets set available = available - ${amount}
    where user_id = ${userId} and asset = 'USD' and available >= ${amount}
    returning available::text
  `;
  if (!rows.length) throw new Error("Insufficient free virtual USD. Margin in use cannot be withdrawn.");
  await sql`
    insert into ledger (user_id, asset, kind, amount, status, note, simulated)
    values (${userId}, 'USD', 'withdrawal', ${-amount}, 'completed', 'Simulated withdrawal — no real funds were sent', true)
  `;
}

export async function rename(userId: string, name: string): Promise<void> {
  const clean = name.trim();
  if (clean.length < 1 || clean.length > 40) throw new Error("Name must be 1–40 characters");
  await assertActive(userId);
  const sql = await getSql();
  await sql`update profiles set display_name = ${clean}, updated_at = now() where user_id = ${userId}`;
  await sql`update "user" set name = ${clean}, "updatedAt" = now() where id = ${userId}`;
}

async function issueCode(email: string, purpose: "reset" | "verify"): Promise<string> {
  if (limited(`issue:${purpose}:${email}`, 5)) throw new Error("Too many codes. Wait a few minutes.");
  const code = String(randomInt(10000000, 99999999));
  const sql = await getSql();
  await sql`
    insert into auth_codes (email, purpose, code_hash, expires_at)
    values (${email.toLowerCase()}, ${purpose}, ${hashCode(email, purpose, code)}, now() + interval '15 minutes')
  `;
  return code;
}

export async function issueVerification(userId: string): Promise<{ code: string; email: string; delivery: "on-screen" }> {
  const profile = await ensureAccount(userId);
  if (!profile.email) throw new Error("This account has no email address");
  if (profile.emailVerified) throw new Error("Email is already verified");
  const code = await issueCode(profile.email, "verify");
  return { code, email: profile.email, delivery: "on-screen" };
}

export async function confirmVerification(userId: string, code: string): Promise<void> {
  const profile = await ensureAccount(userId);
  if (!profile.email) throw new Error("This account has no email address");
  if (limited(`try:verify:${profile.email}`, 8)) throw new Error("Too many attempts");
  const sql = await getSql();
  const rows = await sql<{ id: number; code_hash: string }>`
    select id, code_hash from auth_codes
    where email = ${profile.email.toLowerCase()} and purpose = 'verify' and consumed_at is null and expires_at > now()
    order by created_at desc limit 1
  `;
  const row = rows[0];
  if (!row || !codesMatch(row.code_hash, hashCode(profile.email, "verify", code.trim()))) {
    throw new Error("That verification code is invalid or expired");
  }
  await sql`update auth_codes set consumed_at = now() where id = ${row.id}`;
  await sql`update "user" set "emailVerified" = true, "updatedAt" = now() where id = ${userId}`;
  await notify(userId, "security", "Email verified", "This address is marked verified for the paper desk.");
}

export async function requestReset(emailRaw: string): Promise<{ code: string | null; delivery: "on-screen"; message: string }> {
  const email = emailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email");
  const sql = await getSql();
  const users = await sql<{ id: string }>`select id from "user" where lower(email) = ${email} limit 1`;
  const message =
    "Password reset codes are shown on this screen because this deployment has no outbound email. They expire in 15 minutes.";
  if (!users.length) return { code: null, delivery: "on-screen", message: "No TradePro Elite account uses that email." };
  const accounts = await sql`
    select id from "account" where "userId" = ${users[0]?.id} and "providerId" = 'credential' limit 1
  `;
  if (!accounts.length) {
    return { code: null, delivery: "on-screen", message: "That account signs in with Google or X and has no password to reset." };
  }
  const code = await issueCode(email, "reset");
  return { code, delivery: "on-screen", message };
}

export async function resetPassword(emailRaw: string, code: string, nextPassword: string): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  if (limited(`try:reset:${email}`, 8)) throw new Error("Too many attempts");
  const { passwordError } = await import("@/lib/format");
  const problem = passwordError(nextPassword);
  if (problem) throw new Error(problem);
  const sql = await getSql();
  const rows = await sql<{ id: number; code_hash: string }>`
    select id, code_hash from auth_codes
    where email = ${email} and purpose = 'reset' and consumed_at is null and expires_at > now()
    order by created_at desc limit 1
  `;
  const row = rows[0];
  if (!row || !codesMatch(row.code_hash, hashCode(email, "reset", code.trim()))) {
    throw new Error("That reset code is invalid or expired");
  }
  const users = await sql<{ id: string }>`select id from "user" where lower(email) = ${email} limit 1`;
  const userId = users[0]?.id;
  if (!userId) throw new Error("Account not found");
  const { auth } = await import("@/lib/auth/server");
  const ctx = (await auth.$context) as { password: { hash: (password: string) => Promise<string> } };
  const hashed = await ctx.password.hash(nextPassword);
  const updated = await sql`
    update "account" set "password" = ${hashed}, "updatedAt" = now()
    where "userId" = ${userId} and "providerId" = 'credential'
    returning id
  `;
  if (!updated.length) throw new Error("This account has no password");
  await sql`update auth_codes set consumed_at = now() where id = ${row.id}`;
  await notify(userId, "security", "Password reset", "The password was reset with a recovery code.");
}

export async function adminOverview(userId: string) {
  await assertAdmin(userId);
  const sql = await getSql();
  const users = await sql<{ n: string }>`select count(*)::text as n from profiles`;
  const active = await sql<{ n: string }>`select count(*)::text as n from profiles where status = 'active'`;
  const orders = await sql<{ n: string }>`select count(*)::text as n from fx_orders`;
  const open = await sql<{ n: string }>`select count(*)::text as n from fx_positions where status = 'open'`;
  const volume = await sql<{ n: string }>`
    select coalesce(sum(abs(realized_pnl)), 0)::text as n from fx_positions
    where status = 'closed' and closed_at >= now() - interval '24 hours'
  `;
  const people = await sql<{
    user_id: string;
    display_name: string;
    role: "user" | "admin";
    status: "active" | "suspended";
    created_at: unknown;
    email: string | null;
    email_verified: boolean | null;
    available: string | null;
    locked: string | null;
  }>`
    select p.user_id, p.display_name, p.role, p.status, p.created_at,
           u.email, u."emailVerified" as email_verified,
           w.available::text, w.locked::text
    from profiles p
    left join "user" u on u.id = p.user_id
    left join wallets w on w.user_id = p.user_id and w.asset = 'USD'
    order by p.created_at desc limit 100
  `;
  const flags = await marketFlags();
  const logs = await sql<{ id: number; level: string; source: string; message: string; created_at: unknown }>`
    select id, level, source, message, created_at from app_events order by created_at desc limit 40
  `;
  const events = await sql<{
    id: number;
    user_id: string | null;
    email: string;
    success: boolean;
    detail: string;
    created_at: unknown;
  }>`
    select id, user_id, email, success, detail, created_at from login_activity order by created_at desc limit 40
  `;
  const notes = await sql<{ id: number; title: string; body: string; active: boolean; created_at: unknown }>`
    select id, title, body, active, created_at from announcements order by created_at desc limit 20
  `;
  const { feedHealth } = await import("./market-data.server");
  return {
    stats: {
      users: num(users[0]?.n),
      active: num(active[0]?.n),
      orders: num(orders[0]?.n),
      openPositions: num(open[0]?.n),
      closedPnlAbs24h: num(volume[0]?.n),
    },
    users: people.map((p) => ({
      userId: p.user_id,
      displayName: p.display_name,
      role: p.role,
      status: p.status,
      email: p.email,
      emailVerified: Boolean(p.email_verified),
      usdAvailable: num(p.available),
      usdLocked: num(p.locked),
      createdAt: iso(p.created_at),
    })),
    markets: INSTRUMENTS.map((p) => ({ symbol: p.symbol, name: p.name, enabled: flags[p.symbol] !== false })),
    health: feedHealth(),
    logs: logs.map((row) => ({
      id: row.id,
      level: row.level,
      source: row.source,
      message: row.message,
      createdAt: iso(row.created_at),
    })),
    signIns: events.map((row) => ({
      id: row.id,
      userId: row.user_id,
      email: row.email,
      success: Boolean(row.success),
      detail: row.detail,
      createdAt: iso(row.created_at),
    })),
    announcements: notes.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      active: Boolean(row.active),
      createdAt: iso(row.created_at),
    })),
    billing: "No payment provider is connected. Every account is on the paper plan. This screen cannot charge a card.",
  };
}

export async function setUserStatus(actorId: string, targetId: string, status: "active" | "suspended"): Promise<void> {
  await assertAdmin(actorId);
  if (actorId === targetId && status === "suspended") throw new Error("You cannot suspend your own account");
  const sql = await getSql();
  const rows = await sql`
    update profiles set status = ${status}, updated_at = now() where user_id = ${targetId} returning user_id
  `;
  if (!rows.length) throw new Error("User not found");
}

export async function setUserRole(actorId: string, targetId: string, role: "user" | "admin"): Promise<void> {
  await assertAdmin(actorId);
  if (actorId === targetId) throw new Error("You cannot change your own role");
  const sql = await getSql();
  if (role === "user") {
    const admins = await sql<{ n: string }>`
      select count(*)::text as n from profiles where role = 'admin' and status = 'active'
    `;
    const current = await sql<{ role: string }>`select role from profiles where user_id = ${targetId}`;
    if (current[0]?.role === "admin" && num(admins[0]?.n) <= 1) throw new Error("Can't remove the last admin");
  }
  const rows = await sql`
    update profiles set role = ${role}, updated_at = now() where user_id = ${targetId} returning user_id
  `;
  if (!rows.length) throw new Error("User not found");
}

async function notify(userId: string, kind: string, title: string, body: string): Promise<void> {
  const sql = await getSql();
  await sql`
    insert into notifications (user_id, kind, title, body)
    values (${userId}, ${kind}, ${title.slice(0, 120)}, ${body.slice(0, 500)})
  `;
}

export async function guardLogin(identifier: string): Promise<{ email: string }> {
  const id = identifier.trim();
  if (id.length < 3 || id.length > 120) throw new Error("Enter your email or username");
  if (limited(`guard:${id.toLowerCase()}`, 10)) throw new Error("Too many attempts. Wait a few minutes.");
  const sql = await getSql();
  const rows = id.includes("@")
    ? await sql<{ id: string; email: string }>`
        select id, email from "user" where lower(email) = ${id.toLowerCase()} limit 1
      `
    : await sql<{ id: string; email: string }>`
        select u.id, u.email from profiles p
        join "user" u on u.id = p.user_id
        where lower(p.username) = ${id.toLowerCase()} limit 1
      `;
  const user = rows[0];
  if (!user) {
    await sql`
      insert into login_activity (email, success, detail)
      values (${id.toLowerCase().slice(0, 120)}, false, 'unknown account')
    `;
    throw new Error("Email or username and password do not match");
  }
  const fails = await sql<{ n: string }>`
    select count(*)::text as n from login_activity
    where lower(email) = ${user.email.toLowerCase()} and success = false
      and created_at > now() - interval '15 minutes'
  `;
  if (num(fails[0]?.n) >= 8) {
    throw new Error("This account is temporarily locked after repeated failures. Wait 15 minutes, or reset the password.");
  }
  return { email: user.email };
}

export async function recordLogin(emailRaw: string, success: boolean, userId?: string | null): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || limited(`log:${email}:${success}`, 20)) return;
  const sql = await getSql();
  await sql`
    insert into login_activity (user_id, email, success, detail)
    values (${userId ?? null}, ${email}, ${success}, ${success ? "signed in" : "rejected password"})
  `;
  if (success && userId) {
    await notify(userId, "security", "New sign-in", "A sign-in to this paper desk just succeeded.");
  }
}

export async function completeIdentity(
  userId: string,
  input: { name: string; username: string; phone: string; country: string; terms: boolean },
): Promise<void> {
  const name = input.name.trim();
  const username = input.username.trim().toLowerCase();
  if (name.length < 2 || name.length > 60) throw new Error("Enter your full name");
  const userProblem = usernameError(username);
  if (userProblem) throw new Error(userProblem);
  const phoneProblem = phoneError(input.phone);
  if (phoneProblem) throw new Error(phoneProblem);
  const countryProblem = countryError(input.country);
  if (countryProblem) throw new Error(countryProblem);
  if (!input.terms) throw new Error("Accept the terms and privacy notice to open an account");
  await ensureAccount(userId);
  const sql = await getSql();
  const taken = await sql`
    select user_id from profiles where lower(username) = ${username} and user_id <> ${userId} limit 1
  `;
  if (taken.length) throw new Error("That username is already taken");
  await sql`
    update profiles
    set display_name = ${name}, username = ${username}, phone = ${input.phone.trim()}, country = ${input.country.trim()},
        terms_accepted_at = coalesce(terms_accepted_at, now()), updated_at = now()
    where user_id = ${userId}
  `;
  await sql`update "user" set name = ${name}, "updatedAt" = now() where id = ${userId}`;
  const prior = await sql`select id from notifications where user_id = ${userId} and kind = 'welcome' limit 1`;
  if (!prior.length) {
    await notify(
      userId,
      "welcome",
      "Welcome to TradePro Elite",
      "Your paper account is open. Balances are virtual USD and no order leaves this desk.",
    );
  }
}

export async function updateIdentity(
  userId: string,
  input: { name: string; username: string; phone: string; country: string; avatar: string },
): Promise<void> {
  await assertActive(userId);
  const name = input.name.trim();
  const username = input.username.trim().toLowerCase();
  if (name.length < 1 || name.length > 60) throw new Error("Name must be 1–60 characters");
  const userProblem = usernameError(username);
  if (userProblem) throw new Error(userProblem);
  const phoneProblem = phoneError(input.phone);
  if (phoneProblem) throw new Error(phoneProblem);
  const country = input.country.trim();
  if (country && countryError(country)) throw new Error("Choose a country");
  const avatar = input.avatar.trim();
  if (avatar && (!avatar.startsWith("data:image/") || avatar.length > 120_000)) {
    throw new Error("Use an image under 80 KB");
  }
  const sql = await getSql();
  const taken = await sql`
    select user_id from profiles where lower(username) = ${username} and user_id <> ${userId} limit 1
  `;
  if (taken.length) throw new Error("That username is already taken");
  await sql`
    update profiles
    set display_name = ${name}, username = ${username}, phone = ${input.phone.trim()},
        country = ${country}, avatar = ${avatar}, updated_at = now()
    where user_id = ${userId}
  `;
  await sql`update "user" set name = ${name}, image = ${avatar || null}, "updatedAt" = now() where id = ${userId}`;
}

export async function requestEmailChange(userId: string, nextEmailRaw: string): Promise<{ code: string; delivery: "on-screen" }> {
  const profile = await assertActive(userId);
  const nextEmail = nextEmailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) throw new Error("Enter a valid email");
  if (nextEmail === profile.email.toLowerCase()) throw new Error("That is already your email");
  if (limited(`email:${userId}`, 5)) throw new Error("Too many email changes. Wait a few minutes.");
  const sql = await getSql();
  const taken = await sql`select id from "user" where lower(email) = ${nextEmail} limit 1`;
  if (taken.length) throw new Error("That email is already in use");
  const code = String(randomInt(10000000, 99999999));
  const hash = createHash("sha256").update(`email:${userId}:${nextEmail}:${code}`).digest("hex");
  await sql`
    insert into email_changes (user_id, new_email, code_hash, expires_at)
    values (${userId}, ${nextEmail}, ${hash}, now() + interval '15 minutes')
  `;
  return { code, delivery: "on-screen" };
}

export async function confirmEmailChange(userId: string, nextEmailRaw: string, code: string): Promise<void> {
  const nextEmail = nextEmailRaw.trim().toLowerCase();
  if (limited(`try:email:${userId}`, 8)) throw new Error("Too many attempts");
  const sql = await getSql();
  const rows = await sql<{ id: number; code_hash: string }>`
    select id, code_hash from email_changes
    where user_id = ${userId} and new_email = ${nextEmail} and consumed_at is null and expires_at > now()
    order by created_at desc limit 1
  `;
  const row = rows[0];
  const hash = createHash("sha256").update(`email:${userId}:${nextEmail}:${code.trim()}`).digest("hex");
  if (!row || !codesMatch(row.code_hash, hash)) throw new Error("That email code is invalid or expired");
  const taken = await sql`select id from "user" where lower(email) = ${nextEmail} and id <> ${userId} limit 1`;
  if (taken.length) throw new Error("That email is already in use");
  await sql`update email_changes set consumed_at = now() where id = ${row.id}`;
  await sql`update "user" set email = ${nextEmail}, "emailVerified" = false, "updatedAt" = now() where id = ${userId}`;
  await notify(userId, "security", "Email updated", "Confirm the new address from Profile. The previous address no longer signs in.");
}

export async function listInbox(userId: string) {
  await ensureAccount(userId);
  const sql = await getSql();
  const rows = await sql<{ id: number; kind: string; title: string; body: string; read_at: unknown; created_at: unknown }>`
    select id, kind, title, body, read_at, created_at from notifications
    where user_id = ${userId} order by created_at desc limit 50
  `;
  const notes = await sql<{ id: number; title: string; body: string; created_at: unknown }>`
    select id, title, body, created_at from announcements where active = true order by created_at desc limit 10
  `;
  const activity = await sql<{ id: number; success: boolean; detail: string; created_at: unknown }>`
    select id, success, detail, created_at from login_activity
    where user_id = ${userId} order by created_at desc limit 12
  `;
  return {
    items: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      body: row.body,
      read: Boolean(row.read_at),
      createdAt: iso(row.created_at),
    })),
    announcements: notes.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      createdAt: iso(row.created_at),
    })),
    activity: activity.map((row) => ({
      id: row.id,
      success: Boolean(row.success),
      detail: row.detail,
      createdAt: iso(row.created_at),
    })),
  };
}

export async function markNotification(userId: string, id: number, all = false): Promise<void> {
  await ensureAccount(userId);
  const sql = await getSql();
  if (all) {
    await sql`update notifications set read_at = now() where user_id = ${userId} and read_at is null`;
    return;
  }
  await sql`update notifications set read_at = now() where user_id = ${userId} and id = ${id}`;
}

export async function accessGate(userId: string) {
  const profile = await ensureAccount(userId);
  const sql = await getSql();
  const unread = await sql<{ n: string }>`
    select count(*)::text as n from notifications where user_id = ${userId} and read_at is null
  `;
  return {
    totpEnabled: profile.totpEnabled,
    mfaFresh: profile.mfaFresh,
    unread: num(unread[0]?.n),
    displayName: profile.displayName,
    avatar: profile.avatar,
    status: profile.status,
  };
}

export async function beginTotp(userId: string): Promise<{ secret: string; uri: string }> {
  const profile = await assertActive(userId);
  if (profile.totpEnabled) throw new Error("An authenticator is already on this account");
  const secret = randomBase32();
  const sql = await getSql();
  await sql`update profiles set totp_secret = ${secret}, totp_enabled = false, updated_at = now() where user_id = ${userId}`;
  return { secret, uri: totpUri(secret, profile.email) };
}

export async function confirmTotp(userId: string, code: string): Promise<void> {
  await assertActive(userId);
  if (limited(`totp:${userId}`, 8)) throw new Error("Too many attempts");
  const sql = await getSql();
  const rows = await sql<{ totp_secret: string | null }>`select totp_secret from profiles where user_id = ${userId}`;
  const secret = rows[0]?.totp_secret;
  if (!secret || !totpMatches(secret, code)) throw new Error("That authenticator code does not match");
  await sql`
    update profiles set totp_enabled = true, mfa_until = now() + interval '12 hours', updated_at = now()
    where user_id = ${userId}
  `;
  await notify(userId, "security", "Authenticator turned on", "Sign-in now asks for a 6-digit code from your authenticator app.");
}

export async function verifyTotp(userId: string, code: string): Promise<void> {
  const profile = await assertActive(userId);
  if (!profile.totpEnabled) return;
  if (limited(`totp-login:${userId}`, 8)) throw new Error("Too many attempts");
  const sql = await getSql();
  const rows = await sql<{ totp_secret: string | null }>`select totp_secret from profiles where user_id = ${userId}`;
  const secret = rows[0]?.totp_secret;
  if (!secret || !totpMatches(secret, code)) throw new Error("That authenticator code does not match");
  await sql`update profiles set mfa_until = now() + interval '12 hours' where user_id = ${userId}`;
}

export async function disableTotp(userId: string, code: string): Promise<void> {
  const profile = await assertActive(userId);
  if (!profile.totpEnabled) return;
  const sql = await getSql();
  const rows = await sql<{ totp_secret: string | null }>`select totp_secret from profiles where user_id = ${userId}`;
  const secret = rows[0]?.totp_secret;
  if (!secret || !totpMatches(secret, code)) throw new Error("Enter a current authenticator code to turn it off");
  await sql`
    update profiles set totp_enabled = false, totp_secret = null, mfa_until = null, updated_at = now()
    where user_id = ${userId}
  `;
  await notify(userId, "security", "Authenticator turned off", "Sign-in no longer asks for a second code.");
}

export async function listSessions(userId: string) {
  await ensureAccount(userId);
  const sql = await getSql();
  const rows = await sql<{ id: string; created_at: unknown; expires_at: unknown; agent: string | null; ip: string | null }>`
    select id, "createdAt" as created_at, "expiresAt" as expires_at, "userAgent" as agent, "ipAddress" as ip
    from "session" where "userId" = ${userId} order by "createdAt" desc limit 20
  `;
  return rows.map((row) => ({
    id: row.id,
    createdAt: iso(row.created_at),
    expiresAt: iso(row.expires_at),
    agent: (row.agent ?? "Unknown device").slice(0, 160),
    ip: row.ip ? row.ip.replace(/(\d+)\.(\d+)\.\d+\.\d+/, "$1.$2.*.*") : "",
  }));
}

export async function revokeSession(userId: string, sessionId: string): Promise<void> {
  await ensureAccount(userId);
  const sql = await getSql();
  await sql`delete from "session" where id = ${sessionId} and "userId" = ${userId}`;
}

export async function deleteOwnAccount(userId: string, phrase: string, code: string): Promise<void> {
  const profile = await ensureAccount(userId);
  if (phrase.trim() !== "DELETE") throw new Error("Type DELETE to confirm");
  const sql = await getSql();
  if (profile.role === "admin") {
    const admins = await sql<{ n: string }>`
      select count(*)::text as n from profiles where role = 'admin' and status = 'active'
    `;
    if (num(admins[0]?.n) <= 1) throw new Error("Create another admin before deleting the last one");
  }
  if (profile.totpEnabled) {
    const rows = await sql<{ totp_secret: string | null }>`select totp_secret from profiles where user_id = ${userId}`;
    if (!rows[0]?.totp_secret || !totpMatches(rows[0].totp_secret, code)) {
      throw new Error("Enter a current authenticator code");
    }
  }
  await sql`delete from notifications where user_id = ${userId}`;
  await sql`delete from email_changes where user_id = ${userId}`;
  await sql`delete from login_activity where user_id = ${userId}`;
  await sql`delete from favorites where user_id = ${userId}`;
  await sql`delete from protections where user_id = ${userId}`;
  await sql`delete from fx_orders where user_id = ${userId}`;
  await sql`delete from fx_positions where user_id = ${userId}`;
  await sql`delete from orders where user_id = ${userId}`;
  await sql`delete from trades where user_id = ${userId}`;
  await sql`delete from positions where user_id = ${userId}`;
  await sql`delete from ledger where user_id = ${userId}`;
  await sql`delete from wallets where user_id = ${userId}`;
  await sql`delete from watchlist_items where user_id = ${userId}`;
  await sql`delete from watchlists where user_id = ${userId}`;
  await sql`delete from price_alerts where user_id = ${userId}`;
  await sql`delete from manual_holdings where user_id = ${userId}`;
  await sql`delete from ideas where user_id = ${userId}`;
  await sql`delete from recent_markets where user_id = ${userId}`;
  await sql`delete from chart_templates where user_id = ${userId}`;
  await sql`delete from desks where user_id = ${userId}`;
  const { ensureResearchSchema } = await import("./research.server");
  const { ensureCommunitySchema } = await import("./community.server");
  const { ensureExperienceSchema } = await import("./experience.server");
  await ensureResearchSchema();
  await ensureCommunitySchema();
  await ensureExperienceSchema();
  await sql`delete from support_messages where user_id = ${userId}`;
  await sql`delete from support_tickets where user_id = ${userId}`;
  await sql`delete from post_likes where user_id = ${userId}`;
  await sql`delete from post_comments where user_id = ${userId}`;
  await sql`delete from post_reports where user_id = ${userId}`;
  await sql`delete from posts where user_id = ${userId}`;
  await sql`delete from strategies where user_id = ${userId}`;
  await sql`delete from preferences where user_id = ${userId}`;
  await sql`delete from profiles where user_id = ${userId}`;
  await sql`delete from "user" where id = ${userId}`;
}

export async function postAnnouncement(actorId: string, title: string, body: string): Promise<void> {
  await assertAdmin(actorId);
  const cleanTitle = title.trim();
  const cleanBody = body.trim();
  if (cleanTitle.length < 3 || cleanTitle.length > 120) throw new Error("Give the announcement a short title");
  if (cleanBody.length < 3 || cleanBody.length > 500) throw new Error("Write an announcement under 500 characters");
  const sql = await getSql();
  await sql`insert into announcements (title, body) values (${cleanTitle}, ${cleanBody})`;
}

export async function setAnnouncement(actorId: string, id: number, active: boolean): Promise<void> {
  await assertAdmin(actorId);
  const sql = await getSql();
  const rows = await sql`update announcements set active = ${active} where id = ${id} returning id`;
  if (!rows.length) throw new Error("Announcement not found");
}

export async function adminClearTotp(actorId: string, targetId: string): Promise<void> {
  await assertAdmin(actorId);
  const sql = await getSql();
  const rows = await sql`
    update profiles set totp_enabled = false, totp_secret = null, mfa_until = null, updated_at = now()
    where user_id = ${targetId} returning user_id
  `;
  if (!rows.length) throw new Error("User not found");
}

export async function notePasswordChanged(userId: string): Promise<void> {
  await ensureAccount(userId);
  await notify(userId, "security", "Password changed", "The password on this account was updated.");
}
