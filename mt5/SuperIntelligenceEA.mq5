//+------------------------------------------------------------------+
//| SuperIntelligenceEA.mq5  v1.2  (panel, analytics, controls)      |
//| Reads the Super Intelligence signal feed, optionally trades it,  |
//| and shows a dashboard on the chart. Trading is risky. Results    |
//| are not guaranteed. Not financial advice. Keep your token secret.|
//| Put the EA on ONE chart only.                                    |
//+------------------------------------------------------------------+
#property copyright "Super Intelligence"
#property version   "1.40"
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
input double MaxDeviationPct = 0.5;    // skip a signal if broker price is further than this % from signal entry
input string AllowedSources = "tvp,ict,si,bd,tb"; // strategies to trade: tvp=Technical, ict=ICT, si=Scalper/Swing, bd=Strategy Board, tb=Time based
input double DailyLossPct = 3.0;       // stop NEW trades when today's loss reaches this % of balance (0 = off)
input bool   UseFinalTP   = true;      // true = TP at the last signal target, false = TP1 only
input double MaxLots      = 5.0;       // safety cap: never open more than this many lots in one trade (0 = broker maximum)
input string CommentBrand  = "SIS Research"; // start of the trade comment (MT5 allows only 31 characters: brand|source|strategy|timeframe)
input bool   ShowPanel    = true;
input bool   TestTrade    = false;     // true = one minimum-lot test trade on this chart (needs AllowTrading)

CTrade trade;
string PFX="SIP_";
datetime lastPoll=0, lastOkPoll=0, lastStats=0;
int  lastHttp=0, polls=0, lastCount=0, seenTvp=0, seenBd=0, seenTb=0, seenIct=0, seenSi=0;
bool paused=false;
double stFloat=0, stToday=0, st7=0; int stOpen=0, stW7=0, stL7=0, stWT=0, stLT=0, opTvp=0, opBd=0, opTb=0, opIct=0, opSi=0;

void CloseAll(bool onlyProfit);
void BreakEven();
void SLToLastTP();
bool Seen(string id){return GlobalVariableCheck("SI_"+id);}
void Mark(string id){GlobalVariableSet("SI_"+id,(double)TimeCurrent());}

string Field(string j,string key){
  string k="\""+key+"\":";int p=StringFind(j,k); if(p<0) return "";
  p+=StringLen(k); if(StringSubstr(j,p,1)=="\"") {p++; int e=StringFind(j,"\"",p); return StringSubstr(j,p,e-p);}
  int e1=StringFind(j,",",p), e2=StringFind(j,"}",p), e3=StringFind(j,"]",p);
  int e=e1; if(e<0||(e2>=0&&e2<e)) e=e2; if(e<0||(e3>=0&&e3<e)) e=e3;
  return StringSubstr(j,p,e-p);
}
string MapSymbol(string s){ if(s=="GOLD") s="XAUUSD"; if(s=="SILVER") s="XAGUSD"; if(s=="BTC") s="BTCUSD"; return s+SymbolSuffix; }
bool SrcOk(string src){ return StringFind(","+AllowedSources+",", ","+src+",")>=0; }
bool IsDemo(){ return AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO; }
datetime DayStart(){ MqlDateTime t; TimeToStruct(TimeCurrent(),t); t.hour=0;t.min=0;t.sec=0; return StructToTime(t); }

double LotsFor(string sym,double entry,double sl){
  double risk=AccountInfoDouble(ACCOUNT_BALANCE)*RiskPercent/100.0;
  double tv=SymbolInfoDouble(sym,SYMBOL_TRADE_TICK_VALUE), ts=SymbolInfoDouble(sym,SYMBOL_TRADE_TICK_SIZE);
  if(tv<=0||ts<=0) return 0;
  double perLot=MathAbs(entry-sl)/ts*tv; if(perLot<=0) return 0;
  double step=SymbolInfoDouble(sym,SYMBOL_VOLUME_STEP), mn=SymbolInfoDouble(sym,SYMBOL_VOLUME_MIN), mx=SymbolInfoDouble(sym,SYMBOL_VOLUME_MAX);
  double lots=MathFloor(risk/perLot/step)*step;
  if(MaxLots>0) mx=MathMin(mx,MaxLots);
  return MathMax(mn,MathMin(mx,lots));
}

