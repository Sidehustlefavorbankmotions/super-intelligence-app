//+------------------------------------------------------------------+
//| SuperIntelligenceNews.mq5  v1.0  Singularity News Lab            |
//| Trades red-folder (high impact) news using the MT5 built-in      |
//| economic calendar. Four bots. Very high risk, for testing and    |
//| research. Demo and live allowed. Spreads widen and slippage are  |
//| common at news time. Many prop firms ban news trading: blocked   |
//| in prop mode unless you allow it. Not financial advice.          |
//| Put it on ONE chart. Needs Algo Trading on.                      |
//+------------------------------------------------------------------+
#property copyright "Super Intelligence"
#property version   "1.00"
#property strict
#include <Trade\Trade.mqh>
#include <Canvas\Canvas.mqh>

input string FeedURL      = "https://super-intelligence-app.kbfoundationconsortium.workers.dev/api/x?a=eafeed"; // only used to find the dashboard address
input string Token        = "";        // your EA_TOKEN, needed only for the dashboard report
input bool   AllowTrading = false;     // false = watch and flash only
input bool   DemoOnly     = false;     // false = demo AND live
input long   Magic        = 20270102;
input string Pairs        = "";        // comma list as your broker names them, "ALL" = Market Watch pairs (max 12), empty = chart pair
input string SymbolSuffix = "";
input int    PreMaxSec    = 60;        // pre-news entries start this many seconds before the release
input int    PreMinSec    = 30;        // and stop this many seconds before
input int    PostWindowSec= 120;       // surprise bots trade this long after the release
input double RiskPercent  = 0.25;      // % of balance risked per trade
input int    PreTrades    = 3;         // pre-news trades per pair per bot
input double MarginBudgetPct = 50.0;   // pre-news: stop opening when margin used reaches this % of equity
input double MinMarginLevel  = 100.0;  // HARD STOP: no new trade when margin level is below this % (editable)
input bool   CloseOnFloor = false;     // true = also close everything if margin level falls below the floor
input double StopATR      = 1.0;       // stop = this x M1 ATR(14)
input double RR           = 2.0;       // target = this x stop
input double PartialAtR   = 1.0;
input double TrailATR     = 1.0;
input double StraddleATR  = 0.6;       // pending orders this x ATR above and below price
input double MaxSpreadPct = 60.0;      // skip when the spread is more than this % of the stop (news spreads are wide)
input int    MaxOpen      = 30;
input int    FerrariMax   = 15;        // News Ferrari max adds per pair
input double FerrariAddATR= 0.5;
input int    MaxHoldMin   = 30;        // close anything still open this long after the news (0 = never)
input bool   B_Straddle   = true;      // bot 1 Quantum Straddle
input bool   B_Bias       = true;      // bot 2 Vector Pre-Position
input bool   B_Chaser     = true;      // bot 3 Surprise Chaser
input bool   B_Ferrari    = true;      // bot 4 News Ferrari (adds to Chaser winners)
input bool   PropFirmMode = false;
input bool   AllowNewsInProp = false;
input bool   AlertOnSoon  = true;      // pop-up and flash when red news is near
input int    AlertMinutes = 5;
input bool   ReportToSite = true;
input bool   ShowPanel    = true;

#define NB 4
#define MAXSYM 12
#define MAXEV 16
CTrade trade;
CCanvas cv;
string PFX="SIN_";
int PX=8, PY=24;
string botName[NB]={"Quantum Straddle","Vector Pre-Position","Surprise Chaser","News Ferrari"};
string botShort[NB]={"Straddle","Bias","Chaser","Ferrari"};
bool botOn[NB];
string symN[MAXSYM]; string symBase[MAXSYM], symQuote[MAXSYM]; int nSym=0; double symAtr[MAXSYM];
ulong evId[MAXEV]; datetime evT[MAXEV]; string evCur[MAXEV], evNm[MAXEV]; bool evPre[MAXEV], evPost[MAXEV]; int nEv=0;
bool master=true, cvReady=false, alerted[MAXEV];
int fade=1, flash=0;
datetime lastCal=0, lastStats=0, lastReport=0, startTime=0;
double stFloat=0, stToday=0, st7=0, grossW=0, grossL=0; int stOpen=0, stW7=0, stL7=0, stWT=0, stLT=0;
int bOpen[NB], bW[NB], bL[NB]; double bP[NB];
color MUTED=C'150,170,190';

uint Ac(color c,int a){return ColorToARGB(c,(uchar)a);}
string Money(double v){return (v>=0?"+":"")+DoubleToString(v,2);}
color Pl(double v){return v>0?clrLime:(v<0?clrTomato:clrSilver);}
bool IsDemo(){ return AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO; }
datetime DayStart(){ MqlDateTime t; TimeToStruct(TimeCurrent(),t); t.hour=0;t.min=0;t.sec=0; return StructToTime(t); }
string AcctKind(){ if(PropFirmMode) return "PROP"; return IsDemo()?"DEMO":"LIVE"; }
bool Blocked(){ return PropFirmMode && !AllowNewsInProp; }
bool BelowFloor(){ double ml=AccountInfoDouble(ACCOUNT_MARGIN_LEVEL); return (AccountInfoDouble(ACCOUNT_MARGIN)>0 && ml<MinMarginLevel); }
int BotOfComment(string c){ for(int i=0;i<NB;i++) if(StringFind(c,"SIS NEWS|"+botShort[i])==0) return i; return -1; }

