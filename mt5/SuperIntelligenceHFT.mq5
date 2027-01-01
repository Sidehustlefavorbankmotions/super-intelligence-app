//+------------------------------------------------------------------+
//| SuperIntelligenceHFT.mq5  v1.0  Singularity HFT scalping lab     |
//| Seven fast M1 scalping bots in one EA, each can be switched on   |
//| or off. Optional, high risk, for testing and research. Live and  |
//| demo accounts allowed. Many prop firms ban HFT: it is blocked    |
//| in prop mode unless you allow it. Not financial advice.          |
//| Put it on ONE chart. Needs Algo Trading on.                      |
//+------------------------------------------------------------------+
#property copyright "Super Intelligence"
#property version   "1.00"
#property strict
#include <Trade\Trade.mqh>
#include <Canvas\Canvas.mqh>

input string FeedURL      = "https://super-intelligence-app.kbfoundationconsortium.workers.dev/api/x?a=eafeed"; // only used to find the dashboard address
input string Token        = "";        // your EA_TOKEN (same as the main EA), needed only for the dashboard report
input bool   AllowTrading = false;     // false = watch only, true = place trades
input bool   DemoOnly     = false;     // false = demo AND live accounts
input long   Magic        = 20270101;  // different from the main EA so the results stay separate
input string Pairs        = "";        // pairs to trade, comma separated exactly as your broker names them, e.g. XAUUSD,EURUSD,USDJPY. Empty = the chart pair only
input string SymbolSuffix = "";        // e.g. "m" or ".pro"
input double RiskPercent  = 0.25;      // % of balance risked per trade (HFT places many trades, keep it small)
input int    MaxOpen      = 10;        // max open HFT trades (Ferrari has its own cap)
input double StopATR      = 1.2;       // stop distance = this x M1 ATR(14)
input double RR           = 1.5;       // take profit = this x stop distance
input double PartialAtR   = 1.0;       // close half at this many R, then move the stop to break even
input double TrailATR     = 1.0;       // trail the rest by this x ATR after the partial
input double MaxSpreadPct = 25.0;      // skip when the spread is more than this % of the stop distance
input int    CooldownSec  = 60;        // seconds before the same bot trades the same pair again
input int    SessionStartUTC = 0;      // only trade between these UTC hours (0 and 24 = all day)
input int    SessionEndUTC   = 24;
input double DailyLossPct = 3.0;       // stop new trades when today's loss reaches this % of the day's starting balance (0 = off)
input int    FerrariMax   = 20;        // No Risk No Ferrari: max positions per pair
input double FerrariAddATR = 0.8;      // add a position every time price moves this x ATR in profit
input bool   B_Tachyon    = true;      // bot 1 Tachyon Burst
input bool   B_Quasar     = true;      // bot 2 Quasar Snap
input bool   B_Neutrino   = true;      // bot 3 Neutrino Sweep
input bool   B_Photon     = true;      // bot 4 Photon Retest
input bool   B_Graviton   = true;      // bot 5 Graviton Snapback
input bool   B_Pulsar     = true;      // bot 6 Pulsar Squeeze
input bool   B_Ferrari    = true;      // bot 7 No Risk No Ferrari ASI
input bool   PropFirmMode = false;     // true = HFT is blocked (many prop firms ban it)
input bool   AllowHFTInProp = false;   // true = allow HFT even in prop mode (your own responsibility)
input bool   ReportToSite = true;      // send results to the MT5 accounts page every 10 minutes
input bool   ShowPanel    = true;

#define NB 7
#define MAXSYM 12
#define RING 24

CTrade trade;
CCanvas cv;
string PFX="SIH_";
int PX=8, PY=24;
string botName[NB]={"Tachyon Burst","Quasar Snap","Neutrino Sweep","Photon Retest","Graviton Snapback","Pulsar Squeeze","No Risk No Ferrari"};
string botShort[NB]={"Tachyon","Quasar","Neutrino","Photon","Graviton","Pulsar","Ferrari"};
bool botOn[NB];
string symN[MAXSYM]; int nSym=0;
double symAtr[MAXSYM]; double ring[MAXSYM*RING]; int ringN[MAXSYM]; int ringP[MAXSYM]; datetime lastBar[MAXSYM];
datetime lastT[MAXSYM*NB];
double sigTp=0;
bool master=true, cvReady=false; int fade=1, page=0, curW=0, curH=0, lastPage=-1, riskMode=0;
datetime lastStats=0, lastReport=0, startTime=0, lastAtr=0;
double stFloat=0, stToday=0, st7=0, grossW=0, grossL=0; int stOpen=0, stW7=0, stL7=0, stWT=0, stLT=0;
int bOpen[NB], bW[NB], bL[NB]; double bP[NB];
double curve[300]; int curveN=0; int todayOpened=0;
color MUTED=C'140,160,190';

