import fs from 'fs';
const src=fs.readFileSync('cf/worker-with-site.js','utf8');
const grab=(a,e)=>{const i=src.search(a);return src.slice(i,src.indexOf(e,i))};
const {paScan}=new Function(grab(/function tvpSim\(/,'function ict2Scan')+grab(/const PA_SG =/,'async function paStep')+';return {paScan}')();
function mk(build){const D={t:[],o:[],h:[],l:[],c:[]};let p=1000,i=0,seed=5;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
 const add=(o,c,uw=.25,lw=.25)=>{D.t.push(1.7e9-3*86400+(i++)*900);D.o.push(o);D.c.push(c);D.h.push(Math.max(o,c)+uw);D.l.push(Math.min(o,c)-lw);p=c};
 // start on a Tuesday 00:00 UTC: 1.7e9 is Tue 14 Nov 2023 22:13; shift
 for(let k=0;k<330;k++){const n=(rnd()-.5)*.3;add(p,p+.3+n)}
 build(add,()=>p,D); add(p,p+.05); return D}
const has=(D,sg,dir)=>paScan(D,sg).some(s=>s.dir===dir&&s.i>=D.c.length-3);
const T={};
T.pa_eng=mk((add,P)=>{for(let k=0;k<6;k++)add(P(),P()-.5,.1,.1);add(P(),P()-.7,.05,.1);const o0=P();add(o0-.05,o0+.7+.5-.7+.4,.1,.2)});
T.pa_mst=mk((add,P)=>{for(let k=0;k<6;k++)add(P(),P()-.5,.1,.1);add(P(),P()-1.6,.05,.1);const q=P();add(q-.05,q-.15,.3,.3);const top=q+1.3;add(q-.1,top,.1,.1)});
T.pa_3ws=mk((add,P)=>{for(let k=0;k<2;k++)add(P(),P()-.3,.1,.1);for(let k=0;k<3;k++){const o=P()-.05;add(o,o+.9,.05,.1)}});
T.pa_har=mk((add,P)=>{for(let k=0;k<6;k++)add(P(),P()-.5,.1,.1);add(P(),P()-1.6,.05,.1);const q=P();add(q+.3,q+.7,.1,.1);add(q+.6,q+1.9,.1,.1)});
T.pa_mar=mk((add,P)=>{const o=P();add(o,o+2.8,.02,.02)});
T.pa_3br=mk((add,P)=>{for(let k=0;k<5;k++)add(P(),P()+.2);const o=P();add(o,o+2.2,.05,.05);const q=P();add(q-.1,q+.2,.3,.1);const r=P();add(r,r+1.0,.1,.1)});
T.pa_clx=mk((add,P)=>{for(let k=0;k<5;k++)add(P(),P()+.9,.1,.1);const o=P();add(o,o+3.2,.1,.1);const q=P();add(q,q-2.0,.1,.1)});
T.pa_flg=mk((add,P)=>{for(let k=0;k<8;k++)add(P(),P()+.8,.1,.1);for(let k=0;k<5;k++)add(P(),P()-.1,.1,.1);const o=P();add(o,o+1.2,.1,.1)});
T.pa_tri=mk((add,P)=>{let hi=6,lo=-6;const b=P();for(let k=0;k<20;k++){const u=b+hi*(1-k/22),d=b+lo*(1-k/22);add(k%2?u-1.5:d+1.5,k%2?d+1.5:u-1.5,Math.max(.1,u-Math.max(P(),b)),.1)}const o=P();add(o,o+6,.1,.1)});
for(const[k,D] of Object.entries(T)){const all=paScan(D,k);console.log(k,'total',all.length,'buy-last',has(D,k,'buy'))}
{const D=T.pa_tri,n=D.c.length,j=n-2,H=D.h,L=D.l,mx=(a,b)=>Math.max(...H.slice(a,b+1)),mn=(a,b)=>Math.min(...L.slice(a,b+1));console.log('tri',mx(j-20,j-11),mx(j-10,j-1),mn(j-20,j-11),mn(j-10,j-1),D.c[j],D.o[j])}
{const D=T.pa_3ws,n=D.c.length,j=n-2;const b=i=>Math.abs(D.c[i]-D.o[i]);let a=0;for(let i=j-13;i<=j;i++)a+=Math.max(D.h[i]-D.l[i],Math.abs(D.h[i]-D.c[i-1]),Math.abs(D.l[i]-D.c[i-1]));a/=14;console.log('3ws a',a.toFixed(2),'bodies',b(j).toFixed(2),b(j-1).toFixed(2),b(j-2).toFixed(2),'opens',D.o[j],D.o[j-1],D.o[j-2],'closes',D.c[j],D.c[j-1],D.c[j-2],'uw',(D.h[j]-D.c[j]).toFixed(2))}
