//+------------------------------------------------------------------+
//| Super Intelligence - Headway MT5 Telemetry Agent                 |
//| Version 1.00                                                     |
//| TELEMETRY ONLY: this EA does not place, modify or close orders.  |
//+------------------------------------------------------------------+
#property strict
#property version   "1.00"
#property description "Reports verified DEMO account metrics to the Super Intelligence dashboard. No trading functions."

input string BridgeEndpoint = "https://super-intelligence-app.kbfoundationconsortium.workers.dev/api/x?a=mt5bridge";
input string BridgeToken = "";                  // One-time token generated in the signed-in MT5 dashboard
input long   ExpectedLogin = 0;                 // Set to the Headway demo login shown in MT5
input string ExpectedServer = "Headway-Demo";
input bool   DemoOnly = true;                   // Must remain true
input int    HeartbeatSeconds = 10;
input int    HistoryPeriodDays = 90;
input int    RequestTimeoutMs = 8000;

struct PositionResult
{
   ulong  position_id;
   double net;
   bool   closed;
};

string JsonEscape(string value)
{
   StringReplace(value, "\\", "\\\\");
   StringReplace(value, "\"", "\\\"");
   StringReplace(value, "\r", "\\r");
   StringReplace(value, "\n", "\\n");
   StringReplace(value, "\t", "\\t");
   return value;
}

string JsonNumber(double value, int digits=2)
{
   if(!MathIsValidNumber(value))
      return "null";
   return DoubleToString(value, digits);
}

string TradeModeText()
{
   long mode = AccountInfoInteger(ACCOUNT_TRADE_MODE);
   if(mode == ACCOUNT_TRADE_MODE_DEMO)    return "DEMO";
   if(mode == ACCOUNT_TRADE_MODE_CONTEST) return "CONTEST";
   if(mode == ACCOUNT_TRADE_MODE_REAL)    return "REAL";
   return "UNKNOWN";
}

bool IsExpectedAccount()
{
   if(!DemoOnly)
   {
      Print("Safety stop: DemoOnly must remain true.");
      return false;
   }

   if(TradeModeText() != "DEMO")
   {
      Print("Safety stop: this EA accepts DEMO accounts only. Detected: ", TradeModeText());
      return false;
   }

   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   string server = AccountInfoString(ACCOUNT_SERVER);

   if(ExpectedLogin > 0 && login != ExpectedLogin)
   {
      Print("Safety stop: login does not match ExpectedLogin.");
      return false;
   }

   if(ExpectedServer != "" && server != ExpectedServer)
   {
      Print("Safety stop: broker server does not match ExpectedServer. Actual: ", server);
      return false;
   }

   return true;
}

void ReadFloatingMetrics(double &floating, int &openPositions)
{
   floating = 0.0;
   openPositions = 0;

   for(int i = PositionsTotal() - 1; i >= 0; --i)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0)
         continue;

      floating += PositionGetDouble(POSITION_PROFIT);
      floating += PositionGetDouble(POSITION_SWAP);
      openPositions++;
   }
}

void ReadHistoryMetrics(
   int days,
   int &closedTrades,
   int &wins,
   int &losses,
   double &winRate,
   double &netProfit,
   double &grossProfit,
   double &grossLoss,
   double &profitFactor
)
{
   closedTrades = 0;
   wins = 0;
   losses = 0;
   winRate = 0.0;
   netProfit = 0.0;
   grossProfit = 0.0;
   grossLoss = 0.0;
   profitFactor = 0.0;

   datetime toTime = TimeCurrent();
   datetime fromTime = toTime - (datetime)(MathMax(1, days) * 86400);

   if(!HistorySelect(fromTime, toTime))
   {
      Print("HistorySelect failed. Error: ", GetLastError());
      return;
   }

   PositionResult results[];
   int totalDeals = HistoryDealsTotal();

   for(int i = 0; i < totalDeals; ++i)
   {
      ulong deal = HistoryDealGetTicket(i);
      if(deal == 0)
         continue;

      ulong positionId = (ulong)HistoryDealGetInteger(deal, DEAL_POSITION_ID);
      if(positionId == 0)
         continue;

      int index = -1;
      for(int j = 0; j < ArraySize(results); ++j)
      {
         if(results[j].position_id == positionId)
         {
            index = j;
            break;
         }
      }

      if(index < 0)
      {
         index = ArraySize(results);
         ArrayResize(results, index + 1);
         results[index].position_id = positionId;
         results[index].net = 0.0;
         results[index].closed = false;
      }

      double dealNet = HistoryDealGetDouble(deal, DEAL_PROFIT)
                     + HistoryDealGetDouble(deal, DEAL_SWAP)
                     + HistoryDealGetDouble(deal, DEAL_COMMISSION);

      results[index].net += dealNet;

      long entryType = HistoryDealGetInteger(deal, DEAL_ENTRY);
      if(entryType == DEAL_ENTRY_OUT ||
         entryType == DEAL_ENTRY_OUT_BY ||
         entryType == DEAL_ENTRY_INOUT)
      {
         results[index].closed = true;
      }
   }

   for(int k = 0; k < ArraySize(results); ++k)
   {
      if(!results[k].closed)
         continue;

      double result = results[k].net;
      closedTrades++;
      netProfit += result;

      if(result > 0.0)
      {
         wins++;
         grossProfit += result;
      }
      else if(result < 0.0)
      {
         losses++;
         grossLoss += MathAbs(result);
      }
   }

   if(closedTrades > 0)
      winRate = 100.0 * (double)wins / (double)closedTrades;

   if(grossLoss > 0.0)
      profitFactor = grossProfit / grossLoss;
   else if(grossProfit > 0.0)
      profitFactor = 999999.0; // UI should understand this as no recorded gross losses in sample.
}

