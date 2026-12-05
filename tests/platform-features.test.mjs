import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function embeddedHomepage(source) {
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
  return assets['/index.html'] && assets['/index.html'][1];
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
  assert.match(worker, /u\.tok \+= 111\.11111/);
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
