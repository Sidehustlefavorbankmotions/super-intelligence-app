//+------------------------------------------------------------------+
//| SuperIntelligenceEA.mq5  v2.0  (control center panel)            |
//| Super Intelligence Singularity Research                          |
//| Reads the Super Intelligence signal feed, optionally trades it,  |
//| and shows a transparent control panel on the chart.              |
//| Trading is risky. Results are not guaranteed. Not financial      |
//| advice. Keep your token secret. Put the EA on ONE chart only.    |
//+------------------------------------------------------------------+
#property copyright "Super Intelligence"
#property version   "2.00"
#property strict
#include <Trade\Trade.mqh>
#include <Canvas\Canvas.mqh>

enum ENUM_SI_SRC_MODE { SM_ALL=0, SM_TIME=1, SM_CONF=2, SM_BEST=3, SM_CUSTOM=4 };
enum ENUM_SI_RISK     { RM_INPUT=0, RM_LOW=1, RM_MED=2, RM_HIGH=3, RM_AGGR=4 };

input string FeedURL      = "https://super-intelligence-app.kbfoundationconsortium.workers.dev/api/x?a=eafeed";
input string Token        = "";        // your EA_TOKEN (keep private)
input bool   AllowTrading = false;     // false = only log signals, true = place trades
input bool   DemoOnly     = true;      // safe default: refuse live accounts; explicitly change only after separate approval
input double RiskPercent  = 0.5;       // % of balance risked per trade (used when RiskMode = RM_INPUT)
input int    PollSeconds  = 60;
input string SymbolSuffix = "";        // e.g. "m" or ".pro" if your broker adds one
input long   Magic        = 20261230;
input int    MaxOpen      = 5;         // max open trades (used when RiskMode = RM_INPUT)
input double MaxDeviationPct = 0.5;    // skip a signal if broker price is further than this % from signal entry
input ENUM_SI_SRC_MODE StrategyMode = SM_ALL; // which signals to take: all, time based only, confluence only, best winners, or your own list
input string AllowedSources = "tvp,ict,si,bd,tb,cf"; // your own list for SM_CUSTOM: tvp=Technical, ict=ICT, si=Scalper/Swing, bd=Strategy Board, tb=Time based, cf=Confluence
input ENUM_SI_RISK RiskMode = RM_INPUT; // RM_LOW 0.25%/5 trades, RM_MED 0.5%/8, RM_HIGH 1%/15, RM_AGGR 2%/30 trades
input double DailyLossPct = 3.0;       // stop NEW trades when today's loss reaches this % of the day's starting balance (0 = off)
input double MinMarginLevel = 150.0;   // skip new trades when margin level falls below this % (0 = off)
input bool   UseFinalTP   = true;      // true = TP at the last signal target, false = TP1 only
input double MaxLots      = 0;         // optional cap on lots per trade (0 = off, no cap, broker maximum only)
input string CommentBrand  = "SIS Research"; // start of the trade comment (MT5 keeps 31 characters: brand|source|strategy|timeframe)
input bool   PropFirmMode = false;     // true = prop firm rules below are enforced
input double PropDailyLimitPct = 4.0;  // the firm's daily loss limit in % (example 4)
input double PropStopBufferPct = 1.0;  // stop trading this many % BEFORE the limit (4% limit and 1% buffer = stop at 3%)
input double PropLossPerTradePct = 0.5; // max % risked per trade in prop mode
input double PropMaxDDPct  = 10.0;     // the firm's overall drawdown limit in % of the starting balance
input double PropStartBalance = 0;     // starting balance of the prop account (0 = balance when the EA first ran)
input int    PropMaxOpen   = 6;        // max open trades in prop mode
input bool   PropCloseOnStop = false;  // true = also close every EA trade when the prop stop level is reached
input bool   NotifyPopup   = true;     // pop-up alerts (new trade, limits reached)
input bool   NotifyPush    = false;    // also push to the MetaTrader phone app (needs MetaQuotes ID in Tools > Options > Notifications)
input double ManualLots    = 0.01;     // starting lot size for the manual Buy and Sell buttons
input int    ManualSLPoints = 500;     // manual trade stop loss in points (0 = none)
input int    ManualTPPoints = 1000;    // manual trade take profit in points (0 = none)
input int    PanelStartView = 1;       // 0 = minimised bar, 1 = standard panel, 2 = big control center
input bool   ShowPanel    = true;
input bool   TestTrade    = false;     // true = one minimum-lot test trade on this chart (needs AllowTrading)

CTrade trade;
CCanvas cv;
string PFX="SIP_";
int PX=8, PY=24;
datetime lastPoll=0, lastOkPoll=0, lastStats=0;
int  lastHttp=0, polls=0, lastCount=0;
bool paused=false;
// settings that the panel can change while running
int  srcMode=0, riskMode=0, view=1, tab=0, fade=1;
bool propOn=false, notifyOn=true, pushOn=false, srcOn[7];
double manLots=0.01;
// panel canvas state
bool cvReady=false; int curW=0, curH=0, lastView=-1, lastTab=-1;
int fadeA[3]={0,95,170};
// statistics
double stFloat=0, stToday=0, st7=0, grossW=0, grossL=0;
int stOpen=0, stW7=0, stL7=0, stWT=0, stLT=0;
int srcOpen[7], srcSeen[7], srcW[7], srcL[7]; double srcP[7]; bool bestOk[7]; bool anyBest=false;
double curve[300]; int curveN=0;

void CloseAll(bool onlyProfit);
void BreakEven();
void SLToLastTP();

//--- small helpers ---------------------------------------------------
bool Seen(string id){return GlobalVariableCheck("SI_"+id);}
void Mark(string id){GlobalVariableSet("SI_"+id,(double)TimeCurrent());}
uint Ac(color c,int a){return ColorToARGB(c,(uchar)a);}
string Money(double v){return (v>=0?"+":"")+DoubleToString(v,2);}
color Pl(double v){return v>0?clrLime:(v<0?clrTomato:clrSilver);}

string Field(string j,string key){
  string k="\""+key+"\":";int p=StringFind(j,k); if(p<0) return "";
  p+=StringLen(k); if(StringSubstr(j,p,1)=="\"") {p++; int e=StringFind(j,"\"",p); return StringSubstr(j,p,e-p);}
  int e1=StringFind(j,",",p), e2=StringFind(j,"}",p), e3=StringFind(j,"]",p);
  int e=e1; if(e<0||(e2>=0&&e2<e)) e=e2; if(e<0||(e3>=0&&e3<e)) e=e3;
  return StringSubstr(j,p,e-p);
}
string MapSymbol(string s){ if(s=="GOLD") s="XAUUSD"; if(s=="SILVER") s="XAGUSD"; if(s=="BTC") s="BTCUSD"; return s+SymbolSuffix; }
bool IsDemo(){ return AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO; }
datetime DayStart(){ MqlDateTime t; TimeToStruct(TimeCurrent(),t); t.hour=0;t.min=0;t.sec=0; return StructToTime(t); }