//--- helpers ---------------------------------------------------------
uint Ac(color c,int a){return ColorToARGB(c,(uchar)a);}
string Money(double v){return (v>=0?"+":"")+DoubleToString(v,2);}
color Pl(double v){return v>0?clrLime:(v<0?clrTomato:clrSilver);}
bool IsDemo(){ return AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO; }
datetime DayStart(){ MqlDateTime t; TimeToStruct(TimeCurrent(),t); t.hour=0;t.min=0;t.sec=0; return StructToTime(t); }
string AcctKind(){ if(PropFirmMode) return "PROP"; return IsDemo()?"DEMO":"LIVE"; }
bool Blocked(){ return PropFirmMode && !AllowHFTInProp; }
double EffRisk(){
  double r=RiskPercent;
  if(riskMode==1) r=0.10; else if(riskMode==2) r=0.25; else if(riskMode==3) r=0.5; else if(riskMode==4) r=1.0;
  return r;
}
string RiskName(){ if(riskMode==1) return "LOW"; if(riskMode==2) return "MEDIUM"; if(riskMode==3) return "HIGH"; if(riskMode==4) return "AGGRESSIVE"; return "INPUT"; }
bool InSession(){
  if(SessionStartUTC<=0 && SessionEndUTC>=24) return true;
  MqlDateTime d; TimeToStruct(TimeGMT(),d);
  if(SessionStartUTC<SessionEndUTC) return d.hour>=SessionStartUTC && d.hour<SessionEndUTC;
  return d.hour>=SessionStartUTC || d.hour<SessionEndUTC;
}
bool BotEnabled(int b){
  if(b==0) return B_Tachyon; if(b==1) return B_Quasar; if(b==2) return B_Neutrino; if(b==3) return B_Photon;
  if(b==4) return B_Graviton; if(b==5) return B_Pulsar; return B_Ferrari;
}

int SymIndex(string s){ for(int i=0;i<nSym;i++) if(symN[i]==s) return i; return -1; }

bool Rates(string sym,MqlRates &r[],int n){
  ArraySetAsSeries(r,true);
  int c=CopyRates(sym,PERIOD_M1,0,n,r);
  return c>=n;
}
double AtrOf(MqlRates &r[],int from,int cnt){
  double s=0;
  for(int i=from;i<from+cnt;i++){
    double tr=MathMax(r[i].high-r[i].low,MathMax(MathAbs(r[i].high-r[i+1].close),MathAbs(r[i].low-r[i+1].close)));
    s+=tr;
  }
  return s/cnt;
}

//--- statistics ------------------------------------------------------
double DayStartBalance(){ return AccountInfoDouble(ACCOUNT_BALANCE)-stToday; }
bool DailyLossHit(){
  if(DailyLossPct<=0) return false;
  double b=DayStartBalance(); if(b<=0) return false;
  return (stToday+stFloat) <= -b*DailyLossPct/100.0;
}
void Stats(){
  stOpen=0; stFloat=0;
  for(int k=0;k<NB;k++){ bOpen[k]=0; bW[k]=0; bL[k]=0; bP[k]=0; }
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    stOpen++; stFloat+=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    string g="HFTSRC_"+IntegerToString((long)t); int b=GlobalVariableCheck(g)?(int)GlobalVariableGet(g):-1;
    if(b>=0&&b<NB) bOpen[b]++;
  }
  stToday=0; st7=0; stW7=0; stL7=0; stWT=0; stLT=0; grossW=0; grossL=0; curveN=0;
  datetime d0=DayStart();
  if(HistorySelect(TimeCurrent()-7*86400,TimeCurrent()+86400)){
    double cum=0;
    for(int i=0;i<HistoryDealsTotal();i++){
      ulong tk=HistoryDealGetTicket(i); if(tk==0) continue;
      if(HistoryDealGetInteger(tk,DEAL_MAGIC)!=Magic) continue;
      long en=HistoryDealGetInteger(tk,DEAL_ENTRY); if(en!=DEAL_ENTRY_OUT && en!=DEAL_ENTRY_OUT_BY && en!=DEAL_ENTRY_INOUT) continue;
      double p=HistoryDealGetDouble(tk,DEAL_PROFIT)+HistoryDealGetDouble(tk,DEAL_SWAP)+HistoryDealGetDouble(tk,DEAL_COMMISSION);
      datetime tm=(datetime)HistoryDealGetInteger(tk,DEAL_TIME);
      st7+=p; if(p>=0){stW7++; grossW+=p;} else {stL7++; grossL+=-p;}
      if(tm>=d0){stToday+=p; if(p>=0) stWT++; else stLT++;}
      string g="HFTSRC_"+IntegerToString(HistoryDealGetInteger(tk,DEAL_POSITION_ID));
      int b=GlobalVariableCheck(g)?(int)GlobalVariableGet(g):-1;
      if(b>=0&&b<NB){ bP[b]+=p; if(p>=0) bW[b]++; else bL[b]++; }
      cum+=p;
      if(curveN>=300){ for(int q=1;q<300;q++) curve[q-1]=curve[q]; curveN=299; }
      curve[curveN]=cum; curveN++;
    }
  }
  string dy=TimeToString(DayStart(),TIME_DATE);
  todayOpened=GlobalVariableCheck("SIH_OPN_"+dy)?(int)GlobalVariableGet("SIH_OPN_"+dy):0;
}

