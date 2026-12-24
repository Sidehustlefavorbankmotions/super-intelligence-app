# Home 2 — Time-Based and Time vs Price integration audit

**Prepared:** 24 December 2026  
**Repository:** `Sidehustlefavorbankmotions/super-intelligence-app`  
**Development branch:** `home2-time-based-time-vs-price-floor`  
**Scope:** additive Home 2 copies only. The original Time-Based Strategy, Time vs Price, Signals, Technical AI, Time vs Price Chart Lab, Home 1 and MT5 pages are retained. No legacy signal/history store is merged into the Home 2 S28 ledger.

## Audit findings

### 1. Time-Based Strategy — existing page and Worker engine

The original Time-Based page is backed by a distinct Worker store, `tbs.json`, exposed through `/api/x?a=tbsignals`. It is not simply a set of session labels.

The Worker defines three New York hour-pair windows:

| Window | New York time | South Africa during US standard time | South Africa during US daylight time |
|---|---:|---:|---:|
| 1 | 01:00–02:00 | 08:00–09:00 | 07:00–08:00 |
| 2 | 07:00–08:00 | 14:00–15:00 | 13:00–14:00 |
| 3 | 09:00–10:00 | 16:00–17:00 | 15:00–16:00 |

The conversion is DST-aware using the `America/New_York` time zone. The Worker requests 15-minute candles from its existing delayed candle provider for 11 unique symbols drawn from the New York and London symbol sets.

The core method is an hour-pair mean-reversion model. Once a window has completed, the Worker measures the move from the first candle open to the final window close. If the absolute move reaches at least 0.5 × ATR, it fades the move: an upward move creates a SELL idea and a downward move creates a BUY idea. The window-open level is the 2R target and the stop is set at half the measured move from entry. This is a model definition, not proof of a positive edge.

The original paper-trade manager has four parts: TP1 is the smaller of 50 pips or 1R; the remaining stops move to entry after TP1; TP2 is the 2R window-open target; later parts use 15-pip and 20-pip trailing stages. The running trade is expired after 24 hours. The Worker schedules this engine every five minutes and also refreshes the stored results when the `tbsignals` endpoint is stale.

**Home 2 decision:** retain the original page and `tbs.json` history. The duplicate Time-Based floor is a Home 2 view of the shared S28 signals, filtered by session-related strategy IDs. It does not create another copy of the legacy hour-pair fade signal or import its statistics.

### 2. Time vs Price — research catalogue versus active scanner

The original Time vs Price page contains **28 research definitions** with independent descriptions, time zones, time windows, timeframes, entry conditions, confirmation rules, invalidations and target notes. These definitions remain in the original page's `Q` array and are reused by the Home 2 duplicate when it is embedded in the main application.

The Worker scanner is narrower than the 28-item educational catalogue:

| Worker scanner family | Scanner key |
|---|---|
| 5-minute opening range breakout | `orb5` |
| 15-minute opening range breakout | `orb15` |
| 30-minute opening range breakout | `orb30` |
| 60-minute initial balance | `ib60` |
| Asian sweep reversal | `asw` |
| Asian breakout retest | `abr` |
| London breakout | `lbr` |
| ICT previous-day raid | `ict_pd` |
| ICT equal-high / equal-low sweep | `ict_eq` |
| ICT Asian range raid | `ict_asia` |
| ICT New York AM Silver Bullet | `ict_sbny` |
| ICT London Silver Bullet | `ict_sblo` |

That is **12 scanner keys**, not 28 independent scheduled algorithms. The scheduled Worker process rotates through three symbols per run from its configured 12-symbol universe, uses 15-minute delayed candles, persists paper results in `tvps.json`, and runs every five minutes. The manual `ictscan` endpoint supports the selected symbol/timeframe/strategy scanner request. The `tvstats` endpoint aggregates the paper results; the signed-in `tvps` endpoint exposes its stored trade list. The page's own notes treat results as preliminary until there are at least 30 closed trades per strategy.

**Home 2 decision:** preserve all 28 research definitions and the original `tvps.json` paper history. In the Home 2 duplicate, every definition is visibly mapped to a Home 2 S28 family. Models with no one-to-one Home 2 rule are labelled CONTEXT / WAIT; mapping is not presented as proof that the Home 2 rule is an identical scanner.

### 3. Home 2 S28 — shared signal source

