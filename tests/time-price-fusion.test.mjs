import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const home2 = readFileSync(new URL('../option2.html', import.meta.url), 'utf8');
const marker = '/* Time x Price Fusion Centre:';
const start = html.indexOf(marker);
const end = html.lastIndexOf('</script>');
assert.ok(start >= 0 && end > start, 'Fusion module and closing script tag should exist');
const scriptStart = html.lastIndexOf('<script>', start);
const moduleSource = html.slice(scriptStart + '<script>'.length, end);

test('Time x Price Fusion is an additive member and guest page', () => {
  assert.ok(moduleSource.includes('V.timepricefusion=page'));
  assert.ok(moduleSource.includes("nav[1].push(['timepricefusion','Time × Price Fusion'])"));
  assert.ok(moduleSource.includes("data-v=\"timepricefusion\""));
  assert.ok(moduleSource.includes('tf-home-highlight'));
  assert.ok(html.includes('id="tf-fusion"'));
});

test('Home 2 links directly to Fusion and the guest/member deep link selects the new page', () => {
  assert.ok(home2.includes('href="/?open=timepricefusion"'));
  assert.ok(home2.includes('Open Time × Price Fusion'));
  assert.ok(moduleSource.includes("new URLSearchParams(location.search).get('open')"));
  assert.ok(moduleSource.includes("S.tab='timepricefusion'"));
  assert.ok(moduleSource.includes("S.tryKey='timepricefusion'"));
});

test('Fusion connects all existing strategy registries and the Time-Based signal engine', () => {
  assert.ok(moduleSource.includes('window.__tvp143'));
  assert.ok(moduleSource.includes('window.__ict145'));
  assert.ok(moduleSource.includes('window.SI28'));
  assert.ok(moduleSource.includes("a=tbsignals"));
  assert.ok(moduleSource.includes('state.tb=r[6]||state.tb'));
  assert.ok(moduleSource.includes('stats.byWindow'));
  assert.ok(moduleSource.includes('stats.bySymbol'));
  assert.ok(moduleSource.includes("a=tvstats&fam=tvp"));
  assert.ok(moduleSource.includes("a=tvstats&fam=ict"));
  assert.ok(moduleSource.includes('Time-Based Bots'));
});

test('Historical strategy ranking requires samples and positive expectancy', () => {
  assert.ok(moduleSource.includes('if(n<30)'));
  assert.ok(moduleSource.includes('avg<=0||R<=0'));
  assert.ok(moduleSource.includes('STRONGER HISTORICAL CANDIDATE'));
  assert.ok(moduleSource.includes('INSUFFICIENT SAMPLE'));
  assert.ok(moduleSource.includes('NO PER-STRATEGY LEDGER'));
  assert.ok(moduleSource.includes("'01':'tv_01'"));
  assert.ok(moduleSource.includes('I02:\'ict_eq\''));
});

test('Custom strategy workshop has a chronological holdout test and deterministic paper watchers', () => {
  assert.ok(moduleSource.includes('function backtestCustom'));
  assert.ok(moduleSource.includes('Math.floor(a.length*0.7)'));
  assert.ok(moduleSource.includes('function scanWatcher'));
  assert.ok(moduleSource.includes('function saveCustom'));
  assert.ok(moduleSource.includes('Start paper watcher'));
  assert.ok(moduleSource.includes('stop is assumed first'));
});

test('Strategy chat covers Time-Based, ICT, Time-vs-Price and Technical AI models', () => {
  assert.ok(moduleSource.includes('function chatOptions'));
  assert.ok(moduleSource.includes("value=\"tb|"));
  assert.ok(moduleSource.includes('function strategyByValue'));
  assert.ok(moduleSource.includes('function answerChat'));
  assert.ok(moduleSource.includes('deterministic strategy explainer'));
});

test('Open-source research references are identified by repository URL', () => {
  for (const repo of [
    'frankabingale1111/smc-backtest',
    'lordinek/quant-lab',
    'xgboosted/pandas-ta-classic',
    'QuantConnect/Lean',
    'dtwijesekara/deriv-alpha-search'
  ]) assert.ok(moduleSource.includes('https://github.com/' + repo));
});

test('Fusion module does not add broker credentials or live order calls', () => {
  assert.ok(!moduleSource.includes('DERIV_API_TOKEN'));
  assert.ok(!moduleSource.includes('authorize:'));
  assert.ok(!moduleSource.includes('buy:'));
  assert.ok(moduleSource.includes('No live execution or broker orders'));
});

test('Fusion browser JavaScript passes Node syntax validation', () => {
  const dir = mkdtempSync(join(tmpdir(), 'si-fusion-'));
  const file = join(dir, 'fusion.cjs');
  try {
    writeFileSync(file, moduleSource, 'utf8');
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
