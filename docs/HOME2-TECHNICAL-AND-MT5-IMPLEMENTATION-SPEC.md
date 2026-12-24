# Home 2 — additive development and acceptance specification
**Date:** 24 December 2026  
**Branch:** `audit/home2-final-due-diligence-2026-12-24`  
**Principle:** ADD, DON'T SUBTRACT. This is a new integration layer over existing pages and engines.

## Product definition

Home 2 is the **Price Action & Market Intelligence Centre**. It answers:
1. What is price doing?
2. What higher-time-frame narrative and liquidity objective explain the move?
3. Which strategy models have a valid setup, with what invalidation and net reward-to-risk?
4. Is the feed healthy and can the demo terminal execute safely?
5. How is each trade managed through TP1, TP2, TP3, TP4 and the TP5 runner?

Home 1 remains the general platform overview. Time-Based Strategy remains session-clock intelligence. Time vs Price remains the research laboratory. Technical AI remains its 28-vote consensus scanner. The Signal Board remains the scheduled multi-horizon board. Home 2 unifies visibility; it does not replace those products.

## Layout and interaction

### 1. Hero and status strip
- Use the proposed wide human/AI trading-workspace image as a banner/background with a dark overlay.
- Keep all price numbers, controls and accessibility text on opaque high-contrast panels, not over busy photography.
- Show explicit states: DATA LIVE / DELAYED / PROXY / SIMULATED / STALE; BROKER DEMO CONNECTED / NOT CONNECTED; SCANNER ACTIVE / PAUSED; execution kill-switch state.
- Every status must derive from an actual heartbeat or provider response. Never animate an agent as "live" without an event or job record.

### 2. Market radar
- Multi-symbol quote grid for XAUUSD, NAS100, US500, US30, BTCUSD, EURUSD, GBPUSD, USDJPY, oil and silver.
- Each symbol carries the broker/provider mapping, venue, data type, last update, spread, session state and feed quality.
- Add market regime classification (trend, range, compression, expansion, volatile, news-distorted, illiquid) with evidence.
- Add cross-market relationships and SMT candidates only when both series are time-aligned and the reference contracts are valid.

### 3. Chart workspace
Reuse the existing Lightweight Charts foundation and the drawing tools from the Strategy Chart Lab. Do not create a second chart engine unless tests show the current engine cannot meet the requirements.
- Timeframes: M1, M5, M15, M30, H1, H4, D1, W1 and monthly where source data exists.
- Chart types: candles, line, area and bar.
- Interactions: wheel/pinch zoom, drag pan, price-axis zoom, reset/fit, crosshair, synced cursor, full-screen, mobile touch, saved layouts.
- Drawings: horizontal/vertical line, ray, trendline, parallel channel, rectangle/zone, FVG, order block, liquidity pool, Fibonacci retracement/extension, long/short position, text note and ruler/measurement.
- Drawings have draggable anchors, edit handles, visibility, lock, delete, undo/redo, z-order and persistence. Store coordinates as time/price values, not screen pixels, so drawings remain aligned when the user zooms, pans or resizes.
- Save personal layouts and annotations separately from the shared strategy overlays. A user's drawings must not alter the strategy engine's signal records.
- Layers toggles: BOS/CHoCH, MSS, FVG/IFVG, OB, liquidity, PD arrays, premium/discount, VWAP, volume profile, EMA, ATR, session bands and trade plan.
- Use actual data. Any example chart or synthetic fallback must be stamped SAMPLE / SIMULATED and cannot publish or execute.

### 4. ICT Context and Confluence
Add an optional context panel with:
- monthly / quarterly / weekly / daily narrative;
- quarterly shift and seasonal-liquidity context;
- previous day/week/month/quarter highs and lows;
- equal highs/lows and internal/external liquidity;
- defined dealing range, equilibrium, premium and discount;
- SMT divergence against a configured, time-aligned reference market;
- liquidity target status (not reached / reached / overshot);
- displacement, MSS, FVG, IFVG, OB/breaker and consequent encroachment;
- session and news-window context.

