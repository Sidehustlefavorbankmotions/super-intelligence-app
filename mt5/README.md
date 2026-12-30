# Super Intelligence MT5 connector (demo and live)
1. Cloudflare > Workers > super-intelligence-app > Settings > Variables and Secrets: add secret `EA_TOKEN` (random, 24+ characters). Deploy.
2. MT5 on your PC > Tools > Options > Expert Advisors > tick "Allow WebRequest for listed URL" and add `https://super-intelligence-app.kbfoundationconsortium.workers.dev`.
3. File > Open Data Folder > MQL5 > Experts: copy `SuperIntelligenceEA.mq5`. Open MetaEditor (F4), open the file, press F7 (compile, 0 errors).
4. Drag the EA onto any chart. Set Token = your EA_TOKEN. Keep AllowTrading = false first and watch the Experts tab log signals.
5. When the log looks right, set AllowTrading = true and turn on Algo Trading. Works on demo and live accounts (set DemoOnly = true to block live).
Never put your MT5 password anywhere. The EA only reads the feed.
