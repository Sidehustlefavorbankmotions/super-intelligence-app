import { readFileSync, writeFileSync } from 'node:fs';

const workerPath = new URL('../cf/worker-with-site.js', import.meta.url);
const importLine = "import { advanceFourLegBar, advancePartialTargetsBar, advanceTimeWindowPlan1Bar, advanceTimeWindowPlan2Bar, filterCompletedCandles, findPreviousAvailableSession } from './strategy-validation-core.mjs';";
let source = readFileSync(workerPath, 'utf8');

function assertContainsOnce(text, label) {
  const count = source.split(text).length - 1;
  if (count !== 1) throw new Error(`Strategy-safety patch aborted: ${label} expected exactly one match, found ${count}`);
}
function replaceOnce(before, after, label) {
  assertContainsOnce(before, label);
  source = source.replace(before, after);
}

if (source.includes(importLine)) {
  const required = [
    'filterCompletedCandles(cd.d, 15 * 60e3, now)',
    'findPreviousAvailableSession(day, dh, 14)',
    "nm[k] >= 630 ? n1[day] : null",
    'advanceFourLegBar({',
    'trailHalfOpen: h >= 4 && !done',
    'function bdAdvance(o, d, F, now) {',
    'same-candle ambiguous stops are resolved conservatively',
    'function tbAdvance3(o, d, now) {',
    "filterCompletedCandles(cd.d, 15 * 60e3, now)",
    "filterCompletedCandles(cd.d, F.tf === '1mo' ? '1mo' : F.bar, now)",
    "filterCompletedCandles((await techCandles(s, '1h')).d, 60 * 60e3, now)",
    "const M5c = await techCandles(sym, '5m')",
    "sg === 'orb5' ? (M5 ? scanFor(M5, sg, cev) : [])",
    "tf: sg === 'orb5' ? '5m' : SI1[sg] ? '1h' : '15m'",
    "src: sg === 'orb5' ? m5src : cd.src",
    "async function trackEngine(store, id, run)",
    "key = 'engine-health:' + id",
    "trackEngine(st, 'strategy-lab'",
    "trackEngine(st, 'time-based'",
    "trackEngine(st, 'signal-board'",
    "trackEngine(st, 'deriv-paper'",
    "trackEngine(st, 'signal-tracker'",
    "const E = [['strategy-lab', 'Strategy lab / ORB5 M5 feed', 20]",
    "m5LatestBarAt",
    'function pfStep(o, cd, now) {',
    'advancePartialTargetsBar({',
    'advanceTimeWindowPlan1Bar({',
    'advanceTimeWindowPlan2Bar({',
    'function tbAdvance2(o, d, now) {',
    'function tbAdvance(o, d, now) {',
    'breakEvenAfterFirst: n > 1'
  ];
  for (const marker of required) {
    if (!source.includes(marker)) throw new Error('Strategy-safety patch appears partial; missing ' + marker);
  }
  console.log('Strategy-safety patch already applied; verified markers.');
  process.exit(0);
}

const simStart = source.indexOf('function tvpSim(D, T, sig) {');
const simEnd = source.indexOf('\nfunction ', simStart + 10);
if (simStart < 0 || simEnd < 0) throw new Error('Could not locate the exact tvpSim function boundaries.');

const replacementSim = `function tvpSim(D, T, sig) {
  const m = sig.dir === 'buy' ? 1 : -1;
  sig.risk = Math.abs(sig.entry - sig.sl);
  sig.tp = [1, 2, 3, 4].map(r => sig.entry + m * r * sig.risk);
  sig.hits = [0, 0, 0, 0]; sig.status = 'running'; let stop = sig.sl, hn = 0, done = false, stopHit = false, ext = 0;
  sig.ambiguous = false;
  for (let k = sig.i + 1; k < T.length; k++) {
    const step = advanceFourLegBar({ direction: sig.dir, high: D.h[k], low: D.l[k], stop, entry: sig.entry, targets: sig.tp, nextTargetIndex: hn });
    for (const q of step.hitIndexes) sig.hits[q] = T[k];
    hn = step.nextTargetIndex; stop = step.stop;
    if (step.ambiguous) sig.ambiguous = true;
    if (step.stopHit) { sig.status = hn ? 'won' : 'lost'; stopHit = true; sig.closedAt = T[k]; sig.out = k; done = true; break; }
    if (hn === 4) { sig.trail = true; ext = m === 1 ? Math.max(ext || sig.tp[3], D.h[k]) : Math.min(ext || sig.tp[3], D.l[k]); stop = m === 1 ? Math.max(sig.tp[2], ext - sig.risk) : Math.min(sig.tp[2], ext + sig.risk); }
  }
  if (!done) { sig.out = -1; if (hn) sig.status = 'won'; }
  sig.hn = hn; sig.stopHit = stopHit; sig.running = !done;
  const stopR = hn === 0 ? -1 : hn === 1 ? 0 : hn === 2 ? 1 : 2;
  let r = 0;
  for (let p2 = 0; p2 < 3; p2++) r += sig.hits[p2] ? p2 + 1 : (stopHit ? stopR : 0);
  r += hn >= 4 ? 2 + 0.5 * m * (stop - sig.entry) / sig.risk : (stopHit ? stopR : 0);
  sig.stopR = hn >= 4 ? +(m * (stop - sig.entry) / sig.risk).toFixed(2) : stopR;
  sig.r = Math.round(r / 4 * 100) / 100;
  if (stopHit && !hn) sig.r = -1;
  return sig;
}`;