bool Rates(string sym,MqlRates &r[],int n){ ArraySetAsSeries(r,true); return CopyRates(sym,PERIOD_M1,0,n,r)>=n; }
double AtrOf(MqlRates &r[],int from,int cnt){
  double s=0;
  for(int i=from;i<from+cnt;i++) s+=MathMax(r[i].high-r[i].low,MathMax(MathAbs(r[i].high-r[i+1].close),MathAbs(r[i].low-r[i+1].close)));
  return s/cnt;
}

//--- stats ---------------------------------------------------------------
void Stats(){
  stOpen=0; stFloat=0;
  for(int k=0;k<NB;k++){ bOpen[k]=0; bW[k]=0; bL[k]=0; bP[k]=0; }
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    stOpen++; stFloat+=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    int b=BotOfComment(PositionGetString(POSITION_COMMENT)); if(b>=0) bOpen[b]++;
  }
  stToday=0; st7=0; stW7=0; stL7=0; stWT=0; stLT=0; grossW=0; grossL=0;
  datetime d0=DayStart();
  if(HistorySelect(TimeCurrent()-7*86400,TimeCurrent()+86400)){
    for(int i=0;i<HistoryDealsTotal();i++){
      ulong tk=HistoryDealGetTicket(i); if(tk==0) continue;
      if(HistoryDealGetInteger(tk,DEAL_MAGIC)!=Magic) continue;
      long en=HistoryDealGetInteger(tk,DEAL_ENTRY); if(en!=DEAL_ENTRY_OUT && en!=DEAL_ENTRY_OUT_BY && en!=DEAL_ENTRY_INOUT) continue;
      double p=HistoryDealGetDouble(tk,DEAL_PROFIT)+HistoryDealGetDouble(tk,DEAL_SWAP)+HistoryDealGetDouble(tk,DEAL_COMMISSION);
      datetime tm=(datetime)HistoryDealGetInteger(tk,DEAL_TIME);
      st7+=p; if(p>=0){stW7++; grossW+=p;} else {stL7++; grossL+=-p;}
      if(tm>=d0){stToday+=p; if(p>=0) stWT++; else stLT++;}
      int b=BotOfComment(HistoryDealGetString(tk,DEAL_COMMENT));
      if(b<0){ // the closing deal comment may be [sl]/[tp]: look up the opening deal of the position
        ulong pid=(ulong)HistoryDealGetInteger(tk,DEAL_POSITION_ID); string g="NWSRC_"+IntegerToString((long)pid);
        if(GlobalVariableCheck(g)) b=(int)GlobalVariableGet(g);
      }
      if(b>=0&&b<NB){ bP[b]+=p; if(p>=0) bW[b]++; else bL[b]++; }
    }
  }
}

//--- calendar --------------------------------------------------------------
bool RelevantCur(string cur){
  for(int i=0;i<nSym;i++) if(symBase[i]==cur||symQuote[i]==cur) return true;
  return false;
}
void LoadCalendar(){
  lastCal=TimeCurrent();
  MqlCalendarValue v[]; datetime from=TimeTradeServer()-3600, to=TimeTradeServer()+24*3600;
  int n=CalendarValueHistory(v,from,to);
  if(n<=0) return;
  // keep the state of events we already know
  ulong oId[MAXEV]; bool oPre[MAXEV], oPost[MAXEV], oAl[MAXEV]; int on=nEv;
  for(int i=0;i<nEv;i++){ oId[i]=evId[i]; oPre[i]=evPre[i]; oPost[i]=evPost[i]; oAl[i]=alerted[i]; }
  int k=0;
  for(int i=0;i<n && k<MAXEV;i++){
    MqlCalendarEvent ev; if(!CalendarEventById(v[i].event_id,ev)) continue;
    if(ev.importance!=CALENDAR_IMPORTANCE_HIGH) continue;
    MqlCalendarCountry co; string cur=""; if(CalendarCountryById(ev.country_id,co)) cur=co.currency;
    if(cur==""||!RelevantCur(cur)) continue;
    evId[k]=v[i].id; evT[k]=v[i].time; evCur[k]=cur; evNm[k]=ev.name; evPre[k]=false; evPost[k]=false; alerted[k]=false;
    for(int q=0;q<on;q++) if(oId[q]==evId[k]){ evPre[k]=oPre[q]; evPost[k]=oPost[q]; alerted[k]=oAl[q]; }
    k++;
  }
  nEv=k;
  // sort by time
  for(int a=0;a<nEv;a++) for(int b=a+1;b<nEv;b++) if(evT[b]<evT[a]){
    ulong ti=evId[a]; evId[a]=evId[b]; evId[b]=ti; datetime tt=evT[a]; evT[a]=evT[b]; evT[b]=tt;
    string ts=evCur[a]; evCur[a]=evCur[b]; evCur[b]=ts; ts=evNm[a]; evNm[a]=evNm[b]; evNm[b]=ts;
    bool tb=evPre[a]; evPre[a]=evPre[b]; evPre[b]=tb; tb=evPost[a]; evPost[a]=evPost[b]; evPost[b]=tb; tb=alerted[a]; alerted[a]=alerted[b]; alerted[b]=tb;
  }
}
int NextEvent(){ datetime now=TimeTradeServer(); for(int i=0;i<nEv;i++) if(evT[i]>=now-5) return i; return -1; }

// direction for a pair from the surprise: +1 buy, -1 sell, 0 none
int SurpriseDir(int e,int si){
  MqlCalendarValue v; if(!CalendarValueById(evId[e],v)) return 0;
  if(!v.HasActualValue()) return 0;
  int imp=(int)v.impact_type; int cd=0;
  if(imp==CALENDAR_IMPACT_POSITIVE) cd=1; else if(imp==CALENDAR_IMPACT_NEGATIVE) cd=-1; else return 0;
  if(evCur[e]==symBase[si]) return cd;
  if(evCur[e]==symQuote[si]) return -cd;
  return 0;
}

