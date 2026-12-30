import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseHistDataGenericCsv,
  parseHistDataNinjaCsv,
  parseBinanceKlineCsv,
  candleQualityReport,
  resampleMinuteCandles
} from '../research/historical-data.mjs';
import { createDataProvenance } from '../research/data-manifest.mjs';
import {
  runOpeningRangeBacktest,
  splitTradesChronologically
} from '../research/opening-range-backtest.mjs';

function nyStamp(day, hour, minute) {
  // Deterministic test fixture dates: 2026-07 is New York daylight time (UTC-4).
  const [year, month, date] = day.split('-').map(Number);
  return Date.UTC(year, month - 1, date, hour + 4, minute);
}
function candle(t, o, h, l, c) { return { t, o, h, l, c }; }

function makeOrbDay({ day = '2026-07-06', rangeMinutes = 5, direction = 'buy', scenario = 'tp4' } = {}) {
  const rows = [];
  const rangeHigh = 100, rangeLow = 99;
  for (let m = 0; m < rangeMinutes; m++) {
    rows.push(candle(nyStamp(day, 9, 30 + m), 99.6, m === 1 ? rangeHigh : 99.9, rangeLow, 99.7));
  }
  const breakoutTime = nyStamp(day, 9, 30 + rangeMinutes);
  if (direction === 'buy') rows.push(candle(breakoutTime, 100, 100.3, 99.9, 100.2));
  else rows.push(candle(breakoutTime, 99, 99.1, 98.7, 98.8));

  const entryTime = breakoutTime + 60_000;
  const entry = direction === 'buy' ? 100.2 : 98.8;
  const stop = direction === 'buy' ? rangeLow : rangeHigh;
  const risk = Math.abs(entry - stop);
  const sign = direction === 'buy' ? 1 : -1;
  rows.push(candle(entryTime, entry, entry + sign * 0.1 * risk, entry - sign * 0.1 * risk, entry));

  if (scenario === 'initial-stop-and-target') {
    rows.push(candle(entryTime + 60_000, entry, entry + sign * 1.2 * risk, entry - sign * 1.2 * risk, entry));
  } else if (scenario === 'tp1-then-be') {
    rows.push(candle(entryTime + 60_000, entry, entry + sign * 1.2 * risk, entry - sign * 0.1 * risk, entry));
  } else {
    for (let target = 1; target <= 4; target++) {
      rows.push(candle(
        entryTime + target * 60_000,
        entry + sign * (target - 0.1) * risk,
        entry + sign * (target + 0.2) * risk,
        entry + sign * (target - 0.3) * risk,
        entry + sign * target * risk
      ));
    }
  }
  if (scenario === 'tp4-trail-hit') {
    rows.push(candle(
      entryTime + 5 * 60_000,
      entry + sign * 3.8 * risk,
      entry + sign * 4.5 * risk,
      entry + sign * 3.0 * risk,
      entry + sign * 3.2 * risk
    ));
  }
  return {
    t: rows.map(x => x.t), o: rows.map(x => x.o), h: rows.map(x => x.h),
    l: rows.map(x => x.l), c: rows.map(x => x.c)
  };
}

test('HistData Generic ASCII parser converts fixed EST to UTC, not New York DST', () => {
  const parsed = parseHistDataGenericCsv([
    'EURUSD,202607060830,1.1000,1.1010,1.0990,1.1005,0',
    'EURUSD,202607060831,1.1005,1.1015,1.1000,1.1010,0'
  ].join('\n'));
  assert.equal(parsed.candles.t[0], Date.UTC(2026, 6, 6, 13, 30));
  assert.equal(parsed.metadata.timezone, 'Fixed EST (UTC-5), no DST');
  assert.equal(parsed.metadata.bidOnly, true);
  assert.equal(parsed.candles.t.length, 2);
});

test('HistData NinjaTrader parser accepts documented semicolon M1 rows', () => {
  const parsed = parseHistDataNinjaCsv([
    '20260706 083000;1.1000;1.1010;1.0990;1.1005;0',
    '20260706 083100;1.1005;1.1015;1.1000;1.1010;0'
  ].join('\n'), { symbol: 'EURUSD' });
  assert.equal(parsed.candles.t[0], Date.UTC(2026, 6, 6, 13, 30));
  assert.equal(parsed.quality.bars, 2);
});

