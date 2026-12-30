import { advanceFourLegBar } from '../cf/strategy-validation-core.mjs';

const MINUTE_MS = 60_000;
const NY_ZONE = 'America/New_York';
const nyFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: NY_ZONE, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit'
});

function getNyOffsetForUtcDay(timestampMs, cache) {
  const d = new Date(timestampMs);
  const key = d.toISOString().slice(0, 10);
  if (cache.has(key)) return cache.get(key);
  // 16:00 UTC is after the New York DST transition hour on transition Sundays.
  const sample = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 16, 0);
  const parts = {};
  for (const part of nyFormatter.formatToParts(new Date(sample))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  const localAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  const offset = localAsUtc - sample;
  cache.set(key, offset);
  return offset;
}

function getNyLocalDayMinute(timestampMs, cache) {
  const localMs = timestampMs + getNyOffsetForUtcDay(timestampMs, cache);
  const d = new Date(localMs);
  return {
    day: d.toISOString().slice(0, 10),
    minute: d.getUTCHours() * 60 + d.getUTCMinutes(),
    weekday: d.getUTCDay()
  };
}

function rMultiple(direction, price, entry, risk) {
  return (direction === 'buy' ? price - entry : entry - price) / risk;
}

function calculateTradeMetrics(trades) {
  const returns = trades.map(x => Number(x.netR));
  const wins = returns.filter(x => x > 0);
  const losses = returns.filter(x => x < 0);
  let equity = 0, peak = 0, maxDrawdown = 0;
  for (const value of returns) {
    equity += value;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, peak - equity);
  }
  const grossWins = wins.reduce((a, b) => a + b, 0);
  const grossLosses = Math.abs(losses.reduce((a, b) => a + b, 0));
  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    flats: returns.length - wins.length - losses.length,
    winRatePct: trades.length ? round(wins.length / trades.length * 100, 2) : null,
    totalGrossR: round(trades.reduce((sum, x) => sum + x.grossR, 0), 4),
    totalNetR: round(returns.reduce((a, b) => a + b, 0), 4),
    expectancyR: trades.length ? round(returns.reduce((a, b) => a + b, 0) / trades.length, 4) : null,
    profitFactor: grossLosses ? round(grossWins / grossLosses, 4) : (grossWins ? null : 0),
    maxDrawdownR: round(maxDrawdown, 4),
    ambiguousTrades: trades.filter(x => x.ambiguous).length
  };
}

function round(value, places = 4) {
  return Number(Number(value).toFixed(places));
}

