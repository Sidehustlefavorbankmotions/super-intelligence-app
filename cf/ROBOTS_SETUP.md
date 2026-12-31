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
The portal reuses the existing Marketplace software subscriptions and checkout/order endpoints. The current software keys are `sw:auto-trader-starter`, `sw:auto-trader-pro`, and `sw:auto-trader-elite`. When the existing approval or verified-payment flow writes an entitlement to `ent-<sha256-email>.json` in `SI_KV`, the robot API reads that same record and syncs a wildcard package licence into D1. Starter allows 1 account / 1 robot, Pro 3 accounts / 3 robots, and Elite unlimited accounts / all five current strategy engines, preserving the existing Marketplace product description. Current site catalogue prices are $349, $549 and $949 per month respectively. Elite's unlimited account entitlement is represented internally by a high sentinel value and shown to customers as Unlimited. The purchase requests are created through the existing `/api/x?a=order` endpoint, not a separate payment processor.
- GET /api/robots/router/preview — admin-only, read-only preview of the current TVP/ICT/SI, Strategy Board 28, Time-Based and Confluence KV signal feeds. Reports stale/undated signals, invalid price levels and four-target mapping status; never sends trades.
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

## Recommended execution architecture (next implementation stage)

The preferred cloud-copy model is one CopyFactory strategy per existing Super Intelligence source (`tvp`, `ict`, `si`, `bd`, `tb`). Website signals are published to a provider strategy through its CopyFactory external-signal webhook. Each client MT5 account is configured as a CopyFactory subscriber and only receives the strategy IDs covered by its active robot subscription. CopyFactory supports external signals, multiple strategies per subscriber, sizing multipliers and per-subscriber risk overrides.

Official API flow:
1. Connect a dedicated Super Intelligence provider/demo MT5 account to MetaApi.
2. Enable its CopyFactory `PROVIDER` role.
3. Create a provider strategy for each engine using the provider account ID.
4. Create a webhook for each strategy and store its secret URL server-side only.
5. Connect a customer's MT5 account securely, verify the account's hedging/netting mode, and enable its `SUBSCRIBER` role only after the required customer consent and cost disclosure.
6. Add the customer to only the strategy subscriptions authorised by their Super Intelligence licence.
7. Publish each eligible website signal to the matching strategy webhook, and reconcile subsequent stop/target/close changes.

CopyFactory roles must be explicitly enabled. MetaApi documents that enabling CopyFactory API is a paid option and temporarily stops the account while the option is enabled. Extra CopyFactory resource slots are also paid; the service documentation says its infrastructure is redundant and a CopyFactory resource slot is billed as two standard resource slots. Do not activate provider or subscriber roles automatically until the commercial costs have been checked and approved.

The current CopyFactory API documents that MT5 netting accounts are not supported. The client account mode must therefore be checked from MetaApi account information before allowing CopyFactory execution. If a customer's broker account is netting, route them to a different execution adapter or do not offer cloud copying for that account.

### Four-target handling

The current CopyFactory external-signal webhook payload has a single `takeProfit` field. It does not directly represent the site's TP1–TP4 ladder as one native signal. Before launch, test a four-leg fan-out (four separately sized child positions, one target each) against broker minimum volumes, symbol digits and stop rules, or use a custom MetaApi position manager. Do not advertise full four-target mirroring until the selected implementation passes this test.

### Region and provider prerequisites

CopyFactory currently exposes London and New York regions. Select the region based on the connected broker/account deployment and measured latency, not only the customer's phone location. The dedicated provider account and all subscriber accounts must be provisioned in compatible regions; cross-region operation is supported but needs corresponding provider deployment in each region that has subscribers.

The new admin portal includes a read-only preview of the same current KV signal feeds used by the existing EA feed, including source classification, SL, target arrays, age, level ordering and target-count readiness. It can inspect the feed and account subscription counts, but the preview never creates an order or calls a trading provider. The initial portal intentionally stops before CopyFactory operations. It does not enable paid CopyFactory roles, create strategies/webhooks, or publish customer trades yet.



## Zero-new-subscription-cost pilot (preferred before MetaApi)

For the first internal/demo pilot, use the existing MT5 Expert Advisor in `mt5/SuperIntelligenceEA.mq5` rather than provisioning a MetaApi cloud terminal. The current EA already polls the existing `/api/x?a=eafeed` route and reads the existing TVP, ICT, SI, Strategy Board 28, Time-Based and Confluence sources. This keeps the existing engines and public signal feed in place and does not require a MetaApi subscription.

### Demo-only setup
1. In Cloudflare, verify that the existing Worker has an `EA_TOKEN` secret. If one must be created, generate a strong random value of at least 24 characters and store it only as a Cloudflare secret. Never commit it or send it in chat.
2. Use the MT5 desktop terminal on a Windows computer. MT5 mobile apps do not host Expert Advisors. A VPS is optional later, but may add a cost; do not rent one for the first test if a computer can remain online.
3. In MT5, allow WebRequest for `https://super-intelligence-app.kbfoundationconsortium.workers.dev`, compile `mt5/SuperIntelligenceEA.mq5` in MetaEditor, and attach it to one chart only.
4. Set the EA's Token input to the same secret locally. Set `AllowTrading=false` and `DemoOnly=true`. Keep Algo Trading disabled for the observation stage. The EA should only log incoming signals; do not enable order placement yet.
5. Check the Experts log for a successful feed response, correct symbol mapping, source, entry, stop-loss and target values. Record missing symbols, stale signals and repeated/invalid levels before any demo order test.

### Known limitations and safety boundary
- The current feed uses one shared `EA_TOKEN` for the existing EA endpoint. Treat it as an internal pilot credential, not a production per-customer authentication model. Before offering customer-installed EAs commercially, implement individual connector credentials, entitlement checks per account, revocation, rate limits and audit logging.
- The EA's code default for `DemoOnly` is false, so explicitly set it to true in MT5 inputs for any first order-placement test. `AllowTrading` defaults to false and should stay false while observing signals.
- The EA currently opens one MT5 position for each accepted signal. With `UseFinalTP=true`, that position uses the final signal target; this is not four separately sized TP1–TP4 positions. A four-leg manager requires separate implementation and demo validation.
- A computer/VPS must keep the MT5 desktop terminal running for this local-EA route. The Android PWA can be the control/monitoring interface, but it cannot host an MT5 Expert Advisor itself.
- This route avoids the MetaApi subscription, but it does not remove broker spreads, commissions, execution slippage, internet/power requirements or any VPS costs.

MetaApi remains an optional later upgrade if managed cloud terminals or a centralised copier become commercially justified. Do not activate paid MetaApi CopyFactory roles or provision paid resources for the initial observation test.