source = source.slice(0, simStart) + replacementSim + source.slice(simEnd);

const scanStart = source.indexOf('function tvpScan(D, sg) {');
const inlineStart = source.indexOf('if (!sig) return; const m = sig.dir', scanStart);
const pushIndex = source.indexOf('out.push(sig);', inlineStart);
if (scanStart < 0 || inlineStart < 0 || pushIndex < 0) {
  throw new Error('Could not locate the exact tvpScan inline execution block.');
}
source = source.slice(0, inlineStart) + 'if (!sig) return; out.push(tvpSim(D, T, sig));' +
  source.slice(pushIndex + 'out.push(sig);'.length);

replaceOnce(
  "const pd = dh[prevDay(day)] != null ? prevDay(day) : (dh[prevDay(prevDay(day))] != null ? prevDay(prevDay(day)) : null), A = asia[day];",
  "const pd = findPreviousAvailableSession(day, dh, 14), A = asia[day];",
  'previous trading session lookup'
);
replaceOnce(
  "if (sg === 'ict_judas') { const a = nm[k] < 540 ? l1[day] : n1[day]; if (a && (nm[k] >= 180)) { lv.push({ p: a.h, side: 'hi' }, { p: a.l, side: 'lo' }); } }",
  "if (sg === 'ict_judas') { const a = nm[k] < 540 ? l1[day] : nm[k] >= 630 ? n1[day] : null; if (a && nm[k] >= 180) { lv.push({ p: a.h, side: 'hi' }, { p: a.l, side: 'lo' }); } }",
  'completed Judas session range'
);
replaceOnce(
  "let cd; try { cd = await techCandles(sym, '15m'); } catch (e) { continue; } const D = { t: cd.d.t, o: cd.d.o, h: cd.d.h, l: cd.d.l, c: cd.d.c }; st.px = st.px || {}; if (D.c.length) st.px[sym] = { p: D.c[D.c.length - 1], t: D.t[D.t.length - 1] * 1000 };",
  "let cd; try { cd = await techCandles(sym, '15m'); } catch (e) { continue; } const D = filterCompletedCandles(cd.d, 15 * 60e3, now); if (D.c.length < 60) continue; st.px = st.px || {}; if (D.c.length) st.px[sym] = { p: D.c[D.c.length - 1], t: D.t[D.t.length - 1] * 1000 };",
  'completed 15-minute candle ingestion'
);
replaceOnce(
  "let H1 = null; try { const c1 = await techCandles(sym, '1h'); H1 = { t: c1.d.t, o: c1.d.o, h: c1.d.h, l: c1.d.l, c: c1.d.c }; } catch (e) { }",
  "let H1 = null; try { const c1 = await techCandles(sym, '1h'); const c1d = filterCompletedCandles(c1.d, 60 * 60e3, now); if (c1d.c.length >= 60) H1 = c1d; } catch (e) { }",
  'completed hourly candle ingestion'
);
replaceOnce(
  "let H1 = null; try { const c1 = await techCandles(sym, '1h'); const c1d = filterCompletedCandles(c1.d, 60 * 60e3, now); if (c1d.c.length >= 60) H1 = c1d; } catch (e) { }",
  "let H1 = null; try { const c1 = await techCandles(sym, '1h'); const c1d = filterCompletedCandles(c1.d, 60 * 60e3, now); if (c1d.c.length >= 60) H1 = c1d; } catch (e) { } let M5 = null, m5src = null; if (!(fl0.paused && fl0.paused.orb5)) { try { const M5c = await techCandles(sym, '5m'); const M5d = filterCompletedCandles(M5c.d, 5 * 60e3, now); if (M5d.c.length >= 60) { M5 = M5d; m5src = M5c.src; m5Ready++; m5LatestBarAt = Math.max(m5LatestBarAt, (M5d.t[M5d.t.length - 1] || 0) * 1000); } else m5Missing++; } catch (e) { m5Missing++; } }",
  'dedicated completed five-minute ORB feed'
);
replaceOnce(
  "SI1[sg] ? (H1 ? siScan(H1, sg, cev) : []) : scanFor(D, sg, cev)",
  "SI1[sg] ? (H1 ? siScan(H1, sg, cev) : []) : (sg === 'orb5' ? (M5 ? scanFor(M5, sg, cev) : []) : scanFor(D, sg, cev))",
  'ORB5 strict M5-only routing'
);
replaceOnce(
  "tf: SI1[sg] ? '1h' : '15m'",
  "tf: sg === 'orb5' ? '5m' : SI1[sg] ? '1h' : '15m'",
  'ORB5 signal timeframe attribution'
);
replaceOnce(
  "src: cd.src, live: true",
  "src: sg === 'orb5' ? m5src : cd.src, live: true",
  'ORB5 source attribution'
);
replaceOnce(
  "Object.assign(ex, { status: s.status, hn: s.hn, hits: s.hits, r: s.r, closedAt: s.closedAt || 0, running: s.running, stopHit: s.stopHit });",
  "Object.assign(ex, { status: s.status, hn: s.hn, hits: s.hits, r: s.r, closedAt: s.closedAt || 0, running: s.running, stopHit: s.stopHit, ambiguous: !!s.ambiguous });",
  'ambiguous status persistence'
);
replaceOnce(
  "stopHit: s.stopHit, r: s.r, openedAt: s.t,",
  "stopHit: s.stopHit, ambiguous: !!s.ambiguous, r: s.r, openedAt: s.t,",
  'new-signal ambiguity persistence'
);


