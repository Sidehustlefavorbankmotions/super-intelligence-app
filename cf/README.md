# Super Intelligence: Cloudflare server
Legacy Cloudflare one-tap deploy link (bypasses the repository strategy-safety build step; do not use for this release): https://deploy.workers.cloudflare.com/?url=https://github.com/Sidehustlefavorbankmotions/super-intelligence-app/tree/main/cf
Creates its database tables and login secret on first run. Set ADMIN_EMAILS to your email so you get admin access.


## Strategy-safety build step

The strategy engine now has a guarded source transformation that wires in completed-candle filtering, previous-session lookup, and conservative intrabar execution. It aligns the signal-board payout accounting with the half-close-and-trail rule, safely resolves four-target signal-board and time-window plan-3 trades, and rechecks the performance ledger's newly activated breakeven stop after its first partial target. Relevant board, time-window and performance jobs use completed M15, H1, H4, daily, weekly and calendar-month candles. GitHub Actions apply the transformation after syncing embedded assets and before syntax checks/tests.

For a local Worker deployment, run these commands from the repository root first:

```sh
node scripts/sync-worker-assets.mjs
node scripts/apply-strategy-safety.mjs
cd cf
npx --yes wrangler@3 deploy
```

The patch script fails closed if expected source blocks do not match exactly once. It is designed to be repeatable and refuses to patch unknown source drift. Legacy time-window plans 1 and 2 remain separate and now have deterministic unit tests for same-candle stop/target ordering. These tests validate code paths only; stored-trade replay against original historical bars and broker execution details is still outstanding. Do not deploy the unpatched source through a separate Cloudflare upload path.


## Paper-engine health recording

The guarded release build wraps the scheduled Strategy Lab, time-based paper engine, signal board, Deriv paper bots and signal outcome tracker. When released, each run updates a latest-state KV key and appends a row to the existing D1 database's `si_engine_health_log` table when the state changes or at least every 15 minutes.

Recorded fields: engine ID, timestamp, health state, attempt/success/error timestamps, compact error text, run latency and compact scan/readiness metrics. The table is append-only; it is not a candle archive, a full trade journal or a profitability report. A D1 write failure does not stop an engine; the latest KV state remains available and records the history-write error.

Example D1 queries after deployment:

```sql
SELECT engine_id, state, COUNT(*) AS events,
       MAX(recorded_at) AS last_recorded_at
FROM si_engine_health_log
GROUP BY engine_id, state
ORDER BY engine_id, state;

SELECT engine_id, state, recorded_at, latency_ms, error, detail_json
FROM si_engine_health_log
ORDER BY recorded_at DESC
LIMIT 100;
```

The Worker cron runs once per minute; the five paper-engine jobs are staggered on five-minute offsets. The health record write throttle is at most one row per engine per 15 minutes unless the engine state/error changes. No live broker order execution is enabled by this recorder.

## Local historical research (not deployed)

A separate local-only toolkit now lives under `research/`:

- `research/historical-data.mjs` imports HistData Generic ASCII/NinjaTrader M1 and Binance kline CSVs, normalises timestamps, reports gaps/duplicates/invalid OHLC, and resamples only complete minute buckets.
- `research/opening-range-backtest.mjs` tests 5/15/30-minute New York opening ranges from one-minute candles with next-minute-open entries, conservative same-bar stop ordering, the two distinct four-leg payout contracts, and date-ordered train/validation/out-of-sample splits.
- `research/market-data-readiness.md` records the currently verified symbol coverage, proxy limitations and source licensing restrictions.
- `research/README.md` documents local CLI usage. Keep raw data and result files outside Git. Nothing in this research toolkit fetches data or sends research outputs to customers.

The 5/15/30-minute tests use synthetic fixtures to check mechanics only. No actual market-history file has yet been imported or backtested, so this release makes no claim about profitability. Obtain source permission before any commercial/customer-facing use of downloaded data or derived analytics.