//--- statistics -----------------------------------------------------
void Stats(){
  stOpen=0; stFloat=0; opTvp=0; opBd=0; opTb=0; opIct=0; opSi=0;
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i); if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic) continue;
    stOpen++; stFloat+=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
    string c=PositionGetString(POSITION_COMMENT);
    if(StringFind(c,"|tvp|")>=0||StringFind(c,"tvp:")>=0) opTvp++; else if(StringFind(c,"|ict|")>=0||StringFind(c,"ict:")>=0) opIct++; else if(StringFind(c,"|si|")>=0||StringFind(c,"si:")>=0) opSi++; else if(StringFind(c,"|bd|")>=0||StringFind(c,"bd:")>=0) opBd++; else if(StringFind(c,"|tb|")>=0||StringFind(c,"tb:")>=0) opTb++;
  }
  stToday=0; st7=0; stW7=0; stL7=0; stWT=0; stLT=0;
  datetime from=TimeCurrent()-7*86400, d0=DayStart();
  if(!HistorySelect(from,TimeCurrent()+86400)) return;
  for(int i=0;i<HistoryDealsTotal();i++){
    ulong tk=HistoryDealGetTicket(i); if(tk==0) continue;
    if(HistoryDealGetInteger(tk,DEAL_MAGIC)!=Magic) continue;
    long en=HistoryDealGetInteger(tk,DEAL_ENTRY); if(en!=DEAL_ENTRY_OUT && en!=DEAL_ENTRY_OUT_BY && en!=DEAL_ENTRY_INOUT) continue;
    double p=HistoryDealGetDouble(tk,DEAL_PROFIT)+HistoryDealGetDouble(tk,DEAL_SWAP)+HistoryDealGetDouble(tk,DEAL_COMMISSION);
    datetime tm=(datetime)HistoryDealGetInteger(tk,DEAL_TIME);
    st7+=p; if(p>=0) stW7++; else stL7++;
    if(tm>=d0){stToday+=p; if(p>=0) stWT++; else stLT++;}
  }
}
bool DailyLossHit(){
  if(DailyLossPct<=0) return false;
  double bal=AccountInfoDouble(ACCOUNT_BALANCE); if(bal<=0) return false;
  return (stToday+stFloat) <= -bal*DailyLossPct/100.0;
}

//--- trading --------------------------------------------------------
int OpenCount(){int n=0;for(int i=0;i<PositionsTotal();i++){ulong t=PositionGetTicket(i);if(PositionSelectByTicket(t)&&PositionGetInteger(POSITION_MAGIC)==Magic)n++;}return n;}

void StoreTPs(string comment,string sym,double &tps[]){
  ulong best=0; datetime bt=0;
  for(int i=0;i<PositionsTotal();i++){
    ulong t=PositionGetTicket(i);
    if(!PositionSelectByTicket(t)||PositionGetInteger(POSITION_MAGIC)!=Magic||PositionGetString(POSITION_SYMBOL)!=sym) continue;
    if(StringFind(PositionGetString(POSITION_COMMENT),comment)!=0) continue;
    if(GlobalVariableCheck("SIT1_"+IntegerToString((long)t))) continue;
    datetime pt=(datetime)PositionGetInteger(POSITION_TIME); if(pt>=bt){bt=pt;best=t;}
  }
  if(best==0) return;
  for(int k=0;k<ArraySize(tps)&&k<4;k++) GlobalVariableSet("SIT"+IntegerToString(k+1)+"_"+IntegerToString((long)best),tps[k]);
}

string CleanTxt(string x){ StringReplace(x,"|"," "); StringReplace(x,"\""," "); return x; }
string TfTxt(string tf){ if(tf=="") return ""; return tf; }

