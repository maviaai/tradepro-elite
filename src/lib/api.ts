import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { isLocale } from "@/lib/i18n";
import type { Experience } from "@/lib/experience";
import { ruleSummary, readFrame } from "@/lib/analysis";
import { INTERVALS, getInstrument, type Interval } from "@/lib/instruments";

function cleanSymbol(value: unknown): string {
  const symbol = String(value ?? "").toUpperCase();
  if (!getInstrument(symbol)) throw new Error("Unknown market");
  return symbol;
}

export const getBoard = createServerFn({ method: "GET" }).handler(async () => {
  const { loadBoard } = await import("./market-data.server");
  const { marketFlags } = await import("./engine.server");
  const board = await loadBoard();
  let flags: Record<string, boolean> = {};
  try {
    flags = await marketFlags();
  } catch {
    flags = {};
  }
  return {
    ...board,
    quotes: board.quotes.map((quote) => ({ ...quote, enabled: flags[quote.symbol] !== false })),
  };
});

export const getCandles = createServerFn({ method: "GET" })
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { symbol?: string; interval?: string };
    const symbol = cleanSymbol(body.symbol);
    const interval = String(body.interval ?? "1h");
    if (!INTERVALS.includes(interval as Interval)) throw new Error("Unknown timeframe");
    return { symbol, interval: interval as Interval };
  })
  .handler(async ({ data }) => {
    const { loadCandles } = await import("./market-data.server");
    return loadCandles(data.symbol, data.interval);
  });

export const getCalendar = createServerFn({ method: "GET" }).handler(async () => {
  const { loadCalendar } = await import("./market-data.server");
  return loadCalendar();
});

export const getNews = createServerFn({ method: "GET" }).handler(async () => {
  const { loadNews } = await import("./market-data.server");
  return loadNews();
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
    const orderType = body.orderType === "limit" ? "limit" : body.orderType === "stop" ? "stop" : body.orderType === "market" ? "market" : null;
    if (!side || !orderType) throw new Error("Invalid order");
    const quantity = Number(body.quantity);
    if (!Number.isFinite(quantity)) throw new Error("Invalid quantity");
    const optional = (value: unknown) => (value == null || value === "" ? undefined : Number(value));
    return {
      symbol: cleanSymbol(body.symbol),
      side,
      orderType,
      quantity,
      price: optional(body.price),
      stopLoss: optional(body.stopLoss),
      takeProfit: optional(body.takeProfit),
      leverage: optional(body.leverage),
      confirmed: body.confirmed === true,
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

export const closePosition = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const id = Number((raw as { id?: unknown })?.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Invalid position");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { closeTrade } = await import("./engine.server");
    await closeTrade(context.userId, data.id);
    return { ok: true };
  });

export const saveJournal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { id?: unknown; notes?: string; strategy?: string };
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Invalid trade");
    return { id, notes: String(body.notes ?? ""), strategy: String(body.strategy ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { updateJournal } = await import("./engine.server");
    await updateJournal(context.userId, data.id, data.notes, data.strategy);
    return { ok: true };
  });

export const savePrefs = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { riskPercent?: unknown; leverage?: unknown; chartLayout?: unknown };
    return {
      riskPercent: body.riskPercent == null || body.riskPercent === "" ? undefined : Number(body.riskPercent),
      leverage: body.leverage == null || body.leverage === "" ? undefined : Number(body.leverage),
      chartLayout: body.chartLayout == null ? undefined : String(body.chartLayout),
    };
  })
  .handler(async ({ context, data }) => {
    const { savePreferences } = await import("./engine.server");
    await savePreferences(context.userId, data);
    return { ok: true };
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
  .validator((raw: unknown) => ({ name: String((raw as { name?: string })?.name ?? "") }))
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
    const { setMarketEnabled } = await import("./engine.server");
    const { adminOverview } = await import("./engine.server");
    await adminOverview(context.userId);
    await setMarketEnabled(data.symbol, data.enabled);
    return { ok: true };
  });

const aiHits = new Map<string, { n: number; at: number }>();

