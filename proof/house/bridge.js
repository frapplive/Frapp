/* the drawing alone, told what to show by the app around it */
const cv=$('#cv');let last=0,D0=0,slow=0,cap=2.5,bottom=300,botNow=null,typing=false,raf=0,blank=false,topIn=20,fade=0,began=false,crestPath=new Path2D(CREST);
const tell=m=>window.ReactNativeWebView?ReactNativeWebView.postMessage(JSON.stringify(m)):console.log(JSON.stringify(m));
const T00=performance.now();
function measure(){}
function size(){W=innerWidth;H=innerHeight;K=Math.min(W/390,1.15);D=Math.min(devicePixelRatio||1,cap);cv.width=Math.round(W*D);cv.height=Math.round(H*D);ctx=cv.getContext('2d')}
addEventListener('resize',size);
let phase='house',ds=[],ws=[];
const q=(a,p)=>{const b=[...a].sort((x,y)=>x-y);return b.length?+b[Math.min(b.length-1,Math.floor(b.length*p))].toFixed(1):0};
function report(next){if(ds.length>1){const s=ds.reduce((a,b)=>a+b,0);tell({t:'perf',phase,frames:ds.length,fps:+(1000*ds.length/s).toFixed(1),blank,gaps:ds.map((x,i)=>[i,Math.round(x)]).filter(x=>x[1]>60).slice(0,12),p50:q(ds,.5),p95:q(ds,.95),worst:q(ds,1),over34:ds.filter(x=>x>34).length,drawP50:q(ws,.5),drawP95:q(ws,.95),D:+D.toFixed(2),W,H})}ds=[];ws=[];phase=next}
let first=true;
function tick(t){raf=requestAnimationFrame(tick);const raw=t-last*1000,now=t/1000,dt=Math.min(.05,now-last||.016);if(last&&raw<20000)ds.push(raw);last=now;st.time+=dt;stepTweens(t);
  
  {const hi=Math.max(56,topIn+18);st.top=lerp(lerp(Math.max(96,topIn+40),hi,st.close),hi,ease.soft(st.walk))};const target=H-bottom;if(botNow===null)botNow=target;botNow=lerp(botNow,target,1-Math.exp(-dt*(typing?20:9)));st.bot=botNow;
  const w0=performance.now();frameOne(dt);ws.push(performance.now()-w0);if(first){first=false;requestAnimationFrame(()=>tell({t:'drawn',ms:Math.round(performance.now()-T00)}))}}
function frameOne(dt){ctx.setTransform(D,0,0,D,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.textAlign='left';scene.frame();if(blank){ctx.fillStyle='#2a2350';ctx.fillRect(0,0,W,H);return}ctx.save();scene.draw(dt);ctx.restore();fade=lerp(fade,typing&&st.walk<.5?1:0,1-Math.exp(-dt*9));if(fade>.01){const g=ctx.createLinearGradient(0,botNow-90,0,botNow+34);g.addColorStop(0,'rgba(11,10,13,0)');g.addColorStop(1,`rgba(11,10,13,${.86*fade})`);ctx.fillStyle=g;ctx.fillRect(0,botNow-90,W,H)}}
const DO={
  phase:v=>report(v),
  bottom:v=>{bottom=v;if(!began){began=true;raf=requestAnimationFrame(tick)}},
  top:v=>{topIn=v},blank:v=>{blank=!!v},
  typing:v=>{typing=v;to(st,'focus',v&&st.walk>.99?1:0,420,ease.io)},
  close:v=>{to(st,'close',v,620,ease.io);to(st,'bulbs',v,500)},
  digits:n=>{for(let i=st.digits;i<n;i++)st.bulbAt[i]=st.time+(i-st.digits)*.07;st.digits=n},
  walk:()=>{to(st,'bulbs',0,400);to(st,'door',1,700,ease.io);to(st,'walk',1,scene.walkMs,t=>t,200).then(()=>{st.phase='room';tell({t:'inside'})});to(st,'lit',.35,1200,ease.io,1800)},
  name:v=>setName(v),
  color:v=>{accent(v);st.whip=.5;to(st,'whip',0,900,ease.out)},
  fill:()=>{st.school='Cyprus-Rhodes';st.schoolAt=st.time;st.plaque=['Epsilon Chi','Est. 1919'];st.plaqueAt=st.time+.16;to(st,'rug',1,900);to(st,'chairs',1,620,t=>t,300);to(st,'mantel',1,620,t=>t,500);to(st,'lamp',1,520,t=>t,600);to(st,'lit',1,1100,ease.soft,700);st.slotAt=st.time+.25;st.slots=1;st.people='abcdefghijk'.split('').map((seed,i)=>({seed,born:st.time+.4+i*.06}));st.me={first:'Casey',last:'C',photo:'casey',born:st.time+.3}}};
window.house=l=>{l.forEach(([k,v])=>DO[k](v))};
document.fonts.load('900 20px Figtree').then(()=>Promise.all(['700','600','500'].map(w=>document.fonts.load(w+' 20px Figtree')))).then(()=>{size();tell({t:'ready',ms:Math.round(performance.now()-T00),dpr:devicePixelRatio,ua:navigator.userAgent,W:innerWidth,H:innerHeight})});
