//+------------------------------------------------------------------+
//| SuperIntelligenceEA.mq5  v2.1  (control center panel, 2 pages)   |
//| Super Intelligence Singularity Research                          |
//| Reads the Super Intelligence signal feed, optionally trades it,  |
//| and shows a transparent control panel on the chart.              |
//| Trading is risky. Results are not guaranteed. Not financial      |
//| advice. Keep your token secret. Put the EA on ONE chart only.    |
//+------------------------------------------------------------------+
#property copyright "Super Intelligence"
#property version   "2.20"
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
input int    LimMaxSignalsDay = 30;    // starting value of the safety limit "max trades opened per day" (switch limits on in the panel, Controls page, Safety)
input double LimOverallRiskPct = 6.0;  // starting value: max total risk of all open trades together, % of balance
input double LimMarginUsedPct = 40.0;  // starting value: max margin used, % of equity
input double LimRiskPerPairPct = 1.5;  // starting value: max total risk on one pair, % of balance
input int    LimTradesPerPair = 3;     // starting value: max open trades on one pair
input double ManualLots    = 0.01;     // starting lot size for the manual Buy and Sell buttons
input int    ManualSLPoints = 500;     // manual trade stop loss in points (0 = none)
input int    ManualTPPoints = 1000;    // manual trade take profit in points (0 = none)
input int    PanelStartView = 1;       // 0 = minimised bar, 1 = standard panel, 2 = big control center
input bool   ReportToSite = true;      // send account figures to your Super Intelligence dashboard (MT5 accounts page) every 10 minutes
input bool   ShowPanel    = true;
input bool   TestTrade    = false;     // true = one minimum-lot test trade on this chart (needs AllowTrading)

CTrade trade;
CCanvas cv;
string PFX="SIP_";
int PX=8, PY=24;
datetime lastPoll=0, lastOkPoll=0, lastStats=0, lastReport=0, startTime=0;
int  lastHttp=0, polls=0, lastCount=0;
bool paused=false;
// settings that the panel can change while running
int  srcMode=0, riskMode=0, view=1, page=0, sub=0, fade=1;
bool propOn=false, notifyOn=true, pushOn=false, srcOn[7];
double manLots=0.01;
// panel canvas state
bool cvReady=false; int curW=0, curH=0, lastView=-1, lastPage=-1, lastSub=-1;
// statistics
double stFloat=0, stToday=0, st7=0, grossW=0, grossL=0;
int stOpen=0, stW7=0, stL7=0, stWT=0, stLT=0;
int srcOpen[7], srcSeen[7], srcW[7], srcL[7]; double srcP[7]; bool bestOk[7]; bool anyBest=false;
double curve[300]; int curveN=0;
// safety limits (panel: Controls page > Safety). index: 0 daily loss %, 1 margin level floor %, 2 max open trades, 3 risk per trade %,
// 4 max trades opened per day, 5 overall open risk %, 6 margin used %, 7 risk per pair %, 8 max trades per pair
bool lmOn[9]; double lmVal[9];
string pSym[40]; double pRisk[40]; int pCnt[40]; int nPair=0;
double openRiskPct=0, marginUsedPct=0; int todayOpened=0, todaySeen=0;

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
  if(lmOn[3]) r=lmVal[3];
  if(propOn) r=MathMin(r,PropLossPerTradePct);
  return r;
}
int EffMax(){
  int m=MaxOpen;
  if(riskMode==1) m=5; else if(riskMode==2) m=8; else if(riskMode==3) m=15; else if(riskMode==4) m=30;
  if(lmOn[2]) m=(int)lmVal[2];
  if(propOn) m=MathMin(m,PropMaxOpen);
  return m;
}
string RiskName(){ if(riskMode==1) return "LOW"; if(riskMode==2) return "MEDIUM"; if(riskMode==3) return "HIGH"; if(riskMode==4) return "AGGRESSIVE"; return "INPUT"; }
string ModeName(){ if(srcMode==1) return "TIME BASED ONLY"; if(srcMode==2) return "CONFLUENCE ONLY"; if(srcMode==3) return "BEST WINNERS"; if(srcMode==4) return "MY LIST"; return "ALL STRATEGIES"; }
string AcctKind(){ if(propOn) return "PROP"; return IsDemo()?"DEMO":"LIVE"; }

void ResetLimits(){
  lmOn[0]=(DailyLossPct>0); lmVal[0]=DailyLossPct>0?DailyLossPct:3.0;
  lmOn[1]=(MinMarginLevel>0); lmVal[1]=MinMarginLevel>0?MinMarginLevel:150.0;
  lmOn[2]=false; lmVal[2]=MaxOpen;
  lmOn[3]=false; lmVal[3]=RiskPercent;
  lmOn[4]=false; lmVal[4]=LimMaxSignalsDay;
  lmOn[5]=false; lmVal[5]=LimOverallRiskPct;
  lmOn[6]=false; lmVal[6]=LimMarginUsedPct;
  lmOn[7]=false; lmVal[7]=LimRiskPerPairPct;
  lmOn[8]=false; lmVal[8]=LimTradesPerPair;
}
void SaveLimits(){ for(int i=0;i<9;i++){ GlobalVariableSet("SI_LON_"+IntegerToString(i),lmOn[i]?1:0); GlobalVariableSet("SI_LVAL_"+IntegerToString(i),lmVal[i]); } }
void LoadLimits(){ ResetLimits(); for(int i=0;i<9;i++){ if(GlobalVariableCheck("SI_LON_"+IntegerToString(i))) lmOn[i]=GlobalVariableGet("SI_LON_"+IntegerToString(i))>0; if(GlobalVariableCheck("SI_LVAL_"+IntegerToString(i))) lmVal[i]=GlobalVariableGet("SI_LVAL_"+IntegerToString(i)); } }
double LimStep(int i){ if(i==1) return 10; if(i==2||i==4||i==8) return 1; if(i==5||i==6) return 1.0; return 0.1; }
string LimName(int i){
  if(i==0) return "Daily loss stop %"; if(i==1) return "Margin level floor %"; if(i==2) return "Max open trades"; if(i==3) return "Risk per trade %";
  if(i==4) return "Max trades per day"; if(i==5) return "Overall open risk %"; if(i==6) return "Margin used max %"; if(i==7) return "Risk per pair %"; return "Max trades per pair";
}
string LimTxt(int i){ if(i==2||i==4||i==8) return IntegerToString((int)lmVal[i]); if(i==1||i==5||i==6) return DoubleToString(lmVal[i],0); return DoubleToString(lmVal[i],2); }

