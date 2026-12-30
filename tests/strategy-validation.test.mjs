import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  advanceFourLegBar,
  advancePartialTargetsBar,
  advanceTimeWindowPlan1Bar,
  advanceTimeWindowPlan2Bar,
  filterCompletedCandles,
  findPreviousAvailableSession
} from '../cf/strategy-validation-core.mjs';

test('completed-candle filter excludes an unfinished 15-minute candle', () => {
  const candles = {
    t: [1000, 1900, 2800],
    o: [10, 11, 12], h: [11, 12, 13], l: [9, 10, 11], c: [10.5, 11.5, 12.5],
    v: [100, 200, 300]
  };
  const out = filterCompletedCandles(candles, 15 * 60 * 1000, 1000 * 1000 + 30 * 60 * 1000);
  assert.deepEqual(out.t, [1000, 1900]);
  assert.deepEqual(out.v, [100, 200]);
});

test('completed-candle filter preserves millisecond timestamps and drops malformed OHLC', () => {
  const candles = {
    t: [1_700_000_000_000, 1_700_000_060_000],
    o: [10, 10], h: [11, 9], l: [9, 11], c: [10, 10]
  };
  const out = filterCompletedCandles(candles, 60_000, 1_700_000_200_000);
  assert.deepEqual(out.t, [1_700_000_000_000]);
});


test('monthly candles are retained only after the next calendar month begins', () => {
  const candles = {
    t: [Date.UTC(2026, 10, 1) / 1000, Date.UTC(2026, 11, 1) / 1000],
    o: [10, 11], h: [11, 12], l: [9, 10], c: [10.5, 11.5]
  };
  const midMonth = filterCompletedCandles(candles, '1mo', Date.UTC(2026, 11, 15));
  assert.deepEqual(midMonth.t, [Date.UTC(2026, 10, 1) / 1000]);
  const afterMonth = filterCompletedCandles(candles, '1mo', Date.UTC(2027, 0, 1));
  assert.deepEqual(afterMonth.t, candles.t);
});

test('previous available session finds Friday for Monday across a weekend', () => {
  assert.equal(
    findPreviousAvailableSession('2026-12-21', ['2026-12-17', '2026-12-18', '2026-12-21']),
    '2026-12-18'
  );
});

test('previous available session searches through holidays, not just two calendar days', () => {
  assert.equal(
    findPreviousAvailableSession('2026-12-29', ['2026-12-22', '2026-12-29']),
    '2026-12-22'
  );
  assert.equal(findPreviousAvailableSession('2026-12-29', ['2026-12-10']), null);
});

test('long trade resolves TP1 then a same-bar breakeven touch conservatively', () => {
  const result = advanceFourLegBar({
    direction: 'buy', entry: 100, stop: 99, high: 102.2, low: 99.8,
    targets: [101, 102, 103, 104]
  });
  assert.deepEqual(result.hitIndexes, [0]);
  assert.equal(result.stop, 100);
  assert.equal(result.stopHit, true);
  assert.equal(result.ambiguous, true);
  assert.equal(result.stopStage, 'after-target');
});

test('long trade can progress multiple targets when no newly activated stop is touched', () => {
  const result = advanceFourLegBar({
    direction: 'buy', entry: 100, stop: 99, high: 102.2, low: 101.2,
    targets: [101, 102, 103, 104]
  });
  assert.deepEqual(result.hitIndexes, [0, 1]);
  assert.equal(result.nextTargetIndex, 2);
  assert.equal(result.stop, 101);
  assert.equal(result.stopHit, false);
});

test('initial stop takes priority when one OHLC bar also crosses TP1', () => {
  const result = advanceFourLegBar({
    direction: 'buy', entry: 100, stop: 99, high: 101.2, low: 98.8,
    targets: [101, 102, 103, 104]
  });
  assert.deepEqual(result.hitIndexes, []);
  assert.equal(result.stopHit, true);
  assert.equal(result.ambiguous, true);
  assert.equal(result.stopStage, 'initial');
});