//--- trading ---------------------------------------------------------
int OpenCount(){int n=0;for(int i=0;i<PositionsTotal();i++){ulong t=PositionGetTicket(i);if(PositionSelectByTicket(t)&&PositionGetInteger(POSITION_MAGIC)==Magic)n++;}return n;}
int OpenCountSymBot(string sym,int bot,int dir){
  int n=0;
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    if(PositionGetString(POSITION_SYMBOL)!=sym) continue;
    string g="HFTSRC_"+IntegerToString((long)t); if(!GlobalVariableCheck(g)||(int)GlobalVariableGet(g)!=bot) continue;
    bool buy=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY;
    if(dir==0 || (dir>0&&buy) || (dir<0&&!buy)) n++;
  }
  return n;
}
double LotsFor(string sym,double entry,double sl,double riskMult){
  double risk=AccountInfoDouble(ACCOUNT_BALANCE)*EffRisk()*riskMult/100.0;
  double tv=SymbolInfoDouble(sym,SYMBOL_TRADE_TICK_VALUE), ts=SymbolInfoDouble(sym,SYMBOL_TRADE_TICK_SIZE);
  if(tv<=0||ts<=0) return 0;
  double perLot=MathAbs(entry-sl)/ts*tv; if(perLot<=0) return 0;
  double step=SymbolInfoDouble(sym,SYMBOL_VOLUME_STEP), mn=SymbolInfoDouble(sym,SYMBOL_VOLUME_MIN), mx=SymbolInfoDouble(sym,SYMBOL_VOLUME_MAX);
  double lots=MathFloor(risk/perLot/step)*step;
  return MathMax(mn,MathMin(mx,lots));
}
ulong FindPos(string sym,string cm){
  ulong best=0; datetime bt=0;
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i);
    if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic||PositionGetString(POSITION_SYMBOL)!=sym) continue;
    if(StringFind(PositionGetString(POSITION_COMMENT),cm)!=0) continue;
    if(GlobalVariableCheck("HFTSRC_"+IntegerToString((long)t))) continue;
    datetime pt=(datetime)PositionGetInteger(POSITION_TIME); if(pt>=bt){bt=pt;best=t;}
  }
  return best;
}

// open one trade; riskMult scales the risk (Ferrari uses half per position)
bool OpenTrade(int si,int bot,int dir,double riskMult,string why){
  if(!AllowTrading||!master||Blocked()) return false;
  if(DemoOnly && !IsDemo()) return false;
  if(DailyLossHit()) return false;
  string sym=symN[si];
  datetime now=TimeCurrent();
  if(now-lastT[si*NB+bot]<CooldownSec) return false;
  if(OpenCount()>=MaxOpen && bot!=6) return false;
  double atr=symAtr[si]; if(atr<=0) return false;
  double pt=SymbolInfoDouble(sym,SYMBOL_POINT); int dg=(int)SymbolInfoInteger(sym,SYMBOL_DIGITS);
  double ask=SymbolInfoDouble(sym,SYMBOL_ASK), bid=SymbolInfoDouble(sym,SYMBOL_BID);
  if(ask<=0||bid<=0||pt<=0) return false;
  bool buy=(dir>0); double px=buy?ask:bid;
  double minD=((double)SymbolInfoInteger(sym,SYMBOL_TRADE_STOPS_LEVEL)+(double)SymbolInfoInteger(sym,SYMBOL_TRADE_FREEZE_LEVEL)+(double)SymbolInfoInteger(sym,SYMBOL_SPREAD)+3.0)*pt;
  double sd=MathMax(StopATR*atr,minD);
  double spread=ask-bid;
  if(spread>MaxSpreadPct/100.0*sd){ return false; }
  double sl=buy?px-sd:px+sd, tp;
  if(sigTp>0 && ((buy&&sigTp>px)||(!buy&&sigTp<px)) && MathAbs(sigTp-px)>=minD) tp=sigTp; else tp=buy?px+RR*sd:px-RR*sd;
  sl=NormalizeDouble(sl,dg); tp=NormalizeDouble(tp,dg);
  double lots=LotsFor(sym,px,sl,riskMult); if(lots<=0) return false;
  string cm="SIS HFT|"+botShort[bot];
  trade.SetExpertMagicNumber(Magic);
  bool ok=buy?trade.Buy(lots,sym,0,sl,tp,cm):trade.Sell(lots,sym,0,sl,tp,cm);
  if(!ok){ PrintFormat("%s %s order failed: %s",botName[bot],sym,trade.ResultRetcodeDescription()); lastT[si*NB+bot]=now; return false; }
  lastT[si*NB+bot]=now;
  ulong tk=FindPos(sym,cm);
  if(tk>0){ GlobalVariableSet("HFTSRC_"+IntegerToString((long)tk),(double)bot); GlobalVariableSet("HFTR_"+IntegerToString((long)tk),MathAbs(px-sl)); }
  string key="SIH_OPN_"+TimeToString(DayStart(),TIME_DATE); GlobalVariableSet(key,(GlobalVariableCheck(key)?GlobalVariableGet(key):0)+1);
  PrintFormat("%s %s %s %.2f lots SL %.5f TP %.5f (%s)",botName[bot],buy?"BUY":"SELL",sym,lots,sl,tp,why);
  return true;
}

bool MoveSL(ulong t,double newSl);

