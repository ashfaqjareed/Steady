window.w=ms=>new Promise(r=>setTimeout(r,ms));
window.b=t=>[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===t||x.getAttribute('aria-label')===t);
window.until=async(f,ms=6000)=>{const e=Date.now()+ms;while(Date.now()<e){const v=f();if(v)return v;await w(60)}throw Error('timeout '+f)};
window.tap=async t=>{(await until(()=>b(t))).click();await w(80)};
window.typ=async(sel,v)=>{const i=await until(()=>document.querySelector(sel));Object.getOwnPropertyDescriptor(i.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(i,v);i.dispatchEvent(new Event('input',{bubbles:true}));await w(60)};
window.ttl=t=>until(()=>[...document.querySelectorAll('.su-title')].some(x=>x.textContent===t)&&document.querySelectorAll('.su-title').length===1);
window.pin=async p=>{for(const d of p){b(d).click();await w(40)}};
// Samples the success tick on every frame against the keypad and the screen.
window.measure=async(ms=1000)=>{const out=[];const t0=performance.now();
 while(performance.now()-t0<ms){await new Promise(r=>requestAnimationFrame(r));
  const d=document.querySelector('.tick-disc'),c=document.querySelector('.tick-check'),k=document.querySelector('.keypad'),s=document.querySelector('.pin-stage');
  if(!d||!k||!s)continue;const m=e=>{const r=e.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2,r.width]};
  const[dx,dy,dw]=m(d),[kx]=m(k),[sx,sy]=m(s);out.push([dx-kx,dx-sx,dy-sy,dw])}
 const mx=i=>Math.max(...out.map(o=>Math.abs(o[i])));
 return{frames:out.length,offKeypadX:+mx(0).toFixed(2),offStageX:+mx(1).toFixed(2),offStageY:+mx(2).toFixed(2),finalWidth:out.at(-1)?.[3]}};
window.signupTo=async()=>{await tap('Start');await ttl('What do I call you?');await typ('#su-name','Ashfaq');await tap('Beanie');await tap('Next');await ttl('What matters now?');for(const t of['Fitness','Sleep','Learning'])await tap(t);await tap('Next');await ttl('How do you move?');await tap('Next');await ttl('Your nights');await typ('#su-wake','06:30');await tap('Next');await ttl('Why bother?');await typ('#su-why','I want to feel strong at forty');await tap('Next');await ttl('Your first week');await tap('Looks right');await ttl('Pick six digits')};
// Anything sticking out of the screen or its card, small tap targets, and text under 4.5:1.
window.audit=()=>{const W=innerWidth,bad=[],small=[],low=[];
 const lin=c=>{c/=255;return c<=.03928?c/12.92:((c+.055)/1.055)**2.4};
 const cv=document.createElement('canvas');cv.width=cv.height=1;const cx=cv.getContext('2d',{willReadFrequently:true});
 const rgba=s=>{cx.clearRect(0,0,1,1);cx.fillStyle=s;cx.fillRect(0,0,1,1);const d=cx.getImageData(0,0,1,1).data;return[d[0],d[1],d[2],d[3]/255]};
 const over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])).concat(1);
 const bg=e=>{const st=[];for(let n=e;n;n=n.parentElement){const c=rgba(getComputedStyle(n).backgroundColor);if(c[3]>0)st.push(c);if(c[3]>=.99)break}return st.reverse().reduce((b,c)=>over(c,b),[255,255,255,1])};
 const L=c=>.2126*lin(c[0])+.7152*lin(c[1])+.0722*lin(c[2]);
 for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect();if(!r.width||!r.height)continue;const cs=getComputedStyle(e);if(cs.visibility==='hidden')continue;
  const scr=e.closest('.mg-scroll,.mg-wrap,.presets,[class*=scroll]');const id=e.tagName+'.'+(e.className?.baseVal??e.className);
  if(!scr&&(r.right>W+1||r.left<-1)&&!e.closest('svg'))bad.push(id+' '+Math.round(r.left)+'-'+Math.round(r.right));
  if(e.matches('button,a,input,[role=switch]')&&!e.closest('.mg,.month-grid,table')&&(r.width<40||r.height<40))small.push(id+' '+Math.round(r.width)+'x'+Math.round(r.height));
  const own=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
  if(own&&!e.closest('svg')&&!e.matches(':disabled')&&!e.closest(':disabled')){const b=bg(e),f=over(rgba(cs.color),b),a=L(f),c=L(b),q=(Math.max(a,c)+.05)/(Math.min(a,c)+.05);const big=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.6&&+cs.fontWeight>=700);if(q<(big?3:4.5))low.push(id+' '+q.toFixed(2)+' '+e.textContent.trim().slice(0,18))}}
 const u=a=>[...new Set(a)].slice(0,12);return{sw:document.documentElement.scrollWidth,W,bad:u(bad),small:u(small),low:u(low)}};
window.views=async()=>{const o={};for(const v of['Today','Month','Insights','You']){await tap(v);await w(1100);const a=audit();if(a.sw>a.W||a.bad.length||a.small.length||a.low.length)o[v]=a;else o[v]='clean'}return JSON.stringify(o,null,1)};
window.unlock=async(css)=>{let st;if(css){st=document.createElement('style');st.textContent=css;document.head.append(st)}
 if(document.querySelector('.hero')){await tap('Lock now')}await until(()=>document.querySelector('.lock-deck .keypad'));await w(500);await pin('482915');await until(()=>document.querySelector('.tick-disc'),9000);const m=await measure(850);st?.remove();await until(()=>document.querySelector('.hero'));await w(900);return m};
window.ask=async t=>{await typ('.ask input, .ask textarea',t);const f=document.querySelector('.ask form');f.requestSubmit();await w(250);return t+' => '+[...document.querySelectorAll('.ask-log > *')].at(-1).textContent};
window.fps=async(ms,fn)=>{const g=[];let on=true,l=performance.now();const tick=t=>{g.push(t-l);l=t;on&&requestAnimationFrame(tick)};requestAnimationFrame(tick);const p=fn?.();await w(ms);await p;on=false;g.shift();g.sort((a,b)=>a-b);return{frames:g.length,median:+g[g.length>>1].toFixed(1),p95:+g[Math.floor(g.length*.95)].toFixed(1),worst:+g.at(-1).toFixed(1)}};
