import assert from "node:assert/strict";
import test from "node:test";
import { simulate } from "./backtest.ts";

function wave(): { time: number; close: number }[] {
  const bars = [];
  for (let i = 0; i < 40; i += 1) bars.push({ time: i, close: 100 });
  for (let i = 0; i < 25; i += 1) bars.push({ time: 40 + i, close: 100 + i * 2 });
  for (let i = 0; i < 25; i += 1) bars.push({ time: 65 + i, close: 150 - i * 2 });
  return bars;
}

test("an SMA cross on a rise and a fall closes at least one long", () => {
  const result = simulate(wave(), "sma-cross", { fast: 3, slow: 8, rsiPeriod: 14, buy: 30, sell: 70, costBps: 0 });
  assert.ok(result.tradeCount >= 1);
  assert.ok(result.equity.length > 0);
  assert.ok(result.equity.every((point) => Number.isFinite(point.value)));
});

test("a round-trip cost reduces the same trade's return", () => {
  const free = simulate(wave(), "sma-cross", { fast: 3, slow: 8, rsiPeriod: 14, buy: 30, sell: 70, costBps: 0 });
  const paid = simulate(wave(), "sma-cross", { fast: 3, slow: 8, rsiPeriod: 14, buy: 30, sell: 70, costBps: 50 });
  assert.equal(paid.tradeCount, free.tradeCount);
  assert.ok(paid.avgReturnPct < free.avgReturnPct);
});

test("too few bars produce no trades", () => {
  const result = simulate([{ time: 1, close: 1 }, { time: 2, close: 2 }], "sma-cross", {
    fast: 3,
    slow: 8,
    rsiPeriod: 14,
    buy: 30,
    sell: 70,
    costBps: 0,
  });
  assert.equal(result.tradeCount, 0);
  assert.equal(result.profitFactor, null);
});