int SrcIdx(string s){ if(s=="tvp")return 0; if(s=="ict")return 1; if(s=="si")return 2; if(s=="bd")return 3; if(s=="tb")return 4; if(s=="cf")return 5; return 6; }
string SrcName(int i){
  if(i==0) return "Technical"; if(i==1) return "ICT"; if(i==2) return "Scalper/Swing"; if(i==3) return "Strategy Board";
  if(i==4) return "Time based"; if(i==5) return "Confluence"; return "Manual/other";
}
string SrcOfComment(string c){
  string parts[]; int n=StringSplit(c,'|',parts);
  if(n>=2) return parts[1];
  if(StringFind(c,"tvp:")>=0) return "tvp"; if(StringFind(c,"ict:")>=0) return "ict"; if(StringFind(c,"si:")>=0) return "si";
  if(StringFind(c,"bd:")>=0) return "bd"; if(StringFind(c,"tb:")>=0) return "tb";
  return "";
}
bool SrcOk(string src){
  int i=SrcIdx(src);
  if(srcMode==0) return true;                 // all strategies, including newly published ones
  if(srcMode==1) return i==4;                 // time based only
  if(srcMode==2) return i==5;                 // confluence only
  if(srcMode==3) return (!anyBest) || (i<7 && bestOk[i]);   // best winners (all until there is enough history)
  return (i<6 && srcOn[i]);                   // your own list
}
double EffRisk(){
  double r=RiskPercent;
  if(riskMode==1) r=0.25; else if(riskMode==2) r=0.5; else if(riskMode==3) r=1.0; else if(riskMode==4) r=2.0;
  if(propOn) r=MathMin(r,PropLossPerTradePct);
  return r;
}
int EffMax(){
  int m=MaxOpen;
  if(riskMode==1) m=5; else if(riskMode==2) m=8; else if(riskMode==3) m=15; else if(riskMode==4) m=30;
  if(propOn) m=MathMin(m,PropMaxOpen);
  return m;
}
string RiskName(){ if(riskMode==1) return "LOW"; if(riskMode==2) return "MEDIUM"; if(riskMode==3) return "HIGH"; if(riskMode==4) return "AGGRESSIVE"; return "INPUT"; }
string ModeName(){ if(srcMode==1) return "TIME BASED ONLY"; if(srcMode==2) return "CONFLUENCE ONLY"; if(srcMode==3) return "BEST WINNERS"; if(srcMode==4) return "MY LIST"; return "ALL STRATEGIES"; }
string AcctKind(){ if(propOn) return "PROP"; return IsDemo()?"DEMO":"LIVE"; }

void Note(string msg){
  Print("NOTE: ",msg);
  if(notifyOn && NotifyPopup) Alert(msg);
  if(notifyOn && pushOn) SendNotification(StringSubstr(msg,0,250));
}

//--- statistics -----------------------------------------------------
double DayStartBalance(){ return AccountInfoDouble(ACCOUNT_BALANCE)-stToday; }
double DayLimitPct(){ if(propOn) return MathMax(0.1,PropDailyLimitPct-PropStopBufferPct); return DailyLossPct; }
double StartBal(){
  if(PropStartBalance>0) return PropStartBalance;
  if(!GlobalVariableCheck("SI_STARTBAL")) GlobalVariableSet("SI_STARTBAL",AccountInfoDouble(ACCOUNT_BALANCE));
  return GlobalVariableGet("SI_STARTBAL");
}
bool DailyLossHit(){
  double lim=DayLimitPct(); if(lim<=0) return false;
  double b=DayStartBalance(); if(b<=0) return false;
  return (stToday+stFloat) <= -b*lim/100.0;
}
bool MaxDDHit(){
  if(!propOn) return false;
  double sb=StartBal(); if(sb<=0) return false;
  double lim=MathMax(0.5,PropMaxDDPct-PropStopBufferPct);
  return AccountInfoDouble(ACCOUNT_EQUITY) <= sb*(1.0-lim/100.0);
}
bool RiskHit(){ return DailyLossHit() || MaxDDHit(); }

void Stats(){
  stOpen=0; stFloat=0;
  for(int k=0;k<7;k++){ srcOpen[k]=0; srcW[k]=0; srcL[k]=0; srcP[k]=0; }
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    stOpen++; stFloat+=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    int si=SrcIdx(SrcOfComment(PositionGetString(POSITION_COMMENT))); srcOpen[si]++;
  }
  stToday=0; st7=0; stW7=0; stL7=0; stWT=0; stLT=0; grossW=0; grossL=0; curveN=0;
  datetime from=TimeCurrent()-7*86400, d0=DayStart();
  if(HistorySelect(from,TimeCurrent()+86400)){
    double cum=0;
    for(int i=0;i<HistoryDealsTotal();i++){
      ulong tk=HistoryDealGetTicket(i); if(tk==0) continue;
      if(HistoryDealGetInteger(tk,DEAL_MAGIC)!=Magic) continue;
      long en=HistoryDealGetInteger(tk,DEAL_ENTRY); if(en!=DEAL_ENTRY_OUT && en!=DEAL_ENTRY_OUT_BY && en!=DEAL_ENTRY_INOUT) continue;
      double p=HistoryDealGetDouble(tk,DEAL_PROFIT)+HistoryDealGetDouble(tk,DEAL_SWAP)+HistoryDealGetDouble(tk,DEAL_COMMISSION);
      datetime tm=(datetime)HistoryDealGetInteger(tk,DEAL_TIME);
      st7+=p; if(p>=0){stW7++; grossW+=p;} else {stL7++; grossL+=-p;}
      if(tm>=d0){stToday+=p; if(p>=0) stWT++; else stLT++;}
      string pg="SISRC_"+IntegerToString(HistoryDealGetInteger(tk,DEAL_POSITION_ID));
      int si=6; if(GlobalVariableCheck(pg)) si=(int)GlobalVariableGet(pg);
      if(si<0||si>6) si=6;
      srcP[si]+=p; if(p>=0) srcW[si]++; else srcL[si]++;
      cum+=p;
      if(curveN>=300){ for(int q=1;q<300;q++) curve[q-1]=curve[q]; curveN=299; }
      curve[curveN]=cum; curveN++;
    }
  }
  anyBest=false;
  for(int k=0;k<7;k++){
    int n=srcW[k]+srcL[k];
    bestOk[k]=(n>=5 && (double)srcW[k]/n>=0.5);
    if(bestOk[k]) anyBest=true;
  }
  // one message per day when a limit is reached
  string day=TimeToString(DayStart(),TIME_DATE);
  if(DailyLossHit() && !GlobalVariableCheck("SI_NOTE_D_"+day)){
    GlobalVariableSet("SI_NOTE_D_"+day,1);
    Note(StringFormat("%s: today's loss reached the %.1f%% stop level (limit %.1f%%). New trades are stopped for today.",propOn?"PROP":"RISK",DayLimitPct(),propOn?PropDailyLimitPct:DailyLossPct));
    if(propOn && PropCloseOnStop) CloseAll(false);
  }
  if(MaxDDHit() && !GlobalVariableCheck("SI_NOTE_M_"+day)){
    GlobalVariableSet("SI_NOTE_M_"+day,1);
    Note(StringFormat("PROP: overall drawdown is close to the %.1f%% limit. New trades are stopped.",PropMaxDDPct));
    if(PropCloseOnStop) CloseAll(false);
  }
}