//--- bot signals (closed M1 bars, shift 1 = last closed) ------------------
int SigSweep(MqlRates &r[],double atr){
  double H=-1e100,L=1e100;
  for(int i=2;i<=21;i++){ H=MathMax(H,r[i].high); L=MathMin(L,r[i].low); }
  if(r[1].high>H && r[1].close<H && (r[1].high-MathMax(r[1].open,r[1].close))>=0.5*atr) return -1;
  if(r[1].low<L && r[1].close>L && (MathMin(r[1].open,r[1].close)-r[1].low)>=0.5*atr) return 1;
  return 0;
}
int SigRetest(MqlRates &r[],double atr){
  double H=-1e100,L=1e100;
  for(int i=4;i<=23;i++){ H=MathMax(H,r[i].high); L=MathMin(L,r[i].low); }
  if(r[3].close>H && r[2].low<=H+0.2*atr && r[2].close>H-0.2*atr && r[1].close>r[1].open && r[1].close>H) return 1;
  if(r[3].close<L && r[2].high>=L-0.2*atr && r[2].close<L+0.2*atr && r[1].close<r[1].open && r[1].close<L) return -1;
  return 0;
}
int SigSnap(MqlRates &r[]){
  double m=0; for(int i=1;i<=20;i++) m+=r[i].close; m/=20.0;
  double v=0; for(int i=1;i<=20;i++) v+=(r[i].close-m)*(r[i].close-m); double sd=MathSqrt(v/20.0);
  if(sd<=0) return 0;
  double z=(r[1].close-m)/sd;
  if(z<=-2.2 && r[1].close>r[1].open){ sigTp=m; return 1; }
  if(z>=2.2 && r[1].close<r[1].open){ sigTp=m; return -1; }
  return 0;
}
int SigSqueeze(MqlRates &r[]){
  double aS=AtrOf(r,2,7), aL=AtrOf(r,9,30);
  if(aL<=0 || aS>=0.6*aL) return 0;
  double H=-1e100,L=1e100; for(int i=2;i<=11;i++){ H=MathMax(H,r[i].high); L=MathMin(L,r[i].low); }
  double body=MathAbs(r[1].close-r[1].open);
  if(body<0.8*aL) return 0;
  if(r[1].close>H) return 1;
  if(r[1].close<L) return -1;
  return 0;
}
int SigOpen(MqlRates &r[]){
  long off=(long)TimeGMT()-(long)TimeCurrent();
  int opens[3]={0,420,810};
  MqlDateTime d;
  for(int k=0;k<3;k++){
    TimeToStruct((datetime)((long)r[1].time+off),d); int m1=d.hour*60+d.min;
    if(m1<opens[k]+15||m1>=opens[k]+45) continue;
    double H=-1e100,L=1e100; bool any=false;
    for(int i=1;i<69;i++){
      TimeToStruct((datetime)((long)r[i].time+off),d); int mm=d.hour*60+d.min;
      if(mm>=opens[k]&&mm<opens[k]+15){ H=MathMax(H,r[i].high); L=MathMin(L,r[i].low); any=true; }
    }
    if(!any) continue;
    if(r[1].close>H && r[2].close<=H) return 1;
    if(r[1].close<L && r[2].close>=L) return -1;
  }
  return 0;
}
// tick burst: needs the sampled price ring
int SigBurst(int si){
  int n=ringN[si]; if(n<RING) return 0;
  double now=ring[si*RING+((ringP[si]-1+RING)%RING)], old=ring[si*RING+((ringP[si]-13+RING*2)%RING)];
  double atr=symAtr[si]; if(atr<=0) return 0;
  double mv=now-old; if(MathAbs(mv)<0.30*atr) return 0;
  int same=0;
  for(int k=0;k<11;k++){
    double a=ring[si*RING+((ringP[si]-1-k+RING*2)%RING)], b=ring[si*RING+((ringP[si]-2-k+RING*2)%RING)];
    double st=a-b; if((mv>0&&st>0)||(mv<0&&st<0)) same++;
  }
  if(same<8) return 0;
  return mv>0?1:-1;
}

void ScanBars(int si){
  string sym=symN[si]; MqlRates r[];
  if(!Rates(sym,r,75)) return;
  symAtr[si]=AtrOf(r,1,14);
  if(r[0].time==lastBar[si]) return;           // evaluate once per new M1 bar
  lastBar[si]=r[0].time;
  double atr=symAtr[si]; if(atr<=0) return;
  string why="M1 bar";
  int d;
  sigTp=0; if(botOn[1] && (d=SigOpen(r))!=0){ OpenTrade(si,1,d,1.0,why); }
  sigTp=0; if(botOn[2] && (d=SigSweep(r,atr))!=0){ OpenTrade(si,2,d,1.0,why); }
  sigTp=0; if(botOn[3] && (d=SigRetest(r,atr))!=0){ OpenTrade(si,3,d,1.0,why); }
  sigTp=0; if(botOn[4] && (d=SigSnap(r))!=0){ OpenTrade(si,4,d,1.0,why); }
  sigTp=0; if(botOn[5] && (d=SigSqueeze(r))!=0){ OpenTrade(si,5,d,1.0,why); }
  // Ferrari starts from a sweep or a squeeze, then pyramids in ManageFerrari
  sigTp=0;
  if(botOn[6] && OpenCountSymBot(sym,6,0)==0){
    d=SigSweep(r,atr); if(d==0) d=SigSqueeze(r);
    if(d!=0){ sigTp=0; OpenTrade(si,6,d,0.5,"Ferrari start"); }
  }
  sigTp=0;
}

// Ferrari: add a position every FerrariAddATR in profit, move the older ones to break even
void ManageFerrari(int si){
  if(!botOn[6]||!AllowTrading||!master||Blocked()) return;
  string sym=symN[si]; double atr=symAtr[si]; if(atr<=0) return;
  int cnt=0, dir=0; double lastPx=0; datetime lastTm=0;
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    if(PositionGetString(POSITION_SYMBOL)!=sym) continue;
    string g="HFTSRC_"+IntegerToString((long)t); if(!GlobalVariableCheck(g)||(int)GlobalVariableGet(g)!=6) continue;
    cnt++; dir=(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY)?1:-1;
    datetime pt=(datetime)PositionGetInteger(POSITION_TIME); if(pt>=lastTm){ lastTm=pt; lastPx=PositionGetDouble(POSITION_PRICE_OPEN); }
  }
  if(cnt==0||cnt>=FerrariMax) return;
  double bid=SymbolInfoDouble(sym,SYMBOL_BID), ask=SymbolInfoDouble(sym,SYMBOL_ASK);
  double mv=(dir>0)?(bid-lastPx):(lastPx-ask);
  if(mv<FerrariAddATR*atr) return;
  sigTp=0;
  if(OpenTrade(si,6,dir,0.5,"Ferrari add")){
    for(int i=0;i<PositionsTotal();i++){
      ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
      if(PositionGetString(POSITION_SYMBOL)!=sym) continue;
      string g="HFTSRC_"+IntegerToString((long)t); if(!GlobalVariableCheck(g)||(int)GlobalVariableGet(g)!=6) continue;
      if(PositionGetDouble(POSITION_PROFIT)>0) MoveSL(t,PositionGetDouble(POSITION_PRICE_OPEN));
    }
  }
}