test('partial-scale-out resolver rechecks breakeven after TP1 within the same candle', () => {
  const result = advancePartialTargetsBar({
    direction: 'buy', entry: 100, stop: 99, high: 102, low: 99.7,
    targets: [101.5, 102.5, 104]
  });
  assert.deepEqual(result.hitIndexes, [0]);
  assert.equal(result.nextTargetIndex, 1);
  assert.equal(result.stop, 100);
  assert.equal(result.stopHit, true);
  assert.equal(result.ambiguous, true);
  assert.equal(result.stopStage, 'after-first-target');
});

test('partial-scale-out resolver keeps the remaining half open when breakeven is not touched', () => {
  const result = advancePartialTargetsBar({
    direction: 'buy', entry: 100, stop: 99, high: 103, low: 100.2,
    targets: [101.5, 102.5, 104]
  });
  assert.deepEqual(result.hitIndexes, [0, 1]);
  assert.equal(result.nextTargetIndex, 2);
  assert.equal(result.stopHit, false);
});

test('partial-scale-out resolver gives initial stop priority over TP1 on an ambiguous bar', () => {
  const result = advancePartialTargetsBar({
    direction: 'sell', entry: 100, stop: 101, high: 101.2, low: 98.5,
    targets: [98.5, 97.5, 96]
  });
  assert.deepEqual(result.hitIndexes, []);
  assert.equal(result.stopHit, true);
  assert.equal(result.ambiguous, true);
});

test('short trade applies mirrored target and stop progression', () => {
  const result = advanceFourLegBar({
    direction: 'sell', entry: 100, stop: 101, high: 98.8, low: 97.8,
    targets: [99, 98, 97, 96]
  });
  assert.deepEqual(result.hitIndexes, [0, 1]);
  assert.equal(result.stop, 99);
  assert.equal(result.stopHit, false);
});

test('invalid interval, session key and execution inputs fail loudly', () => {
  assert.throws(() => filterCompletedCandles({ t: [] }, 0), TypeError);
  assert.throws(() => findPreviousAvailableSession('28-12-2026', []), TypeError);
  assert.throws(() => advanceFourLegBar({
    direction: 'long', entry: 1, stop: 0, high: 2, low: 1,
    targets: [2, 3, 4, 5]
  }), TypeError);
});

test('Worker build patch wires safety helpers into all relevant scanners', () => {
  const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');
  assert.ok(worker.includes("import { advanceFourLegBar, advancePartialTargetsBar, advanceTimeWindowPlan1Bar, advanceTimeWindowPlan2Bar, filterCompletedCandles, findPreviousAvailableSession }"));
  assert.ok(worker.includes("filterCompletedCandles(cd.d, 15 * 60e3, now)"));
  assert.ok(worker.includes("filterCompletedCandles(c1.d, 60 * 60e3, now)"));
  assert.ok(worker.includes("findPreviousAvailableSession(day, dh, 14)"));
  assert.ok(worker.includes("nm[k] >= 630 ? n1[day] : null"));
  assert.ok(worker.includes("const step = advanceFourLegBar({"));
  assert.ok(worker.includes("out.push(tvpSim(D, T, sig))"));
  assert.ok(worker.includes('function bdAdvance(o, d, F, now) {'));
  assert.ok(worker.includes('const step = advanceFourLegBar({'));
  assert.ok(worker.includes("import { advanceFourLegBar, advancePartialTargetsBar, advanceTimeWindowPlan1Bar, advanceTimeWindowPlan2Bar, filterCompletedCandles, findPreviousAvailableSession }"));
  assert.ok(worker.includes('advancePartialTargetsBar({'));
  assert.ok(worker.includes('o.ambiguous = true'));
  assert.ok(worker.includes('trailHalfOpen: h >= 4 && !done'));
  assert.ok(worker.includes('Remaining stops move to breakeven after TP1'));
  assert.ok(worker.includes('remaining half conservatively booked at TP3'));
  assert.ok(worker.includes("filterCompletedCandles(cd.d, F.tf === '1mo' ? '1mo' : F.bar, now)"));
  assert.ok(worker.includes("filterCompletedCandles((await techCandles(s, '15m')).d, 15 * 60e3, now)"));
  assert.ok(worker.includes("function tbAdvance3(o, d, now) {"));
  assert.ok(worker.includes("filterCompletedCandles(a[0].d, 60 * 60e3, now)"));
  assert.ok(worker.includes("filterCompletedCandles((await techCandles(s, '1h')).d, 60 * 60e3, now)"));
  assert.ok(worker.includes("ambiguous: !!s.ambiguous"));
});


