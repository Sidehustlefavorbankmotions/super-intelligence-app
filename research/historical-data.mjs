/**
 * Local-only historical market data adapters.
 *
 * Supported inputs:
 * - HistData Generic ASCII M1: SYMBOL,YYYYMMDDHHMM,O,H,L,C,V
 * - HistData NinjaTrader M1: YYYYMMDD HHMMSS;O;H;L;C;V
 * - Binance Vision kline CSV: openTime,O,H,L,C,volume,closeTime,...
 *
 * No downloader or network access is included. Keep source files outside the
 * repository; retain provenance and checksums in a local manifest.
 */

const MINUTE_MS = 60_000;

function splitRow(line, delimiter) {
  return line.split(delimiter).map(value => value.trim().replace(/^"(.*)"$/, '$1'));
}

function parseCompactDateTime(value) {
  const digits = String(value).replace(/\D/g, '');
  if (digits.length !== 12 && digits.length !== 14) return null;
  const year = Number(digits.slice(0, 4));
  const month = Number(digits.slice(4, 6));
  const day = Number(digits.slice(6, 8));
  const hour = Number(digits.slice(8, 10));
  const minute = Number(digits.slice(10, 12));
  const second = digits.length === 14 ? Number(digits.slice(12, 14)) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31 ||
      hour > 23 || minute > 59 || second > 59) return null;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day) return null;
  return ms;
}

function epochToMs(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 1e14) return Math.trunc(n / 1000); // microseconds (Binance 2025+)
  if (n >= 1e11) return Math.trunc(n);       // milliseconds
  return Math.trunc(n * 1000);              // seconds
}

function buildDataset(rows, {
  source, symbol = null, timezone = 'UTC', bidOnly = false,
  volumeQuality = 'unknown', intervalMs = MINUTE_MS, invalidRows = 0
}) {
  const seen = new Set();
  const accepted = [];
  let duplicates = 0;
  let unsortedRows = 0;
  let previousInputTime = -Infinity;

  for (const row of rows) {
    if (!row || !Number.isFinite(row.t) || row.t <= 0 ||
        ![row.o, row.h, row.l, row.c].every(Number.isFinite) ||
        row.o <= 0 || row.h < Math.max(row.o, row.c, row.l) ||
        row.l > Math.min(row.o, row.c, row.h)) {
      invalidRows++;
      continue;
    }
    if (row.t < previousInputTime) unsortedRows++;
    previousInputTime = row.t;
    if (seen.has(row.t)) {
      duplicates++;
      continue; // deterministic policy: keep the first copy encountered
    }
    seen.add(row.t);
    accepted.push(row);
  }

  accepted.sort((a, b) => a.t - b.t);
  const candles = {
    t: accepted.map(x => x.t),
    o: accepted.map(x => x.o),
    h: accepted.map(x => x.h),
    l: accepted.map(x => x.l),
    c: accepted.map(x => x.c)
  };
  if (accepted.some(x => x.v != null)) candles.v = accepted.map(x => Number.isFinite(x.v) ? x.v : 0);

  const quality = candleQualityReport(candles, { expectedIntervalMs: intervalMs });
  return {
    candles,
    metadata: { source, symbol, timezone, bidOnly, volumeQuality, intervalMs },
    quality: { ...quality, invalidRows, duplicates, unsortedRows }
  };
}

/**
 * Convert HistData's fixed EST wall-clock timestamp to UTC.
 * The published clock is EST (UTC-5) all year, not America/New_York DST time.
 */
export function parseHistDataGenericCsv(text, {
  symbol = null, sourceUtcOffsetMinutes = -300
} = {}) {
  if (typeof text !== 'string') throw new TypeError('CSV content must be text');
  if (!Number.isFinite(sourceUtcOffsetMinutes) || Math.abs(sourceUtcOffsetMinutes) > 14 * 60) {
    throw new TypeError('sourceUtcOffsetMinutes must be a valid UTC offset in minutes');
  }
  const rows = [];
  let invalidRows = 0;
  let detectedSymbol = symbol;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const fields = splitRow(line, ',');
    if (fields.length < 7) { invalidRows++; continue; }
    const candidateSymbol = fields[0];
    const wallClock = parseCompactDateTime(fields[1]);
    const values = fields.slice(2, 7).map(Number);
    if (!wallClock || values.length < 5 || !values.slice(0, 4).every(Number.isFinite)) {
      invalidRows++;
      continue;
    }
    detectedSymbol = detectedSymbol || candidateSymbol;
    rows.push({
      t: wallClock - sourceUtcOffsetMinutes * MINUTE_MS,
      o: values[0], h: values[1], l: values[2], c: values[3],
      v: Number.isFinite(values[4]) ? values[4] : 0
    });
  }
  return buildDataset(rows, {
    source: 'HistData Generic ASCII M1',
    symbol: detectedSymbol,
    timezone: 'Fixed EST (UTC-5), no DST',
    bidOnly: true,
    volumeQuality: 'Not suitable as exchange-traded volume; HistData says forex volume is removed',
    intervalMs: MINUTE_MS,
    invalidRows
  });
}