//--- position management ---------------------------------------------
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
}
void BreakEven(){
  for(int i=PositionsTotal()-1;i>=0;i--){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    if(PositionGetDouble(POSITION_PROFIT)<=0) continue;
    MoveSL(t,PositionGetDouble(POSITION_PRICE_OPEN));
  }
}
// partial profit at PartialAtR, then break even, then trail
void ManagePositions(){
  for(int i=PositionsTotal()-1;i>=0;i--){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    string sym=PositionGetString(POSITION_SYMBOL); int si=SymIndex(sym);
    string kr="HFTR_"+IntegerToString((long)t), kp="HFTP_"+IntegerToString((long)t);
    if(!GlobalVariableCheck(kr)) continue;
    double r0=GlobalVariableGet(kr); if(r0<=0) continue;
    bool buy=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY;
    double op=PositionGetDouble(POSITION_PRICE_OPEN), bid=SymbolInfoDouble(sym,SYMBOL_BID), ask=SymbolInfoDouble(sym,SYMBOL_ASK);
    double pd=buy?(bid-op):(op-ask);
    if(!GlobalVariableCheck(kp)){
      if(pd>=PartialAtR*r0){
        double vol=PositionGetDouble(POSITION_VOLUME), st=SymbolInfoDouble(sym,SYMBOL_VOLUME_STEP), mn=SymbolInfoDouble(sym,SYMBOL_VOLUME_MIN);
        double half=MathFloor(vol/2.0/st)*st;
        trade.SetExpertMagicNumber(Magic);
        if(half>=mn && vol-half>=mn){ if(!trade.PositionClosePartial(t,half)) PrintFormat("Partial close failed: %s",trade.ResultRetcodeDescription()); }
        GlobalVariableSet(kp,1);
        if(PositionSelectByTicket(t)) MoveSL(t,op);
      }
    } else if(si>=0 && symAtr[si]>0){
      double nsl=buy?bid-TrailATR*symAtr[si]:ask+TrailATR*symAtr[si];
      if(PositionSelectByTicket(t)) MoveSL(t,nsl);
    }
  }
}

//--- report to the website dashboard ------------------------------------
string JS(string t){ StringReplace(t,"\\","/"); StringReplace(t,"\""," "); StringReplace(t,"\r"," "); StringReplace(t,"\n"," "); return t; }
string Nm(double v){ return DoubleToString(v,2); }
string StateNow(){
  bool algo=(bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED)&&(bool)MQLInfoInteger(MQL_TRADE_ALLOWED);
  if(Blocked()) return "BLOCKED - prop mode";
  if(!AllowTrading||!algo) return !algo?"OFF - Algo Trading is off":"WATCHING (log only)";
  if(!master) return "STOPPED from panel";
  if(DailyLossHit()) return "STOPPED - loss limit";
  if(stOpen>0) return "RUNNING "+IntegerToString(stOpen)+" trade(s)";
  return "HUNTING - waiting for setups";
}
void Report(){
  if(!ReportToSite||Token=="") return;
  lastReport=TimeCurrent();
  string url=FeedURL; StringReplace(url,"a=eafeed","a=eareport"); if(StringFind(url,"eareport")<0) return;
  string login=IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)); string l4="****"+StringSubstr(login,MathMax(0,StringLen(login)-4));
  int n7=stW7+stL7; double pf=grossL>0?grossW/grossL:(grossW>0?99:0);
  double d0=DayStartBalance(), used=(d0>0)?MathMax(0,-(stToday+stFloat))/d0*100.0:0;
  string j="{\"ea\":\"HFT\",";
  j+="\"login\":\""+l4+"\",\"server\":\""+JS(AccountInfoString(ACCOUNT_SERVER))+"\",\"company\":\""+JS(AccountInfoString(ACCOUNT_COMPANY))+"\",";
  j+="\"kind\":\""+AcctKind()+"\",\"ccy\":\""+JS(AccountInfoString(ACCOUNT_CURRENCY))+"\",\"version\":\"H1.0\",\"state\":\""+JS(StateNow())+"\",";
  j+="\"mode\":\"HFT lab\",\"risk\":\""+JS(RiskName())+"\",\"paused\":"+(master?"false":"true")+",\"trading\":"+(AllowTrading?"true":"false")+",";
  j+="\"balance\":"+Nm(AccountInfoDouble(ACCOUNT_BALANCE))+",\"equity\":"+Nm(AccountInfoDouble(ACCOUNT_EQUITY))+",\"margin\":"+Nm(AccountInfoDouble(ACCOUNT_MARGIN))+",\"free\":"+Nm(AccountInfoDouble(ACCOUNT_MARGIN_FREE))+",\"level\":"+Nm(AccountInfoDouble(ACCOUNT_MARGIN_LEVEL))+",";
  j+="\"floating\":"+Nm(stFloat)+",\"open\":"+IntegerToString(stOpen)+",\"today\":"+Nm(stToday)+",\"wT\":"+IntegerToString(stWT)+",\"lT\":"+IntegerToString(stLT)+",";
  j+="\"p7\":"+Nm(st7)+",\"w7\":"+IntegerToString(stW7)+",\"l7\":"+IntegerToString(stL7)+",\"pf\":"+Nm(pf)+",";
  double eq=AccountInfoDouble(ACCOUNT_EQUITY);
  j+="\"openRisk\":0,\"marginUsed\":"+Nm(eq>0?AccountInfoDouble(ACCOUNT_MARGIN)/eq*100.0:0)+",\"dayLoss\":"+Nm(used)+",\"dayLimit\":"+Nm(DailyLossPct)+",\"seenToday\":0,\"tradedToday\":"+IntegerToString(todayOpened)+",";
  j+="\"pos\":[";
  int shown=0;
  for(int i=0;i<PositionsTotal() && shown<25;i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    string g="HFTSRC_"+IntegerToString((long)t); int b=GlobalVariableCheck(g)?(int)GlobalVariableGet(g):0; if(b<0||b>=NB) b=0;
    double p=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    if(shown>0) j+=",";
    j+="{\"s\":\""+JS(PositionGetString(POSITION_SYMBOL))+"\",\"d\":\""+(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY?"buy":"sell")+"\",\"l\":"+Nm(PositionGetDouble(POSITION_VOLUME))+",\"p\":"+Nm(p)+",\"src\":\""+JS(botName[b])+"\"}";
    shown++;
  }
  j+="],\"src\":[";
  for(int i=0;i<NB;i++){ if(i>0) j+=","; j+="{\"n\":\""+JS(botName[i])+"\",\"o\":"+IntegerToString(bOpen[i])+",\"w\":"+IntegerToString(bW[i])+",\"l\":"+IntegerToString(bL[i])+",\"p\":"+Nm(bP[i])+"}"; }
  j+="],\"curve\":[";
  int step=MathMax(1,curveN/60); bool first=true;
  for(int i=0;i<curveN;i+=step){ if(!first) j+=","; j+=Nm(curve[i]); first=false; }
  j+="],\"limits\":[]}";
  char post[], res[]; string hdr="Content-Type: application/json\r\n", rh;
  int len=StringToCharArray(j,post,0,WHOLE_ARRAY,CP_UTF8); if(len>0) ArrayResize(post,len-1);
  int code=WebRequest("POST",url+"&t="+Token,hdr,8000,post,res,rh);
  if(code!=200) PrintFormat("Dashboard report failed (%d)",code);
}