//--- trading ----------------------------------------------------------------
int OpenCount(){int n=0;for(int i=0;i<PositionsTotal();i++){ulong t=PositionGetTicket(i);if(PositionSelectByTicket(t)&&PositionGetInteger(POSITION_MAGIC)==Magic)n++;}return n;}
int CountBotSym(string sym,int bot){
  int n=0;
  for(int i=0;i<PositionsTotal();i++){ ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic||PositionGetString(POSITION_SYMBOL)!=sym) continue;
    if(BotOfComment(PositionGetString(POSITION_COMMENT))==bot) n++; }
  for(int i=0;i<OrdersTotal();i++){ ulong t=OrderGetTicket(i); if(t==0||OrderGetInteger(ORDER_MAGIC)!=Magic||OrderGetString(ORDER_SYMBOL)!=sym) continue;
    if(BotOfComment(OrderGetString(ORDER_COMMENT))==bot) n++; }
  return n;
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
bool CanTrade(bool pre){
  if(!AllowTrading||!master||Blocked()) return false;
  if(DemoOnly && !IsDemo()) return false;
  if(BelowFloor()) return false;
  if(OpenCount()>=MaxOpen) return false;
  if(pre){ double eq=AccountInfoDouble(ACCOUNT_EQUITY); if(eq>0 && AccountInfoDouble(ACCOUNT_MARGIN)/eq*100.0>=MarginBudgetPct) return false; }
  return true;
}
double MinDist(string sym){
  double pt=SymbolInfoDouble(sym,SYMBOL_POINT);
  return ((double)SymbolInfoInteger(sym,SYMBOL_TRADE_STOPS_LEVEL)+(double)SymbolInfoInteger(sym,SYMBOL_TRADE_FREEZE_LEVEL)+(double)SymbolInfoInteger(sym,SYMBOL_SPREAD)+3.0)*pt;
}
void TagNew(string sym,string cm,int bot){
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic||PositionGetString(POSITION_SYMBOL)!=sym) continue;
    if(StringFind(PositionGetString(POSITION_COMMENT),cm)!=0) continue;
    string g="NWSRC_"+IntegerToString(PositionGetInteger(POSITION_IDENTIFIER)); if(!GlobalVariableCheck(g)) GlobalVariableSet(g,(double)bot);
  }
}
bool Market(int si,int bot,int dir,string why){
  if(!CanTrade(false)) return false;
  string sym=symN[si]; double atr=symAtr[si]; if(atr<=0) return false;
  double pt=SymbolInfoDouble(sym,SYMBOL_POINT); int dg=(int)SymbolInfoInteger(sym,SYMBOL_DIGITS);
  double ask=SymbolInfoDouble(sym,SYMBOL_ASK), bid=SymbolInfoDouble(sym,SYMBOL_BID); if(ask<=0||bid<=0||pt<=0) return false;
  bool buy=dir>0; double px=buy?ask:bid, sd=MathMax(StopATR*atr,MinDist(sym));
  if(ask-bid>MaxSpreadPct/100.0*sd) return false;
  double sl=NormalizeDouble(buy?px-sd:px+sd,dg), tp=NormalizeDouble(buy?px+RR*sd:px-RR*sd,dg);
  double lots=LotsFor(sym,px,sl); if(lots<=0) return false;
  string cm="SIS NEWS|"+botShort[bot]; trade.SetExpertMagicNumber(Magic);
  bool ok=buy?trade.Buy(lots,sym,0,sl,tp,cm):trade.Sell(lots,sym,0,sl,tp,cm);
  if(!ok){ PrintFormat("%s %s failed: %s",botName[bot],sym,trade.ResultRetcodeDescription()); return false; }
  TagNew(sym,cm,bot);
  PrintFormat("%s %s %s %.2f lots (%s)",botName[bot],buy?"BUY":"SELL",sym,lots,why);
  return true;
}
bool Pending(int si,int dir){
  if(!CanTrade(true)) return false;
  string sym=symN[si]; double atr=symAtr[si]; if(atr<=0) return false;
  int dg=(int)SymbolInfoInteger(sym,SYMBOL_DIGITS);
  double ask=SymbolInfoDouble(sym,SYMBOL_ASK), bid=SymbolInfoDouble(sym,SYMBOL_BID); if(ask<=0||bid<=0) return false;
  double off=MathMax(StraddleATR*atr,MinDist(sym)), sd=MathMax(StopATR*atr,MinDist(sym));
  bool buy=dir>0; double px=NormalizeDouble(buy?ask+off:bid-off,dg);
  double sl=NormalizeDouble(buy?px-sd:px+sd,dg), tp=NormalizeDouble(buy?px+RR*sd:px-RR*sd,dg);
  double lots=LotsFor(sym,px,sl); if(lots<=0) return false;
  string cm="SIS NEWS|Straddle"; trade.SetExpertMagicNumber(Magic);
  bool ok=buy?trade.BuyStop(lots,px,sym,sl,tp,ORDER_TIME_GTC,0,cm):trade.SellStop(lots,px,sym,sl,tp,ORDER_TIME_GTC,0,cm);
  if(!ok) PrintFormat("Straddle %s failed: %s",sym,trade.ResultRetcodeDescription());
  return ok;
}
// short trend bias from M5 EMA20 vs EMA50 style: compare two SMAs on M1 closes
int BiasDir(string sym){
  MqlRates r[]; ArraySetAsSeries(r,true); if(CopyRates(sym,PERIOD_M1,0,61,r)<61) return 0;
  double a=0,b=0; for(int i=1;i<=10;i++) a+=r[i].close; a/=10; for(int i=1;i<=60;i++) b+=r[i].close; b/=60;
  double atr=AtrOf(r,1,14); if(atr<=0) return 0;
  if(a-b>0.3*atr) return 1; if(b-a>0.3*atr) return -1; return 0;
}

