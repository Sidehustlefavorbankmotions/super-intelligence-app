# Super Intelligence: Cloudflare server
Legacy Cloudflare one-tap deploy link (bypasses the repository strategy-safety build step; do not use for this release): https://deploy.workers.cloudflare.com/?url=https://github.com/Sidehustlefavorbankmotions/super-intelligence-app/tree/main/cf
Creates its database tables and login secret on first run. Set ADMIN_EMAILS to your email so you get admin access.


## Strategy-safety build step

The strategy engine now has a guarded source transformation that wires in completed-candle filtering, prior-session lookup, and conservative intrabar execution. The GitHub Actions validation and deployment workflows apply this transformation after syncing the embedded site assets and before syntax checks/tests.

For a local Worker deployment, run these commands from the repository root first:

```sh
node scripts/sync-worker-assets.mjs
node scripts/apply-strategy-safety.mjs
cd cf
npx --yes wrangler@3 deploy
```

The patch script fails closed if the expected source blocks do not match exactly once. It can be run repeatedly without applying duplicate edits. Do not deploy the unpatched source directly through a separate Cloudflare upload path.