The Home 2 S28 catalogue has 29 underlying rule IDs, displayed as 28 families by grouping OTE and Fibonacci under Retracement while retaining their distinct rule IDs. Its separate signal ledger is `s28.json`, read through `/api/x?a=s28`. The Worker route validates symbol, direction, entry, stop and four ordered targets; it is a separate feed from the legacy `sigpub` list.

The S28 browser scanner is currently page-open dependent; the audit did not find a persistent scheduled S28 Worker scanner. The S28 ledger is therefore the correct shared source for the new duplicate pages, but an empty ledger must remain WAIT rather than be filled with invented signals.

## Home 2 duplicate-page implementation

The new sections in `option2.html` are:

- **Time-Based Strategy Floor:** copies the session-window layout, DST conversion, session filters, strategy teaching, Home 2 signals and a shared Home 2 M15 candle chart.
- **Time vs Price Strategy Lab:** reproduces the 28 original definitions and their detail notes, group/model/search filters and shared price chart; it uses S28 signal state and a one-to-one or context mapping.
- **Knowledge Floor:** lessons, quiz, side notes and real trading-floor / human-machine imagery.
- **Fundamentals & News:** reads the platform's `fundsig`, `mktnews` and `newsx` services. News cards preserve the returned title, source/domain, URL and timestamp where supplied.

The duplicate pages call only `/api/x?a=s28` for signal records. They do not call `tbsignals`, `tvps` or `tvstats` to build Home 2 signals or statistics. A signal is therefore not duplicated when it appears in both Home 2 pages.

### 4. Mapping — Time vs Price definition to Home 2 S28 family

| Time vs Price ID | Home 2 S28 family |
|---|---|
| 01 Session Anchor Reversal | Session Open |
| 02 Fifteenth-Candle Timing Reversal | Context only |
| 03 Bullish W-Formation Reversal | BOS / CHoCH |
| 04 Bearish M-Formation Reversal | BOS / CHoCH |
| 05–07 Silver Bullet FVG windows | Silver Bullet |
| 08–09 Kill Zone sweeps | Kill Zones |
| 10 Judas Swing | Liquidity Sweep |
| 11 Power of Three / AMD | Power of Three |
| 12 Asian Range Sweep | Asian Range Sweep |
| 13 Asian Breakout Continuation | Donchian Breakout |
| 14 London Session Breakout | Opening Range Breakout |
| 15 London False Breakout Reversal | Liquidity Sweep |
| 16–18 New York ORB models | Opening Range Breakout |
| 19 New York Opening Drive | EMA 8 Pullback |
| 20 New York Opening Reversal | Session Open |
| 21 New York Lunch Sweep | Liquidity Sweep |
| 22–23 Economic-news displacement | ATR Expansion (news context still required) |
| 24 London Fixing Window | Context only |
| 25 Frankfurt Open Range | Opening Range Breakout |
| 26 Tokyo Fix / Asian Time | Asian Range Sweep |
| 27 60-Minute Initial Balance | Opening Range Breakout |
| 28 Time-Aligned FVG Continuation | Fair Value Gap |

These are view mappings. They do not add or rename S28 rule IDs. They do not mean that an underlying strategy is automatically supported by every price feed. Order-book, footprint, VWAP and session-specific rules still require their stated feed capabilities and validation.

## Remaining implementation gates

1. A persistent scheduled S28 Worker scanner remains a separate development requirement.
2. The source feed registry must disclose delayed, proxy, simulated and unavailable data; unsupported methods must remain DATA UNAVAILABLE / WAIT.
3. The S28 signals still have the legacy four-target schema. Do not silently convert those records into five-leg TP5 trades.
4. The original Time-Based and Time vs Price histories remain separate and must not be combined with Home 2 performance.
5. Auto-execution remains disabled until the demo-only MT5 handshake, order/fill lifecycle and reconciliation are independently verified.


## Premium trading-floor redesign and independent strategy gallery

The follow-up Home 2 build adds a premium trading-floor visual system without removing the existing pages or replacing the Time-Based / Time-vs-Price copies:

- **Hero / intelligence map:** one low-opacity stock-exchange trading-floor photograph, a blended human/robot photograph, animated AI → AGI → ASI → Singularity progression, and a conceptual data workflow (collect, validate, analyse, think, draft, plan, distribute). The visual is explicitly identified as an illustrative workflow, not proof that every stage is an autonomous production agent.
- **Telemetry dials:** eight gauges computed from the selected Home 2 candle sample (EMA trend separation, RSI, ATR intensity, candle-body pressure, range expansion, trend persistence, OBV pressure and VWAP position). Volume-derived gauges stay unavailable when candle volume is missing.
- **Chart Studio:** a canvas candlestick chart using the existing Home 2 M15 candle feed; EMA 21/50 overlays, recent swing high/low levels, simple three-candle imbalance rectangles, latest matching S28 entry/stop/target levels, and user drawings (pan, trendline, long-risk/reward, short-risk/reward, horizontal level). User drawings are stored in browser localStorage on that device/browser.
- **Independent strategy gallery:** 14 additional non-session model variants, kept separate from the 28 Time-vs-Price research definitions and the existing S28 signal registry: EMA 21/50 pullback; 200 EMA + RSI(2) snapback; MACD zero-line retest; Bollinger re-entry; rolling VWAP reclaim; anchored VWAP swing retest; Ichimoku Kijun retest; ADX + DI filter; OBV divergence; Heikin-Ashi resumption; Keltner midline retest; CCI pullback; MFI exhaustion; Elder Impulse. These do not include session-window, Asia/London, Kill Zone, Silver Bullet, PO3 or opening-range templates.
- **Eight paper-replay bots:** each bot replays its own rule on the same selected instrument's M15 candles and a separate simulated $10,000 balance. Risk is fixed at $100 per initial trade; four equal parts are modelled at 1R, 2R, 3R and 4R. Stops move to breakeven after the first target and to the prior target after later stages. When one candle could have touched both stop and target, the stop is processed first. The simulation is gross of spread, commissions and slippage; the sum of independent account P/L can include correlated exposure.
- **Four-leg signal cards:** the new card layout reads the same S28 signal ledger; it does not create or publish duplicate records. It shows actual target hits and the stop level implied by the hit stage. The S28 ledger does not report realised R/P&L in its current record schema, so the card labels result as not reported rather than inventing a return.

### Strategy and simulation limits

The strategy gallery is a rule-study module, not a claim that any model has a verified high hit rate. Rule alignment (0–5) measures how many coded filters are met; it is not a statistical probability. The paper replay requires at least 207 candles to evaluate a completed bar after the 200 EMA warm-up. It uses the current M15 candle history from the Home 2 market-data engine, not independent H1/H4 data for each card. Some models (VWAP, anchored VWAP, OBV and MFI) will remain WAIT when volume fields are absent. The bot metrics show an early-sample warning below 30 closed trades. Results are not a persistent server-side backtest, not a live robot, not MT5 execution and not a replacement for walk-forward validation with realistic spread, commissions and slippage.

### Reading and validation sources