const bdStart = source.indexOf('function bdAdvance(o, d, F, now) {');
const bdEnd = source.indexOf('\nasync function dvStep(store)', bdStart);
if (bdStart < 0 || bdEnd < 0) throw new Error('Could not locate bdAdvance boundaries.');
const replacementBoardAdvance = `function bdAdvance(o, d, F, now) {
  const dir = o.dir === 'sell' ? -1 : 1, N = d.t.length;
  if (!N) return false;
  let ch = false;
  for (let j = 0; j < N; j++) {
    const t = d.t[j] * 1000, hi = d.h[j], lo = d.l[j];
    if (t <= o.lastT || ['win', 'loss', 'closed', 'cancelled'].includes(o.status)) continue;
    if (o.status === 'waiting') {
      if (dir > 0 ? lo <= o.entry : hi >= o.entry) {
        o.status = 'running'; o.openedAt = t;
        o.hist.push([t, 'Entry reached at ' + o.entry]); ch = true;
      } else {
        if (j < N - 1) o.lastT = t;
        continue;
      }
    }

    const same = o.openedAt === t;
    const rk = Math.abs(o.entry - o.sl);
    const sl = o.tpsHit < 1 ? o.sl : o.tpsHit === 1 ? o.entry :
      o.tpsHit >= 4 && o.trail
        ? (dir > 0 ? Math.max(o.tp[2], (o.ext || o.tp[3]) - rk) : Math.min(o.tp[2], (o.ext || o.tp[3]) + rk))
        : o.tp[o.tpsHit - 2];

    // An entry candle has no known path: never award a target on the same bar.
    // If it also touches the initial stop, use the conservative stop-first outcome.
    if (same) {
      const stopTouched = dir > 0 ? lo <= o.sl : hi >= o.sl;
      if (stopTouched) {
        const targetAlsoTouched = o.tp.some((p, i) => i >= o.tpsHit && (dir > 0 ? hi >= p : lo <= p));
        o.status = 'loss'; o.closePx = o.sl; o.closedAt = t;
        o.ambiguous = !!targetAlsoTouched;
        o.hist.push([t, targetAlsoTouched
          ? 'Entry candle touched both stop and a target; conservatively resolved at the initial stop'
          : 'Initial stop touched on the entry candle']);
        ch = true;
      }
      o.lastT = t;
      continue;
    }

    const step = advanceFourLegBar({
      direction: o.dir, high: hi, low: lo, stop: sl, entry: o.entry,
      targets: o.tp, nextTargetIndex: o.tpsHit
    });
    for (const q of step.hitIndexes) {
      o.tpsHit = q + 1;
      o.hist.push([t, 'TP' + (q + 1) + ' touched at ' + o.tp[q] +
        (q === 0 ? ': leg 1 closed, remaining stops moved to breakeven' :
          q === 1 ? ': leg 2 closed, remaining stops moved to TP1' :
            q === 2 ? ': leg 3 closed, remaining stops moved to TP2' :
              ': half of leg 4 closed; the remaining half is trailing')]);
      ch = true;
    }
    if (step.ambiguous) {
      o.ambiguous = true;
      o.hist.push([t, 'Same-candle stop/target order was ambiguous; conservative stop-first resolution applied']);
    }
    if (step.stopHit) {
      o.status = o.tpsHit > 0 ? 'closed' : 'loss';
      o.closePx = step.stop; o.closedAt = t;
      o.hist.push([t, o.tpsHit >= 4 ? 'Trailing stop hit; remaining half of leg 4 closed' :
        o.tpsHit > 0 ? 'Updated protective stop hit after target progression' : 'Initial stop loss hit']);
      ch = true; o.lastT = t; continue;
    }

    if (o.tpsHit >= 4) {
      const nextExt = dir > 0 ? Math.max(o.ext || o.tp[3], hi) : Math.min(o.ext || o.tp[3], lo);
      const nextTrail = dir > 0 ? Math.max(o.tp[2], nextExt - rk) : Math.min(o.tp[2], nextExt + rk);
      const trailTouchedThisBar = dir > 0 ? lo <= nextTrail : hi >= nextTrail;
      if (trailTouchedThisBar) {
        // TP4 and a new trailing stop can both be inside this OHLC bar.
        // The order is unknowable, so book the remaining half at the guaranteed TP3 floor.
        o.ambiguous = true; o.status = 'closed'; o.closePx = o.tp[2]; o.closedAt = t;
        o.ext = o.tp[3];
        o.hist.push([t, 'TP4 and trailing stop overlapped in one candle; remaining half conservatively booked at TP3']);
        ch = true; o.lastT = t; continue;
      }
      o.trail = true; o.ext = nextExt;
    }
    if (j < N - 1 || o.status === 'win') o.lastT = t;
  }

  o.last = +d.c[N - 1];
  if ((o.status === 'running' || o.status === 'waiting') && now - o.createdAt > F.age) {
    if (o.status === 'running') {
      o.status = 'closed'; o.closePx = o.last; o.closedAt = now; o.expired = true;
      o.hist.push([now, 'Closed at the end of its holding window at ' + o.last]);
    } else o.status = 'cancelled';
    ch = true;
  }
  o.hist = o.hist.slice(-10);
  return ch;
}`;
source = source.slice(0, bdStart) + replacementBoardAdvance + source.slice(bdEnd);