//--- trading --------------------------------------------------------
int OpenCount(){int n=0;for(int i=0;i<PositionsTotal();i++){ulong t=PositionGetTicket(i);if(PositionSelectByTicket(t)&&PositionGetInteger(POSITION_MAGIC)==Magic)n++;}return n;}

double LotsFor(string sym,double entry,double sl){
  double risk=AccountInfoDouble(ACCOUNT_BALANCE)*EffRisk()/100.0;
  double tv=SymbolInfoDouble(sym,SYMBOL_TRADE_TICK_VALUE), ts=SymbolInfoDouble(sym,SYMBOL_TRADE_TICK_SIZE);
  if(tv<=0||ts<=0) return 0;
  double perLot=MathAbs(entry-sl)/ts*tv; if(perLot<=0) return 0;
  double step=SymbolInfoDouble(sym,SYMBOL_VOLUME_STEP), mn=SymbolInfoDouble(sym,SYMBOL_VOLUME_MIN), mx=SymbolInfoDouble(sym,SYMBOL_VOLUME_MAX);
  double lots=MathFloor(risk/perLot/step)*step;
  if(MaxLots>0) mx=MathMin(mx,MaxLots);
  return MathMax(mn,MathMin(mx,lots));
}

ulong StoreTPs(string comment,string sym,double &tps[]){
  ulong best=0; datetime bt=0;
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i);
    if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic||PositionGetString(POSITION_SYMBOL)!=sym) continue;
    if(StringFind(PositionGetString(POSITION_COMMENT),comment)!=0) continue;
    if(GlobalVariableCheck("SIT1_"+IntegerToString((long)t))) continue;
    datetime pt=(datetime)PositionGetInteger(POSITION_TIME); if(pt>=bt){bt=pt;best=t;}
  }
  if(best==0) return 0;
  for(int k=0;k<ArraySize(tps)&&k<4;k++) GlobalVariableSet("SIT"+IntegerToString(k+1)+"_"+IntegerToString((long)best),tps[k]);
  return best;
}

string CleanTxt(string x){ StringReplace(x,"|"," "); StringReplace(x,"\""," "); return x; }

void Handle(string o){
  string id=Field(o,"id"); if(id==""||Seen(id)) return;
  string src=Field(o,"src"), snm=CleanTxt(Field(o,"nm")), stf=Field(o,"tf");
  string sym=MapSymbol(Field(o,"sym")), dir=Field(o,"dir");
  double sl=StringToDouble(Field(o,"sl")), entry=StringToDouble(Field(o,"entry"));
  double tps[]; int tp=StringFind(o,"\"tp\":[");
  if(tp>=0){ string t=StringSubstr(o,tp+6); int b=StringFind(t,"]"); string parts[]; int n=StringSplit(StringSubstr(t,0,b),',',parts); ArrayResize(tps,n); for(int i=0;i<n;i++) tps[i]=StringToDouble(parts[i]); }
  Mark(id); GlobalVariableSet("SI_LASTSIG",(double)TimeCurrent());
  int si=SrcIdx(src); srcSeen[si]++;
  double tp1=ArraySize(tps)>0?tps[0]:0, tpL=ArraySize(tps)>0?tps[ArraySize(tps)-1]:0;
  PrintFormat("Signal %s %s %s entry %.5f sl %.5f tp1 %.5f last tp %.5f",id,sym,dir,entry,sl,tp1,tpL);
  if(!AllowTrading){Print("AllowTrading is false: signal logged only");return;}
  if(paused){Print("Paused from the panel: signal logged only");return;}
  if(!SrcOk(src)){Print("Strategy ",src," is not selected (",ModeName(),"): skipped");return;}
  if(DemoOnly && !IsDemo()){Print("Not a demo account: trade skipped");return;}
  if(RiskHit()){Print("Daily loss or drawdown stop reached: no new trades");return;}
  if(OpenCount()>=EffMax()){Print("Max open reached");return;}
  double ml=AccountInfoDouble(ACCOUNT_MARGIN_LEVEL);
  if(MinMarginLevel>0 && ml>0 && ml<MinMarginLevel){PrintFormat("Margin level %.0f%% is below %.0f%%: skipped",ml,MinMarginLevel);return;}
  if(!SymbolSelect(sym,true)){Print("Symbol not found: ",sym);return;}
  if(sl<=0||tp1<=0){Print("Missing SL/TP");return;}
  double px=SymbolInfoDouble(sym,SYMBOL_BID);
  if(px>0 && entry>0 && MathAbs(px-entry)/entry*100.0>MaxDeviationPct){PrintFormat("Skipped %s: broker price %.5f is too far from signal entry %.5f",sym,px,entry);return;}
  double lots=LotsFor(sym,entry,sl); if(lots<=0){Print("Lot size failed");return;}
  // MT5 keeps only 31 characters of comment: brand|source|strategy|timeframe, the strategy name is shortened to fit
  string head=CommentBrand+"|"+src+"|", tail=(stf!=""?"|"+stf:"");
  int room=31-StringLen(head)-StringLen(tail); if(room<0){room=0;tail="";}
  string cm=head+StringSubstr(snm,0,room)+tail; if(StringLen(cm)>31) cm=StringSubstr(cm,0,31);
  trade.SetExpertMagicNumber(Magic);
  double useTp=UseFinalTP?tpL:tp1;
  bool ok=(dir=="buy")?trade.Buy(lots,sym,0,sl,useTp,cm):trade.Sell(lots,sym,0,sl,useTp,cm);
  if(!ok){ Print("Order failed: ",trade.ResultRetcodeDescription()); return; }
  ulong tk=StoreTPs(cm,sym,tps);
  if(tk>0) GlobalVariableSet("SISRC_"+IntegerToString((long)tk),(double)si);
  Note(StringFormat("SI %s %s %.2f lots (%s) SL %.5f TP %.5f",dir,sym,lots,SrcName(si),sl,useTp));
}