// red news inside the pre-news window
void PreNews(int e){
  evPre[e]=true;
  PrintFormat("PRE-NEWS %s %s in %d s",evCur[e],evNm[e],(int)(evT[e]-TimeTradeServer()));
  for(int si=0;si<nSym;si++){
    if(evCur[e]!=symBase[si]&&evCur[e]!=symQuote[si]) continue;
    if(botOn[0]){ for(int k=0;k<PreTrades;k++){ if(CountBotSym(symN[si],0)>=PreTrades*2) break; Pending(si,1); Pending(si,-1); } }
    if(botOn[1]){ int d=BiasDir(symN[si]); if(d!=0) for(int k=0;k<PreTrades;k++){ if(!CanTrade(true)) break; if(CountBotSym(symN[si],1)>=PreTrades) break; Market(si,1,d,"pre-news bias"); } }
  }
}
void PostNews(int e){
  int any=0;
  for(int si=0;si<nSym;si++){
    if(evCur[e]!=symBase[si]&&evCur[e]!=symQuote[si]) continue;
    int d=SurpriseDir(e,si); if(d==0) continue; any++;
    if(botOn[2] && CountBotSym(symN[si],2)==0) Market(si,2,d,"surprise: "+evNm[e]);
  }
  if(any>0) evPost[e]=true;
}
// Ferrari adds to Chaser winners while the margin floor holds
void ManageFerrari(int si){
  if(!botOn[3]||!botOn[2]||!AllowTrading||!master||Blocked()||BelowFloor()) return;
  string sym=symN[si]; double atr=symAtr[si]; if(atr<=0) return;
  int cnt=0, dir=0; double lastPx=0; datetime lastTm=0;
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic||PositionGetString(POSITION_SYMBOL)!=sym) continue;
    int b=BotOfComment(PositionGetString(POSITION_COMMENT)); if(b!=2&&b!=3) continue;
    cnt++; dir=(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY)?1:-1;
    datetime pt=(datetime)PositionGetInteger(POSITION_TIME); if(pt>=lastTm){lastTm=pt; lastPx=PositionGetDouble(POSITION_PRICE_OPEN);}
  }
  if(cnt==0) return;
  int fc=CountBotSym(sym,3); if(fc>=FerrariMax) return;
  if(TimeCurrent()-lastTm<5) return;
  double bid=SymbolInfoDouble(sym,SYMBOL_BID), ask=SymbolInfoDouble(sym,SYMBOL_ASK);
  double mv=(dir>0)?(bid-lastPx):(lastPx-ask);
  if(mv<FerrariAddATR*atr) return;
  // only inside the hold window of a recent event for this pair
  bool recent=false; datetime nowS=TimeTradeServer();
  for(int e=0;e<nEv;e++) if((evCur[e]==symBase[si]||evCur[e]==symQuote[si]) && nowS>=evT[e] && nowS-evT[e]<= (MaxHoldMin>0?MaxHoldMin*60:3600)) recent=true;
  if(!recent) return;
  Market(si,3,dir,"Ferrari add");
}

