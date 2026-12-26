import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { INTERVALS, getPair, type Interval } from "@/lib/pairs";

function cleanSymbol(value: unknown): string {
  const symbol = String(value ?? "").toUpperCase();
  if (!getPair(symbol)) throw new Error("Unknown market");
  return symbol;
}

export const getMarkets = createServerFn({ method: "GET" }).handler(async () => {
  const { loadMarkets } = await import("./market-data.server");
  const { marketFlags } = await import("./engine.server");
  const markets = await loadMarkets();
  let flags: Record<string, boolean> = {};
  try {
    flags = await marketFlags();
  } catch {
    flags = {};
  }
  return {
    ...markets,
    tickers: markets.tickers.map((ticker) => ({
      ...ticker,
      enabled: flags[ticker.symbol] !== false,
    })),
  };
});

export const getCandles = createServerFn({ method: "GET" })
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { symbol?: string; interval?: string };
    const symbol = cleanSymbol(body.symbol);
    const interval = String(body.interval ?? "1h");
    if (!INTERVALS.includes(interval as Interval)) throw new Error("Unknown timeframe");
    return { symbol, interval };
  })
  .handler(async ({ data }) => {
    const { loadCandles } = await import("./market-data.server");
    return loadCandles(data.symbol, data.interval);
  });

export const getBook = createServerFn({ method: "GET" })
  .validator((raw: unknown) => ({ symbol: cleanSymbol((raw as { symbol?: string })?.symbol) }))
  .handler(async ({ data }) => {
    const { loadBook } = await import("./market-data.server");
    return loadBook(data.symbol);
  });

export const getTape = createServerFn({ method: "GET" })
  .validator((raw: unknown) => ({ symbol: cleanSymbol((raw as { symbol?: string })?.symbol) }))
  .handler(async ({ data }) => {
    const { loadTape } = await import("./market-data.server");
    return loadTape(data.symbol);
  });

export const getDashboard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { portfolio } = await import("./engine.server");
    return portfolio(context.userId);
  });

export const placeOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as Record<string, unknown>;
    const side = body.side === "sell" ? "sell" : body.side === "buy" ? "buy" : null;
    const orderType = body.orderType === "limit" ? "limit" : body.orderType === "market" ? "market" : null;
    if (!side || !orderType) throw new Error("Invalid order");
    const quantity = Number(body.quantity);
    if (!Number.isFinite(quantity)) throw new Error("Invalid quantity");
    const optional = (value: unknown) =>
      value == null || value === "" ? undefined : Number(value);
    return {
      symbol: cleanSymbol(body.symbol),
      side,
      orderType,
      quantity,
      price: optional(body.price),
      stopLoss: optional(body.stopLoss),
      takeProfit: optional(body.takeProfit),
    } as const;
  })
  .handler(async ({ context, data }) => {
    const { placeOrder: submit } = await import("./engine.server");
    return submit(context.userId, data);
  });

export const cancelOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const id = Number((raw as { id?: unknown })?.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Invalid order");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { cancelOrder: cancel } = await import("./engine.server");
    await cancel(context.userId, data.id);
    return { ok: true };
  });

export const getOrders = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const scope = (raw as { scope?: string })?.scope === "history" ? "history" : "open";
    return { scope } as const;
  })
  .handler(async ({ context, data }) => {
    const { listOrders } = await import("./engine.server");
    return listOrders(context.userId, data.scope);
  });

export const getTrades = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listTrades } = await import("./engine.server");
    return listTrades(context.userId);
  });

export const toggleFavorite = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ symbol: cleanSymbol((raw as { symbol?: string })?.symbol) }))
  .handler(async ({ context, data }) => {
    const { toggleFavorite: toggle } = await import("./engine.server");
    return toggle(context.userId, data.symbol);
  });

export const submitTransfer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { kind?: string; amount?: unknown };
    const kind = body.kind === "withdrawal" ? "withdrawal" : body.kind === "deposit" ? "deposit" : null;
    const amount = Number(body.amount);
    if (!kind) throw new Error("Choose deposit or withdrawal");
    if (!Number.isFinite(amount)) throw new Error("Enter an amount");
    return { kind, amount } as const;
  })
  .handler(async ({ context, data }) => {
    const engine = await import("./engine.server");
    if (data.kind === "deposit") await engine.deposit(context.userId, data.amount);
    else await engine.withdraw(context.userId, data.amount);
    return { ok: true };
  });

export const updateProfileName = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const name = String((raw as { name?: string })?.name ?? "");
    return { name };
  })
  .handler(async ({ context, data }) => {
    const { rename } = await import("./engine.server");
    await rename(context.userId, data.name);
    return { ok: true };
  });

export const sendVerificationCode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { issueVerification } = await import("./engine.server");
    return issueVerification(context.userId);
  });

export const confirmEmailCode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const code = String((raw as { code?: string })?.code ?? "").trim();
    if (!/^\d{8}$/.test(code)) throw new Error("Enter the 8-digit code");
    return { code };
  })
  .handler(async ({ context, data }) => {
    const { confirmVerification } = await import("./engine.server");
    await confirmVerification(context.userId, data.code);
    return { ok: true };
  });

export const requestPasswordReset = createServerFn({ method: "POST" })
  .validator((raw: unknown) => ({ email: String((raw as { email?: string })?.email ?? "") }))
  .handler(async ({ data }) => {
    const { requestReset } = await import("./engine.server");
    return requestReset(data.email);
  });

export const confirmPasswordReset = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { email?: string; code?: string; password?: string };
    const code = String(body.code ?? "").trim();
    if (!/^\d{8}$/.test(code)) throw new Error("Enter the 8-digit code");
    return { email: String(body.email ?? ""), code, password: String(body.password ?? "") };
  })
  .handler(async ({ data }) => {
    const { resetPassword } = await import("./engine.server");
    await resetPassword(data.email, data.code, data.password);
    return { ok: true };
  });

export const getAdmin = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { adminOverview } = await import("./engine.server");
    return adminOverview(context.userId);
  });

export const adminSetStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { userId?: string; status?: string };
    const status = body.status === "suspended" ? "suspended" : body.status === "active" ? "active" : null;
    const userId = String(body.userId ?? "");
    if (!status || !userId) throw new Error("Invalid update");
    return { userId, status } as const;
  })
  .handler(async ({ context, data }) => {
    const { setUserStatus } = await import("./engine.server");
    await setUserStatus(context.userId, data.userId, data.status);
    return { ok: true };
  });

export const adminSetRole = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { userId?: string; role?: string };
    const role = body.role === "admin" ? "admin" : body.role === "user" ? "user" : null;
    const userId = String(body.userId ?? "");
    if (!role || !userId) throw new Error("Invalid update");
    return { userId, role } as const;
  })
  .handler(async ({ context, data }) => {
    const { setUserRole } = await import("./engine.server");
    await setUserRole(context.userId, data.userId, data.role);
    return { ok: true };
  });

export const adminSetMarket = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { symbol?: string; enabled?: boolean };
    return { symbol: cleanSymbol(body.symbol), enabled: Boolean(body.enabled) };
  })
  .handler(async ({ context, data }) => {
    const { adminOverview, setMarketEnabled } = await import("./engine.server");
    await adminOverview(context.userId);
    await setMarketEnabled(data.symbol, data.enabled);
    return { ok: true };
  });