void Poll(){
  lastPoll=TimeCurrent();
  if(Token==""){Print("Set the Token input first");lastHttp=-2;return;}
  char post[],res[]; string hdr="", rh;
  int code=WebRequest("GET",FeedURL+"&t="+Token,hdr,8000,post,res,rh);
  lastHttp=code;
  if(code!=200){PrintFormat("Feed error %d (401 = wrong token, -1 = URL not allowed in Tools > Options > Expert Advisors, 1001 = wrong feed address)",code);return;}
  lastOkPoll=TimeCurrent();
  string j=CharArrayToString(res,0,WHOLE_ARRAY,CP_UTF8);
  int cp=StringFind(j,"\"cmd\":{");   // dashboard command (close all, break even, ...), runs once
  if(cp>=0){ string co=StringSubstr(j,cp,200); string cid=Field(co,"id"), cn=Field(co,"name");
    if(cid!="" && !Seen("cmd"+cid)){ Mark("cmd"+cid); PrintFormat("Dashboard command: %s",cn);
      if(cn=="closeall") CloseAll(false); else if(cn=="closeprofit") CloseAll(true); else if(cn=="be") BreakEven(); else if(cn=="sltp") SLToLastTP();
      else if(cn=="pause") paused=true; else if(cn=="resume") paused=false; } }
  int p=StringFind(j,"\"signals\":["); if(p<0){Print("Feed reply has no signals list");return;}
  polls++; lastCount=0; int pos=p;
  while(true){
    int s=StringFind(j,"{\"id\"",pos); if(s<0) break;
    int e=StringFind(j,"}",s); if(e<0) break;
    lastCount++; Handle(StringSubstr(j,s,e-s+1)); pos=e+1;
  }
  if(polls==1||polls%30==0) PrintFormat("Feed OK, %d running signals",lastCount);
}

//--- controls -------------------------------------------------------
void CloseAll(bool onlyProfit){
  trade.SetExpertMagicNumber(Magic);
  for(int i=PositionsTotal()-1;i>=0;i--){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    if(onlyProfit && PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP)<=0) continue;
    if(!trade.PositionClose(t)) Print("Close failed: ",trade.ResultRetcodeDescription());
  }
}
bool MoveSL(ulong t,double newSl){
  string s=PositionGetString(POSITION_SYMBOL); double pt=SymbolInfoDouble(s,SYMBOL_POINT);
  double mn=(double)SymbolInfoInteger(s,SYMBOL_TRADE_STOPS_LEVEL)*pt; int dg=(int)SymbolInfoInteger(s,SYMBOL_DIGITS);
  bool buy=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY; double cur=SymbolInfoDouble(s,buy?SYMBOL_BID:SYMBOL_ASK), sl=PositionGetDouble(POSITION_SL);
  newSl=NormalizeDouble(newSl,dg);
  if(buy && (newSl<=sl || cur-newSl<mn)) return false;
  if(!buy && ((sl>0 && newSl>=sl) || newSl-cur<mn)) return false;
  return trade.PositionModify(t,newSl,PositionGetDouble(POSITION_TP));
}
void BreakEven(){
  trade.SetExpertMagicNumber(Magic);
  for(int i=PositionsTotal()-1;i>=0;i--){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    if(PositionGetDouble(POSITION_PROFIT)<=0) continue;
    MoveSL(t,PositionGetDouble(POSITION_PRICE_OPEN));
  }
}
void SLToLastTP(){
  trade.SetExpertMagicNumber(Magic);
  for(int i=PositionsTotal()-1;i>=0;i--){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    string s=PositionGetString(POSITION_SYMBOL); bool buy=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY;
    double cur=SymbolInfoDouble(s,buy?SYMBOL_BID:SYMBOL_ASK), best=0;
    for(int k=1;k<=4;k++){
      string g="SIT"+IntegerToString(k)+"_"+IntegerToString((long)t); if(!GlobalVariableCheck(g)) continue;
      double lv=GlobalVariableGet(g); if(lv<=0) continue;
      if(buy ? cur>=lv : cur<=lv) best=lv;   // the furthest target price has already passed
    }
    if(best>0) MoveSL(t,best);
  }
}

// manual trade on the chart symbol: it uses the same magic number, so every panel button works on it too
void ManualTrade(bool buy){
  if(!AllowTrading){Note("Manual trade needs AllowTrading = true");return;}
  if(DemoOnly && !IsDemo()){Print("Not a demo account: manual trade skipped");return;}
  if(RiskHit()){Note("Manual trade blocked: the daily loss or drawdown stop is reached");return;}
  string s=_Symbol; double pt=SymbolInfoDouble(s,SYMBOL_POINT); int dg=(int)SymbolInfoInteger(s,SYMBOL_DIGITS);
  double mn=(double)SymbolInfoInteger(s,SYMBOL_TRADE_STOPS_LEVEL)*pt+10*pt;
  double ask=SymbolInfoDouble(s,SYMBOL_ASK), bid=SymbolInfoDouble(s,SYMBOL_BID);
  double sld=ManualSLPoints>0?MathMax(ManualSLPoints*pt,mn):0, tpd=ManualTPPoints>0?MathMax(ManualTPPoints*pt,mn):0;
  double px=buy?ask:bid, sl=0, tp=0;
  if(sld>0) sl=NormalizeDouble(buy?px-sld:px+sld,dg);
  if(tpd>0) tp=NormalizeDouble(buy?px+tpd:px-tpd,dg);
  double mnL=SymbolInfoDouble(s,SYMBOL_VOLUME_MIN), mxL=SymbolInfoDouble(s,SYMBOL_VOLUME_MAX), st=SymbolInfoDouble(s,SYMBOL_VOLUME_STEP);
  double lots=MathMax(mnL,MathMin(mxL,MathFloor(manLots/st+0.0000001)*st));
  trade.SetExpertMagicNumber(Magic);
  string cm=CommentBrand+"|man|manual"; if(StringLen(cm)>31) cm=StringSubstr(cm,0,31);
  bool ok=buy?trade.Buy(lots,s,0,sl,tp,cm):trade.Sell(lots,s,0,sl,tp,cm);
  if(!ok) Print("Manual order failed: ",trade.ResultRetcodeDescription());
  else Note(StringFormat("SI manual %s %s %.2f lots",buy?"BUY":"SELL",s,lots));
}

