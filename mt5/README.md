# Super Intelligence MT5 connector (demo and live)
1. Cloudflare > Workers > super-intelligence-app > Settings > Variables and Secrets: add secret `EA_TOKEN` (random, 24+ characters). Deploy.
2. MT5 on your PC > Tools > Options > Expert Advisors > tick "Allow WebRequest for listed URL" and add `https://super-intelligence-app.kbfoundationconsortium.workers.dev`.
3. File > Open Data Folder > MQL5 > Experts: copy `SuperIntelligenceEA.mq5`. Open MetaEditor (F4), open the file, press F7 (compile, 0 errors).
4. Drag the EA onto any chart. Set Token = your EA_TOKEN. Keep AllowTrading = false first and watch the Experts tab log signals.
5. When the log looks right, set AllowTrading = true and turn on Algo Trading. Works on demo and live accounts (set DemoOnly = true to block live).
Never put your MT5 password anywhere. The EA only reads the feed.

## v1.2 panel
Put the EA on ONE chart. The panel shows state (OFF / WATCHING / SCANNING / ANALYSING / RUNNING / ACTIVE / PAUSED), 4 lights (feed, trading, new signal, risk), results (open, floating, today, 7 days, win rate), open trades and signals seen per strategy (tvp, bd, tb), recommended checks, and buttons: Close all, Close in profit, SL to break even, SL to last TP hit, Pause trading.
Inputs: AllowedSources picks strategies (tvp,ict,si,bd,tb), DailyLossPct stops new trades after a daily loss, UseFinalTP puts the take profit at the last target.
Feed errors: 401 = wrong token, -1 = address not allowed in MT5 options, 1001 = wrong feed address.

## v1.4 trade comments and lot cap

Every trade the EA opens now carries a comment like `SIS Research|bd|Scalp|M5` (brand | source | strategy | timeframe). MT5 only keeps 31 characters of comment, so the full name "Super Intelligence Singularity Research" cannot fit; the on-chart panel and the Experts log carry the full name. Change the start of the comment with the `CommentBrand` input. Optional input `MaxLots` (default 0 = no cap) can limit the lots of one trade. Cent accounts show large lot numbers because one cent lot is a small real size; the sizing is still exactly the risk percent you set.

## v2.0 control center panel

Recompile (F7) and put the EA on ONE chart. The panel is drawn on a transparent canvas so the candles stay visible.

- **Minimised bar** (small): lights, state, today's result and six buttons: Close, Profit, BE, Last TP, Pause, Open.
- **Standard panel** (same size as before): tabs Home, Strat, Risk, Manual plus the control buttons: Close all, Close profit, SL to break even, SL to last TP, Pause, PROP on/off, Alerts on/off, Fade (changes the background see-through level), Minimise, Expand.
- **Big control center** (Expand): almost the whole chart with every tab side by side, equity curve, per-strategy results and positions.
- **Mode chip** shows DEMO, LIVE or PROP.
- **Strategies:** ALL (default, includes newly published strategies), TIME (time based only), CONF (confluence only), BEST (strategies with at least 5 closed trades in 7 days and a 50% win rate or better; takes all until there is enough history), MINE (your own on/off list).
- **Risk modes:** INPUT (your inputs), LOW 0.25% and 5 trades, MED 0.5% and 8, HIGH 1% and 15, AGGR 2% and 30 trades. A margin level floor (`MinMarginLevel`, default 150%) skips new trades when margin gets tight.
- **Prop firm mode** (`PropFirmMode` or the PROP button): risk per trade is capped, max open trades is capped, trading stops BEFORE the firm's daily limit (4% limit with a 1% buffer = stop at 3%) and a message is shown. Overall drawdown is watched against `PropMaxDDPct`. `PropCloseOnStop` can also close every EA trade at the stop level.
- **Alerts:** pop-up alerts on new trades and limit stops. `NotifyPush` also sends to the MetaTrader phone app.
- **Manual:** BUY and SELL on the chart symbol with a lot size you can change. Manual trades use the same magic number, so the control buttons work on them too.
- Panel buttons change settings while the EA runs. When the EA is reloaded, strategy mode, risk mode and prop mode go back to the inputs; view, fade, alerts and manual lot size are remembered.
- The feed now also carries confluence signals (source `cf`).

