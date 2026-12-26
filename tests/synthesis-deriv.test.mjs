import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';

const synthesis = readFileSync(new URL('../synthesis.html', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');
const scripts = [...synthesis.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)].map((m) => m[1]);

function embeddedAsset(source, route) {
  const marker = 'const ASSETS =';
  const markerAt = source.indexOf(marker);
  const start = source.indexOf('{', markerAt + marker.length);
  assert.ok(markerAt >= 0 && start >= 0, 'Worker ASSETS object should exist');
  let depth = 0;
  let quoted = false;
  let escaped = false;
  let end = -1;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\\\') escaped = true;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}' && --depth === 0) { end = i; break; }
  }
  assert.ok(end > start, 'Worker ASSETS JSON should be complete');
  const assets = JSON.parse(source.slice(start, end + 1));
  return assets[route] && assets[route][1];
}

test('Synthesis Deriv page includes the requested research and robot sections', () => {
  for (const id of ['topSignals', 'marketScanner', 'strategies', 'robotCentre', 'paperbot', 'published']) {
    assert.match(synthesis, new RegExp('id="' + id + '"'));
  }
  assert.match(synthesis, /Synthesis Deriv/);
  assert.match(synthesis, /Top signals &amp; incoming setups/);
  assert.match(synthesis, /Robot centre/);
});

test('Synthesis Deriv browser JavaScript parses successfully', () => {
  assert.ok(scripts.length > 0, 'An inline application script should exist');
  for (const source of scripts) new Script(source);
});

test('Scanner uses live Deriv public data and checks contract availability', () => {
  assert.match(synthesis, /wss:\\/\\/api\\.derivws\\.com\\/trading\\/v1\\/options\\/ws\\/public/);
  assert.match(synthesis, /active_symbols/);
  assert.match(synthesis, /ticks_history/);
  assert.match(synthesis, /contracts_for/);
  assert.match(synthesis, /function runMarketScan/);
});

test('No live order execution or browser-side Deriv token is introduced', () => {
  assert.doesNotMatch(synthesis, /DERIV_API_TOKEN/);
  assert.doesNotMatch(synthesis, /request\\(\\s*\\{\\s*buy\\s*:/);
  assert.match(synthesis, /Paper execution only/);
  assert.match(synthesis, /Not an executable broker signal/);
});

test('Exploratory strategy results are not labelled verified', () => {
  assert.match(synthesis, /INITIAL OOS PASS/);
  assert.match(synthesis, /not full validation/i);
  assert.match(synthesis, /out-of-sample screen/i);
  assert.match(synthesis, /walk-forward/i);
  assert.match(synthesis, /holdout/i);
});

test('Open-source bot references are clearly audit-before-integration', () => {
  for (const repo of [
    'dtwijesekara/deriv-alpha-search',
    'leon-pixel/synthetic-indices-bot',
    'Nxxo31/synthetic-trader',
    'iamMashel/OmashelCap',
    'wangkeyu-u/deriv-smart-trading-gateway',
    'vincenxo13-web/deriv-signal-bot'
  ]) assert.ok(synthesis.includes('https://github.com/' + repo));
  assert.match(synthesis, /AUDIT BEFORE INTEGRATION/);
});

test('Deriv broker banner uses the official link and does not fabricate affiliate tracking', () => {
  assert.match(synthesis, /href="https:\\/\\/deriv\\.com\\/"/);
  assert.match(synthesis, /not an affiliate-tracked link/);
});

test('Worker asset sync embeds the exact updated Synthesis Deriv page', () => {
  assert.equal(embeddedAsset(worker, '/synthesis.html'), synthesis);
});