//--- panel -------------------------------------------------------------
int CardA(){ return fade==0?135:(fade==1?232:75); }
void Tx(int x,int y,string t,color c,int sz=8){ cv.FontSet("Segoe UI",-sz*10); cv.TextOut(x,y,t,Ac(c,255)); }
void TxR(int x,int y,string t,color c,int sz=8){ cv.FontSet("Segoe UI",-sz*10); cv.TextOut(x,y,t,Ac(c,255),TA_RIGHT|TA_TOP); }
void TxC(int x,int y,string t,color c,int sz=8){ cv.FontSet("Segoe UI",-sz*10); cv.TextOut(x,y,t,Ac(c,255),TA_CENTER|TA_TOP); }
string Fit(string t,int maxw,int sz){ cv.FontSet("Segoe UI",-sz*10); while(StringLen(t)>2 && cv.TextWidth(t)>maxw) t=StringSubstr(t,0,StringLen(t)-1); return t; }
void Ln(int x1,int y1,int x2,int y2,color c){ cv.Line(x1,y1,x2,y2,Ac(c,200)); }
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
  cv.FillRectangle(x,y,x+w,y+h,Ac(C'28,18,40',a));
  cv.Rectangle(x,y,x+w,y+h,Ac(C'140,70,170',235));
  cv.FillRectangle(x+1,y+1,x+w-1,y+14,Ac(C'92,40,120',MathMin(255,a+20)));
  Tx(x+6,y+1,title,C'235,200,255',7);
}
void KV(int x,int y,int w,string k,string v,color vc,int sz=8){ Tx(x,y,k,MUTED,sz); TxR(x+w,y,Fit(v,w*70/100,sz),vc,sz); }