const sgStart = source.indexOf('/* 4-trade plan: the position is split in 4 equal parts.');
const sgEnd = source.indexOf('\n/* market price tracking:', sgStart);
if (sgStart < 0 || sgEnd < 0) throw new Error('Could not locate signal-board plan calculation.');
const replacementPlan = `/* Board plan accounting: four equal risk legs; at TP4, half of leg 4 books and half remains trailing. */
const sgPlan = x => {
  const T = [x.tp, x.tp2, x.tp3, x.tp4];
  const d = v => x.dir === 'sell' ? x.entry - v : v - x.entry;
  const h = Math.max(0, Math.min(4, Math.round(x.tpsHit) || 0));
  const done = sgDone(x.status);
  if (!(x.entry > 0)) return null;
  let sum = 0, closedParts = 0, open = 0;
  const exitPx = x.closePx > 0 ? x.closePx : (h >= 1 ? x.entry : x.sl > 0 ? x.sl : x.entry);

  for (let i = 0; i < 3; i++) {
    if (i < h && T[i] > 0) { sum += d(T[i]) / 4; closedParts += 1; }
    else if (done) { sum += d(exitPx) / 4; closedParts += 1; }
    else open += 1;
  }

  if (h >= 4 && T[3] > 0) {
    sum += d(T[3]) / 8; closedParts += .5;
    if (done) { sum += d(exitPx) / 8; closedParts += .5; }
    else open += .5;
  } else if (done) {
    sum += d(exitPx) / 4; closedParts += 1;
  } else open += 1;

  return {
    hits: h, parts: closedParts, open,
    pts: Math.round(sum * 100) / 100,
    pct: Math.round(sum / x.entry * 10000) / 100,
    beOn: h >= 1,
    trailActive: h >= 4,
    trailHalfOpen: h >= 4 && !done,
    ambiguous: !!x.ambiguous
  };
};`;
source = source.slice(0, sgStart) + replacementPlan + source.slice(sgEnd);

const oldNote = 'Paper calls from delayed Yahoo Finance candles, checked every few minutes. 4 targets = 4 equal parts: each part closes at its target and the stop moves to breakeven after TP2. Swing calls only use H4, daily, weekly and monthly charts and are held for weeks. Not financial advice.';
const newNote = 'Paper calls from delayed Yahoo Finance candles, checked every few minutes. Four equal-risk legs: legs 1–3 close at TP1–TP3; TP4 closes half of leg 4 and the other half trails. Remaining stops move to breakeven after TP1, to TP1 after TP2 and to TP2 after TP3. Same-candle ambiguous stops are resolved conservatively. Swing calls use H4, daily, weekly and monthly charts. Not financial advice.';
replaceOnce(oldNote, newNote, 'signal board public execution explanation');


const legacy2Start = source.indexOf('function tbAdvance2(o, d, now) {');
const legacy2End = source.indexOf('\n/* trade management plan 3', legacy2Start);
if (legacy2Start < 0 || legacy2End < 0) throw new Error('Could not locate tbAdvance2 boundaries.');
const replacementLegacy2 = `function tbAdvance2(o, d, now) {
  const dir = o.dir === 'sell' ? 'sell' : 'buy', sign = dir === 'buy' ? 1 : -1;
  const risk = Math.abs(o.entry - o.sl), pip = TB_PIP[o.sym] || 1;
  let ch = false;
  if (!Array.isArray(o.px) || o.px.length !== 4) { o.px = [null, null, null, null]; o.hits = 0; o.ext = o.entry; }
  o.hits = Math.max(0, Math.min(2, Number(o.hits) || 0));
  o.ext = Number.isFinite(o.ext) ? o.ext : o.entry;
  const open = () => o.px.some(v => v == null);

  for (let j = 0; j < d.t.length; j++) {
    const t = d.t[j] * 1000;
    if (t < o.wEnd || t <= (o.lastT || 0) || !open()) continue;
    const before = JSON.stringify([o.px, o.hits, o.ext]);
    const step = advanceTimeWindowPlan2Bar({
      direction: dir, high: d.h[j], low: d.l[j], entry: o.entry,
      initialStop: o.sl, tp1: o.tp1, tp: o.tp, ext: o.ext,
      pip, hits: o.hits, px: o.px
    });
    o.px = step.px; o.hits = step.hits; o.ext = step.ext;
    if (step.ambiguous) o.ambiguous = true;
    if (step.stopHit) o.stopHit = true;
    if (before !== JSON.stringify([o.px, o.hits, o.ext])) ch = true;
    o.lastT = t;
  }

  if (d.c.length) o.last = +d.c[d.c.length - 1];
  if (open() && now - o.wEnd > 24 * 36e5) {
    for (let i = 0; i < 4; i++) if (o.px[i] == null) o.px[i] = o.last;
    o.expired = true; ch = true;
  }
  const cl = !open(); o.tpsHit = o.hits;
  if (o.hits >= 1) o.be = true;
  o.trail = o.hits >= 2 && !cl;
  const liveStops = o.hits >= 2
    ? [o.ext - sign * 15 * pip, dir === 'buy' ? Math.max(o.tp1, o.ext - 20 * pip) : Math.min(o.tp1, o.ext + 20 * pip)]
    : [o.hits >= 1 ? o.entry : o.sl, o.hits >= 1 ? o.entry : o.sl];
  o.stopAt = cl ? null : liveStops[0];
  const px = o.px.map(v => v == null ? o.last : v);
  const r = risk ? px.reduce((sum, v) => sum + 0.25 * sign * (v - o.entry) / risk, 0) : 0;
  if (cl) {
    o.closePx = o.px[3]; o.closedAt = o.closedAt || (o.lastT || now);
    o.status = o.hits === 0 ? 'loss' : r > 0 ? 'win' : 'closed';
    o.r = +r.toFixed(2); ch = true;
  } else o.rLive = +r.toFixed(2);
  return ch;
}`;
source = source.slice(0, legacy2Start) + replacementLegacy2 + source.slice(legacy2End);

