import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { TerminalChart, type ChartType } from "@/components/terminal-chart";
import { Quality } from "@/routes/index";
import { closePosition, getBoard, getCandles, getDashboard, placeOrder, saveChartTemplate, savePrefs, touchRecent } from "@/lib/api";
import { readFrame, ruleSummary } from "@/lib/analysis";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt, fmtPct } from "@/lib/format";
import { INTERVALS, fmtDigits, getInstrument, notionalUsd, pipValueUsd, type Interval } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/trade/$symbol")({ component: TradePage });

function TradePage() {
  const { symbol } = Route.useParams();
  const inst = getInstrument(symbol);
  const { user } = useCurrentUserState();
  const [interval, setInterval] = useState<Interval>("1h");
  const [chartType, setChartType] = useState<ChartType>("candle");
  const [layout, setLayout] = useState<1 | 2 | 4>(1);
  const chartReady = useRef(false);
  useEffect(() => {
    const saved = localStorage.getItem("tpe-chart-type");
    if (saved === "candle" || saved === "hollow" || saved === "heikin" || saved === "line" || saved === "area" || saved === "bar" || saved === "baseline" || saved === "renko") {
      setChartType(saved);
    }
  }, []);
  useEffect(() => {
    if (!chartReady.current) {
      chartReady.current = true;
      return;
    }
    localStorage.setItem("tpe-chart-type", chartType);
  }, [chartType]);
  useEffect(() => {
    if (!user || !inst) return;
    void touchRecent({ data: { symbol: inst.symbol } }).catch(() => undefined);
  }, [user?.id, inst?.symbol]);
  const board = usePoll("board", 20000, () => getBoard());
  const candles = usePoll(`${symbol}:${interval}`, 30000, () => getCandles({ data: { symbol, interval } }));
  const book = usePoll(user ? `${user.id}:book` : "off", 20000, () => (user ? getDashboard() : Promise.resolve(null)));
  const quote = board.data?.quotes.find((row) => row.symbol === symbol);
  const mids = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of board.data?.quotes ?? []) if (row.mid) map[row.symbol] = row.mid;
    return map;
  }, [board.data]);
  const watch = (board.data?.quotes ?? []).filter((row) =>
    ["XAUUSD", "XAGUSD", "EURUSD", "GBPUSD", "USDJPY", "USDCHF", "AUDUSD", "USDCAD", "GCF", "SIF"].includes(row.symbol) ||
    (book.data?.favorites ?? []).includes(row.symbol),
  );
  const read = candles.data ? readFrame(interval, candles.data.candles) : null;

  if (!inst) {
    return (
      <AppShell>
        <p className="p-6 text-sm">That symbol is not on this desk. <Link to="/markets" className="text-gold">Browse markets</Link></p>
      </AppShell>
    );
  }

  const slots = layout === 1 ? [symbol] : layout === 2 ? [symbol, symbol === "XAUUSD" ? "XAGUSD" : "XAUUSD"] : [symbol, "EURUSD", "XAUUSD", "USDJPY"];

  return (
    <AppShell>
      <div className="grid min-w-0 lg:grid-cols-[16rem_minmax(0,1fr)_20rem]">
        <aside className="hidden border-r border-line lg:block">
          <p className="px-3 py-2 text-xs uppercase tracking-wide text-faint">Watchlist</p>
          <ul>
            {watch.map((row) => (
              <li key={row.symbol}>
                <Link to="/trade/$symbol" params={{ symbol: row.symbol }} className={row.symbol === symbol ? "flex items-center justify-between bg-raised px-3 py-2 text-sm" : "flex items-center justify-between px-3 py-2 text-sm"}>
                  <span>{row.display}</span>
                  <span className="text-right">
                    <span className="num block">{row.mid == null ? "—" : fmtDigits(row.mid, instOf(row.symbol))}</span>
                    <span className={row.changePct != null && row.changePct >= 0 ? "num text-xs text-up" : "num text-xs text-down"}>{row.changePct == null ? "" : fmtPct(row.changePct)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </aside>
        <section className="min-w-0 overflow-hidden border-r border-line">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <div>
              <h1 className="text-lg font-semibold">{inst.display}</h1>
              <p className="text-xs text-muted">{inst.name}</p>
            </div>
            <p className="num text-xl">{quote?.mid == null ? "—" : fmtDigits(quote.mid, inst.digits)}</p>
            <Quality quote={quote} />
            <span className="text-xs text-muted">{quote?.session}</span>
            <div className="ml-auto flex min-w-0 max-w-full gap-1 overflow-x-auto">
              {INTERVALS.map((item) => (
                <button key={item} type="button" onClick={() => setInterval(item)} className={item === interval ? "h-9 rounded-md bg-raised px-2 text-xs" : "h-9 rounded-md px-2 text-xs text-muted"}>
                  {item}
                </button>
              ))}
              {([1, 2, 4] as const).map((n) => (
                <button key={n} type="button" onClick={() => setLayout(n)} className={layout === n ? "h-9 rounded-md bg-raised px-2 text-xs" : "h-9 rounded-md px-2 text-xs text-muted"}>
                  {n}
                </button>
              ))}
              <button
                type="button"
                className="h-9 shrink-0 rounded-md px-2 text-xs text-muted"
                onClick={() => {
                  if (!user) {
                    toast.error("Sign in to keep a layout on the account");
                    return;
                  }
                  const payload = JSON.stringify({ symbol, interval, chartType, layout });
                  void savePrefs({ data: { chartLayout: payload } })
                    .then(() => toast.success("Layout saved on this account. Drawings stay in this browser."))
                    .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not save"));
                }}
              >
                Save
              </button>
              <button
                type="button"
                className="h-9 shrink-0 rounded-md px-2 text-xs text-muted"
                onClick={() => {
                  if (!user) {
                    toast.error("Sign in to keep a template on the account");
                    return;
                  }
                  const name = window.prompt("Template name", `${inst.display} ${interval}`);
                  if (!name) return;
                  void saveChartTemplate({ data: { name, payload: JSON.stringify({ symbol, interval, chartType, layout }) } })
                    .then(() => toast.success("Template saved on this account"))
                    .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not save the template"));
                }}
              >
                Template
              </button>
              <button
                type="button"
                className="h-9 shrink-0 rounded-md px-2 text-xs text-muted"
                onClick={() => {
                  const raw = book.data?.chartLayout;
                  if (!raw) {
                    toast.error(user ? "No layout saved on this account" : "Sign in to restore a layout");
                    return;
                  }
                  try {
                    const saved = JSON.parse(raw) as { symbol?: string; interval?: Interval; chartType?: ChartType; layout?: 1 | 2 | 4 };
                    if (saved.interval && INTERVALS.includes(saved.interval)) setInterval(saved.interval);
                    if (saved.chartType) setChartType(saved.chartType);
                    if (saved.layout === 1 || saved.layout === 2 || saved.layout === 4) setLayout(saved.layout);
                    if (saved.symbol && saved.symbol !== symbol) {
                      window.location.assign(`/trade/${saved.symbol}`);
                    }
                    toast.success("Layout restored");
                  } catch {
                    toast.error("The saved layout could not be read");
                  }
                }}
              >
                Restore
              </button>
            </div>
          </div>
          <div className="flex gap-2 overflow-x-auto border-b border-line px-3 py-2 lg:hidden">
            {watch.map((row) => (
              <Link key={row.symbol} to="/trade/$symbol" params={{ symbol: row.symbol }} className={row.symbol === symbol ? "shrink-0 rounded-md bg-raised px-3 py-2 text-sm" : "shrink-0 rounded-md px-3 py-2 text-sm text-muted"}>
                {row.display}
              </Link>
            ))}
          </div>
          <PriceAlert symbol={symbol} mid={quote?.mid ?? null} />
          <div className="grid min-w-0 gap-px bg-line" style={{ gridTemplateColumns: layout === 1 ? "minmax(0,1fr)" : "minmax(0,1fr) minmax(0,1fr)" }}>
            {slots.slice(0, layout).map((slot, index) => (
              <ChartSlot key={`${slot}-${index}`} symbol={slot} interval={interval} chartType={chartType} onChartType={setChartType} primary={index === 0} />
            ))}
          </div>
          {candles.error && <p className="px-3 py-2 text-sm text-down">{candles.error}</p>}
          {candles.data && <p className="px-3 py-2 text-xs text-faint">{candles.data.note}</p>}
          {read && <p className="px-3 pb-3 text-xs text-muted">{ruleSummary(inst.display, read, candles.data?.candles ?? [])}</p>}
        </section>
        <Ticket symbol={symbol} quote={quote} mids={mids} book={book.data} signedIn={Boolean(user)} onDone={() => book.reload()} />
      </div>
    </AppShell>
  );
}

function instOf(symbol: string) {
  return getInstrument(symbol)?.digits ?? 2;
}

function PriceAlert({ symbol, mid }: { symbol: string; mid: number | null }) {
  const key = `tpe-alerts:${symbol}`;
  const [price, setPrice] = useState("");
  const [alerts, setAlerts] = useState<{ id: string; price: number; fired: boolean }[]>([]);
  const last = useRef<number | null>(null);
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      setAlerts(raw ? (JSON.parse(raw) as { id: string; price: number; fired: boolean }[]) : []);
    } catch {
      setAlerts([]);
    }
    last.current = null;
  }, [key]);
  useEffect(() => {
    if (mid == null) return;
    const prev = last.current;
    last.current = mid;
    if (prev == null || prev === mid) return;
    let changed = false;
    const next = alertsRef.current.map((alert) => {
      if (alert.fired) return alert;
      const crossed = (prev - alert.price) * (mid - alert.price) <= 0;
      if (!crossed) return alert;
      changed = true;
      toast(`${symbol} crossed ${alert.price}`, { description: "Desk alert. It fires when this page refreshes, not as a broker alert." });
      return { ...alert, fired: true };
    });
    if (changed) {
      setAlerts(next);
      localStorage.setItem(key, JSON.stringify(next));
    }
  }, [key, mid, symbol]);
  return (
    <form
      className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        const level = Number(price);
        if (!Number.isFinite(level) || level <= 0) return;
        const next = [...alerts, { id: crypto.randomUUID(), price: level, fired: false }];
        setAlerts(next);
        localStorage.setItem(key, JSON.stringify(next));
        setPrice("");
      }}
    >
      <span className="text-xs text-faint">Price alert</span>
      <input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" placeholder="Level" aria-label="Alert price" className="num h-9 w-28 rounded-md border border-line bg-bg px-2 text-sm" />
      <button type="submit" className="h-9 rounded-md bg-raised px-3 text-xs">Set</button>
      {alerts.filter((alert) => !alert.fired).map((alert) => (
        <button
          key={alert.id}
          type="button"
          className="h-9 rounded-md border border-line px-2 text-xs text-muted"
          onClick={() => {
            const next = alerts.filter((item) => item.id !== alert.id);
            setAlerts(next);
            localStorage.setItem(key, JSON.stringify(next));
          }}
        >
          {alert.price} ×
        </button>
      ))}
    </form>
  );
}

