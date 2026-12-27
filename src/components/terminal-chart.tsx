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
  pivotLevels,
  renkoBricks,
  rsi,
  sma,
  stochastic,
  swingLevels,
  toPoints,
  volumeBins,
  vwap,
  wma,
  type Point,
} from "@/lib/indicators";

export type ChartType = "candle" | "hollow" | "heikin" | "line" | "area" | "bar" | "baseline" | "renko";
export type DrawTool =
  | "crosshair"
  | "hline"
  | "vline"
  | "trend"
  | "ray"
  | "fib"
  | "fibx"
  | "rect"
  | "circle"
  | "channel"
  | "position"
  | "text";
export type ScaleMode = "normal" | "log" | "percent";

type Anchor = { time: number; price: number };
type PairKind = "trend" | "ray" | "fib" | "fibx" | "rect" | "circle" | "channel" | "position";
type Drawing =
  | { id: string; kind: "hline"; price: number }
  | { id: string; kind: "vline"; time: number }
  | { id: string; kind: "text"; a: Anchor; text: string }
  | { id: string; kind: PairKind; a: Anchor; b: Anchor };

export type IndicatorId =
  | "sma"
  | "ema"
  | "wma"
  | "vwap"
  | "bb"
  | "ichimoku"
  | "pivot"
  | "volume"
  | "volma"
  | "obv"
  | "rsi"
  | "macd"
  | "stoch"
  | "cci"
  | "adx"
  | "atr"
  | "bbw"
  | "vprofile";

const CATALOG: { id: IndicatorId; label: string; osc: boolean; period: number }[] = [
  { id: "sma", label: "SMA", osc: false, period: 20 },
  { id: "ema", label: "EMA", osc: false, period: 21 },
  { id: "wma", label: "WMA", osc: false, period: 20 },
  { id: "vwap", label: "VWAP", osc: false, period: 1 },
  { id: "bb", label: "Bollinger Bands", osc: false, period: 20 },
  { id: "ichimoku", label: "Ichimoku", osc: false, period: 9 },
  { id: "pivot", label: "Pivots", osc: false, period: 20 },
  { id: "vprofile", label: "Volume profile", osc: false, period: 24 },
  { id: "volume", label: "Volume", osc: true, period: 20 },
  { id: "volma", label: "Volume MA", osc: true, period: 20 },
  { id: "obv", label: "OBV", osc: true, period: 20 },
  { id: "rsi", label: "RSI", osc: true, period: 14 },
  { id: "macd", label: "MACD", osc: true, period: 12 },
  { id: "stoch", label: "Stochastic", osc: true, period: 14 },
  { id: "cci", label: "CCI", osc: true, period: 20 },
  { id: "adx", label: "ADX", osc: true, period: 14 },
  { id: "atr", label: "ATR", osc: true, period: 14 },
  { id: "bbw", label: "Bollinger width", osc: true, period: 20 },
];

const INDICATOR_GROUPS: { title: string; ids: IndicatorId[] }[] = [
  { title: "Moving averages", ids: ["sma", "ema", "wma", "vwap"] },
  { title: "Bands and structure", ids: ["bb", "ichimoku", "pivot"] },
  { title: "Volume", ids: ["volume", "volma", "obv", "vprofile"] },
  { title: "Oscillators", ids: ["rsi", "macd", "stoch", "cci", "adx", "atr", "bbw"] },
];

