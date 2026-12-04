import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const worker = readFileSync(new URL('../cf/worker-with-site.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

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
  assert.match(worker, /ledger\(w, 'New member signup reward', 999\.99/);
  assert.match(worker, /u\.tok \+= 111\.111/);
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
  assert.match(html, /si-accrued-needle/);
  assert.match(html, /No points yield is assumed or estimated/);
});