function ChartSlot({
  symbol,
  interval,
  chartType,
  onChartType,
  primary,
}: {
  symbol: string;
  interval: Interval;
  chartType: ChartType;
  onChartType: (next: ChartType) => void;
  primary: boolean;
}) {
  const candles = usePoll(`slot:${symbol}:${interval}`, 30000, () => getCandles({ data: { symbol, interval } }));
  return (
    <div className={primary ? "chart-stage bg-bg" : "chart-stage-sm bg-bg"}>
      {!primary && (
        <Link to="/trade/$symbol" params={{ symbol }} className="block px-2 pt-1 text-xs text-muted">
          {getInstrument(symbol)?.display ?? symbol}
        </Link>
      )}
      {candles.data && (
        <TerminalChart
          symbol={symbol}
          candles={candles.data.candles}
          volumePublished={candles.data.volumePublished}
          chartType={chartType}
          onChartType={onChartType}
          compact={!primary}
        />
      )}
      {!candles.data && <p className="p-3 text-xs text-muted">{candles.error || "Loading candles…"}</p>}
    </div>
  );
}

function Ticket({
  symbol,
  quote,
  mids,
  book,
  signedIn,
  onDone,
}: {
  symbol: string;
  quote?: { bid: number | null; ask: number | null; mid: number | null; spreadPips: number | null; quality: string; source: string; asOf: string | null; enabled?: boolean };
  mids: Record<string, number>;
  book: Awaited<ReturnType<typeof getDashboard>> | null;
  signedIn: boolean;
  onDone: () => void;
}) {
  const inst = getInstrument(symbol)!;
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [orderType, setOrderType] = useState<"market" | "limit" | "stop">("market");
  const [units, setUnits] = useState(inst.marginClass === "fx" ? "1000" : "1");
  const [price, setPrice] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [leverage, setLeverage] = useState(String(Math.min(inst.maxLeverage, book?.defaultLeverage || 30)));
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const qty = Number(units);
  const ref = orderType === "market" ? (side === "buy" ? quote?.ask ?? quote?.mid : quote?.bid ?? quote?.mid) : Number(price);
  const notion = ref && qty > 0 ? notionalUsd(inst, ref, qty, mids) : null;
  const lev = Math.min(inst.maxLeverage, Math.max(1, Number(leverage) || 1));
  const margin = notion != null ? notion / lev : null;
  const pip = pipValueUsd(inst, mids, qty);
  const stopDist = stopLoss && ref ? Math.abs(ref - Number(stopLoss)) / inst.pip : null;
  const risk = stopDist && pip ? stopDist * (pip / qty) * qty : null;

  async function submit() {
    setPending(true);
    try {
      const result = await placeOrder({
        data: {
          symbol,
          side,
          orderType,
          quantity: qty,
          price: orderType === "market" ? undefined : Number(price),
          stopLoss: stopLoss ? Number(stopLoss) : undefined,
          takeProfit: takeProfit ? Number(takeProfit) : undefined,
          leverage: lev,
          confirmed: true,
        },
      });
      toast.success(result.message);
      setConfirm(false);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Order rejected");
    } finally {
      setPending(false);
    }
  }

  const open = (book?.positions ?? []).filter((row) => row.symbol === symbol);

  return (
    <aside className="space-y-3 p-3">
      <div className="rounded-lg border border-line bg-surface p-3 text-sm">
        <div className="flex justify-between"><span className="text-muted">Bid</span><span className="num">{quote?.bid == null ? "—" : fmtDigits(quote.bid, inst.digits)}</span></div>
        <div className="flex justify-between"><span className="text-muted">Ask</span><span className="num">{quote?.ask == null ? "—" : fmtDigits(quote.ask, inst.digits)}</span></div>
        <div className="flex justify-between"><span className="text-muted">Spread</span><span className="num">{quote?.spreadPips == null ? "Not published" : `${quote.spreadPips.toFixed(1)} pips`}</span></div>
        <p className="mt-2 text-xs text-faint">{quote?.source}. {quote?.asOf ? `As of ${quote.asOf.slice(11, 19)} UTC.` : ""} Market orders are not sent to a broker.</p>
      </div>
      {!signedIn && (
        <p className="text-sm text-muted">
          <Link to="/login" className="text-gold">Sign in</Link> to paper-trade this name. Charts stay available either way.
        </p>
      )}
      {signedIn && (
        <form
          className="space-y-2 rounded-lg border border-line bg-surface p-3"
          onSubmit={(event) => {
            event.preventDefault();
            setConfirm(true);
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setSide("buy")} className={side === "buy" ? "h-11 rounded-md bg-up font-semibold text-bg" : "h-11 rounded-md border border-line"}>Buy</button>
            <button type="button" onClick={() => setSide("sell")} className={side === "sell" ? "h-11 rounded-md bg-down font-semibold text-bg" : "h-11 rounded-md border border-line"}>Sell</button>
          </div>
          <div className="grid grid-cols-3 gap-1 text-xs">
            {(["market", "limit", "stop"] as const).map((kind) => (
              <button key={kind} type="button" onClick={() => setOrderType(kind)} className={orderType === kind ? "h-9 rounded-md bg-raised capitalize" : "h-9 rounded-md text-muted capitalize"}>
                {kind}
              </button>
            ))}
          </div>
          <label className="block text-xs text-muted">Units ({inst.lot.toLocaleString("en-US")} = 1 standard lot)
            <input value={units} onChange={(e) => setUnits(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-sm" inputMode="decimal" />
          </label>
          {orderType !== "market" && (
            <label className="block text-xs text-muted">{orderType === "limit" ? "Limit price" : "Stop price"}
              <input value={price} onChange={(e) => setPrice(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-sm" inputMode="decimal" />
            </label>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs text-muted">Stop-loss
              <input value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-sm" inputMode="decimal" />
            </label>
            <label className="block text-xs text-muted">Take-profit
              <input value={takeProfit} onChange={(e) => setTakeProfit(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-sm" inputMode="decimal" />
            </label>
          </div>
          <label className="block text-xs text-muted">Leverage (max {inst.maxLeverage})
            <input value={leverage} onChange={(e) => setLeverage(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-sm" inputMode="numeric" />
          </label>
          <p className="text-xs text-muted">
            Notional {notion == null ? "—" : `${fmt(notion)} USD`} · Margin {margin == null ? "—" : `${fmt(margin)} USD`}
            {risk != null ? ` · Risk to stop ${fmt(risk)} USD` : ""}
            {pip != null ? ` · Pip value ${fmt(pip, 2)} USD` : ""}
          </p>
          <p className="text-xs text-faint">Free margin {book ? `${fmt(book.freeMargin)} USD` : "—"}. Virtual funds only.</p>
          <button type="submit" disabled={quote?.quality === "unavailable" || quote?.enabled === false} className="h-11 w-full rounded-md bg-gold font-semibold text-bg disabled:opacity-50">
            Review paper {side}
          </button>
        </form>
      )}
      {confirm && (
        <div className="rounded-lg border border-gold/50 bg-surface p-3 text-sm">
          <p>Confirm a paper {side} {orderType} of {units} units of {inst.display}. No real money moves and no broker receives this order.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={pending} onClick={() => void submit()} className="h-11 flex-1 rounded-md bg-gold font-semibold text-bg">{pending ? "Sending…" : "Confirm"}</button>
            <button type="button" onClick={() => setConfirm(false)} className="h-11 flex-1 rounded-md border border-line">Cancel</button>
          </div>
        </div>
      )}
      <div>
        <h2 className="text-sm font-semibold">Open on this name</h2>
        <ul className="mt-1 space-y-2 text-sm">
          {open.map((row) => (
            <li key={row.id} className="rounded-md border border-line p-2">
              <div className="flex justify-between"><span className="capitalize">{row.side}</span><span className={row.pnl != null && row.pnl >= 0 ? "num text-up" : "num text-down"}>{row.pnl == null ? "—" : fmt(row.pnl)}</span></div>
              <p className="num text-xs text-muted">{row.quantity} @ {fmtDigits(row.entry, inst.digits)} → {row.mark == null ? "—" : fmtDigits(row.mark, inst.digits)}</p>
              <button type="button" className="mt-1 h-9 text-xs text-gold" onClick={() => void closePosition({ data: { id: row.id } }).then(onDone).catch((err) => toast.error(err instanceof Error ? err.message : "Close failed"))}>
                Close at published price
              </button>
            </li>
          ))}
          {open.length === 0 && <li className="text-xs text-faint">No open paper position.</li>}
        </ul>
      </div>
    </aside>
  );
}
