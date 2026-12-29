import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const synthesis = readFileSync(new URL('../synthesis.html', import.meta.url), 'utf8');
const assetSync = readFileSync(new URL('../scripts/sync-worker-assets.mjs', import.meta.url), 'utf8');
const signalsBots = readFileSync(new URL('../signals-bots.html', import.meta.url), 'utf8');
const signalsArt = readFileSync(new URL('../signals-bots-illustrations.svg', import.meta.url), 'utf8');
const signalsAiArt = readFileSync(new URL('../signals-bots-ai-art.webp', import.meta.url), 'base64');
const serviceWorker = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
function embeddedHomepage(source, path = '/index.html') {
  const marker = 'const ASSETS =';
  const markerAt = source.indexOf(marker);
  const start = source.indexOf('{', markerAt + marker.length);
  assert.ok(markerAt >= 0 && start >= 0, 'Worker ASSETS object should exist');
  let depth = 0, quoted = false, escaped = false, end = -1;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}' && --depth === 0) { end = i; break; }
  }
  assert.ok(end > start, 'Worker ASSETS object should be complete');
  const assets = JSON.parse(source.slice(start, end + 1));
  return assets[path] && assets[path][1];
}


test('Card/EFT checkout is created through Paystack', () => {
  assert.match(worker, /api\.paystack\.co\/transaction\/initialize/);
  assert.match(worker, /authorization_url/);
  assert.match(worker, /PAYSTACK_SECRET_KEY/);
});

test('Paystack webhook verifies signature and transaction details', () => {
  assert.match(worker, /async function paystackIpn/);
  assert.match(worker, /Invalid payment notification signature/);
  assert.match(worker, /transaction\/verify/);
  assert.match(worker, /d\.status !== 'success'/);
});

test('NOWPayments IPN requires a valid HMAC signature', () => {
  assert.match(worker, /async function tokIpn/);
  assert.match(worker, /NOWPayments IPN secret is not configured/);
  assert.match(worker, /Invalid payment notification signature/);
});

