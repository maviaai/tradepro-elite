import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { getSql } from "@/lib/db";
import { iso, num } from "@/lib/format";
import { loadMarkets, priceOf } from "@/lib/market-data.server";
import {
  FEE_RATE,
  MIN_NOTIONAL,
  PAIRS,
  PAPER_SEED_USDT,
  getPair,
  type Ticker,
} from "@/lib/pairs";

export type Side = "buy" | "sell";
export type OrderType = "market" | "limit";

export type OrderInput = {
  symbol: string;
  side: Side;
  orderType: OrderType;
  quantity: number;
  price?: number;
  stopLoss?: number;
  takeProfit?: number;
};

type Profile = {
  userId: string;
  displayName: string;
  role: "user" | "admin";
  status: "active" | "suspended";
  email: string;
  emailVerified: boolean;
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
  for (const pair of PAIRS) flags[pair.symbol] = true;
  for (const row of rows) flags[row.symbol] = Boolean(row.enabled);
  return flags;
}

export async function setMarketEnabled(symbol: string, enabled: boolean): Promise<void> {
  const pair = getPair(symbol);
  if (!pair) throw new Error("Unknown market");
  const sql = await getSql();
  await sql`
    insert into market_settings (symbol, enabled) values (${pair.symbol}, ${enabled})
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
    update profiles
    set display_name = ${name}, updated_at = now()
    where user_id = ${userId} and display_name = ''
  `;
  await sql`
    insert into wallets (user_id, asset, available, locked)
    select ${userId}, 'USDT', ${PAPER_SEED_USDT}, 0
    where not exists (select 1 from ledger where user_id = ${userId} and kind = 'seed')
    on conflict (user_id, asset) do nothing
  `;
  await sql`
    insert into ledger (user_id, asset, kind, amount, status, note, simulated)
    select ${userId}, 'USDT', 'seed', ${PAPER_SEED_USDT}, 'completed',
      'Opening paper balance — virtual funds, not a real deposit', true
    where not exists (select 1 from ledger where user_id = ${userId} and kind = 'seed')
  `;
  await sql`update profiles set seeded = true where user_id = ${userId} and seeded = false`;

  const rows = await sql<{ display_name: string; role: "user" | "admin"; status: "active" | "suspended" }>`
    select display_name, role, status from profiles where user_id = ${userId}
  `;
  const row = rows[0];
  if (!row) throw new Error("Could not open your paper account");
  return {
    userId,
    displayName: row.display_name || name,
    role: row.role,
    status: row.status,
    email,
    emailVerified,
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

type WalletRow = { asset: string; available: string; locked: string };
type PositionRow = { asset: string; quantity: string; avg_cost: string };

async function credit(userId: string, asset: string, amount: number): Promise<void> {
  const sql = await getSql();
  await sql`
    insert into wallets (user_id, asset, available, locked)
    values (${userId}, ${asset}, ${amount}, 0)
    on conflict (user_id, asset) do update set available = wallets.available + ${amount}
  `;
}

async function applyBuyPosition(userId: string, asset: string, qty: number, price: number): Promise<void> {
  const sql = await getSql();
  const rows = await sql<PositionRow>`
    select quantity::text, avg_cost::text from positions where user_id = ${userId} and asset = ${asset}
  `;
  if (!rows[0]) {
    await sql`
      insert into positions (user_id, asset, quantity, avg_cost) values (${userId}, ${asset}, ${qty}, ${price})
    `;
    return;
  }
  const q = num(rows[0].quantity);
  const avg = num(rows[0].avg_cost);
  const next = q + qty;
  const nextAvg = next > 0 ? (q * avg + qty * price) / next : 0;
  await sql`
    update positions set quantity = ${round8(next)}, avg_cost = ${round8(nextAvg)}
    where user_id = ${userId} and asset = ${asset}
  `;
}

async function applySellPosition(userId: string, asset: string, qty: number, fill: number): Promise<number> {
  const sql = await getSql();
  const rows = await sql<PositionRow>`
    select quantity::text, avg_cost::text from positions where user_id = ${userId} and asset = ${asset}
  `;
  const q = num(rows[0]?.quantity);
  const avg = num(rows[0]?.avg_cost) || fill;
  const realized = (fill - avg) * qty;
  const next = Math.max(0, q - qty);
  if (!rows[0]) {
    await sql`
      insert into positions (user_id, asset, quantity, avg_cost) values (${userId}, ${asset}, 0, 0)
    `;
  } else {
    await sql`
      update positions set quantity = ${round8(next)}
      where user_id = ${userId} and asset = ${asset}
    `;
  }
  return realized;
}

async function recordFill(opts: {
  userId: string;
  orderId: number | null;
  symbol: string;
  side: Side;
  price: number;
  quantity: number;
  fee: number;
  realized: number;
  note: string;
  usdtDelta: number;
}): Promise<void> {
  const sql = await getSql();
  await sql`
    insert into trades (user_id, order_id, symbol, side, price, quantity, quote_qty, fee, realized_pnl)
    values (
      ${opts.userId}, ${opts.orderId}, ${opts.symbol}, ${opts.side}, ${opts.price},
      ${opts.quantity}, ${round8(opts.price * opts.quantity)}, ${round8(opts.fee)}, ${round8(opts.realized)}
    )
  `;
  await sql`
    insert into ledger (user_id, asset, kind, amount, status, note, simulated)
    values (${opts.userId}, 'USDT', 'trade', ${round8(opts.usdtDelta)}, 'completed', ${opts.note}, true)
  `;
}

async function marketBuy(
  userId: string,
  symbol: string,
  base: string,
  qty: number,
  fill: number,
  stopLoss?: number,
  takeProfit?: number,
): Promise<number> {
  const sql = await getSql();
  const quote = qty * fill;
  const fee = quote * FEE_RATE;
  const total = quote + fee;
  const taken = await sql<{ available: string }>`
    update wallets set available = available - ${total}
    where user_id = ${userId} and asset = 'USDT' and available >= ${total}
    returning available::text
  `;
  if (!taken.length) throw new Error("Insufficient USDT");
  await credit(userId, base, qty);
  await applyBuyPosition(userId, base, qty, fill);
  const orders = await sql<{ id: number }>`
    insert into orders (
      user_id, symbol, base_asset, side, order_type, price, stop_loss, take_profit,
      quantity, reserved, filled_qty, avg_fill_price, status, updated_at
    ) values (
      ${userId}, ${symbol}, ${base}, 'buy', 'market', ${fill}, ${stopLoss ?? null}, ${takeProfit ?? null},
      ${qty}, 0, ${qty}, ${fill}, 'filled', now()
    )
    returning id
  `;
  const orderId = orders[0]?.id ?? null;
  await recordFill({
    userId,
    orderId,
    symbol,
    side: "buy",
    price: fill,
    quantity: qty,
    fee,
    realized: 0,
    note: `Paper buy ${qty} ${base} @ ${fill}`,
    usdtDelta: -total,
  });
  if ((stopLoss && stopLoss > 0) || (takeProfit && takeProfit > 0)) {
    await sql`
      insert into protections (user_id, symbol, base_asset, quantity, stop_loss, take_profit)
      values (${userId}, ${symbol}, ${base}, ${qty}, ${stopLoss ?? null}, ${takeProfit ?? null})
    `;
  }
  return orderId ?? 0;
}

async function marketSell(
  userId: string,
  symbol: string,
  base: string,
  qty: number,
  fill: number,
): Promise<{ orderId: number; realized: number }> {
  const sql = await getSql();
  const taken = await sql`
    update wallets set available = available - ${qty}
    where user_id = ${userId} and asset = ${base} and available >= ${qty}
    returning available::text
  `;
  if (!taken.length) throw new Error(`Insufficient ${base}`);
  const gross = qty * fill;
  const fee = gross * FEE_RATE;
  const net = gross - fee;
  const realizedGross = await applySellPosition(userId, base, qty, fill);
  const realized = realizedGross - fee;
  await credit(userId, "USDT", net);
  const orders = await sql<{ id: number }>`
    insert into orders (
      user_id, symbol, base_asset, side, order_type, price, quantity, reserved,
      filled_qty, avg_fill_price, status, updated_at
    ) values (
      ${userId}, ${symbol}, ${base}, 'sell', 'market', ${fill}, ${qty}, 0, ${qty}, ${fill}, 'filled', now()
    )
    returning id
  `;
  const orderId = orders[0]?.id ?? 0;
  await recordFill({
    userId,
    orderId,
    symbol,
    side: "sell",
    price: fill,
    quantity: qty,
    fee,
    realized,
    note: `Paper sell ${qty} ${base} @ ${fill}`,
    usdtDelta: net,
  });
  return { orderId, realized };
}

async function placeLimit(input: OrderInput, userId: string, base: string, limit: number): Promise<number> {
  const sql = await getSql();
  const qty = round8(input.quantity);
  if (input.side === "buy") {
    const reserved = qty * limit * (1 + FEE_RATE);
    const locked = await sql`
      update wallets
      set available = available - ${reserved}, locked = locked + ${reserved}
      where user_id = ${userId} and asset = 'USDT' and available >= ${reserved}
      returning locked::text
    `;
    if (!locked.length) throw new Error("Insufficient USDT");
    const rows = await sql<{ id: number }>`
      insert into orders (
        user_id, symbol, base_asset, side, order_type, price, stop_loss, take_profit,
        quantity, reserved, status
      ) values (
        ${userId}, ${input.symbol}, ${base}, 'buy', 'limit', ${limit},
        ${input.stopLoss ?? null}, ${input.takeProfit ?? null}, ${qty}, ${reserved}, 'open'
      )
      returning id
    `;
    return rows[0]?.id ?? 0;
  }
  const locked = await sql`
    update wallets
    set available = available - ${qty}, locked = locked + ${qty}
    where user_id = ${userId} and asset = ${base} and available >= ${qty}
    returning locked::text
  `;
  if (!locked.length) throw new Error(`Insufficient ${base}`);
  const rows = await sql<{ id: number }>`
    insert into orders (
      user_id, symbol, base_asset, side, order_type, price, quantity, reserved, status
    ) values (
      ${userId}, ${input.symbol}, ${base}, 'sell', 'limit', ${limit}, ${qty}, ${qty}, 'open'
    )
    returning id
  `;
  return rows[0]?.id ?? 0;
}

type OpenOrder = {
  id: number;
  symbol: string;
  base_asset: string;
  side: Side;
  price: string;
  stop_loss: string | null;
  take_profit: string | null;
  quantity: string;
  reserved: string;
};

async function fillLimitOrder(order: OpenOrder, fill: number): Promise<void> {
  const sql = await getSql();
  const qty = num(order.quantity);
  const reserved = num(order.reserved);
  const marked = await sql`
    update orders
    set status = 'filled', filled_qty = ${qty}, avg_fill_price = ${fill}, updated_at = now()
    where id = ${order.id} and status = 'open'
    returning id
  `;
  if (!marked.length) return;

  if (order.side === "buy") {
    const quote = qty * fill;
    const fee = quote * FEE_RATE;
    const total = quote + fee;
    const refund = reserved - total;
    const moved = await sql`
      update wallets
      set locked = locked - ${reserved}, available = available + ${refund}
      where user_id = (select user_id from orders where id = ${order.id})
        and asset = 'USDT' and locked >= ${reserved}
      returning user_id
    `;
    if (!moved.length) {
      await sql`update orders set status = 'open', filled_qty = 0, avg_fill_price = null where id = ${order.id}`;
      return;
    }
    const owner = await sql<{ user_id: string }>`select user_id from orders where id = ${order.id}`;
    const userId = owner[0]?.user_id;
    if (!userId) return;
    await credit(userId, order.base_asset, qty);
    await applyBuyPosition(userId, order.base_asset, qty, fill);
    await recordFill({
      userId,
      orderId: order.id,
      symbol: order.symbol,
      side: "buy",
      price: fill,
      quantity: qty,
      fee,
      realized: 0,
      note: `Paper limit buy ${qty} ${order.base_asset} @ ${fill}`,
      usdtDelta: -total,
    });
    const sl = order.stop_loss == null ? undefined : num(order.stop_loss);
    const tp = order.take_profit == null ? undefined : num(order.take_profit);
    if ((sl && sl > 0) || (tp && tp > 0)) {
      await sql`
        insert into protections (user_id, symbol, base_asset, quantity, stop_loss, take_profit)
        values (${userId}, ${order.symbol}, ${order.base_asset}, ${qty}, ${sl || null}, ${tp || null})
      `;
    }
    return;
  }

  const moved = await sql`
    update wallets
    set locked = locked - ${qty}
    where user_id = (select user_id from orders where id = ${order.id})
      and asset = ${order.base_asset} and locked >= ${qty}
    returning user_id
  `;
  if (!moved.length) {
    await sql`update orders set status = 'open', filled_qty = 0, avg_fill_price = null where id = ${order.id}`;
    return;
  }
  const owner = await sql<{ user_id: string }>`select user_id from orders where id = ${order.id}`;
  const userId = owner[0]?.user_id;
  if (!userId) return;
  const gross = qty * fill;
  const fee = gross * FEE_RATE;
  const net = gross - fee;
  const realizedGross = await applySellPosition(userId, order.base_asset, qty, fill);
  await credit(userId, "USDT", net);
  await recordFill({
    userId,
    orderId: order.id,
    symbol: order.symbol,
    side: "sell",
    price: fill,
    quantity: qty,
    fee,
    realized: realizedGross - fee,
    note: `Paper limit sell ${qty} ${order.base_asset} @ ${fill}`,
    usdtDelta: net,
  });
}

export async function syncUser(userId: string): Promise<void> {
  await ensureAccount(userId);
  const sql = await getSql();
  const orders = await sql<OpenOrder>`
    select id, symbol, base_asset, side, price::text, stop_loss::text, take_profit::text,
           quantity::text, reserved::text
    from orders where user_id = ${userId} and status = 'open'
    order by id asc
  `;
  if (orders.length) {
    const markets = await loadMarkets();
    const px = new Map(markets.tickers.map((t) => [t.symbol, t.price]));
    for (const order of orders) {
      const price = px.get(order.symbol);
      const limit = num(order.price);
      if (!price || !limit) continue;
      if (order.side === "buy" && price <= limit) await fillLimitOrder(order, limit);
      if (order.side === "sell" && price >= limit) await fillLimitOrder(order, limit);
    }
  }

  const protections = await sql<{
    id: number;
    symbol: string;
    base_asset: string;
    quantity: string;
    stop_loss: string | null;
    take_profit: string | null;
  }>`
    select id, symbol, base_asset, quantity::text, stop_loss::text, take_profit::text
    from protections where user_id = ${userId} and status = 'active'
    order by id asc
  `;
  if (!protections.length) return;
  const markets = await loadMarkets();
  const px = new Map(markets.tickers.map((t) => [t.symbol, t.price]));
  for (const guard of protections) {
    const price = px.get(guard.symbol);
    if (!price) continue;
    const sl = guard.stop_loss == null ? null : num(guard.stop_loss);
    const tp = guard.take_profit == null ? null : num(guard.take_profit);
    const hitSl = sl != null && sl > 0 && price <= sl;
    const hitTp = tp != null && tp > 0 && price >= tp;
    if (!hitSl && !hitTp) continue;
    const wallets = await sql<{ available: string }>`
      select available::text from wallets where user_id = ${userId} and asset = ${guard.base_asset}
    `;
    const qty = Math.min(num(guard.quantity), num(wallets[0]?.available));
    const claimed = await sql`
      update protections set status = 'triggered', quantity = 0
      where id = ${guard.id} and user_id = ${userId} and status = 'active'
      returning id
    `;
    if (!claimed.length || qty <= 0) continue;
    const fill = round8(price * 0.9998);
    try {
      await marketSell(userId, guard.symbol, guard.base_asset, round8(qty), fill);
    } catch {
      await sql`
        update protections set status = 'active', quantity = ${qty}
        where id = ${guard.id} and status = 'triggered'
      `;
    }
  }
}

export async function placeOrder(userId: string, input: OrderInput): Promise<{ id: number; status: string }> {
  const pair = getPair(input.symbol);
  if (!pair) throw new Error("Unknown market");
  await assertActive(userId);
  await syncUser(userId);
  const flags = await marketFlags();
  if (flags[pair.symbol] === false) throw new Error("This market is halted");
  const quote = await priceOf(pair.symbol);
  if (!quote) throw new Error("No market price available");
  const qty = round8(input.quantity);
  if (!(qty > 0)) throw new Error("Enter a quantity");
  const limit = input.orderType === "limit" ? input.price : undefined;
  if (input.orderType === "limit") {
    if (!limit || !(limit > 0)) throw new Error("Enter a limit price");
    if (limit < quote.price * 0.2 || limit > quote.price * 5) {
      throw new Error("Limit price is too far from the market");
    }
  }
  const ref = limit ?? quote.price;
  if (qty * ref < MIN_NOTIONAL) throw new Error(`Minimum order is ${MIN_NOTIONAL} USDT`);
  if (input.side === "sell" && (input.stopLoss || input.takeProfit)) {
    throw new Error("Attach stop-loss and take-profit to buy orders. Selling closes the position.");
  }
  if (input.side === "buy") {
    if (input.stopLoss && !(input.stopLoss > 0 && input.stopLoss < ref)) {
      throw new Error("Stop-loss must be below the entry price");
    }
    if (input.takeProfit && !(input.takeProfit > ref)) {
      throw new Error("Take-profit must be above the entry price");
    }
  }
  if (input.orderType === "market" && input.side === "buy") {
    const id = await marketBuy(
      userId,
      pair.symbol,
      pair.base,
      qty,
      round8(quote.price * 1.0002),
      input.stopLoss,
      input.takeProfit,
    );
    return { id, status: "filled" };
  }
  if (input.orderType === "market" && input.side === "sell") {
    const { orderId } = await marketSell(userId, pair.symbol, pair.base, qty, round8(quote.price * 0.9998));
    return { id: orderId, status: "filled" };
  }
  const id = await placeLimit({ ...input, symbol: pair.symbol, quantity: qty }, userId, pair.base, limit as number);
  return { id, status: "open" };
}

export async function cancelOrder(userId: string, orderId: number): Promise<void> {
  await assertActive(userId);
  const sql = await getSql();
  const rows = await sql<{ side: Side; base_asset: string; reserved: string }>`
    update orders set status = 'cancelled', updated_at = now()
    where id = ${orderId} and user_id = ${userId} and status = 'open'
    returning side, base_asset, reserved::text
  `;
  const row = rows[0];
  if (!row) throw new Error("Open order not found");
  const reserved = num(row.reserved);
  if (row.side === "buy") {
    await sql`
      update wallets
      set locked = greatest(locked - ${reserved}, 0), available = available + ${reserved}
      where user_id = ${userId} and asset = 'USDT'
    `;
  } else {
    await sql`
      update wallets
      set locked = greatest(locked - ${reserved}, 0), available = available + ${reserved}
      where user_id = ${userId} and asset = ${row.base_asset}
    `;
  }
}

function mapOrder(row: {
  id: number;
  symbol: string;
  side: Side;
  order_type: OrderType;
  price: string | null;
  quantity: string;
  filled_qty: string;
  status: string;
  stop_loss: string | null;
  take_profit: string | null;
  created_at: unknown;
}) {
  return {
    id: row.id,
    symbol: row.symbol,
    side: row.side,
    orderType: row.order_type,
    price: row.price == null ? null : num(row.price),
    quantity: num(row.quantity),
    filledQty: num(row.filled_qty),
    status: row.status,
    stopLoss: row.stop_loss == null ? null : num(row.stop_loss),
    takeProfit: row.take_profit == null ? null : num(row.take_profit),
    createdAt: iso(row.created_at),
  };
}

export async function listOrders(userId: string, status: "open" | "history") {
  await syncUser(userId);
  const sql = await getSql();
  const rows = await sql<{
    id: number;
    symbol: string;
    side: Side;
    order_type: OrderType;
    price: string | null;
    quantity: string;
    filled_qty: string;
    status: string;
    stop_loss: string | null;
    take_profit: string | null;
    created_at: unknown;
  }>`
    select id, symbol, side, order_type, price::text, quantity::text, filled_qty::text, status,
           stop_loss::text, take_profit::text, created_at
    from orders
    where user_id = ${userId}
      and (${status} = 'open' and status = 'open' or ${status} = 'history' and status <> 'open')
    order by created_at desc
    limit 80
  `;
  return rows.map(mapOrder);
}

export async function listTrades(userId: string) {
  await syncUser(userId);
  const sql = await getSql();
  const rows = await sql<{
    id: number;
    symbol: string;
    side: string;
    price: string;
    quantity: string;
    quote_qty: string;
    fee: string;
    realized_pnl: string;
    created_at: unknown;
  }>`
    select id, symbol, side, price::text, quantity::text, quote_qty::text, fee::text,
           realized_pnl::text, created_at
    from trades where user_id = ${userId}
    order by created_at desc
    limit 80
  `;
  return rows.map((row) => ({
    id: row.id,
    symbol: row.symbol,
    side: row.side,
    price: num(row.price),
    quantity: num(row.quantity),
    quoteQty: num(row.quote_qty),
    fee: num(row.fee),
    realizedPnl: num(row.realized_pnl),
    createdAt: iso(row.created_at),
  }));
}

export async function portfolio(userId: string) {
  const profile = await ensureAccount(userId);
  await syncUser(userId);
  const sql = await getSql();
  const markets = await loadMarkets();
  const flags = await marketFlags();
  const tickers = markets.tickers.map((t) => ({ ...t, enabled: flags[t.symbol] !== false }));
  const priceFor = (asset: string) => {
    if (asset === "USDT") return 1;
    return tickers.find((t) => t.base === asset)?.price ?? 0;
  };
  const wallets = await sql<WalletRow>`
    select asset, available::text, locked::text from wallets where user_id = ${userId}
  `;
  const positions = await sql<PositionRow>`
    select asset, quantity::text, avg_cost::text from positions where user_id = ${userId}
  `;
  const pos = new Map(positions.map((p) => [p.asset, p]));
  const holdings = wallets
    .map((w) => {
      const available = num(w.available);
      const locked = num(w.locked);
      const total = available + locked;
      const price = priceFor(w.asset);
      const position = pos.get(w.asset);
      const avg = position ? num(position.avg_cost) : null;
      const pnl = w.asset === "USDT" || avg == null ? null : (price - avg) * total;
      const pnlPct = pnl == null || !avg ? null : ((price - avg) / avg) * 100;
      return {
        asset: w.asset,
        available,
        locked,
        total,
        price,
        value: total * price,
        avgCost: avg,
        pnl,
        pnlPct,
      };
    })
    .filter((h) => h.total > 1e-10)
    .sort((a, b) => b.value - a.value);

  const equity = holdings.reduce((s, h) => s + h.value, 0);
  const availableValue = holdings.reduce((s, h) => s + h.available * h.price, 0);
  const lockedValue = holdings.reduce((s, h) => s + h.locked * h.price, 0);
  const usdt = holdings.find((h) => h.asset === "USDT");
  const basisRow = await sql<{ s: string }>`
    select coalesce(sum(amount), 0)::text as s from ledger
    where user_id = ${userId} and kind in ('seed', 'deposit', 'withdrawal')
  `;
  const basis = num(basisRow[0]?.s);
  const dayRow = await sql<{ s: string }>`
    select coalesce(sum(realized_pnl), 0)::text as s from trades
    where user_id = ${userId} and created_at >= now() - interval '24 hours'
  `;
  const favRows = await sql<{ symbol: string }>`
    select symbol from favorites where user_id = ${userId} order by created_at desc
  `;
  const favorites = favRows
    .map((f) => tickers.find((t) => t.symbol === f.symbol))
    .filter((t): t is Ticker => Boolean(t));
  const recentLedger = await sql<{
    id: number;
    asset: string;
    kind: string;
    amount: string;
    note: string;
    simulated: boolean;
    created_at: unknown;
  }>`
    select id, asset, kind, amount::text, note, simulated, created_at
    from ledger where user_id = ${userId}
    order by created_at desc limit 12
  `;
  const openOrders = await listOrders(userId, "open");
  const recentTrades = (await listTrades(userId)).slice(0, 8);
  const guards = await sql<{
    id: number;
    symbol: string;
    quantity: string;
    stop_loss: string | null;
    take_profit: string | null;
  }>`
    select id, symbol, quantity::text, stop_loss::text, take_profit::text
    from protections where user_id = ${userId} and status = 'active' order by id desc
  `;
  const pnl = equity - basis;
  return {
    profile,
    equity,
    availableValue,
    lockedValue,
    usdtAvailable: usdt?.available ?? 0,
    pnl,
    pnlPct: basis > 0 ? (pnl / basis) * 100 : 0,
    dailyRealized: num(dayRow[0]?.s),
    basis,
    holdings,
    favorites,
    tickers,
    marketSource: markets.source,
    marketNote: markets.note,
    recentLedger: recentLedger.map((row) => ({
      id: row.id,
      asset: row.asset,
      kind: row.kind,
      amount: num(row.amount),
      note: row.note,
      simulated: Boolean(row.simulated),
      createdAt: iso(row.created_at),
    })),
    recentTrades,
    openOrders,
    protections: guards.map((g) => ({
      id: g.id,
      symbol: g.symbol,
      quantity: num(g.quantity),
      stopLoss: g.stop_loss == null ? null : num(g.stop_loss),
      takeProfit: g.take_profit == null ? null : num(g.take_profit),
    })),
  };
}

export async function toggleFavorite(userId: string, symbol: string): Promise<{ favorited: boolean }> {
  const pair = getPair(symbol);
  if (!pair) throw new Error("Unknown market");
  await assertActive(userId);
  const sql = await getSql();
  const existing = await sql`select symbol from favorites where user_id = ${userId} and symbol = ${pair.symbol}`;
  if (existing.length) {
    await sql`delete from favorites where user_id = ${userId} and symbol = ${pair.symbol}`;
    return { favorited: false };
  }
  await sql`insert into favorites (user_id, symbol) values (${userId}, ${pair.symbol})`;
  return { favorited: true };
}

export async function deposit(userId: string, amount: number): Promise<void> {
  await assertActive(userId);
  if (!(amount >= 10) || amount > 1_000_000) throw new Error("Simulated deposits must be between 10 and 1,000,000 USDT");
  const sql = await getSql();
  await credit(userId, "USDT", amount);
  await sql`
    insert into ledger (user_id, asset, kind, amount, status, note, simulated)
    values (
      ${userId}, 'USDT', 'deposit', ${amount}, 'completed',
      'Simulated deposit — no real funds were received', true
    )
  `;
}

export async function withdraw(userId: string, amount: number): Promise<void> {
  await assertActive(userId);
  if (!(amount >= 10) || amount > 1_000_000) throw new Error("Simulated withdrawals must be between 10 and 1,000,000 USDT");
  const sql = await getSql();
  const rows = await sql`
    update wallets set available = available - ${amount}
    where user_id = ${userId} and asset = 'USDT' and available >= ${amount}
    returning available::text
  `;
  if (!rows.length) throw new Error("Insufficient available USDT");
  await sql`
    insert into ledger (user_id, asset, kind, amount, status, note, simulated)
    values (
      ${userId}, 'USDT', 'withdrawal', ${-amount}, 'completed',
      'Simulated withdrawal — no real funds were sent', true
    )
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
  return {
    code,
    email: profile.email,
    delivery: "on-screen",
  };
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
}

export async function requestReset(emailRaw: string): Promise<{ code: string | null; delivery: "on-screen"; message: string }> {
  const email = emailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email");
  const sql = await getSql();
  const users = await sql<{ id: string }>`select id from "user" where lower(email) = ${email} limit 1`;
  const message =
    "Password reset codes are shown on this screen because this deployment has no outbound email. They expire in 15 minutes. This does not change a real exchange password.";
  if (!users.length) return { code: null, delivery: "on-screen", message: "No TradePro account uses that email." };
  const accounts = await sql`
    select id from "account" where "userId" = ${users[0]?.id} and "providerId" = 'credential' limit 1
  `;
  if (!accounts.length) {
    return {
      code: null,
      delivery: "on-screen",
      message: "That account signs in with Google or X and has no password to reset.",
    };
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
}

export async function adminOverview(userId: string) {
  await assertAdmin(userId);
  const sql = await getSql();
  const users = await sql<{ n: string }>`select count(*)::text as n from profiles`;
  const active = await sql<{ n: string }>`select count(*)::text as n from profiles where status = 'active'`;
  const orders = await sql<{ n: string }>`select count(*)::text as n from orders`;
  const open = await sql<{ n: string }>`select count(*)::text as n from orders where status = 'open'`;
  const volume = await sql<{ n: string }>`
    select coalesce(sum(quote_qty), 0)::text as n from trades where created_at >= now() - interval '24 hours'
  `;
  const trades = await sql<{ n: string }>`
    select count(*)::text as n from trades where created_at >= now() - interval '24 hours'
  `;
  const people = await sql<{
    user_id: string;
    display_name: string;
    role: "user" | "admin";
    status: "active" | "suspended";
    created_at: unknown;
    email: string | null;
    email_verified: boolean | null;
    usdt: string | null;
  }>`
    select p.user_id, p.display_name, p.role, p.status, p.created_at,
           u.email, u."emailVerified" as email_verified,
           w.available::text as usdt
    from profiles p
    left join "user" u on u.id = p.user_id
    left join wallets w on w.user_id = p.user_id and w.asset = 'USDT'
    order by p.created_at desc
    limit 100
  `;
  const activity = await sql<{
    id: number;
    user_id: string;
    symbol: string;
    side: string;
    price: string;
    quantity: string;
    quote_qty: string;
    created_at: unknown;
  }>`
    select id, user_id, symbol, side, price::text, quantity::text, quote_qty::text, created_at
    from trades order by created_at desc limit 30
  `;
  const flow = await sql<{
    id: number;
    user_id: string;
    kind: string;
    amount: string;
    note: string;
    simulated: boolean;
    created_at: unknown;
  }>`
    select id, user_id, kind, amount::text, note, simulated, created_at
    from ledger order by created_at desc limit 30
  `;
  const flags = await marketFlags();
  const markets = PAIRS.map((p) => ({ symbol: p.symbol, name: p.name, base: p.base, enabled: flags[p.symbol] !== false }));
  const bySymbol = await sql<{ symbol: string; quote: string }>`
    select symbol, coalesce(sum(quote_qty), 0)::text as quote from trades group by symbol order by sum(quote_qty) desc
  `;
  return {
    stats: {
      users: num(users[0]?.n),
      active: num(active[0]?.n),
      orders: num(orders[0]?.n),
      openOrders: num(open[0]?.n),
      volume24h: num(volume[0]?.n),
      trades24h: num(trades[0]?.n),
    },
    users: people.map((p) => ({
      userId: p.user_id,
      displayName: p.display_name,
      role: p.role,
      status: p.status,
      email: p.email,
      emailVerified: Boolean(p.email_verified),
      usdtAvailable: num(p.usdt),
      createdAt: iso(p.created_at),
    })),
    trades: activity.map((t) => ({
      id: t.id,
      userId: t.user_id,
      symbol: t.symbol,
      side: t.side,
      price: num(t.price),
      quantity: num(t.quantity),
      quoteQty: num(t.quote_qty),
      createdAt: iso(t.created_at),
    })),
    ledger: flow.map((t) => ({
      id: t.id,
      userId: t.user_id,
      kind: t.kind,
      amount: num(t.amount),
      note: t.note,
      simulated: Boolean(t.simulated),
      createdAt: iso(t.created_at),
    })),
    markets,
    volumeBySymbol: bySymbol.map((r) => ({ symbol: r.symbol, quote: num(r.quote) })),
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
