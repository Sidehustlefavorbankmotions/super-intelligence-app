import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../option2.html', import.meta.url), 'utf8');
const appHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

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

test('Premium Home 2 hero and telemetry are present without replacing core pages', () => {
  for (const id of ['h2-ai-measurements','h2-chart-studio','h2-strategy-gallery','h2-paperbots']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  for (const feature of ['hero-wall-image','hero-robot-photo','hero-evolution','hero-process','h2-dial-grid']) {
    assert.ok(html.includes(feature), 'Missing premium visual feature: ' + feature);
  }
  assert.match(html, /opacity:\.52/);
  assert.match(html, /AI/);
  assert.match(html, /AGI/);
  assert.match(html, /ASI/);
  for (const id of ['overview','markets','signals','mt5','research','h2-time-based','h2-time-price']) {
    assert.match(html, new RegExp('id="' + id + '"'), 'Original Home 2 section was lost: ' + id);
  }
});

test('Chart studio has candles, drawing tools, overlays and persistent drawing storage', () => {
  for (const token of ['h2-pro-chart','data-h2chart="trend"','data-h2chart="long"','data-h2chart="short"','data-h2chart="level"','data-h2layer="ema"','data-h2layer="fvg"','h2Home2Drawings']) {
    assert.ok(html.includes(token), 'Missing chart capability: ' + token);
  }
});

test('New strategy gallery is separate from Time-vs-Price session strategies', () => {
  const start = html.indexOf('var MODEL=[');
  const end = html.indexOf('var BOTS=[', start);
  assert.ok(start >= 0 && end > start);
  const models = html.slice(start, end);
  for (const name of ['EMA 21 / 50 Pullback Continuation','RSI(2) Snapback','MACD Zero-Line Retest','Bollinger Band Re-entry','VWAP Reclaim','Anchored VWAP','Ichimoku Kijun Retest','ADX + Directional Index','OBV Accumulation','Heikin-Ashi','Keltner Channel','CCI Trend Pullback','Money Flow Index','Elder Impulse']) {
    assert.ok(models.includes(name), 'Missing independent strategy: ' + name);
  }
  assert.doesNotMatch(models, /Silver Bullet|Kill Zone|Asian Range|Opening Range|Power of Three|London Session|New York Session/i);
  assert.match(html, /Rule alignment · not a win probability/);
  assert.match(html, /not verified high-win-rate claims/);
});

test('Paper bots use four-stage replay and display measured analytics', () => {
  for (const token of ['Trend Pullback Bot','RSI(2) Snapback Bot','MACD Continuation Bot','Bollinger Reversion Bot','Kijun Retest Bot','ADX Trend Bot','Volume Flow Bot','High-Conviction Consensus Bot']) {
    assert.ok(html.includes(token), 'Missing paper bot: ' + token);
  }
  for (const metric of ['EQUITY','P/L','WIN RATE','MAX DRAWDOWN','PROFIT FACTOR','realised','floating','h2-bot-grid']) {
    assert.ok(html.includes(metric), 'Missing bot measurement: ' + metric);
  }
  assert.match(html, /four equal target legs at 1R\/2R\/3R\/4R/);
  assert.match(html, /gross of broker spread, commission and slippage/);
});

test('Signal cards reflect only fields present in the shared S28 ledger', () => {
  assert.match(html, /h2-s28-card-grid/);
  assert.match(html, /Not reported by ledger/);
  assert.match(html, /TP1 HIT · STOP TO BREAKEVEN/);
  assert.match(html, /TP2 HIT · STOP ON TP1/);
  assert.match(html, /TP3 HIT · LAST LEG PROTECTED/);
});

test('Home 2 links to existing AGI learning, Q&A, agent, bookshelf and community pages', () => {
  assert.match(html, /id="h2-agi-connect"/);
  assert.match(html, /LEARN → RESEARCH → EXCHANGE/);
  assert.match(html, /function openConnectedPage/);
  assert.match(html, /data-h2route/);
  const targets = [
    ['learn', /VIEWS_\.learn\s*=/],
    ['bookshelf', /V\(\)\.bookshelf\s*=/],
    ['qa', /VIEWS_\.qa\s*=/],
    ['aipage', /VIEWS_\.aipage\s*=/],
    ['terminals', /VIEWS_\.terminals\s*=/],
    ['community', /VIEWS_\.community\s*=/],
    ['instr', /VIEWS_\.instr\s*=/]
  ];
  for (const [id, pattern] of targets) {
    assert.match(html, new RegExp('data-h2route="' + id + '"'));
    assert.match(appHtml, pattern, 'The main app destination is missing: ' + id);
  }
});

test('Trading-floor hero keeps the low-opacity photo and human-robot collaboration layer', () => {
  assert.match(html, /Stock exchange trading floor with traders/);
  assert.match(html, /Human and robot collaboration/);
  assert.match(html, /opacity:\.42/);
  assert.match(html, /opacity:\.58/);
  assert.match(html, /HUMAN × HUMANOID COLLABORATION/);
});

test('Home 2 humanoid agent floor includes eight specialist roles and reusable real-world imagery', () => {
  assert.match(html, /id="h2-agent-command"/);
  assert.match(html, /EIGHT SPECIALIST AGENT ROLES/);
  assert.equal((html.match(/<article class="h2-agent-card" data-ops-agent=/g) || []).length, 8);
  for (const src of [
    'Persona_AI_Humanoid.png',
    'Humanoid_Robot.webp',
    'Humanoid_robot_%28biped%29.png',
    'Romeo_.png',
    'Nao_humanoid_robot.jpg',
    'Humanoid_robot_is_being_programmed.jpg',
    'Human-robot.jpg',
    'robot-2697683_1280.png'
  ]) assert.ok(html.includes(src), 'Missing humanoid image source: ' + src);
  assert.match(html, /class="h2-agent-photo transparent"/);
  assert.match(html, /h2-agent-cutout/);
  assert.match(html, /CC BY-SA 4\.0/);
  assert.match(html, /CC BY-SA 3\.0/);
  assert.match(html, /CC0/);
});

test('AI agent gauges read Home 2 feed, S28 ledger, bots and news without fake performance metrics', () => {
  for (const token of ['window.__h2LastData','window.parent.SI28','h2-bot-grid .h2-bot-card','h2-fnd-eco article','h2-agi-connect [data-h2route]','window.__h2AgentTelemetry','setInterval(tick,5000)']) {
    assert.ok(html.includes(token), 'Missing live measurement source or update: ' + token);
  }
  assert.match(html, /Market freshness/);
  assert.match(html, /Candle coverage/);
  assert.match(html, /Strategy radar/);
  assert.match(html, /Risk protection/);
  assert.match(html, /Macro feed reach/);
  assert.match(html, /Learning connectivity/);
  assert.match(html, /Paper replay desks/);
  assert.match(html, /does not imply autonomous AGI deployment/);
  assert.match(html, /does not amend broker orders/);
});