void Note(string msg){
  Print("NOTE: ",msg);
  if(notifyOn && NotifyPopup) Alert(msg);
  if(notifyOn && pushOn) SendNotification(StringSubstr(msg,0,250));
}

//--- statistics -----------------------------------------------------
double DayStartBalance(){ return AccountInfoDouble(ACCOUNT_BALANCE)-stToday; }
double DayLimitPct(){ if(propOn) return MathMax(0.1,PropDailyLimitPct-PropStopBufferPct); return lmOn[0]?lmVal[0]:0; }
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
  stOpen=0; stFloat=0; nPair=0; double openRisk=0;
  for(int k=0;k<7;k++){ srcOpen[k]=0; srcW[k]=0; srcL[k]=0; srcP[k]=0; }
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    stOpen++; stFloat+=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    int si=SrcIdx(SrcOfComment(PositionGetString(POSITION_COMMENT))); srcOpen[si]++;
    string sy=PositionGetString(POSITION_SYMBOL); double psl=PositionGetDouble(POSITION_SL), po=PositionGetDouble(POSITION_PRICE_OPEN);
    bool pbuy=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY;
    double ts=SymbolInfoDouble(sy,SYMBOL_TRADE_TICK_SIZE), tv=SymbolInfoDouble(sy,SYMBOL_TRADE_TICK_VALUE), rk=0;
    if(psl>0 && ts>0 && tv>0){ double dist=pbuy?(po-psl):(psl-po); if(dist>0) rk=dist/ts*tv*PositionGetDouble(POSITION_VOLUME); }
    openRisk+=rk;
    int pi=-1; for(int q=0;q<nPair;q++) if(pSym[q]==sy){pi=q;break;}
    if(pi<0 && nPair<40){ pi=nPair; pSym[pi]=sy; pRisk[pi]=0; pCnt[pi]=0; nPair++; }
    if(pi>=0){ pRisk[pi]+=rk; pCnt[pi]++; }
  }
  double balNow=AccountInfoDouble(ACCOUNT_BALANCE), eqNow=AccountInfoDouble(ACCOUNT_EQUITY);
  openRiskPct=balNow>0?openRisk/balNow*100.0:0; marginUsedPct=eqNow>0?AccountInfoDouble(ACCOUNT_MARGIN)/eqNow*100.0:0;
  { string dy=TimeToString(DayStart(),TIME_DATE); todayOpened=GlobalVariableCheck("SI_OPN_"+dy)?(int)GlobalVariableGet("SI_OPN_"+dy):0; todaySeen=GlobalVariableCheck("SI_SEEN_"+dy)?(int)GlobalVariableGet("SI_SEEN_"+dy):0; }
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

double PairRiskOf(string sy){ for(int q=0;q<nPair;q++) if(pSym[q]==sy) return pRisk[q]; return 0; }
int PairCntOf(string sy){ for(int q=0;q<nPair;q++) if(pSym[q]==sy) return pCnt[q]; return 0; }
void Bump(string key){ GlobalVariableSet(key,(GlobalVariableCheck(key)?GlobalVariableGet(key):0)+1); }
string CleanTxt(string x){ StringReplace(x,"|"," "); StringReplace(x,"\""," "); return x; }