- Charles Schwab, [Choosing Technical Indicators to Analyze Stocks](https://www.schwab.com/learn/story/choosing-technical-indicators-to-analyze-stocks) (23 June 2026): moving averages, OBV, stochastic and RSI as commonly used indicator families; also stresses indicator confirmation and cautions against relying on technical analysis alone.
- Charles Schwab, [3 Strength Indicators for Assessing Stock Momentum](https://www.schwab.com/learn/story/3-strength-indicators-assessing-stock-momentum): RSI, MACD and ADX momentum context.
- Charles Schwab, [Bollinger Bands: What They Are and How to Use Them](https://www.schwab.com/learn/story/bollinger-bands-what-they-are-and-how-to-use-them): band width and volatility context; a band touch alone is not a signal.
- TradingView, [VWAP](https://www.tradingview.com/support/solutions/43000502018-volume-weighted-average-price-vwap/) and [Anchored VWAP](https://www.tradingview.com/support/solutions/43000669764-anchored-vwap-drawing-tool/): volume weighting and anchored calculation definitions.
- Rink (2023), [The predictive ability of technical trading rules](https://doi.org/10.1007/s11408-023-00433-2): results vary over time, weaken in later sample periods and are sensitive to transaction costs; in-sample winners did not persist out of sample.
- [No pain, no gain: You should always incorporate trading costs](https://doi.org/10.1016/j.econlet.2022.110584) (Economics Letters, 2022): transaction fees and liquidity costs matter when evaluating rule performance.

### Deployment state

These additions are committed to the home2-time-based-time-vs-price-floor development branch and its existing pull request. The Cloudflare production Worker is not changed by these branch commits until the pull request is merged and the Cloudflare deployment workflow succeeds.


## AGI learning and information exchange connections

Home 2 now has an **AGI learning & knowledge exchange** section that links to existing app views rather than inventing new routes:
- learn — course catalogue, learning pathways, exams and certificates.
- bookshelf — the existing member bookshelf and chapter reader.
- qa — Ask AI and earlier-answer history.
- aipage — AI and Super Intelligence capability overview.
- terminals — existing animated agent terminals and information-flow explanations.
- community — existing community dashboard.
- instr — interactive market instruments and measurement lessons.

When embedded inside the main app, the buttons invoke the parent app's existing tab action so they navigate to those views. In the standalone Vercel preview, where the parent app's session and routes are absent, the buttons open the main app and tell visitors to sign in. This is navigation into existing pages; it does not claim that every destination is a live collaborative chat or that AGI is deployed. The flow graphic is illustrative. Research notes do not automatically publish as trading signals or execute orders.

### Hero image treatment

The hero uses the existing Wikimedia stock-exchange trading-floor image as the low-opacity environmental layer and the existing Wikimedia human/robot image as the collaboration layer. The latest CSS makes the floor photograph subtler and the collaboration image clearer. The animated network, orbit and process labels are a conceptual interface illustration; they are not a recording of an autonomous AGI system.


## AI agent wall, humanoid imagery and measurement dashboard

A new **AI agent operations & measurement floor** section adds eight named, role-based desks:

1. Market Intelligence Agent — selected Home 2 candle availability and data freshness.
2. Strategy Analyst Agent — the 14 additional non-session strategy rule states.
3. Structure Research Agent — the separate 28-family S28 catalogue context.
4. Risk Guardian Agent — recorded S28 target hits and implied stop-protection stage; no broker order modification.
5. Signal Distribution Agent — shared S28 ledger records and direction/status.
6. Macro Intelligence Agent — actual news and economic-event cards returned by the platform feeds.
7. Learning & Knowledge Agent — seven unique routes into the existing learning and knowledge destinations.
8. Community & Research Agent — the existing Community dashboard destination.

The dashboard includes eight moving gauge instruments, summary counters, individual role status lines and an animated activity hand-off strip. It reads window.__h2LastData, the parent SI28.state.shared ledger, Home 2 strategy cards, bot cards, news/event DOM cards and the unique AGI routes. The gauges measure feed freshness, candle sample depth, model-state availability, recorded signal protection, news feed receipt, learning-route coverage and the number of paper-bot cards present. They do not represent hit-rate probabilities or strategy profitability. If data is missing or the feed is stale, the panel states WAIT / NO FEED instead of substituting invented statistics. The page exposes window.__h2AgentTelemetry for in-page diagnostics.

### Humanoid image references and licences

- [RoboManipal biped humanoid](https://commons.wikimedia.org/wiki/File:Humanoid_robot_(biped).png), PRATYUSH AGRAWAL, CC BY-SA 4.0 — used as a transparent-style research cut-out overlay.
- [Romeo humanoid robot](https://commons.wikimedia.org/wiki/File:Romeo_.png), SoftBank Robotics Europe, CC BY-SA 4.0.
- [Industrial humanoid robot](https://commons.wikimedia.org/wiki/File:Persona_AI_Humanoid.png), Roboticsfan, CC BY-SA 4.0.
- [Humanoid Robot](https://commons.wikimedia.org/wiki/File:Humanoid_Robot.webp), Wikideas1, CC0.
- [NAO humanoid robot at Georgia Tech](https://commons.wikimedia.org/wiki/File:Nao_humanoid_robot.jpg), Jiuguang Wang, CC BY-SA 3.0.
- [Humanoid robot being programmed](https://commons.wikimedia.org/wiki/File:Humanoid_robot_is_being_programmed.jpg), ZhanatKappassov, CC0.
- [Human touches robot hand](https://commons.wikimedia.org/wiki/File:Human-robot.jpg), Mohamed Hassan, CC0.

All references link to the source pages for the exact licence text. Retain these credits if the images are reused or redistributed. The page uses a mix of full photographic scenes and PNG cut-out styling; transparent appearance can depend on the source image's alpha channel and browser rendering.