test('Binance parser normalises microsecond timestamps', () => {
  const openUs = 1_767_000_000_000_000;
  const parsed = parseBinanceKlineCsv([
    [openUs, '90000', '90100', '89900', '90050', '12.5', openUs + 59_999_999, '0', '3', '0', '0', '0'].join(',')
  ].join('\n'), { symbol: 'BTCUSDT' });
  assert.equal(parsed.candles.t[0], Math.trunc(openUs / 1000));
  assert.equal(parsed.metadata.timezone, 'UTC');
});

test('quality report identifies duplicate, out-of-order and malformed rows', () => {
  const parsed = parseHistDataGenericCsv([
    'EURUSD,202607060830,1.10,1.11,1.09,1.10,0',
    'EURUSD,202607060832,1.10,1.11,1.09,1.10,0',
    'EURUSD,202607060832,1.10,1.11,1.09,1.10,0',
    'EURUSD,202607060831,1.10,1.11,1.09,1.10,0',
    'EURUSD,202607060833,1.10,1.09,1.11,1.10,0',
    'EURUSD,202607060834,1.10,1.11,1.09,1.10,0'
  ].join('\n'));
  assert.equal(parsed.quality.bars, 4);
  assert.equal(parsed.quality.duplicates, 1);
  assert.equal(parsed.quality.invalidRows, 1);
  assert.equal(parsed.quality.unsortedRows, 1);
  assert.equal(parsed.quality.gapCount, 1);
});

test('resampler omits incomplete M5 buckets instead of padding missing minutes', () => {
  const base = Date.UTC(2026, 6, 6, 13, 30);
  const candles = {
    t: [0, 1, 2, 3, 4, 6, 7, 8, 9].map(i => base + i * 60_000),
    o: [1,2,3,4,5,7,8,9,10], h: [2,3,4,5,6,8,9,10,11],
    l: [0,1,2,3,4,6,7,8,9], c: [1.5,2.5,3.5,4.5,5.5,7.5,8.5,9.5,10.5]
  };
  const result = resampleMinuteCandles(candles, 5 * 60_000);
  assert.equal(result.completeBuckets, 1);
  assert.equal(result.incompleteBuckets, 1);
  assert.equal(result.candles.o[0], 1);
  assert.equal(result.candles.c[0], 5.5);
});

test('5-minute ORB books a full 1R/2R/3R/4R plan as +2.5R', () => {
  const result = runOpeningRangeBacktest(makeOrbDay(), { rangeMinutes: 5 });
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0].direction, 'buy');
  assert.equal(result.trades[0].grossR, 2.5);
  assert.equal(result.summary.expectancyR, 2.5);
});

test('15-minute ORB detects a short setup and mirrors stop/target math', () => {
  const result = runOpeningRangeBacktest(makeOrbDay({ rangeMinutes: 15, direction: 'sell' }), {
    rangeMinutes: 15
  });
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0].direction, 'sell');
  assert.equal(result.trades[0].grossR, 2.5);
});

test('30-minute ORB uses the full 30 complete one-minute opening bars', () => {
  const result = runOpeningRangeBacktest(makeOrbDay({ rangeMinutes: 30 }), {
    rangeMinutes: 30
  });
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0].rangeMinutes, 30);
  assert.equal(result.trades[0].grossR, 2.5);
});

test('an initial stop beats a same-bar TP1 on an ambiguous OHLC candle', () => {
  const result = runOpeningRangeBacktest(makeOrbDay({ scenario: 'initial-stop-and-target' }), {
    rangeMinutes: 5
  });
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0].grossR, -1);
  assert.equal(result.trades[0].ambiguous, true);
});

test('TP1 is booked before a same-bar breakeven stop closes remaining legs', () => {
  const result = runOpeningRangeBacktest(makeOrbDay({ scenario: 'tp1-then-be' }), {
    rangeMinutes: 5
  });
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0].grossR, 0.25);
  assert.equal(result.trades[0].ambiguous, true);
});

test('TP4 half-close and trail is not confused with the four-full-leg contract', () => {
  const candles = makeOrbDay({ scenario: 'tp4-trail-hit' });
  const result = runOpeningRangeBacktest(candles, {
    rangeMinutes: 5, executionPlan: 'tp4-half-trail'
  });
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0].grossR, 2.4);
  assert.equal(result.trades[0].executionPlan, 'tp4-half-trail');
});