Treat the setup sequence as a dependency graph rather than independent votes. A liquidity sweep, displacement, MSS and FVG that belong to one price-delivery sequence must not be counted four times. A trade requires a valid target, entry trigger, invalidation, sufficient target room after costs and acceptable data/execution health.

### 5. Catalogue identity

Maintain separate catalogues and separate statistics:
- Home 2 S28 catalogue: preserve every current underlying rule ID. Group OTE and Fibonacci in a single Retracement display family while retaining independent rule IDs, versions, signal history and performance.
- Technical AI: preserve the 28 trend/momentum/volatility/price-action/ICT/COT consensus inputs.
- Time vs Price: preserve its separate 28 time/price identities and current scanner subset.
- Time-Based Strategy: preserve its current session mean-reversion model and history.
- Signal Board: preserve the existing 28 slots and six family profiles.
- ICT 2026 context overlays: add quarterly narrative, SMT, IFVG and CE as versioned optional overlay/model IDs. Do not replace existing definitions.

Every published item must include:
`signal_id, engine_id, catalogue_id, strategy_id, strategy_version, horizon_profile, symbol, broker_symbol, venue, timeframe, direction, entry_type, entry_range, stop, targets, risk_budget, reward_to_risk_net, data_source, data_timestamp, delay_status, expiry, invalidation, confluence_evidence, alert_state`.

Do not count two scanners that detect the same trade idea as two independent wins. Preserve their independent source records, then optionally link them to one `idea_group_id`.

## Scalp, intraday and swing profiles

Keep existing M15/H1/H4/D1/W1/monthly models and their histories. Add true M1 and M5 scalp profiles as new versions/families; do not simply rename M15 as scalping.

| Profile | Primary context | Trigger | Required data | Additional controls |
|---|---|---|---|---|
| Scalp M1 | M5/M15 structure | M1 microstructure trigger | Broker tick, bid/ask, spread, depth only if available | Strict spread/slippage/latency gates, rapid invalidation and max holding-time rule |
| Scalp M5 | M15/H1 structure | M5 trigger | Broker tick and M1/M5 bars | Spread/cost filters, news blackout, max active positions |
| Existing short-term M15 | H1 context | M15 trigger | Existing delayed research feed until broker mapping | Keep as legacy research profile; do not call it low-latency scalp |
| Intraday M15/H1 | H4/D1 bias | M15/H1 closed-bar confirmation | Broker bars/quotes for publication | Session, event and end-of-day risk checks |
| Swing H4/D1 | D1/W1 narrative | H4/D1 trigger | Reliable multi-timeframe history and broker quote | Swap/financing, weekend gaps, macro events, max holding horizon |
| Position W1/monthly | Monthly/quarterly narrative | W1/monthly confirmation | Long history and contract-adjustment rules | Lower frequency, larger stop distances, exposure and rollover controls |

Do not copy one risk or target setting across horizons. Each profile must have a versioned stop, sizing, expiry, max-hold, session, cost and exit model. Performance must be filterable by profile.

## Five-leg management — TP1 to TP5

Use five linked virtual legs under one trade group. Total setup risk is one approved risk budget distributed across the five legs; it is not five times the approved risk.

1. Entry: open five legs (or one aggregate position with virtual legs on a netting account). All legs receive the same initial structural invalidation stop. Store actual fills, volume, costs and broker ticket/deal IDs.
2. TP1: close leg 1. Move stops on legs 2–5 to entry (breakeven), adjusted only for defined costs if the user explicitly enables cost-aware BE.
3. TP2: close leg 2. Move stops on legs 3–5 to TP1.
4. TP3: close leg 3. Move stops on legs 4–5 to TP2.
5. TP4: close leg 4. Move the remaining leg 5 protective stop to TP4.
6. TP5 runner: there is no mandatory fixed TP5 price. The runner remains open while price extends and exits when its trailing stop is hit. A return to TP4 must close it because TP4 is the hard protected floor/ceiling.

BUY trail:
`runnerSL = max(previousSL, TP4, highWatermarkSinceTP4 - trailDistance)`

SELL trail:
`runnerSL = min(previousSL, TP4, lowWatermarkSinceTP4 + trailDistance)`

