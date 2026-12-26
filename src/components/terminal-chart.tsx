import { useEffect, useMemo, useRef, useState } from "react";
import type { Candle } from "@/lib/instruments";
import {
  adx,
  atr,
  bollinger,
  cci,
  closes,
  ema,
  heikinAshi,
  ichimoku,
  macd,
  obv,
  rsi,
  sma,
  stochastic,
  toPoints,
  vwap,
  type Point,
} from "@/lib/indicators";

export type ChartType = "candle" | "hollow" | "heikin" | "line" | "area" | "bar";
export type DrawTool = "crosshair" | "hline" | "trend" | "fib";

type Anchor = { time: number; price: number };
type Drawing =
  | { id: string; kind: "hline"; price: number }
  | { id: string; kind: "trend"; a: Anchor; b: Anchor }
  | { id: string; kind: "fib"; a: Anchor; b: Anchor };

export type IndicatorId =
  | "sma"
  | "ema"
  | "vwap"
  | "bb"
  | "ichimoku"
  | "volume"
  | "volma"
  | "obv"
  | "rsi"
  | "macd"
  | "stoch"
  | "cci"
  | "adx"
  | "atr"
  | "bbw";

const CATALOG: { id: IndicatorId; label: string; osc: boolean; period: number }[] = [
  { id: "sma", label: "SMA", osc: false, period: 20 },
  { id: "ema", label: "EMA", osc: false, period: 21 },
  { id: "vwap", label: "VWAP", osc: false, period: 1 },
  { id: "bb", label: "Bollinger", osc: false, period: 20 },
  { id: "ichimoku", label: "Ichimoku", osc: false, period: 9 },
  { id: "volume", label: "Volume", osc: true, period: 20 },
  { id: "volma", label: "Vol MA", osc: true, period: 20 },
  { id: "obv", label: "OBV", osc: true, period: 20 },
  { id: "rsi", label: "RSI", osc: true, period: 14 },
  { id: "macd", label: "MACD", osc: true, period: 12 },
  { id: "stoch", label: "Stochastic", osc: true, period: 14 },
  { id: "cci", label: "CCI", osc: true, period: 20 },
  { id: "adx", label: "ADX", osc: true, period: 14 },
  { id: "atr", label: "ATR", osc: true, period: 14 },
  { id: "bbw", label: "BB width", osc: true, period: 20 },
];

type Settings = Record<IndicatorId, { on: boolean; period: number }>;

function defaultSettings(): Settings {
  return Object.fromEntries(CATALOG.map((item) => [item.id, { on: false, period: item.period }])) as Settings;
}

function loadSettings(): Settings {
  const base = defaultSettings();
  try {
    const raw = localStorage.getItem("tpe-indicators");
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    for (const item of CATALOG) {
      const row = parsed[item.id];
      if (!row) continue;
      base[item.id] = { on: Boolean(row.on), period: clampPeriod(row.period, item.period) };
    }
  } catch {
    /* ignore broken local settings */
  }
  return base;
}

function clampPeriod(value: number, fallback: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(200, Math.max(2, Math.round(value)));
}

const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

