# Historical market research toolkit

This folder contains local-only CSV importers and a deterministic M1 opening-range research harness. It does not fetch market data, upload candles, publish customer signals, connect to MT5 or place orders.

## Run a local test

Keep raw data outside Git. Examples:

```sh
node research/run-orb-backtest.mjs --input /data/EURUSD.csv --format histdata-generic --symbol EURUSD
node research/run-orb-backtest.mjs --input /data/EURUSD.csv --format histdata-generic --symbol EURUSD --execution tp4-half-trail --cost-r 0.03 --out /data/orb-report.json
```

Supported formats:

- `histdata-generic`: HistData Generic ASCII M1 rows `SYMBOL,YYYYMMDDHHMM,O,H,L,C,V`.
- `histdata-ninja`: HistData NinjaTrader M1 rows `YYYYMMDD HHMMSS;O;H;L;C;V`.
- `binance-kline`: Binance Vision kline archives, where open timestamps may be milliseconds or microseconds.

HistData timestamps are converted from fixed EST (UTC-5) to UTC. This is not the same as interpreting the source timestamps as America/New_York; New York daylight saving is applied separately by the session calculation. HistData M1 is bid-only; its volume field must not be treated as centralised FX volume.

The harness runs 5, 15 and 30-minute New York opening ranges from completed M1 candles. The range must contain every expected minute. A signal requires an M1 close beyond the completed range, and entry is the following M1 open. If the next minute is missing, the entry is discarded. One trade per instrument per New York session day.

Two exit contracts are kept separate:

- `four-equal`: four equal legs close fully at 1R, 2R, 3R and 4R, with protective stops moving to breakeven, TP1 and TP2 after successive targets.
- `tp4-half-trail`: first three legs close at TP1-TP3; half of leg four closes at TP4; the remaining eighth of total initial risk trails one R behind the best price with a TP3 floor.

OHLC bars do not show the path inside a minute. Active stops are resolved before targets; newly activated BE/TP stops are rechecked. A trailing stop tightened and touched within the same bar is flagged ambiguous and conservatively booked at the TP3 floor.

The report includes all-history, chronological train/validation/out-of-sample summaries. The split is by session date, never random. These partitions are not a substitute for a pre-registered untouched final test set after strategy selection.

`--cost-r` is a single explicit whole-position round-trip cost assumption in R. It defaults to zero. It is a sensitivity input, not a broker quote. Broker spread, commission, slippage, swap, contract size, price precision and execution rules still need calibration.

No performance claims should be made from synthetic test fixtures. A strategy is not validated by passing the unit tests.