//--- management ----------------------------------------------------------------
bool MoveSL(ulong t,double newSl){
  if(!PositionSelectByTicket(t)) return false;
  string s=PositionGetString(POSITION_SYMBOL); double pt=SymbolInfoDouble(s,SYMBOL_POINT);
  double mn=(double)SymbolInfoInteger(s,SYMBOL_TRADE_STOPS_LEVEL)*pt; int dg=(int)SymbolInfoInteger(s,SYMBOL_DIGITS);
  bool buy=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY; double cur=SymbolInfoDouble(s,buy?SYMBOL_BID:SYMBOL_ASK), sl=PositionGetDouble(POSITION_SL);
  newSl=NormalizeDouble(newSl,dg);
  if(buy && (newSl<=sl || cur-newSl<mn)) return false;
  if(!buy && ((sl>0 && newSl>=sl) || newSl-cur<mn)) return false;
  trade.SetExpertMagicNumber(Magic);
  return trade.PositionModify(t,newSl,PositionGetDouble(POSITION_TP));
}
void CloseAll(bool onlyProfit){
  trade.SetExpertMagicNumber(Magic);
  for(int i=PositionsTotal()-1;i>=0;i--){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    if(onlyProfit && PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP)<=0) continue;
    if(!trade.PositionClose(t)) Print("Close failed: ",trade.ResultRetcodeDescription());
  }
  if(!onlyProfit) for(int i=OrdersTotal()-1;i>=0;i--){ ulong t=OrderGetTicket(i); if(t>0&&OrderGetInteger(ORDER_MAGIC)==Magic) trade.OrderDelete(t); }
}
void BreakEven(){
  for(int i=PositionsTotal()-1;i>=0;i--){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    if(PositionGetDouble(POSITION_PROFIT)<=0) continue;
    MoveSL(t,PositionGetDouble(POSITION_PRICE_OPEN));
  }
}
int SymIndex(string s){ for(int i=0;i<nSym;i++) if(symN[i]==s) return i; return -1; }
void Manage(){
  datetime nowS=TimeTradeServer();
  // pending orders: delete old ones, and delete the opposite side once one side has filled
  for(int i=OrdersTotal()-1;i>=0;i--){
    ulong t=OrderGetTicket(i); if(t==0||OrderGetInteger(ORDER_MAGIC)!=Magic) continue;
    string sym=OrderGetString(ORDER_SYMBOL); bool old=(TimeCurrent()-(datetime)OrderGetInteger(ORDER_TIME_SETUP)>(PreMaxSec+PostWindowSec+60));
    bool filled=(CountBotSym(sym,0)>0); int nPos=0;
    for(int k=0;k<PositionsTotal();k++){ ulong pt=PositionGetTicket(k); if(PositionSelectByTicket(pt)&&PositionGetInteger(POSITION_MAGIC)==Magic&&PositionGetString(POSITION_SYMBOL)==sym&&BotOfComment(PositionGetString(POSITION_COMMENT))==0) nPos++; }
    if(old || nPos>0){ trade.SetExpertMagicNumber(Magic); trade.OrderDelete(t); }
  }
  for(int i=PositionsTotal()-1;i>=0;i--){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    string sym=PositionGetString(POSITION_SYMBOL); int si=SymIndex(sym);
    // remember which bot opened it
    int b=BotOfComment(PositionGetString(POSITION_COMMENT));
    string gs="NWSRC_"+IntegerToString(PositionGetInteger(POSITION_IDENTIFIER)); if(b>=0&&!GlobalVariableCheck(gs)) GlobalVariableSet(gs,(double)b);
    if(MaxHoldMin>0 && TimeCurrent()-(datetime)PositionGetInteger(POSITION_TIME)>MaxHoldMin*60){ trade.SetExpertMagicNumber(Magic); trade.PositionClose(t); continue; }
    string kr="NWR_"+IntegerToString((long)t), kp="NWP_"+IntegerToString((long)t);
    bool buy=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY;
    double op=PositionGetDouble(POSITION_PRICE_OPEN), sl=PositionGetDouble(POSITION_SL);
    if(!GlobalVariableCheck(kr)){ if(sl>0) GlobalVariableSet(kr,MathAbs(op-sl)); continue; }
    double r0=GlobalVariableGet(kr); if(r0<=0) continue;
    double bid=SymbolInfoDouble(sym,SYMBOL_BID), ask=SymbolInfoDouble(sym,SYMBOL_ASK), pd=buy?(bid-op):(op-ask);
    if(!GlobalVariableCheck(kp)){
      if(pd>=PartialAtR*r0){
        double vol=PositionGetDouble(POSITION_VOLUME), st=SymbolInfoDouble(sym,SYMBOL_VOLUME_STEP), mn=SymbolInfoDouble(sym,SYMBOL_VOLUME_MIN);
        double half=MathFloor(vol/2.0/st)*st; trade.SetExpertMagicNumber(Magic);
        if(half>=mn && vol-half>=mn) trade.PositionClosePartial(t,half);
        GlobalVariableSet(kp,1);
        if(PositionSelectByTicket(t)) MoveSL(t,op);
      }
    } else if(si>=0 && symAtr[si]>0 && PositionSelectByTicket(t)) MoveSL(t,buy?bid-TrailATR*symAtr[si]:ask+TrailATR*symAtr[si]);
  }
  if(CloseOnFloor && BelowFloor() && OpenCount()>0){ Print("Margin level under the floor: closing everything."); CloseAll(false); }
}