void Panel(){
  if(!ShowPanel) return;
  bool algo=(bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED)&&(bool)MQLInfoInteger(MQL_TRADE_ALLOWED);
  string state=StateNow(); color sc=clrLime;
  if(StringFind(state,"OFF")==0||StringFind(state,"BLOCKED")==0||StringFind(state,"STOPPED")==0) sc=clrTomato; else if(StringFind(state,"WATCHING")==0) sc=clrOrange;
  int W=300,H=560;
  if(!cvReady){
    if(!cv.CreateBitmapLabel(PFX+"cv",PX,PY,W,H,COLOR_FORMAT_ARGB_NORMALIZE)){Print("Panel canvas failed to create");return;}
    ObjectSetInteger(0,PFX+"cv",OBJPROP_SELECTABLE,false);
    cvReady=true; curW=W; curH=H;
  }
  if(page!=lastPage){ ObjectsDeleteAll(0,PFX+"b_"); lastPage=page; }
  cv.Erase(Ac(clrBlack,0));
  int ba=fade==0?110:(fade==1?238:55);
  cv.FillRectangle(0,0,W-1,H-1,Ac(C'16,10,26',ba));
  cv.Rectangle(0,0,W-1,H-1,Ac(C'170,90,210',240));
  cv.FillRectangle(1,1,W-2,24,Ac(C'96,34,128',250));
  Tx(8,4,"SINGULARITY HFT LAB",clrWhite,10);
  color kc=PropFirmMode?C'150,100,230':(IsDemo()?C'40,120,200':C'200,90,40');
  cv.FillRectangle(W-72,3,W-5,22,Ac(kc,255)); TxC(W-38,5,AcctKind(),clrWhite,8);
  Tx(8,29,"Super Intelligence · fast scalping research",C'200,170,225',7);
  Tx(8,41,state,sc,11);
  Tx(8,60,Fit(IntegerToString(nSym)+" pair(s) · "+RiskName()+" risk "+DoubleToString(EffRisk(),2)+"% · "+(AllowTrading?"trading ON":"logging only"),W-16,7),C'210,190,230',7);
  int ty=76;
  cv.FillRectangle(4,ty,W-5,ty+22,Ac(C'44,22,66',250));
  Bt("pl",4,ty,34,22,"<",C'110,50,150'); Bt("pr",W-38,ty,34,22,">",C'110,50,150');
  TxC(W/2,ty+4,"PAGE "+IntegerToString(page+1)+" / 2  ·  "+(page==0?"BOTS":"RESULTS"),clrWhite,9);
  int x=4, w=W-8, y=ty+30;
  if(page==0){
    int h=20+NB*30+6; Card(x,y,w,h,"BOTS   switch each one on or off");
    int yy=y+19;
    for(int i=0;i<NB;i++){
      bool on=botOn[i];
      Tx(x+6,yy+1,Fit(botName[i],w-100,8),on?clrWhite:clrGray,8);
      Tx(x+6,yy+14,IntegerToString(bOpen[i])+" open · "+IntegerToString(bW[i])+"W/"+IntegerToString(bL[i])+"L · "+Money(bP[i]),Pl(bP[i]),7);
      Bt("b"+IntegerToString(i),x+w-52,yy,46,24,on?"ON":"off",on?C'30,120,80':C'70,70,80');
      yy+=30;
    }
    y+=h+6;
    int h2=70; Card(x,y,w,h2,"TODAY");
    KV(x+6,y+19,w-12,"Open / floating",IntegerToString(stOpen)+"  "+Money(stFloat),Pl(stFloat));
    KV(x+6,y+34,w-12,"Today",Money(stToday)+"  W"+IntegerToString(stWT)+" / L"+IntegerToString(stLT),Pl(stToday));
    KV(x+6,y+49,w-12,"7 days",Money(st7)+"  W"+IntegerToString(stW7)+" / L"+IntegerToString(stL7),Pl(st7));
  } else {
    int h=130; Card(x,y,w,h,"RISK MODE:  "+RiskName());
    int bw=(w-12-4*3)/5; string nm[5]={"INPUT","LOW","MED","HIGH","AGGR"};
    for(int i=0;i<5;i++) Bt("r"+IntegerToString(i),x+6+i*(bw+3),y+19,bw,22,nm[i],riskMode==i?(i==4?C'180,55,45':C'30,120,80'):C'70,45,100');
    int iy=y+48, iw=w-12;
    KV(x+6,iy,iw,"Risk per trade",DoubleToString(EffRisk(),2)+"%",clrWhite); iy+=14;
    KV(x+6,iy,iw,"Stop / take profit",DoubleToString(StopATR,1)+" ATR / "+DoubleToString(RR,1)+" x stop",clrWhite); iy+=14;
    KV(x+6,iy,iw,"Partial / trail",DoubleToString(PartialAtR,1)+" R / "+DoubleToString(TrailATR,1)+" ATR",clrWhite); iy+=14;
    KV(x+6,iy,iw,"Max open / Ferrari max",IntegerToString(MaxOpen)+" / "+IntegerToString(FerrariMax),clrWhite); iy+=14;
    KV(x+6,iy,iw,"Daily loss stop",DailyLossPct>0?DoubleToString(DailyLossPct,1)+"%":"off",clrWhite);
    y+=h+6;
    int h3=120; Card(x,y,w,h3,"ACCOUNT");
    KV(x+6,y+19,w-12,"Balance / equity",DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE),2)+" / "+DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY),2),clrWhite);
    double ml=AccountInfoDouble(ACCOUNT_MARGIN_LEVEL);
    KV(x+6,y+34,w-12,"Margin level",ml>0?DoubleToString(ml,0)+"%":"-",clrWhite);
    int n7=stW7+stL7; double wr=n7>0?100.0*stW7/n7:0, pf=grossL>0?grossW/grossL:(grossW>0?99:0);
    KV(x+6,y+49,w-12,"Win rate / profit factor",DoubleToString(wr,0)+"% / "+DoubleToString(pf,2),clrWhite);
    KV(x+6,y+64,w-12,"Trades opened today",IntegerToString(todayOpened),clrWhite);
    KV(x+6,y+79,w-12,"Pairs",Fit(nSym>0?symN[0]+(nSym>1?" +"+IntegerToString(nSym-1):""):"-",120,8),clrWhite);
    Tx(x+6,y+98,Fit(Blocked()?"HFT is blocked in prop mode":"HFT is high risk: use demo or small risk first",w-12,7),Blocked()?clrTomato:clrOrange,7);
  }
  int bw=(W-8-3*2)/3, y0=H-60;
  Bt("ca",4,y0,bw,25,"Close all",C'165,45,45'); Bt("cp",4+bw+2,y0,bw,25,"Close profit",C'30,120,80'); Bt("be",4+2*(bw+2),y0,bw,25,"SL to B/E",C'30,90,160');
  Bt("ms",4,y0+28,bw,25,master?"STOP bots":"START bots",master?C'170,110,25':C'30,120,80'); Bt("fd",4+bw+2,y0+28,bw,25,"Fade",C'70,45,100'); Bt("rp",4+2*(bw+2),y0+28,bw,25,"Send report",C'70,45,100');
  cv.Update(); ChartRedraw();
}
void KillPanel(){ ObjectsDeleteAll(0,PFX+"b_"); if(cvReady){ cv.Destroy(); cvReady=false; } ObjectsDeleteAll(0,PFX); }

