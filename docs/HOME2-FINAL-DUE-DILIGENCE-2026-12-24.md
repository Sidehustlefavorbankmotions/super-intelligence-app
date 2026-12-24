# Super Intelligence — Home 2 final due-diligence audit
**Audit date:** 24 December 2026  
**Repository:** `Sidehustlefavorbankmotions/super-intelligence-app`  
**Audit base:** `ceeb2bcc802d0369a0a5bd273d0d947ca7a28e6a`  
**Branch:** `audit/home2-final-due-diligence-2026-12-24`  
**Scope:** additive research and implementation planning only. No production page, Worker route, strategy record, signal history, payment flow, or account record is removed or rewritten by this audit branch.

## Executive assessment

The platform already contains several distinct market-analysis and signal engines. They must remain separate in the data model and in performance reporting. The present implementation has useful groundwork—scheduled Worker scans, a delayed-candle Technical AI page, chart overlays, a chart laboratory, a multi-horizon signal board, an MT5 account-management prototype and a global kill switch—but it does not yet provide a complete, broker-connected Home 2 execution product.

The biggest gaps are:
1. Home 2's current S28 browser scanner is page-open dependent; it is not a persistent server-side scanner.
2. Home 2 currently contains 29 underlying rule IDs while the page is presented as a 28-strategy catalogue. OTE and Fibonacci are separate. Keep both rule IDs and results; group them under one displayed Retracement family rather than deleting either.
3. The scheduled Signal Board already has scalp/intraday/swing profiles, but its M15 profile is not genuine M1/M5 scalping, and the board's four-target accounting does not implement the requested five-leg staged stop ladder.
4. The MT5 account-management UI and Worker routes are a prototype. The source contains account configuration, risk settings, robot selection and kill controls, but no proven terminal heartbeat/polling/order/fill/reconciliation lifecycle.
5. The current data mix is suitable for research and visual analysis only. It is not a uniform execution-grade feed for FX, metals, indices, crypto, order-book and footprint methods.
6. The current GitHub test suite does not establish correctness of the S28 engine, Signal Board, Time-Based engine, Time-vs-Price scanners, five-leg management or broker execution.

## Repository and deployment status