//--- panel drawing --------------------------------------------------
void Tx(int x,int y,string t,color c,int sz=8){ cv.FontSet("Segoe UI",-sz*10); cv.TextOut(x,y,t,Ac(c,255)); }
void Dot(int x,int y,color c){ cv.FillCircle(x,y,5,Ac(c,255)); }
void Line(int x1,int y1,int x2,int y2,color c){ cv.Line(x1,y1,x2,y2,Ac(c,200)); }

void Bt(string id,int x,int y,int w,int h,string t,color bg,color fg=clrWhite){
  string n=PFX+"b_"+id;
  if(ObjectFind(0,n)<0){
    ObjectCreate(0,n,OBJ_BUTTON,0,0,0);
    ObjectSetInteger(0,n,OBJPROP_SELECTABLE,false);
    ObjectSetInteger(0,n,OBJPROP_ZORDER,10);
    ObjectSetString(0,n,OBJPROP_FONT,"Segoe UI");
    ObjectSetInteger(0,n,OBJPROP_FONTSIZE,8);
  }
  ObjectSetInteger(0,n,OBJPROP_XDISTANCE,PX+x); ObjectSetInteger(0,n,OBJPROP_YDISTANCE,PY+y);
  ObjectSetInteger(0,n,OBJPROP_XSIZE,w); ObjectSetInteger(0,n,OBJPROP_YSIZE,h);
  ObjectSetString(0,n,OBJPROP_TEXT,t); ObjectSetInteger(0,n,OBJPROP_BGCOLOR,bg);
  ObjectSetInteger(0,n,OBJPROP_COLOR,fg); ObjectSetInteger(0,n,OBJPROP_BORDER_COLOR,C'70,100,150');
}

void DrawCurve(int x,int y,int w,int h){
  cv.FillRectangle(x,y,x+w,y+h,Ac(C'4,8,20',110));
  cv.Rectangle(x,y,x+w,y+h,Ac(C'60,90,140',160));
  Tx(x+4,y+2,"Equity curve (closed trades, last 7 days)",C'110,130,160',7);
  if(curveN<2){ Tx(x+w/2-40,y+h/2-4,"no closed trades yet",clrGray,7); return; }
  double mn=curve[0], mx=curve[0];
  for(int i=1;i<curveN;i++){ if(curve[i]<mn) mn=curve[i]; if(curve[i]>mx) mx=curve[i]; }
  if(mn>0) mn=0; if(mx<0) mx=0;
  double rg=mx-mn; if(rg<=0) rg=1;
  int top=y+14, hh=h-18;
  int zy=top+hh-(int)((0-mn)/rg*hh);
  Line(x+2,zy,x+w-2,zy,C'80,80,110');
  int px0=x+2, py0=top+hh-(int)((curve[0]-mn)/rg*hh);
  for(int i=1;i<curveN;i++){
    int px1=x+2+(int)((double)i/(curveN-1)*(w-4)), py1=top+hh-(int)((curve[i]-mn)/rg*hh);
    Line(px0,py0,px1,py1,curve[i]>=0?clrLime:clrTomato); px0=px1; py0=py1;
  }
}

int DrawHome(int x,int y,int w,bool algo,bool feedOk){
  bool lossHit=RiskHit();
  Tx(x,y,"RESULTS (this EA, magic "+IntegerToString(Magic)+")",clrDodgerBlue,8); y+=15;
  Tx(x,y,"Open: "+IntegerToString(stOpen)+"   Floating: "+Money(stFloat),Pl(stFloat),9); y+=16;
  Tx(x,y,"Today: "+Money(stToday)+"   W "+IntegerToString(stWT)+" / L "+IntegerToString(stLT),Pl(stToday),9); y+=16;
  int n7=stW7+stL7; double wr=n7>0?100.0*stW7/n7:0, pf=grossL>0?grossW/grossL:(grossW>0?99:0), ex=n7>0?st7/n7:0;
  Tx(x,y,"7 days: "+Money(st7)+"   W "+IntegerToString(stW7)+" / L "+IntegerToString(stL7)+"   win "+DoubleToString(wr,0)+"%",Pl(st7),9); y+=16;
  Tx(x,y,"Profit factor "+DoubleToString(pf,2)+"   Expectancy "+Money(ex)+" per trade",clrSilver,8); y+=17;
  Tx(x,y,"ACCOUNT",clrDodgerBlue,8); y+=15;
  Tx(x,y,"Balance "+DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE),2)+"   Equity "+DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY),2),clrSilver,8); y+=14;
  double ml=AccountInfoDouble(ACCOUNT_MARGIN_LEVEL);
  Tx(x,y,"Margin "+DoubleToString(AccountInfoDouble(ACCOUNT_MARGIN),2)+"   Free "+DoubleToString(AccountInfoDouble(ACCOUNT_MARGIN_FREE),2)+"   Level "+(ml>0?DoubleToString(ml,0)+"%":"-"),clrSilver,8); y+=17;
  Tx(x,y,"RECOMMENDED CHECKS",clrDodgerBlue,8); y+=15;
  Tx(x,y,algo?"OK  Algo Trading is on":"FIX Turn on Algo Trading (top bar)",algo?clrLime:clrTomato,8); y+=13;
  Tx(x,y,lossHit?"STOP Loss limit reached, new trades stopped":"OK  Loss stop "+DoubleToString(DayLimitPct(),1)+"% not reached",lossHit?clrTomato:clrLime,8); y+=13;
  Tx(x,y,(EffRisk()<=1.0)?"OK  Risk per trade "+DoubleToString(EffRisk(),2)+"%":"WARN Risk per trade "+DoubleToString(EffRisk(),2)+"% is aggressive",EffRisk()<=1.0?clrLime:clrOrange,8); y+=13;
  Tx(x,y,(stOpen>=EffMax())?"WARN Max open trades reached":"OK  Open "+IntegerToString(stOpen)+" of max "+IntegerToString(EffMax()),stOpen>=EffMax()?clrOrange:clrLime,8); y+=15;
  return y;
}

