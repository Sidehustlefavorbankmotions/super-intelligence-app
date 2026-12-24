import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');

test('ICT catalogue contains exactly 28 numbered models', () => {
  const ids = [...html.matchAll(/\['I(\d{2})',/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, 28);
  assert.deepEqual([...new Set(ids)].sort(), Array.from({ length: 28 }, (_, i) => String(i + 1).padStart(2, '0')));
});

test('server ICT registry contains all 28 strategy codes', () => {
  const start = worker.indexOf('const ICT_SG = {');
  const end = worker.indexOf('\n};\nObject.assign(TVP_SG, ICT_SG);', start);
  assert.ok(start >= 0 && end > start, 'ICT_SG registry must exist');
  const codes = [...worker.slice(start, end).matchAll(/^\s+(ict_[a-z0-9]+):/gm)].map(m => m[1]);
  assert.equal(new Set(codes).size, 28);
});

test('component models are monitored as confluence, never standalone trades', () => {
  assert.match(worker, /function ictComponentScan\(D, sg\)/);
  assert.match(worker, /if \(ICT_COMPONENTS\.has\(sg\)\) return ictComponentScan\(D, sg\)/);
  assert.match(worker, /if \(ICT_COMPONENTS\.has\(sg\)\) \{ st\.components/);
  assert.match(worker, /if \(ICT_CALENDAR_REQUIRED\.has\(sg\)\) return \[\]/);
});

test('all eight default instruments are first in the scan rotation', () => {
  assert.ok(worker.includes("TVP_SYM = ['NAS100', 'US500', 'XAUUSD', 'XAGUSD', 'EURUSD', 'GBPUSD', 'BTC', 'USD'"));
  assert.match(worker, /const TECH_Y = \{[^}]*USD: \['DX-Y\.NYB'\]/s);
});

test('scanner covers expanded market universe in parallel batches', () => {
  assert.match(worker, /now = Date\.now\(\), N = 5/);
  assert.match(worker, /Promise\.all\(syms\.map\(async sym =>/);
  assert.match(worker, /strategyCount: Object\.keys\(TVP_SG\)\.length, ictModelCount: Object\.keys\(ICT_SG\)\.length/);
});

test('partial target hits do not mark still-running paper trades as closed winners', () => {
  assert.match(worker, /if \(!done\) \{ sig\.out = -1; sig\.status = 'running'; \} sig\.hn = hn; sig\.stopHit = stopHit; sig\.running = !done;/);
});

test('ICT chart selector maps all 28 models', () => {
  const match = html.match(/ICTI=\{([^}]+)\}/);
  assert.ok(match, 'ICT chart mapping must exist');
  const ids = [...match[1].matchAll(/I(\d{2}):/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, 28);
});

test('ICT page embeds the Time-Based four-leg signal cards', () => {
  assert.match(html, /id="ictTimeCards147"/);
  assert.match(html, /fetch\('\/api\/x\?a=tbsignals'/);
  assert.match(html, /TP1 · PART 1/);
  assert.match(html, /TP2 · PART 2 \(2R\)/);
  assert.match(html, /TRAIL 15 PIPS/);
  assert.match(html, /TRAIL 20 PIPS/);
  assert.match(html, /Open paper robots dashboard/);
});

test('time-window card feed is labelled delayed paper data', () => {
  assert.match(html, /These are paper-tracked signals, not broker orders/);
  assert.match(html, /DELAYED PAPER DATA/);
});

test('ICT component scans are returned as chart overlays and never as signal entries', () => {
  assert.match(worker, /st\.components\[sym\]\[sg\] = \{ scannedAt: now, marks: found\.slice\(0, 5\) \}/);
  assert.match(worker, /components: componentMarks, componentOnly: ICT_COMPONENTS\.has\(sg\)/);
  assert.match(html, /ST\.components=D&&Array\.isArray\(D\.components\)\?D\.components:\[\]/);
  assert.match(html, /Component \/ confluence overlays from the server/);
  assert.match(html, /CONFLUENCE MONITOR · NO STANDALONE SIGNAL/);
});

test('previous-week liquidity and opposing-liquidity targets are calculated', () => {
  assert.match(worker, /const prevWeekLevels = k =>/);
  assert.match(worker, /previous NY week high/);
  assert.match(worker, /previous NY week low/);
  assert.match(worker, /const targetPools = levels\.filter/);
  assert.match(worker, /targetR = \[\], poolRs/);
  assert.match(worker, /targetMethod: targetPools\.length \? 'opposing liquidity with R fallback'/);
  assert.match(worker, /sig\.targetR = targetR/);
  assert.match(worker, /const lockedR = hn >= 2 \? targetR\[1\] : hn >= 1 \? 0 : -1/);
  assert.match(html, /TP1–TP4 use/);
});

test('New York daily and weekly keys sort chronologically', () => {
  assert.match(worker, /String\(p\.month\)\.padStart\(2, '0'\)/);
  assert.match(worker, /String\(p\.day\)\.padStart\(2, '0'\)/);
  assert.match(worker, /const weekKey = d =>/);
  assert.match(worker, /String\(x\.getUTCMonth\(\) \+ 1\)\.padStart\(2, '0'\)/);
  assert.match(worker, /String\(x\.getUTCDate\(\)\)\.padStart\(2, '0'\)/);
});

test('NDOG/NWOG weekly gap is tied to the NY week boundary, not dataset start', () => {
  assert.match(worker, /if \(wk && k === weekKey\(z\.day\) && wkLevels\.length\)/);
});

test('ICT time cards link to the existing Home 2 Time-Based desk and paper robots', () => {
  assert.match(html, /window\.location\.href='\/option2\.html#time-strategies'/);
  assert.match(html, /if\(tab==='bots'&&typeof S!=='undefined'\)\{S\.tab='bots'/);
});