void Handle(string o){
  string id=Field(o,"id"); if(id==""||Seen(id)) return;
  string src=Field(o,"src"), snm=CleanTxt(Field(o,"nm")), stf=Field(o,"tf");
  string sym=MapSymbol(Field(o,"sym")), dir=Field(o,"dir");
  double sl=StringToDouble(Field(o,"sl")), entry=StringToDouble(Field(o,"entry"));
  double tps[]; int tp=StringFind(o,"\"tp\":[");
  if(tp>=0){ string t=StringSubstr(o,tp+6); int b=StringFind(t,"]"); string parts[]; int n=StringSplit(StringSubstr(t,0,b),',',parts); ArrayResize(tps,n); for(int i=0;i<n;i++) tps[i]=StringToDouble(parts[i]); }
  Mark(id); GlobalVariableSet("SI_LASTSIG",(double)TimeCurrent());
  Bump("SI_SEEN_"+TimeToString(DayStart(),TIME_DATE));
  int si=SrcIdx(src); srcSeen[si]++;
  double tp1=ArraySize(tps)>0?tps[0]:0, tpL=ArraySize(tps)>0?tps[ArraySize(tps)-1]:0;
  PrintFormat("Signal %s %s %s entry %.5f sl %.5f tp1 %.5f last tp %.5f",id,sym,dir,entry,sl,tp1,tpL);
  if(!AllowTrading){Print("AllowTrading is false: signal logged only");return;}
  if(paused){Print("Paused from the panel: signal logged only");return;}
  if(!SrcOk(src)){Print("Strategy ",src," is not selected (",ModeName(),"): skipped");return;}
  if(DemoOnly && !IsDemo()){Print("Not a demo account: trade skipped");return;}
  if(RiskHit()){Print("Daily loss or drawdown stop reached: no new trades");return;}
  Stats();
  if(OpenCount()>=EffMax()){Print("Max open reached");return;}
  double ml=AccountInfoDouble(ACCOUNT_MARGIN_LEVEL), bal=AccountInfoDouble(ACCOUNT_BALANCE);
  if(lmOn[1] && ml>0 && ml<lmVal[1]){PrintFormat("Margin level %.0f%% is below %.0f%%: skipped",ml,lmVal[1]);return;}
  if(lmOn[4] && todayOpened>=(int)lmVal[4]){PrintFormat("Safety: %d trades already opened today (limit %d): skipped",todayOpened,(int)lmVal[4]);return;}
  if(lmOn[5] && openRiskPct+EffRisk()>lmVal[5]){PrintFormat("Safety: open risk %.2f%% + new %.2f%% is above %.2f%%: skipped",openRiskPct,EffRisk(),lmVal[5]);return;}
  if(lmOn[6] && marginUsedPct>lmVal[6]){PrintFormat("Safety: margin used %.1f%% is above %.1f%%: skipped",marginUsedPct,lmVal[6]);return;}
  if(!SymbolSelect(sym,true)){Print("Symbol not found: ",sym);return;}
  if(lmOn[7] && bal>0 && PairRiskOf(sym)/bal*100.0+EffRisk()>lmVal[7]){PrintFormat("Safety: risk on %s would be above %.2f%%: skipped",sym,lmVal[7]);return;}
  if(lmOn[8] && PairCntOf(sym)>=(int)lmVal[8]){PrintFormat("Safety: %d trades already open on %s (limit %d): skipped",PairCntOf(sym),sym,(int)lmVal[8]);return;}
  if(sl<=0||tp1<=0){Print("Missing SL/TP");return;}
  double pt=SymbolInfoDouble(sym,SYMBOL_POINT); int dg=(int)SymbolInfoInteger(sym,SYMBOL_DIGITS);
  double ask=SymbolInfoDouble(sym,SYMBOL_ASK), bid=SymbolInfoDouble(sym,SYMBOL_BID);
  if(ask<=0||bid<=0||pt<=0){Print("No price for ",sym);return;}
  bool buy=(dir=="buy"); double px=buy?ask:bid;
  if(entry>0 && MathAbs(px-entry)/entry*100.0>MaxDeviationPct){PrintFormat("Skipped %s: broker price %.5f is too far from signal entry %.5f",sym,px,entry);return;}
  double useTp=UseFinalTP?tpL:tp1;
  if(buy){ if(sl>=px){PrintFormat("Skipped %s: price is already through the stop",sym);return;} if(useTp<=px){PrintFormat("Skipped %s: target already reached",sym);return;} }
  else   { if(sl<=px){PrintFormat("Skipped %s: price is already through the stop",sym);return;} if(useTp>=px){PrintFormat("Skipped %s: target already reached",sym);return;} }
  // the broker needs stops at least this far from the price (stops level + freeze level + spread); closer stops are moved out to that distance
  double minD=((double)SymbolInfoInteger(sym,SYMBOL_TRADE_STOPS_LEVEL)+(double)SymbolInfoInteger(sym,SYMBOL_TRADE_FREEZE_LEVEL)+(double)SymbolInfoInteger(sym,SYMBOL_SPREAD)+3.0)*pt;
  bool adj=false;
  if(MathAbs(px-sl)<minD){ sl=buy?px-minD:px+minD; adj=true; }
  if(MathAbs(useTp-px)<minD){ useTp=buy?px+minD:px-minD; adj=true; }
  sl=NormalizeDouble(sl,dg); useTp=NormalizeDouble(useTp,dg);
  if(adj) PrintFormat("%s: stops were closer than the broker minimum, moved to SL %.5f TP %.5f (lot size is calculated on the new stop)",sym,sl,useTp);
  double lots=LotsFor(sym,px,sl); if(lots<=0){Print("Lot size failed");return;}
  // MT5 keeps only 31 characters of comment: brand|source|strategy|timeframe, the strategy name is shortened to fit
  string head=CommentBrand+"|"+src+"|", tail=(stf!=""?"|"+stf:"");
  int room=31-StringLen(head)-StringLen(tail); if(room<0){room=0;tail="";}
  string cm=head+StringSubstr(snm,0,room)+tail; if(StringLen(cm)>31) cm=StringSubstr(cm,0,31);
  trade.SetExpertMagicNumber(Magic);
  bool ok=buy?trade.Buy(lots,sym,0,sl,useTp,cm):trade.Sell(lots,sym,0,sl,useTp,cm);
  if(!ok){ Print("Order failed: ",trade.ResultRetcodeDescription()); return; }
  Bump("SI_OPN_"+TimeToString(DayStart(),TIME_DATE));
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


//--- account report to the website dashboard (every 10 minutes, last 4 digits of the login only) ----
string JS(string t){ StringReplace(t,"\\","/"); StringReplace(t,"\""," "); StringReplace(t,"\r"," "); StringReplace(t,"\n"," "); return t; }
string Nm(double v){ return DoubleToString(v,2); }
string StateNow(){
  datetime now=TimeCurrent();
  bool algo=(bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED)&&(bool)MQLInfoInteger(MQL_TRADE_ALLOWED);
  bool feedOk=(lastHttp==200 && now-lastOkPoll<=MathMax(30,PollSeconds)*2+5);
  if(Token==""||(!feedOk && lastHttp!=0 && lastHttp!=200)) return "OFF - feed problem";
  if(!AllowTrading||paused||!algo) return paused?"PAUSED":(!algo?"OFF - Algo Trading is off":"WATCHING (log only)");
  if(RiskHit()) return "STOPPED - loss limit";
  if(stOpen>0) return "RUNNING "+IntegerToString(stOpen)+" trade(s)";
  return "ACTIVE - waiting for setups";
}
void Report(){
  if(!ReportToSite||Token=="") return;
  lastReport=TimeCurrent();
  string url=FeedURL; StringReplace(url,"a=eafeed","a=eareport"); if(StringFind(url,"eareport")<0) return;
  string login=IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)); string l4="****"+StringSubstr(login,MathMax(0,StringLen(login)-4));
  int n7=stW7+stL7; double pf=grossL>0?grossW/grossL:(grossW>0?99:0), bal=AccountInfoDouble(ACCOUNT_BALANCE);
  double d0=DayStartBalance(), used=(d0>0)?MathMax(0,-(stToday+stFloat))/d0*100.0:0;
  string j="{";
  j+="\"login\":\""+l4+"\",\"server\":\""+JS(AccountInfoString(ACCOUNT_SERVER))+"\",\"company\":\""+JS(AccountInfoString(ACCOUNT_COMPANY))+"\",";
  j+="\"kind\":\""+AcctKind()+"\",\"ccy\":\""+JS(AccountInfoString(ACCOUNT_CURRENCY))+"\",\"version\":\"2.2\",\"state\":\""+JS(StateNow())+"\",";
  j+="\"mode\":\""+JS(ModeName())+"\",\"risk\":\""+JS(RiskName())+"\",\"paused\":"+(paused?"true":"false")+",\"trading\":"+(AllowTrading?"true":"false")+",";
  j+="\"balance\":"+Nm(bal)+",\"equity\":"+Nm(AccountInfoDouble(ACCOUNT_EQUITY))+",\"margin\":"+Nm(AccountInfoDouble(ACCOUNT_MARGIN))+",\"free\":"+Nm(AccountInfoDouble(ACCOUNT_MARGIN_FREE))+",\"level\":"+Nm(AccountInfoDouble(ACCOUNT_MARGIN_LEVEL))+",";
  j+="\"floating\":"+Nm(stFloat)+",\"open\":"+IntegerToString(stOpen)+",\"today\":"+Nm(stToday)+",\"wT\":"+IntegerToString(stWT)+",\"lT\":"+IntegerToString(stLT)+",";
  j+="\"p7\":"+Nm(st7)+",\"w7\":"+IntegerToString(stW7)+",\"l7\":"+IntegerToString(stL7)+",\"pf\":"+Nm(pf)+",";
  j+="\"openRisk\":"+Nm(openRiskPct)+",\"marginUsed\":"+Nm(marginUsedPct)+",\"dayLoss\":"+Nm(used)+",\"dayLimit\":"+Nm(DayLimitPct())+",\"seenToday\":"+IntegerToString(todaySeen)+",\"tradedToday\":"+IntegerToString(todayOpened)+",";
  j+="\"pos\":[";
  int shown=0;
  for(int i=0;i<PositionsTotal() && shown<25;i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    double p=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    if(shown>0) j+=",";
    j+="{\"s\":\""+JS(PositionGetString(POSITION_SYMBOL))+"\",\"d\":\""+(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY?"buy":"sell")+"\",\"l\":"+Nm(PositionGetDouble(POSITION_VOLUME))+",\"p\":"+Nm(p)+",\"src\":\""+JS(SrcName(SrcIdx(SrcOfComment(PositionGetString(POSITION_COMMENT)))))+"\"}";
    shown++;
  }
  j+="],\"src\":[";
  for(int i=0;i<7;i++){ if(i>0) j+=","; j+="{\"n\":\""+JS(SrcName(i))+"\",\"o\":"+IntegerToString(srcOpen[i])+",\"w\":"+IntegerToString(srcW[i])+",\"l\":"+IntegerToString(srcL[i])+",\"p\":"+Nm(srcP[i])+"}"; }
  j+="],\"curve\":[";
  int step=MathMax(1,curveN/60);
  bool first=true;
  for(int i=0;i<curveN;i+=step){ if(!first) j+=","; j+=Nm(curve[i]); first=false; }
  j+="],\"limits\":[";
  for(int i=0;i<9;i++){ if(i>0) j+=","; j+="{\"n\":\""+JS(LimName(i))+"\",\"on\":"+(lmOn[i]?"true":"false")+",\"v\":\""+LimTxt(i)+"\"}"; }
  j+="]}";
  char post[], res[]; string hdr="Content-Type: application/json\r\n", rh;
  int len=StringToCharArray(j,post,0,WHOLE_ARRAY,CP_UTF8); if(len>0) ArrayResize(post,len-1);
  int code=WebRequest("POST",url+"&t="+Token,hdr,8000,post,res,rh);
  if(code!=200) PrintFormat("Dashboard report failed (%d)",code);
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
int CardA(){ return fade==0?135:(fade==1?232:75); }
void Tx(int x,int y,string t,color c,int sz=8){ cv.FontSet("Segoe UI",-sz*10); cv.TextOut(x,y,t,Ac(c,255)); }
void TxR(int x,int y,string t,color c,int sz=8){ cv.FontSet("Segoe UI",-sz*10); cv.TextOut(x,y,t,Ac(c,255),TA_RIGHT|TA_TOP); }
void TxC(int x,int y,string t,color c,int sz=8){ cv.FontSet("Segoe UI",-sz*10); cv.TextOut(x,y,t,Ac(c,255),TA_CENTER|TA_TOP); }
string Fit(string t,int maxw,int sz){ cv.FontSet("Segoe UI",-sz*10); while(StringLen(t)>2 && cv.TextWidth(t)>maxw) t=StringSubstr(t,0,StringLen(t)-1); return t; }
void Dot(int x,int y,color c){ cv.FillCircle(x,y,5,Ac(c,255)); }
void Ln(int x1,int y1,int x2,int y2,color c){ cv.Line(x1,y1,x2,y2,Ac(c,200)); }
color MUTED=C'140,160,190';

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
  ObjectSetInteger(0,n,OBJPROP_COLOR,fg); ObjectSetInteger(0,n,OBJPROP_BORDER_COLOR,C'80,110,160');
}