const legacy1Start = source.indexOf('function tbAdvance(o, d, now) {');
const legacy1End = source.indexOf('\nasync function tbStep', legacy1Start);
if (legacy1Start < 0 || legacy1End < 0) throw new Error('Could not locate legacy tbAdvance boundaries.');
const replacementLegacy1 = `function tbAdvance(o, d, now) {
  if (o.pl === 3) return tbAdvance3(o, d, now);
  if (o.pl === 2) return tbAdvance2(o, d, now);
  const dir = o.dir === 'sell' ? 'sell' : 'buy';
  let ch = false;

  for (let j = 0; j < d.t.length; j++) {
    const t = d.t[j] * 1000;
    if (t < o.wEnd || t <= (o.lastT || 0) || o.status !== 'running') continue;
    const step = advanceTimeWindowPlan1Bar({
      direction: dir, high: d.h[j], low: d.l[j], entry: o.entry,
      initialStop: o.sl, target: o.tp, breakEven: !!o.be
    });
    if (step.changed) {
      o.be = step.breakEven;
      if (step.ambiguous) o.ambiguous = true;
      if (step.closed) {
        o.status = step.status; o.closePx = step.closePx;
        o.closedAt = t; ch = true;
      } else ch = true;
    }
    o.lastT = t;
  }

  if (d.c.length) o.last = +d.c[d.c.length - 1];
  if (o.status === 'running' && now - o.wEnd > 24 * 36e5) {
    o.status = 'closed'; o.closePx = o.last; o.closedAt = now; o.expired = true; ch = true;
  }
  if (o.status !== 'running') {
    const risk = Math.abs(o.entry - o.sl), x = risk ? (dir === 'buy' ? 1 : -1) * (o.closePx - o.entry) / risk : 0;
    o.r = +((o.be || o.status === 'win') ? 0.5 + 0.5 * x : x).toFixed(2);
  }
  return ch;
}`;
source = source.slice(0, legacy1Start) + replacementLegacy1 + source.slice(legacy1End);

const tbStart = source.indexOf('function tbAdvance3(o, d, now) {');
const tbEnd = source.indexOf('\nfunction tbAdvance(o, d, now)', tbStart);
if (tbStart < 0 || tbEnd < 0) throw new Error('Could not locate tbAdvance3 boundaries.');
const replacementTimeWindowAdvance = `function tbAdvance3(o, d, now) {
  const dir = o.dir === 'sell' ? -1 : 1, risk = Math.abs(o.entry - o.sl), pip = TB_PIP[o.sym] || 1, W = [.25, .25, .25, .125, .125];
  let ch = false;
  const tg = [o.tp1, o.tp, o.tp3, o.tp4];
  if (!o.px) { o.px = [null, null, null, null, null]; o.hits = 0; o.ext = o.entry; o.hist = o.hist || []; }
  const open = () => o.px.some(v => v == null);
  const lvl = () => o.hits >= 3 ? o.tp : o.hits >= 2 ? o.tp1 : o.hits >= 1 ? o.entry : o.sl;
  const trl = () => dir > 0 ? Math.max(o.tp3, o.ext - 20 * pip) : Math.min(o.tp3, o.ext + 20 * pip);

  for (let j = 0; j < d.t.length; j++) {
    const t = d.t[j] * 1000;
    if (t < o.wEnd || t <= (o.lastT || 0) || !open()) continue;
    const hi = d.h[j], lo = d.l[j], activeStop = o.hits >= 4 ? trl() : lvl();
    const step = advanceFourLegBar({
      direction: o.dir, high: hi, low: lo, stop: activeStop,
      entry: o.entry, targets: tg, nextTargetIndex: o.hits
    });
    if (step.ambiguous) o.ambiguous = true;
    for (const q of step.hitIndexes) {
      o.px[q] = tg[q]; o.hits = q + 1; ch = true;
      if (q === 3) o.ext = tg[3];
    }
    if (step.stopHit) {
      for (let i = 0; i < o.px.length; i++) if (o.px[i] == null) o.px[i] = step.stop;
      o.stopHit = true; o.lastT = t; ch = true; break;
    }

    if (o.hits >= 4 && o.px[4] == null) {
      const nextExt = dir > 0 ? Math.max(o.ext || tg[3], hi) : Math.min(o.ext || tg[3], lo);
      const nextTrail = dir > 0 ? Math.max(o.tp3, nextExt - 20 * pip) : Math.min(o.tp3, nextExt + 20 * pip);
      const trailTouchedThisBar = dir > 0 ? lo <= nextTrail : hi >= nextTrail;
      if (trailTouchedThisBar) {
        // The TP4 touch and a newly tightened trail may have occurred in either order.
        // Keep the model's TP3 floor and do not assume a better trailing fill from OHLC.
        o.px[4] = o.tp3; o.ambiguous = true; o.ext = tg[3];
        o.hist.push([t, 'TP4 and the new trailing stop overlapped in one candle; remaining half conservatively booked at TP3']);
        ch = true;
      } else if (nextExt !== o.ext) { o.ext = nextExt; ch = true; }
    }
    o.lastT = t;
  }

  if (d.c.length) o.last = +d.c[d.c.length - 1];
  if (open() && now - o.wEnd > 24 * 36e5) {
    for (let i = 0; i < o.px.length; i++) if (o.px[i] == null) o.px[i] = o.last;
    o.expired = true; ch = true;
  }
  const cl = !open(); o.tpsHit = o.hits; if (o.hits >= 1) o.be = true;
  o.trail = o.hits >= 4 && !cl; o.stopAt = cl ? null : (o.hits >= 4 ? trl() : lvl());
  const px = o.px.map(v => v == null ? (o.hits >= 4 ? trl() : lvl()) : v);
  const r = risk ? px.reduce((sum, v, i) => sum + W[i] * dir * (v - o.entry) / risk, 0) : 0;
  if (cl) {
    o.closePx = o.px[4]; o.closedAt = o.closedAt || (o.lastT || now);
    o.status = o.hits === 0 ? 'loss' : r > 0 ? 'win' : 'closed'; o.r = +r.toFixed(2); ch = true;
  } else o.rLive = +r.toFixed(2);
  return ch;
}`;
source = source.slice(0, tbStart) + replacementTimeWindowAdvance + source.slice(tbEnd);