export const askAnalysis = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { symbol?: string; interval?: string };
    const symbol = cleanSymbol(body.symbol);
    const interval = String(body.interval ?? "1h");
    if (!INTERVALS.includes(interval as Interval)) throw new Error("Unknown timeframe");
    return { symbol, interval: interval as Interval };
  })
  .handler(async ({ context, data }) => {
    const now = Date.now();
    const hit = aiHits.get(context.userId);
    if (!hit || now - hit.at > 60 * 60_000) aiHits.set(context.userId, { n: 1, at: now });
    else {
      hit.n += 1;
      if (hit.n > 8) throw new Error("Analysis limit reached for this hour");
    }
    const { loadCandles } = await import("./market-data.server");
    const candles = await loadCandles(data.symbol, data.interval);
    const frame = readFrame(data.interval, candles.candles);
    const rules = ruleSummary(data.symbol, frame, candles.candles);
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) {
      return { ok: false as const, rules, error: "The commentary model is not configured. The rule-based read above is still available." };
    }
    const tail = candles.candles.slice(-40).map((c) => ({ t: c.time, o: c.open, h: c.high, l: c.low, c: c.close }));
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "grok-4.5",
        max_tokens: 500,
        temperature: 0.3,
        messages: [
          {
            role: "system",
            content:
              "You explain market conditions for a paper-trading terminal. Never guarantee profits, never say buy or sell as an instruction, and never present the note as a trading signal. State uncertainty. Mention both a bullish scenario and a bearish scenario. Keep it under 180 words. Plain prose.",
          },
          {
            role: "user",
            content: `Instrument ${data.symbol}, timeframe ${data.interval}. Rule summary: ${rules}. Last bars: ${JSON.stringify(tail)}. Data note: ${candles.note}`,
          },
        ],
      }),
    });
    if (!res.ok) return { ok: false as const, rules, error: `Commentary unavailable (${res.status}). The rule-based read is unchanged.` };
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content?.trim() || "";
    if (!text) return { ok: false as const, rules, error: "The model returned an empty note." };
    return { ok: true as const, rules, text };
  });

export const guardLogin = createServerFn({ method: "POST" })
  .validator((raw: unknown) => ({ identifier: String((raw as { identifier?: string })?.identifier ?? "") }))
  .handler(async ({ data }) => {
    const { guardLogin: guard } = await import("./engine.server");
    return guard(data.identifier);
  });

export const recordFailedLogin = createServerFn({ method: "POST" })
  .validator((raw: unknown) => ({ email: String((raw as { email?: string })?.email ?? "") }))
  .handler(async ({ data }) => {
    const { recordLogin } = await import("./engine.server");
    await recordLogin(data.email, false, null);
    return { ok: true };
  });

export const recordSuccessfulLogin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { ensureAccount, recordLogin } = await import("./engine.server");
    const profile = await ensureAccount(context.userId);
    await recordLogin(profile.email, true, context.userId);
    return { totpEnabled: profile.totpEnabled, mfaFresh: profile.mfaFresh };
  });

export const completeIdentity = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { name?: string; username?: string; phone?: string; country?: string; terms?: boolean; privacy?: boolean };
    return {
      name: String(body.name ?? ""),
      username: String(body.username ?? ""),
      phone: String(body.phone ?? ""),
      country: String(body.country ?? ""),
      terms: Boolean(body.terms) && Boolean(body.privacy),
    };
  })
  .handler(async ({ context, data }) => {
    const { completeIdentity: save } = await import("./engine.server");
    await save(context.userId, data);
    return { ok: true };
  });

export const updateIdentity = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { name?: string; username?: string; phone?: string; country?: string; avatar?: string };
    return {
      name: String(body.name ?? ""),
      username: String(body.username ?? ""),
      phone: String(body.phone ?? ""),
      country: String(body.country ?? ""),
      avatar: String(body.avatar ?? ""),
    };
  })
  .handler(async ({ context, data }) => {
    const { updateIdentity: save } = await import("./engine.server");
    await save(context.userId, data);
    return { ok: true };
  });

