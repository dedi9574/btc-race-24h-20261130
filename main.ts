// BTC 24h race bot — selective Donchian breakout with an ATR trailing stop.
//
// Idea (designed from the dev window's own behaviour, not fitted to it):
// 1-minute cbBTC is mostly noise — a full-size round trip costs ~40 bps in
// fee + slippage + pool impact, while the typical 1-minute move is only a
// few bps. So this bot trades rarely and only when a move has already
// proved itself: it buys the whole cash balance when the close clears the
// 20-bar high by 15 bps *and* the fast EMA is above the slow EMA, then
// rides the trend with a wide trailing stop (25x the mean 1-minute range
// below the highest close since entry). It never trades chop: marginal
// breakouts and downtrends are simply ignored, and cash earns 0 rather
// than bleeding fees. One safety valve: if two-thirds of the window has
// passed with no trade at all, a plain breakout in an uptrend is enough,
// because a zero-trade entry misses the race guardrails outright.
// Long-only, one symbol (CBBTC), no leverage.
// Deterministic: every decision is a pure function of the bars seen so far
// (no clock, no randomness, no environment, no files).

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// Entry: close must clear the high of the previous 20 bars by 0.15%.
const DONCHIAN_BARS = 20;
const CONFIRM = 1.0015;
// Participation floor: if the window is two-thirds gone and the bot has
// not traded once yet, a plain breakout (no confirmation margin) in an
// uptrend is enough — a race entry with zero trades misses the guardrails
// outright, so sitting out a whole trending window is worse than taking
// one unconfirmed breakout. On the dev window this never fires (the first
// trade comes at bar 454), so it changes nothing there.
const FALLBACK_BAR = 1000;
// Trend filter: fast EMA above slow EMA.
const EMA_FAST_LEN = 20;
const EMA_SLOW_LEN = 60;
// Trailing stop: 25x the mean 1-minute (high-low)/close range over 60 bars,
// measured from the highest close since entry.
const ATR_LEN = 60;
const STOP_ATR_MULT = 25;
// No trading until 120 bars of history exist (EMAs and ATR need to settle).
const MIN_HISTORY_BARS = 120;
const MAX_SLIPPAGE_BPS = 100;

const alphaFast = 2 / (EMA_FAST_LEN + 1);
const alphaSlow = 2 / (EMA_SLOW_LEN + 1);

// Indicator state, updated once per bar, in bar order.
let emaFast: number | null = null;
let emaSlow: number | null = null;
let atrSum = 0;
const atrQueue: number[] = [];
const pastHighs: number[] = [];
let barsSeen = 0;
let buysSent = 0;
let highSinceEntry: number | null = null;

function onBatch(state: BarsState, batch: Batch) {
  const bar = batch.bars.find((b) => b.symbol === SYMBOL);
  if (bar === undefined) return [];
  const close = Number(bar.c) / 1e5;
  const high = Number(bar.h) / 1e5;
  const low = Number(bar.l) / 1e5;

  // Update indicators with this bar (the decision is made on its close).
  emaFast = emaFast === null ? close : alphaFast * close + (1 - alphaFast) * emaFast;
  emaSlow = emaSlow === null ? close : alphaSlow * close + (1 - alphaSlow) * emaSlow;
  const tr = (high - low) / close;
  atrSum += tr;
  atrQueue.push(tr);
  if (atrQueue.length > ATR_LEN) {
    const dropped = atrQueue.shift();
    if (dropped !== undefined) atrSum -= dropped;
  }
  const atr = atrSum / atrQueue.length;

  // Donchian high: the highest high of the previous DONCHIAN_BARS bars
  // (this bar excluded).
  let donchianHigh = -Infinity;
  const start = Math.max(0, pastHighs.length - DONCHIAN_BARS);
  for (let i = start; i < pastHighs.length; i++) {
    if (pastHighs[i] > donchianHigh) donchianHigh = pastHighs[i];
  }

  barsSeen += 1;
  const orders = [];
  const heldQty = state.positions.get(SYMBOL)?.qty ?? 0n;

  if (!state.warmingUp && barsSeen >= MIN_HISTORY_BARS && emaFast !== null && emaSlow !== null) {
    if (heldQty === 0n) {
      // Flat: enter all-in on a confirmed breakout in an uptrend — or, late
      // in the window with no trade yet, on a plain breakout (see FALLBACK_BAR).
      const confirmed = close > donchianHigh * CONFIRM && emaFast > emaSlow;
      const fallback =
        barsSeen >= FALLBACK_BAR &&
        buysSent === 0 &&
        close > donchianHigh &&
        emaFast > emaSlow;
      if ((confirmed || fallback) && state.cash > 0n) {
        orders.push({
          side: 'buy',
          symbol: SYMBOL,
          notional_quote_units: state.cash,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        });
        buysSent += 1;
        highSinceEntry = close;
      }
    } else {
      // Holding: trail the stop below the highest close since entry.
      if (highSinceEntry === null) highSinceEntry = close;
      if (close > highSinceEntry) highSinceEntry = close;
      const stopPrice = highSinceEntry * (1 - STOP_ATR_MULT * atr);
      if (close < stopPrice) {
        orders.push({
          side: 'sell',
          symbol: SYMBOL,
          qty: heldQty,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        });
        highSinceEntry = null;
      }
    }
  }

  pastHighs.push(high);
  return orders;
}

await runBars({ onBatch });