replaceOnce(
  "const cd = await techCandles(s, F.tf); cds[s] = cd.d; const r = techCalc(cd.d, F.tf, s, cot, now, 30);",
  "const cd = await techCandles(s, F.tf); const D = filterCompletedCandles(cd.d, F.tf === '1mo' ? '1mo' : F.bar, now); if (D.c.length < 60) return; cds[s] = D; const r = techCalc(D, F.tf, s, cot, now, 30);",
  'signal board completed timeframe candles'
);
replaceOnce(
  "await Promise.all(all.map(async s => { try { cds[s] = (await techCandles(s, '15m')).d; } catch (e) { } }));",
  "await Promise.all(all.map(async s => { try { cds[s] = filterCompletedCandles((await techCandles(s, '15m')).d, 15 * 60e3, now); } catch (e) { } }));",
  'time-window completed M15 candles'
);
replaceOnce(
  "await Promise.all(Object.keys(bySym).map(async s => { try { cds[s] = (await techCandles(s, '1h')).d; } catch (e) { } }));",
  "await Promise.all(Object.keys(bySym).map(async s => { try { cds[s] = filterCompletedCandles((await techCandles(s, '1h')).d, 60 * 60e3, now); } catch (e) { } }));",
  'performance ledger completed H1 candles'
);
replaceOnce(
  "const [h1, d1] = await Promise.all([techCandles(sym, '1h'), techCandles(sym, '1d')]).then(a => a.map(x => x.d)), R =",
  "const [h1, d1] = await Promise.all([techCandles(sym, '1h'), techCandles(sym, '1d')]).then(a => [filterCompletedCandles(a[0].d, 60 * 60e3, now), filterCompletedCandles(a[1].d, 24 * 60 * 60e3, now)]), R =",
  'bias engine completed H1 and D1 candles'
);
replaceOnce(
  "const cd = (await techCandles(sym, '1d')).d, N = cd.t.length, q =",
  "const cd = filterCompletedCandles((await techCandles(sym, '1d')).d, 24 * 60 * 60e3, Date.now()), N = cd.t.length, q =",
  'backtest completed daily candles'
);

const pfStart = source.indexOf('function pfStep(o, cd, now) {');
const pfEnd = source.indexOf('\nasync function pfLoadW(store)', pfStart);
if (pfStart < 0 || pfEnd < 0) throw new Error('Could not locate pfStep boundaries.');
const replacementPfStep = `function pfStep(o, cd, now) {
  const dir = o.dir === 'buy' ? 1 : -1, tps = o.tps || [o.tp1], rs = o.rs || [1.5];
  const n = tps.length, risk = Math.abs(o.entry - o.sl) || 1;
  let st = Math.max(0, Math.min(n, o.tpHit || 0)), mfe = o.mfe || 0, mae = o.mae || 0, mt = o.mt || o.t, closed = null;
  for (let i = 0; i < cd.t.length && !closed; i++) {
    const ct = cd.t[i] * 1000; if (ct <= mt) continue; mt = ct;
    const fav = dir > 0 ? (cd.h[i] - o.entry) / risk : (o.entry - cd.l[i]) / risk;
    const adv = dir > 0 ? (o.entry - cd.l[i]) / risk : (cd.h[i] - o.entry) / risk;
    const step = advancePartialTargetsBar({
      direction: o.dir, high: cd.h[i], low: cd.l[i],
      stop: st >= 1 && n > 1 ? o.entry : o.sl,
      entry: o.entry, targets: tps, nextTargetIndex: st,
      breakEvenAfterFirst: n > 1
    });
    if (step.ambiguous) o.ambiguous = true;
    st = step.nextTargetIndex;
    mfe = Math.max(mfe, fav); mae = Math.max(mae, adv);
    if (step.stopHit) {
      mae = Math.max(mae, Math.min(adv, 1));
      closed = st >= 1 && n > 1
        ? { r: +(.5 * rs[0]).toFixed(2), out: 'breakeven after TP1' }
        : { r: -1, out: 'stop loss' };
      break;
    }
    if (st >= n) {
      closed = { r: n > 1 ? +(.5 * rs[0] + .5 * rs[n - 1]).toFixed(2) : rs[0], out: 'TP' + n };
    }
  }
  const last = cd.c[cd.c.length - 1], open = dir * (last - o.entry) / risk;
  const be2 = st >= 1 && n > 1, cr = pfCostPct(o.sym) / 100 * o.entry / risk;
  const pnl = (be2 ? .5 * rs[0] : 0) + (be2 ? .5 : 1) * open;
  if (!closed && now - o.t > pfExp(o) * 864e5) closed = { r: +pnl.toFixed(2), out: 'expired at market' };
  if (closed) { closed.rg = closed.r; closed.r = +(closed.r - cr).toFixed(2); }
  o.cost = +cr.toFixed(3);
  const before = JSON.stringify([o.pnl, o.tpHit, o.mt]);
  o.tpHit = st; o.mfe = +mfe.toFixed(2); o.mae = +mae.toFixed(2); o.mt = mt;
  o.pnl = +(closed ? closed.r : pnl - cr).toFixed(2);
  if (closed) {
    o.r = closed.r; o.rg = closed.rg; o.out = closed.out;
    o.res = /expired/.test(closed.out) ? 'expired' : closed.r > 0 ? 'win' : 'loss';
    o.closed = now; o.note = pfNote(o); return 2;
  }
  return before !== JSON.stringify([o.pnl, o.tpHit, o.mt]) ? 1 : 0;
}`;
source = source.slice(0, pfStart) + replacementPfStep + source.slice(pfEnd);


