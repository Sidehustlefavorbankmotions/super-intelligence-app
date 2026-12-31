# Super Intelligence Connect (pilot foundation)

This branch adds an isolated cloud MT5 robot-management area without changing the existing Home 1, Home 2, strategy engines, /api/x?a=eafeed endpoint, or current MT5 EA.

## New routes
- /robots/ — mobile-first client portal and installable PWA shell.
- /api/robots/overview — signed-in user's robot licences, MT5 accounts and subscriptions.
- POST /api/robots/accounts/connect — provisions an MT5 account in MetaApi Cloud.
- GET /api/robots/accounts/:id/status — refreshes a user's MetaApi connection status.
- POST /api/robots/subscriptions — associates a licensed robot with a connected account.
- POST /api/robots/admin/licences — admin-only initial licence grant.
- GET /api/robots/admin — admin-only account/licence/subscription listing.

## Cloudflare configuration
Keep the existing D1 binding named DB, KV binding SI_KV, login/session secrets and all existing Worker variables. Add METAAPI_TOKEN as a Worker secret after creating and reviewing a MetaApi account. Optional: set METAAPI_PROVISIONING_URL only when MetaApi provides a different regional provisioning endpoint.

Do not put provider tokens in HTML, client JavaScript, Git, or ordinary Worker variables.

## Account credential handling
The MT5 password is accepted only for the connection request and passed over HTTPS to MetaApi. It is not written to D1, KV, audit records, response bodies, or application logs by this module. MetaApi will hold the broker credential to operate its cloud terminal. The portal explicitly discloses this to customers before they consent. Review MetaApi's terms, security and data-processing terms before using customer accounts.

## Current implementation boundary
This is the account/licensing foundation and PWA client shell. The portal deliberately does not report a robot as trading or enable Start/Stop execution. The following work remains before any live automation:

1. Wire successful payment events to per-robot licence issuance and renewals.
2. Choose and configure the execution model (direct MetaApi account API or CopyFactory).
3. Add source-specific signal publishing, per-client risk controls, idempotency, position/SL/TP reconciliation, trade journaling and audit events.
4. Test with two demo accounts, verify broker symbol mapping and account type, and complete failure/reconnect testing.
5. Complete South African regulatory, privacy, provider and customer-consent review.
6. Package the PWA as an Android Trusted Web Activity/APK after choosing a permanent package ID, signing key and Android distribution route.

## Why CopyFactory is not enabled in this pilot
CopyFactory is a separate MetaApi product and currently documents that MT5 netting accounts are not supported. We should validate whether intended client accounts are hedging accounts before choosing it. This pilot stores the provider account identifier only and avoids placing trades until that decision and all risk/execution tests are complete.