/** Parse HistData's NinjaTrader semicolon-delimited minute-bar export. */
export function parseHistDataNinjaCsv(text, {
  symbol = null, sourceUtcOffsetMinutes = -300
} = {}) {
  if (typeof text !== 'string') throw new TypeError('CSV content must be text');
  const rows = [];
  let invalidRows = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const fields = splitRow(line, ';');
    if (fields.length < 6) { invalidRows++; continue; }
    const wallClock = parseCompactDateTime(fields[0]);
    const values = fields.slice(1, 6).map(Number);
    if (!wallClock || values.slice(0, 4).some(v => !Number.isFinite(v))) {
      invalidRows++;
      continue;
    }
    rows.push({
      t: wallClock - sourceUtcOffsetMinutes * MINUTE_MS,
      o: values[0], h: values[1], l: values[2], c: values[3],
      v: Number.isFinite(values[4]) ? values[4] : 0
    });
  }
  return buildDataset(rows, {
    source: 'HistData NinjaTrader M1',
    symbol,
    timezone: 'Fixed EST (UTC-5), no DST',
    bidOnly: true,
    volumeQuality: 'Not suitable as exchange-traded volume; HistData says forex volume is removed',
    intervalMs: MINUTE_MS,
    invalidRows
  });
}

/** Parse a Binance Vision kline CSV row set; timestamps may be ms or µs. */
export function parseBinanceKlineCsv(text, { symbol = null, market = 'spot' } = {}) {
  if (typeof text !== 'string') throw new TypeError('CSV content must be text');
  const rows = [];
  let invalidRows = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const fields = splitRow(line, ',');
    if (fields.length < 6) { invalidRows++; continue; }
    const t = epochToMs(fields[0]);
    const values = fields.slice(1, 6).map(Number);
    if (!t || values.slice(0, 4).some(v => !Number.isFinite(v))) {
      invalidRows++;
      continue;
    }
    rows.push({ t, o: values[0], h: values[1], l: values[2], c: values[3], v: values[4] });
  }
  return buildDataset(rows, {
    source: 'Binance Vision ' + market + ' kline archive',
    symbol,
    timezone: 'UTC',
    bidOnly: false,
    volumeQuality: 'Exchange-reported base volume; venue-specific',
    intervalMs: MINUTE_MS,
    invalidRows
  });
}

export function candleQualityReport(candles, { expectedIntervalMs = MINUTE_MS } = {}) {
  if (!candles || !Array.isArray(candles.t)) throw new TypeError('Expected candle timestamps');
  if (!Number.isFinite(expectedIntervalMs) || expectedIntervalMs <= 0) {
    throw new TypeError('expectedIntervalMs must be positive');
  }
  const n = candles.t.length;
  let gapCount = 0;
  let gapsOver2Min = 0;
  let gapsOver30Min = 0;
  let largestGapMs = 0;
  let duplicateTimestamps = 0;
  let invalidOhlc = 0;
  let previous = null;

  for (let i = 0; i < n; i++) {
    const t = Number(candles.t[i]);
    const o = Number(candles.o[i]), h = Number(candles.h[i]);
    const l = Number(candles.l[i]), c = Number(candles.c[i]);
    if (![t, o, h, l, c].every(Number.isFinite) ||
        h < Math.max(o, c, l) || l > Math.min(o, c, h)) invalidOhlc++;
    if (previous != null) {
      const delta = t - previous;
      if (delta === 0) duplicateTimestamps++;
      if (delta > expectedIntervalMs * 1.5) {
        gapCount++;
        largestGapMs = Math.max(largestGapMs, delta - expectedIntervalMs);
        if (delta > 2 * expectedIntervalMs) gapsOver2Min++;
        if (delta > 30 * 60_000) gapsOver30Min++;
      }
    }
    previous = t;
  }
  const first = n ? Number(candles.t[0]) : null;
  const last = n ? Number(candles.t[n - 1]) : null;
  const days = new Set(candles.t.map(t => new Date(Number(t)).toISOString().slice(0, 10)));
  return {
    bars: n,
    firstAt: first == null ? null : new Date(first).toISOString(),
    lastAt: last == null ? null : new Date(last).toISOString(),
    calendarDays: days.size,
    gapCount,
    gapsOver2Min,
    gapsOver30Min,
    largestGapMinutes: Math.round(largestGapMs / 60_000 * 100) / 100,
    duplicateTimestamps,
    invalidOhlc
  };
}

/**
 * Resample complete fixed-duration bars from M1 candles. Partial buckets and
 * any bucket with a missing minute are omitted rather than silently filled.
 */
export function resampleMinuteCandles(candles, intervalMs) {
  if (!candles || !Array.isArray(candles.t) || !Number.isInteger(intervalMs) ||
      intervalMs < MINUTE_MS || intervalMs % MINUTE_MS !== 0) {
    throw new TypeError('Expected M1 candles and an interval multiple of one minute');
  }
  const count = intervalMs / MINUTE_MS;
  const groups = new Map();
  for (let i = 0; i < candles.t.length; i++) {
    const t = Number(candles.t[i]);
    const bucket = Math.floor(t / intervalMs) * intervalMs;
    if (!groups.has(bucket)) groups.set(bucket, []);
    groups.get(bucket).push(i);
  }
  const out = { t: [], o: [], h: [], l: [], c: [] };
  if (Array.isArray(candles.v)) out.v = [];
  let incompleteBuckets = 0;
  for (const [bucket, indexes] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    indexes.sort((a, b) => candles.t[a] - candles.t[b]);
    if (indexes.length !== count ||
        indexes.some((index, j) => Number(candles.t[index]) !== bucket + j * MINUTE_MS)) {
      incompleteBuckets++;
      continue;
    }
    const first = indexes[0], last = indexes[indexes.length - 1];
    out.t.push(bucket);
    out.o.push(Number(candles.o[first]));
    out.h.push(Math.max(...indexes.map(i => Number(candles.h[i]))));
    out.l.push(Math.min(...indexes.map(i => Number(candles.l[i]))));
    out.c.push(Number(candles.c[last]));
    if (out.v) out.v.push(indexes.reduce((sum, i) => sum + (Number(candles.v[i]) || 0), 0));
  }
  return { candles: out, completeBuckets: out.t.length, incompleteBuckets, intervalMs };
}