replaceOnce(
  "st.rot = (st.rot + N) % TVP_SYM.length; let ch = false;",
  "st.rot = (st.rot + N) % TVP_SYM.length; let ch = false, m5Ready = 0, m5Missing = 0, m5LatestBarAt = 0;",
  'M5 readiness counters'
);
replaceOnce(
  "if (st.ev && st.ev.length > 30) st.ev.length = 30; if (ch || true) { st.list.sort((a, b) => b.openedAt - a.openedAt); if (st.list.length > 1500) st.list.length = 1500; st.at = now; await store.put('tvps.json', st); }",
  "if (st.ev && st.ev.length > 30) st.ev.length = 30; if (ch || true) { st.list.sort((a, b) => b.openedAt - a.openedAt); if (st.list.length > 1500) st.list.length = 1500; st.at = now; await store.put('tvps.json', st); } return { markets: syms.length, m5Ready, m5Missing, m5LatestBarAt, signalCount: st.list.length, updated: ch };",
  'strategy lab health metrics'
);

const replacementEngineTracker = `let engineHealthLogReady = false;
async function ensureEngineHealthLog(env) {
  if (!env || !env.DB) return false;
  if (engineHealthLogReady) return true;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS si_engine_health_log (id INTEGER PRIMARY KEY AUTOINCREMENT, engine_id TEXT NOT NULL, recorded_at INTEGER NOT NULL, state TEXT NOT NULL, last_attempt_at INTEGER NOT NULL, last_success_at INTEGER, last_error_at INTEGER, error TEXT, latency_ms INTEGER, detail_json TEXT NOT NULL DEFAULT \'{}\')').run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_si_engine_health_time ON si_engine_health_log(engine_id, recorded_at DESC)').run();
  engineHealthLogReady = true;
  return true;
}

async function trackEngine(store, id, run, env) {
  const started = Date.now(), key = 'engine-health:' + id;
  const record = async (result, error) => {
    try {
      const prev = (await store.get(key)) || {}, now = Date.now();
      const message = error
        ? String(error && error.message || error).slice(0, 160)
        : result && result.error ? String(result.error).slice(0, 160) : null;
      const state = error ? 'error'
        : result && result.error ? 'degraded'
        : result && result.skipped ? 'idle'
        : result && Number(result.m5Missing) > 0 ? 'degraded' : 'ok';
      if (now - (prev.recordedAt || 0) < 15 * 60e3 &&
          prev.state === state && prev.error === message) return;
      const detail = {};
      for (const k of ['created', 'moved', 'total', 'open', 'hist', 'changed',
        'scanned', 'markets', 'm5Ready', 'm5Missing', 'm5LatestBarAt',
        'signalCount', 'fam']) {
        if (result && (typeof result[k] === 'number' || typeof result[k] === 'string' ||
          typeof result[k] === 'boolean')) detail[k] = result[k];
      }
      if (result && Array.isArray(result.checked)) detail.checked = result.checked.length;
      const recordData = {
        state, lastAttemptAt: started,
        lastSuccessAt: error ? (prev.lastSuccessAt || 0) : now,
        lastErrorAt: error ? now : (prev.lastErrorAt || 0),
        error: message, latencyMs: now - started, recordedAt: now, detail
      };
      await store.put(key, recordData);
      try {
        if (await ensureEngineHealthLog(env)) {
          await env.DB.prepare('INSERT INTO si_engine_health_log (engine_id, recorded_at, state, last_attempt_at, last_success_at, last_error_at, error, latency_ms, detail_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .bind(id, now, state, started,
              recordData.lastSuccessAt || null, recordData.lastErrorAt || null,
              message, recordData.latencyMs, JSON.stringify(detail)).run();
        }
      } catch (historyError) {
        // D1 history failures never block paper engines; latest state remains in KV.
        try { await store.put(key, { ...recordData, historyWriteError: String(historyError && historyError.message || historyError).slice(0, 120) }); } catch (e) {}
      }
    } catch (e) { /* telemetry must never block a market engine */ }
  };
  try {
    const result = await run();
    await record(result, null);
    return result;
  } catch (error) {
    await record(null, error);
    throw error;
  }
}`;