test('cost sensitivity reduces net R without changing gross price outcome', () => {
  const result = runOpeningRangeBacktest(makeOrbDay(), {
    rangeMinutes: 5, roundTripCostR: 0.05
  });
  assert.equal(result.trades[0].grossR, 2.5);
  assert.equal(result.trades[0].netR, 2.45);
});

test('chronological partitions preserve date order and do not randomly mix sessions', () => {
  const trades = Array.from({ length: 10 }, (_, i) => ({
    date: '2026-01-' + String(i + 1).padStart(2, '0'), netR: i - 3, grossR: i - 3
  }));
  const split = splitTradesChronologically(trades);
  assert.equal(split.train.length, 6);
  assert.equal(split.validation.length, 2);
  assert.equal(split.test.length, 2);
  assert.equal(split.train.at(-1).date, '2026-01-06');
  assert.equal(split.validation[0].date, '2026-01-07');
  assert.equal(split.test[0].date, '2026-01-09');
});


test('data provenance fingerprints the exact input without exposing its local path', () => {
  const inputBuffer = Buffer.from('synthetic fixture bytes', 'utf8');
  const parsed = {
    candles: { t: [Date.UTC(2026, 6, 6, 13, 30), Date.UTC(2026, 6, 6, 13, 31)] },
    metadata: {
      source: 'HistData Generic ASCII M1',
      symbol: 'EURUSD',
      intervalMs: 60_000,
      timezone: 'Fixed EST (UTC-5), no DST',
      bidOnly: true,
      volumeQuality: 'non-exchange FX field'
    },
    quality: { bars: 2, gapCount: 0 }
  };
  const manifest = createDataProvenance({
    inputPath: '/private/home/data/EURUSD.csv',
    inputBuffer,
    parsed,
    format: 'histdata-generic',
    acquiredAt: '2026-12-30T00:00:00Z',
    rightsStatus: 'private-research-only',
    strategyParameters: { rangeMinutes: [5, 15, 30] }
  });
  assert.equal(manifest.input.fileName, 'EURUSD.csv');
  assert.equal(manifest.input.bytes, inputBuffer.byteLength);
  assert.match(manifest.input.sha256, /^[a-f0-9]{64}$/);
  assert.equal(manifest.dataset.symbol, 'EURUSD');
  assert.equal(manifest.dataset.normalizedTimezone, 'UTC');
  assert.equal(manifest.dataset.sessionTimezone, 'America/New_York');
  assert.equal(manifest.dataset.firstBarAtUtc, '2026-07-06T13:30:00.000Z');
  assert.equal(manifest.rights.status, 'private-research-only');
  assert.equal(manifest.rights.externalDistribution, 'not-authorized-by-this-tool');
  assert.equal(JSON.stringify(manifest).includes('/private/home'), false);
});

test('permission declarations are recorded but never independently certified', () => {
  const manifest = createDataProvenance({
    inputPath: 'data.csv',
    inputBuffer: Buffer.from('data'),
    parsed: {
      candles: { t: [Date.UTC(2026, 0, 1)] },
      metadata: { source: 'test', intervalMs: 60_000 },
      quality: { bars: 1 }
    },
    format: 'histdata-generic',
    rightsStatus: 'permission-confirmed',
    rightsReference: 'written-approval-reference'
  });
  assert.equal(manifest.rights.status, 'permission-confirmed');
  assert.match(manifest.rights.interpretation, /not independently verified/);
});

test('data provenance blocks not-approved data and incomplete permission claims', () => {
  const base = {
    inputPath: 'data.csv',
    inputBuffer: Buffer.from('data'),
    parsed: {
      candles: { t: [Date.UTC(2026, 0, 1)] },
      metadata: { source: 'test' },
      quality: { bars: 1 }
    },
    format: 'test'
  };
  assert.throws(() => createDataProvenance({ ...base, rightsStatus: 'not-approved' }), /not-approved/);
  assert.throws(() => createDataProvenance({ ...base, rightsStatus: 'permission-confirmed' }), /rightsReference/);
  assert.throws(() => createDataProvenance({ ...base, sourceUrl: 'file:///tmp/data.csv' }), /HTTP or HTTPS/);
  assert.throws(() => createDataProvenance({ ...base, acquiredAt: 'not-a-date' }), /valid date/);
});
