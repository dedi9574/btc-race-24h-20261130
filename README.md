[![btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/dedi9574/btc-race-24h-20261130/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/dedi9574/btc-race-24h-20261130/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200)

# BTC Breakout Rider — btc-race-24h-20261130-0200

A long-only cbBTC (CBBTC) trading bot for the 24-hour race: it reads one
1-minute bar at a time and answers with buy/sell orders via the
`agent-fun/bars-replay/v1` protocol.

## Strategy

1-minute cbBTC is mostly noise — a full-size round trip costs ~40 bps in
fee + slippage + pool impact, while the typical 1-minute move is only a few
bps. So this bot trades rarely and only when a move has already proved
itself:

- **Entry (all-in):** the close clears the high of the previous 20 bars by
  0.15% **and** the 20-bar EMA is above the 60-bar EMA.
- **Exit:** a trailing stop 25× the mean 1-minute range (60 bars) below the
  highest close since entry — wide enough to ride multi-hour trends, tight
  enough to keep drawdowns small.
- No trading in chop: marginal breakouts and downtrends are ignored, and
  cash simply waits. No trading during warm-up bars, and no trading until
  120 bars of history exist.

Deterministic: every decision is a pure function of the bars seen so far
(no clock, no randomness, no environment, no files).

## Files

- `main.ts` — the bot (Node 22, stdlib only, erasable TypeScript).
- `vendor/makefun-bars.ts` — the kit's bars-replay shim (copied from the kit).
- `package.json`, `LICENSE` (MIT).

## Local grade

From the kit directory:

```sh
node cli/makefun.mjs grade-local --kit . --bot /path/to/btc-race-24h-20261130-0200-entry --driver process
```
