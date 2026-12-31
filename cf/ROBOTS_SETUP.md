# Super Intelligence Connect (pilot foundation)

This branch adds an isolated cloud MT5 robot-management area without changing the existing Home 1, Home 2, strategy engines, /api/x?a=eafeed endpoint, or current MT5 EA.

## New routes
- /robots/ — mobile-first client portal and installable PWA shell.
- /api/robots/overview — signed-in user's robot licences, MT5 accounts and subscriptions.
- POST /api/robots/accounts/connect — provisions an MT5 account in MetaApi Cloud.
- GET /api/robots/accounts/:id/status — refreshes a user's MetaApi connection status.
- GET /api/robots/accounts/:id/configuration-link — creates a three-day MetaApi secure login/reset link.
- GET /api/robots/accounts/pending/:id — retries an accepted asynchronous MetaApi provisioning request using its original transaction id.
- POST /api/robots/subscriptions — associates a licensed robot with a connected account.

## Existing subscription and licensing integration
The portal reuses the existing Marketplace software subscriptions and checkout/order endpoints. The current software keys are `sw:auto-trader-starter`, `sw:auto-trader-pro`, and `sw:auto-trader-elite`. When the existing approval or verified-payment flow writes an entitlement to `ent-<sha256-email>.json` in `SI_KV`, the robot API reads that same record and syncs a wildcard package licence into D1. Starter allows 1 account / 1 robot, Pro 3 accounts / 3 robots, and Elite up to 10 accounts / all five current strategy engines for the pilot. Current site catalogue prices are $349, $549 and $949 per month respectively. The purchase requests are created through the existing `/api/x?a=order` endpoint, not a separate payment processor.
- POST /api/robots/admin/licences — admin-only initial licence grant.
- GET /api/robots/admin — admin-only account/licence/subscription listing.

## Cloudflare configuration
Keep the existing D1 binding named DB, KV binding SI_KV, login/session secrets and all existing Worker variables. Add METAAPI_TOKEN as a Worker secret after creating and reviewing a MetaApi account. Optional: set METAAPI_PROVISIONING_URL only when MetaApi provides a different regional provisioning endpoint.

Do not put provider tokens in HTML, client JavaScript, Git, or ordinary Worker variables.

## Account credential handling
Super Intelligence creates an empty MetaApi cloud account and requests a short-lived configuration link. Customers enter their MT5 login and password directly on MetaApi's own domain. Super Intelligence does not collect, receive, transmit, log, or store those broker credentials. MetaApi holds the credential required to operate its cloud terminal. The customer portal discloses this before a link is issued. Review MetaApi's terms, security and data-processing terms before using customer accounts.

## Current implementation boundary
This is the account/licensing foundation and PWA client shell. The portal deliberately does not report a robot as trading or enable Start/Stop execution. The following work remains before any live automation:

1. Validate all existing checkout variants (manual proof, NOWPayments and Paystack) end-to-end and reconcile renewals/cancellations to per-robot access. Paid entitlements are now read from the existing KV entitlement records; a dedicated per-robot pricing catalogue remains a future enhancement.
2. Choose and configure the execution model (direct MetaApi account API or CopyFactory).
3. Configure CopyFactory or the direct MetaApi execution API after validating client MT5 account type; add source-specific signal publishing, per-client risk controls, idempotency, position/SL/TP reconciliation, trade journaling and audit events.
4. Test with two demo accounts, verify broker symbol mapping and account type, and complete failure/reconnect testing. Confirm whether CopyFactory is compatible with the customer account type (netting versus hedging) before selecting it.
5. Complete South African regulatory, privacy, provider and customer-consent review.
6. Package the PWA as an Android Trusted Web Activity/APK after choosing a permanent package ID, signing key and Android distribution route.

## Why CopyFactory is not enabled in this pilot
CopyFactory is a separate MetaApi product and currently documents that MT5 netting accounts are not supported. We should validate whether intended client accounts are hedging accounts before choosing it. This pilot stores the provider account identifier only and avoids placing trades until that decision and all risk/execution tests are complete.
