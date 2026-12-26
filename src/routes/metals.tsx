import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { Quality } from "@/routes/index";
import { getBoard, getCandles, getNews } from "@/lib/api";
import { fmtPct } from "@/lib/format";
import { fmtDigits, type Candle } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/metals")({ component: MetalsPage });

function MetalsPage() {
  const board = usePoll("board", 20000, () => getBoard());
  const goldDay = usePoll("xau-d", 120000, () => getCandles({ data: { symbol: "XAUUSD", interval: "1d" } }));
  const silverDay = usePoll("xag-d", 120000, () => getCandles({ data: { symbol: "XAGUSD", interval: "1d" } }));
  const news = usePoll("news", 10 * 60_000, () => getNews());
  const quotes = board.data?.quotes ?? [];
  const gold = quotes.find((q) => q.symbol === "XAUUSD");
  const silver = quotes.find((q) => q.symbol === "XAGUSD");
  const gfut = quotes.find((q) => q.symbol === "GCF");
  const sfut = quotes.find((q) => q.symbol === "SIF");
  const ratio = gold?.mid && silver?.mid ? gold.mid / silver.mid : null;
  const basis = gold?.mid && gfut?.mid ? gfut.mid - gold.mid : null;
  const metalNews = (news.data?.items ?? []).filter((item) => item.topic === "gold" || item.topic === "silver").slice(0, 6);

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-xl space-y-4 px-3 py-4">
        <div>
          <h1 className="text-2xl font-semibold">Gold and silver</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted">
            Spot bid and ask come from the public quote when it answers. Candles are COMEX front-month futures because the chart source does not publish an OTC spot history. Futures and spot are different instruments.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/gold" className="inline-flex h-11 items-center rounded-md bg-gold px-4 text-sm font-semibold text-bg">Gold desk</Link>
            <Link to="/silver" className="inline-flex h-11 items-center rounded-md border border-line px-4 text-sm">Silver desk</Link>
          </div>
        </div>
        <section className="grid gap-3 lg:grid-cols-2">
          <Panel title="XAU/USD spot" quote={gold} candles={goldDay.data?.candles} note={goldDay.data?.note} />
          <Panel title="XAG/USD spot" quote={silver} candles={silverDay.data?.candles} note={silverDay.data?.note} />
        </section>
        <section className="grid gap-3 sm:grid-cols-3">
          <Stat label="Gold / silver ratio" value={ratio == null ? "—" : ratio.toFixed(2)} hint="Spot mids. Not a traded pair on this desk." />
          <Stat label="Gold futures minus spot" value={basis == null ? "—" : fmtDigits(basis, 2)} hint="GC last minus XAU mid. Different venues, not an executable basis." />
          <Stat label="Silver futures" value={sfut?.mid == null ? "—" : fmtDigits(sfut.mid, 3)} hint={sfut ? `${sfut.source}` : "Waiting for the futures print"} />
        </section>
        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Metals headlines</h2>
          <ul className="mt-2 divide-y divide-line">
            {metalNews.map((item) => (
              <li key={item.link} className="py-2 text-sm">
                <a href={item.link} target="_blank" rel="noreferrer" className="hover:text-gold">{item.title}</a>
                <div className="text-xs text-faint">{item.source} · {item.publishedAt.slice(0, 16).replace("T", " ")} UTC</div>
              </li>
            ))}
            {metalNews.length === 0 && <li className="py-2 text-sm text-muted">{news.error || "Headlines are loading."}</li>}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}

function Panel({ title, quote, candles, note }: { title: string; quote?: { symbol: string; mid: number | null; bid: number | null; ask: number | null; high: number | null; low: number | null; changePct: number | null; quality: "bbo" | "delayed" | "reference" | "unavailable"; source: string; spreadPips: number | null }; candles?: Candle[]; note?: string }) {
  const perf = performance(candles ?? []);
  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <Quality quote={quote as never} />
      </div>
      <p className="num mt-2 text-3xl">{quote?.mid == null ? "—" : fmtDigits(quote.mid, title.includes("XAG") ? 3 : 2)}</p>
      <p className={quote?.changePct != null && quote.changePct >= 0 ? "num text-up" : "num text-down"}>
        {quote?.changePct == null ? "Day change unpublished" : fmtPct(quote.changePct)}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div><dt className="text-muted">Bid / ask</dt><dd className="num">{quote?.bid == null ? "—" : fmtDigits(quote.bid, 2)} / {quote?.ask == null ? "—" : fmtDigits(quote.ask, 2)}</dd></div>
        <div><dt className="text-muted">Spread</dt><dd className="num">{quote?.spreadPips == null ? "Not published" : `${quote.spreadPips.toFixed(1)} pips`}</dd></div>
        <div><dt className="text-muted">Day high</dt><dd className="num">{quote?.high == null ? "—" : fmtDigits(quote.high, 2)}</dd></div>
        <div><dt className="text-muted">Day low</dt><dd className="num">{quote?.low == null ? "—" : fmtDigits(quote.low, 2)}</dd></div>
        <div><dt className="text-muted">1 month</dt><dd className="num">{perf.m1 == null ? "—" : fmtPct(perf.m1)}</dd></div>
        <div><dt className="text-muted">3 months</dt><dd className="num">{perf.m3 == null ? "—" : fmtPct(perf.m3)}</dd></div>
        <div><dt className="text-muted">Year to date</dt><dd className="num">{perf.ytd == null ? "—" : fmtPct(perf.ytd)}</dd></div>
        <div><dt className="text-muted">1 year</dt><dd className="num">{perf.y1 == null ? "—" : fmtPct(perf.y1)}</dd></div>
      </dl>
      {quote && (
        <Link to="/trade/$symbol" params={{ symbol: quote.symbol }} className="mt-3 inline-flex h-11 items-center text-sm text-gold">
          Open chart
        </Link>
      )}
      {note && <p className="mt-2 text-xs text-faint">{note}</p>}
    </article>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <h2 className="text-sm text-muted">{label}</h2>
      <p className="num mt-2 text-2xl">{value}</p>
      <p className="mt-1 text-xs text-faint">{hint}</p>
    </article>
  );
}

function performance(candles: Candle[]) {
  const last = candles.at(-1)?.close;
  const pct = (barsBack: number) => {
    const prev = candles.at(-1 - barsBack)?.close;
    if (!last || !prev) return null;
    return ((last - prev) / prev) * 100;
  };
  const year = new Date().getUTCFullYear();
  const first = candles.find((c) => new Date(c.time * 1000).getUTCFullYear() === year)?.close;
  return {
    m1: pct(21),
    m3: pct(63),
    y1: pct(252),
    ytd: last && first ? ((last - first) / first) * 100 : null,
  };
}
