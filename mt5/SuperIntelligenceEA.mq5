//+------------------------------------------------------------------+
//| SuperIntelligenceEA.mq5                                          |
//| Polls the Super Intelligence feed and (optionally) mirrors signals |
//| signals on demo or live accounts. Trading is risky. Not financial advice. |
//| Put the token in the EA inputs only. Never share it.             |
//+------------------------------------------------------------------+
#property copyright "Super Intelligence"
#property version   "1.00"
#property strict
#include <Trade\Trade.mqh>

input string FeedURL      = "https://super-intelligence-app.kbfoundationconsortium.workers.dev/api/x?a=eafeed";
input string Token        = "";        // your EA_TOKEN (keep private)
input bool   AllowTrading = false;     // false = only log signals, true = place trades
input bool   DemoOnly     = false;     // false = demo AND live accounts; true = refuse live
input double RiskPercent  = 0.5;       // % of balance risked per trade
input int    PollSeconds  = 60;
input string SymbolSuffix = "";        // e.g. "m" or ".pro" if your broker adds one
input long   Magic        = 20261230;
input int    MaxOpen      = 5;
input double MaxDeviationPct = 0.5;   // skip a signal if your broker price is further than this % from the signal entry
input bool   TestTrade    = false;     // true = open ONE minimum-lot test trade on this chart (needs AllowTrading = true)

CTrade trade;
int polls=0;
/* GlobalVariables are shared by every chart, so the same signal is never traded twice even if the EA is on several charts */
bool Seen(string id){return GlobalVariableCheck("SI_"+id);}
void Mark(string id){GlobalVariableSet("SI_"+id,(double)TimeCurrent());}

string Field(string j,string key){
  string k="\""+key+"\":";int p=StringFind(j,k); if(p<0) return "";
  p+=StringLen(k); if(StringSubstr(j,p,1)=="\"") {p++; int e=StringFind(j,"\"",p); return StringSubstr(j,p,e-p);}
  int e1=StringFind(j,",",p), e2=StringFind(j,"}",p), e3=StringFind(j,"]",p);
  int e=e1; if(e<0||(e2>=0&&e2<e)) e=e2; if(e<0||(e3>=0&&e3<e)) e=e3;
  return StringSubstr(j,p,e-p);
}
string MapSymbol(string s){
  if(s=="GOLD") s="XAUUSD"; if(s=="SILVER") s="XAGUSD"; if(s=="BTC") s="BTCUSD";
  return s+SymbolSuffix;
}
double LotsFor(string sym,double entry,double sl){
  double risk=AccountInfoDouble(ACCOUNT_BALANCE)*RiskPercent/100.0;
  double tv=SymbolInfoDouble(sym,SYMBOL_TRADE_TICK_VALUE), ts=SymbolInfoDouble(sym,SYMBOL_TRADE_TICK_SIZE);
  if(tv<=0||ts<=0) return 0;
  double perLot=MathAbs(entry-sl)/ts*tv; if(perLot<=0) return 0;
  double step=SymbolInfoDouble(sym,SYMBOL_VOLUME_STEP), mn=SymbolInfoDouble(sym,SYMBOL_VOLUME_MIN), mx=SymbolInfoDouble(sym,SYMBOL_VOLUME_MAX);
  double lots=MathFloor(risk/perLot/step)*step;
  return MathMax(mn,MathMin(mx,lots));
}
int OpenCount(){int n=0;for(int i=0;i<PositionsTotal();i++){ulong t=PositionGetTicket(i);if(PositionSelectByTicket(t)&&PositionGetInteger(POSITION_MAGIC)==Magic)n++;}return n;}