export function TerminalChart({
  symbol,
  candles,
  volumePublished,
  chartType,
  onChartType,
  compact = false,
}: {
  symbol: string;
  candles: Candle[];
  volumePublished: boolean;
  chartType: ChartType;
  onChartType: (next: ChartType) => void;
  compact?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{
    chart: {
      remove: () => void;
      takeScreenshot: () => HTMLCanvasElement;
      timeScale: () => {
        fitContent: () => void;
        timeToCoordinate: (t: number) => number | null;
        subscribeVisibleLogicalRangeChange: (cb: () => void) => void;
      };
      subscribeClick: (cb: (p: { point?: { x: number; y: number }; time?: unknown }) => void) => void;
      panes: () => { setStretchFactor: (n: number) => void }[];
    };
    price: {
      setData: (data: unknown[]) => void;
      coordinateToPrice: (y: number) => number | null;
      priceToCoordinate: (p: number) => number | null;
      createPriceLine: (o: object) => unknown;
      removePriceLine: (line: unknown) => void;
    };
    lines: { setData: (data: Point[]) => void }[];
    osc: { setData: (data: unknown[]) => void }[];
  } | null>(null);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [tool, setTool] = useState<DrawTool>("crosshair");
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [draft, setDraft] = useState<Anchor | null>(null);
  const priceLines = useRef<unknown[]>([]);
  const fitted = useRef(false);
  const [ready, setReady] = useState(0);
  const [tick, setTick] = useState(0);
  const [full, setFull] = useState(false);
  const toolRef = useRef(tool);
  const draftRef = useRef(draft);
  toolRef.current = tool;
  draftRef.current = draft;

  useEffect(() => {
    setSettings(loadSettings());
    try {
      const raw = localStorage.getItem(`tpe-draw:${symbol}`);
      setDrawings(raw ? (JSON.parse(raw) as Drawing[]) : []);
    } catch {
      setDrawings([]);
    }
    setDraft(null);
  }, [symbol]);

  useEffect(() => {
    localStorage.setItem("tpe-indicators", JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem(`tpe-draw:${symbol}`, JSON.stringify(drawings));
  }, [drawings, symbol]);

  const shown = useMemo(() => (chartType === "heikin" ? heikinAshi(candles) : candles), [candles, chartType]);
  const structure = useMemo(() => {
    const osc = CATALOG.filter((item) => item.osc && settings[item.id].on).map((item) => item.id);
    return `${chartType}|${osc.slice(0, 2).join(",")}|${CATALOG.filter((item) => !item.osc && settings[item.id].on)
      .map((item) => item.id)
      .join(",")}|${volumePublished ? 1 : 0}`;
  }, [chartType, settings, volumePublished]);

  const signature = `${shown.length}:${shown.at(-1)?.time ?? 0}:${shown.at(-1)?.close ?? 0}:${structure}`;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let dead = false;
    fitted.current = false;
    void (async () => {
      const lc = await import("lightweight-charts");
      if (dead || !hostRef.current) return;
      const styles = getComputedStyle(document.documentElement);
      const pick = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
      const bg = pick("--color-bg", "#090b0e");
      const muted = pick("--color-muted", "#8d98a5");
      const line = pick("--color-line", "#2c343d");
      const up = pick("--color-up", "#1f9d62");
      const down = pick("--color-down", "#d64555");
      const gold = pick("--color-gold", "#c6a15a");
      const fg = pick("--color-fg", "#e7ecef");
      const chart = lc.createChart(hostRef.current, {
        autoSize: true,
        layout: { background: { type: lc.ColorType.Solid, color: bg }, textColor: muted, fontFamily: "IBM Plex Sans, sans-serif" },
        grid: { vertLines: { color: line }, horzLines: { color: line } },
        crosshair: { mode: lc.CrosshairMode.Normal },
        rightPriceScale: { borderColor: line },
        timeScale: { borderColor: line, timeVisible: true, secondsVisible: false },
        handleScroll: true,
        handleScale: true,
      });
      const hollow = chartType === "hollow";
      const priceSeries =
        chartType === "line"
          ? chart.addSeries(lc.LineSeries, { color: fg, lineWidth: 2 })
          : chartType === "area"
            ? chart.addSeries(lc.AreaSeries, { lineColor: gold, topColor: "rgba(198,161,90,0.28)", bottomColor: "rgba(198,161,90,0.02)" })
            : chartType === "bar"
              ? chart.addSeries(lc.BarSeries, { upColor: up, downColor: down })
              : chart.addSeries(lc.CandlestickSeries, {
                  upColor: hollow ? "transparent" : up,
                  downColor: down,
                  borderUpColor: up,
                  borderDownColor: down,
                  wickUpColor: up,
                  wickDownColor: down,
                });
      const palette = [gold, fg, up, muted, down];
      const lines: { setData: (data: Point[]) => void }[] = [];
      const remember = (series: unknown) => {
        lines.push(series as { setData: (data: Point[]) => void });
      };
      let colorIndex = 0;
      const nextColor = () => palette[colorIndex++ % palette.length]!;
      const overlay = (id: IndicatorId) => settings[id].on && !CATALOG.find((item) => item.id === id)?.osc;
      if (overlay("sma")) remember(chart.addSeries(lc.LineSeries, { color: nextColor(), lineWidth: 1, priceLineVisible: false, lastValueVisible: false }));
      if (overlay("ema")) remember(chart.addSeries(lc.LineSeries, { color: nextColor(), lineWidth: 1, priceLineVisible: false, lastValueVisible: false }));
      if (overlay("vwap")) remember(chart.addSeries(lc.LineSeries, { color: nextColor(), lineWidth: 1, priceLineVisible: false, lastValueVisible: false }));
      if (overlay("bb")) {
        remember(chart.addSeries(lc.LineSeries, { color: muted, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }));
        remember(chart.addSeries(lc.LineSeries, { color: muted, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }));
      }
      if (overlay("ichimoku")) {
        for (let i = 0; i < 4; i += 1) {
          remember(chart.addSeries(lc.LineSeries, { color: i < 2 ? gold : muted, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }));
        }
      }
      const oscIds = CATALOG.filter((item) => item.osc && settings[item.id].on).slice(0, 2);
      const osc: { setData: (data: unknown[]) => void }[] = [];
      const rememberOsc = (series: unknown) => {
        osc.push(series as { setData: (data: unknown[]) => void });
      };
      oscIds.forEach((item, index) => {
        const pane = index + 1;
        if (item.id === "volume" || item.id === "volma") {
          rememberOsc(chart.addSeries(lc.HistogramSeries, { priceFormat: { type: "volume" } }, pane));
          if (item.id === "volma") rememberOsc(chart.addSeries(lc.LineSeries, { color: gold, lineWidth: 1, priceLineVisible: false }, pane));
        } else if (item.id === "macd") {
          rememberOsc(chart.addSeries(lc.HistogramSeries, {}, pane));
          rememberOsc(chart.addSeries(lc.LineSeries, { color: gold, lineWidth: 1, priceLineVisible: false }, pane));
          rememberOsc(chart.addSeries(lc.LineSeries, { color: fg, lineWidth: 1, priceLineVisible: false }, pane));
        } else if (item.id === "stoch") {
          rememberOsc(chart.addSeries(lc.LineSeries, { color: gold, lineWidth: 1 }, pane));
          rememberOsc(chart.addSeries(lc.LineSeries, { color: fg, lineWidth: 1, priceLineVisible: false }, pane));
        } else {
          rememberOsc(chart.addSeries(lc.LineSeries, { color: gold, lineWidth: 1 }, pane));
        }
      });
      chart.panes().forEach((pane, index) => pane.setStretchFactor(index === 0 ? 0.72 : 0.14));
      chart.subscribeClick((param) => {
        if (toolRef.current === "crosshair" || !param.point) return;
        const yPrice = priceSeries.coordinateToPrice(param.point.y);
        const time = typeof param.time === "number" ? param.time : null;
        if (yPrice == null || time == null) return;
        if (toolRef.current === "hline") {
          setDrawings((prev) => [...prev, { id: crypto.randomUUID(), kind: "hline", price: yPrice }]);
          return;
        }
        const anchor = { time, price: yPrice };
        if (!draftRef.current) {
          setDraft(anchor);
          return;
        }
        const a = draftRef.current;
        setDrawings((prev) => [
          ...prev,
          toolRef.current === "fib"
            ? { id: crypto.randomUUID(), kind: "fib", a, b: anchor }
            : { id: crypto.randomUUID(), kind: "trend", a, b: anchor },
        ]);
        setDraft(null);
      });
      chart.timeScale().subscribeVisibleLogicalRangeChange(() => setTick((n) => n + 1));
      apiRef.current = {
        chart: chart as never,
        price: priceSeries as never,
        lines,
        osc,
      };
      setReady((n) => n + 1);
    })();
    return () => {
      dead = true;
      priceLines.current = [];
      apiRef.current?.chart.remove();
      apiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structure, symbol]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || shown.length === 0) return;
    const styles = getComputedStyle(document.documentElement);
    const up = styles.getPropertyValue("--color-up").trim() || "#1f9d62";
    const down = styles.getPropertyValue("--color-down").trim() || "#d64555";
    const gold = styles.getPropertyValue("--color-gold").trim() || "#c6a15a";
    const values = closes(shown);
    if (chartType === "line" || chartType === "area") {
      api.price.setData(shown.map((c) => ({ time: c.time as never, value: c.close })));
    } else {
      api.price.setData(shown.map((c) => ({ time: c.time as never, open: c.open, high: c.high, low: c.low, close: c.close })));
    }
    const lineData: Point[][] = [];
    const pushLine = (series: (number | null)[]) => lineData.push(toPoints(shown, series));
    if (settings.sma.on) pushLine(sma(values, settings.sma.period));
    if (settings.ema.on) pushLine(ema(values, settings.ema.period));
    if (settings.vwap.on) pushLine(vwap(shown));
    if (settings.bb.on) {
      const bands = bollinger(values, settings.bb.period, 2);
      pushLine(bands.upper);
      pushLine(bands.lower);
    }
    if (settings.ichimoku.on) {
      const cloud = ichimoku(shown);
      lineData.push(cloud.tenkan, cloud.kijun, cloud.spanA, cloud.spanB);
    }
    api.lines.forEach((series, index) => series.setData(lineData[index] ?? []));

    const oscIds = CATALOG.filter((item) => item.osc && settings[item.id].on).slice(0, 2);
    const oscData: unknown[][] = [];
    for (const item of oscIds) {
      if (item.id === "volume" || item.id === "volma") {
        oscData.push(
          shown.map((c, i) => ({
            time: c.time,
            value: c.volume,
            color: i > 0 && c.close < shown[i - 1]!.close ? down : up,
          })),
        );
        if (item.id === "volma") oscData.push(toPoints(shown, sma(shown.map((c) => c.volume), settings.volma.period)));
      } else if (item.id === "obv") oscData.push(toPoints(shown, obv(shown)));
      else if (item.id === "rsi") oscData.push(toPoints(shown, rsi(values, settings.rsi.period)));
      else if (item.id === "macd") {
        const m = macd(values, 12, 26, 9);
        oscData.push(
          shown.map((c, i) => ({
            time: c.time,
            value: m.hist[i] ?? 0,
            color: (m.hist[i] ?? 0) >= 0 ? up : down,
          })),
        );
        oscData.push(toPoints(shown, m.line), toPoints(shown, m.signal));
      } else if (item.id === "stoch") {
        const s = stochastic(shown, settings.stoch.period, 3);
        oscData.push(toPoints(shown, s.k), toPoints(shown, s.d));
      } else if (item.id === "cci") oscData.push(toPoints(shown, cci(shown, settings.cci.period)));
      else if (item.id === "adx") oscData.push(toPoints(shown, adx(shown, settings.adx.period)));
      else if (item.id === "atr") oscData.push(toPoints(shown, atr(shown, settings.atr.period)));
      else if (item.id === "bbw") oscData.push(toPoints(shown, bollinger(values, settings.bbw.period).width));
    }
    api.osc.forEach((series, index) => series.setData((oscData[index] as never) ?? []));
    for (const line of priceLines.current) api.price.removePriceLine(line);
    priceLines.current = [];
    const addLine = (price: number, title: string, color: string) => {
      priceLines.current.push(
        api.price.createPriceLine({ price, color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title }),
      );
    };
    drawings.forEach((drawing) => {
      if (drawing.kind === "hline") addLine(drawing.price, "H", up);
      if (drawing.kind === "fib") {
        FIB.forEach((ratio) => {
          addLine(drawing.b.price + (drawing.a.price - drawing.b.price) * ratio, String(ratio), gold);
        });
      }
    });
    if (!fitted.current) {
      api.chart.timeScale().fitContent();
      fitted.current = true;
    }
  }, [signature, drawings, settings, chartType, shown, ready]);

  const trends = drawings.filter((d) => d.kind === "trend") as Extract<Drawing, { kind: "trend" }>[];
  const coords = trends
    .map((d) => {
      const api = apiRef.current;
      if (!api) return null;
      const x1 = api.chart.timeScale().timeToCoordinate(d.a.time);
      const x2 = api.chart.timeScale().timeToCoordinate(d.b.time);
      const y1 = api.price.priceToCoordinate(d.a.price);
      const y2 = api.price.priceToCoordinate(d.b.price);
      if (x1 == null || x2 == null || y1 == null || y2 == null) return null;
      return { id: d.id, x1, x2, y1, y2 };
    })
    .filter((row): row is { id: string; x1: number; x2: number; y1: number; y2: number } => row != null);

  const hiddenOsc = CATALOG.filter((item) => item.osc && settings[item.id].on).slice(2);
  const vwapOff = settings.vwap.on && !volumePublished;

  function shot() {
    const canvas = apiRef.current?.chart.takeScreenshot();
    if (!canvas) return;
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `${symbol}-chart.png`;
    link.click();
  }

  async function toggleFull() {
    const node = wrapRef.current;
    if (!node) return;
    if (!document.fullscreenElement) {
      await node.requestFullscreen();
      setFull(true);
    } else {
      await document.exitFullscreen();
      setFull(false);
    }
  }

  return (
    <div ref={wrapRef} className="flex h-full min-h-0 flex-col bg-bg">
      {!compact && (
        <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1">
          {(["candle", "hollow", "heikin", "bar", "line", "area"] as ChartType[]).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => onChartType(kind)}
              className={kind === chartType ? "h-9 rounded-md bg-raised px-2 text-xs text-fg" : "h-9 rounded-md px-2 text-xs text-muted"}
            >
              {kind === "candle" ? "Candle" : kind === "hollow" ? "Hollow" : kind === "heikin" ? "Heikin" : kind === "bar" ? "Bar" : kind === "line" ? "Line" : "Area"}
            </button>
          ))}
          <span className="mx-1 h-4 w-px bg-line" />
          {(["crosshair", "hline", "trend", "fib"] as DrawTool[]).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => {
                setTool(kind);
                setDraft(null);
              }}
              className={kind === tool ? "h-9 rounded-md bg-raised px-2 text-xs text-gold" : "h-9 rounded-md px-2 text-xs text-muted"}
            >
              {kind === "crosshair" ? "Cross" : kind === "hline" ? "H-line" : kind === "trend" ? "Trend" : "Fib"}
            </button>
          ))}
          <button type="button" onClick={() => { setDrawings([]); setDraft(null); }} className="h-9 rounded-md px-2 text-xs text-muted">
            Clear
          </button>
          <button type="button" onClick={shot} className="h-9 rounded-md px-2 text-xs text-muted">
            Shot
          </button>
          <button type="button" onClick={() => void toggleFull()} className="h-9 rounded-md px-2 text-xs text-muted">
            {full ? "Exit" : "Full"}
          </button>
          {draft && <span className="text-xs text-gold">Click the second point</span>}
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        <div ref={hostRef} className="h-full w-full" />
        <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
          {coords.map((line) => (
            <line key={`${line.id}-${tick}`} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke="var(--color-gold)" strokeWidth="1.5" />
          ))}
        </svg>
      </div>
      {!compact && (
        <div className="flex max-h-28 flex-wrap gap-1 overflow-auto border-t border-line px-2 py-2">
          {CATALOG.map((item) => (
            <label key={item.id} className="flex h-9 items-center gap-1 rounded-md border border-line px-2 text-xs text-muted">
              <input
                type="checkbox"
                checked={settings[item.id].on}
                onChange={(event) =>
                  setSettings((prev) => ({ ...prev, [item.id]: { ...prev[item.id], on: event.target.checked } }))
                }
              />
              {item.label}
              {item.id !== "vwap" && item.id !== "ichimoku" && item.id !== "macd" && item.id !== "volume" && (
                <input
                  value={settings[item.id].period}
                  onChange={(event) =>
                    setSettings((prev) => ({
                      ...prev,
                      [item.id]: { ...prev[item.id], period: clampPeriod(Number(event.target.value), item.period) },
                    }))
                  }
                  className="num h-7 w-12 rounded-sm border border-line bg-bg px-1 text-fg"
                  inputMode="numeric"
                  aria-label={`${item.label} period`}
                />
              )}
            </label>
          ))}
          {hiddenOsc.length > 0 && <span className="self-center text-xs text-faint">Only two lower panels are drawn.</span>}
          {vwapOff && <span className="self-center text-xs text-faint">VWAP needs published volume.</span>}
          {chartType === "heikin" && <span className="self-center text-xs text-faint">Heikin Ashi is a transformed series. Indicators follow the plotted bars.</span>}
        </div>
      )}
    </div>
  );
}
