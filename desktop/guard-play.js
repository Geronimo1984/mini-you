const ROOMS=[["play",/Игровая|Game room/]];const wait=ms=>new Promise(r=>setTimeout(r,ms)),errs=[],shots=[],res={};addEventListener('error',e=>errs.push(e.message));
const at=(x,y)=>{const el=document.elementFromPoint(x,y);for(const t of ['pointerdown','pointerup','click'])el?.dispatchEvent(new (t=='click'?MouseEvent:PointerEvent)(t,{bubbles:true,clientX:x,clientY:y,isPrimary:true,pointerId:1}))};
const btn=r=>[...document.querySelectorAll('button')].find(b=>r.test(b.innerText));
const shot=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const c=[...document.querySelectorAll('canvas')].filter(c=>c.width>200).at(-1);const d=document.createElement('canvas');d.width=250;d.height=Math.round(250*c.height/c.width);d.getContext('2d').drawImage(c,0,0,d.width,d.height);r(shots.push(d.toDataURL('image/jpeg',.6)))})));
const G=window.__G,snap=()=>({...G,frames:G.frames.length,t:performance.now()});
const meas=async ms=>{const a=snap(),n0=G.frames.length;await wait(ms);const b=snap(),f=G.frames.slice(n0),n=f.length||1;return{fps:Math.round(n/(b.t-a.t)*1000),max:Math.round(Math.max(...f)),js:+((b.js-a.js)/n).toFixed(1),draw:Math.round((b.draw-a.draw)/n),ktri:Math.round((b.tri-a.tri)/n/1000)}};
for(let i=0;i<3;i++){at(innerWidth/2,innerHeight/2);await wait(700)}await wait(1500);
for(const [name,re] of ROOMS){btn(/^Меню|^Menu|Места|Places/)?.click();await wait(350);btn(/Все места|All places/)?.click();await wait(350);const b=btn(re);if(!b){res[name]='нет кнопки: '+document.body.innerText.slice(0,150);continue}
const s=snap(),n0=G.frames.length;b.click();await wait(300);while(document.querySelector('.load-disc')&&performance.now()-s.t<14000)await wait(50);const e=snap();
res[name]={загрузка:Math.round(e.t-s.t),худший:Math.round(Math.max(...G.frames.slice(n0))),шейдеры:Math.round(e.t_linkProgram+e.t_getProgramParameter+e.t_compileShader-s.t_linkProgram-s.t_getProgramParameter-s.t_compileShader)+'мс/'+(e.n_linkProgram-s.n_linkProgram),тексту:Math.round(e.t_texImage2D+e.t_texSubImage2D-s.t_texImage2D-s.t_texSubImage2D)+'мс/'+(e.n_texSubImage2D+e.n_texImage2D-s.n_texSubImage2D-s.n_texImage2D)};
const s2=performance.now();res[name].первые2с=await meas(2000);res[name].потом=await meas(3500);const c=[...document.querySelectorAll('canvas')].filter(c=>c.width>200).at(-1);res[name].холст=c?.width+'x'+c?.height;await shot();
if(window.__zones){for(const z of [1,2]){document.querySelectorAll('button')}}
btn(/Back|Назад/)?.click();await wait(2500)}
return JSON.stringify({res,errs:errs.slice(0,3),shots})