void Handle(string o){
  string id=Field(o,"id"); if(id==""||Seen(id)) return;
  string sym=MapSymbol(Field(o,"sym")), dir=Field(o,"dir");
  double sl=StringToDouble(Field(o,"sl")), entry=StringToDouble(Field(o,"entry"));
  int tp=StringFind(o,"\"tp\":["); double tp1=0;
  if(tp>=0){string t=StringSubstr(o,tp+6); int c=StringFind(t,","); int b=StringFind(t,"]"); int e=(c>=0&&c<b)?c:b; tp1=StringToDouble(StringSubstr(t,0,e));}
  Mark(id);
  PrintFormat("Signal %s %s %s entry %.5f sl %.5f tp1 %.5f",id,sym,dir,entry,sl,tp1);
  if(!AllowTrading){Print("AllowTrading is false: signal logged only");return;}
  if(DemoOnly && AccountInfoInteger(ACCOUNT_TRADE_MODE)!=ACCOUNT_TRADE_MODE_DEMO){Print("Not a demo account: trade skipped");return;}
  if(OpenCount()>=MaxOpen){Print("Max open reached");return;}
  if(!SymbolSelect(sym,true)){Print("Symbol not found: ",sym);return;}
  if(sl<=0||tp1<=0){Print("Missing SL/TP");return;}
  double px=SymbolInfoDouble(sym,SYMBOL_BID);
  if(px>0 && entry>0 && MathAbs(px-entry)/entry*100.0>MaxDeviationPct){PrintFormat("Skipped %s: broker price %.5f is too far from signal entry %.5f",sym,px,entry);return;}
  double lots=LotsFor(sym,entry,sl); if(lots<=0){Print("Lot size failed");return;}
  trade.SetExpertMagicNumber(Magic);
  bool ok = (dir=="buy") ? trade.Buy(lots,sym,0,sl,tp1,"SI "+id) : trade.Sell(lots,sym,0,sl,tp1,"SI "+id);
  if(!ok) Print("Order failed: ",trade.ResultRetcodeDescription());
}

void Poll(){
  if(Token==""){Print("Set the Token input first");return;}
  char post[],res[]; string hdr="", rh;
  string url=FeedURL+"&t="+Token;
  int code=WebRequest("GET",url,hdr,8000,post,res,rh);
  if(code!=200){PrintFormat("Feed error %d (check Tools > Options > Expert Advisors > Allow WebRequest)",code);return;}
  string j=CharArrayToString(res,0,WHOLE_ARRAY,CP_UTF8);
  int p=StringFind(j,"\"signals\":["); if(p<0){Print("Feed reply has no signals list");return;}
  polls++; if(polls==1||polls%30==0) Print("Feed OK, reply bytes: ",StringLen(j));
  int pos=p;
  while(true){
    int s=StringFind(j,"{\"id\"",pos); if(s<0) break;
    int e=StringFind(j,"}",s); if(e<0) break;
    Handle(StringSubstr(j,s,e-s+1)); pos=e+1;
  }
}
void DoTestTrade(){
  if(!AllowTrading){Print("TestTrade needs AllowTrading = true");return;}
  if(DemoOnly && AccountInfoInteger(ACCOUNT_TRADE_MODE)!=ACCOUNT_TRADE_MODE_DEMO){Print("Not a demo account: test trade skipped");return;}
  if(GlobalVariableCheck("SI_TEST") && TimeCurrent()-(datetime)GlobalVariableGet("SI_TEST")<3600){Print("Test trade already sent in the last hour");return;}
  GlobalVariableSet("SI_TEST",(double)TimeCurrent());
  double mn=SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_MIN), ask=SymbolInfoDouble(_Symbol,SYMBOL_ASK), pt=SymbolInfoDouble(_Symbol,SYMBOL_POINT);
  long stops=SymbolInfoInteger(_Symbol,SYMBOL_TRADE_STOPS_LEVEL); double d=MathMax(300,stops+50)*pt;
  trade.SetExpertMagicNumber(Magic);
  if(trade.Buy(mn,_Symbol,0,ask-d*2,ask+d*2,"SI test")) Print("Test trade sent OK on ",_Symbol); else Print("Test trade FAILED: ",trade.ResultRetcodeDescription()," (is Algo Trading ON and the market open?)");
}
int OnInit(){
  PrintFormat("SuperIntelligenceEA started on %s. AllowTrading=%s DemoOnly=%s",_Symbol,AllowTrading?"true":"false",DemoOnly?"true":"false");
  EventSetTimer(MathMax(30,PollSeconds));Poll();if(TestTrade)DoTestTrade();return INIT_SUCCEEDED;}
void OnDeinit(const int r){EventKillTimer();}
void OnTimer(){Poll();}