const OVERLAY_SERIES = new Set<IndicatorId>(["sma", "ema", "wma", "vwap", "bb", "ichimoku"]);
const PERIOD_OFF = new Set<IndicatorId>(["vwap", "ichimoku", "macd", "volume", "obv"]);
const TWO_CLICK = new Set<DrawTool>(["trend", "ray", "fib", "fibx", "rect", "circle", "channel", "position"]);
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIBX = [0, 0.618, 1, 1.272, 1.618, 2];
const TOOLS: { id: DrawTool; label: string }[] = [
  { id: "crosshair", label: "Crosshair" },
  { id: "hline", label: "Horizontal line" },
  { id: "vline", label: "Vertical line" },
  { id: "trend", label: "Trend line" },
  { id: "ray", label: "Ray" },
  { id: "channel", label: "Channel" },
  { id: "fib", label: "Fibonacci retracement" },
  { id: "fibx", label: "Fibonacci extension" },
  { id: "rect", label: "Rectangle" },
  { id: "circle", label: "Circle" },
  { id: "position", label: "Position" },
  { id: "text", label: "Text" },
];
const DRAW_GROUPS: { title: string; ids: DrawTool[] }[] = [
  { title: "Lines", ids: ["trend", "ray", "hline", "vline", "channel"] },
  { title: "Fibonacci", ids: ["fib", "fibx"] },
  { title: "Shapes", ids: ["rect", "circle", "position"] },
  { title: "Pointer and notes", ids: ["crosshair", "text"] },
];
const TYPES: { id: ChartType; label: string }[] = [
  { id: "candle", label: "Candle" },
  { id: "hollow", label: "Hollow" },
  { id: "heikin", label: "Heikin" },
  { id: "bar", label: "Bar" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
  { id: "baseline", label: "Baseline" },
  { id: "renko", label: "Renko" },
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

function snapAnchor(time: number, price: number, bars: Candle[], magnet: boolean): Anchor {
  if (!magnet || bars.length === 0) return { time, price };
  let best = bars[0]!;
  let bestDt = Infinity;
  for (const bar of bars) {
    const dt = Math.abs(bar.time - time);
    if (dt < bestDt) {
      bestDt = dt;
      best = bar;
    }
  }
  let next = best.open;
  let gap = Math.abs(best.open - price);
  for (const level of [best.high, best.low, best.close]) {
    const distance = Math.abs(level - price);
    if (distance < gap) {
      gap = distance;
      next = level;
    }
  }
  return { time: best.time, price: next };
}

function readDrawings(symbol: string): Drawing[] {
  try {
    const raw = localStorage.getItem(`tpe-draw:${symbol}`);
    const parsed = raw ? (JSON.parse(raw) as Drawing[]) : [];
    return Array.isArray(parsed) ? parsed.filter((row) => row && typeof row.id === "string" && typeof row.kind === "string") : [];
  } catch {
    return [];
  }
}

export function TerminalChart({
  symbol,
  candles,
  volumePublished,
  chartType,
  onChartType,
  compact = false,
  readout,
  sourceNote,
}: {
  symbol: string;
  candles: Candle[];
  volumePublished: boolean;
  chartType: ChartType;
  onChartType: (next: ChartType) => void;
  compact?: boolean;
  readout?: string;
  sourceNote?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{
    chart: {
      remove: () => void;
      takeScreenshot: () => HTMLCanvasElement;
      priceScale: (id: string) => { applyOptions: (options: object) => void };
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
  const [scale, setScale] = useState<ScaleMode>("normal");
  const [magnet, setMagnet] = useState(false);
  const [sessions, setSessions] = useState(true);
  const [drawings, setDrawings] = useState<Drawing[]>(() => readDrawings(symbol));
  const [draft, setDraft] = useState<Anchor | null>(null);
  const priceLines = useRef<unknown[]>([]);
  const fitted = useRef(false);
  const history = useRef<Drawing[][]>([]);
  const future = useRef<Drawing[][]>([]);
  const [ready, setReady] = useState(0);
  const [tick, setTick] = useState(0);
  const [full, setFull] = useState(false);
  const [panel, setPanel] = useState<null | "indicators" | "draw" | "read" | "settings">(null);
  const [query, setQuery] = useState("");
  const [gridOn, setGridOn] = useState(true);
  const [note, setNote] = useState("Note");
  const toolRef = useRef(tool);
  const draftRef = useRef(draft);
  const magnetRef = useRef(magnet);
  const noteRef = useRef(note);
  const shownRef = useRef<Candle[]>(candles);
  toolRef.current = tool;
  draftRef.current = draft;
  magnetRef.current = magnet;
  noteRef.current = note;

  const skipSave = useRef(true);

  useEffect(() => {
    setSettings(loadSettings());
    setDrawings(readDrawings(symbol));
    history.current = [];
    future.current = [];
    setDraft(null);
    skipSave.current = true;
  }, [symbol]);

  useEffect(() => {
    localStorage.setItem("tpe-indicators", JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    localStorage.setItem(`tpe-draw:${symbol}`, JSON.stringify(drawings));
  }, [drawings, symbol]);

  function commit(next: Drawing[]) {
    history.current.push(drawings);
    if (history.current.length > 60) history.current.shift();
    future.current = [];
    setDrawings(next);
    setDraft(null);
  }

  function undo() {
    const prev = history.current.pop();
    if (!prev) return;
    future.current.push(drawings);
    setDrawings(prev);
    setDraft(null);
  }

  function redo() {
    const next = future.current.pop();
    if (!next) return;
    history.current.push(drawings);
    setDrawings(next);
  }

  const shown = useMemo(() => {
    if (chartType === "heikin") return heikinAshi(candles);
    if (chartType === "renko") return renkoBricks(candles);
    return candles;
  }, [candles, chartType]);
  shownRef.current = shown;
  const structure = useMemo(() => {
    const osc = CATALOG.filter((item) => item.osc && settings[item.id].on).map((item) => item.id);
    return `${chartType}|${osc.slice(0, 2).join(",")}|${CATALOG.filter((item) => OVERLAY_SERIES.has(item.id) && settings[item.id].on)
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
        layout: { background: { type: lc.ColorType.Solid, color: bg }, textColor: muted, fontFamily: "Outfit, sans-serif" },
        grid: { vertLines: { color: line }, horzLines: { color: line } },
        crosshair: { mode: lc.CrosshairMode.Normal },
        rightPriceScale: { borderColor: line },
        timeScale: { borderColor: line, timeVisible: true, secondsVisible: false },
        localization: {
          timeFormatter: (time: unknown) => {
            if (typeof time !== "number") return "";
            return new Intl.DateTimeFormat(undefined, {
              month: "short",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(time * 1000));
          },
        },
        handleScroll: true,
        handleScale: true,
      });
      const hollow = chartType === "hollow";
      const basePrice = shownRef.current[0]?.close ?? shownRef.current.at(-1)?.close ?? 1;
      const priceSeries =
        chartType === "line"
          ? chart.addSeries(lc.LineSeries, { color: fg, lineWidth: 2 })
          : chartType === "area"
            ? chart.addSeries(lc.AreaSeries, { lineColor: gold, topColor: "rgba(212,180,131,0.28)", bottomColor: "rgba(212,180,131,0.02)" })
            : chartType === "baseline"
              ? chart.addSeries(lc.BaselineSeries, {
                  baseValue: { type: "price", price: basePrice },
                  topLineColor: up,
                  bottomLineColor: down,
                  topFillColor1: "rgba(28,154,98,0.28)",
                  topFillColor2: "rgba(28,154,98,0.04)",
                  bottomFillColor1: "rgba(210,75,90,0.04)",
                  bottomFillColor2: "rgba(210,75,90,0.28)",
                })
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
      const overlay = (id: IndicatorId) => settings[id].on && OVERLAY_SERIES.has(id);
      if (overlay("sma")) remember(chart.addSeries(lc.LineSeries, { color: nextColor(), lineWidth: 1, priceLineVisible: false, lastValueVisible: false }));
      if (overlay("ema")) remember(chart.addSeries(lc.LineSeries, { color: nextColor(), lineWidth: 1, priceLineVisible: false, lastValueVisible: false }));
      if (overlay("wma")) remember(chart.addSeries(lc.LineSeries, { color: nextColor(), lineWidth: 1, priceLineVisible: false, lastValueVisible: false }));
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
        const active = toolRef.current;
        if (active === "crosshair" || !param.point) return;
        const yPrice = priceSeries.coordinateToPrice(param.point.y);
        const time = typeof param.time === "number" ? param.time : null;
        if (yPrice == null || time == null) return;
        const anchor = snapAnchor(time, yPrice, shownRef.current, magnetRef.current);
        if (active === "hline") {
          setDrawings((prev) => {
            history.current.push(prev);
            future.current = [];
            return [...prev, { id: crypto.randomUUID(), kind: "hline", price: anchor.price }];
          });
          return;
        }
        if (active === "vline") {
          setDrawings((prev) => {
            history.current.push(prev);
            future.current = [];
            return [...prev, { id: crypto.randomUUID(), kind: "vline", time: anchor.time }];
          });
          return;
        }
        if (active === "text") {
          setDrawings((prev) => {
            history.current.push(prev);
            future.current = [];
            return [...prev, { id: crypto.randomUUID(), kind: "text", a: anchor, text: (noteRef.current.trim() || "Note").slice(0, 80) }];
          });
          return;
        }
        if (!TWO_CLICK.has(active)) return;
        if (!draftRef.current) {
          setDraft(anchor);
          return;
        }
        const a = draftRef.current;
        const kind = active as PairKind;
        setDrawings((prev) => {
          history.current.push(prev);
          future.current = [];
          return [...prev, { id: crypto.randomUUID(), kind, a, b: anchor }];
        });
        setDraft(null);
      });
      let frame = 0;
      chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          setTick((n) => n + 1);
        });
      });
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
    if (chartType === "line" || chartType === "area" || chartType === "baseline") {
      api.price.setData(shown.map((c) => ({ time: c.time as never, value: c.close })));
    } else {
      api.price.setData(shown.map((c) => ({ time: c.time as never, open: c.open, high: c.high, low: c.low, close: c.close })));
    }
    const lineData: Point[][] = [];
    const pushLine = (series: (number | null)[]) => lineData.push(toPoints(shown, series));
    if (settings.sma.on) pushLine(sma(values, settings.sma.period));
    if (settings.ema.on) pushLine(ema(values, settings.ema.period));
    if (settings.wma.on) pushLine(wma(values, settings.wma.period));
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
      if (drawing.kind === "fib" || drawing.kind === "fibx") {
        const ratios = drawing.kind === "fib" ? FIB : FIBX;
        ratios.forEach((ratio) => {
          addLine(drawing.b.price + (drawing.a.price - drawing.b.price) * ratio, String(ratio), gold);
        });
      }
    });
    if (settings.pivot.on) {
      const pivots = pivotLevels(shown, settings.pivot.period);
      if (pivots) {
        addLine(pivots.pp, "PP", gold);
        addLine(pivots.r1, "R1", up);
        addLine(pivots.r2, "R2", up);
        addLine(pivots.s1, "S1", down);
        addLine(pivots.s2, "S2", down);
      }
    }
    if (!fitted.current) {
      api.chart.timeScale().fitContent();
      fitted.current = true;
    }
  }, [signature, drawings, settings, chartType, shown, ready]);

  useEffect(() => {
    const paint = () => {
      const chart = apiRef.current?.chart as { applyOptions?: (options: object) => void } | undefined;
      if (!chart?.applyOptions) return;
      const styles = getComputedStyle(document.documentElement);
      const pick = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
      const line = pick("--color-line", "#2c343d");
      chart.applyOptions({
        layout: { background: { color: pick("--color-bg", "#07080a") }, textColor: pick("--color-muted", "#b3ada3") },
        grid: { vertLines: { color: line }, horzLines: { color: line } },
        rightPriceScale: { borderColor: line },
        timeScale: { borderColor: line },
      });
    };
    window.addEventListener("tpe-theme", paint);
    return () => window.removeEventListener("tpe-theme", paint);
  }, [ready]);

  useEffect(() => {
    const mode = scale === "log" ? 1 : scale === "percent" ? 2 : 0;
    apiRef.current?.chart.priceScale("right").applyOptions({ mode, autoScale: true });
  }, [scale, ready]);

  useEffect(() => {
    const chart = apiRef.current?.chart as { applyOptions?: (options: object) => void } | undefined;
    if (!chart?.applyOptions) return;
    const styles = getComputedStyle(document.documentElement);
    const line = styles.getPropertyValue("--color-line").trim() || "#2c343d";
    chart.applyOptions({
      grid: {
        vertLines: { color: line, visible: gridOn },
        horzLines: { color: line, visible: gridOn },
      },
    });
  }, [gridOn, ready]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if ((event.metaKey || event.ctrlKey) && key === "y") {
        event.preventDefault();
        redo();
      } else if (event.key === "Escape") setDraft(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const width = hostRef.current?.clientWidth ?? 0;
  const height = hostRef.current?.clientHeight ?? 0;
  const vectors = projectDrawings(drawings, apiRef.current, width, height);
  const sessionMarks = sessions
    ? shown.slice(1).filter((bar, index) => new Date(shown[index]!.time * 1000).getUTCDate() !== new Date(bar.time * 1000).getUTCDate())
    : [];
  const profile = settings.vprofile.on ? volumeBins(shown, Math.min(36, Math.max(8, settings.vprofile.period))) : null;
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
    if (!document.fullscreenElement) await node.requestFullscreen();
    else await document.exitFullscreen();
    setFull(document.fullscreenElement === node);
  }

  function chooseTool(next: DrawTool) {
    setTool(next);
    setDraft(null);
  }

  function zoomBy(factor: number) {
    const scaleApi = apiRef.current?.chart.timeScale() as {
      getVisibleLogicalRange?: () => { from: number; to: number } | null;
      setVisibleLogicalRange?: (range: { from: number; to: number }) => void;
    } | undefined;
    const range = scaleApi?.getVisibleLogicalRange?.();
    if (!range || !scaleApi?.setVisibleLogicalRange) return;
    const mid = (range.from + range.to) / 2;
    const half = Math.max(5, ((range.to - range.from) / 2) * factor);
    scaleApi.setVisibleLogicalRange({ from: mid - half, to: mid + half });
  }

  function openPanel(next: "indicators" | "draw" | "read" | "settings") {
    setPanel((current) => (current === next ? null : next));
    setQuery("");
  }

  function setIndicator(id: IndicatorId, patch: Partial<{ on: boolean; period: number }>) {
    setSettings((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }

  const active = CATALOG.filter((item) => settings[item.id].on);
  const q = query.trim().toLowerCase();
  const hit = (label: string) => !q || label.toLowerCase().includes(q);
  const swings = panel === "read" ? swingLevels(shown) : null;

  return (
    <div ref={wrapRef} className="chart-root flex h-full min-h-0 flex-col bg-bg">
      {!compact && (
        <div className="chart-controls" role="toolbar" aria-label="Chart controls">
          <button type="button" onClick={undo}>Undo</button>
          <button type="button" onClick={redo}>Redo</button>
          <button type="button" onClick={() => zoomBy(0.8)} aria-label="Zoom in">+</button>
          <button type="button" onClick={() => zoomBy(1.25)} aria-label="Zoom out">−</button>
          <button type="button" onClick={() => { setScale("normal"); apiRef.current?.chart.timeScale().fitContent(); }}>Reset</button>
          <button type="button" onClick={() => chooseTool("crosshair")} className={tool === "crosshair" ? "is-on" : undefined}>Crosshair</button>
          <button type="button" onClick={shot}>Shot</button>
          <button type="button" onClick={() => void toggleFull()}>{full ? "Exit" : "Full"}</button>
          {tool !== "crosshair" && <span>{TOOLS.find((item) => item.id === tool)?.label}</span>}
          {draft && <span className="text-gold">Second point</span>}
        </div>
      )}
      <div className="relative flex min-h-0 flex-1">
        {!compact && (
          <div className="chart-rail" role="toolbar" aria-label="Chart panels">
            <button type="button" aria-pressed={panel === "indicators"} onClick={() => openPanel("indicators")}>Ind{active.length ? ` ${active.length}` : ""}</button>
            <button type="button" aria-pressed={panel === "draw"} onClick={() => openPanel("draw")}>Draw</button>
            <button type="button" aria-pressed={panel === "read"} onClick={() => openPanel("read")}>Read</button>
            <button type="button" aria-pressed={panel === "settings"} onClick={() => openPanel("settings")}>Set</button>
          </div>
        )}
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          {!compact && panel && (
            <div className="chart-panel" role="dialog" aria-label={panel === "indicators" ? "Indicators" : panel === "draw" ? "Drawing tools" : panel === "read" ? "Technical read" : "Chart settings"}>
              {(panel === "indicators" || panel === "draw") && (
                <label className="chart-search">
                  <span className="sr-only">{panel === "indicators" ? "Search indicators" : "Search drawing tools"}</span>
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={panel === "indicators" ? "Search indicators" : "Search tools"} />
                </label>
              )}
              {panel === "indicators" && (
                <>
                  {active.length > 0 && (
                    <div className="chart-active">
                      <p>On this chart</p>
                      {active.map((item) => (
                        <button key={item.id} type="button" onClick={() => setIndicator(item.id, { on: false })}>{item.label} ×</button>
                      ))}
                    </div>
                  )}
                  {INDICATOR_GROUPS.map((group) => {
                    const items = group.ids.map((id) => CATALOG.find((row) => row.id === id)!).filter((item) => hit(item.label));
                    if (items.length === 0) return null;
                    return (
                      <section key={group.title}>
                        <h3>{group.title}</h3>
                        {items.map((item) => (
                          <label key={item.id}>
                            <input type="checkbox" checked={settings[item.id].on} onChange={(event) => setIndicator(item.id, { on: event.target.checked })} />
                            <span>{item.label}</span>
                            {!PERIOD_OFF.has(item.id) && settings[item.id].on && (
                              <input
                                value={settings[item.id].period}
                                onChange={(event) => setIndicator(item.id, { period: clampPeriod(Number(event.target.value), item.period) })}
                                className="num"
                                inputMode="numeric"
                                aria-label={`${item.label} period`}
                              />
                            )}
                          </label>
                        ))}
                      </section>
                    );
                  })}
                  {hiddenOsc.length > 0 && <p className="chart-note">Only two lower panels are drawn. Extra oscillators stay listed but are not plotted.</p>}
                  {vwapOff && <p className="chart-note">VWAP needs published volume. It is not drawn from a made-up series.</p>}
                </>
              )}
              {panel === "draw" && (
                <>
                  <label className="chart-search">
                    <span>Next text</span>
                    <input value={note} maxLength={80} onChange={(event) => setNote(event.target.value)} aria-label="Text placed by the text tool" />
                  </label>
                  {DRAW_GROUPS.map((group) => {
                    const items = group.ids.map((id) => TOOLS.find((row) => row.id === id)!).filter((item) => hit(item.label));
                    if (items.length === 0) return null;
                    return (
                      <section key={group.title}>
                        <h3>{group.title}</h3>
                        {items.map((item) => (
                          <button key={item.id} type="button" className={item.id === tool ? "is-on" : undefined} onClick={() => chooseTool(item.id)}>{item.label}</button>
                        ))}
                      </section>
                    );
                  })}
                  {drawings.length > 0 && (
                    <div className="chart-active">
                      <p>On this chart</p>
                      {drawings.map((drawing) => (
                        <button key={drawing.id} type="button" onClick={() => commit(drawings.filter((item) => item.id !== drawing.id))}>{drawing.kind} ×</button>
                      ))}
                    </div>
                  )}
                  <button type="button" onClick={() => commit([])}>Clear drawings</button>
                  <p className="chart-note">Ctrl+Z undoes a drawing. Esc drops the second point. Magnet is in settings.</p>
                </>
              )}
              {panel === "read" && swings && (
                <>
                  <p className="chart-note">Calculated from the {shown.length} bars loaded in this window. Not a forecast and not a trade recommendation.</p>
                  {readout && <p>{readout}</p>}
                  <p>Swing lows, possible support: {swings.support.length ? swings.support.map((level) => level.toPrecision(6)).join(", ") : "not enough swings in this window."}</p>
                  <p>Swing highs, possible resistance: {swings.resistance.length ? swings.resistance.map((level) => level.toPrecision(6)).join(", ") : "not enough swings in this window."}</p>
                  <p>{volumePublished ? "Volume was published with these bars, so volume tools use that figure." : "This feed did not publish volume. Volume tools stay off instead of inventing a series."}</p>
                  <p className="chart-note">No pattern engine is connected. Candle patterns are not labeled.</p>
                </>
              )}
              {panel === "settings" && (
                <>
                  <section>
                    <h3>Chart type</h3>
                    {TYPES.map((item) => (
                      <button key={item.id} type="button" className={item.id === chartType ? "is-on" : undefined} onClick={() => onChartType(item.id)}>{item.label}</button>
                    ))}
                  </section>
                  <section>
                    <h3>Price scale</h3>
                    {(["normal", "log", "percent"] as ScaleMode[]).map((item) => (
                      <button key={item} type="button" className={scale === item ? "is-on" : undefined} onClick={() => setScale(item)}>{item === "normal" ? "Linear" : item === "log" ? "Logarithmic" : "Percent"}</button>
                    ))}
                  </section>
                  <label><input type="checkbox" checked={gridOn} onChange={(event) => setGridOn(event.target.checked)} /> Grid</label>
                  <label><input type="checkbox" checked={sessions} onChange={(event) => setSessions(event.target.checked)} /> Session dividers</label>
                  <label><input type="checkbox" checked={magnet} onChange={(event) => setMagnet(event.target.checked)} /> Magnet to OHLC</label>
                  <p className="chart-note">Times use this device's local zone. The feed does not publish seconds.</p>
                  {sourceNote && <p className="chart-note">{sourceNote}</p>}
                  {chartType === "heikin" && <p className="chart-note">Heikin Ashi is transformed from the published bars. Indicators follow the plotted bars.</p>}
                  {chartType === "renko" && <p className="chart-note">Renko is calculated from closes in this window, not an exchange brick feed.</p>}
                  {settings.pivot.on && <p className="chart-note">Pivots use the prior bars in this window.</p>}
                  {profile && !profile.published && <p className="chart-note">Profile counts bars because volume was not published.</p>}
                  <p className="chart-note">Candles are drawn with TradingView Lightweight Charts (Apache-2.0). That license does not require a logo here. The mark on the plot is TradePro. Indicators and drawings are calculated in this app from the published bars.</p>
                </>
              )}
            </div>
          )}
          <div ref={hostRef} className="chart-canvas h-full w-full" />
          <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
            {sessionMarks.map((bar) => {
              const x = apiRef.current?.chart.timeScale().timeToCoordinate(bar.time);
              if (x == null) return null;
              return <line key={`s-${bar.time}-${tick}`} x1={x} y1={0} x2={x} y2={height} stroke="var(--color-line)" strokeDasharray="3 4" />;
            })}
            {vectors.map((shape) => (
              <ChartShape key={`${shape.id}-${tick}`} shape={shape} />
            ))}
            {profile &&
              profile.buckets.map((value, index) => {
                const max = Math.max(...profile.buckets, 1);
                const price = profile.lo + ((index + 0.5) / profile.bins) * profile.span;
                const y = apiRef.current?.price.priceToCoordinate(price);
                if (y == null) return null;
                const barWidth = (value / max) * Math.min(120, width * 0.22);
                return <rect key={`p-${index}-${tick}`} x={0} y={y - 3} width={barWidth} height={6} fill="color-mix(in oklab, var(--color-gold) 45%, transparent)" />;
              })}
          </svg>
          {!compact && <p className="chart-brand">TradePro</p>}
        </div>
      </div>
    </div>
  );
}
type Shape = {
  id: string;
  kind: Drawing["kind"];
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
};

function projectDrawings(
  drawings: Drawing[],
  api: {
    chart: { timeScale: () => { timeToCoordinate: (t: number) => number | null } };
    price: { priceToCoordinate: (p: number) => number | null };
  } | null,
  width: number,
  height: number,
): Shape[] {
  if (!api) return [];
  const shapes: Shape[] = [];
  for (const drawing of drawings) {
    if (drawing.kind === "hline") continue;
    if (drawing.kind === "vline") {
      const x = api.chart.timeScale().timeToCoordinate(drawing.time);
      if (x == null) continue;
      shapes.push({ id: drawing.id, kind: drawing.kind, x1: x, y1: 0, x2: x, y2: height, label: "" });
      continue;
    }
    const x1 = api.chart.timeScale().timeToCoordinate(drawing.a.time);
    const y1 = api.price.priceToCoordinate(drawing.a.price);
    if (x1 == null || y1 == null) continue;
    if (drawing.kind === "text") {
      shapes.push({ id: drawing.id, kind: drawing.kind, x1, y1, x2: x1, y2: y1, label: drawing.text });
      continue;
    }
    const x2 = api.chart.timeScale().timeToCoordinate(drawing.b.time);
    const y2 = api.price.priceToCoordinate(drawing.b.price);
    if (x2 == null || y2 == null) continue;
    let label = "";
    if (drawing.kind === "position") {
      const delta = drawing.b.price - drawing.a.price;
      const pct = drawing.a.price ? (delta / drawing.a.price) * 100 : 0;
      label = `${delta >= 0 ? "Long" : "Short"} ${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
    }
    const end = drawing.kind === "ray" ? extendRay(x1, y1, x2, y2, width, height) : { x: x2, y: y2 };
    shapes.push({ id: drawing.id, kind: drawing.kind, x1, y1, x2: end.x, y2: end.y, label });
  }
  return shapes;
}

function extendRay(x1: number, y1: number, x2: number, y2: number, width: number, height: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const scale = (Math.abs(width) + Math.abs(height) + 40) / len;
  return { x: x1 + dx * scale, y: y1 + dy * scale };
}

function ChartShape({ shape }: { shape: Shape }) {
  if (shape.kind === "text") {
    return (
      <text x={shape.x1 + 6} y={shape.y1 - 6} fill="var(--color-gold)" fontSize="12">
        {shape.label}
      </text>
    );
  }
  if (shape.kind === "rect" || shape.kind === "position") {
    const x = Math.min(shape.x1, shape.x2);
    const y = Math.min(shape.y1, shape.y2);
    const color = shape.kind === "position" && shape.y2 < shape.y1 ? "var(--color-up)" : shape.kind === "position" ? "var(--color-down)" : "var(--color-gold)";
    return (
      <g>
        <rect x={x} y={y} width={Math.abs(shape.x2 - shape.x1)} height={Math.abs(shape.y2 - shape.y1)} fill={color} opacity="0.12" stroke={color} />
        {shape.label && (
          <text x={x + 6} y={y + 14} fill={color} fontSize="12">
            {shape.label}
          </text>
        )}
      </g>
    );
  }
  if (shape.kind === "circle") {
    const radius = Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1);
    return <circle cx={shape.x1} cy={shape.y1} r={radius} fill="color-mix(in oklab, var(--color-gold) 12%, transparent)" stroke="var(--color-gold)" />;
  }
  if (shape.kind === "channel") {
    const dx = shape.x2 - shape.x1;
    const dy = shape.y2 - shape.y1;
    const len = Math.hypot(dx, dy) || 1;
    const ox = (-dy / len) * 22;
    const oy = (dx / len) * 22;
    return (
      <g stroke="var(--color-gold)" strokeWidth="1.25" fill="none">
        <line x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} />
        <line x1={shape.x1 + ox} y1={shape.y1 + oy} x2={shape.x2 + ox} y2={shape.y2 + oy} />
      </g>
    );
  }
  return <line x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} stroke="var(--color-gold)" strokeWidth="1.5" />;
}