void Handle(string o){
  string id=Field(o,"id"); if(id==""||Seen(id)) return;
  string src=Field(o,"src"), snm=CleanTxt(Field(o,"nm")), stf=TfTxt(Field(o,"tf"));
  string sym=MapSymbol(Field(o,"sym")), dir=Field(o,"dir");
  double sl=StringToDouble(Field(o,"sl")), entry=StringToDouble(Field(o,"entry"));
  double tps[]; int tp=StringFind(o,"\"tp\":[");
  if(tp>=0){ string t=StringSubstr(o,tp+6); int b=StringFind(t,"]"); string parts[]; int n=StringSplit(StringSubstr(t,0,b),',',parts); ArrayResize(tps,n); for(int i=0;i<n;i++) tps[i]=StringToDouble(parts[i]); }
  Mark(id); GlobalVariableSet("SI_LASTSIG",(double)TimeCurrent());
  if(src=="tvp") seenTvp++; else if(src=="ict") seenIct++; else if(src=="si") seenSi++; else if(src=="bd") seenBd++; else if(src=="tb") seenTb++;
  double tp1=ArraySize(tps)>0?tps[0]:0, tpL=ArraySize(tps)>0?tps[ArraySize(tps)-1]:0;
  PrintFormat("Signal %s %s %s entry %.5f sl %.5f tp1 %.5f last tp %.5f",id,sym,dir,entry,sl,tp1,tpL);
  if(!AllowTrading){Print("AllowTrading is false: signal logged only");return;}
  if(paused){Print("Paused from the panel: signal logged only");return;}
  if(!SrcOk(src)){Print("Strategy ",src," is not in AllowedSources: skipped");return;}
  if(DemoOnly && !IsDemo()){Print("Not a demo account: trade skipped");return;}
  if(DailyLossHit()){Print("Daily loss limit reached: no new trades today");return;}
  if(OpenCount()>=MaxOpen){Print("Max open reached");return;}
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
  if(!ok) Print("Order failed: ",trade.ResultRetcodeDescription()); else StoreTPs(cm,sym,tps);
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

//--- panel ----------------------------------------------------------
void Rect(string n,int x,int y,int w,int h,color bg){
  if(ObjectFind(0,PFX+n)<0) ObjectCreate(0,PFX+n,OBJ_RECTANGLE_LABEL,0,0,0);
  ObjectSetInteger(0,PFX+n,OBJPROP_XDISTANCE,x);ObjectSetInteger(0,PFX+n,OBJPROP_YDISTANCE,y);
  ObjectSetInteger(0,PFX+n,OBJPROP_XSIZE,w);ObjectSetInteger(0,PFX+n,OBJPROP_YSIZE,h);
  ObjectSetInteger(0,PFX+n,OBJPROP_BGCOLOR,bg);ObjectSetInteger(0,PFX+n,OBJPROP_BORDER_TYPE,BORDER_FLAT);
  ObjectSetInteger(0,PFX+n,OBJPROP_COLOR,C'60,90,140');ObjectSetInteger(0,PFX+n,OBJPROP_SELECTABLE,false);ObjectSetInteger(0,PFX+n,OBJPROP_BACK,false);
}
void Lbl(string n,int x,int y,string t,color c,int sz=9){
  if(ObjectFind(0,PFX+n)<0) ObjectCreate(0,PFX+n,OBJ_LABEL,0,0,0);
  ObjectSetInteger(0,PFX+n,OBJPROP_XDISTANCE,x);ObjectSetInteger(0,PFX+n,OBJPROP_YDISTANCE,y);
  ObjectSetString(0,PFX+n,OBJPROP_TEXT,t);ObjectSetInteger(0,PFX+n,OBJPROP_COLOR,c);ObjectSetInteger(0,PFX+n,OBJPROP_FONTSIZE,sz);
  ObjectSetString(0,PFX+n,OBJPROP_FONT,"Segoe UI");ObjectSetInteger(0,PFX+n,OBJPROP_SELECTABLE,false);
}
void Btn(string n,int x,int y,int w,int h,string t,color bg){
  if(ObjectFind(0,PFX+n)<0) ObjectCreate(0,PFX+n,OBJ_BUTTON,0,0,0);
  ObjectSetInteger(0,PFX+n,OBJPROP_XDISTANCE,x);ObjectSetInteger(0,PFX+n,OBJPROP_YDISTANCE,y);
  ObjectSetInteger(0,PFX+n,OBJPROP_XSIZE,w);ObjectSetInteger(0,PFX+n,OBJPROP_YSIZE,h);
  ObjectSetString(0,PFX+n,OBJPROP_TEXT,t);ObjectSetInteger(0,PFX+n,OBJPROP_BGCOLOR,bg);ObjectSetInteger(0,PFX+n,OBJPROP_COLOR,clrWhite);
  ObjectSetInteger(0,PFX+n,OBJPROP_FONTSIZE,8);ObjectSetInteger(0,PFX+n,OBJPROP_SELECTABLE,false);
}
string Money(double v){return (v>=0?"+":"")+DoubleToString(v,2);}
color Pl(double v){return v>0?clrLime:(v<0?clrTomato:clrSilver);}

void Panel(){
  if(!ShowPanel) return;
  datetime now=TimeCurrent(); bool flash=(((long)now)%2==0);
  bool algo=(bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED)&&(bool)MQLInfoInteger(MQL_TRADE_ALLOWED);
  bool feedOk=(lastHttp==200 && now-lastOkPoll<=MathMax(30,PollSeconds)*2+5);
  bool newSig=GlobalVariableCheck("SI_LASTSIG") && now-(datetime)GlobalVariableGet("SI_LASTSIG")<15;
  bool lossHit=DailyLossHit(), scanning=(now-lastPoll<=3);
  string state; color sc;
  if(Token==""||(!feedOk && lastHttp!=0 && lastHttp!=200)){state="OFF - feed problem";sc=clrTomato;}
  else if(!AllowTrading||paused||!algo){state=paused?"PAUSED":(!algo?"OFF - Algo Trading is off":"WATCHING (log only)");sc=clrOrange;}
  else if(newSig){state="ANALYSING new signal";sc=clrAqua;}
  else if(stOpen>0){state="RUNNING "+IntegerToString(stOpen)+" trade(s)";sc=clrLime;}
  else if(scanning){state="SCANNING";sc=clrDodgerBlue;}
  else {state="ACTIVE - waiting for setups";sc=clrLime;}
  int x=10,y=22,w=300;
  Rect("bg",x,y,w,402,C'14,20,38');
  Rect("hd",x,y,w,24,C'10,60,110');
  Lbl("t",x+8,y+4,"SUPER INTELLIGENCE",clrWhite,10);
  Lbl("l1",x+196,y+3,"●",feedOk?clrLime:(lastHttp==0?clrGray:clrRed),12);
  Lbl("l2",x+216,y+3,"●",(AllowTrading&&algo&&!paused)?clrLime:clrOrange,12);
  Lbl("l3",x+236,y+3,"●",newSig?(flash?clrOrange:clrYellow):clrGray,12);
  Lbl("l4",x+256,y+3,"●",lossHit?clrRed:clrLime,12);
  Lbl("lc",x+8,y+28,"Singularity Research · lights: feed trading signal risk",C'110,130,160',7);
  Lbl("st",x+8,y+42,state,sc,11);
  Lbl("md",x+8,y+62,(IsDemo()?"DEMO":"LIVE")+" account · "+(AllowTrading?"trading ON":"logging only")+" · risk "+DoubleToString(RiskPercent,2)+"%",clrSilver,8);
  Lbl("fd",x+8,y+78,"Feed: "+(feedOk?"OK":"ERROR "+IntegerToString(lastHttp))+" · "+(lastOkPoll>0?TimeToString(lastOkPoll,TIME_SECONDS):"--")+" · "+IntegerToString(lastCount)+" running signals",feedOk?clrLime:clrTomato,8);
  Rect("a1",x+6,y+96,w-12,1,C'60,90,140');
  Lbl("h1",x+8,y+100,"RESULTS (this EA, magic "+IntegerToString(Magic)+")",clrDodgerBlue,8);
  Lbl("o1",x+8,y+116,"Open: "+IntegerToString(stOpen)+"   Floating: "+Money(stFloat),Pl(stFloat),9);
  Lbl("o2",x+8,y+132,"Today: "+Money(stToday)+"   W "+IntegerToString(stWT)+" / L "+IntegerToString(stLT),Pl(stToday),9);
  int n7=stW7+stL7; double wr=n7>0?100.0*stW7/n7:0;
  Lbl("o3",x+8,y+148,"7 days: "+Money(st7)+"   W "+IntegerToString(stW7)+" / L "+IntegerToString(stL7)+"   win "+DoubleToString(wr,0)+"%",Pl(st7),9);
  Rect("a2",x+6,y+166,w-12,1,C'60,90,140');
  Lbl("h2",x+8,y+170,"STRATEGIES  (open now | signals seen)",clrDodgerBlue,8);
  Lbl("s1",x+8,y+186,"Technical (tvp): "+IntegerToString(opTvp)+" | "+IntegerToString(seenTvp)+(SrcOk("tvp")?"":"  off"),SrcOk("tvp")?clrSilver:clrGray,9);
  Lbl("s4",x+8,y+202,"ICT (ict): "+IntegerToString(opIct)+" | "+IntegerToString(seenIct)+(SrcOk("ict")?"":"  off"),SrcOk("ict")?clrSilver:clrGray,8);
  Lbl("s5",x+158,y+202,"Scalper/Swing (si): "+IntegerToString(opSi)+" | "+IntegerToString(seenSi)+(SrcOk("si")?"":"  off"),SrcOk("si")?clrSilver:clrGray,8);
  Lbl("s2",x+8,y+218,"Strategy Board (bd): "+IntegerToString(opBd)+" | "+IntegerToString(seenBd)+(SrcOk("bd")?"":"  off"),SrcOk("bd")?clrSilver:clrGray,8);
  Lbl("s3",x+158,y+218,"Time based (tb): "+IntegerToString(opTb)+" | "+IntegerToString(seenTb)+(SrcOk("tb")?"":"  off"),SrcOk("tb")?clrSilver:clrGray,8);
  Rect("a3",x+6,y+236,w-12,1,C'60,90,140');
  Lbl("h3",x+8,y+240,"RECOMMENDED CHECKS",clrDodgerBlue,8);
  string r1=algo?"OK  Algo Trading is on":"FIX Turn on Algo Trading (top bar)";
  string r2=lossHit?"STOP Daily loss limit reached":"OK  Daily loss "+DoubleToString(DailyLossPct,1)+"% limit not reached";
  string r3=(RiskPercent<=1.0)?"OK  Risk per trade "+DoubleToString(RiskPercent,2)+"% (keep at 1% or less)":"WARN Risk per trade above 1%";
  string r4=(stOpen>=MaxOpen)?"WARN Max open trades reached":"OK  Open "+IntegerToString(stOpen)+" of max "+IntegerToString(MaxOpen);
  Lbl("r1",x+8,y+256,r1,algo?clrLime:clrTomato,8);Lbl("r2",x+8,y+270,r2,lossHit?clrTomato:clrLime,8);
  Lbl("r3",x+8,y+284,r3,RiskPercent<=1.0?clrLime:clrOrange,8);Lbl("r4",x+8,y+298,r4,stOpen>=MaxOpen?clrOrange:clrLime,8);
  Btn("b1",x+6,y+316,142,22,"Close all",C'150,40,40');
  Btn("b2",x+152,y+316,142,22,"Close in profit",C'30,110,70');
  Btn("b3",x+6,y+342,142,22,"SL to break even",C'30,80,150');
  Btn("b4",x+152,y+342,142,22,"SL to last TP hit",C'80,60,150');
  Btn("b5",x+6,y+368,288,22,paused?"Resume trading":"Pause trading (keep watching)",paused?C'30,110,70':C'150,100,20');
  ChartRedraw();
}
void KillPanel(){ ObjectsDeleteAll(0,PFX); }

void OnChartEvent(const int id,const long &l,const double &d,const string &s){
  if(id!=CHARTEVENT_OBJECT_CLICK) return;
  string n=s; if(StringFind(n,PFX)!=0) return;
  ObjectSetInteger(0,n,OBJPROP_STATE,false);
  if(n==PFX+"b1"){ CloseAll(false); Print("Panel: close all"); }
  else if(n==PFX+"b2"){ CloseAll(true); Print("Panel: close in profit"); }
  else if(n==PFX+"b3"){ BreakEven(); Print("Panel: break even"); }
  else if(n==PFX+"b4"){ SLToLastTP(); Print("Panel: SL to last TP hit"); }
  else if(n==PFX+"b5"){ paused=!paused; PrintFormat("Panel: trading %s",paused?"paused":"resumed"); }
  Stats(); Panel();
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
  PrintFormat("SuperIntelligenceEA 1.2 started on %s. AllowTrading=%s DemoOnly=%s",_Symbol,AllowTrading?"true":"false",DemoOnly?"true":"false");
  EventSetTimer(1); Poll(); Stats(); Panel(); if(TestTrade) DoTestTrade();
  return INIT_SUCCEEDED;
}
void OnDeinit(const int r){EventKillTimer();KillPanel();}
void OnTimer(){
  if(TimeCurrent()-lastPoll>=MathMax(30,PollSeconds)) Poll();
  if(TimeCurrent()-lastStats>=5){Stats();lastStats=TimeCurrent();}
  Panel();
}