//--- report -----------------------------------------------------------------
string JS(string t){ StringReplace(t,"\\","/"); StringReplace(t,"\""," "); StringReplace(t,"\r"," "); StringReplace(t,"\n"," "); return t; }
string Nm(double v){ return DoubleToString(v,2); }
string StateNow(){
  bool algo=(bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED)&&(bool)MQLInfoInteger(MQL_TRADE_ALLOWED);
  if(Blocked()) return "BLOCKED - prop mode";
  if(!AllowTrading||!algo) return !algo?"OFF - Algo Trading is off":"WATCHING (log only)";
  if(!master) return "STOPPED from panel";
  if(BelowFloor()) return "STOPPED - margin floor";
  int e=NextEvent();
  if(stOpen>0) return "RUNNING "+IntegerToString(stOpen)+" trade(s)";
  if(e>=0) return "WAITING for news "+IntegerToString((int)((evT[e]-TimeTradeServer())/60))+" min";
  return "WAITING - no red news ahead";
}
void Report(){
  if(!ReportToSite||Token=="") return;
  lastReport=TimeCurrent();
  string url=FeedURL; StringReplace(url,"a=eafeed","a=eareport"); if(StringFind(url,"eareport")<0) return;
  string login=IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)); string l4="****"+StringSubstr(login,MathMax(0,StringLen(login)-4));
  int n7=stW7+stL7; double pf=grossL>0?grossW/grossL:(grossW>0?99:0), eq=AccountInfoDouble(ACCOUNT_EQUITY);
  string j="{\"ea\":\"NEWS\",";
  j+="\"login\":\""+l4+"\",\"server\":\""+JS(AccountInfoString(ACCOUNT_SERVER))+"\",\"company\":\""+JS(AccountInfoString(ACCOUNT_COMPANY))+"\",";
  j+="\"kind\":\""+AcctKind()+"\",\"ccy\":\""+JS(AccountInfoString(ACCOUNT_CURRENCY))+"\",\"version\":\"N1.0\",\"state\":\""+JS(StateNow())+"\",";
  j+="\"mode\":\"News lab\",\"risk\":\"INPUT\",\"paused\":"+(master?"false":"true")+",\"trading\":"+(AllowTrading?"true":"false")+",";
  j+="\"balance\":"+Nm(AccountInfoDouble(ACCOUNT_BALANCE))+",\"equity\":"+Nm(eq)+",\"margin\":"+Nm(AccountInfoDouble(ACCOUNT_MARGIN))+",\"free\":"+Nm(AccountInfoDouble(ACCOUNT_MARGIN_FREE))+",\"level\":"+Nm(AccountInfoDouble(ACCOUNT_MARGIN_LEVEL))+",";
  j+="\"floating\":"+Nm(stFloat)+",\"open\":"+IntegerToString(stOpen)+",\"today\":"+Nm(stToday)+",\"wT\":"+IntegerToString(stWT)+",\"lT\":"+IntegerToString(stLT)+",";
  j+="\"p7\":"+Nm(st7)+",\"w7\":"+IntegerToString(stW7)+",\"l7\":"+IntegerToString(stL7)+",\"pf\":"+Nm(pf)+",";
  j+="\"openRisk\":0,\"marginUsed\":"+Nm(eq>0?AccountInfoDouble(ACCOUNT_MARGIN)/eq*100.0:0)+",\"dayLoss\":0,\"dayLimit\":0,\"seenToday\":0,\"tradedToday\":0,\"pos\":[";
  int shown=0;
  for(int i=0;i<PositionsTotal()&&shown<25;i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    int b=BotOfComment(PositionGetString(POSITION_COMMENT)); if(b<0) b=0;
    if(shown>0) j+=",";
    j+="{\"s\":\""+JS(PositionGetString(POSITION_SYMBOL))+"\",\"d\":\""+(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY?"buy":"sell")+"\",\"l\":"+Nm(PositionGetDouble(POSITION_VOLUME))+",\"p\":"+Nm(PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP))+",\"src\":\""+JS(botName[b])+"\"}";
    shown++;
  }
  j+="],\"src\":[";
  for(int i=0;i<NB;i++){ if(i>0) j+=","; j+="{\"n\":\""+JS(botName[i])+"\",\"o\":"+IntegerToString(bOpen[i])+",\"w\":"+IntegerToString(bW[i])+",\"l\":"+IntegerToString(bL[i])+",\"p\":"+Nm(bP[i])+"}"; }
  j+="],\"curve\":[],\"limits\":[{\"n\":\"Margin level floor %\",\"on\":true,\"v\":\""+DoubleToString(MinMarginLevel,0)+"\"},{\"n\":\"Pre-news margin budget %\",\"on\":true,\"v\":\""+DoubleToString(MarginBudgetPct,0)+"\"}]}";
  char post[], res[]; string hdr="Content-Type: application/json\r\n", rh;
  int len=StringToCharArray(j,post,0,WHOLE_ARRAY,CP_UTF8); if(len>0) ArrayResize(post,len-1);
  int code=WebRequest("POST",url+"&t="+Token,hdr,8000,post,res,rh);
  if(code!=200) PrintFormat("Dashboard report failed (%d)",code);
}

//--- panel ---------------------------------------------------------------------
int CardA(){ return fade==0?135:(fade==1?232:75); }
void Tx(int x,int y,string t,color c,int sz=8){ cv.FontSet("Segoe UI",-sz*10); cv.TextOut(x,y,t,Ac(c,255)); }
void TxR(int x,int y,string t,color c,int sz=8){ cv.FontSet("Segoe UI",-sz*10); cv.TextOut(x,y,t,Ac(c,255),TA_RIGHT|TA_TOP); }
void TxC(int x,int y,string t,color c,int sz=8){ cv.FontSet("Segoe UI",-sz*10); cv.TextOut(x,y,t,Ac(c,255),TA_CENTER|TA_TOP); }
string Fit(string t,int maxw,int sz){ cv.FontSet("Segoe UI",-sz*10); while(StringLen(t)>2 && cv.TextWidth(t)>maxw) t=StringSubstr(t,0,StringLen(t)-1); return t; }
void Bt(string id,int x,int y,int w,int h,string t,color bg,color fg=clrWhite){
  string n=PFX+"b_"+id;
  if(ObjectFind(0,n)<0){
    ObjectCreate(0,n,OBJ_BUTTON,0,0,0);
    ObjectSetInteger(0,n,OBJPROP_SELECTABLE,false); ObjectSetInteger(0,n,OBJPROP_ZORDER,10);
    ObjectSetString(0,n,OBJPROP_FONT,"Segoe UI"); ObjectSetInteger(0,n,OBJPROP_FONTSIZE,8);
  }
  ObjectSetInteger(0,n,OBJPROP_XDISTANCE,PX+x); ObjectSetInteger(0,n,OBJPROP_YDISTANCE,PY+y);
  ObjectSetInteger(0,n,OBJPROP_XSIZE,w); ObjectSetInteger(0,n,OBJPROP_YSIZE,h);
  ObjectSetString(0,n,OBJPROP_TEXT,t); ObjectSetInteger(0,n,OBJPROP_BGCOLOR,bg);
  ObjectSetInteger(0,n,OBJPROP_COLOR,fg); ObjectSetInteger(0,n,OBJPROP_BORDER_COLOR,C'80,110,160');
}
void Card(int x,int y,int w,int h,string title){
  int a=CardA();
  cv.FillRectangle(x,y,x+w,y+h,Ac(C'10,28,40',a));
  cv.Rectangle(x,y,x+w,y+h,Ac(C'40,150,180',235));
  cv.FillRectangle(x+1,y+1,x+w-1,y+14,Ac(C'20,90,115',MathMin(255,a+20)));
  Tx(x+6,y+1,title,C'190,240,255',7);
}
void KV(int x,int y,int w,string k,string v,color vc,int sz=8){ Tx(x,y,k,MUTED,sz); TxR(x+w,y,Fit(v,w*70/100,sz),vc,sz); }
string Cd(int s){ if(s<0) s=0; if(s>=3600) return IntegerToString(s/3600)+"h "+IntegerToString((s%3600)/60)+"m"; return IntegerToString(s/60)+"m "+IntegerToString(s%60)+"s"; }