export const requestEmailChange = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ email: String((raw as { email?: string })?.email ?? "") }))
  .handler(async ({ context, data }) => {
    const { requestEmailChange: issue } = await import("./engine.server");
    return issue(context.userId, data.email);
  });

export const confirmEmailChange = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { email?: string; code?: string };
    const code = String(body.code ?? "").trim();
    if (!/^\d{8}$/.test(code)) throw new Error("Enter the 8-digit code");
    return { email: String(body.email ?? ""), code };
  })
  .handler(async ({ context, data }) => {
    const { confirmEmailChange: confirm } = await import("./engine.server");
    await confirm(context.userId, data.email, data.code);
    return { ok: true };
  });

export const getInbox = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listInbox } = await import("./engine.server");
    return listInbox(context.userId);
  });

export const markInbox = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { id?: number; all?: boolean };
    return { id: Number(body.id ?? 0), all: Boolean(body.all) };
  })
  .handler(async ({ context, data }) => {
    const { markNotification } = await import("./engine.server");
    await markNotification(context.userId, data.id, data.all);
    return { ok: true };
  });

export const getAccessGate = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { accessGate } = await import("./engine.server");
    return accessGate(context.userId);
  });

export const beginTotp = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { beginTotp: begin } = await import("./engine.server");
    return begin(context.userId);
  });

export const confirmTotpSetup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ code: String((raw as { code?: string })?.code ?? "") }))
  .handler(async ({ context, data }) => {
    const { confirmTotp } = await import("./engine.server");
    await confirmTotp(context.userId, data.code);
    return { ok: true };
  });

export const verifyTotpCode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ code: String((raw as { code?: string })?.code ?? "") }))
  .handler(async ({ context, data }) => {
    const { verifyTotp } = await import("./engine.server");
    await verifyTotp(context.userId, data.code);
    return { ok: true };
  });

export const disableTotpSetup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ code: String((raw as { code?: string })?.code ?? "") }))
  .handler(async ({ context, data }) => {
    const { disableTotp } = await import("./engine.server");
    await disableTotp(context.userId, data.code);
    return { ok: true };
  });

export const getSessions = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listSessions } = await import("./engine.server");
    return listSessions(context.userId);
  });

export const revokeOwnSession = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ id: String((raw as { id?: string })?.id ?? "") }))
  .handler(async ({ context, data }) => {
    if (!data.id) throw new Error("Missing session");
    const { revokeSession } = await import("./engine.server");
    await revokeSession(context.userId, data.id);
    return { ok: true };
  });

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { phrase?: string; code?: string };
    return { phrase: String(body.phrase ?? ""), code: String(body.code ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { deleteOwnAccount } = await import("./engine.server");
    await deleteOwnAccount(context.userId, data.phrase, data.code);
    return { ok: true };
  });

export const adminPostAnnouncement = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { title?: string; body?: string };
    return { title: String(body.title ?? ""), body: String(body.body ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { postAnnouncement } = await import("./engine.server");
    await postAnnouncement(context.userId, data.title, data.body);
    return { ok: true };
  });

export const adminToggleAnnouncement = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = (raw ?? {}) as { id?: number; active?: boolean };
    const id = Number(body.id);
    if (!Number.isFinite(id)) throw new Error("Missing announcement");
    return { id, active: Boolean(body.active) };
  })
  .handler(async ({ context, data }) => {
    const { setAnnouncement } = await import("./engine.server");
    await setAnnouncement(context.userId, data.id, data.active);
    return { ok: true };
  });

export const adminClearTotp = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ userId: String((raw as { userId?: string })?.userId ?? "") }))
  .handler(async ({ context, data }) => {
    if (!data.userId) throw new Error("Missing user");
    const { adminClearTotp: clear } = await import("./engine.server");
    await clear(context.userId, data.userId);
    return { ok: true };
  });

export const notePasswordChanged = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { notePasswordChanged: note } = await import("./engine.server");
    await note(context.userId);
    return { ok: true };
  });