Trail modes:
- ATR trail: a tested ATR multiple;
- structural trail: behind a confirmed swing low (BUY) / swing high (SELL);
- hybrid default: structural swing plus ATR buffer, ratcheted only tighter.

Rules:
- Never widen the stop or move it away from profit.
- The runner's TP4 stop must be broker-side. The local EA may trail it, but the Worker must store and reconcile each change.
- Use broker exit-side prices (Bid for long exits, Ask for short exits) and broker stop/freeze constraints.
- A failed stop modification never clears the prior protective stop. Alert, retain the previous stop and retry safely.
- Gaps can execute beyond TP4; disclose slippage rather than promise an exact TP4 fill.
- Backtests must resolve bars where TP and SL are both touched conservatively or use real ticks. Do not use future candle data.
- On netting accounts, keep a virtual leg ledger and partial-close volume correctly; on hedging accounts, manage distinct position tickets.
- If broker minimum volume prevents five meaningful legs, reject the five-leg plan or use the explicitly configured virtual-leg method. Never silently multiply risk.

## MT5 plugin / execution infrastructure

### Recommended first route: native Expert Advisor
Build `SuperIntelligenceExecutionAgent.mq5` as an Expert Advisor, not an indicator. It runs on the user's MT5 desktop or VPS. The website/mobile app is the command, approval, monitoring and notification surface.

EA responsibilities:
- identify account login, server, currency, leverage, trade mode and netting/hedging mode;
- enforce DEMO-only and exact account/server allowlist on every command;
- map broker symbols and inspect digits, tick size/value, lot min/max/step, spread, stops/freeze distance, fill policy, margin and sessions;
- poll signed commands from the Worker via TLS;
- reject expired, duplicate, out-of-sequence or over-risk commands;
- preflight orders, submit and inspect broker retcodes;
- use trade-transaction events to capture order/deal/partial-fill/close changes;
- manage five linked legs and server-side protective stops;
- send heartbeats, execution acknowledgements, positions, history and reconciliation deltas;
- retain protective stops during a network outage and block new orders when the Worker/data feed is unreachable.

Worker responsibilities:
- authenticated terminal registration and revocation;
- `mt5heartbeat`, `mt5poll`, `mt5ack`, `mt5execution`, `mt5positions`, `mt5history`, `mt5modify`, `mt5reconcile` and `mt5kill` APIs;
- command signing, nonce, expiry, sequence, idempotency and audit logs;
- D1 trade/command/leg/position ledger; KV only for ephemeral state/cache; Durable Object or equivalent per-account serialization if required;
- risk caps and account-level kill switch;
- reconciliation between desired trade state and broker truth.

Never put broker passwords in page JavaScript, local storage, chat, analytics, Worker request logs or source. Terminal credentials remain local. A MetaApi adapter can be added as an alternative, but only after its actual account deployment, permissions, pricing, token storage and connection lifecycle are verified.

### Demo-only launch gate
- EA identifies `ACCOUNT_TRADE_MODE_DEMO` and refuses REAL/CONTEST unless separately reviewed.
- Worker independently checks the allowlisted demo account and server.
- Auto-entry defaults OFF. Start in read-only heartbeat, then dry-run, then one manually approved demo order, then a bounded demo-auto test.
- No production/live account fallback.
- The terminal can run on a desktop/VPS; a phone can monitor and approve but cannot host the EA.

## Free feeds and widgets

Integrate provider adapters behind a single schema. Do not let UI components call providers directly or mix price series.

- Binance Market Data Only: free public crypto market data, REST and WebSocket, no authentication. No user-account stream; not a Forex or index provider.
- CoinGecko Demo: key stored in Worker secret, cache responses, enforce monthly credits/rate limits.
- Frankfurter: currency reference conversions only, not intraday Forex quotes.
- FRED: macro time series with a registered API key; expose source, release and date.
- CFTC COT: preserve existing weekly positioning data and its publication date.
- Broker MT5: source of truth for tradable symbols, bid/ask, spread and execution testing.
- Do not use Twelve Data Basic for customer-facing data display: its individual Basic tier is licensed for personal/internal use. A public site requires a suitable business licence.
- Add official release-calendar adapters for BLS, BEA, Federal Reserve, ECB and SARB; store expected/actual/prior/revision and timezone. News sentiment is context only; no web-scraping of paywalled or access-restricted calendars.
- Add feed widgets: quote freshness, source/venue badge, spread, latency, data-quality alert, event countdown, market-session clock, COT last publish date, and broker connection heartbeat.

