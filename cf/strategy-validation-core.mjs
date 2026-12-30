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


/**
 * Resolve a legacy plan-1 time-window candle.
 * Its historical contract implies a half-position realised at +1R, with the
 * other half protected at entry; the ledger encodes this as 0.5 + 0.5 * exit-R.
 */
export function advanceTimeWindowPlan1Bar({
  direction, high, low, entry, initialStop, target, breakEven = false
}) {
  if (!['buy', 'sell'].includes(direction) ||
      ![high, low, entry, initialStop, target].every(Number.isFinite) ||
      Math.abs(entry - initialStop) <= 0 ||
      typeof breakEven !== 'boolean') {
    throw new TypeError('Invalid time-window plan-1 bar input');
  }
  const isLong = direction === 'buy';
  const risk = Math.abs(entry - initialStop);
  const hit = level => isLong ? high >= level : low <= level;
  const stopped = level => isLong ? low <= level : high >= level;
  const oneR = entry + (isLong ? risk : -risk);
  const activeStop = breakEven ? entry : initialStop;
  const targetHit = hit(target);
  const triggerHit = !breakEven && hit(oneR);

  if (stopped(activeStop)) {
    return {
      breakEven,
      closed: true,
      status: breakEven ? 'closed' : 'loss',
      closePx: activeStop,
      stopHit: true,
      ambiguous: targetHit || triggerHit,
      changed: true
    };
  }

  // If +1R and the newly activated entry stop are both inside this OHLC bar,
  // book the implied first half at +1R and close the runner at entry.
  if (triggerHit && stopped(entry)) {
    return {
      breakEven: true,
      closed: true,
      status: 'closed',
      closePx: entry,
      stopHit: true,
      ambiguous: true,
      changed: true
    };
  }

  if (targetHit) {
    return {
      breakEven: true,
      closed: true,
      status: 'win',
      closePx: target,
      stopHit: false,
      ambiguous: false,
      changed: true
    };
  }

  return {
    breakEven: breakEven || triggerHit,
    closed: false,
    status: 'running',
    closePx: null,
    stopHit: false,
    ambiguous: false,
    changed: triggerHit && !breakEven
  };
}

/**
 * Resolve one legacy plan-2 candle while preserving its four equal slices:
 * slice 1 at TP1, slice 2 at the window-open target, then 15/20-pip trails.
 * The fourth slice retains its TP1 floor. Active stops take priority over
 * new targets; newly activated BE/trailing stops are rechecked in the candle.
 */
export function advanceTimeWindowPlan2Bar({
  direction, high, low, entry, initialStop, tp1, tp, ext = entry,
  pip, hits = 0, px = [null, null, null, null]
}) {
  if (!['buy', 'sell'].includes(direction) ||
      ![high, low, entry, initialStop, tp1, tp, ext, pip].every(Number.isFinite) ||
      Math.abs(entry - initialStop) <= 0 || pip <= 0 ||
      !Number.isInteger(hits) || hits < 0 || hits > 2 ||
      !Array.isArray(px) || px.length !== 4 ||
      px.some(v => v != null && !Number.isFinite(v))) {
    throw new TypeError('Invalid time-window plan-2 bar input');
  }

  const isLong = direction === 'buy';
  const sign = isLong ? 1 : -1;
  const outPx = px.slice();
  let nextHits = hits;
  let nextExt = ext;
  let stopHit = false;
  let ambiguous = false;
  let changed = false;

  const hit = level => isLong ? high >= level : low <= level;
  const stopped = level => isLong ? low <= level : high >= level;
  const openCount = () => outPx.filter(v => v == null).length;

  const beStop = nextHits >= 1 ? entry : initialStop;
  const trail15 = isLong ? nextExt - 15 * pip : nextExt + 15 * pip;
  const trail20 = isLong
    ? Math.max(tp1, nextExt - 20 * pip)
    : Math.min(tp1, nextExt + 20 * pip);
  const activeStops = [
    beStop,
    beStop,
    nextHits >= 2 ? trail15 : beStop,
    nextHits >= 2 ? trail20 : beStop
  ];
  const nextTarget = nextHits === 0 ? tp1 : nextHits === 1 ? tp : null;

  for (let i = 0; i < 4; i++) {
    if (outPx[i] == null && stopped(activeStops[i])) {
      outPx[i] = activeStops[i];
      stopHit = true;
      changed = true;
    }
  }
  if (stopHit && nextHits < 2) {
    ambiguous = nextTarget != null && hit(nextTarget);
    return {
      px: outPx, hits: nextHits, ext: nextExt, stopHit,
      ambiguous, changed, closed: openCount() === 0,
      stopStage: nextHits === 0 ? 'initial' : 'after-tp1'
    };
  }

  if (nextHits === 0 && outPx[0] == null && hit(tp1)) {
    outPx[0] = tp1;
    nextHits = 1;
    changed = true;

    // TP1 activates breakeven on the other three slices.
    if (stopped(entry)) {
      for (let i = 1; i < 4; i++) {
        if (outPx[i] == null) outPx[i] = entry;
      }
      return {
        px: outPx, hits: nextHits, ext: nextExt, stopHit: true,
        ambiguous: true, changed: true, closed: openCount() === 0,
        stopStage: 'after-tp1'
      };
    }
  }

  if (nextHits === 1 && outPx[1] == null && hit(tp)) {
    outPx[1] = tp;
    nextHits = 2;
    changed = true;
  }

  if (nextHits >= 2 && openCount()) {
    const nextExtCandidate = isLong ? Math.max(nextExt, high) : Math.min(nextExt, low);
    nextExt = nextExtCandidate;
    const nextTrail15 = isLong ? nextExt - 15 * pip : nextExt + 15 * pip;
    const nextTrail20 = isLong
      ? Math.max(tp1, nextExt - 20 * pip)
      : Math.min(tp1, nextExt + 20 * pip);

    // If a newly tightened trail is also crossed in this OHLC candle, book
    // that possible stop-first path and flag the result as intrabar-ambiguous.
    if (outPx[2] == null && stopped(nextTrail15)) {
      outPx[2] = nextTrail15;
      stopHit = true;
      ambiguous = true;
      changed = true;
    }
    if (outPx[3] == null && stopped(nextTrail20)) {
      outPx[3] = nextTrail20;
      stopHit = true;
      ambiguous = true;
      changed = true;
    }
  }

  return {
    px: outPx, hits: nextHits, ext: nextExt, stopHit,
    ambiguous, changed, closed: openCount() === 0,
    stopStage: nextHits >= 2 ? 'trailing' : nextHits >= 1 ? 'after-tp1' : 'initial'
  };
}