export const getWorkspace = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { workspace } = await import("./workspace.server");
    return workspace(context.userId);
  });

function listId(raw: unknown) {
  const id = Number((raw as { id?: unknown })?.id);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Unknown list");
  return id;
}

export const createWatchlist = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ name: String((raw as { name?: string })?.name ?? "") }))
  .handler(async ({ context, data }) => {
    const { createWatchlist: create } = await import("./workspace.server");
    await create(context.userId, data.name);
    return { ok: true };
  });

export const renameWatchlist = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ id: listId(raw), name: String((raw as { name?: string })?.name ?? "") }))
  .handler(async ({ context, data }) => {
    const { renameWatchlist: rename } = await import("./workspace.server");
    await rename(context.userId, data.id, data.name);
    return { ok: true };
  });

export const deleteWatchlist = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ id: listId(raw) }))
  .handler(async ({ context, data }) => {
    const { deleteWatchlist: remove } = await import("./workspace.server");
    await remove(context.userId, data.id);
    return { ok: true };
  });

export const addWatchSymbol = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { id?: unknown; symbol?: string };
    return { id: listId(body), symbol: cleanSymbol(body.symbol) };
  })
  .handler(async ({ context, data }) => {
    const { addWatchSymbol: add } = await import("./workspace.server");
    await add(context.userId, data.id, data.symbol);
    return { ok: true };
  });

export const removeWatchSymbol = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { id?: unknown; symbol?: string };
    return { id: listId(body), symbol: cleanSymbol(body.symbol) };
  })
  .handler(async ({ context, data }) => {
    const { removeWatchSymbol: remove } = await import("./workspace.server");
    await remove(context.userId, data.id, data.symbol);
    return { ok: true };
  });

export const moveWatchSymbol = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { id?: unknown; symbol?: string; direction?: string };
    const direction = body.direction === "down" ? "down" : body.direction === "up" ? "up" : null;
    if (!direction) throw new Error("Unknown direction");
    return { id: listId(body), symbol: cleanSymbol(body.symbol), direction } as const;
  })
  .handler(async ({ context, data }) => {
    const { moveWatchSymbol: move } = await import("./workspace.server");
    await move(context.userId, data.id, data.symbol, data.direction);
    return { ok: true };
  });

export const createPriceAlert = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown): { symbol: string; price: number; direction: "above" | "below"; kind: "price" | "change"; changePct: number | null; hours: number | null } => {
    const body = raw as { symbol?: string; price?: unknown; direction?: string; kind?: string; changePct?: unknown; hours?: unknown };
    const direction = body.direction === "below" ? "below" : body.direction === "above" ? "above" : null;
    const kind = body.kind === "change" ? "change" : "price";
    const price = Number(body.price);
    const changePct = body.changePct == null || body.changePct === "" ? null : Number(body.changePct);
    const hours = body.hours == null || body.hours === "" ? null : Number(body.hours);
    if (!direction) throw new Error("Enter a level and a side");
    if (kind === "price" && !Number.isFinite(price)) throw new Error("Enter a price");
    return { symbol: cleanSymbol(body.symbol), price: Number.isFinite(price) ? price : 0, direction, kind, changePct, hours };
  })
  .handler(async ({ context, data }) => {
    const { createAlert } = await import("./workspace.server");
    await createAlert(context.userId, data.symbol, data.price, data.direction, {
      kind: data.kind,
      changePct: data.changePct ?? undefined,
      hours: data.hours ?? undefined,
    });
    return { ok: true };
  });

export const setPriceAlertPaused = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { id?: unknown; paused?: boolean };
    return { id: listId(body), paused: Boolean(body.paused) };
  })
  .handler(async ({ context, data }) => {
    const { setAlertPaused } = await import("./workspace.server");
    await setAlertPaused(context.userId, data.id, data.paused);
    return { ok: true };
  });

export const deletePriceAlert = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ id: listId(raw) }))
  .handler(async ({ context, data }) => {
    const { deleteAlert } = await import("./workspace.server");
    await deleteAlert(context.userId, data.id);
    return { ok: true };
  });