int DrawStrat(int x,int y,int w){
  Tx(x,y,"STRATEGIES TO TAKE: "+ModeName(),clrDodgerBlue,8); y+=15;
  int bw=(w-4*3)/5; string nm[5]={"ALL","TIME","CONF","BEST","MINE"};
  for(int i=0;i<5;i++) Bt("m"+IntegerToString(i),x+i*(bw+3),y,bw,20,nm[i],srcMode==i?C'30,110,70':C'45,60,90');
  y+=26;
  Tx(x,y,"open | seen | win/loss 7d",C'110,130,160',7); y+=13;
  for(int i=0;i<7;i++){
    bool on=SrcOk(i==0?"tvp":i==1?"ict":i==2?"si":i==3?"bd":i==4?"tb":i==5?"cf":"man");
    Tx(x,y+3,SrcName(i),on?clrSilver:clrGray,8);
    Tx(x+w*45/100,y+3,IntegerToString(srcOpen[i])+" | "+IntegerToString(srcSeen[i])+" | "+IntegerToString(srcW[i])+"/"+IntegerToString(srcL[i]),Pl(srcP[i]),8);
    if(i<6) Bt("s"+IntegerToString(i),x+w-40,y,38,17,on?"ON":"off",on?C'30,110,70':C'70,70,80');
    y+=20;
  }
  return y;
}

int DrawRisk(int x,int y,int w){
  Tx(x,y,"RISK MODE: "+RiskName()+"   ("+DoubleToString(EffRisk(),2)+"% per trade, max "+IntegerToString(EffMax())+" open)",clrDodgerBlue,8); y+=15;
  int bw=(w-4*3)/5; string nm[5]={"INPUT","LOW","MED","HIGH","AGGR"};
  for(int i=0;i<5;i++) Bt("r"+IntegerToString(i),x+i*(bw+3),y,bw,20,nm[i],riskMode==i?(i==4?C'170,50,40':C'30,110,70'):C'45,60,90');
  y+=26;
  Tx(x,y,"Daily loss stop: "+DoubleToString(DayLimitPct(),1)+"%   Margin level floor: "+(MinMarginLevel>0?DoubleToString(MinMarginLevel,0)+"%":"off"),clrSilver,8); y+=14;
  if(propOn){
    Tx(x,y,"PROP MODE ON",C'180,140,255',9); y+=15;
    Tx(x,y,"Firm daily limit "+DoubleToString(PropDailyLimitPct,1)+"%, stop "+DoubleToString(PropStopBufferPct,1)+"% before it (at "+DoubleToString(DayLimitPct(),1)+"%)",clrSilver,8); y+=13;
    double sb=StartBal(), dd=sb>0?(sb-AccountInfoDouble(ACCOUNT_EQUITY))/sb*100.0:0;
    Tx(x,y,"Overall drawdown "+DoubleToString(dd,2)+"% of "+DoubleToString(PropMaxDDPct,1)+"% limit  (start "+DoubleToString(sb,2)+")",dd>PropMaxDDPct*0.7?clrOrange:clrSilver,8); y+=13;
    Tx(x,y,"Risk per trade capped at "+DoubleToString(PropLossPerTradePct,2)+"%, max "+IntegerToString(PropMaxOpen)+" open",clrSilver,8); y+=15;
  } else { Tx(x,y,"Prop firm mode is OFF (press PROP to enforce prop rules)",C'110,130,160',8); y+=15; }
  return y;
}

int DrawMan(int x,int y,int w){
  Tx(x,y,"MANUAL TRADE on "+_Symbol,clrDodgerBlue,8); y+=16;
  Bt("ml",x,y,28,22,"-",C'45,60,90'); Tx(x+36,y+4,"Lots "+DoubleToString(manLots,2),clrWhite,9); Bt("mp",x+w-32,y,28,22,"+",C'45,60,90'); y+=28;
  int bw=(w-6)/2;
  Bt("mb",x,y,bw,26,"BUY",C'30,130,80'); Bt("ms",x+bw+6,y,bw,26,"SELL",C'170,50,50'); y+=32;
  Tx(x,y,"SL "+IntegerToString(ManualSLPoints)+" pts   TP "+IntegerToString(ManualTPPoints)+" pts  (change in inputs)",C'110,130,160',7); y+=14;
  Tx(x,y,"Manual trades use the same magic number, so Close all, Close profit,",C'110,130,160',7); y+=11;
  Tx(x,y,"break even and last TP buttons work on them too.",C'110,130,160',7); y+=16;
  Tx(x,y,"OPEN POSITIONS",clrDodgerBlue,8); y+=14;
  int shown=0;
  for(int i=0;i<PositionsTotal() && shown<8;i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    double p=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    Tx(x,y,PositionGetString(POSITION_SYMBOL)+(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY?" buy ":" sell ")+DoubleToString(PositionGetDouble(POSITION_VOLUME),2),clrSilver,8);
    Tx(x+w-70,y,Money(p),Pl(p),8); y+=13; shown++;
  }
  if(shown==0) Tx(x,y,"none",clrGray,8);
  return y;
}

