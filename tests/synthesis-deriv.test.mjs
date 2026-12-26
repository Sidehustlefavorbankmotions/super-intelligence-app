import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const synthesis = readFileSync(new URL('../synthesis.html', import.meta.url), 'utf8');
const assetSync = readFileSync(new URL('../scripts/sync-worker-assets.mjs', import.meta.url), 'utf8');

test('Synthesis Deriv page includes top signals, scanner and robot centre', () => {
  for (const id of ['topSignals', 'marketScanner', 'strategies', 'robotCentre', 'paperbot', 'published']) {
    assert.ok(synthesis.includes('id="' + id + '"'), 'Missing section: ' + id);
  }
  assert.ok(synthesis.includes('Synthesis Deriv'));
  assert.ok(synthesis.includes('Top signals &amp; incoming setups'));
  assert.ok(synthesis.includes('Robot centre'));
});

test('Synthesis Deriv inline application JavaScript passes Node syntax validation', () => {
  const open = synthesis.lastIndexOf('<script>');
  const close = synthesis.lastIndexOf('</script>');
  assert.ok(open >= 0 && close > open, 'Inline application script should exist');
  const source = synthesis.slice(open + '<script>'.length, close);
  const dir = mkdtempSync(join(tmpdir(), 'synthesis-deriv-'));
  const file = join(dir, 'inline.cjs');
  try {
    writeFileSync(file, source, 'utf8');
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Scanner uses live Deriv public market data and checks contract support', () => {
  assert.ok(synthesis.includes('wss://api.derivws.com/trading/v1/options/ws/public'));
  assert.ok(synthesis.includes('active_symbols'));
  assert.ok(synthesis.includes('ticks_history'));
  assert.ok(synthesis.includes('contracts_for'));
  assert.ok(synthesis.includes('function runMarketScan'));
  assert.ok(synthesis.includes('function scanOneSymbol'));
});

test('Research candidates are clearly labelled as non-executable hypotheses', () => {
  assert.ok(synthesis.includes('Not an executable broker signal'));
  assert.ok(synthesis.includes('walk-forward'));
  assert.ok(synthesis.includes('holdout'));
  assert.ok(synthesis.includes('INITIAL OOS PASS'));
  assert.ok(synthesis.includes('Paper execution only'));
});

test('Synthesis Deriv does not add browser-side account tokens or live order writes', () => {
  assert.ok(!synthesis.includes('DERIV_API_TOKEN'));
  assert.ok(!synthesis.includes('buy:'));
  assert.ok(!synthesis.includes('authorize:'));
});

test('Third-party bot repositories are presented for audit, not automatic installation', () => {
  for (const repo of [
    'dtwijesekara/deriv-alpha-search',
    'leon-pixel/synthetic-indices-bot',
    'Nxxo31/synthetic-trader',
    'iamMashel/OmashelCap',
    'wangkeyu-u/deriv-smart-trading-gateway',
    'vincenxo13-web/deriv-signal-bot'
  ]) assert.ok(synthesis.includes('https://github.com/' + repo));
  assert.ok(synthesis.includes('AUDIT BEFORE INTEGRATION'));
});

test('Random Deriv banner uses the official broker link and does not claim affiliate tracking', () => {
  assert.ok(synthesis.includes('https://deriv.com/'));
  assert.ok(synthesis.includes('not an affiliate-tracked link'));
});

test('Cloudflare asset sync includes the Synthesis page', () => {
  assert.ok(assetSync.includes("['/synthesis.html', 'synthesis.html']"));
});