void Card(int x,int y,int w,int h,string title){
  int a=CardA();
  cv.FillRectangle(x,y,x+w,y+h,Ac(C'18,28,54',a));
  cv.Rectangle(x,y,x+w,y+h,Ac(C'52,84,140',235));
  cv.FillRectangle(x+1,y+1,x+w-1,y+14,Ac(C'30,60,112',MathMin(255,a+20)));
  Tx(x+6,y+1,title,C'170,210,255',7);
}
void KV(int x,int y,int w,string k,string v,color vc,int sz=8){ Tx(x,y,k,MUTED,sz); TxR(x+w,y,Fit(v,w*70/100,sz),vc,sz); }
void Bar(int x,int y,int w,int h,double frac,color c){
  if(frac<0) frac=0; if(frac>1) frac=1;
  cv.FillRectangle(x,y,x+w,y+h,Ac(C'8,12,26',230));
  int fw=(int)(frac*w); if(fw>0) cv.FillRectangle(x,y,x+fw,y+h,Ac(c,255));
  cv.Rectangle(x,y,x+w,y+h,Ac(C'70,100,150',220));
}
color Zone(double frac){ return frac<0.6?C'60,200,110':(frac<0.85?C'240,170,40':C'235,70,60'); }

void DrawCurve(int x,int y,int w,int h){
  Card(x,y,w,h,"EQUITY CURVE  closed trades, 7 days");
  int ix=x+4, iy=y+18, iw=w-8, ih=h-22;
  if(curveN<2){ TxC(x+w/2,y+h/2,"no closed trades yet",MUTED,7); return; }
  double mn=curve[0], mx=curve[0];
  for(int i=1;i<curveN;i++){ if(curve[i]<mn) mn=curve[i]; if(curve[i]>mx) mx=curve[i]; }
  if(mn>0) mn=0; if(mx<0) mx=0;
  double rg=mx-mn; if(rg<=0) rg=1;
  int zy=iy+ih-(int)((0-mn)/rg*ih);
  Ln(ix,zy,ix+iw,zy,C'90,90,130');
  int px0=ix, py0=iy+ih-(int)((curve[0]-mn)/rg*ih);
  for(int i=1;i<curveN;i++){
    int px1=ix+(int)((double)i/(curveN-1)*iw), py1=iy+ih-(int)((curve[i]-mn)/rg*ih);
    Ln(px0,py0,px1,py1,curve[i]>=0?clrLime:clrTomato); px0=px1; py0=py1;
  }
}