void Panel(){
  if(!ShowPanel) return;
  datetime now=TimeCurrent(); bool flash=(((long)now)%2==0);
  bool algo=(bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED)&&(bool)MQLInfoInteger(MQL_TRADE_ALLOWED);
  bool feedOk=(lastHttp==200 && now-lastOkPoll<=MathMax(30,PollSeconds)*2+5);
  bool newSig=GlobalVariableCheck("SI_LASTSIG") && now-(datetime)GlobalVariableGet("SI_LASTSIG")<15;
  bool lossHit=RiskHit(), scanning=(now-lastPoll<=3);
  string state; color sc;
  if(Token==""||(!feedOk && lastHttp!=0 && lastHttp!=200)){state="OFF - feed problem";sc=clrTomato;}
  else if(!AllowTrading||paused||!algo){state=paused?"PAUSED":(!algo?"OFF - Algo Trading is off":"WATCHING (log only)");sc=clrOrange;}
  else if(lossHit){state="STOPPED - loss limit";sc=clrTomato;}
  else if(newSig){state="ANALYSING new signal";sc=clrAqua;}
  else if(stOpen>0){state="RUNNING "+IntegerToString(stOpen)+" trade(s)";sc=clrLime;}
  else if(scanning){state="SCANNING";sc=clrDodgerBlue;}
  else {state="ACTIVE - waiting for setups";sc=clrLime;}

  int cw=(int)ChartGetInteger(0,CHART_WIDTH_IN_PIXELS), chh=(int)ChartGetInteger(0,CHART_HEIGHT_IN_PIXELS);
  int W=300,H=96;
  if(view==1){W=300;H=470;}
  else if(view==2){W=MathMin(cw-PX-8,1000);H=chh-PY-8; if(W<620)W=620; if(H<430)H=430;}
  if(!cvReady){
    if(!cv.CreateBitmapLabel(PFX+"cv",PX,PY,W,H,COLOR_FORMAT_ARGB_NORMALIZE)){Print("Panel canvas failed to create");return;}
    ObjectSetInteger(0,PFX+"cv",OBJPROP_SELECTABLE,false);
    cvReady=true; curW=W; curH=H;
  } else if(W!=curW||H!=curH){ cv.Resize(W,H); curW=W; curH=H; }
  if(view!=lastView||tab!=lastTab){ ObjectsDeleteAll(0,PFX+"b_"); lastView=view; lastTab=tab; }

  cv.Erase(Ac(clrBlack,0));
  if(fadeA[fade]>0) cv.FillRectangle(0,0,W-1,H-1,Ac(C'8,14,30',fadeA[fade]));
  cv.Rectangle(0,0,W-1,H-1,Ac(C'60,120,200',210));
  cv.FillRectangle(0,0,W-1,24,Ac(C'10,60,110',fade==0?150:215));
  Tx(8,4,"SUPER INTELLIGENCE",clrWhite,10);
  // lights: feed, trading, signal, risk
  int lx=W-130;
  Dot(lx,12,feedOk?clrLime:(lastHttp==0?clrGray:clrRed));
  Dot(lx+16,12,(AllowTrading&&algo&&!paused)?clrLime:clrOrange);
  Dot(lx+32,12,newSig?(flash?clrOrange:clrYellow):clrGray);
  Dot(lx+48,12,lossHit?clrRed:clrLime);
  color kc=propOn?C'150,100,230':(IsDemo()?C'40,120,200':C'200,90,40');
  cv.FillRectangle(W-70,3,W-6,21,Ac(kc,255)); Tx(W-62,5,AcctKind(),clrWhite,8);
  Tx(8,28,"Singularity Research",C'150,170,200',7);
  Tx(8,41,state,sc,11);

  int cy=62;
  if(view==0){
    Tx(8,cy,"Open "+IntegerToString(stOpen)+" · Float "+Money(stFloat)+" · Today "+Money(stToday),Pl(stFloat),8);
    int bw=46; string t0[6]={"Close","Profit","BE","Last TP",paused?"Resume":"Pause","Open"};
    string id0[6]={"ca","cp","be","tp","pz","op"};
    for(int i=0;i<6;i++) Bt(id0[i],4+i*(bw+3),H-26,bw,22,t0[i],i==0?C'150,40,40':(i==1?C'30,110,70':(i==5?C'20,90,150':C'45,60,90')));
  }
  else if(view==1){
    Tx(8,cy,AcctKind()+" · "+(AllowTrading?"trading ON":"logging only")+" · "+RiskName()+" risk · "+ModeName(),clrSilver,8); cy+=14;
    Tx(8,cy,"Feed: "+(feedOk?"OK":"ERROR "+IntegerToString(lastHttp))+" · "+(lastOkPoll>0?TimeToString(lastOkPoll,TIME_SECONDS):"--")+" · "+IntegerToString(lastCount)+" running signals",feedOk?clrLime:clrTomato,8); cy+=18;
    string tn[4]={"Home","Strat","Risk","Manual"};
    for(int i=0;i<4;i++) Bt("t"+IntegerToString(i),4+i*74,cy,72,22,tn[i],tab==i?C'20,90,150':C'45,60,90');
    cy+=30;
    if(tab==0) DrawHome(8,cy,W-16,algo,feedOk);
    else if(tab==1) DrawStrat(8,cy,W-16);
    else if(tab==2) DrawRisk(8,cy,W-16);
    else DrawMan(8,cy,W-16);
    if(tab==0) DrawCurve(8,H-170,W-16,60);
  }
  else {
    Tx(8,cy,AcctKind()+" · "+(AllowTrading?"trading ON":"logging only")+" · "+RiskName()+" risk · "+ModeName()+" · Feed: "+(feedOk?"OK":"ERROR "+IntegerToString(lastHttp))+" · "+IntegerToString(lastCount)+" running signals",clrSilver,9);
    cy+=22;
    int cwid=(W-32)/3, x1=8, x2=8+cwid+8, x3=8+2*(cwid+8);
    int e1=DrawHome(x1,cy,cwid,algo,feedOk);
    DrawCurve(x1,e1+4,cwid,MathMax(70,H-44-(e1+4)));
    int e2=DrawStrat(x2,cy,cwid);
    DrawRisk(x2,e2+6,cwid);
    DrawMan(x3,cy,cwid);
  }
  // control strip (always the same buttons)
  if(view==1){
    int bw=(W-8-3*2)/3, y0=H-96;
    Bt("ca",4,y0,bw,24,"Close all",C'150,40,40'); Bt("cp",4+bw+2,y0,bw,24,"Close profit",C'30,110,70'); Bt("be",4+2*(bw+2),y0,bw,24,"SL to break even",C'30,80,150');
    Bt("tp",4,y0+27,bw,24,"SL to last TP",C'80,60,150'); Bt("pz",4+bw+2,y0+27,bw,24,paused?"Resume":"Pause",paused?C'30,110,70':C'150,100,20');
    Bt("pf",4+2*(bw+2),y0+27,bw,24,propOn?"PROP: ON":"PROP: off",propOn?C'120,70,200':C'45,60,90');
    int b4=(W-8-3*2)/4;
    Bt("nt",4,y0+54,b4,24,notifyOn?"Alerts ON":"Alerts off",notifyOn?C'30,110,70':C'70,70,80'); Bt("fd",4+b4+2,y0+54,b4,24,"Fade",C'45,60,90');
    Bt("mi",4+2*(b4+2),y0+54,b4,24,"Minimise",C'45,60,90'); Bt("ex",4+3*(b4+2),y0+54,b4,24,"Expand",C'20,90,150');
  }
  else if(view==2){
    int n=10, bw=(W-8-(n-1)*2)/n, y0=H-30; string t2[10]={"Close all","Close profit","SL to BE","SL last TP",paused?"Resume":"Pause",propOn?"PROP: ON":"PROP: off",notifyOn?"Alerts ON":"Alerts off","Fade","Minimise","Shrink"};
    string i2[10]={"ca","cp","be","tp","pz","pf","nt","fd","mi","ex"};
    for(int i=0;i<n;i++){
      color bg=C'45,60,90'; if(i==0) bg=C'150,40,40'; else if(i==1) bg=C'30,110,70'; else if(i==2) bg=C'30,80,150'; else if(i==3) bg=C'80,60,150'; else if(i==4) bg=paused?C'30,110,70':C'150,100,20';
      else if(i==5) bg=propOn?C'120,70,200':C'45,60,90'; else if(i==6) bg=notifyOn?C'30,110,70':C'70,70,80'; else if(i==9) bg=C'20,90,150';
      Bt(i2[i],4+i*(bw+2),y0,bw,24,t2[i],bg);
    }
  }
  cv.Update();
  ChartRedraw();
}

