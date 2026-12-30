#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  parseHistDataGenericCsv,
  parseHistDataNinjaCsv,
  parseBinanceKlineCsv,
  candleQualityReport
} from './historical-data.mjs';
import { buildOpeningRangeResearchReport } from './opening-range-backtest.mjs';

function arg(name, fallback = null) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
function usage() {
  console.log(`Usage:
  node research/run-orb-backtest.mjs --input ./EURUSD.csv --format histdata-generic --symbol EURUSD
  node research/run-orb-backtest.mjs --input ./BTCUSDT-1m.csv --format binance-kline --symbol BTCUSDT --out ./orb-report.json

Formats: histdata-generic | histdata-ninja | binance-kline
Options: --cost-r 0.03 --execution four-equal|tp4-half-trail --max-hold 180 --out report.json
The input must be one-minute candles. Keep raw data outside Git.`);
}
const input = arg('input');
if (!input || process.argv.includes('--help')) { usage(); process.exit(input ? 0 : 2); }
const format = arg('format', 'histdata-generic');
const symbol = arg('symbol');
const text = readFileSync(input, 'utf8');
let parsed;
if (format === 'histdata-generic') parsed = parseHistDataGenericCsv(text, { symbol });
else if (format === 'histdata-ninja') parsed = parseHistDataNinjaCsv(text, { symbol });
else if (format === 'binance-kline') parsed = parseBinanceKlineCsv(text, { symbol });
else throw new Error('Unknown --format: ' + format);
const interval = parsed.metadata.intervalMs || 60_000;
const quality = candleQualityReport(parsed.candles, { expectedIntervalMs: interval });
const report = buildOpeningRangeResearchReport(parsed.candles, {
  executionPlan: arg('execution', 'four-equal'),
  roundTripCostR: Number(arg('cost-r', '0')),
  maxHoldingMinutes: Number(arg('max-hold', '180'))
});
const output = {
  source: parsed.metadata,
  quality: parsed.quality,
  openingRange: report,
  warnings: [
    parsed.metadata.bidOnly ? 'Bid-only bars: no ask-side spread reconstruction.' : null,
    'This is a local research output; review data rights before any external use.',
    'No broker spread, commission, financing, swap or slippage is included unless represented by --cost-r.'
  ].filter(Boolean)
};
const outPath = arg('out');
if (outPath) {
  writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log('Wrote research report: ' + path.resolve(outPath));
}
console.log(JSON.stringify({
  source: output.source,
  quality: output.quality,
  variants: report.variants.map(v => ({
    rangeMinutes: v.rangeMinutes, all: v.all,
    train: v.train, validation: v.validation, outOfSample: v.outOfSample,
    splitBoundaries: v.splitBoundaries
  })),
  warnings: output.warnings
}, null, 2));
