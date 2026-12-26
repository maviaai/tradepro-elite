import { Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { tone } from "@/components/quote-bits";
import { Quality } from "@/routes/index";
import { getBoard, getCandles, getNews } from "@/lib/api";
import { fmtPct } from "@/lib/format";
import { fmtDigits, getInstrument, type Candle } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export function MetalDesk({ symbol }: { symbol: "XAUUSD" | "XAGUSD" }) {
  const inst = getInstrument(symbol)!;
  const future = symbol === "XAUUSD" ? "GCF" : "SIF";
  const topic = symbol === "XAUUSD" ? "gold" : "silver";
  const board = usePoll("board", 20000, () => getBoard());
  const day = usePoll(`${symbol}-d`, 120000, () => getCandles({ data: { symbol, interval: "1d" } }));
  const news = usePoll("news", 10 * 60_000, () => getNews());
  const quote = board.data?.quotes.find((row) => row.symbol === symbol);
  const fut = board.data?.quotes.find((row) => row.symbol === future);
  const other = board.data?.quotes.find((row) => row.symbol === (symbol === "XAUUSD" ? "XAGUSD" : "XAUUSD"));
  const ratio = quote?.mid && other?.mid ? (symbol === "XAUUSD" ? quote.mid / other.mid : other.mid / quote.mid) : null;
  const basis = quote?.mid && fut?.mid ? fut.mid - quote.mid : null;
  const perf = windowPerformance(day.data?.candles ?? []);
  const headlines = (news.data?.items ?? []).filter((item) => item.topic === topic).slice(0, 6);
  const digits = inst.digits;

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-lg space-y-4 px-3 py-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="kicker">{topic}</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">{inst.name}</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              Bid and ask are the published spot quote when the feed answers. The candle history is the COMEX front month, not an OTC spot series. Futures and spot are different instruments.
            </p>
          </div>
          <Link to="/trade/$symbol" params={{ symbol }} className="inline-flex h-11 items-center rounded-md bg-gold px-4 text-sm font-semibold text-bg">
            Open chart
          </Link>
        </div>
        {board.error && <p className="text-sm text-down">{board.error}</p>}
        <section className="panel p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">{inst.display}</h2>
            <Quality quote={quote} />
          </div>
          <p className="num mt-3 text-4xl tracking-tight">{quote?.mid == null ? "—" : fmtDigits(quote.mid, digits)}</p>
          <p className={tone(quote?.changePct)}>{quote?.changePct == null ? "Day change unpublished" : fmtPct(quote.changePct)}</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Fact label="Bid" value={quote?.bid == null ? "—" : fmtDigits(quote.bid, digits)} />
            <Fact label="Ask" value={quote?.ask == null ? "—" : fmtDigits(quote.ask, digits)} />
            <Fact label="Spread" value={quote?.spreadPips == null ? "Not published" : `${quote.spreadPips.toFixed(1)} pips`} />
            <Fact label="Day range" value={quote?.low == null || quote?.high == null ? "—" : `${fmtDigits(quote.low, digits)} – ${fmtDigits(quote.high, digits)}`} />
          </dl>
          {quote?.source && <p className="mt-3 text-xs text-faint">{quote.source}{quote.asOf ? ` · ${quote.asOf.slice(0, 16).replace("T", " ")} UTC` : ""}</p>}
        </section>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="1 month" value={perf.m1 == null ? "—" : fmtPct(perf.m1)} />
          <Stat label="3 months" value={perf.m3 == null ? "—" : fmtPct(perf.m3)} />
          <Stat label="Year to date" value={perf.ytd == null ? "—" : fmtPct(perf.ytd)} />
          <Stat label="1 year" value={perf.y1 == null ? "—" : fmtPct(perf.y1)} />
        </section>
        <section className="grid gap-3 lg:grid-cols-3">
          <Stat label="Gold / silver ratio" value={ratio == null ? "—" : ratio.toFixed(2)} hint="Spot mids. Not a traded pair on this desk." />
          <Stat label="Futures minus spot" value={basis == null ? "—" : fmtDigits(basis, digits)} hint="Different venues. Not an executable basis." />
          <Stat label="Front-month future" value={fut?.mid == null ? "—" : fmtDigits(fut.mid, digits)} hint={fut?.source ?? "Waiting for the futures print"} />
        </section>
        <section className="panel p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Headlines</h2>
            <Link to="/news" className="text-sm text-gold">All news</Link>
          </div>
          <ul className="mt-2 divide-y divide-line">
            {headlines.map((item) => (
              <li key={item.link} className="py-2 text-sm">
                <a href={item.link} target="_blank" rel="noreferrer" className="hover:text-gold">{item.title}</a>
                <div className="text-xs text-faint">{item.source} · {item.publishedAt.slice(0, 16).replace("T", " ")} UTC</div>
              </li>
            ))}
            {headlines.length === 0 && <li className="py-2 text-sm text-muted">{news.error || "Headlines are loading."}</li>}
          </ul>
          {day.data?.note && <p className="mt-3 text-xs text-faint">{day.data.note}</p>}
        </section>
      </div>
    </AppShell>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="num mt-1">{value}</dd>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <article className="panel p-4">
      <h2 className="text-sm text-muted">{label}</h2>
      <p className="num mt-2 text-2xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-faint">{hint}</p>}
    </article>
  );
}

function windowPerformance(candles: Candle[]) {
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
