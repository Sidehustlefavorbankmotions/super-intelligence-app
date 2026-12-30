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
import { createDataProvenance } from './data-manifest.mjs';

function arg(name, fallback = null) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
function usage() {
  console.log(`Usage:
  node research/run-orb-backtest.mjs --input ./EURUSD.csv --format histdata-generic --symbol EURUSD
  node research/run-orb-backtest.mjs --input ./BTCUSDT-1m.csv --format binance-kline --symbol BTCUSDT --out ./orb-report.json

Formats: histdata-generic | histdata-ninja | binance-kline
Options: --cost-r 0.03 --execution four-equal|tp4-half-trail --max-hold 180
         --rights-status unknown|private-research-only|permission-confirmed|not-approved
         --rights-reference "licence or permission record" --source-url https://...
         --acquired-at 2026-12-30T00:00:00Z --out report.json
The input must be one-minute candles. Keep raw data and reports outside Git.
Rights status is an operator-supplied record, not legal verification.`);
}
const input = arg('input');
if (!input || process.argv.includes('--help')) { usage(); process.exit(input ? 0 : 2); }
const format = arg('format', 'histdata-generic');
const symbol = arg('symbol');
const inputBuffer = readFileSync(input);
const text = inputBuffer.toString('utf8');
let parsed;
if (format === 'histdata-generic') parsed = parseHistDataGenericCsv(text, { symbol });
else if (format === 'histdata-ninja') parsed = parseHistDataNinjaCsv(text, { symbol });
else if (format === 'binance-kline') parsed = parseBinanceKlineCsv(text, { symbol });
else throw new Error('Unknown --format: ' + format);

if (!parsed.candles.t.length) throw new Error('No valid M1 candles were parsed; refusing to run an empty backtest.');
const executionPlan = arg('execution', 'four-equal');
const roundTripCostR = Number(arg('cost-r', '0'));
const maxHoldingMinutes = Number(arg('max-hold', '180'));
const rightsStatus = arg('rights-status', 'unknown');
const rightsReference = arg('rights-reference');
const interval = parsed.metadata.intervalMs || 60_000;
const quality = candleQualityReport(parsed.candles, { expectedIntervalMs: interval });
const provenance = createDataProvenance({
  inputPath: input,
  inputBuffer,
  parsed,
  format,
  sourceUrl: arg('source-url'),
  acquiredAt: arg('acquired-at', new Date().toISOString()),
  rightsStatus,
  rightsReference,
  strategyParameters: {
    rangeMinutes: [5, 15, 30],
    executionPlan,
    roundTripCostR,
    maxHoldingMinutes
  }
});
const report = buildOpeningRangeResearchReport(parsed.candles, {
  executionPlan,
  roundTripCostR,
  maxHoldingMinutes
});
const rightsWarning = rightsStatus === 'permission-confirmed'
  ? 'Permission is operator-declared and has not been independently verified by this tool.'
  : rightsStatus === 'private-research-only'
    ? 'Private research only: do not distribute data or customer-facing derived outputs.'
    : 'Data-use permission is unverified: keep this report local and do not display or redistribute it.';
const output = {
  provenance,
  source: parsed.metadata,
  quality: parsed.quality,
  openingRange: report,
  warnings: [
    parsed.metadata.bidOnly ? 'Bid-only bars: no ask-side spread reconstruction.' : null,
    rightsWarning,
    'No broker spread, commission, financing, swap or slippage is included unless represented by --cost-r.'
  ].filter(Boolean)
};
const outPath = arg('out');
if (outPath) {
  writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log('Wrote research report: ' + path.resolve(outPath));
}
console.log(JSON.stringify({
  provenance: {
    fileName: provenance.input.fileName,
    sha256: provenance.input.sha256,
    bytes: provenance.input.bytes,
    rightsStatus: provenance.rights.status
  },
  source: output.source,
  quality: output.quality,
  variants: report.variants.map(v => ({
    rangeMinutes: v.rangeMinutes, all: v.all,
    train: v.train, validation: v.validation, outOfSample: v.outOfSample,
    splitBoundaries: v.splitBoundaries
  })),
  warnings: output.warnings
}, null, 2));