void Panel(){
  if(!ShowPanel) return;
  string state=StateNow(); color sc=clrLime;
  if(StringFind(state,"OFF")==0||StringFind(state,"BLOCKED")==0||StringFind(state,"STOPPED")==0) sc=clrTomato; else if(StringFind(state,"WATCHING")==0) sc=clrOrange;
  int W=300,H=560;
  if(!cvReady){
    if(!cv.CreateBitmapLabel(PFX+"cv",PX,PY,W,H,COLOR_FORMAT_ARGB_NORMALIZE)){Print("Panel canvas failed to create");return;}
    ObjectSetInteger(0,PFX+"cv",OBJPROP_SELECTABLE,false); cvReady=true;
  }
  int e=NextEvent(); int secs=(e>=0)?(int)(evT[e]-TimeTradeServer()):999999;
  bool soon=(e>=0&&secs<=AlertMinutes*60); flash=1-flash;
  cv.Erase(Ac(clrBlack,0));
  int ba=fade==0?110:(fade==1?238:55);
  cv.FillRectangle(0,0,W-1,H-1,Ac(C'6,16,24',ba));
  color bc=(soon&&flash)?C'255,60,60':C'60,170,200';
  cv.Rectangle(0,0,W-1,H-1,Ac(bc,245)); cv.Rectangle(1,1,W-2,H-2,Ac(bc,200));
  cv.FillRectangle(2,2,W-3,24,Ac(C'14,80,105',250));
  Tx(8,4,"SINGULARITY NEWS LAB",clrWhite,10);
  color kc=PropFirmMode?C'150,100,230':(IsDemo()?C'40,120,200':C'200,90,40');
  cv.FillRectangle(W-72,4,W-6,22,Ac(kc,255)); TxC(W-39,6,AcctKind(),clrWhite,8);
  Tx(8,29,"Red-folder news · MT5 calendar",C'170,220,235',7);
  Tx(8,41,state,sc,10);
  // next event card
  int y=62,x=4,w=W-8;
  Card(x,y,w,64,"NEXT RED NEWS");
  if(e>=0){
    color cc=soon?(flash?C'255,90,90':C'255,200,60'):clrWhite;
    Tx(x+6,y+18,Fit(evCur[e]+"  "+evNm[e],w-12,8),clrWhite,8);
    Tx(x+6,y+34,Cd(secs),cc,14);
    TxR(x+w-6,y+40,TimeToString(evT[e],TIME_MINUTES)+" server",MUTED,7);
  } else Tx(x+6,y+26,"No red news ahead for your pairs",MUTED,8);
  y+=70;
  int h2=20+MathMin(nEv,4)*13+4; Card(x,y,w,h2,"UPCOMING (24h)");
  int yy=y+18, shown=0;
  for(int i=0;i<nEv&&shown<4;i++){ if(evT[i]<TimeTradeServer()-60) continue; Tx(x+6,yy,Fit(TimeToString(evT[i],TIME_MINUTES)+" "+evCur[i]+" "+evNm[i],w-12,7),C'200,225,235',7); yy+=13; shown++; }
  y+=h2+6;
  int h3=20+NB*30+4; Card(x,y,w,h3,"BOTS   on / off");
  yy=y+19;
  for(int i=0;i<NB;i++){
    Tx(x+6,yy+1,Fit(botName[i],w-100,8),botOn[i]?clrWhite:clrGray,8);
    Tx(x+6,yy+14,IntegerToString(bOpen[i])+" open · "+IntegerToString(bW[i])+"W/"+IntegerToString(bL[i])+"L · "+Money(bP[i]),Pl(bP[i]),7);
    Bt("b"+IntegerToString(i),x+w-52,yy,46,24,botOn[i]?"ON":"off",botOn[i]?C'30,120,80':C'70,70,80');
    yy+=30;
  }
  y+=h3+6;
  Card(x,y,w,78,"ACCOUNT");
  double ml=AccountInfoDouble(ACCOUNT_MARGIN_LEVEL), eq=AccountInfoDouble(ACCOUNT_EQUITY);
  KV(x+6,y+19,w-12,"Floating / today",Money(stFloat)+" / "+Money(stToday),Pl(stFloat));
  KV(x+6,y+34,w-12,"Margin level (floor "+DoubleToString(MinMarginLevel,0)+"%)",ml>0?DoubleToString(ml,0)+"%":"-",BelowFloor()?clrTomato:clrWhite);
  KV(x+6,y+49,w-12,"Margin used (budget "+DoubleToString(MarginBudgetPct,0)+"%)",DoubleToString(eq>0?AccountInfoDouble(ACCOUNT_MARGIN)/eq*100.0:0,1)+"%",clrWhite);
  KV(x+6,y+64,w-12,"7 days",Money(st7)+"  W"+IntegerToString(stW7)+"/L"+IntegerToString(stL7),Pl(st7));
  int bw=(W-8-3*2)/3, y0=H-60;
  Bt("ca",4,y0,bw,25,"Close all",C'165,45,45'); Bt("cp",4+bw+2,y0,bw,25,"Close profit",C'30,120,80'); Bt("be",4+2*(bw+2),y0,bw,25,"SL to B/E",C'30,90,160');
  Bt("ms",4,y0+28,bw,25,master?"STOP bots":"START bots",master?C'170,110,25':C'30,120,80'); Bt("fd",4+bw+2,y0+28,bw,25,"Fade",C'50,70,100'); Bt("rp",4+2*(bw+2),y0+28,bw,25,"Send report",C'50,70,100');
  cv.Update(); ChartRedraw();
}
void KillPanel(){ ObjectsDeleteAll(0,PFX+"b_"); if(cvReady){ cv.Destroy(); cvReady=false; } ObjectsDeleteAll(0,PFX); }
void SaveUI(){ for(int i=0;i<NB;i++) GlobalVariableSet("SIN_BOT"+IntegerToString(i),botOn[i]?1:0); GlobalVariableSet("SIN_FADE",fade); GlobalVariableSet("SIN_MASTER",master?1:0); }
void Act(string id){
  if(id=="ca") CloseAll(false); else if(id=="cp") CloseAll(true); else if(id=="be") BreakEven();
  else if(id=="ms") master=!master; else if(id=="fd") fade=(fade+1)%3; else if(id=="rp"){ Stats(); Report(); }
  else if(StringLen(id)==2 && StringSubstr(id,0,1)=="b"){ int k=(int)StringToInteger(StringSubstr(id,1,1)); if(k>=0&&k<NB) botOn[k]=!botOn[k]; }
  SaveUI(); Stats(); Panel();
}
void OnChartEvent(const int id,const long &l,const double &d,const string &s){
  if(id!=CHARTEVENT_OBJECT_CLICK) return;
  string pre=PFX+"b_"; if(StringFind(s,pre)!=0) return;
  ObjectSetInteger(0,s,OBJPROP_STATE,false);
  Act(StringSubstr(s,StringLen(pre)));
}