## v2.1 restyle, two pages, safety limits, invalid stops fix

- **Readable panel:** solid cards with aligned columns (labels left, numbers right) instead of loose text. The Fade button cycles Solid (default), Glass and Ghost, so you can see more candles when you want.
- **Two pages with a page tuner on top** (< and > buttons), in both the standard panel and the big control center:
  - Page 1 Overview: today and results, signals running / seen / traded, account, daily loss, open risk and margin used bars, equity curve, checks, strategy table, open positions and a robot radar in the big view.
  - Page 2 Controls: strategy selection (ALL, TIME, CONF, BEST, MINE), risk mode, safety limits, manual trading and prop details. In the standard panel page 2 has four small tabs: Strat, Risk, Safety, Manual.
- **Safety limits** (Controls page, Safety). Each one has an ON/off switch and - and + buttons to change the value: daily loss stop %, margin level floor %, max open trades, risk per trade %, max trades opened per day, overall open risk %, margin used %, risk per pair %, max trades per pair. Defaults are exactly as before (daily loss stop and margin floor on as in the inputs, the rest off). Settings are remembered when the EA is reloaded; "Reset limits to defaults" puts them back.
- **Invalid stops fix:** signals with a stop or target closer than the broker allows (stops level, freeze level and spread) were rejected with "invalid stops". The EA now moves them out to the broker minimum, calculates the lot size on the new stop so the risk percent stays the same, and skips a signal if price is already through its stop or target.

## v2.2 dashboard report

The EA sends its account figures to your site every 10 minutes (first report about 20 seconds after it starts): balance, equity, margin, floating, today and 7 day results, open positions, results by strategy, risk bars and the safety limits that are on. Only the last 4 digits of the login are sent, and it uses the same Token. Turn it off with `ReportToSite = false`. The admin page "MT5 accounts" shows each account with a DEMO, LIVE or PROP label, and flags "EA OFFLINE?" when no report arrived for 25 minutes.

## SuperIntelligenceHFT.mq5 v1.0 (separate EA, optional)
Seven M1 scalping bots: Tachyon Burst, Quasar Snap, Neutrino Sweep, Photon Retest, Graviton Snapback, Pulsar Squeeze, No Risk No Ferrari. Own magic number (20270101), so results stay apart from the main EA. Attach to ONE chart, set `Pairs` (comma list) or leave empty for the chart pair, set the same `Token`, and turn on `AllowTrading`. Demo and live allowed. Blocked in prop mode unless `AllowHFTInProp`. High risk, research only. Reports to the website's HFT Lab page (admin). Compile with F7 and send any errors.

## SuperIntelligenceNews.mq5 v1.0 (separate EA, optional)
Trades red-folder news from the MT5 built-in economic calendar (no website credits used). Bots: Quantum Straddle (pending orders 60-30 s before), Vector Pre-Position (trend-side entries 60-30 s before), Surprise Chaser (trades the actual vs forecast surprise after release), News Ferrari (adds to Chaser winners). Margin: `MarginBudgetPct` (default 50) limits pre-news entries; `MinMarginLevel` (default 100, editable) is the hard floor for any new trade; `CloseOnFloor` optionally closes all. Flashes and alerts `AlertMinutes` before red news. Own magic 20270102. Blocked in prop mode unless allowed. Very high risk, research only.

## Price action signals in the main EA feed
The feed (`a=eafeed`) now also carries running Pure Price Action signals as source `pa` (name like "PA1 Pin bar", timeframe 15m). In the default ALL strategies mode the EA already takes them (new sources are accepted). The other modes (time based only, confluence only, best winners, your own list) do not include `pa` yet, and the panel has no PA button. That comes in the next EA version.
