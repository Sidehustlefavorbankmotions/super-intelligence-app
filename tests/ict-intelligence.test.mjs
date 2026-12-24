import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');

test('ICT registry contains all 28 numbered models', () => {
  const ids = [...html.matchAll(/\['I(\d{2})',/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, 28);
  assert.deepEqual([...new Set(ids)].sort(), Array.from({length: 28}, (_, i) => String(i + 1).padStart(2, '0')));
});

test('server ICT strategy registry contains 28 distinct scan codes', () => {
  const start = worker.indexOf('const ICT_SG = {');
  const end = worker.indexOf('\n};\nObject.assign(TVP_SG, ICT_SG);', start);
  assert.ok(start >= 0 && end > start, 'ICT_SG registry must exist');
  const codes = [...worker.slice(start, end).matchAll(/^\s+(ict_[a-z]+):/gm)].map(m => m[1]);
  assert.equal(new Set(codes).size, 28);
});

test('component models are scanned as confluence and never published as standalone trades', () => {
  assert.match(worker, /function ictComponentScan\(D, sg\)/);
  assert.match(worker, /if \(ICT_COMPONENTS\.has\(sg\)\) return ictComponentScan\(D, sg\)/);
  assert.match(worker, /if \(ICT_COMPONENTS\.has\(sg\)\) \{ st\.components/);
  assert.match(worker, /if \(ICT_COMPONENTS\.has\(sg\) \|\| ICT_CALENDAR_REQUIRED\.has\(sg\)\) return \[\]/);
});

test('all eight requested default instruments are first in the scan rotation', () => {
  const expected = "TVP_SYM = ['NAS100', 'US500', 'XAUUSD', 'XAGUSD', 'EURUSD', 'GBPUSD', 'BTC', 'USD'";
  assert.ok(worker.includes(expected), 'NAS100, US500, Gold, Silver, EURUSD, GBPUSD, BTC and DXY must scan first');
  assert.match(worker, /const TECH_Y = \{[^}]*USD: \['DX-Y\.NYB'\]/s);
});

test('scanner covers the expanded universe in parallel batches', () => {
  assert.match(worker, /now = Date\.now\(\), N = 5/);
  assert.match(worker, /Promise\.all\(syms\.map\(async sym =>/);
  assert.match(worker, /strategyCount: Object\.keys\(TVP_SG\)\.length, ictModelCount: Object\.keys\(ICT_SG\)\.length/);
});

test('partial target hits do not mark a still-running paper signal as closed', () => {
  assert.match(worker, /if \(!done\) \{ sig\.out = -1; sig\.status = 'running'; \} sig\.hn = hn; sig\.stopHit = stopHit; sig\.running = !done;/);
});

test('ICT chart selector maps all 28 model IDs to their server scanner or component monitor', () => {
  const m = html.match(/ICTI=\{([^}]+)\}/);
  assert.ok(m, 'ICTI chart mapping must exist');
  const ids = [...m[1].matchAll(/I(\d{2}):/g)].map(x => x[1]);
  assert.equal(new Set(ids).size, 28);
});

test('ICT page includes the time-based four-leg management cards', () => {
  assert.match(html, /id="ictTimeCards147"/);
  assert.match(html, /fetch\('\/api\/x\?a=tbsignals'/);
  assert.match(html, /TP1 · PART 1/);
  assert.match(html, /TP2 · PART 2 \(2R\)/);
  assert.match(html, /TRAIL 15 PIPS/);
  assert.match(html, /TRAIL 20 PIPS/);
  assert.match(html, /Open paper robots dashboard/);
});

test('time-based cards use paper tracking labels, not actual broker execution claims', () => {
  assert.match(html, /These are paper-tracked signals, not broker orders/);
  assert.match(html, /DELAYED PAPER DATA/);
});