void KillPanel(){ ObjectsDeleteAll(0,PFX+"b_"); if(cvReady){ cv.Destroy(); cvReady=false; } ObjectsDeleteAll(0,PFX); }

void SaveUI(){
  GlobalVariableSet("SI_UI_VIEW",view); GlobalVariableSet("SI_UI_FADE",fade); GlobalVariableSet("SI_UI_NOTIFY",notifyOn?1:0);
  GlobalVariableSet("SI_UI_LOTS",manLots); GlobalVariableSet("SI_UI_TAB",tab);
}

void Act(string id){
  if(id=="ca"){ CloseAll(false); Print("Panel: close all"); }
  else if(id=="cp"){ CloseAll(true); Print("Panel: close in profit"); }
  else if(id=="be"){ BreakEven(); Print("Panel: break even"); }
  else if(id=="tp"){ SLToLastTP(); Print("Panel: SL to last TP hit"); }
  else if(id=="pz"){ paused=!paused; PrintFormat("Panel: trading %s",paused?"paused":"resumed"); }
  else if(id=="pf"){ propOn=!propOn; PrintFormat("Panel: prop firm mode %s",propOn?"ON":"off"); if(propOn) StartBal(); }
  else if(id=="nt"){ notifyOn=!notifyOn; }
  else if(id=="fd"){ fade=(fade+1)%3; }
  else if(id=="mi"){ view=0; }
  else if(id=="op"){ view=1; }
  else if(id=="ex"){ view=(view==2)?1:2; }
  else if(StringSubstr(id,0,1)=="t" && StringLen(id)==2){ tab=(int)StringToInteger(StringSubstr(id,1,1)); }
  else if(StringSubstr(id,0,1)=="m" && StringLen(id)==2 && id!="ml" && id!="mp" && id!="mb" && id!="ms" && id!="mi"){ srcMode=(int)StringToInteger(StringSubstr(id,1,1)); }
  else if(StringSubstr(id,0,1)=="s" && StringLen(id)==2){ int k=(int)StringToInteger(StringSubstr(id,1,1)); if(k>=0&&k<6){ if(srcMode!=4){ for(int q=0;q<6;q++) srcOn[q]=SrcOk(q==0?"tvp":q==1?"ict":q==2?"si":q==3?"bd":q==4?"tb":"cf"); } srcOn[k]=!srcOn[k]; srcMode=4; } }
  else if(StringSubstr(id,0,1)=="r" && StringLen(id)==2){ riskMode=(int)StringToInteger(StringSubstr(id,1,1)); if(riskMode<0||riskMode>4) riskMode=0; }
  else if(id=="ml"){ manLots=MathMax(0.01,manLots-0.01); }
  else if(id=="mp"){ manLots=manLots+0.01; }
  else if(id=="mb"){ ManualTrade(true); }
  else if(id=="ms"){ ManualTrade(false); }
  SaveUI(); Stats(); Panel();
}

void OnChartEvent(const int id,const long &l,const double &d,const string &s){
  if(id!=CHARTEVENT_OBJECT_CLICK) return;
  string pre=PFX+"b_"; if(StringFind(s,pre)!=0) return;
  ObjectSetInteger(0,s,OBJPROP_STATE,false);
  Act(StringSubstr(s,StringLen(pre)));
}

void DoTestTrade(){
  if(!AllowTrading){Print("TestTrade needs AllowTrading = true");return;}
  if(DemoOnly && !IsDemo()){Print("Not a demo account: test trade skipped");return;}
  if(GlobalVariableCheck("SI_TEST") && TimeCurrent()-(datetime)GlobalVariableGet("SI_TEST")<3600){Print("Test trade already sent in the last hour");return;}
  GlobalVariableSet("SI_TEST",(double)TimeCurrent());
  double mn=SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_MIN), ask=SymbolInfoDouble(_Symbol,SYMBOL_ASK), pt=SymbolInfoDouble(_Symbol,SYMBOL_POINT);
  long stops=SymbolInfoInteger(_Symbol,SYMBOL_TRADE_STOPS_LEVEL); double d=MathMax(300,stops+50)*pt;
  trade.SetExpertMagicNumber(Magic);
  if(trade.Buy(mn,_Symbol,0,ask-d*2,ask+d*2,"SI test")) Print("Test trade sent OK on ",_Symbol); else Print("Test trade FAILED: ",trade.ResultRetcodeDescription());
}

int OnInit(){
  srcMode=(int)StrategyMode; riskMode=(int)RiskMode; propOn=PropFirmMode; notifyOn=NotifyPopup; pushOn=NotifyPush;
  view=PanelStartView; if(view<0||view>2) view=1; tab=0; fade=1; manLots=MathMax(0.01,ManualLots);
  if(GlobalVariableCheck("SI_UI_VIEW")){ view=(int)GlobalVariableGet("SI_UI_VIEW"); if(view<0||view>2) view=1; }
  if(GlobalVariableCheck("SI_UI_FADE")){ fade=(int)GlobalVariableGet("SI_UI_FADE"); if(fade<0||fade>2) fade=1; }
  if(GlobalVariableCheck("SI_UI_NOTIFY")) notifyOn=GlobalVariableGet("SI_UI_NOTIFY")>0;
  if(GlobalVariableCheck("SI_UI_LOTS")) manLots=MathMax(0.01,GlobalVariableGet("SI_UI_LOTS"));
  if(GlobalVariableCheck("SI_UI_TAB")){ tab=(int)GlobalVariableGet("SI_UI_TAB"); if(tab<0||tab>3) tab=0; }
  string list=","+AllowedSources+",";
  for(int i=0;i<7;i++){ srcOn[i]=(StringFind(list,","+(i==0?"tvp":i==1?"ict":i==2?"si":i==3?"bd":i==4?"tb":i==5?"cf":"man")+",")>=0); srcSeen[i]=0; bestOk[i]=false; }
  PrintFormat("SuperIntelligenceEA 2.0 started on %s. AllowTrading=%s DemoOnly=%s mode=%s risk=%s prop=%s",_Symbol,AllowTrading?"true":"false",DemoOnly?"true":"false",ModeName(),RiskName(),propOn?"true":"false");
  if(propOn) StartBal();
  EventSetTimer(1); Poll(); Stats(); Panel(); if(TestTrade) DoTestTrade();
  return INIT_SUCCEEDED;
}
void OnDeinit(const int r){EventKillTimer();KillPanel();}
void OnTimer(){
  if(TimeCurrent()-lastPoll>=MathMax(30,PollSeconds)) Poll();
  if(TimeCurrent()-lastStats>=5){Stats();lastStats=TimeCurrent();}
  Panel();
}