function resolveTrade(candles, {
  date, direction, entryIndex, entry, stop, rangeHigh, rangeLow,
  rangeMinutes, maxHoldingMinutes, executionPlan, roundTripCostR
}) {
  const risk = Math.abs(entry - stop);
  if (!(risk > 0)) return null;
  const targets = [1, 2, 3, 4].map(r => entry + (direction === 'buy' ? 1 : -1) * risk * r);
  let targetCount = 0;
  let grossR = 0;
  let ambiguous = false;
  let exitAt = null;
  let exitPrice = null;
  let exitReason = null;
  let runnerOpen = false;
  let runnerBest = targets[3];
  let runnerStop = targets[2];
  const runnerWeight = executionPlan === 'tp4-half-trail' ? 0.125 : 0;

  const maxExitTime = candles.t[entryIndex] + maxHoldingMinutes * MINUTE_MS;
  for (let i = entryIndex; i < candles.t.length; i++) {
    const timestamp = Number(candles.t[i]);
    if (timestamp > maxExitTime) break;
    const high = Number(candles.h[i]), low = Number(candles.l[i]), close = Number(candles.c[i]);

    if (runnerOpen) {
      const stopHit = direction === 'buy' ? low <= runnerStop : high >= runnerStop;
      if (stopHit) {
        grossR += runnerWeight * rMultiple(direction, runnerStop, entry, risk);
        exitAt = timestamp; exitPrice = runnerStop; exitReason = 'trailing stop';
        runnerOpen = false;
        break;
      }
      const candidateBest = direction === 'buy' ? Math.max(runnerBest, high) : Math.min(runnerBest, low);
      const candidateStop = direction === 'buy'
        ? Math.max(targets[2], candidateBest - risk)
        : Math.min(targets[2], candidateBest + risk);
      const newlyRaisedStopTouched = direction === 'buy' ? low <= candidateStop : high >= candidateStop;
      if (newlyRaisedStopTouched) {
        // OHLC cannot tell whether the new extreme came before the pullback.
        // Do not claim the higher trail: use the already-realised TP3 floor.
        grossR += runnerWeight * 3;
        ambiguous = true;
        exitAt = timestamp; exitPrice = targets[2]; exitReason = 'ambiguous trail; TP3 floor';
        runnerOpen = false;
        break;
      }
      runnerBest = candidateBest;
      runnerStop = candidateStop;
      continue;
    }

    const activeStop = targetCount === 0 ? stop
      : targetCount === 1 ? entry
        : targetCount === 2 ? targets[0] : targets[1];
    const step = advanceFourLegBar({
      direction, high, low, stop: activeStop, entry,
      targets, nextTargetIndex: targetCount
    });
    for (const hitIndex of step.hitIndexes) {
      targetCount = hitIndex + 1;
      if (executionPlan === 'four-equal') {
        grossR += 0.25 * (hitIndex + 1);
      } else if (hitIndex < 3) {
        grossR += 0.25 * (hitIndex + 1);
      } else {
        grossR += 0.125 * 4; // half of leg four booked at TP4; half becomes the runner
        runnerOpen = true;
        runnerBest = targets[3];
        runnerStop = targets[2];
      }
    }
    if (step.ambiguous) ambiguous = true;
    if (step.stopHit) {
      const stopR = rMultiple(direction, step.stop, entry, risk);
      const remainingWeight = executionPlan === 'four-equal'
        ? Math.max(0, 4 - targetCount) * 0.25
        : (targetCount >= 4 ? 0 : Math.max(0, 4 - targetCount) * 0.25);
      grossR += remainingWeight * stopR;
      exitAt = timestamp; exitPrice = step.stop;
      exitReason = targetCount ? 'protective stop after target' : 'initial stop';
      break;
    }
    if (runnerOpen) {
      // The TP4 candle can also cross the just-activated trail. Resolve only
      // against the guaranteed TP3 floor; never infer an OHLC price path.
      const candidateBest = direction === 'buy' ? Math.max(runnerBest, high) : Math.min(runnerBest, low);
      const candidateStop = direction === 'buy'
        ? Math.max(targets[2], candidateBest - risk)
        : Math.min(targets[2], candidateBest + risk);
      const newlyRaisedStopTouched = direction === 'buy' ? low <= candidateStop : high >= candidateStop;
      if (newlyRaisedStopTouched) {
        grossR += runnerWeight * 3;
        ambiguous = true;
        exitAt = timestamp; exitPrice = targets[2]; exitReason = 'ambiguous TP4 trail; TP3 floor';
        runnerOpen = false;
        break;
      }
      runnerBest = candidateBest;
      runnerStop = candidateStop;
    }
    if (!runnerOpen && targetCount === 4) {
      exitAt = timestamp; exitPrice = targets[3]; exitReason = 'TP4';
      break;
    }
  }

  if (exitAt == null) {
    const finalIndex = Math.min(candles.t.length - 1, entryIndex + maxHoldingMinutes);
    const mark = Number(candles.c[finalIndex]);
    if (runnerOpen) grossR += runnerWeight * rMultiple(direction, mark, entry, risk);
    else if (targetCount < 4) {
      const openWeight = executionPlan === 'four-equal'
        ? (4 - targetCount) * 0.25
        : (4 - targetCount) * 0.25;
      grossR += openWeight * rMultiple(direction, mark, entry, risk);
    }
    exitAt = candles.t[finalIndex];
    exitPrice = mark;
    exitReason = 'time expiry';
  }

  return {
    date, direction, rangeMinutes, executionPlan,
    entryAt: new Date(candles.t[entryIndex]).toISOString(),
    entry, stop, rangeHigh, rangeLow, risk,
    targetCount, grossR: round(grossR, 5),
    assumedCostR: round(roundTripCostR, 5),
    netR: round(grossR - roundTripCostR, 5),
    exitAt: new Date(exitAt).toISOString(),
    exitPrice: round(exitPrice, 8),
    exitReason, ambiguous
  };
}

export function splitTradesChronologically(trades, {
  train = 0.6, validation = 0.2, test = 0.2
} = {}) {
  if (![train, validation, test].every(Number.isFinite) ||
      train <= 0 || validation <= 0 || test <= 0 ||
      Math.abs(train + validation + test - 1) > 1e-9) {
    throw new TypeError('Chronological split ratios must be positive and sum to 1');
  }
  const ordered = [...trades].sort((a, b) => a.date.localeCompare(b.date));
  const dates = [...new Set(ordered.map(x => x.date))];
  const a = Math.floor(dates.length * train);
  const b = Math.floor(dates.length * (train + validation));
  const trainDates = new Set(dates.slice(0, a));
  const validationDates = new Set(dates.slice(a, b));
  const testDates = new Set(dates.slice(b));
  return {
    train: ordered.filter(x => trainDates.has(x.date)),
    validation: ordered.filter(x => validationDates.has(x.date)),
    test: ordered.filter(x => testDates.has(x.date)),
    boundaries: {
      trainEnd: dates[a - 1] || null,
      validationEnd: dates[b - 1] || null,
      testStart: dates[b] || null
    }
  };
}

/**
 * First-break 5/15/30-minute New York opening-range breakout.
 * Input is one-minute data. Entry is the next M1 bar's open after a confirmed
 * M1 close beyond the completed range; a missing next minute invalidates it.
 * Each day contributes at most one trade. This is a baseline, not a claim of
 * strategy profitability or a substitute for broker-specific cost modelling.
 */