const engineTrackerAt = source.indexOf('export default {');
if (engineTrackerAt < 0 || source.indexOf('export default {', engineTrackerAt + 1) >= 0) {
  throw new Error('Expected exactly one Worker export default for engine telemetry.');
}
source = source.slice(0, engineTrackerAt) + replacementEngineTracker + String.fromCharCode(10) + source.slice(engineTrackerAt);

replaceOnce(
  "if (mn % 5 === 4) ctx.waitUntil(__x.tbStep(kvStore(env)).catch(e => console.error('time based', e && e.message)));",
  "if (mn % 5 === 4) { const st = kvStore(env); ctx.waitUntil(trackEngine(st, 'time-based', () => __x.tbStep(st), env).catch(e => console.error('time based', e && e.message))); }",
  'time-based engine health tracking'
);
replaceOnce(
  "if (mn % 5 === 0) ctx.waitUntil(tvpStep(kvStore(env)).catch(e => console.error('strategy lab', e && e.message)));",
  "if (mn % 5 === 0) { const st = kvStore(env); ctx.waitUntil(trackEngine(st, 'strategy-lab', () => tvpStep(st), env).catch(e => console.error('strategy lab', e && e.message))); }",
  'strategy lab engine health tracking'
);
replaceOnce(
  "if (mn % 5 === 3) ctx.waitUntil(__x.dvStep(kvStore(env)).catch(e => console.error('deriv paper', e && e.message)));",
  "if (mn % 5 === 3) { const st = kvStore(env); ctx.waitUntil(trackEngine(st, 'deriv-paper', () => __x.dvStep(st), env).catch(e => console.error('deriv paper', e && e.message))); }",
  'deriv paper engine health tracking'
);
replaceOnce(
  "if (mn % 5 === 1) ctx.waitUntil(__x.boardStep(kvStore(env)).catch(e => console.error('signal board', e && e.message)));",
  "if (mn % 5 === 1) { const st = kvStore(env); ctx.waitUntil(trackEngine(st, 'signal-board', () => __x.boardStep(st), env).catch(e => console.error('signal board', e && e.message))); }",
  'signal board engine health tracking'
);
replaceOnce(
  "if (mn % 5 === 2) ctx.waitUntil(sigAuto(env, kvStore(env)).catch(e => console.error('signal tracker', e && e.message)));",
  "if (mn % 5 === 2) { const st = kvStore(env); ctx.waitUntil(trackEngine(st, 'signal-tracker', () => sigAuto(env, st), env).catch(e => console.error('signal tracker', e && e.message))); }",
  'signal tracker engine health tracking'
);

const oldHealth = `  const J = [['mark', 'Grades open calls on 1h candles', 100], ['bt', 'Backtest (steps)', 100], ['tech', 'Technical call logger', 330], ['bias', 'Bias call logger', 330]], bt = (await c.store.get('btlog.json')) || {};
  return { at: now, feed, jobs: J.map(([id, label, lim]) => { const t = hb[id] || 0, age = t ? Math.round((now - t) / 6e4) : null; return { id, label, at: t || null, ageMin: age, limitMin: lim, state: id === 'bt' && bt.done ? 'done' : !t ? 'never' : age > lim ? 'late' : 'ok' }; }), note: 'A job shows never until it has run once on the live site. Stamps refresh at most hourly to save storage writes.' };`;
const newHealth = `  const J = [['mark', 'Grades open calls on 1h candles', 100], ['bt', 'Backtest (steps)', 100], ['tech', 'Technical call logger', 330], ['bias', 'Bias call logger', 330]], bt = (await c.store.get('btlog.json')) || {};
  const E = [['strategy-lab', 'Strategy lab / ORB5 M5 feed', 20], ['time-based', 'Time-based paper engine', 20], ['signal-board', 'Signal board engine', 20], ['deriv-paper', 'Deriv paper bots', 20], ['signal-tracker', 'Signal outcome tracker', 20]];
  const engineJobs = await Promise.all(E.map(async ([id, label, lim]) => {
    const r = (await c.store.get('engine-health:' + id)) || {}, t = r.lastAttemptAt || 0;
    const age = t ? Math.round((now - t) / 6e4) : null;
    const state = r.state === 'error' ? 'late' : r.state === 'degraded' ? 'degraded' : r.state === 'idle' ? 'idle' : !t ? 'never' : age > lim ? 'late' : 'ok';
    return { id, label: label + (r.state === 'error' ? ' (ERROR)' : r.state === 'degraded' ? ' (DATA GAP)' : ''), at: t || null, ageMin: age, limitMin: lim, state, lastSuccessAt: r.lastSuccessAt || null, error: r.error || null, latencyMs: r.latencyMs || null, detail: r.detail || {} };
  }));
  const jobs = J.map(([id, label, lim]) => { const t = hb[id] || 0, age = t ? Math.round((now - t) / 6e4) : null; return { id, label, at: t || null, ageMin: age, limitMin: lim, state: id === 'bt' && bt.done ? 'done' : !t ? 'never' : age > lim ? 'late' : 'ok' }; }).concat(engineJobs);
  return { at: now, feed, jobs, note: 'Legacy stamps refresh hourly. Core paper-engine heartbeats record success, data gaps and failures at most every 15 minutes to conserve free storage writes.' };`;
replaceOnce(oldHealth, newHealth, 'expose paper-engine health on system status');

source = importLine + '\n' + source;
writeFileSync(workerPath, source, 'utf8');
console.log('Applied strategy-safety patch: completed candles, strict M5 ORB routing, per-engine health telemetry, conservative execution and partial-scale-out safety.');
