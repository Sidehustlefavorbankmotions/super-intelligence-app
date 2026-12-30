# Market-data readiness and licensing register

**Status: private research planning only. No market files are committed to this repository and no external feed is connected to the production signal engine.**

Research instruments requested for the strategy programme:

| Platform instrument | First free-source candidate | Status | Important qualification |
|---|---|---|---|
| EURUSD | HistData EUR/USD M1/ticks | Listed | M1 bars are bid-only; tick Generic ASCII includes bid and ask. |
| GBPUSD | HistData GBP/USD M1/ticks | Listed | Same bid-only / tick-spread caveat. |
| USDZAR | HistData USD/ZAR M1/ticks | Listed | Verify month-by-month history and gaps before testing. |
| XAUUSD | HistData XAU/USD M1/ticks | Listed | Broker CFD price/contract may differ. |
| XAGUSD | HistData XAG/USD M1/ticks | Listed | Broker CFD price/contract may differ. |
| NAS100 | HistData NSX/USD | Index proxy listed | Not guaranteed identical to a broker NAS100 CFD or futures contract. |
| US500 | HistData SPX/USD | Index proxy listed | Not guaranteed identical to a broker US500 CFD or futures contract. |
| DXY | HistData UDX/USD | Dollar-index feed listed | Confirm exact methodology/contract before comparing to another DXY feed. |
| US30 | Dukascopy instrument list / MT5 broker history | Not confirmed in HistData FAQ list | Require exact Dow Jones / US30 coverage and symbol history confirmation. |
| NVDA | Exchange/broker data or a licensed US equity source | Not confirmed in HistData FAQ list | Corporate actions, splits, dividends, session calendar and delisted-symbol survivorship matter. |
| BTCUSD | Binance Vision BTCUSDT proxy; Dukascopy crypto CFD history candidate | Conditional | BTCUSDT is not BTCUSD; Binance dataset terms are restrictive for commercial outputs. |

## Provider register

### HistData.com — best initial M1 candidate for FX, metals, USDZAR and index proxies

Its current FAQ lists EUR/USD, GBP/USD, USD/ZAR, XAU/USD, XAG/USD, NSX/USD (Nasdaq 100), SPX/USD (S&P 500) and UDX/USD (US Dollar Index). Its available timeframes are ordered Tick and M1. Generic ASCII bar rows are `SYMBOL,YYYYMMDDHHMM,Open,High,Low,Close,Volume`. M1 prices are bid-based; the FAQ says forex volume is not aggregated and is removed. Generic tick rows contain DateTime, Bid, Ask, Volume, allowing a spread estimate at tick level. Its timezone is fixed EST (UTC-5) without daylight-saving adjustment.

**Rights:** free download is not the same as a clear commercial redistribution or derived-data licence. The public FAQ does not provide a clear grant for resale, customer-facing analytics or paid signal use. Keep data local and non-distributed; obtain written permission from HistData before any commercial or external display/use.

### TrueFX — historical bid/ask tick candidate for internal FX research

TrueFX advertises historical tick-by-tick data for 16+ major FX pairs. Its current terms grant access to download and view/analyse historical FX data for the user's own internal purposes; the terms prohibit transmitting, distributing, publishing or otherwise disseminating the system or its content, including FX prices. The terms also reserve Integral's rights in the data and restrict derivative works from the system. The terms currently state no access fee, but permit a fee change with at least 45 days' notice.

**Use decision:** potentially useful as an internal FX cross-check, not a signal feed or a source for customer-facing prices. Before using backtest-derived outputs beyond private internal analysis, obtain written clarification from TrueFX/Integral. TrueFX data is indicative and is not a broker execution record. Do not copy its raw prices or price-derived signals to the public app.

### SiftingIO — broad 1-minute cross-asset reference feed; free tier is non-commercial

SiftingIO's current product documentation describes UTC historical OHLCV bars at 1-minute intervals for Forex, US equities and commodities. Its public catalog includes USDZAR, NVDA, QQQ/SPY equity proxies, XAUUSD and XAGUSD. It advertises up to 25+ years of FX and US stock history and up to 20+ years for supported commodity series, but exact per-symbol coverage must be tested. The vendor says FX is aggregated from multiple liquidity/reference sources, commodity prices are multi-source derived values, and US stock prices are derived from licensed-source quote midpoints. These feeds are not guaranteed to match the user's MT5 broker CFD or an official exchange-of-record price.

The free tier currently includes 10,000 REST calls/month, five symbol subscriptions and full available historical depth, but the plan is explicitly described as personal/non-commercial. The pricing pages list Pro customer-facing commercial display at approximately USD 299/month for Forex and commodities and USD 399/month for US Stocks, subject to plan and upstream licensing terms. The terms reserve the need for additional pass-through permissions for certain display, derivative-work, redistribution and AI-training uses.

**Use decision:** do not use the free tier for a commercial product or publish outputs from it. It is a strong future cross-asset candidate only after checking the applicable market plan, customer-display rights, upstream restrictions and exact symbols with the vendor. No API key, trial or paid plan has been created or connected.

SiftingIO also publishes a 90-day, 1-minute sample for seven major USD pairs on Kaggle and describes it as being under an open licence. The exact Kaggle licence record and source metadata must be verified before the sample is used or redistributed; 90 days is only a parser/smoke-test sample, not enough for a robust strategy ranking.