test('NEW coupon is 50 percent and limited to ten uses', () => {
  assert.match(worker, /bind\('NEW',50,10,0,1,0,0/);
  assert.match(worker, /uses<max_uses/);
  assert.match(worker, /async function reserveCoupon/);
});

test('signup rewards are recorded once in both ledgers', () => {
  assert.match(worker, /async function grantSignupRewards/);
  assert.match(worker, /signupBonusGranted/);
  assert.match(worker, /amount = 1111\.11, unlockAt = now \+ 365 \* 864e5/);
  assert.match(worker, /kind: 'signup_bonus_locked'/);
  assert.match(worker, /u\.gen = \{ total: amt, mined: 0/);
  assert.match(worker, /signupBonusGranted/);
});

test('points staking is balance-checked and persisted', () => {
  assert.match(worker, /if \(a === 'stake' \|\| a === 'unstake'\)/);
  assert.match(worker, /Not enough available points/);
  assert.match(worker, /You cannot unstake more points than you have staked/);
  assert.match(worker, /await saveWal\(c, w\)/);
});

test('public staking totals come from server ledgers, with no invented points yield', () => {
  assert.match(worker, /source: 'server-wallet-ledger'/);
  assert.match(worker, /stakingSource: 'server-ledger'/);
  assert.match(worker, /No points staking yield is configured/);
});

test('payment receipts and signup welcome emails are sent by the mail service', () => {
  assert.match(worker, /Payment receipt — Super Intelligence/);
  assert.match(worker, /Welcome to Super Intelligence/);
  assert.match(worker, /mailSend\(env, fetch, email/);
});

test('admin broadcasts support Brevo as well as Resend', () => {
  assert.ok(worker.includes('https://api.brevo.com/v3/smtp/email'));
  assert.ok(worker.includes("provider === 'brevo'"));
  assert.ok(worker.includes('broadcastReady: !!((env.BREVO_API_KEY'));
});

test('community points staking does not advertise a fabricated yield', () => {
  assert.ok(worker.includes('perDay: 0, projected: false, yieldRate: 0'));
  assert.ok(worker.includes('No points staking yield is configured'));
});

test('public staking dashboard renders live gauges from server ledgers', () => {
  assert.match(html, /xapi\('points_pub'\)/);
  assert.match(html, /xapi\('tok'\)/);
  assert.match(html, /xapi\('comm'\)/);
  assert.match(html, /gaugeCard\('si-points'/);
  assert.match(html, /gaugeCard\('si-token'/);
  assert.match(html, /gaugeCard\('si-accrued'/);
  assert.match(html, /id\+'-needle'/);
  assert.match(html, /No points yield is assumed or estimated/);
});

test('Cloudflare Worker embeds the current homepage byte-for-byte', () => {
  assert.equal(embeddedHomepage(worker), html);
});


test('mining and minting rewards settle into separate server wallets', () => {
  assert.match(worker, /mineWallet: Math\.max\(0, Number\(w\.mineWallet\)/);
  assert.match(worker, /mintWallet: Number\(u\.mintWallet\) \|\| 0/);
  assert.match(worker, /w\.mineWallet = pointRound\(\(Number\(w\.mineWallet\) \|\| 0\) \+ reward\)/);
  assert.match(worker, /u\.mintWallet = pointRound\(\(Number\(u\.mintWallet\) \|\| 0\) \+ reward\)/);
  assert.match(worker, /if \(a === 'minemove'\)/);
});

test('hashpower boosts use NOWPayments verification and the requested internal token reference', () => {
  assert.match(worker, /SIT_BOOST_PRICE_USD = 0\.01/);
  assert.match(worker, /if \(a === 'hpboost'\)/);
  assert.match(worker, /api\.nowpayments\.io\/v1\/invoice/);
  assert.match(worker, /const approval = await __x\.approveBoost/);
  assert.match(worker, /boostOrder\.status === 'awaiting'/);
  assert.match(worker, /payment_status/);
  assert.match(worker, /order\.status = 'approved'/);
});

test('hashpower decay and admin multiplier are enforced server-side', () => {
  assert.match(worker, /inactivityDays/);
  assert.match(worker, /Math\.max\(0, 1 - inactiveDays \/ 30\)/);
  assert.match(worker, /m && m\.admin \? 3 : 1/);
  assert.match(worker, /async function mineTick/);
  assert.match(worker, /__x\.mineTick\(env\)/);
});

test('public mined and minted figures are settled ledger totals plus real in-progress session accrual', () => {
  assert.match(worker, /mineTotals\(wl, tk/);
  assert.match(html, /case'cM':return t\?t\.points\.mined\+t\.points\.inProgress/);
  assert.match(html, /case'cS':return t\?t\.sit\.minted\+t\.sit\.inProgress/);
  assert.match(html, /TOTAL MINED · PTS/);
  assert.match(html, /TOTAL MINTED · SIT/);
  assert.match(html, /public-mining-grid/);
});

test('member controls expose distinct mining and minting wallets and NOWPayments boosts', () => {
  assert.match(html, /data-v="pts:points"/);
  assert.match(html, /data-v="pts:convert"/);
  assert.match(html, /data-v="sit:transfer"/);
  assert.match(html, /xapi\('hpboost'/);
  assert.match(html, /id="si-top-mine"/);
  assert.match(html, /id="si-top-mint"/);
  assert.match(html, /VW\.aimining=/);
});


test('inactivity decay runs daily while away and resets immediately on login', () => {
  assert.match(worker, /const days = Math\.min\(30, Math\.floor\(Math\.max\(0, now - Number\(m\.lastActiveAt\)\) \/ MINE_MS\)\)/);
  assert.match(worker, /m\.lastInactiveDays = gapDays/);
  assert.match(worker, /m\.inactivityDays = 0/);
  assert.match(html, /Number\(d\.lastInactiveDays\)\|\|0/);
});

test('central emission controller, supply report and points-award lock are present', () => {
  assert.match(worker, /async function emitLog\(/);
  assert.match(worker, /INSERT OR IGNORE INTO si_emissions/);
  assert.match(worker, /a === 'supply' \|\| a === 'supplyadm'/);
  assert.match(worker, /SIT_SUPPLY = 22e6/);
  assert.match(worker, /The authorised SIT supply limit has been reached\. Swaps are paused\./);
  assert.match(worker, /const RULES = \[\[\/\^Welcome bonus\$\/, 50\]/);
  assert.doesNotMatch(worker, /give = Math\.min\(p, room\)/);
});

test('token page states the approved 22,000,000 supply and no unverified listing claims', () => {
  const crypto = readFileSync(new URL('../crypto.html', import.meta.url), 'utf8');
  assert.match(crypto, /22,000,000 SIT maximum supply/);
  assert.doesNotMatch(crypto, /100,000,000 SIT/);
  assert.doesNotMatch(crypto, /Listing target/);
});

test('automatic agent mining is idempotent, capped, configurable and scheduled', () => {
  assert.match(worker, /async function agentMine/);
  assert.match(worker, /INSERT OR IGNORE INTO si_agent_sessions/);
  assert.match(worker, /agCfgClean/);
  assert.match(worker, /agentMine\(env, kvStore\(env\)\)/);
  assert.match(worker, /issued \+ sit > SIT_SUPPLY/);
});

test('hashpower boost reward is 20% of payment at a locked reference price, recorded per boost', () => {
  assert.match(worker, /BOOST_REWARD_PCT = 0\.2/);
  assert.match(worker, /usd \* BOOST_REWARD_PCT \/ boostPrice\(u0\)/);
  assert.match(worker, /INSERT OR IGNORE INTO si_boosts/);
  assert.match(worker, /lockedPrice: boostPrice\(u0\)/);
});

test('activity counters never show fewer page views than visitors; agents are counted as miners with wallets', () => {
  assert.match(worker, /pages: Math\.max\(Number\(s\.pages\) \|\| 0, Number\(s\.visitors\) \|\| 0\)/);
  assert.match(worker, /async function agentStats/);
  assert.match(worker, /mt\.points\.miners \+= ast\.miners/);
  assert.match(html, /Live agent terminal/);
  assert.match(html, /r59: honest activity counters/);
});

test('read to earn: tiered by reading time for blogs, articles and news with daily caps', () => {
  assert.match(worker, /READ_TIERS = \[\[30, 3, 0\.05\], \[60, 8, 0\.25\], \[120, 15, 0\.6\], \[300, 30, 1\.5\]\]/);
  assert.match(worker, /a === 'rstart'/);
  assert.match(worker, /BLOG_DAY_PTS/);
  assert.match(html, /r60: read to earn on articles and news/);
  assert.match(html, /Claim now/);
});

test('guest page hides amounts, prices, subscription counts and fees', () => {
  assert.match(html, /r61: guest page shows no amounts/);
  assert.match(html, /Subscriptions to goal/);
});

test('boost payouts are allocated to per-boost records and capped at each boost max SIT', () => {
  assert.match(worker, /async function boostSettle/);
  assert.match(worker, /await boostSettle\(c\.env, w\.email, k, pending\)/);
  assert.match(worker, /BOOST_REWARD_MINTED/);
});

test('hashpower can be paid from the SIT wallet or points with refund on failure', () => {
  assert.match(worker, /a === 'hpboostpay'/);
  assert.match(worker, /costSit \* 100/);
  assert.match(worker, /Hashpower boost refunded/);
  assert.match(html, /r62: pay for hashpower from the SIT wallet or points/);
});

test('exchange escrow: NOWPayments-verified release, seller liability ledger, manual payouts', () => {
  assert.match(worker, /k === 'p2p_pay'/);
  assert.match(worker, /async function escrowIpn/);
  assert.match(worker, /INSERT OR IGNORE INTO si_liabilities/);
  assert.match(worker, /k === 'liab_pay'/);
  assert.match(html, /r63: admin seller payout ledger/);
  assert.match(html, /data-act="slppay"/);
});

test('P2P lists only already-minted available SIT, including agent-mined SIT from sell wallets', () => {
  assert.match(worker, /k === 'p2p_agent'/);
  assert.match(worker, /already-minted SIT/);
  assert.match(html, /Only SIT that is already minted and sitting in an available balance/);
  assert.match(html, /Agent-mined/);
});

test('exchange disputes with admin resolution, stale-offer expiry and admin treasury ledgers', () => {
  assert.match(worker, /k === 'p2p_dispute'/);
  assert.match(worker, /k === 'p2p_resolve'/);
  assert.match(worker, /si_treasury/);
  assert.match(worker, /now - \(o\.tk \|\| now\) > 864e5/);
  assert.match(html, /r64: admin treasury ledgers/);
  assert.match(html, /data-act="slpdsp"/);
});

test('reflection wallet: SIT and points reflections to all holders, claimable, admin can distribute', () => {
  assert.match(worker, /u\.reflPts = \(Number\(u\.reflPts\) \|\| 0\) \+ rp/);
  assert.match(worker, /function tkReflectPoints/);
  assert.match(worker, /a === 'reflclaim'/);
  assert.match(worker, /k === 'refl_fund'/);
  assert.match(html, /r65: reflection wallet/);
  assert.match(html, /Reflection wallet/);
});

test('presale is on by default (owner decision); exchange, swap and paid boosts stay paused behind admin compliance switches', () => {
  assert.match(worker, /SI_FLAGS_DEF = \{ presale: true, exchange: false, swap: false, boosts: false, plans: true \}/);
  assert.match(worker, /paused while we complete our legal and compliance review/);
  assert.match(worker, /a === 'flags'/);
  assert.match(html, /r66: compliance switches/);
});

test('mining plans: Speed multiplies hashpower, Boost raises the session cap, paid only via verified NOWPayments, rewards stay within the shared pool', () => {
  assert.match(worker, /PLANS = \{ speed:/);
  assert.match(worker, /planMult\(m, 'speed'\)/);
  assert.match(worker, /planMult\(m, 'boost', q\.start\)/);
  assert.match(worker, /async function planIpn/);
  assert.match(worker, /__x\.planIpn/);
  assert.match(html, /r67: Mining plans/);
});

test('guest home: partner offer banner first, then categorised global news, then blogs; white paper page served and embedded', () => {
  assert.match(html, /r68: guest page top/);
  assert.doesNotMatch(html, /WEB724/);
  assert.match(html, /const PLAN=\['#vid76','#trf77','#ag77','#menu42','#sig76','#liq84','#yt91','@50nw','#bl45'/);
  assert.match(worker, /'pol', 'war', 'eco', 'biz', 'inv', 'mkt', 'cry', 'ai'/);
  assert.match(worker, /whitepaper\|white-paper/);
  assert.match(worker, /"\/whitepaper\.html"/);
  assert.match(worker, /22,000,000/);
});

test('white paper has a version and a changelog entry for the latest version', async () => {
  const { readFile } = await import('node:fs/promises');
  const wp = await readFile(new URL('../whitepaper.html', import.meta.url), 'utf8');
  const j = JSON.parse(wp.match(/id="wp-data">\s*([\s\S]*?)\s*<\/script>/)[1]);
  assert.equal(j.changes[0].v, j.version);
});

test('director spec: individual daily ceilings enforced server-side, signup bonus counted as issued supply and fails closed', () => {
  assert.match(worker, /LIM_DEF = \{ freePts: 100, freeSit: 1, plantPts: 1000, plantSit: 1, premUsd: 10, premAbsSit: 25/);
  assert.match(worker, /mineCeil\(LM, m, k, q\.end/);
  assert.match(worker, /a === 'limits'/);
  assert.match(worker, /const tkBonus = tk => tkLegacyBonus\(tk\) \+ tkGenMined\(tk\)/);
  assert.match(worker, /tkBonus\(tk\) \+ \(Number\(tk\.minted\)/);
  assert.match(worker, /__x\.tkIssued\(state\) \+ __x\.tkCommitted\(state\) \+ amt \* 1\.2 > __x\.SIT_SUPPLY/);
});

test('free signup SIT is a mining allotment: mined over time, locked until vetting, with circulation figures', () => {
  assert.match(worker, /function genAccrue\(tk, u, hp, dd, now, email\)/);
  assert.match(worker, /GEN_DAILY = SIGNUP_SIT \/ 365, GEN_MAXMULT = 3/);
  assert.match(worker, /u\.gen = \{ total: amt, mined: 0/);
  assert.match(worker, /a === 'vetlist' \|\| a === 'vet'/);
  assert.match(worker, /const circulation = \{ available: sm\('tok'\)/);
  assert.match(worker, /await __x\.getWal\(ctx, e, name\)/);
  assert.match(html, /r69: free allotment mined over time/);
});

test('popups and wallet chips no longer block content', () => {
  assert.match(html, /r70: wallet chips no longer ride in the sticky menu/);
  assert.match(html, /mn\.insertBefore\(w,mn\.firstChild\)/);
  assert.doesNotMatch(html, /w=document\.createElement\('div'\);w\.id='wl53';top\.appendChild\(w\)/);
  assert.match(html, /const AUTO=\[\['\.ec40w',6000/);
});

test('wallet pills, site assistant, admin messages, robot accounts and refunds exist', () => {
  assert.match(html, /r71: wallet pills sit beside the points pill/);
  assert.match(html, /r72: floating site assistant/);
  assert.match(html, /r73: admin messages/);
  assert.match(worker, /const PF_ACTS = \{ inbox: 1, inboxread: 1, pfme: 1, wdreq: 1, msgsend: 1/);
  assert.match(worker, /a === 'wdpay'/);
  assert.doesNotMatch(html, /window\.S&&S\.role/);
});

test('audit: simulated agent tasks never create points or SIT; only agentMine does', () => {
  assert.doesNotMatch(worker, /ms = 0\.004/);
  assert.doesNotMatch(worker, /s\.minted = \(s\.minted \|\| 0\) \+ ms/);
  assert.match(worker, /ref: 'agentmine:' \+ ag \+ ':' \+ day/);
});

test('auto-staking: credits land in the staking wallet and yield is capped by the 1M allocation', () => {
  assert.match(worker, /function tkCredit\(u, x\)/);
  assert.match(worker, /const STK_POOL = 1000000/);
  assert.match(worker, /stkPaid/);
  assert.match(worker, /function tkPull\(u, a\)/);
});


test('Synthesis Intelligence has public synthetic-market discovery, research gates and paper-only execution', () => {
  assert.match(synthesis, /wss:\/\/api\.derivws\.com\/trading\/v1\/options\/ws\/public/);
  assert.match(synthesis, /active_symbols:\s*'brief'/);
  assert.match(synthesis, /ticks_history:/);
  assert.match(synthesis, /subscribe:1/);
  assert.match(synthesis, /function backtest\(/);
  assert.match(synthesis, /randomExp/);
  assert.match(synthesis, /n>=30&&exp>0&&edge>0\.05&&pf>=1\.15/);
  assert.match(synthesis, /localStorage\.setItem\(BOTKEY/);
  assert.match(synthesis, /\/api\/x\?a=s28/);
  assert.match(synthesis, /MT5 BRIDGE REQUIRED/);
  assert.match(synthesis, /function symbolCode\(x\).*underlying_symbol.*symbol/);
  assert.match(synthesis, /function symbolName\(x\).*underlying_symbol_name.*display_name/);
  assert.match(synthesis, /function marketGroup\(x\).*submarket.*market/);
  assert.match(synthesis, /symbolCode\(S\.symbols\[0\]\)/);
  assert.match(synthesis, /symbolCode\(z\)===code/);
  assert.match(synthesis, /ticks_history:symbolCode\(S\.symbol\)/);
  assert.match(synthesis, /symbolName\(S\.symbol\)/);
  assert.doesNotMatch(synthesis, /S\.symbol\.symbol/);
  assert.match(assetSync, /'\/synthesis\.html', 'synthesis\.html'/);
});

test('PWA caches every primary page and the Worker embeds the repository service worker', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /const V='si-v6'/);
  for (const page of ['./index.html', './option2.html', './signals-bots.html', './signals-bots-illustrations.svg', './signals-bots-ai-art.webp', './synthesis.html', './crypto.html', './legal.html', './whitepaper.html']) {
    assert.ok(sw.includes(page), 'offline shell should include ' + page);
  }
  assert.match(sw, /caches\.match\(e\.request,\{ignoreSearch:true\}\)/);
  assert.match(assetSync, /const serviceWorker = await readFile\(resolve\('sw\.js'\), 'utf8'\)/);
  assert.match(assetSync, /const PWA =/);
  assert.ok(worker.includes(JSON.stringify(sw)), 'Worker PWA /sw.js must match sw.js after the sync step');
});

test('Synthesis Intelligence is highlighted on member Home, guest Home and Home 2', () => {
  assert.match(html, /Synthesis Intelligence/);
  assert.match(html, /si-synth-home-highlight/);
  assert.match(html, /\/synthesis\.html\?embed=1/);
  const home2 = readFileSync(new URL('../option2.html', import.meta.url), 'utf8');
  assert.match(home2, /href="#synthesis"/);
  assert.match(home2, /id="synthesis"/);
});


test('Signals & Bots Lab is a separate read-only neutral-named page', () => {
  assert.match(signalsBots, /Signals & Bots Lab/);
  assert.match(signalsBots, /const names=\["tbsignals","board28","homefeed","perfpub","fundsig","fundhist","techtrack"\]/);
  assert.match(signalsBots, /id="economic"/);
  assert.match(signalsBots, /function renderEconomics/);
  assert.match(signalsBots, /techtrack/);
  assert.match(signalsBots, /techBySymbol/);
  assert.match(signalsBots, /techByModel/);
  assert.match(signalsBots, /candles&sym=/);
  assert.match(signalsBots, /apiCall\(name\)/);
  assert.match(signalsBots, /DELAYED/);
  assert.match(signalsBots, /Economic Intelligence/);
  assert.match(signalsBots, /NOT LIVE/);
  assert.doesNotMatch(signalsBots, /Sash|Kopano|Mashaya|Tinyiko|Humble FX|Brunoh|Power of Three|Turtle Soup/i);
  assert.match(signalsBots, /R0 · RESEARCH/);
  assert.match(signalsArt, /<symbol id="hero"/);
  assert.match(signalsArt, /<symbol id="journal"/);
  assert.match(assetSync, /signals-bots\.html/);
  assert.match(assetSync, /signals-bots-illustrations\.svg/);
  assert.match(serviceWorker, /signals-bots\.html/);
  assert.match(serviceWorker, /signals-bots-illustrations\.svg/);
});

test('Signals & Bots Lab is embedded into the Cloudflare Worker page and PWA assets', () => {
  assert.equal(embeddedHomepage(worker, '/signals-bots.html'), signalsBots);
  assert.ok(worker.includes("'/signals-bots-illustrations.svg': ['image/svg+xml; charset=utf-8'"));
  assert.ok(worker.includes("'/signals-bots-ai-art.webp': ['image/webp'"));
  assert.ok(worker.includes(signalsAiArt), 'Worker PWA should embed the generated AI artwork');
});
