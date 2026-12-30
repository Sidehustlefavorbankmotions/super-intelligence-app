import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

const html = await readFile(new URL('../option2.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map((match) => match[1])
  .filter((source) => source.trim());

test('Home 2 inline JavaScript parses', () => {
  assert.ok(scripts.length >= 3, 'expected the Home 2 page scripts to be present');
  scripts.forEach((source, index) => {
    assert.doesNotThrow(
      () => new Script(source, { filename: `option2.html:inline-${index + 1}` }),
      `inline script ${index + 1} should parse`,
    );
  });
});

test('Home 2 market controls request supported external candle intervals', () => {
  assert.match(html, /id="symbol"/);
  assert.match(html, /id="mainTf"/);
  assert.match(html, /id="refreshMarket"/);
  assert.match(html, /\/api\/x\?a=candles&sym=/);
  assert.match(html, /raw\.delayed!==true/);
  assert.match(html, /no synthetic fallback is shown/);
});

test('Home 2 labels candle source and last completed candle', () => {
  assert.match(html, /EXTERNAL DELAYED MARKET DATA/i);
  assert.match(html, /latest candle/i);
  assert.match(html, /last bar /);
  assert.match(html, /DELAYED MARKET DATA CONNECTED/);
});

test('Home 2 does not convert a missing signal direction into BUY', () => {
  assert.ok(html.includes("['buy','sell'].indexOf(String(x.dir||'').toLowerCase())>=0"));
  assert.match(html, /No verified BUY \/ SELL signal is published/);
});

test('Home 2 treats a missing win rate as unavailable, not zero percent', () => {
  assert.match(html, /metric=function\(v\)/);
  assert.match(html, /rate=metric\(a\.rate\)/);
  assert.match(html, /R=closed>0\?metric\(a\.R\):null/);
});

test('Home 2 has the Singularity Earth hero and honest TP / volume instrumentation', () => {
  assert.match(html, /SUPER INTELLIGENCE <em>SINGULARITY<\/em>/);
  assert.match(html, /ISS070-E-1178z_lrg\.JPG/);
  assert.match(html, /id="tp-target-dial"/);
  assert.match(html, /TP1/);
  assert.match(html, /TP4/);
  assert.match(html, /Volume feed not connected/);
  assert.match(html, /No model-confidence score is shown unless a connected model/);
});
