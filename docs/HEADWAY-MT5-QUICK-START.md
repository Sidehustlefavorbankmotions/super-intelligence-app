# Headway MT5 demo — user quick-start
**Prepared:** 24 December 2026  
**Account preset:** Headway-Demo  
**Important:** This quick-start applies only after PR #13 is reviewed, merged and deployed to the Cloudflare Worker. The current draft branch is not live.

## Security first
The supplied screenshot exposed a trading password. Reset that password in Headway Personal Area before using this account again. Do not send the replacement password in chat, email, GitHub, a website form or source code. Enter it only in the official MT5 terminal login dialog. The Super Intelligence telemetry EA does not need the trading password.

## Part A — Prepare the Headway demo terminal
1. Use MT5 Desktop on Windows or a Windows VPS. MT5 mobile apps cannot host Expert Advisors.
2. Install the Headway MT5 terminal from Headway's official website or use an existing trusted MT5 desktop terminal.
3. In MT5, open File → Login to Trade Account / Manage Accounts → Add account.
4. Search for Headway. Select the demo server **Headway-Demo**. If the terminal asks for a server address, use **mt5.demo.trade-hw.online**.
5. Enter the account login from the Headway account page and the newly reset trading password in MT5 only.
6. Confirm the terminal is connected and the account is marked Demo. In the Journal/Experts area, verify there are no login or authorization errors.

## Part B — Add the account to Super Intelligence
Only do this after the draft PR has been deployed and the new account dashboard is visible.
1. Sign in to Super Intelligence.
2. Open the existing **Connect MT5 and plug a robot** page.
3. If the page is locked, stop. The Worker requires admin access or the relevant robot entitlement; do not attempt to bypass it.
4. Under **Add an MT5 account**, enter:
   - Login: the Headway demo login
   - Broker server: **Headway-Demo** (must match the MT5 terminal's AccountInfoString(ACCOUNT_SERVER))
   - Name: **Headway Demo**
5. Click **Save account**.
6. Scroll to the new **MT5 Account Dashboard**. Under the account card, read the separate **Demo telemetry consent** and click **Allow demo telemetry**. This authorizes account metrics sharing only; it is not an automated-trading acknowledgement.
7. Select **Generate EA link token**. The account must have telemetry consent recorded first.
8. Copy the one-time token directly into the EA's `BridgeToken` input. The token is shown once. Never paste it into chat, GitHub, email or a public message. If lost, regenerate it and update the EA input.

Do not select **Plug a robot in** and do not switch the global auto-execution control ON. The EA supplied with PR #13 is telemetry-only; robot plugging is not needed for the account dashboard heartbeat.

## Part C — Install the telemetry-only EA
1. In the PR branch, download `mt5/SuperIntelligenceHeadwayTelemetry.mq5`:
   https://github.com/Sidehustlefavorbankmotions/super-intelligence-app/blob/audit/home2-final-due-diligence-2026-12-24/mt5/SuperIntelligenceHeadwayTelemetry.mq5
2. In MT5 Desktop choose File → Open Data Folder.
3. Open `MQL5/Experts`. Copy `SuperIntelligenceHeadwayTelemetry.mq5` into this folder.
4. Open MetaEditor (F4), open the file and press Compile (F7). Do not attach an EA that has compilation errors. The source is telemetry-only and contains no order-send/modify/close calls.
5. In MT5 choose Tools → Options → Expert Advisors.
6. Enable **Allow WebRequest for listed URL** and add exactly:
   `https://super-intelligence-app.kbfoundationconsortium.workers.dev`
7. Keep **Allow algorithmic trading** enabled only for this verified demo terminal. Do not enable the EA on any other account.
8. Return to MT5. In Navigator → Expert Advisors, drag **SuperIntelligenceHeadwayTelemetry** onto a chart.
9. Enter these EA inputs:
   - `BridgeEndpoint`: keep the default `https://super-intelligence-app.kbfoundationconsortium.workers.dev/api/x?a=mt5bridge`
   - `BridgeToken`: paste the one-time token from the dashboard
   - `ExpectedLogin`: the Headway demo login
   - `ExpectedServer`: `Headway-Demo` (must exactly match the terminal's reported server string)
   - `DemoOnly`: `true` (never change this)
   - `HeartbeatSeconds`: `10`
   - `HistoryPeriodDays`: `90`
10. Click OK. Confirm the chart's EA smile/status icon and check the Experts tab for **Super Intelligence telemetry accepted**.

## Part D — Verify the dashboard
1. Return to the signed-in Super Intelligence MT5 Account Dashboard.
2. Click Refresh or wait for the next 10-second heartbeat.
3. A fresh heartbeat is considered connected for up to 30 seconds.
4. Confirm the account label, login, server and Demo status.
5. Confirm that balance, equity, floating P/L, used/free margin, margin level and open positions match MT5 within normal update timing.
6. Compare closed-trade count, win rate, net closed P/L and profit factor with MT5 History for the selected period. Differences can arise from how partial closes, commissions, swaps and position grouping are counted; discrepancies must be investigated, not hidden.

## Troubleshooting
- **No token button / risk statement error:** verify the account is saved and the risk acknowledgement was accepted.
- **EA says BridgeToken is empty:** generate a new token and enter it in the EA Inputs.
- **WebRequest error -1:** add the Worker origin to MT5's WebRequest allowlist; confirm the terminal has internet access.
- **HTTP 401:** token missing, expired/revoked or pasted incorrectly; regenerate a token.
- **HTTP 403 account mismatch:** verify the exact login and server string in MT5, then match them to the saved account. Do not guess the server name.
- **HTTP 403 non-demo:** verify MT5 really is connected to Headway-Demo.
- **Dashboard remains waiting:** check the Experts/Journal logs and wait for a heartbeat; dashboard freshness window is 30 seconds.
- **No account form:** sign-in, role/entitlement and deployment state may block it.

## What this EA does and does not do
It reports genuine broker telemetry: balance, equity, floating P/L, margin, open-position count, leverage and a 90-day closed-history summary. It does not place, modify or close orders. It does not trail stops. It does not implement TP1–TP5. Auto-execution remains OFF. These require a separate trade-command EA/Worker bridge and a separately certified demo test.

## Official Headway reference
https://help.headway-online.care/hc/en-us/articles/7302422862877-How-to-Log-In-to-my-account-on-the-MetaTrader-platform