Latest main commit inspected: `ceeb2bcc802d0369a0a5bd273d0d947ca7a28e6a`.  
The latest inspected GitHub Actions run is [run 51523773463](https://github.com/Sidehustlefavorbankmotions/super-intelligence-app/actions/runs/51523773463). Homepage sync, JavaScript syntax validation and the existing payment/rewards/staking regression tests passed. The Cloudflare deployment step was skipped because the workflow did not have the required Cloudflare deployment credentials. Therefore, source validation is not proof that the latest code is live on the Worker.

The workflow deploys on pushes to `main`; pull-request runs skip the deploy step. This audit branch is not a production deployment. Do not merge or deploy until the missing gates in this audit have passed.

## Existing engines — keep all of them

### A. Home 2 / Option 2 — S28 price-action scanner
- Current source catalogue has **29 underlying rule IDs**, not 28: BOS/CHoCH, liquidity sweep, FVG retest, OB retest, OTE, EMA crossover/pullback, RSI reversal, MACD, Bollinger, Supertrend, Donchian, ATR expansion, Asian sweep, Kill Zones, Silver Bullet, PO3, session open, ORB, VWAP, volume profile/POC, Bookmap, Footprint, EMA trend filter, MTF, RSI divergence, Stochastic, Ichimoku and Fibonacci.
- Display proposal: 28 families, with OTE and Fibonacci nested under a Retracement family. Preserve their distinct rule IDs, rule versions, backtests, signal history and performance metrics.
- It reuses the existing Strategy Studio candle function. Data is not consistently broker-native: crypto may use exchange/aggregator candles, XAUUSD can use PAXG as a proxy, and unsupported markets may use synthetic/demo history. A simulated or proxy feed must never be described as a real broker quote.
- The browser scanner refreshes while the Home 2 page is open. Admin auto-publishing is also page-open dependent. The Worker cron does not currently call the Home 2 S28 scan as a persistent independent scheduled engine.
- The S28 signal persistence model currently carries four targets. Add TP5 without altering existing signal records or the legacy four-target reader.

### B. Technical AI — 28-strategy consensus analysis
- Existing page is described in source as a 28-strategy technical scanner across 18 markets.
- It groups votes into trend, momentum, volatility, price action, ICT/smart money and COT/positioning.
- It already includes a TradingView Lightweight Charts 4.1.3 chart, EMA/Supertrend/structure/OB/FVG/pivot/Fibonacci overlays and a strategy-agent conversation panel.
- The source explicitly describes the candle feed as delayed. It is a market-analysis consensus view, not proof that each of its 28 component ideas is a profitable, independently backtested strategy.
- It includes weekly CFTC COT context. COT should remain a slow positioning input, not be treated as a tick-level entry trigger.

### C. Time vs Price / Strategy Chart Lab
- Preserve the separate 28-entry time/price research catalogue.
- The current Worker scanner implements a subset of time/price models and ICT variants, rather than 28 distinct independent live scanners. Current backend families include ORB/initial-balance patterns and several ICT/session patterns.
- The chart laboratory already has pan/zoom, crosshair, candle/line display and drawing state stored in the browser. Reuse and extend these chart capabilities for Home 2; do not remove the lab page or its drawings.
- Its data is delayed/research-oriented and must be labelled accordingly.

### D. Time-Based Strategy
- Preserve the current session-window page and its history.
- Its main Worker method is a session-window mean-reversion model around an opening reference, not a full set of 28 ICT systems.
- Keep session time zones DST-aware. A fixed New York-to-SAST conversion is incorrect throughout the year.

### E. Scheduled Signal Board
- Worker cron already runs a separate background board.
- The board has 28 *call slots* across six family profiles (8 + 8 + 4 + 4 + 2 + 2), not 28 unique strategy algorithms.
- Current families are M15 short-term/scalp-labelled, H1 intraday, H4 swing, D1 swing, W1 swing and monthly swing.
- The M15 family can remain open for up to 24 hours; the H1 family can remain open for up to 72 hours. Those expiry windows do not make them a proper low-latency M1/M5 scalp engine or a strict same-session intraday engine.
- The current board derives trade ideas from aggregated technical analysis/confluence. It should not be conflated with the independent S28 rules or the Time-vs-Price catalogue.
- Current four-target progression moves the stop to entry after TP1. It does not implement the full TP1→BE, TP2→TP1, TP3→TP2, TP4→TP4 runner-floor sequence.

### F. All Signals / performance / journal
- Keep published signal cards, waiting/running/closed states, alerts, journal, history and existing performance pages.
- Add fields and new views alongside the existing four-target fields. Migrate reads compatibly; do not silently reinterpret historical four-target trades as five-leg trades.

## MT5 integration audit

The Worker has `mt5`, `mt5admin`, `mt5set`, `mt5conn` and `mt5kill` account/control routes. It stores account metadata, risk acknowledgement, caps, robot selection and connection state. The UI itself marks live syncing as a prototype requiring the server worker.

The Worker checks whether `METAAPI_TOKEN` exists when setting a connection status, but the inspected deployment source contains no actual MetaApi API request or trading-stream client. The GitHub deployment workflow does not currently pass `METAAPI_TOKEN` as a secret. No verified EA heartbeat, command polling, order submission, broker retcode processing, fill event, position reconciliation or TP5 server-side manager was found.

Therefore:
- retain the current account settings and kill-switch UI;
- treat its connection state as **prototype / not connected** until a real broker handshake is proven;
- implement a native MT5 Expert Advisor (EA) first, with an optional MetaApi cloud adapter later;
- never show "connected", "live" or "execution ready" merely because a token is configured.

Official MetaApi documentation says its platform can read account/position/order state, execute trades, stream quotes/candles/ticks/order book and read history. It is a viable alternative integration, but it is a third-party service and needs a real account deployment, credentials, costs and security review: https://metaapi.cloud/docs/client/

Official MQL5 `WebRequest` is synchronous, can be called only by Expert Advisors and scripts, requires the Worker URL to be allowlisted in MT5 Options, and cannot run in the Strategy Tester: https://www.mql5.com/en/docs/network/webrequest . Keep the EA's local stop manager and tick handling inside MT5. Use a mock/file adapter for Strategy Tester tests.

## ICT research checked on 24 December 2026

The official Inner Circle Trader channel's most recent surfaced lecture is [The Most Important Smart Money Concept Lecture](https://www.youtube.com/watch?v=UdaYNSypleo), published 28 November 2026. The channel also lists recent NQ price-action commentary, an October 2026 NFP lecture and a 2026 non-farm-payroll execution tutorial.

A third-party transcript/notes page for the 28 November lecture identifies the main themes as:
- quarterly shifts and seasonal liquidity exhaustion;
- higher-time-frame daily narrative and liquidity objectives;
- SMT divergence between correlated index futures (the cited example compares NQ with ES and Dow);
- dealing ranges and premium/discount;
- inversion fair value gaps (IFVG);
- consequent encroachment (midpoint) of an imbalance or wick;
- intraday reversal logic after an identified liquidity objective has been fulfilled.

Transcript/notes reference: https://edgeofict.com/learn/mentorship-2026/the-most-important-smart-money-concept-lecture

Implementation rules:
1. Quarterly shift is a higher-time-frame narrative filter, not an independent market order.
2. SMT must compare valid, time-aligned, liquid reference instruments (for example actual front-month NQ/ES/YM futures). A CFD, ETF or stale proxy must be labelled as a proxy and cannot silently substitute for the futures contract.
3. A liquidity objective must be mapped before choosing an entry; the system should recognise when the objective has already been reached and avoid chasing after delivery.
4. Premium/discount must be calculated from an explicit, versioned dealing range. Do not label arbitrary swing points as a dealing range.
5. IFVG must be defined programmatically as an existing imbalance that is invalidated by a confirmed close through the zone and then acts as an opposing-side reference on a retest. Keep it distinct from a normal FVG retest.
6. Consequent encroachment is a measurable 50% reference, not a magical standalone trigger.
7. Sweep, displacement, MSS and FVG are linked stages in one setup sequence. Do not count them as four independent votes in the confluence score.
8. The new ICT context layer should be additive and separately versioned. It must not delete the existing 28/29 strategy entries.

Also retain the established foundational teaching queue:
- 2022 Mentorship Episode 3 — Internal Range Liquidity and MSS: https://www.youtube.com/watch?v=nQfHZ2DEJ8c
- Episode 6 — Market Efficiency Paradigm / institutional order flow / FVG: https://www.youtube.com/watch?v=Bkt8B3kLATQ
- Episode 7 — Daily Bias: https://www.youtube.com/watch?v=G8-z91acgG4
- Episode 10 — Economic Calendar: https://www.youtube.com/watch?v=S9ORTYmXwdE
- Episode 18 — Order Block theory: https://www.youtube.com/watch?v=eai0nHhAC8w
- OTE primer: https://www.youtube.com/watch?v=Cg0-CFJOJvg
- 2023 Silver Bullet: https://www.youtube.com/watch?v=tRq1hyGGtl4

The lecture and videos are educational material, not audited proof that an automated interpretation has an edge. Store Super Intelligence's own exact rule definitions; do not imply endorsement by ICT.

## Independent strategy-platform due diligence

### Myfxbook
Myfxbook's verification guide says Track Record verification checks that the displayed trade history matches the broker platform history; Trading Privileges checks that the account owner has the master password / ability to trade. These are different checks: https://www.myfxbook.com/help/knowledge-base/verification/

Myfxbook's terms explicitly warn that system performance claims should be treated as hypothetical and may exclude fees, spreads and commissions. Verification does not make future performance guaranteed or remove the need for independent cost-aware testing: https://www.myfxbook.com/terms

Use Myfxbook as an independent trade-history evidence source, not as a list of universally "best" strategies.

### MQL5 Signals
The public MT5 Signals table observed on 24 December 2026 showed, among other rankings:
- Harmonizer High Risk: 4,170% displayed growth, 115 weeks, 1,226 trades, 65% wins, PF 1.89, 18% drawdown, 1:500 leverage.
- Gold Breakout PRO All Star: 1,703% growth, 51 weeks, 147 trades, 67% wins, PF 2.04, 35% drawdown, 1:100 leverage.
- MSC SuperGold Pro: 24,293% growth, 110 weeks, 3,162 trades, 76% wins, PF 1.82, 53% drawdown, 1:500 leverage.

These are changing marketplace snapshots, not endorsements. The growth and leverage figures must be considered together with drawdown, account type, deposits/withdrawals, slippage, trade size and survivorship. MQL5 itself describes Signals as a copy-trading service: https://www.mql5.com/en/signals/mt5/list

### FX Blue
A publicly visible FX Blue real-account page observed on 24 December 2026 showed 84.9% win rate and PF 1.58 alongside peak drawdown of -87.5% and risk of ruin of 99.1%. The same profile showed average loss materially larger than average win. This is a useful warning: win rate alone is not a quality ranking. It is not a recommendation or a benchmark system: https://api.fxblue.com/users/realtime

## Data-feed due diligence

| Provider / source | Free or accessible use | Good for | Not good for |
|---|---|---|---|
| Binance public Market Data Only API | Public endpoints without an API key | Crypto trades, order book, candles and WebSocket market data | FX, XAUUSD, broker CFD prices or broker account/order streams |
| CoinGecko Demo | Free demo key, limited monthly credits and rate limits | Crypto metadata, reference prices and asset context | Low-latency scalp execution or unlimited multi-user public display |
| Frankfurter | Free, no key | Reference FX conversion rates and historical daily rates | Intraday Forex quotes or MT5 execution prices |
| FRED | Free registered API key | Macro time series, rates, releases and economic context | Tick/candle market feed or trading execution |
| CFTC COT | Public weekly report/data | Positioning context | Intraday entries or a live sentiment feed |
| MT5 broker stream | Broker account / terminal connection | Authoritative quote, spread and symbol specifications for that demo account | Consolidated market-wide FX order book |
| Twelve Data Basic | Free for testing/personal/internal use; 800 API credits/day and 8 credits/minute on Basic | Development tests and internal prototypes | Public website/customer-facing commercial data display under the individual Basic licence |

Official references:
- Binance public market-data endpoints: https://developers.binance.me/en/docs/products/spot/faqs/market_data_only
- CoinGecko Demo authentication: https://docs.coingecko.com/demo/reference/authentication
- CoinGecko pricing/limits: https://www.coingecko.com/en/api/pricing
- Frankfurter: https://frankfurter.dev/
- FRED API: https://fred.stlouisfed.org/docs/api/fred/overview.html
- Twelve Data licensing: https://twelvedata.com/pricing

Feed rules:
- XAUUSD must use the selected broker's XAUUSD feed for executable signals. PAXG is a separate tokenised asset and may only appear as a labelled proxy.
- NAS100/US500/US30/USOIL/XAGUSD require broker or correctly identified exchange/proxy mapping; never silently map an ETF or CFD to an underlying futures contract.
- M1/M5 scalping requires actual tick/bid/ask data and measured spread/slippage. Delayed 15-minute bars are categorically insufficient.
- VWAP requires reliable timestamped volume; POC/volume profile requires volume-at-price; Footprint/delta needs trades and aggressor-side volume; Bookmap requires Level-2 order-book depth. If the feed does not supply these, the strategy must show DATA UNAVAILABLE / WAIT.
- Every quote, candle and signal must carry provider, venue, symbol mapping, delay, timestamp, bid/ask, spread, volume type and data-quality status.
- Free providers are reference/research feeds unless their terms and technical characteristics specifically allow production display and the necessary latency/accuracy.

## Strategy validation policy

Rank strategies primarily by robust **net expectancy after all execution costs**, not by headline win rate. For average loss = 1R:
`E_net = p × averageWinR − (1 − p) × 1R − costsR`

Required evidence per strategy, timeframe, symbol, profile and rule version:
- trade count and date coverage;
- net expectancy in R;
- average win R / average loss R;
- profit factor and win rate;
- equity and balance drawdown;
- recovery factor and maximum losing streak;
- spread, commission, swap and slippage;
- latency, rejects, partial fills and time-in-market;
- OOS / walk-forward consistency and confidence interval;
- performance by regime, session, direction and instrument;
- demo-forward results reconciled to the broker statement.

Use chronological train/validation/untouched holdout periods, walk-forward evaluation, realistic spread and slippage, and a separate demo-forward phase. Use multiple-testing controls such as Probability of Backtest Overfitting and Deflated Sharpe Ratio. Do not select the top model from the same data used to tune it. A low-frequency strategy with limited trades must be marked preliminary rather than promoted because its win rate is high.

## Non-negotiable preservation and safety rules

- **ADD, DON'T SUBTRACT.** No existing route, page, nav item, signal history, user settings, strategy ID, payment flow or data record is to be removed.
- Keep Home 1, Home 2, Time-Based Strategy, Time vs Price, Technical AI, Signals, All Signals, Performance, Research and existing account pages.
- Use versioned strategy records and additive schema migration. Preserve old signal readers and legacy four-target trade records.
- Signal colours: BUY green with upward arrow; SELL red with downward arrow; WAIT neutral. Entry/stop/targets and triggered milestones must be visually distinct.
- Notifications must link to the exact signal ID and current state. Do not notify on every scanner poll; notify on meaningful state change.
- Demo-only execution gate until explicitly passed and separately reviewed. Block real accounts both in EA and Worker.
- Keep broker master password out of website/browser storage, Worker logs, source files, analytics and chat. Prefer terminal-local credentials; a read-only investor password is for monitoring only.
- Every trade must have a broker-side protective stop. Network loss blocks new orders, but must never remove existing protection.
- Kill switch blocks new entries; close-all is a distinct, explicit action with a separate confirmation and audit entry.
- Do not mark a trade as filled because an order was submitted. Reconcile broker retcodes, deals, partial fills and positions.

## Next work package

1. Add a persistent, versioned Home 2 scanner to the existing Worker schedule. Keep browser scanning as a manual/visual preview only.
2. Add a clear strategy registry that identifies each engine/catalogue and prevents overlapping duplicate publication.
3. Add the ICT 2026 context layer (quarterly narrative, SMT, liquidity objectives, premium/discount, IFVG and CE) as context overlays and testable rules.
4. Add true M1/M5 scalp profiles while retaining the legacy M15 profile. Retain existing intraday and multi-timeframe swing families.
5. Add the 5-leg trade ledger and TP5 runner manager.
6. Complete the demo-only MT5 EA/Worker handshake, order and event reconciliation.
7. Add data-source health and licensed free-feed adapters.
8. Add automated unit, backtest, integration, browser and MT5 demo acceptance tests before deploying.

No strategy is approved for automatic trading solely by this audit.
