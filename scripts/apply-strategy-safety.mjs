import { readFileSync, writeFileSync } from 'node:fs';

const workerPath = new URL('../cf/worker-with-site.js', import.meta.url);
const importLine = "import { advanceFourLegBar, filterCompletedCandles, findPreviousAvailableSession } from './strategy-validation-core.mjs';";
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
    'advanceFourLegBar({'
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
  "Object.assign(ex, { status: s.status, hn: s.hn, hits: s.hits, r: s.r, closedAt: s.closedAt || 0, running: s.running, stopHit: s.stopHit });",
  "Object.assign(ex, { status: s.status, hn: s.hn, hits: s.hits, r: s.r, closedAt: s.closedAt || 0, running: s.running, stopHit: s.stopHit, ambiguous: !!s.ambiguous });",
  'ambiguous status persistence'
);
replaceOnce(
  "stopHit: s.stopHit, r: s.r, openedAt: s.t,",
  "stopHit: s.stopHit, ambiguous: !!s.ambiguous, r: s.r, openedAt: s.t,",
  'new-signal ambiguity persistence'
);

source = importLine + '\n' + source;
writeFileSync(workerPath, source, 'utf8');
console.log('Applied strategy-safety patch: completed candles, session look-ahead, prior-session lookup and conservative four-leg intrabar execution.');