int CardToday(int x,int y,int w){
  int h=102; Card(x,y,w,h,"TODAY AND RESULTS");
  int n7=stW7+stL7; double wr=n7>0?100.0*stW7/n7:0, pf=grossL>0?grossW/grossL:(grossW>0?99:0), ex=n7>0?st7/n7:0;
  int ix=x+6, iw=w-12, yy=y+19;
  KV(ix,yy,iw,"Open trades",IntegerToString(stOpen)+"  floating "+Money(stFloat),Pl(stFloat)); yy+=15;
  KV(ix,yy,iw,"Today",Money(stToday)+"   W "+IntegerToString(stWT)+" / L "+IntegerToString(stLT),Pl(stToday)); yy+=15;
  KV(ix,yy,iw,"7 days",Money(st7)+"   win "+DoubleToString(wr,0)+"%   W "+IntegerToString(stW7)+" / L "+IntegerToString(stL7),Pl(st7)); yy+=15;
  KV(ix,yy,iw,"Profit factor / expectancy",DoubleToString(pf,2)+"  /  "+Money(ex),clrWhite); yy+=15;
  KV(ix,yy,iw,"Signals today",IntegerToString(lastCount)+" running · "+IntegerToString(todaySeen)+" seen · "+IntegerToString(todayOpened)+" traded",clrWhite);
  return y+h;
}

int CardAccount(int x,int y,int w){
  int h=148; Card(x,y,w,h,"ACCOUNT AND LIMITS");
  int ix=x+6, iw=w-12, yy=y+19;
  double ml=AccountInfoDouble(ACCOUNT_MARGIN_LEVEL), bal=AccountInfoDouble(ACCOUNT_BALANCE);
  KV(ix,yy,iw,"Balance / equity",DoubleToString(bal,2)+"  /  "+DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY),2),clrWhite); yy+=15;
  KV(ix,yy,iw,"Free margin / level",DoubleToString(AccountInfoDouble(ACCOUNT_MARGIN_FREE),2)+"  /  "+(ml>0?DoubleToString(ml,0)+"%":"-"),clrWhite); yy+=17;
  double lim=DayLimitPct(), used=0; double d0=DayStartBalance(); if(d0>0) used=MathMax(0,-(stToday+stFloat))/d0*100.0;
  double f1=lim>0?used/lim:0;
  Tx(ix,yy,"Daily loss",MUTED,7); TxR(ix+iw,yy,DoubleToString(used,2)+"% of "+(lim>0?DoubleToString(lim,1)+"%":"no limit"),Zone(f1),7); yy+=11; Bar(ix,yy,iw,6,f1,Zone(f1)); yy+=11;
  double rl=lmOn[5]?lmVal[5]:6.0, f2=rl>0?openRiskPct/rl:0;
  Tx(ix,yy,"Open risk (all trades)",MUTED,7); TxR(ix+iw,yy,DoubleToString(openRiskPct,2)+"% of "+DoubleToString(rl,1)+"%"+(lmOn[5]?"":" ref"),Zone(f2),7); yy+=11; Bar(ix,yy,iw,6,f2,Zone(f2)); yy+=11;
  double ml2=lmOn[6]?lmVal[6]:50.0, f3=ml2>0?marginUsedPct/ml2:0;
  Tx(ix,yy,"Margin used",MUTED,7); TxR(ix+iw,yy,DoubleToString(marginUsedPct,1)+"% of "+DoubleToString(ml2,0)+"%"+(lmOn[6]?"":" ref"),Zone(f3),7); yy+=11; Bar(ix,yy,iw,6,f3,Zone(f3));
  return y+h;
}

int CardChecks(int x,int y,int w,bool algo){
  int h=84; Card(x,y,w,h,"RECOMMENDED CHECKS");
  int ix=x+6, yy=y+19; bool lossHit=RiskHit();
  Tx(ix,yy,algo?"OK   Algo Trading is on":"FIX  Turn on Algo Trading (top bar)",algo?clrLime:clrTomato,8); yy+=14;
  Tx(ix,yy,lossHit?"STOP Loss limit reached, new trades stopped":"OK   Loss stop "+DoubleToString(DayLimitPct(),1)+"% not reached",lossHit?clrTomato:clrLime,8); yy+=14;
  Tx(ix,yy,(EffRisk()<=1.0)?"OK   Risk per trade "+DoubleToString(EffRisk(),2)+"%":"WARN Risk per trade "+DoubleToString(EffRisk(),2)+"% is aggressive",EffRisk()<=1.0?clrLime:clrOrange,8); yy+=14;
  Tx(ix,yy,(stOpen>=EffMax())?"WARN Max open trades reached":"OK   Open "+IntegerToString(stOpen)+" of max "+IntegerToString(EffMax()),stOpen>=EffMax()?clrOrange:clrLime,8);
  return y+h;
}

int CardStrategies(int x,int y,int w,bool withButtons){
  int rows=7, h=20+16+rows*18+6; Card(x,y,w,h,"STRATEGIES   open | seen | W/L 7d | result");
  int ix=x+6, iw=w-12, yy=y+19;
  for(int i=0;i<rows;i++){
    bool on=SrcOk(i==0?"tvp":i==1?"ict":i==2?"si":i==3?"bd":i==4?"tb":i==5?"cf":"man");
    Tx(ix,yy+2,Fit(SrcName(i),iw*38/100,8),on?clrWhite:clrGray,8);
    Tx(ix+iw*40/100,yy+2,IntegerToString(srcOpen[i])+" | "+IntegerToString(srcSeen[i])+" | "+IntegerToString(srcW[i])+"/"+IntegerToString(srcL[i]),on?clrSilver:clrGray,8);
    TxR(ix+iw-(withButtons?44:0),yy+2,Money(srcP[i]),Pl(srcP[i]),8);
    if(withButtons && i<6) Bt("s"+IntegerToString(i),ix+iw-40,yy,40,16,on?"ON":"off",on?C'30,110,70':C'70,70,80');
    yy+=18;
  }
  return y+h;
}

int CardMode(int x,int y,int w){
  int h=50; Card(x,y,w,h,"STRATEGIES TO TAKE:  "+ModeName());
  int bw=(w-12-4*3)/5; string nm[5]={"ALL","TIME","CONF","BEST","MINE"};
  for(int i=0;i<5;i++) Bt("m"+IntegerToString(i),x+6+i*(bw+3),y+22,bw,22,nm[i],srcMode==i?C'30,120,80':C'45,65,100');
  return y+h;
}

