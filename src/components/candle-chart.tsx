import { useEffect, useRef } from "react";
import type { Candle } from "@/lib/pairs";

export function CandleChart({ candles }: { candles: Candle[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const signature = `${candles.length}:${candles.at(-1)?.time ?? 0}:${candles.at(-1)?.close ?? 0}`;

  useEffect(() => {
    const host = ref.current;
    if (!host || candles.length === 0) return;
    let dead = false;
    let chart: { remove: () => void } | null = null;

    void (async () => {
      const { createChart, CandlestickSeries, ColorType, CrosshairMode } = await import("lightweight-charts");
      if (dead || !ref.current) return;
      const styles = getComputedStyle(document.documentElement);
      const pick = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
      const bg = pick("--color-surface", "#12161c");
      const muted = pick("--color-muted", "#848e9c");
      const line = pick("--color-line", "#2b3139");
      const up = pick("--color-up", "#0ecb81");
      const down = pick("--color-down", "#f6465d");
      const next = createChart(ref.current, {
        autoSize: true,
        layout: {
          background: { type: ColorType.Solid, color: bg },
          textColor: muted,
          fontFamily: "IBM Plex Sans, sans-serif",
        },
        grid: {
          vertLines: { color: line },
          horzLines: { color: line },
        },
        crosshair: { mode: CrosshairMode.Normal },
        rightPriceScale: { borderColor: line },
        timeScale: { borderColor: line, timeVisible: true, secondsVisible: false },
      });
      const series = next.addSeries(CandlestickSeries, {
        upColor: up,
        downColor: down,
        borderUpColor: up,
        borderDownColor: down,
        wickUpColor: up,
        wickDownColor: down,
      });
      series.setData(
        candles.map((candle) => ({
          time: candle.time as never,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
        })),
      );
      next.timeScale().fitContent();
      chart = next;
    })();

    return () => {
      dead = true;
      chart?.remove();
    };
  }, [signature, candles]);

  return <div ref={ref} className="h-full min-h-80 w-full" />;
}
