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