void SaveUI(){ for(int i=0;i<NB;i++) GlobalVariableSet("SIH_BOT"+IntegerToString(i),botOn[i]?1:0); GlobalVariableSet("SIH_FADE",fade); GlobalVariableSet("SIH_RISK",riskMode); GlobalVariableSet("SIH_MASTER",master?1:0); }
void Act(string id){
  int n=StringLen(id);
  if(id=="ca") CloseAll(false); else if(id=="cp") CloseAll(true); else if(id=="be") BreakEven();
  else if(id=="ms") master=!master; else if(id=="fd") fade=(fade+1)%3; else if(id=="rp"){ Stats(); Report(); }
  else if(id=="pl"||id=="pr") page=(page+1)%2;
  else if(n==2 && StringSubstr(id,0,1)=="b"){ int k=(int)StringToInteger(StringSubstr(id,1,1)); if(k>=0&&k<NB) botOn[k]=!botOn[k]; }
  else if(n==2 && StringSubstr(id,0,1)=="r"){ riskMode=(int)StringToInteger(StringSubstr(id,1,1)); if(riskMode<0||riskMode>4) riskMode=0; }
  SaveUI(); Stats(); Panel();
}
void OnChartEvent(const int id,const long &l,const double &d,const string &s){
  if(id!=CHARTEVENT_OBJECT_CLICK) return;
  string pre=PFX+"b_"; if(StringFind(s,pre)!=0) return;
  ObjectSetInteger(0,s,OBJPROP_STATE,false);
  Act(StringSubstr(s,StringLen(pre)));
}

//--- init and timer ----------------------------------------------------
int OnInit(){
  string list=Pairs; if(list=="") list=_Symbol;
  string parts[]; int n=StringSplit(list,',',parts);
  nSym=0;
  for(int i=0;i<n && nSym<MAXSYM;i++){
    string s=parts[i]; StringTrimLeft(s); StringTrimRight(s); if(s=="") continue;
    if(Pairs!="" && SymbolSuffix!="") s=s+SymbolSuffix;
    if(!SymbolSelect(s,true)){ PrintFormat("Pair not found, skipped: %s",s); continue; }
    symN[nSym]=s; symAtr[nSym]=0; ringN[nSym]=0; ringP[nSym]=0; lastBar[nSym]=0; nSym++;
  }
  if(nSym==0){ Print("No valid pairs"); return INIT_FAILED; }
  for(int i=0;i<MAXSYM*NB;i++) lastT[i]=0;
  botOn[0]=B_Tachyon; botOn[1]=B_Quasar; botOn[2]=B_Neutrino; botOn[3]=B_Photon; botOn[4]=B_Graviton; botOn[5]=B_Pulsar; botOn[6]=B_Ferrari;
  if(GlobalVariableCheck("SIH_FADE")) fade=(int)GlobalVariableGet("SIH_FADE");
  if(fade<0||fade>2) fade=1;
  PrintFormat("SuperIntelligenceHFT 1.0 started. Pairs=%d AllowTrading=%s DemoOnly=%s Prop=%s",nSym,AllowTrading?"true":"false",DemoOnly?"true":"false",PropFirmMode?"true":"false");
  if(Blocked()) Print("HFT is blocked because PropFirmMode is true. Set AllowHFTInProp = true only if your firm allows it.");
  startTime=TimeCurrent();
  EventSetMillisecondTimer(250);
  Stats(); Panel();
  return INIT_SUCCEEDED;
}
void OnDeinit(const int r){EventKillTimer();KillPanel();}
int tick4=0;
void OnTimer(){
  tick4++;
  // sample the price of every pair 4 times a second
  for(int i=0;i<nSym;i++){
    double b=SymbolInfoDouble(symN[i],SYMBOL_BID); if(b<=0) continue;
    ring[i*RING+ringP[i]]=b; ringP[i]=(ringP[i]+1)%RING; if(ringN[i]<RING) ringN[i]++;
  }
  // refresh ATR once a second
  if(tick4%4==0){
    for(int i=0;i<nSym;i++){ MqlRates r[]; if(Rates(symN[i],r,40)) symAtr[i]=AtrOf(r,1,14); }
  }
  bool run=AllowTrading && master && !Blocked() && InSession();
  if(run){
    for(int i=0;i<nSym;i++){
      if(tick4%4==0) ScanBars(i);
      if(botOn[0]){ int d=SigBurst(i); if(d!=0){ sigTp=0; if(OpenCountSymBot(symN[i],0,d)==0) OpenTrade(i,0,d,1.0,"tick burst"); } }
      if(botOn[6] && tick4%2==0) ManageFerrari(i);
    }
  }
  if(tick4%2==0) ManagePositions();
  if(TimeCurrent()-lastStats>=5){ Stats(); lastStats=TimeCurrent(); }
  if(TimeCurrent()-lastReport>=600 && TimeCurrent()-startTime>=25) Report();
  if(tick4%2==0) Panel();
}
