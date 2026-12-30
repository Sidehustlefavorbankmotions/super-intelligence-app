# Super Intelligence: Cloudflare server
Legacy Cloudflare one-tap deploy link (bypasses the repository strategy-safety build step; do not use for this release): https://deploy.workers.cloudflare.com/?url=https://github.com/Sidehustlefavorbankmotions/super-intelligence-app/tree/main/cf
Creates its database tables and login secret on first run. Set ADMIN_EMAILS to your email so you get admin access.


## Strategy-safety build step

The strategy engine now has a guarded source transformation that wires in completed-candle filtering, prior-session lookup, and conservative intrabar execution. It also aligns the signal-board payout accounting with the half-close-and-trail rule and resolves the four-target signal-board and time-window plan-3 managers conservatively when a candle could touch a newly activated stop. Completed M15, H1, H4, daily, weekly and calendar-month candles are used by the relevant board, time-window and performance jobs. The GitHub Actions workflows apply this transformation after syncing embedded site assets and before syntax checks/tests.

For a local Worker deployment, run these commands from the repository root first:

```sh
node scripts/sync-worker-assets.mjs
node scripts/apply-strategy-safety.mjs
cd cf
npx --yes wrangler@3 deploy
```

The patch script fails closed if expected source blocks do not match exactly once. It is designed to be repeatable and refuses to patch unknown source drift. The legacy plan-2 and older time-window execution variants remain separate and still require dedicated replay tests; do not classify their historical results as validated by this patch. Do not deploy the unpatched source through a separate Cloudflare upload path.