## Chart and drawing acceptance tests

- wheel/pinch zoom works at mouse/touch locations without losing the selected candle;
- drag pans time axis; price-scale drag adjusts vertical range;
- horizontal/vertical line, ray, trendline, channel, zone, FVG/OB, Fibonacci, ruler and long/short position drawings can be created;
- drawing anchors can be moved/edited; undo/redo/delete/lock/hide works;
- drawing coordinates remain attached to time/price after zoom, pan, resize, timeframe change and reload;
- user drawings persist separately from shared model overlays;
- mobile touch supports pan/zoom and an accessible tool picker;
- symbol/timeframe change does not mis-map a drawing to the wrong instrument.

## Data and research acceptance tests

For every strategy/profile/version:
- historical data source and symbol mapping verified;
- candle close rules and no-lookahead tests pass;
- session timezone and DST tests pass;
- spreads, commission, swaps, slippage, gaps and partial fills are modelled;
- each strategy is evaluated on a time-ordered holdout and walk-forward runs;
- performance dashboard exposes N, net expectancy, average win/loss R, profit factor, drawdown, recovery, losing streak and execution cost;
- no strategy is ranked solely by win rate or gross growth;
- order-book-only methods remain WAIT without a genuine required feed;
- signal expiry, invalidation, duplicate publication and alert deduplication tests pass.

## Execution and TP5 acceptance tests

- demo account identity check passes; real-account test is rejected;
- order pre-check and margin/risk sizing work for each broker symbol;
- no duplicate order when polling repeats the same idempotent command;
- server retcodes, partial fills, rejected orders and transaction events reconcile;
- TP1 closes leg 1 and moves remaining stops to BE;
- TP2 closes leg 2 and moves remaining stops to TP1;
- TP3 closes leg 3 and moves remaining stops to TP2;
- TP4 closes leg 4 and moves runner stop to TP4;
- runner stop ratchets after higher highs / lower lows and never loosens;
- a retrace to TP4 closes the runner; a continuing trend keeps the runner open;
- SL modification rejection, network loss, terminal restart, market closure and spread spikes retain protection and trigger alerts;
- netting and hedging account modes are tested separately;
- kill switch blocks new trades, while close-all is a distinct explicit action.

## Release sequence

**Phase 0 — audit & preservation:** complete source map, add test coverage, verify deployment secrets and environment.  
**Phase 1 — data registry:** provider adapters, symbol map, source metadata, stale-feed logic, cache and licensing controls.  
**Phase 2 — Home 2 UI:** integrate reusable chart workspace, radar, ICT context, catalogue tabs, agent event log and profile selectors; no live orders.  
**Phase 3 — scanner:** persistent Home 2 scan job with idempotent signals; preserve legacy browser scan.  
**Phase 4 — trade manager:** additive five-leg schema, TP1–TP4 ladder and TP5 runner, backtest/sim harness.  
**Phase 5 — MT5 demo bridge:** read-only handshake, dry-run, manually approved demo order, then controlled demo-auto.  
**Phase 6 — validation:** out-of-sample, shadow-forward, broker-statement reconciliation, test reports and operational sign-off.  
**Phase 7 — deployment:** only after all gates pass; deploy from main with explicit credentials and verify the live Worker version and smoke tests.

## Definition of done

- Existing pages, routes, history and account features remain accessible and unchanged in their legacy behaviour.
- Home 2 shows correct strategy identity, source status, charting, ICT context, profile filter and the 5-leg runner.
- Scalp M1/M5, intraday and swing are separately tested and reported.
- MT5 demo execution is confirmed by broker-side transactions and reconciled history, not by a UI status label.
- No simulated/delayed/proxy source can publish an executable signal.
- All performance claims are labelled with sample size, date range, account/feed type and whether they are backtest, demo-forward or independently verified.