export const addHolding = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { symbol?: string; quantity?: unknown; entry?: unknown; note?: string };
    const quantity = Number(body.quantity);
    const entry = Number(body.entry);
    if (!Number.isFinite(quantity) || !Number.isFinite(entry)) throw new Error("Enter quantity and entry");
    return { symbol: cleanSymbol(body.symbol), quantity, entry, note: String(body.note ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { addHolding: add } = await import("./workspace.server");
    await add(context.userId, data.symbol, data.quantity, data.entry, data.note);
    return { ok: true };
  });

export const deleteHolding = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ id: listId(raw) }))
  .handler(async ({ context, data }) => {
    const { deleteHolding: remove } = await import("./workspace.server");
    await remove(context.userId, data.id);
    return { ok: true };
  });

export const addIdea = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { symbol?: string; title?: string; body?: string };
    return { symbol: cleanSymbol(body.symbol), title: String(body.title ?? ""), body: String(body.body ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { addIdea: add } = await import("./workspace.server");
    await add(context.userId, data.symbol, data.title, data.body);
    return { ok: true };
  });

export const deleteIdea = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ id: listId(raw) }))
  .handler(async ({ context, data }) => {
    const { deleteIdea: remove } = await import("./workspace.server");
    await remove(context.userId, data.id);
    return { ok: true };
  });

export const saveWidgets = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { ids?: unknown; deskId?: unknown };
    if (!Array.isArray(body.ids)) throw new Error("Choose the sections");
    const deskId = body.deskId == null || body.deskId === "" ? undefined : Number(body.deskId);
    if (deskId != null && (!Number.isInteger(deskId) || deskId <= 0)) throw new Error("Unknown workspace");
    return { ids: body.ids.map((id) => String(id)), deskId };
  })
  .handler(async ({ context, data }) => {
    const { saveWidgets: save } = await import("./workspace.server");
    await save(context.userId, data.ids, data.deskId);
    return { ok: true };
  });

export const createDesk = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ name: String((raw as { name?: string })?.name ?? "") }))
  .handler(async ({ context, data }) => {
    const { createDesk: create } = await import("./workspace.server");
    await create(context.userId, data.name);
    return { ok: true };
  });

export const renameDesk = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ id: listId(raw), name: String((raw as { name?: string })?.name ?? "") }))
  .handler(async ({ context, data }) => {
    const { renameDesk: rename } = await import("./workspace.server");
    await rename(context.userId, data.id, data.name);
    return { ok: true };
  });

export const deleteDesk = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ id: listId(raw) }))
  .handler(async ({ context, data }) => {
    const { deleteDesk: remove } = await import("./workspace.server");
    await remove(context.userId, data.id);
    return { ok: true };
  });

export const getRecentMarkets = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listRecent } = await import("./workspace.server");
    return listRecent(context.userId);
  });

export const touchRecent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ symbol: cleanSymbol((raw as { symbol?: string })?.symbol) }))
  .handler(async ({ context, data }) => {
    const { touchRecent: touch } = await import("./workspace.server");
    await touch(context.userId, data.symbol);
    return { ok: true };
  });

export const saveChartTemplate = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { name?: string; payload?: string };
    return { name: String(body.name ?? ""), payload: String(body.payload ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { saveChartTemplate: save } = await import("./workspace.server");
    await save(context.userId, data.name, data.payload);
    return { ok: true };
  });

export const deleteChartTemplate = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => ({ id: listId(raw) }))
  .handler(async ({ context, data }) => {
    const { deleteChartTemplate: remove } = await import("./workspace.server");
    await remove(context.userId, data.id);
    return { ok: true };
  });

export const scanIndicators = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const symbols = (raw as { symbols?: unknown })?.symbols;
    if (!Array.isArray(symbols)) throw new Error("Choose markets to scan");
    return { symbols: symbols.map((symbol) => cleanSymbol(symbol)).slice(0, 8) };
  })
  .handler(async ({ data }) => {
    const { scanIndicators: scan } = await import("./workspace.server");
    return scan(data.symbols);
  });

