import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { CandleChart } from "@/components/candle-chart";
import { cancelOrder, getBook, getCandles, getDashboard, getTape, placeOrder } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { cn } from "@/lib/cn";
import { fmt, fmtPct, fmtPx, fmtQty } from "@/lib/format";
import { FEE_RATE, INTERVALS, PAIRS, getPair, type Interval } from "@/lib/pairs";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/trade/$symbol")({ component: TradePage });

function TradePage() {
  const { symbol: raw } = Route.useParams();
  const symbol = raw.toUpperCase();
  const pair = getPair(symbol);
  const { user } = useCurrentUserState();
  const [interval, setInterval] = useState<Interval>("1h");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [orderType, setOrderType] = useState<"market" | "limit">("market");
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [stop, setStop] = useState("");
  const [take, setTake] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const markets = usePoll("trade-markets", 10000, () => import("@/lib/api").then((m) => m.getMarkets()));
  const candles = usePoll(`${symbol}:${interval}`, 15000, () => getCandles({ data: { symbol, interval } }));
  const book = usePoll(`book:${symbol}`, 5000, () => getBook({ data: { symbol } }));
  const tape = usePoll(`tape:${symbol}`, 5000, () => getTape({ data: { symbol } }));
  const account = usePoll(user ? `acct:${user.id}:${symbol}` : "signed-out", 10000, () =>
    user ? getDashboard() : Promise.resolve(null),
  );

  const ticker = markets.data?.tickers.find((item) => item.symbol === symbol);
  const holding = account.data?.holdings.find((item) => item.asset === pair?.base);
  const usdt = account.data?.usdtAvailable ?? 0;

  const estimate = useMemo(() => {
    const quantity = Number(qty);
    const px = orderType === "limit" ? Number(price) : ticker?.price ?? 0;
    if (!(quantity > 0) || !(px > 0)) return null;
    const quote = quantity * px;
    const fee = quote * FEE_RATE;
    return { quote, fee, total: side === "buy" ? quote + fee : quote - fee };
  }, [qty, price, orderType, ticker, side]);

  if (!pair) {
    return (
      <AppShell>
        <p className="text-muted">Unknown market. <Link to="/markets" className="text-gold">Back to markets</Link></p>
      </AppShell>
    );
  }

  function applyPercent(pct: number) {
    const px = orderType === "limit" ? Number(price) || ticker?.price || 0 : ticker?.price || 0;
    if (!(px > 0)) return;
    if (side === "buy") setQty(((usdt * pct) / (px * (1 + FEE_RATE))).toFixed(6));
    else setQty(((holding?.available ?? 0) * pct).toFixed(6));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) {
      toast.error("Sign in to place a paper order");
      return;
    }
    setSubmitting(true);
    try {
      const result = await placeOrder({
        data: {
          symbol,
          side,
          orderType,
          quantity: Number(qty),
          price: orderType === "limit" ? Number(price) : undefined,
          stopLoss: stop ? Number(stop) : undefined,
          takeProfit: take ? Number(take) : undefined,
        },
      });
      toast.success(result.status === "filled" ? "Order filled with virtual funds" : "Limit order working");
      setQty("");
      account.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Order rejected");
    } finally {
      setSubmitting(false);
    }
  }

  async function onCancel(id: number) {
    try {
      await cancelOrder({ data: { id } });
      toast.success("Order cancelled. Reserved funds released.");
      account.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel");
    }
  }

  return (
    <AppShell>
      <div className="rise space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <label className="text-xs text-muted">
              Market
              <select
                value={symbol}
                className="ml-2 h-11 rounded-md border border-line bg-surface px-2"
                onChange={(event) => {
                  window.location.assign(`/trade/${event.target.value}`);
                }}
              >
                {PAIRS.map((item) => (
                  <option key={item.symbol} value={item.symbol}>
                    {item.base}/{item.quote}
                  </option>
                ))}
              </select>
            </label>
            <p className="num mt-2 text-3xl">{ticker ? fmtPx(ticker.price) : "—"}</p>
            <p className={ticker && ticker.changePct >= 0 ? "num text-sm text-up" : "num text-sm text-down"}>
              {ticker ? fmtPct(ticker.changePct) : ""}
              <span className="ml-2 text-muted">
                H {ticker ? fmtPx(ticker.high) : "—"} · L {ticker ? fmtPx(ticker.low) : "—"} · Vol {ticker ? fmt(ticker.volume, 0) : "—"}
              </span>
            </p>
          </div>
          <span className="rounded-md border border-line px-2 py-1 text-xs uppercase text-muted">{markets.data?.source ?? "…"}</span>
        </div>
        {ticker && !ticker.enabled && <p className="text-sm text-down">This market is halted. New orders are rejected.</p>}
        <p className="text-xs text-faint">{candles.data?.note ?? markets.data?.note}</p>

        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_17rem_20rem]">
          <section className="min-w-0 rounded-lg border border-line bg-surface">
            <div className="flex gap-1 overflow-x-auto border-b border-line p-2">
              {INTERVALS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setInterval(item)}
                  className={cn("h-9 rounded-md px-3 text-sm", interval === item ? "bg-raised text-fg" : "text-muted")}
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="h-96">
              {candles.data ? <CandleChart candles={candles.data.candles} /> : <p className="p-4 text-sm text-muted">Loading chart…</p>}
            </div>
          </section>

          <section className="rounded-lg border border-line bg-surface p-3">
            <h2 className="text-sm font-semibold">Order book</h2>
            <p className="text-xs text-faint">{book.data?.source === "simulated" ? "Simulated depth" : "Public depth"}</p>
            <div className="mt-2 space-y-1 text-xs">
              {[...(book.data?.asks ?? [])].reverse().map((level) => (
                <div key={`a-${level.price}`} className="grid grid-cols-2">
                  <span className="num text-down">{fmtPx(level.price)}</span>
                  <span className="num text-right text-muted">{fmtQty(level.size)}</span>
                </div>
              ))}
              <div className="border-y border-line py-1 text-center num">{ticker ? fmtPx(ticker.price) : "—"}</div>
              {(book.data?.bids ?? []).map((level) => (
                <div key={`b-${level.price}`} className="grid grid-cols-2">
                  <span className="num text-up">{fmtPx(level.price)}</span>
                  <span className="num text-right text-muted">{fmtQty(level.size)}</span>
                </div>
              ))}
            </div>
            <h3 className="mt-4 text-sm font-semibold">Recent trades</h3>
            <ul className="mt-2 space-y-1 text-xs">
              {(tape.data?.trades ?? []).slice(0, 10).map((trade, index) => (
                <li key={`${trade.time}-${index}`} className="grid grid-cols-2">
                  <span className={trade.side === "buy" ? "num text-up" : "num text-down"}>{fmtPx(trade.price)}</span>
                  <span className="num text-right text-muted">{fmtQty(trade.quantity)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-lg border border-line bg-surface p-3">
            <div className="grid grid-cols-2 gap-1 rounded-md bg-bg p-1">
              {(["buy", "sell"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSide(item)}
                  className={cn(
                    "h-10 rounded-md text-sm font-semibold capitalize",
                    side === item && item === "buy" && "bg-up text-bg",
                    side === item && item === "sell" && "bg-down text-bg",
                    side !== item && "text-muted",
                  )}
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="mt-3 flex gap-2 text-sm">
              {(["market", "limit"] as const).map((item) => (
                <button key={item} type="button" onClick={() => setOrderType(item)} className={orderType === item ? "text-fg" : "text-muted"}>
                  {item === "market" ? "Market" : "Limit"}
                </button>
              ))}
            </div>
            {!user ? (
              <p className="mt-4 text-sm text-muted">
                Sign in to paper trade. <Link to="/login" className="text-gold">Sign in</Link>
              </p>
            ) : (
              <form className="mt-3 space-y-3" onSubmit={submit}>
                {orderType === "limit" && (
                  <label className="block text-sm text-muted">
                    Limit price
                    <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-fg" />
                  </label>
                )}
                <label className="block text-sm text-muted">
                  Quantity ({pair.base})
                  <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-fg" />
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {[0.25, 0.5, 0.75, 1].map((pct) => (
                    <button key={pct} type="button" onClick={() => applyPercent(pct)} className="h-9 rounded-md border border-line text-xs text-muted">
                      {pct * 100}%
                    </button>
                  ))}
                </div>
                {side === "buy" && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-muted">
                      Stop-loss
                      <input value={stop} onChange={(e) => setStop(e.target.value)} inputMode="decimal" className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-2 text-sm text-fg" />
                    </label>
                    <label className="text-xs text-muted">
                      Take-profit
                      <input value={take} onChange={(e) => setTake(e.target.value)} inputMode="decimal" className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-2 text-sm text-fg" />
                    </label>
                  </div>
                )}
                <p className="text-xs text-faint">
                  Fee 0.10%. {side === "buy" ? `Free USDT ${fmt(usdt)}` : `Free ${pair.base} ${fmtQty(holding?.available ?? 0)}`}
                  {estimate ? ` · Total ${fmt(estimate.total)} USDT` : ""}
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className={cn("h-11 w-full rounded-md font-semibold text-bg disabled:opacity-60", side === "buy" ? "bg-up" : "bg-down")}
                >
                  {submitting ? "Sending…" : side === "buy" ? "Buy" : "Sell"} · paper
                </button>
              </form>
            )}
          </section>
        </div>

        <section className="rounded-lg border border-line bg-surface p-3">
          <h2 className="text-sm font-semibold">Open orders</h2>
          {!user && <p className="mt-2 text-sm text-muted">Sign in to see your working orders.</p>}
          {user && (account.data?.openOrders.length ?? 0) === 0 && <p className="mt-2 text-sm text-muted">No working orders.</p>}
          <ul className="mt-2 divide-y divide-line text-sm">
            {account.data?.openOrders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className={order.side === "buy" ? "text-up" : "text-down"}>{order.side.toUpperCase()}</span>
                <span>{order.symbol}</span>
                <span className="num">{fmtQty(order.quantity)} @ {order.price ? fmtPx(order.price) : "MKT"}</span>
                <button type="button" className="h-9 rounded-md border border-line px-3 text-xs" onClick={() => void onCancel(order.id)}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
          {(account.data?.protections.length ?? 0) > 0 && (
            <div className="mt-3 text-sm">
              <h3 className="font-medium">Active protection</h3>
              <ul className="mt-1 text-muted">
                {account.data?.protections.map((guard) => (
                  <li key={guard.id}>
                    {guard.symbol} {fmtQty(guard.quantity)} · SL {guard.stopLoss ? fmtPx(guard.stopLoss) : "—"} · TP {guard.takeProfit ? fmtPx(guard.takeProfit) : "—"}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