//--- init and timer ----------------------------------------------------------
int OnInit(){
  nSym=0;
  if(Pairs=="ALL"){
    int tot=SymbolsTotal(true);
    for(int i=0;i<tot && nSym<MAXSYM;i++){ string s=SymbolName(i,true); string b=SymbolInfoString(s,SYMBOL_CURRENCY_BASE); if(StringLen(b)!=3) continue; symN[nSym]=s; nSym++; }
  } else {
    string list=Pairs; if(list=="") list=_Symbol;
    string parts[]; int n=StringSplit(list,',',parts);
    for(int i=0;i<n && nSym<MAXSYM;i++){
      string s=parts[i]; StringTrimLeft(s); StringTrimRight(s); if(s=="") continue;
      if(Pairs!="" && SymbolSuffix!="") s=s+SymbolSuffix;
      if(!SymbolSelect(s,true)){ PrintFormat("Pair not found, skipped: %s",s); continue; }
      symN[nSym]=s; nSym++;
    }
  }
  if(nSym==0){ Print("No valid pairs"); return INIT_FAILED; }
  for(int i=0;i<nSym;i++){ symBase[i]=SymbolInfoString(symN[i],SYMBOL_CURRENCY_BASE); symQuote[i]=SymbolInfoString(symN[i],SYMBOL_CURRENCY_PROFIT); symAtr[i]=0; }
  botOn[0]=B_Straddle; botOn[1]=B_Bias; botOn[2]=B_Chaser; botOn[3]=B_Ferrari;
  if(GlobalVariableCheck("SIN_FADE")) fade=(int)GlobalVariableGet("SIN_FADE"); if(fade<0||fade>2) fade=1;
  PrintFormat("SuperIntelligenceNews 1.0 started. Pairs=%d AllowTrading=%s MarginFloor=%.0f%%",nSym,AllowTrading?"true":"false",MinMarginLevel);
  if(Blocked()) Print("News trading is blocked because PropFirmMode is true.");
  startTime=TimeCurrent();
  EventSetMillisecondTimer(500);
  LoadCalendar(); Stats(); Panel();
  return INIT_SUCCEEDED;
}
void OnDeinit(const int r){EventKillTimer();KillPanel();}
int tmr=0;
void OnTimer(){
  tmr++;
  if(tmr%2==0){
    for(int i=0;i<nSym;i++){ MqlRates r[]; if(Rates(symN[i],r,40)) symAtr[i]=AtrOf(r,1,14); }
  }
  if(TimeCurrent()-lastCal>=300) LoadCalendar();
  datetime nowS=TimeTradeServer();
  for(int e=0;e<nEv;e++){
    int toGo=(int)(evT[e]-nowS);
    if(AlertOnSoon && !alerted[e] && toGo>0 && toGo<=AlertMinutes*60){ alerted[e]=true; Alert("Red news in ",toGo/60," min: ",evCur[e]," ",evNm[e]); }
    if(!evPre[e] && toGo<=PreMaxSec && toGo>=PreMinSec) PreNews(e);
    if(!evPost[e] && toGo<=0 && -toGo<=PostWindowSec) PostNews(e);
  }
  for(int i=0;i<nSym;i++) ManageFerrari(i);
  Manage();
  if(TimeCurrent()-lastStats>=5){ Stats(); lastStats=TimeCurrent(); }
  if(TimeCurrent()-lastReport>=600 && TimeCurrent()-startTime>=25) Report();
  if(tmr%2==0) Panel();
}