export const exportAccount = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { workspace } = await import("./workspace.server");
    const data = await workspace(context.userId);
    return {
      exportedAt: new Date().toISOString(),
      note: "Watchlists, alerts, manual holdings, ideas, and chart templates belong to this login. Manual holdings are not a broker statement. Paper trades stay on the journal.",
      lists: data.lists,
      alerts: data.alerts,
      holdings: data.holdings,
      ideas: data.ideas,
      desks: data.desks,
      templates: data.templates,
      recent: data.recent,
    };
  });

export const getTimeframes = createServerFn({ method: "GET" })
  .validator((raw: unknown) => ({ symbol: cleanSymbol((raw as { symbol?: string })?.symbol) }))
  .handler(async ({ data }) => {
    const { multiTimeframe } = await import("./research.server");
    return multiTimeframe(data.symbol);
  });

export const runBacktest = createServerFn({ method: "POST" })
  .validator((raw: unknown): { symbol: string; interval: Interval; rule: "sma-cross" | "rsi"; params: { fast: number; slow: number; rsiPeriod: number; buy: number; sell: number; costBps: number } } => {
    const body = raw as { symbol?: string; interval?: string; rule?: string; fast?: unknown; slow?: unknown; rsiPeriod?: unknown; buy?: unknown; sell?: unknown; costBps?: unknown };
    const interval = String(body.interval ?? "1d");
    if (!INTERVALS.includes(interval as Interval)) throw new Error("Unknown timeframe");
    const rule = body.rule === "rsi" ? "rsi" : body.rule === "sma-cross" ? "sma-cross" : null;
    if (!rule) throw new Error("Choose a rule");
    const num = (value: unknown, fallback: number) => {
      const next = Number(value);
      return Number.isFinite(next) ? next : fallback;
    };
    return {
      symbol: cleanSymbol(body.symbol),
      interval: interval as Interval,
      rule,
      params: {
        fast: Math.min(50, Math.max(2, Math.round(num(body.fast, 10)))),
        slow: Math.min(200, Math.max(5, Math.round(num(body.slow, 30)))),
        rsiPeriod: Math.min(50, Math.max(2, Math.round(num(body.rsiPeriod, 14)))),
        buy: num(body.buy, 30),
        sell: num(body.sell, 70),
        costBps: Math.min(100, Math.max(0, num(body.costBps, 2))),
      },
    };
  })
  .handler(async ({ data }) => {
    const { runBacktest: run } = await import("./research.server");
    return run(data);
  });

export const getResearchReport = createServerFn({ method: "GET" })
  .validator((raw: unknown) => ({ symbol: cleanSymbol((raw as { symbol?: string })?.symbol) }))
  .handler(async ({ data }) => {
    const { researchReport } = await import("./research.server");
    return researchReport(data.symbol);
  });

export const getStrategies = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listStrategies } = await import("./research.server");
    return listStrategies(context.userId);
  });

export const saveStrategy = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { name?: string; symbol?: string; interval?: string; rule?: string; params?: string };
    return {
      name: String(body.name ?? ""),
      symbol: cleanSymbol(body.symbol),
      interval: String(body.interval ?? "1d"),
      rule: String(body.rule ?? ""),
      params: String(body.params ?? ""),
    };
  })
  .handler(async ({ context, data }) => {
    const { saveStrategy: save } = await import("./research.server");
    await save(context.userId, data);
    return { ok: true };
  });

export const deleteStrategy = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const id = Number((raw as { id?: unknown })?.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Unknown strategy");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { deleteStrategy: remove } = await import("./research.server");
    await remove(context.userId, data.id);
    return { ok: true };
  });

export const getCommunity = createServerFn({ method: "GET" }).handler(async () => {
  const { listPosts } = await import("./community.server");
  return listPosts(null);
});

export const getCommunityMine = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listPosts } = await import("./community.server");
    return listPosts(context.userId);
  });

