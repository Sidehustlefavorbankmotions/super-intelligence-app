# Headway MT5 demo account onboarding — 24 December 2026

## Broker preset confirmed from the supplied account settings

- Broker: Headway
- Platform: MetaTrader 5
- Server name: Headway-Demo
- Server hostname: mt5.demo.trade-hw.online
- Account leverage shown: 1:2000
- Commission shown: No
- Fixed rate shown: No
- Spread shown: floating from 0.3
- Order volume shown: 0.01 to 1000 cent lots

Headway's official help article confirms that MT5 demo accounts use Headway-Demo or the server address mt5.demo.trade-hw.online:
https://help.headway-online.care/hc/en-us/articles/7302422862877-How-to-Log-In-to-my-account-on-the-MetaTrader-platform

The screenshot included a trading password. It is intentionally not reproduced or stored in this repository. Treat it as exposed and reset it in Headway Personal Area > My Accounts > select the account > Change password before further use:
https://help.headway-online.care/hc/en-us/articles/11877224224285-Can-t-log-in-to-your-Trading-Account

## Add the account to the Super Intelligence account registry

In the signed-in Super Intelligence app, open the existing **Connect MT5 and robot** page. After signing in and satisfying the site's current account/subscription requirement, add:
- Name: Headway Demo
- Login: enter the account login from Headway directly into the signed-in account form
- Broker server: Headway-Demo

The existing form does not require a trading password. Do not add a password, investor password, master password, or API credential to the website, chat, browser local storage, GitHub or source code.

The existing site has an account registry route and a separate robot plug/risk acknowledgement flow. The account registry is not the broker bridge. The current Worker marks the connection service available based on the presence of METAAPI_TOKEN, but the inspected code has no completed MetaApi API client, native EA polling endpoint, order dispatch, fill reconciliation or TP5 manager. Therefore adding this account record is not the same as connecting the terminal or enabling trading.

## MT5 terminal login (user-controlled)

On the MT5 terminal:
1. Open Manage Accounts / Add Account.
2. Search for Headway.
3. Choose Headway-Demo, or enter mt5.demo.trade-hw.online if the server is not listed.
4. Enter the account login and the newly generated trading password locally in MT5.
5. Verify the terminal reports the expected demo account and connected server.

Headway's instructions also state that users can enter the server address manually if they cannot find the server in the platform:
https://help.headway-online.care/hc/en-us/articles/11876815463837-Can-t-find-the-Broker-or-Server-on-Meta-Trader

## Account verification required before EA connection

Do not infer account type from the words "cent lots" alone. Read the following from MT5 after login and store them as a broker/account snapshot:
- trade mode must be DEMO;
- account currency and balance denomination;
- margin mode: hedging or netting;
- leverage;
- broker server and login identity;
- actual symbol names and suffixes for XAUUSD, NAS100, US30, EURUSD, GBPUSD and crypto symbols;
- contract size, tick size, tick value and digits;
- lot minimum, maximum and step;
- stop level and freeze level;
- execution/fill policy, market hours and live bid/ask spread;
- whether commission and swap apply to each symbol;
- whether volume is expressed in standard lots, cent lots or another unit.

The screen's 0.01–1000 cent-lot range is an account UI statement, not enough to derive risk-per-lot or contract value. Use MT5 symbol/account properties to calculate lot sizing.

## Required safe connection state

- Registry state: Account Added / Pending Terminal Verification.
- Terminal state: Not Connected until an EA heartbeat has been received and the reported login/server/trade mode match.
- Execution: OFF by default.
- Demo-only: hard-enforced in both EA and Worker on every trade command.
- Do not select or mark a robot "plugged" until the actual terminal bridge is implemented and verified. The current UI's "plugged" field is a configuration/status record, not proof of broker connectivity.
- First integration stage: read-only EA heartbeat and account/symbol metadata.
- Second: dry-run commands with no orders.
- Third: one manually approved demo order with a protective broker-side stop.
- Fourth: bounded demo-auto test with TP1–TP5 and reconciliation.
- Real accounts remain blocked.

## Implementation tickets

1. Extend the account record with an optional server hostname field while preserving existing server-name data.
2. Add a Headway server preset to the account form, defaulting to Headway-Demo and mt5.demo.trade-hw.online.
3. Build the native Super Intelligence MT5 EA: account identity, demo-only gate, signed Worker polling, order precheck, broker retcode handling, transaction events, heartbeat, positions/history and stop manager.
4. Implement Worker endpoints: registration/heartbeat/poll/ack/execution/positions/history/reconcile/kill, with terminal identity, HMAC, nonce, expiry, sequence, idempotency and audit.
5. Do not expose credentials or claim the account is connected until an authenticated terminal heartbeat succeeds.
6. Implement TP1–TP4 staged management and TP5 trailing runner; test hedging and netting separately.

No password, investor password, master password or login credentials are stored in this document.
