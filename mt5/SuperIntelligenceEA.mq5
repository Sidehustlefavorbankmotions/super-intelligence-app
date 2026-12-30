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

CTrade trade;
string seen[];

bool Seen(string id){for(int i=0;i<ArraySize(seen);i++) if(seen[i]==id) return true; return false;}
void Mark(string id){int n=ArraySize(seen);ArrayResize(seen,n+1);seen[n]=id;}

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
  if(!AllowTrading) return;
  if(DemoOnly && AccountInfoInteger(ACCOUNT_TRADE_MODE)!=ACCOUNT_TRADE_MODE_DEMO){Print("Not a demo account: trade skipped");return;}
  if(OpenCount()>=MaxOpen){Print("Max open reached");return;}
  if(!SymbolSelect(sym,true)){Print("Symbol not found: ",sym);return;}
  if(sl<=0||tp1<=0){Print("Missing SL/TP");return;}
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
  int p=StringFind(j,"\"signals\":["); if(p<0) return;
  int pos=p;
  while(true){
    int s=StringFind(j,"{\"id\"",pos); if(s<0) break;
    int e=StringFind(j,"}",s); if(e<0) break;
    Handle(StringSubstr(j,s,e-s+1)); pos=e+1;
  }
}
int OnInit(){EventSetTimer(MathMax(30,PollSeconds));Poll();return INIT_SUCCEEDED;}
void OnDeinit(const int r){EventKillTimer();}
void OnTimer(){Poll();}