bool SendTelemetry()
{
   if(BridgeToken == "")
   {
      Print("BridgeToken is empty. Generate a link token in the Super Intelligence MT5 dashboard.");
      return false;
   }

   if(!IsExpectedAccount())
      return false;

   string server = AccountInfoString(ACCOUNT_SERVER);
   string currency = AccountInfoString(ACCOUNT_CURRENCY);
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   long leverage = AccountInfoInteger(ACCOUNT_LEVERAGE);

   double balance = AccountInfoDouble(ACCOUNT_BALANCE);
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   double margin = AccountInfoDouble(ACCOUNT_MARGIN);
   double freeMargin = AccountInfoDouble(ACCOUNT_MARGIN_FREE);
   double marginLevel = AccountInfoDouble(ACCOUNT_MARGIN_LEVEL);

   double floating = 0.0;
   int openPositions = 0;
   ReadFloatingMetrics(floating, openPositions);

   int closedTrades = 0, wins = 0, losses = 0;
   double winRate = 0.0, netProfit = 0.0, grossProfit = 0.0, grossLoss = 0.0, profitFactor = 0.0;
   ReadHistoryMetrics(HistoryPeriodDays, closedTrades, wins, losses,
                      winRate, netProfit, grossProfit, grossLoss, profitFactor);

   string payload = "{"
      + "\"tradeMode\":\"DEMO\""
      + ",\"login\":" + IntegerToString(login)
      + ",\"server\":\"" + JsonEscape(server) + "\""
      + ",\"currency\":\"" + JsonEscape(currency) + "\""
      + ",\"leverage\":" + IntegerToString(leverage)
      + ",\"balance\":" + JsonNumber(balance, 2)
      + ",\"equity\":" + JsonNumber(equity, 2)
      + ",\"floatingProfit\":" + JsonNumber(floating, 2)
      + ",\"margin\":" + JsonNumber(margin, 2)
      + ",\"freeMargin\":" + JsonNumber(freeMargin, 2)
      + ",\"marginLevel\":" + JsonNumber(marginLevel, 2)
      + ",\"openPositions\":" + IntegerToString(openPositions)
      + ",\"historyTrades\":" + IntegerToString(closedTrades)
      + ",\"historyWins\":" + IntegerToString(wins)
      + ",\"historyLosses\":" + IntegerToString(losses)
      + ",\"winRate\":" + JsonNumber(winRate, 2)
      + ",\"historyNetProfit\":" + JsonNumber(netProfit, 2)
      + ",\"grossProfit\":" + JsonNumber(grossProfit, 2)
      + ",\"grossLoss\":" + JsonNumber(grossLoss, 2)
      + ",\"profitFactor\":" + JsonNumber(profitFactor, 4)
      + ",\"historyPeriodDays\":" + IntegerToString(HistoryPeriodDays)
      + "}";

   char requestData[];
   int copied = StringToCharArray(payload, requestData, 0, WHOLE_ARRAY, CP_UTF8);
   if(copied <= 1)
   {
      Print("Could not encode telemetry JSON.");
      return false;
   }
   ArrayResize(requestData, copied - 1); // Remove trailing zero byte.

   char responseData[];
   string responseHeaders;
   string headers = "Content-Type: application/json\r\n"
                  + "Authorization: Bearer " + BridgeToken + "\r\n";

   ResetLastError();
   int http = WebRequest("POST", BridgeEndpoint, headers, RequestTimeoutMs,
                         requestData, responseData, responseHeaders);

   if(http == -1)
   {
      Print("Telemetry WebRequest failed. Error: ", GetLastError(),
            ". Add the Worker origin to MT5 Tools > Options > Expert Advisors > Allow WebRequest.");
      return false;
   }

   if(http < 200 || http >= 300)
   {
      Print("Telemetry rejected. HTTP status: ", http,
            ". Check DEMO account, login, server and bridge token.");
      return false;
   }

   Print("Super Intelligence telemetry accepted. Balance=", DoubleToString(balance, 2),
         " Equity=", DoubleToString(equity, 2),
         " Floating=", DoubleToString(floating, 2),
         " Positions=", openPositions,
         " Closed trades=", closedTrades);
   return true;
}

int OnInit()
{
   if(BridgeToken == "")
   {
      Print("Add the one-time BridgeToken from the signed-in Super Intelligence dashboard.");
      return INIT_PARAMETERS_INCORRECT;
   }

   if(!IsExpectedAccount())
      return INIT_FAILED;

   int seconds = HeartbeatSeconds;
   if(seconds < 5) seconds = 5;
   EventSetTimer(seconds);
   SendTelemetry();
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   EventKillTimer();
}

void OnTimer()
{
   SendTelemetry();
}

void OnTick()
{
   // Intentionally empty. This telemetry EA does not trade.
}
//+------------------------------------------------------------------+
