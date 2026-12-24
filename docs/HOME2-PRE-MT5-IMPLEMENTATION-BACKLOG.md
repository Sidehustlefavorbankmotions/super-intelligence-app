# Home 2 — pre-MT5 implementation work plan
**Prepared:** 24 December 2026  
**Scope:** complete Home 2 intelligence and research foundations before broker order execution. All changes are additive.

## Do not block on MT5 for this work
MT5 is a separate telemetry/execution integration. The following work can continue independently. Any price data used must carry provider, venue, symbol map, delay, timestamp and simulation/proxy status. Broker-specific execution signals remain disabled until a broker feed is available.

## Workstream 1 — Feed registry and data-health service
Create a single provider adapter contract:
`providerId, venue, canonicalSymbol, providerSymbol, assetClass, timeframe, dataType, quoteTime, receivedAt, delaySeconds, isProxy, isSimulated, bid, ask, spread, candleCompleteness, volumeType, healthStatus, licenceClass`.

Provider capability registry:
- Binance public market-data-only REST/WebSocket: crypto candles, trades, depth; crypto only.
- CoinGecko Demo: crypto asset metadata/reference prices; key in Worker secret; quota/cache enforcement.
- Frankfurter: daily reference FX conversion only.
- FRED: macroeconomic observations and release metadata; API key in Worker secret.
- CFTC COT: weekly positioning context and as-of date.
- Official BLS/BEA/Fed/ECB/SARB releases: scheduled event data and timestamps.
- Headway MT5 demo: authoritative quote/bid/ask, contract specifications and executable prices only after the EA reports a verified terminal heartbeat. This feed is unavailable to the pre-MT5 scanner until that integration is connected.

Add `markethealth` read API and a feed-health widget. Do not let a stale, proxy, simulated or licence-ineligible feed publish an executable signal. If a provider is absent, show DATA UNAVAILABLE rather than falling back silently.

## Workstream 2 — Persistent Home 2 scanner
- Reuse the exact existing S28 rule IDs and version them; do not delete or renumber.
- Run the Home 2 scanner from a scheduled Worker job, not only a browser timer.
- Preserve manual browser scan as a preview, not the authoritative publication service.
- Scanner keys are idempotent: `catalogueId|strategyId|strategyVersion|symbol|timeframe|closedBarTimestamp|direction`.
- Use only completed candles and no lookahead. Store each scan result, evidence, source snapshot, data timestamp, and reason for WAIT.
- Use provider capability checks. With Binance-only data, scan only supported crypto spot symbols and supported OHLC methods. Do not pretend the same feed supports XAUUSD, FX, indices, VWAP, POC, Footprint or Bookmap.
- Add worker locks and per-symbol/profile job status. Monitor scan duration, failures, stale data, quota and duplicate emissions.
- Publish only through the existing signal lifecycle; do not mutate legacy Signal Board records.
- Add alert deduplication and meaningful state transitions.
- Do not call unsupported methods "scanned" just because a WAIT card exists.

## Workstream 3 — ICT Context Layer
Add versioned, testable context modules:
1. Quarterly/monthly/weekly/daily narrative and prior-period levels.
2. Liquidity-objective mapping (external/internal, equal highs/lows, PDH/PDL, PWH/PWL, PMH/PML).
3. Dealing range and premium/discount/equilibrium, with the range's anchor definition displayed.
4. SMT divergence for time-aligned reference instruments only.
5. Displacement metric (body/range/ATR threshold and close location).
6. MSS/BOS/CHoCH swing definition and close rules.
7. FVG and consequent encroachment with exact candle/price boundaries.
8. IFVG invalidation and retest state machine.
9. Order Block / breaker / mitigation zones with explicit originating displacement and invalidation.
10. Session/time/news filters with IANA timezone and DST handling.

These are confluence/context features, not guaranteed edges. Keep their own rule versions and test them separately. Avoid double-counting one price-delivery sequence as independent confirmations.

## Workstream 4 — Scalp, intraday and swing profiles
Preserve M15/H1/H4/D1/W1/monthly Signal Board families and histories. Add:
- Scalp M1: requires broker tick/bid-ask data and a measured spread/latency budget.
- Scalp M5: requires broker tick and M1/M5 history.
- Existing M15: call short-term M15, not low-latency scalp.
- Intraday M15/H1: H4/D1 context and session/event/overnight rules.
- Swing H4/D1: W1 context; swap, weekend and macro event controls.
- Position W1/monthly: quarterly narrative, long holding period and gap/rollover controls.

Each profile has separate parameters, signal lifecycle, expiry, max holding time, risk cap, execution-cost model and performance history. Never compare different horizons in one unfiltered win rate.

## Workstream 5 — Chart and research workspace
Extend the existing TradingView Lightweight Charts integration and existing Chart Lab rather than adding an unrelated chart stack.
- Save layouts separately by member and device.
- Add pan/zoom, pinch zoom, price-scale drag, crosshair, full screen and timeframe sync.
- Drawings: horizontal/vertical levels, rays, trendlines, channels, boxes, liquidity zones, FVG/IFVG, order blocks, Fibonacci, long/short position and ruler.
- Persist drawings in time/price coordinates; make anchors movable; support edit, lock, hide, undo/redo/delete.
- Keep user drawings separate from official model overlays.
- Add chart templates for ICT, scalping, intraday and swing.
- Add tooltips that explain the exact rule and source behind each indicator/annotation.
- Use actual candles. Any sample illustration must show SAMPLE / SIMULATED, with no fictitious current prices.

## Workstream 6 — Research and performance lab
Per model/version/profile/symbol:
- net expectancy in R;
- average win/loss R;
- win rate with sample size and confidence intervals;
- profit factor;
- max equity drawdown and recovery;
- maximum losing streak;
- spread/commission/swap/slippage;
- time in trade and holding-period distribution;
- TP1/TP2/TP3/TP4/TP5 rates;
- results by session and regime;
- chronological holdout, walk-forward and forward-shadow results.

Apply multiple-testing and overfit checks. Preserve raw trade logs and rule versions. Do not advertise unverified percentages.

## Workstream 7 — Realistic visual design
- Use the approved human + AI institutional trading desk hero image with dark overlay.
- Use licensed real-world trading-office / analyst / terminal photography only as background or explanatory imagery.
- Render all charts, gauges, prices, signal levels, chat messages and performance curves as native live components backed by source records.
- Use readable navy/charcoal, muted gold, ivory, green BUY, red SELL, neutral WAIT.
- Add feed freshness, source badges, scanner heartbeat, agent event logs and broker state.
- Use subtle AI activity visualization, not decorative status indicators that imply work not occurring.
- Mobile layout: card-first; compact chart toolbar; touch-compatible drawing controls; readable account/risk panels.

## Acceptance gates before MT5 trading bridge
- feed registry tests pass;
- unsupported symbols and methods correctly return WAIT/DATA UNAVAILABLE;
- Worker scanner produces idempotent signals from completed bars;
- existing Signal Board and Time-Based history remain unchanged;
- chart drawing persists correctly after pan/zoom/reload;
- ICT context rules have deterministic unit tests;
- scalp profile cannot start without tick/bid-ask data;
- performance metrics are reconciled and include all costs;
- no unverified strategy is marked verified or auto-published;
- deployment smoke tests pass.

The MT5 execution bridge can then be implemented and tested as a distinct later workstream. No live or demo orders are sent by this pre-MT5 package.
