# Super Intelligence: Cloudflare server
One-tap deploy: https://deploy.workers.cloudflare.com/?url=https://github.com/Sidehustlefavorbankmotions/super-intelligence-app/tree/main/cf
Creates its database tables and login secret on first run. Set ADMIN_EMAILS to your email so you get admin access.

The `feat/si-cloud-robot-manager` branch adds a separate `/robots/` PWA portal, existing-marketplace entitlement syncing and MetaApi cloud account provisioning. See `ROBOTS_SETUP.md` for configuration and current pilot limits. Do not deploy this branch to production until the MetaApi secret, billing paths, account-type checks, execution bridge, and legal review are completed.