int CardRisk(int x,int y,int w){
  int h=propOn?138:104; Card(x,y,w,h,"RISK MODE:  "+RiskName());
  int ix=x+6, iw=w-12, yy=y+19;
  int bw=(iw-4*3)/5; string nm[5]={"INPUT","LOW","MED","HIGH","AGGR"};
  for(int i=0;i<5;i++) Bt("r"+IntegerToString(i),ix+i*(bw+3),yy,bw,22,nm[i],riskMode==i?(i==4?C'180,55,45':C'30,120,80'):C'45,65,100');
  yy+=28;
  KV(ix,yy,iw,"Risk per trade / max open",DoubleToString(EffRisk(),2)+"%  /  "+IntegerToString(EffMax()),clrWhite); yy+=14;
  KV(ix,yy,iw,"Daily loss stop",DayLimitPct()>0?DoubleToString(DayLimitPct(),1)+"%":"off",clrWhite); yy+=14;
  KV(ix,yy,iw,"Margin level floor",lmOn[1]?DoubleToString(lmVal[1],0)+"%":"off",clrWhite); yy+=14;
  if(propOn){
    double sb=StartBal(), dd=sb>0?(sb-AccountInfoDouble(ACCOUNT_EQUITY))/sb*100.0:0;
    KV(ix,yy,iw,"PROP daily limit / stop at",DoubleToString(PropDailyLimitPct,1)+"%  /  "+DoubleToString(DayLimitPct(),1)+"%",C'190,150,255'); yy+=14;
    KV(ix,yy,iw,"PROP drawdown / limit",DoubleToString(dd,2)+"%  /  "+DoubleToString(PropMaxDDPct,1)+"%",dd>PropMaxDDPct*0.7?clrOrange:clrWhite);
  }
  return y+h;
}

int CardSafety(int x,int y,int w){
  int h=20+9*24+22; Card(x,y,w,h,"SAFETY LIMITS   switch on, then set the value with - and +");
  int ix=x+6, iw=w-12, yy=y+19;
  for(int i=0;i<9;i++){
    string k=IntegerToString(i);
    Tx(ix,yy+4,Fit(LimName(i),iw-132,8),lmOn[i]?clrWhite:MUTED,8);
    int bx=ix+iw-126;
    Bt("lt"+k,bx,yy,34,20,lmOn[i]?"ON":"off",lmOn[i]?C'30,120,80':C'70,70,80');
    Bt("lm"+k,bx+38,yy,22,20,"-",C'45,65,100');
    TxC(bx+76,yy+4,LimTxt(i),lmOn[i]?clrWhite:clrGray,8);
    Bt("lp"+k,bx+92,yy,22,20,"+",C'45,65,100');
    yy+=24;
  }
  Bt("lr",ix,yy,iw,18,"Reset limits to defaults",C'90,60,60');
  return y+h;
}

int CardManual(int x,int y,int w){
  int h=170; Card(x,y,w,h,"MANUAL TRADE on "+_Symbol);
  int ix=x+6, iw=w-12, yy=y+19;
  Bt("ml",ix,yy,28,22,"-",C'45,65,100'); TxC(ix+iw/2,yy+4,"Lots "+DoubleToString(manLots,2),clrWhite,9); Bt("mp",ix+iw-28,yy,28,22,"+",C'45,65,100'); yy+=28;
  int bw=(iw-6)/2;
  Bt("mb",ix,yy,bw,26,"BUY",C'30,140,90'); Bt("ms",ix+bw+6,yy,bw,26,"SELL",C'185,55,55'); yy+=32;
  KV(ix,yy,iw,"Stop loss / take profit",IntegerToString(ManualSLPoints)+" / "+IntegerToString(ManualTPPoints)+" pts",clrWhite,7); yy+=13;
  Tx(ix,yy,Fit("Same magic number: every control button works on manual trades too.",iw,7),MUTED,7); yy+=16;
  Tx(ix,yy,"OPEN POSITIONS",C'170,210,255',7); yy+=12;
  int shown=0;
  for(int i=0;i<PositionsTotal() && shown<4;i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    double p=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    Tx(ix,yy,PositionGetString(POSITION_SYMBOL)+(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY?" buy ":" sell ")+DoubleToString(PositionGetDouble(POSITION_VOLUME),2),clrSilver,8);
    TxR(ix+iw,yy,Money(p),Pl(p),8); yy+=12; shown++;
  }
  if(shown==0) Tx(ix,yy,"none",clrGray,8);
  return y+h;
}

int CardPositions(int x,int y,int w,int maxRows){
  int h=20+maxRows*14+4; Card(x,y,w,h,"OPEN POSITIONS   symbol | side | lots | source | result");
  int ix=x+6, iw=w-12, yy=y+19, shown=0;
  for(int i=0;i<PositionsTotal() && shown<maxRows;i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    double p=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    string sn=SrcName(SrcIdx(SrcOfComment(PositionGetString(POSITION_COMMENT))));
    Tx(ix,yy,PositionGetString(POSITION_SYMBOL),clrWhite,8);
    Tx(ix+iw*28/100,yy,(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY?"buy":"sell")+"  "+DoubleToString(PositionGetDouble(POSITION_VOLUME),2),clrSilver,8);
    Tx(ix+iw*52/100,yy,Fit(sn,iw*28/100,7),MUTED,7);
    TxR(ix+iw,yy,Money(p),Pl(p),8); yy+=14; shown++;
  }
  if(shown==0) Tx(ix,yy,"no open trades",clrGray,8);
  return y+h;
}

