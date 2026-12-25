try{const s=JSON.parse(localStorage.getItem('mini-ty:v1')),g=(s.state||s).game;if(g){g.unlocked=['habits','bad','mood','store','money'];localStorage.setItem('mini-ty:v1',JSON.stringify(s))}}catch(e){}
localStorage.setItem('mini-ty:gifts',JSON.stringify({opened:['polystation','dendy'],nextAt:Date.now()+8e7}));
window.__G={draw:0,tri:0,up:0,js:0,comp:0,long:[],frames:[],xhr:[]};
{const G=__G,P=WebGL2RenderingContext.prototype;
for(const [n,k] of [['drawElements',1],['drawArrays',2],['drawElementsInstanced',1],['drawArraysInstanced',2]]){const o=P[n];P[n]=function(...a){G.draw++;const inst=/Inst/.test(n)?a[a.length-1]:1;G.tri+=a[k]/3*inst;return o.apply(this,a)}}
for(const n of ['texImage2D','texSubImage2D','bufferData','compileShader','linkProgram','getProgramParameter','generateMipmap']){const o=P[n];P[n]=function(...a){const t=performance.now(),r=o.apply(this,a);const d=performance.now()-t;G['t_'+n]=(G['t_'+n]||0)+d;G['n_'+n]=(G['n_'+n]||0)+1;return r}}
const R=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>R(t=>{const a=performance.now();f(t);G.js+=performance.now()-a})
let last=0;const w=t=>{if(last)G.frames.push(t-last);last=t;R(w)};R(w)}