test('legacy plan 1 activates its implied half-close and BE stop conservatively on one bar', () => {
  const result = advanceTimeWindowPlan1Bar({
    direction: 'buy', entry: 100, initialStop: 99, target: 102,
    high: 101.2, low: 99.8, breakEven: false
  });
  assert.equal(result.breakEven, true);
  assert.equal(result.closed, true);
  assert.equal(result.closePx, 100);
  assert.equal(result.status, 'closed');
  assert.equal(result.ambiguous, true);
});

test('legacy plan 1 gives the original stop priority over a same-bar target', () => {
  const result = advanceTimeWindowPlan1Bar({
    direction: 'buy', entry: 100, initialStop: 99, target: 102,
    high: 103, low: 98.8, breakEven: false
  });
  assert.equal(result.status, 'loss');
  assert.equal(result.closePx, 99);
  assert.equal(result.stopHit, true);
  assert.equal(result.ambiguous, true);
});

test('legacy plan 1 protects an already activated runner before a same-bar target', () => {
  const result = advanceTimeWindowPlan1Bar({
    direction: 'buy', entry: 100, initialStop: 99, target: 102,
    high: 103, low: 99.8, breakEven: true
  });
  assert.equal(result.status, 'closed');
  assert.equal(result.closePx, 100);
  assert.equal(result.ambiguous, true);
});

test('legacy plan 1 supports short trades and preserves an open BE state', () => {
  const result = advanceTimeWindowPlan1Bar({
    direction: 'sell', entry: 100, initialStop: 101, target: 98,
    high: 99.8, low: 98.8, breakEven: false
  });
  assert.equal(result.breakEven, true);
  assert.equal(result.closed, false);
  assert.equal(result.changed, true);
});

test('legacy plan 2 gives the initial stop priority over TP1', () => {
  const result = advanceTimeWindowPlan2Bar({
    direction: 'buy', high: 102.5, low: 98.8, entry: 100,
    initialStop: 99, tp1: 101, tp: 102, ext: 100, pip: 0.1
  });
  assert.deepEqual(result.px, [99, 99, 99, 99]);
  assert.equal(result.hits, 0);
  assert.equal(result.stopHit, true);
  assert.equal(result.ambiguous, true);
});

test('legacy plan 2 closes the first quarter at TP1 then protects the rest at BE', () => {
  const result = advanceTimeWindowPlan2Bar({
    direction: 'buy', high: 101.5, low: 99.8, entry: 100,
    initialStop: 99, tp1: 101, tp: 102, ext: 100, pip: 0.1
  });
  assert.deepEqual(result.px, [101, 100, 100, 100]);
  assert.equal(result.hits, 1);
  assert.equal(result.closed, true);
  assert.equal(result.ambiguous, true);
});

test('legacy plan 2 can reach TP1 and TP2 in one bar when BE is not touched', () => {
  const result = advanceTimeWindowPlan2Bar({
    direction: 'buy', high: 102.4, low: 101.2, entry: 100,
    initialStop: 99, tp1: 101, tp: 102, ext: 100, pip: 0.1
  });
  assert.deepEqual(result.px, [101, 102, null, null]);
  assert.equal(result.hits, 2);
  assert.equal(result.ext, 102.4);
  assert.equal(result.closed, false);
});

test('legacy plan 2 closes same-candle trailing overlaps at the newly active trail', () => {
  const result = advanceTimeWindowPlan2Bar({
    direction: 'buy', high: 102.4, low: 100.8, entry: 100,
    initialStop: 99, tp1: 101, tp: 102, ext: 100, pip: 0.1
  });
  assert.deepEqual(result.px, [101, 102, 100.9, 101]);
  assert.equal(result.hits, 2);
  assert.equal(result.stopHit, true);
  assert.equal(result.ambiguous, true);
  assert.equal(result.closed, true);
});

