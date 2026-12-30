/**
 * Small deterministic helpers for strategy data and OHLC execution.
 * Timestamps in candle arrays may be Unix seconds (Worker/Yahoo convention)
 * or milliseconds. Output timestamps retain their original unit.
 */

export function filterCompletedCandles(data, intervalMs, nowMs = Date.now()) {
  const monthly = intervalMs === '1mo';
  if (!data || !Array.isArray(data.t) || (!monthly && (!Number.isFinite(intervalMs) || intervalMs <= 0))) {
    throw new TypeError('Expected candle data and a positive intervalMs or 1mo');
  }
  const out = { t: [], o: [], h: [], l: [], c: [] };
  const hasVolume = Array.isArray(data.v);
  if (hasVolume) out.v = [];
  const n = Math.min(data.t.length, data.o?.length ?? 0, data.h?.length ?? 0,
    data.l?.length ?? 0, data.c?.length ?? 0);

  for (let i = 0; i < n; i++) {
    const rawTime = Number(data.t[i]);
    const startMs = rawTime < 1e12 ? rawTime * 1000 : rawTime;
    const o = Number(data.o[i]);
    const h = Number(data.h[i]);
    const l = Number(data.l[i]);
    const c = Number(data.c[i]);
    if (![rawTime, startMs, o, h, l, c].every(Number.isFinite)) continue;
    const endMs = monthly
      ? Date.UTC(new Date(startMs).getUTCFullYear(), new Date(startMs).getUTCMonth() + 1, 1)
      : startMs + intervalMs;
    if (endMs > nowMs) continue;
    if (h < Math.max(o, c, l) || l > Math.min(o, c, h)) continue;
    out.t.push(data.t[i]);
    out.o.push(o);
    out.h.push(h);
    out.l.push(l);
    out.c.push(c);
    if (hasVolume) out.v.push(Number.isFinite(Number(data.v[i])) ? Number(data.v[i]) : 0);
  }
  return out;
}

export function findPreviousAvailableSession(dayKey, availableDayKeys, lookbackDays = 14) {
  if (typeof dayKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    throw new TypeError('dayKey must be YYYY-MM-DD');
  }
  const available = availableDayKeys instanceof Set
    ? availableDayKeys
    : new Set(Array.isArray(availableDayKeys)
      ? availableDayKeys
      : Object.keys(availableDayKeys || {}));
  const [year, month, day] = dayKey.split('-').map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  for (let offset = 1; offset <= lookbackDays; offset++) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    const candidate = cursor.toISOString().slice(0, 10);
    if (available.has(candidate)) return candidate;
  }
  return null;
}

/**
 * Resolve one OHLC candle conservatively for a four-leg 1R/2R/3R/4R trade.
 * Initial stops take priority over targets. After each of TP1-TP3, the newly
 * activated stop is checked before crediting a later target in the same bar.
 * Such stop/target overlaps are marked ambiguous because OHLC has no path.
 */
export function advanceFourLegBar({
  direction, high, low, stop, entry, targets, nextTargetIndex = 0
}) {
  if (!['buy', 'sell'].includes(direction) ||
      ![high, low, stop, entry].every(Number.isFinite) ||
      !Array.isArray(targets) || targets.length !== 4 ||
      !targets.every(Number.isFinite) ||
      !Number.isInteger(nextTargetIndex) || nextTargetIndex < 0 || nextTargetIndex > 4) {
    throw new TypeError('Invalid four-leg bar input');
  }
  const isLong = direction === 'buy';
  const stopCrossed = level => isLong ? low <= level : high >= level;
  const targetCrossed = index => isLong ? high >= targets[index] : low <= targets[index];
  const laterTargetAlsoCrossed = from => {
    for (let i = from; i < 4; i++) if (targetCrossed(i)) return true;
    return false;
  };

  if (stopCrossed(stop)) {
    return {
      hitIndexes: [],
      nextTargetIndex,
      stop,
      stopHit: true,
      ambiguous: laterTargetAlsoCrossed(nextTargetIndex),
      stopStage: 'initial'
    };
  }

  const hitIndexes = [];
  let next = nextTargetIndex;
  let activeStop = stop;
  while (next < 4 && targetCrossed(next)) {
    hitIndexes.push(next);
    next++;
    if (next === 1) activeStop = entry;
    else if (next === 2) activeStop = targets[0];
    else if (next === 3) activeStop = targets[1];

    // TP4 activates the trailing phase; its trail is evaluated from subsequent bars.
    if (next < 4 && stopCrossed(activeStop)) {
      return {
        hitIndexes,
        nextTargetIndex: next,
        stop: activeStop,
        stopHit: true,
        ambiguous: true,
        stopStage: 'after-target'
      };
    }
  }

  return {
    hitIndexes,
    nextTargetIndex: next,
    stop: activeStop,
    stopHit: false,
    ambiguous: false,
    stopStage: null
  };
}

/**
 * Resolve a partial-scale-out bar. The first target can activate breakeven
 * protection for the remaining position; that new stop is rechecked in-bar.
 */
export function advancePartialTargetsBar({
  direction, high, low, stop, entry, targets, nextTargetIndex = 0,
  breakEvenAfterFirst = true
}) {
  if (!['buy', 'sell'].includes(direction) ||
      ![high, low, stop, entry].every(Number.isFinite) ||
      !Array.isArray(targets) || targets.length < 1 ||
      !targets.every(Number.isFinite) ||
      !Number.isInteger(nextTargetIndex) || nextTargetIndex < 0 || nextTargetIndex > targets.length ||
      typeof breakEvenAfterFirst !== 'boolean') {
    throw new TypeError('Invalid partial-target bar input');
  }
  const isLong = direction === 'buy';
  const stopCrossed = level => isLong ? low <= level : high >= level;
  const targetCrossed = index => isLong ? high >= targets[index] : low <= targets[index];
  const targetAlsoCrossed = from => {
    for (let i = from; i < targets.length; i++) if (targetCrossed(i)) return true;
    return false;
  };

  if (stopCrossed(stop)) {
    return {
      hitIndexes: [], nextTargetIndex, stop, stopHit: true,
      ambiguous: targetAlsoCrossed(nextTargetIndex), stopStage: 'active'
    };
  }

  const hitIndexes = [];
  let next = nextTargetIndex, activeStop = stop;
  while (next < targets.length && targetCrossed(next)) {
    hitIndexes.push(next);
    next++;
    if (breakEvenAfterFirst && next === 1) {
      activeStop = entry;
      if (stopCrossed(activeStop)) {
        return {
          hitIndexes, nextTargetIndex: next, stop: activeStop,
          stopHit: true, ambiguous: true, stopStage: 'after-first-target'
        };
      }
    }
  }
  return {
    hitIndexes, nextTargetIndex: next, stop: activeStop,
    stopHit: false, ambiguous: false, stopStage: null
  };
}
