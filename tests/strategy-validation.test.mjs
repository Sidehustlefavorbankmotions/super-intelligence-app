import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  advanceFourLegBar,
  advancePartialTargetsBar,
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
    direction: 'buy', entry: 100, stop: 99, high: 102, low: 100.2,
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
  assert.ok(worker.includes("import { advanceFourLegBar, advancePartialTargetsBar, filterCompletedCandles, findPreviousAvailableSession }"));
  assert.ok(worker.includes("filterCompletedCandles(cd.d, 15 * 60e3, now)"));
  assert.ok(worker.includes("filterCompletedCandles(c1.d, 60 * 60e3, now)"));
  assert.ok(worker.includes("findPreviousAvailableSession(day, dh, 14)"));
  assert.ok(worker.includes("nm[k] >= 630 ? n1[day] : null"));
  assert.ok(worker.includes("const step = advanceFourLegBar({"));
  assert.ok(worker.includes("out.push(tvpSim(D, T, sig))"));
  assert.ok(worker.includes('function bdAdvance(o, d, F, now) {'));
  assert.ok(worker.includes('const step = advanceFourLegBar({'));
  assert.ok(worker.includes("import { advanceFourLegBar, advancePartialTargetsBar, filterCompletedCandles, findPreviousAvailableSession }"));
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