test('legacy plan 2 mirrors the two targets and trailing protection for shorts', () => {
  const result = advanceTimeWindowPlan2Bar({
    direction: 'sell', high: 98.1, low: 97.8, entry: 100,
    initialStop: 101, tp1: 99, tp: 98, ext: 100, pip: 0.1
  });
  assert.deepEqual(result.px, [99, 98, null, null]);
  assert.equal(result.hits, 2);
  assert.equal(result.ext, 97.8);
  assert.equal(result.closed, false);
});

test('ORB5 uses completed five-minute candles from the existing Yahoo adapter', () => {
  const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');
  assert.ok(worker.includes("const M5c = await techCandles(sym, '5m')"));
  assert.ok(worker.includes("filterCompletedCandles(M5c.d, 5 * 60e3, now)"));
  assert.ok(worker.includes("sg === 'orb5' ? (M5 ? scanFor(M5, sg, cev) : [])"));
  assert.ok(worker.includes("tf: sg === 'orb5' ? '5m' : SI1[sg] ? '1h' : '15m'"));
  assert.ok(worker.includes("src: sg === 'orb5' ? m5src : cd.src"));
});

test('ORB5 never falls back to 15-minute candles when M5 data is unavailable', () => {
  const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');
  const route = "sg === 'orb5' ? (M5 ? scanFor(M5, sg, cev) : []) : scanFor(D, sg, cev)";
  assert.ok(worker.includes(route));
  assert.ok(!worker.includes("sg === 'orb5' ? scanFor(D, sg, cev)"));
});

test('paper-engine health telemetry is attached to scheduled runs and exposed on system status', () => {
  const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');
  assert.ok(worker.includes('async function ensureEngineHealthLog(env)'));
  assert.ok(worker.includes('async function trackEngine(store, id, run, env)'));
  assert.ok(worker.includes('CREATE TABLE IF NOT EXISTS si_engine_health_log'));
  assert.ok(worker.includes('CREATE INDEX IF NOT EXISTS idx_si_engine_health_time'));
  assert.ok(worker.includes('INSERT INTO si_engine_health_log'));
  assert.ok(worker.includes('detail_json'));
  assert.ok(worker.includes("trackEngine(st, 'strategy-lab', () => tvpStep(st), env)"));
  assert.ok(worker.includes("trackEngine(st, 'strategy-lab'"));
  assert.ok(worker.includes("trackEngine(st, 'time-based'"));
  assert.ok(worker.includes("trackEngine(st, 'signal-board'"));
  assert.ok(worker.includes("trackEngine(st, 'deriv-paper'"));
  assert.ok(worker.includes("trackEngine(st, 'signal-tracker'"));
  assert.ok(worker.includes("key = 'engine-health:' + id"));
  assert.ok(worker.includes("const E = [['strategy-lab', 'Strategy lab / ORB5 M5 feed', 20]"));
  assert.ok(worker.includes('lastSuccessAt'));
  assert.ok(worker.includes('latencyMs'));
});

test('strategy lab health reports M5 readiness and latest completed M5 candle', () => {
  const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');
  assert.ok(worker.includes('m5Ready = 0, m5Missing = 0, m5LatestBarAt = 0'));
  assert.ok(worker.includes('m5LatestBarAt = Math.max(m5LatestBarAt'));
  assert.ok(worker.includes('return { markets: syms.length, m5Ready, m5Missing, m5LatestBarAt, signalCount: st.list.length, updated: ch }'));
});

test('legacy plan-1/plan-2 handlers are wired into the guarded Worker build', () => {
  const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');
  assert.ok(worker.includes('advanceTimeWindowPlan1Bar({'));
  assert.ok(worker.includes('advanceTimeWindowPlan2Bar({'));
  assert.ok(worker.includes('function tbAdvance2(o, d, now) {'));
  assert.ok(worker.includes('function tbAdvance(o, d, now) {'));
});