export const createPost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { symbol?: string; title?: string; body?: string };
    return { symbol: cleanSymbol(body.symbol), title: String(body.title ?? ""), body: String(body.body ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { createPost: create } = await import("./community.server");
    await create(context.userId, data.symbol, data.title, data.body);
    return { ok: true };
  });

export const commentPost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { id?: unknown; body?: string };
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Unknown post");
    return { id, body: String(body.body ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { commentPost: comment } = await import("./community.server");
    await comment(context.userId, data.id, data.body);
    return { ok: true };
  });

export const togglePostLike = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const id = Number((raw as { id?: unknown })?.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Unknown post");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { toggleLike } = await import("./community.server");
    await toggleLike(context.userId, data.id);
    return { ok: true };
  });

export const reportPost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { id?: unknown; reason?: string };
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Unknown post");
    return { id, reason: String(body.reason ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { reportPost: report } = await import("./community.server");
    await report(context.userId, data.id, data.reason);
    return { ok: true };
  });

export const hidePost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const id = Number((raw as { id?: unknown })?.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Unknown post");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { hidePost: hide } = await import("./community.server");
    await hide(context.userId, data.id);
    return { ok: true };
  });

export const deletePost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const id = Number((raw as { id?: unknown })?.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Unknown post");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { deleteOwnPost } = await import("./community.server");
    await deleteOwnPost(context.userId, data.id);
    return { ok: true };
  });

export const getExperience = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { readExperience, resumePath } = await import("./experience.server");
    const experience = await readExperience(context.userId);
    return { ...experience, resume: experience.onboarded ? resumePath(experience) : "/setup" };
  });

export const saveExperience = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    if (!raw || typeof raw !== "object") throw new Error("Nothing to save");
    return raw as Record<string, unknown>;
  })
  .handler(async ({ context, data }) => {
    const { writeExperience } = await import("./experience.server");
    const markets = Array.isArray(data.markets) ? data.markets.map(String) : undefined;
    const patch = {
      ...(markets ? { markets } : {}),
      ...(data.mode === "beginner" || data.mode === "advanced" || data.mode === "professional" ? { mode: data.mode } : {}),
      ...(typeof data.locale === "string" && isLocale(data.locale) ? { locale: data.locale } : {}),
      ...(typeof data.timezone === "string" ? { timezone: data.timezone } : {}),
      ...(data.density === "compact" || data.density === "comfortable" ? { density: data.density } : {}),
      ...(data.font === "sm" || data.font === "md" || data.font === "lg" ? { font: data.font } : {}),
      ...(data.motion === "off" || data.motion === "full" ? { motion: data.motion } : {}),
      ...(typeof data.onboarded === "boolean" ? { onboarded: data.onboarded } : {}),
      ...(typeof data.tourDone === "boolean" ? { tourDone: data.tourDone } : {}),
      ...(typeof data.landing === "string" ? { landing: data.landing } : {}),
      ...(typeof data.lastPath === "string" ? { lastPath: data.lastPath } : {}),
    };
    return writeExperience(context.userId, patch as Partial<Experience>);
  });

export const getTickets = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listTickets } = await import("./experience.server");
    return listTickets(context.userId);
  });

export const createTicket = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { category?: string; subject?: string; body?: string };
    return { category: String(body.category ?? "other"), subject: String(body.subject ?? ""), body: String(body.body ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { createTicket: create } = await import("./experience.server");
    await create(context.userId, data.category, data.subject, data.body);
    return { ok: true };
  });

export const replyTicket = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { id?: unknown; body?: string };
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Unknown ticket");
    return { id, body: String(body.body ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { replyTicket: reply } = await import("./experience.server");
    await reply(context.userId, data.id, data.body);
    return { ok: true };
  });

export const setTicketStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((raw: unknown) => {
    const body = raw as { id?: unknown; status?: string };
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Unknown ticket");
    return { id, status: String(body.status ?? "") };
  })
  .handler(async ({ context, data }) => {
    const { setTicketStatus: setStatus } = await import("./experience.server");
    await setStatus(context.userId, data.id, data.status);
    return { ok: true };
  });





