const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();let bad=0;const ok=(n,c,d)=>{console.log((c?'PASS ':'FAIL ')+n+(d?' - '+d:''));if(!c)bad++};
for(const [W,mem] of [[380,0],[1280,1]]){const p=await (await b.newContext({viewport:{width:W,height:900}})).newPage();const errs=[];p.on('pageerror',x=>errs.push(String(x).slice(0,150)));
await p.route(/binance|coingecko|coinbase|frankfurter|youtube|ytimg|tradingview|googletagmanager|gdelt|alternative\.me|abacus|yahoo|fonts\.g|cdnjs/,r=>r.abort());
await p.route(/a=homefeed/,r=>r.fulfill({json:{events:[],wins:[],results:[],openBest:[{pair:'XAUUSD',dir:'buy',tag:'Scalping M15',score:72,hits:2,pct:0.4},{pair:'EURUSD',dir:'sell',tag:'Swing H4',score:55,hits:0,pct:0.2}]}}));
await p.goto('http://127.0.0.1:8799/');await p.waitForTimeout(1500);
if(mem){await p.evaluate(async()=>{const h={'content-type':'application/json'};let x=await fetch('/api/register',{method:'POST',headers:h,body:JSON.stringify({email:'u@x.com',name:'Us Er',password:'password1',terms:true})});if(!x.ok)await fetch('/api/login',{method:'POST',headers:h,body:JSON.stringify({email:'u@x.com',password:'password1'})})});await p.reload();await p.waitForTimeout(4500);await p.evaluate(()=>{S.tab='overview';render()})}
await p.waitForTimeout(2800);
const t=await p.evaluate(()=>{const e=document.getElementById('open138');return e?e.innerText:''});
ok(W+' section',/Best open trades in profit/.test(t)&&/XAUUSD/.test(t)&&/EURUSD/.test(t),t.replace(/\n/g,'|').slice(0,160));
ok(W+' score order',t.indexOf('XAUUSD')<t.indexOf('EURUSD'));
ok(W+' won label',/WON · TP2 HIT/.test(t));
ok(W+' levels hidden',!/\d{3,}\.\d/.test(t)&&/●●●/.test(t));
ok(W+' errors',errs.length===0,errs.join('|'));await p.close()}
console.log('BAD',bad);await b.close()})()
