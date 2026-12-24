import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../option2.html', import.meta.url), 'utf8');

test('Home 2 retains its original core pages while adding the two strategy copies', () => {
  for (const id of ['overview','markets','signals','mt5','research','h2-time-based','h2-time-price','h2-learning','h2-fundamentals']) {
    assert.match(html, new RegExp('id="' + id + '"'), 'Missing page section: ' + id);
  }
});

test('Time-Based copy is DST-aware and displays shared Home 2 candle data', () => {
  assert.ok(html.includes('America/New_York'));
  assert.match(html, /h2-tb-windows/);
  assert.match(html, /h2-tb-chart/);
  assert.match(html, /0\.5 × ATR/);
  assert.match(html, /Home 2 S28 ledger/);
});

test('Time vs Price copy retains 28 research definitions and maps them to S28', () => {
  assert.match(html, /Time vs Price Strategy Lab/);
  assert.match(html, /const FALLBACK=\[/);
  assert.match(html, /H2_PRICE_MAP/);
  assert.match(html, /__tvp143/);
  assert.match(html, /h2-tvp-chart/);
  assert.match(html, /12 algorithm keys/);
});

test('Both Home 2 duplicates share the S28 ledger, not legacy signal histories', () => {
  assert.match(html, /\/api\/x\?a=s28/);
  const runtimeAt = html.indexOf('const H2_GROUPS=');
  const runtimeEnd = html.indexOf('</script>', runtimeAt);
  const runtime = html.slice(runtimeAt, runtimeEnd);
  assert.doesNotMatch(runtime, /\/api\/x\?a=tbsignals/);
  assert.doesNotMatch(runtime, /\/api\/x\?a=tvps/);
  assert.doesNotMatch(runtime, /\/api\/x\?a=tvstats/);
});

test('Fundamentals, market-moving calendar, and news services are wired', () => {
  assert.match(html, /\/api\/x\?a=fundsig/);
  assert.match(html, /\/api\/x\?a=mktnews/);
  assert.match(html, /\/api\/x\?a=newsx&t=eco/);
  assert.match(html, /\/api\/x\?a=newsx&t=mkt/);
});

test('All inline Home 2 JavaScript blocks parse', () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(source => source.trim());
  assert.ok(scripts.length > 0);
  scripts.forEach((source, index) => {
    assert.doesNotThrow(() => new vm.Script(source), 'Inline script ' + index + ' must parse');
  });
});