int CardRadar(int x,int y,int w,string state,color sc){
  int r=46, h=r*2+34; Card(x,y,w,h,"ROBOT RADAR");
  int cx=x+r+14, cy=y+22+r;
  color rc=C'60,140,220';
  cv.Circle(cx,cy,r,Ac(rc,230)); cv.Circle(cx,cy,r*2/3,Ac(rc,160)); cv.Circle(cx,cy,r/3,Ac(rc,120));
  Ln(cx-r,cy,cx+r,cy,C'40,90,150'); Ln(cx,cy-r,cx,cy+r,C'40,90,150');
  double a=(double)(GetTickCount()%3000)/3000.0*6.2832;
  Ln(cx,cy,cx+(int)(MathCos(a)*r),cy+(int)(MathSin(a)*r),clrLime);
  int k=0;
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    double p=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    double an=(double)((k*137)%360)*0.01745, rr=r*(0.25+0.65*(double)((k*53)%100)/100.0);
    cv.FillCircle(cx+(int)(MathCos(an)*rr),cy+(int)(MathSin(an)*rr),3,Ac(Pl(p),255)); k++;
  }
  int tx=cx+r+14;
  Tx(tx,y+26,Fit(state,w-(tx-x)-6,9),sc,9);
  Tx(tx,y+44,"dots = open trades",MUTED,7);
  Tx(tx,y+56,"green = in profit",C'60,200,110',7);
  Tx(tx,y+68,"red = in loss",C'235,90,80',7);
  return y+h;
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
  if(view==1){W=300;H=560;}
  else if(view==2){W=MathMin(cw-PX-8,1040);H=chh-PY-8; if(W<700)W=700; if(H<470)H=470;}
  if(!cvReady){
    if(!cv.CreateBitmapLabel(PFX+"cv",PX,PY,W,H,COLOR_FORMAT_ARGB_NORMALIZE)){Print("Panel canvas failed to create");return;}
    ObjectSetInteger(0,PFX+"cv",OBJPROP_SELECTABLE,false);
    cvReady=true; curW=W; curH=H;
  } else if(W!=curW||H!=curH){ cv.Resize(W,H); curW=W; curH=H; }
  if(view!=lastView||page!=lastPage||sub!=lastSub){ ObjectsDeleteAll(0,PFX+"b_"); lastView=view; lastPage=page; lastSub=sub; }

  cv.Erase(Ac(clrBlack,0));
  int ba=fade==0?110:(fade==1?238:55);
  cv.FillRectangle(0,0,W-1,H-1,Ac(C'9,14,30',ba));
  cv.Rectangle(0,0,W-1,H-1,Ac(C'70,130,210',240));
  cv.FillRectangle(1,1,W-2,24,Ac(C'14,66,124',250));
  Tx(8,4,"SUPER INTELLIGENCE",clrWhite,10);
  int lx=W-134;
  Dot(lx,13,feedOk?clrLime:(lastHttp==0?clrGray:clrRed));
  Dot(lx+16,13,(AllowTrading&&algo&&!paused)?clrLime:clrOrange);
  Dot(lx+32,13,newSig?(flash?clrOrange:clrYellow):clrGray);
  Dot(lx+48,13,lossHit?clrRed:clrLime);
  color kc=propOn?C'150,100,230':(IsDemo()?C'40,120,200':C'200,90,40');
  cv.FillRectangle(W-72,3,W-5,22,Ac(kc,255)); TxC(W-38,5,AcctKind(),clrWhite,8);
  Tx(8,29,"Singularity Research",C'150,175,210',7);
  Tx(8,41,state,sc,11);

  if(view==0){
    Tx(8,62,Fit("Open "+IntegerToString(stOpen)+"  ·  float "+Money(stFloat)+"  ·  today "+Money(stToday),W-16,8),Pl(stFloat),8);
    int bw=46; string t0[6]={"Close","Profit","BE","Last TP",paused?"Resume":"Pause","Open"};
    string id0[6]={"ca","cp","be","tp","pz","op"};
    for(int i=0;i<6;i++) Bt(id0[i],4+i*(bw+3),H-26,bw,22,t0[i],i==0?C'165,45,45':(i==1?C'30,120,80':(i==5?C'20,100,170':C'45,65,100')));
    cv.Update(); ChartRedraw(); return;
  }

  // sub line and page tuner
  Tx(8,60,Fit(AcctKind()+" · "+(AllowTrading?"trading ON":"logging only")+" · "+RiskName()+" · "+ModeName()+" · feed "+(feedOk?"OK":"ERR "+IntegerToString(lastHttp)),W-16,7),C'190,205,230',7);
  int ty=76;
  string pn[2]={"OVERVIEW","CONTROLS"};
  cv.FillRectangle(4,ty,W-5,ty+22,Ac(C'20,36,70',250));
  Bt("pl",4,ty,34,22,"<",C'30,80,150'); Bt("pr",W-38,ty,34,22,">",C'30,80,150');
  TxC(W/2,ty+4,"PAGE "+IntegerToString(page+1)+" / 2  ·  "+pn[page],clrWhite,9);
  cv.FillCircle(W/2-8,ty+19,2,Ac(page==0?clrWhite:C'90,110,150',255)); cv.FillCircle(W/2+8,ty+19,2,Ac(page==1?clrWhite:C'90,110,150',255));
  int cy=ty+30;
  int stripH=(view==1)?96:34;
  int ch2=H-cy-stripH-4;

  if(view==1){
    int x=4, w=W-8;
    if(page==0){
      int e=CardToday(x,cy,w)+6;
      e=CardAccount(x,e,w)+6;
      int hh=H-stripH-4-e; if(hh>=56) DrawCurve(x,e,w,MathMin(hh,74));
    } else {
      string sn[4]={"Strat","Risk","Safety","Manual"};
      int bw=(w-3*3)/4;
      for(int i=0;i<4;i++) Bt("u"+IntegerToString(i),x+i*(bw+3),cy,bw,22,sn[i],sub==i?C'20,100,170':C'45,65,100');
      int y2=cy+28;
      if(sub==0){ int e=CardMode(x,y2,w)+6; CardStrategies(x,e,w,true); }
      else if(sub==1){ CardRisk(x,y2,w); }
      else if(sub==2){ CardSafety(x,y2,w); }
      else { CardManual(x,y2,w); }
    }
  }
  else {
    int cwid=(W-8-2*6)/3, x1=4, x2=4+cwid+6, x3=4+2*(cwid+6);
    if(page==0){
      int e1=CardToday(x1,cy,cwid)+6; e1=CardAccount(x1,e1,cwid)+6; int hh=H-stripH-4-e1; if(hh>=56) DrawCurve(x1,e1,cwid,MathMin(hh,90));
      int e2=CardStrategies(x2,cy,cwid,false)+6; CardChecks(x2,e2,cwid,algo);
      int rows=MathMax(3,MathMin(10,(H-stripH-4-cy-(46*2+34)-6-24)/14)); int e3=CardPositions(x3,cy,cwid,rows)+6;
      if(H-stripH-4-e3>=100) CardRadar(x3,e3,cwid,state,sc);
    } else {
      int e1=CardMode(x1,cy,cwid)+6; e1=CardStrategies(x1,e1,cwid,true)+6; CardRisk(x1,e1,cwid);
      CardSafety(x2,cy,cwid);
      CardManual(x3,cy,cwid);
    }
  }
  // control strip (always visible)
  if(view==1){
    int bw=(W-8-3*2)/3, y0=H-92;
    Bt("ca",4,y0,bw,25,"Close all",C'165,45,45'); Bt("cp",4+bw+2,y0,bw,25,"Close profit",C'30,120,80'); Bt("be",4+2*(bw+2),y0,bw,25,"SL to B/E",C'30,90,160');
    Bt("tp",4,y0+28,bw,25,"SL to last TP",C'90,65,160'); Bt("pz",4+bw+2,y0+28,bw,25,paused?"Resume":"Pause",paused?C'30,120,80':C'170,110,25');
    Bt("pf",4+2*(bw+2),y0+28,bw,25,propOn?"PROP: ON":"PROP: off",propOn?C'125,75,205':C'45,65,100');
    int b4=(W-8-3*2)/4;
    Bt("nt",4,y0+56,b4,25,notifyOn?"Alerts ON":"Alerts off",notifyOn?C'30,120,80':C'70,70,80'); Bt("fd",4+b4+2,y0+56,b4,25,"Fade",C'45,65,100');
    Bt("mi",4+2*(b4+2),y0+56,b4,25,"Minimise",C'45,65,100'); Bt("ex",4+3*(b4+2),y0+56,b4,25,"Expand",C'20,100,170');
  }
  else {
    int n=10, bw=(W-8-(n-1)*2)/n, y0=H-30; string t2[10]={"Close all","Close profit","SL to B/E","SL last TP",paused?"Resume":"Pause",propOn?"PROP: ON":"PROP: off",notifyOn?"Alerts ON":"Alerts off","Fade","Minimise","Shrink"};
    string i2[10]={"ca","cp","be","tp","pz","pf","nt","fd","mi","ex"};
    for(int i=0;i<n;i++){
      color bg=C'45,65,100'; if(i==0) bg=C'165,45,45'; else if(i==1) bg=C'30,120,80'; else if(i==2) bg=C'30,90,160'; else if(i==3) bg=C'90,65,160'; else if(i==4) bg=paused?C'30,120,80':C'170,110,25';
      else if(i==5) bg=propOn?C'125,75,205':C'45,65,100'; else if(i==6) bg=notifyOn?C'30,120,80':C'70,70,80'; else if(i==9) bg=C'20,100,170';
      Bt(i2[i],4+i*(bw+2),y0,bw,24,t2[i],bg);
    }
  }
  cv.Update();
  ChartRedraw();
}