export function runOpeningRangeBacktest(candles, {
  rangeMinutes = 5,
  maxHoldingMinutes = 180,
  executionPlan = 'four-equal',
  roundTripCostR = 0,
  timezone = NY_ZONE
} = {}) {
  if (!candles || !Array.isArray(candles.t) ||
      !['5', '15', '30'].includes(String(rangeMinutes)) ||
      !Number.isInteger(maxHoldingMinutes) || maxHoldingMinutes <= 0 ||
      !['four-equal', 'tp4-half-trail'].includes(executionPlan) ||
      !Number.isFinite(roundTripCostR) || roundTripCostR < 0 ||
      timezone !== NY_ZONE) {
    throw new TypeError('Invalid opening-range backtest settings');
  }
  const n = candles.t.length;
  if (!n || ['o', 'h', 'l', 'c'].some(k => !Array.isArray(candles[k]) || candles[k].length !== n)) {
    throw new TypeError('Candle arrays must have equal non-zero lengths');
  }
  const offsetCache = new Map();
  const byDay = new Map();
  for (let i = 0; i < n; i++) {
    const timestamp = Number(candles.t[i]);
    const local = getNyLocalDayMinute(timestamp, offsetCache);
    if (local.weekday === 0 || local.weekday === 6) continue;
    if (local.minute < 9 * 60 + 30 || local.minute >= 9 * 60 + 30 + rangeMinutes + maxHoldingMinutes + 2) continue;
    if (!byDay.has(local.day)) byDay.set(local.day, []);
    byDay.get(local.day).push({ index: i, minute: local.minute, timestamp });
  }

  const trades = [];
  let daysMissingRange = 0, daysNoBreakout = 0, daysMissingEntryBar = 0;
  for (const [date, items] of [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    items.sort((a, b) => a.timestamp - b.timestamp);
    const rangeStart = 9 * 60 + 30;
    const rangeEnd = rangeStart + rangeMinutes;
    const rangeItems = items.filter(x => x.minute >= rangeStart && x.minute < rangeEnd);
    if (rangeItems.length !== rangeMinutes ||
        rangeItems.some((x, i) => x.minute !== rangeStart + i)) {
      daysMissingRange++;
      continue;
    }
    const rangeHigh = Math.max(...rangeItems.map(x => Number(candles.h[x.index])));
    const rangeLow = Math.min(...rangeItems.map(x => Number(candles.l[x.index])));
    if (!(rangeHigh > rangeLow)) { daysMissingRange++; continue; }

    let trade = null;
    let missingEntryBar = false;
    const candidateItems = items.filter(x => x.minute >= rangeEnd && x.minute < rangeEnd + maxHoldingMinutes);
    for (const item of candidateItems) {
      const i = item.index;
      const close = Number(candles.c[i]);
      const direction = close > rangeHigh ? 'buy' : close < rangeLow ? 'sell' : null;
      if (!direction) continue;
      const next = candles.t[i + 1] == null ? null : Number(candles.t[i + 1]);
      if (next !== item.timestamp + MINUTE_MS) {
        daysMissingEntryBar++;
        missingEntryBar = true;
        break;
      }
      const entry = Number(candles.o[i + 1]);
      const stop = direction === 'buy' ? rangeLow : rangeHigh;
      if (!(direction === 'buy' ? entry > stop : entry < stop)) {
        daysNoBreakout++;
        break;
      }
      trade = resolveTrade(candles, {
        date, direction, entryIndex: i + 1, entry, stop,
        rangeHigh, rangeLow, rangeMinutes, maxHoldingMinutes,
        executionPlan, roundTripCostR
      });
      break;
    }
    if (trade) trades.push(trade);
    else if (!missingEntryBar) daysNoBreakout++;
  }

  return {
    settings: { rangeMinutes, maxHoldingMinutes, executionPlan, roundTripCostR, timezone },
    summary: calculateTradeMetrics(trades),
    trades,
    diagnostics: {
      daysWithRangeCandidate: byDay.size,
      daysMissingRange,
      daysNoBreakout,
      daysMissingEntryBar,
      timezone: NY_ZONE,
      entryRule: 'first M1 close outside the completed opening range; entry at next M1 open',
      candleRule: 'initial stop first; newly activated stops are rechecked inside the same OHLC candle',
      costRule: 'costR is an explicit user-supplied whole-position round-trip assumption; zero by default'
    }
  };
}

export function buildOpeningRangeResearchReport(candles, options = {}) {
  const variants = [5, 15, 30].map(rangeMinutes => {
    const result = runOpeningRangeBacktest(candles, { ...options, rangeMinutes });
    const split = splitTradesChronologically(result.trades);
    return {
      rangeMinutes,
      settings: result.settings,
      all: result.summary,
      train: calculateTradeMetrics(split.train),
      validation: calculateTradeMetrics(split.validation),
      outOfSample: calculateTradeMetrics(split.test),
      splitBoundaries: split.boundaries,
      diagnostics: result.diagnostics,
      trades: result.trades
    };
  });
  return {
    generatedAt: new Date().toISOString(),
    researchOnly: true,
    dataBars: candles.t.length,
    variants
  };
}