### Dukascopy — technically useful but rights-gated

Dukascopy's official historical-data export describes Forex, commodities and indices, downloadable from tick through monthly intervals as CSV. Its JForex API documentation confirms historical bars and ticks can be accessed programmatically. However, its current public website terms restrict use to the user's own non-commercial purpose unless there is a written agreement, and restrict resale, transfer, distribution, publication and derivative use. Treat it as **not approved for company/product research or external use** until Dukascopy gives written permission that expressly covers the intended research, derived metrics and display scope. Exact requested instrument availability must also be checked.

### Binance Vision — deep crypto candles, not a default commercial source

The official public archive contains daily/monthly kline files and supports M1, M5 and other intervals. Spot archive timestamps from 2025 onward are microseconds; the parser normalises both millisecond and microsecond timestamps. BTCUSDT remains a USDT-quoted proxy, not necessarily the same instrument as a broker BTCUSD CFD.

The current Binance Vision Dataset Terms / FAQ (FAQ dated 21 December 2026) state that free datasets are available for specified non-commercial and personal uses, but commercial use of datasets or derived analytics in customer-facing products, paid analytics, subscriptions and trading-bot platforms requires a separate written enterprise data licence. **Do not publish Binance-derived signals, rankings, charts or models from this project without that licence.** Private use also needs to remain within the permitted non-production research scope.

### Yahoo Finance — keep as a labelled screening feed only

The current Worker adapter requests M5 with a short seven-day range and longer intervals with other windows. Yahoo's help page says information is provided as-is and must not be redistributed; it also says the information is informational and not intended for trading or investment purposes. Do not use Yahoo as the historical backtest ground truth or redistribute its data.

## Required data validation before any strategy ranking

1. Record source, instrument mapping, file path, retrieval time, checksum, timezone, interval, price side, contract/proxy identity and permission status.
2. Parse to UTC without losing original source-time metadata. HistData fixed EST is UTC-5 year-round; only then convert to the America/New_York calendar for session rules.
3. Report duplicate timestamps, out-of-order input, malformed OHLC, missing minutes, longest gap, month coverage and missing session opening bars. Weekend/holiday/venue breaks must be distinguished from unexplained gaps.
4. Compare overlapping dates against a second source and eventually the user's MT5 broker. A proxy should never be silently labelled as the broker's exact tradable symbol.
5. Do not infer true exchange volume from HistData FX M1's volume field. Volume-profile, VWAP, footprint, delta and order-book strategies remain blocked unless the necessary venue/broker volume or depth feed exists.
6. Use actual bid/ask or broker tick data for costs. A flat `cost-r` sensitivity is only a diagnostic, not a fill model.

## Immediate testing sequence

1. Validate M1 coverage and DST/session alignment for EURUSD and XAUUSD.
2. Run the 5/15/30-minute opening-range baselines separately for each market.
3. Check results by year, session and volatility regime, then chronological train/validation/out-of-sample partitions.
4. Compare against a second source and run the same rules on MT5 demo broker data.
5. Only then add additional time-based rules. Keep a separate test ledger per strategy; never reuse a composite consensus score as a strategy's historical performance.

## Source references (checked 30 December 2026)

- HistData FAQ and symbol/timeframe coverage: https://www.histdata.com/f-a-q/
- HistData detailed file formats and fixed-EST timestamp examples: https://www.histdata.com/f-a-q/data-files-detailed-specification/
- Dukascopy historical data export: https://www.dukascopy.com/swiss/english/marketwatch/historical/
- Dukascopy JForex historical data overview: https://wiki.dukascopy.com/en/development/strategy-api/historical-data/overview-historical-data
- Dukascopy history bars and ticks: https://wiki.dukascopy.com/en/development/strategy-api/historical-data/history-bars/ and https://wiki.dukascopy.com/en/development/strategy-api/historical-data/history-ticks
- Binance Vision public data archive and file formats: https://github.com/binance/binance-public-data
- Binance Vision dataset FAQ and current use restrictions: https://github.com/binance/binance-public-data/blob/master/FAQ.md
- Binance Vision dataset terms: https://github.com/binance/binance-public-data/blob/master/TERMS_AND_CONDITIONS.md
- TrueFX terms for historical FX data: https://www.truefx.com/truefx-terms-and-conditions/
- TrueFX historical tick-data coverage: https://www.truefx.com/
- SiftingIO Forex API coverage, 1m bars and plan rights: https://sifting.io/product/forex
- SiftingIO US Stocks API and NVDA/ETF coverage: https://sifting.io/product/stocks
- SiftingIO Commodities API and XAUUSD/XAGUSD coverage: https://sifting.io/product/commodities
- SiftingIO current market-by-market pricing: https://sifting.io/pricing?billing=monthly&market=forex
- SiftingIO Terms of Use (effective 26 April 2026; updated 9 May 2026): https://sifting.io/legal/terms-of-use
- SiftingIO 90-day 1m forex sample: https://www.kaggle.com/datasets/siftingio/major-forex-pairs-1-minute-ohlc-90-days
- Yahoo Finance information and redistribution notice: https://help.yahoo.com/kb/account/SLN2310.html

The presence of downloadable data does not itself grant a commercial data, redistribution or customer-facing derived-analytics licence. Obtain written permission where the applicable source terms require it.
