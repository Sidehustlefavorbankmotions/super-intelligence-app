import { createHash } from 'node:crypto';
import path from 'node:path';

const RIGHTS_STATUSES = new Set([
  'unknown',
  'private-research-only',
  'permission-confirmed',
  'not-approved'
]);

function toIso(value, label) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError(label + ' must be a valid date');
  return date.toISOString();
}

/**
 * Build a sidecar-ready provenance record for a local historical dataset.
 * Rights status is an operator-supplied record, not a legal opinion or
 * independent verification of a provider's terms.
 */
export function createDataProvenance({
  inputPath,
  inputBuffer,
  parsed,
  format,
  sourceUrl = null,
  acquiredAt = new Date().toISOString(),
  rightsStatus = 'unknown',
  rightsReference = null,
  strategyParameters = {}
}) {
  if (typeof inputPath !== 'string' || !inputPath.trim()) {
    throw new TypeError('inputPath is required');
  }
  if (!(inputBuffer instanceof Uint8Array)) {
    throw new TypeError('inputBuffer must be a Buffer or Uint8Array');
  }
  if (!parsed?.candles || !Array.isArray(parsed.candles.t) ||
      !parsed?.metadata || !parsed?.quality) {
    throw new TypeError('parsed dataset is missing candles, metadata or quality');
  }
  if (typeof format !== 'string' || !format.trim()) {
    throw new TypeError('format is required');
  }
  if (!RIGHTS_STATUSES.has(rightsStatus)) {
    throw new TypeError('rightsStatus must be one of: ' + [...RIGHTS_STATUSES].join(', '));
  }
  if (rightsStatus === 'not-approved') {
    throw new Error('Data use is marked not-approved; refusing to create a backtest record');
  }
  if (rightsStatus === 'permission-confirmed' &&
      (typeof rightsReference !== 'string' || !rightsReference.trim())) {
    throw new TypeError('rightsReference is required when rightsStatus is permission-confirmed');
  }
  if (sourceUrl != null) {
    let parsedUrl;
    try { parsedUrl = new URL(sourceUrl); }
    catch { throw new TypeError('sourceUrl must be a valid HTTP(S) URL'); }
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new TypeError('sourceUrl must use HTTP or HTTPS');
    }
  }
  if (!strategyParameters || typeof strategyParameters !== 'object' ||
      Array.isArray(strategyParameters)) {
    throw new TypeError('strategyParameters must be an object');
  }

  const timestamps = parsed.candles.t.map(Number).filter(Number.isFinite);
  const first = timestamps.length ? Math.min(...timestamps) : null;
  const last = timestamps.length ? Math.max(...timestamps) : null;
  const rightsNote = {
    status: rightsStatus,
    reference: rightsReference || null,
    interpretation: rightsStatus === 'permission-confirmed'
      ? 'Operator-declared permission record; not independently verified by this tool.'
      : rightsStatus === 'private-research-only'
        ? 'Operator-declared private research only; no external or customer-facing use.'
        : 'Permission is unverified; keep data and derived outputs local.'
  };

  return {
    schemaVersion: 1,
    recordedAt: new Date().toISOString(),
    input: {
      fileName: path.basename(inputPath),
      bytes: inputBuffer.byteLength,
      sha256: createHash('sha256').update(inputBuffer).digest('hex')
    },
    dataset: {
      source: parsed.metadata.source || 'unspecified',
      sourceUrl,
      symbol: parsed.metadata.symbol || null,
      format,
      interval: 'M1',
      intervalMs: parsed.metadata.intervalMs || 60_000,
      sourceTimezone: parsed.metadata.timezone || 'unspecified',
      normalizedTimezone: 'UTC',
      sessionTimezone: 'America/New_York',
      priceBasis: parsed.metadata.bidOnly ? 'bid-only' : 'source-defined',
      volumeQuality: parsed.metadata.volumeQuality || 'unknown',
      bars: parsed.candles.t.length,
      firstBarAtUtc: first == null ? null : new Date(first).toISOString(),
      lastBarAtUtc: last == null ? null : new Date(last).toISOString(),
      quality: parsed.quality
    },
    rights: {
      acquiredAt: toIso(acquiredAt, 'acquiredAt'),
      ...rightsNote,
      externalDistribution: 'not-authorized-by-this-tool'
    },
    reproducibility: {
      nodeVersion: process.version,
      strategy: 'new-york-opening-range-breakout',
      parameters: strategyParameters
    }
  };
}