void KillPanel(){ ObjectsDeleteAll(0,PFX+"b_"); if(cvReady){ cv.Destroy(); cvReady=false; } ObjectsDeleteAll(0,PFX); }

void SaveUI(){
  GlobalVariableSet("SI_UI_VIEW",view); GlobalVariableSet("SI_UI_FADE",fade); GlobalVariableSet("SI_UI_NOTIFY",notifyOn?1:0);
  GlobalVariableSet("SI_UI_LOTS",manLots); GlobalVariableSet("SI_UI_PAGE",page); GlobalVariableSet("SI_UI_SUB",sub);
  SaveLimits();
}

void Act(string id){
  int n=StringLen(id);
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
  else if(id=="pl"){ page=(page+1)%2; }
  else if(id=="pr"){ page=(page+1)%2; }
  else if(id=="lr"){ ResetLimits(); }
  else if(id=="ml"){ manLots=MathMax(0.01,manLots-0.01); }
  else if(id=="mp"){ manLots=manLots+0.01; }
  else if(id=="mb"){ ManualTrade(true); }
  else if(id=="ms"){ ManualTrade(false); }
  else if(n==3 && StringSubstr(id,0,1)=="l"){
    int k=(int)StringToInteger(StringSubstr(id,2,1)); string kind=StringSubstr(id,1,1);
    if(k>=0 && k<9){
      if(kind=="t") lmOn[k]=!lmOn[k];
      else if(kind=="m"){ lmVal[k]=MathMax(LimStep(k),lmVal[k]-LimStep(k)); }
      else if(kind=="p"){ lmVal[k]=lmVal[k]+LimStep(k); }
    }
  }
  else if(n==2 && StringSubstr(id,0,1)=="u"){ sub=(int)StringToInteger(StringSubstr(id,1,1)); if(sub<0||sub>3) sub=0; }
  else if(n==2 && StringSubstr(id,0,1)=="m"){ srcMode=(int)StringToInteger(StringSubstr(id,1,1)); if(srcMode<0||srcMode>4) srcMode=0; }
  else if(n==2 && StringSubstr(id,0,1)=="s"){ int k=(int)StringToInteger(StringSubstr(id,1,1)); if(k>=0&&k<6){ if(srcMode!=4){ for(int q=0;q<6;q++) srcOn[q]=SrcOk(q==0?"tvp":q==1?"ict":q==2?"si":q==3?"bd":q==4?"tb":"cf"); } srcOn[k]=!srcOn[k]; srcMode=4; } }
  else if(n==2 && StringSubstr(id,0,1)=="r"){ riskMode=(int)StringToInteger(StringSubstr(id,1,1)); if(riskMode<0||riskMode>4) riskMode=0; }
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
  view=PanelStartView; if(view<0||view>2) view=1; page=0; sub=0; fade=1; manLots=MathMax(0.01,ManualLots);
  if(GlobalVariableCheck("SI_UI_VIEW")){ view=(int)GlobalVariableGet("SI_UI_VIEW"); if(view<0||view>2) view=1; }
  if(GlobalVariableCheck("SI_UI_FADE")){ fade=(int)GlobalVariableGet("SI_UI_FADE"); if(fade<0||fade>2) fade=1; }
  if(GlobalVariableCheck("SI_UI_NOTIFY")) notifyOn=GlobalVariableGet("SI_UI_NOTIFY")>0;
  if(GlobalVariableCheck("SI_UI_LOTS")) manLots=MathMax(0.01,GlobalVariableGet("SI_UI_LOTS"));
  if(GlobalVariableCheck("SI_UI_PAGE")){ page=(int)GlobalVariableGet("SI_UI_PAGE"); if(page<0||page>1) page=0; }
  if(GlobalVariableCheck("SI_UI_SUB")){ sub=(int)GlobalVariableGet("SI_UI_SUB"); if(sub<0||sub>3) sub=0; }
  LoadLimits();
  string list=","+AllowedSources+",";
  for(int i=0;i<7;i++){ srcOn[i]=(StringFind(list,","+(i==0?"tvp":i==1?"ict":i==2?"si":i==3?"bd":i==4?"tb":i==5?"cf":"man")+",")>=0); srcSeen[i]=0; bestOk[i]=false; }
  PrintFormat("SuperIntelligenceEA 2.1 started on %s. AllowTrading=%s DemoOnly=%s mode=%s risk=%s prop=%s",_Symbol,AllowTrading?"true":"false",DemoOnly?"true":"false",ModeName(),RiskName(),propOn?"true":"false");
  if(propOn) StartBal();
  startTime=TimeCurrent();
  EventSetMillisecondTimer(500); Poll(); Stats(); Panel(); if(TestTrade) DoTestTrade();
  return INIT_SUCCEEDED;
}
void OnDeinit(const int r){EventKillTimer();KillPanel();}
void OnTimer(){
  if(TimeCurrent()-lastPoll>=MathMax(30,PollSeconds)) Poll();
  if(TimeCurrent()-lastStats>=5){Stats();lastStats=TimeCurrent();}
  if(TimeCurrent()-lastReport>=600 && TimeCurrent()-startTime>=20) Report();
  Panel();
}
