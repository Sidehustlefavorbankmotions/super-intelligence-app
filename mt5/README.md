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
