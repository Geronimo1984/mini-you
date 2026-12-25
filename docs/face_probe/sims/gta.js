// Проба: герой как в GTA на PS2 и PSP — мало треугольников, свет по вершинам, маленькие текстуры с палитрой, волосы цельной формой. Игра это не использует.
import * as THREE from '/node_modules/.vite/deps/three.js'
import { MeshoptSimplifier as MS } from '/node_modules/meshoptimizer/meshopt_simplifier.module.js'
import { fit, world, tri } from '/src/face/fit.js'
import { paint, kuwahara, px } from '/src/face/paint.js'
import { shot } from '/src/face/core.js'
import { cullWig } from '/src/face/wig.js'
import { preparePhoto } from '/src/face/engine.js'
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),ss=(a,b,x)=>{const t=cl((x-a)/(b-a));return t*t*(3-2*t)},lum=(r,g,b)=>.3*r+.59*g+.11*b
export const canv=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
export const STYLE={
  ps2:{head:760,body:1200,hairL:640,hairS:170,hTex:256,bTex:256,kuw:4,con:1.2,sat:1.02,pal:112,amb:.62,dif:.62},
  psp:{head:440,body:700,hairL:380,hairS:110,hTex:128,bTex:128,kuw:5,con:1.2,sat:1.06,pal:96,amb:.66,dif:.58},
}
/** Сетка → меньше треугольников; вход — точки и развёртка подряд по тройкам. */
function simplify(P,U,target,warp){const key=new Map(),p=[],u=[],I=new Uint32Array(P.length/3);for(let i=0;i<I.length;i++){const k=[P[i*3].toFixed(3),P[i*3+1].toFixed(3),P[i*3+2].toFixed(3),U?U[i*2].toFixed(4):0,U?U[i*2+1].toFixed(4):0].join();let j=key.get(k);if(j===undefined){j=p.length/3;key.set(k,j);p.push(P[i*3],P[i*3+1],P[i*3+2]);u.push(U?U[i*2]:0,U?U[i*2+1]:0)}I[i]=j}
  // лицо на время растягиваем: там упрощаем бережнее
  const wp=warp?p.slice():p;if(warp)for(let i=0;i<p.length;i+=3){const q=warp(p[i],p[i+1],p[i+2]);wp[i]=q[0];wp[i+1]=q[1];wp[i+2]=q[2]}
  const[idx]=MS.simplify(I,new Float32Array(wp),3,Math.min(I.length,target*3),1,[]);return{p:new Float32Array(p),u:new Float32Array(u),i:idx}}
/** Свет считается только в вершинах, как на старых приставках. */
function lit(g,st,ao){const n=g.p.length/3,N=new Map(),k=i=>g.p[i*3].toFixed(2)+','+g.p[i*3+1].toFixed(2)+','+g.p[i*3+2].toFixed(2),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3()
  for(let t=0;t<g.i.length;t+=3){const[x,y,z]=[g.i[t],g.i[t+1],g.i[t+2]];a.fromArray(g.p,x*3);b.fromArray(g.p,y*3).sub(a);c.fromArray(g.p,z*3).sub(a);b.cross(c);for(const q of[x,y,z]){const s=k(q);N.set(s,(N.get(s)??new THREE.Vector3()).add(b))}}
  const L=new THREE.Vector3(-.45,.6,.68).normalize(),R=new THREE.Vector3(.8,.25,-.55).normalize(),col=new Float32Array(n*3)
  for(let i=0;i<n;i++){const v=(N.get(k(i))??new THREE.Vector3(0,1,0)).clone().normalize(),d=Math.max(0,v.dot(L)),r=Math.max(0,v.dot(R)),up=.5+.5*v.y,e=(st.amb*(.62+.38*up)+st.dif*d)*(ao?ao(g.p[i*3],g.p[i*3+1],g.p[i*3+2]):1);col[i*3]=e*1.04+r*.1;col[i*3+1]=e+r*.11;col[i*3+2]=e*.95+r*.16}
  const G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.BufferAttribute(g.p,3));G.setAttribute('uv',new THREE.BufferAttribute(g.u,2));G.setAttribute('color',new THREE.BufferAttribute(col.map(v=>Math.pow(v,1.5)),3));G.setIndex(new THREE.BufferAttribute(g.i,1));return G}
/** Общая палитра на картинку, с сеточным подмешиванием — так текстуры сжимали под приставку. */
function palette(d,n,dith=6){const D=d.data,w=d.width,pts=[];for(let k=0;k<D.length;k+=4*Math.max(1,(D.length/4/4000)|0))pts.push([D[k],D[k+1],D[k+2]]);let C=Array.from({length:n},(_,i)=>pts[(i*pts.length/n)|0].slice());const near=(r,g,b)=>{let m=1e9,j=0;for(let i=0;i<C.length;i++){const e=(C[i][0]-r)**2+(C[i][1]-g)**2+(C[i][2]-b)**2;if(e<m){m=e;j=i}}return j}
  for(let it=0;it<5;it++){const S=C.map(()=>[0,0,0,0]);for(const p of pts){const s=S[near(...p)];s[0]+=p[0];s[1]+=p[1];s[2]+=p[2];s[3]++}C=S.map((s,i)=>s[3]?[s[0]/s[3],s[1]/s[3],s[2]/s[3]]:C[i])}
  const B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];for(let k=0;k<D.length;k+=4){const i=k/4,x=i%w,y=(i/w)|0,o=(B[(y%4)*4+x%4]/15-.5)*dith,c=C[near(D[k]+o,D[k+1]+o,D[k+2]+o)];D[k]=c[0];D[k+1]=c[1];D[k+2]=c[2]}return d}
function small(im,h,st,w){let c=canv(im.width,im.height),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);if(st.kuw)g.putImageData(kuwahara(px(c),Math.round(st.kuw*im.height/1024)||1),0,0)
  while(c.height>h*2&&c.width/2>=(w??0)){const n=canv(c.width/2,c.height/2);n.getContext('2d').drawImage(c,0,0,n.width,n.height);c=n}
  const o=canv(w??Math.round(im.width/im.height*h),h);g=o.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(c,0,0,o.width,h);const d=px(o),D=d.data,S=D.slice(),W=o.width
  // чуть резче и контрастнее: рисованные тени на маленькой картинке
  for(let y=0;y<h;y++)for(let x=0;x<W;x++){const k=(y*W+x)*4,q=[k-4,k+4,k-W*4,k+W*4].map(v=>v>=0&&v<S.length?v:k);const p=[0,1,2].map(z=>S[k+z]*1.8-.2*(S[q[0]+z]+S[q[1]+z]+S[q[2]+z]+S[q[3]+z]));const l=lum(...p),L=255*Math.pow(cl(l/255),1),m=105+(L-105)*st.con;for(let z=0;z<3;z++)D[k+z]=(l+(p[z]-l)*st.sat)*Math.max(m,3)/Math.max(l,1)}
  g.putImageData(palette(d,st.pal),0,0);return o}
const tex=(c,o={})=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;t.magFilter=o.near?THREE.NearestFilter:THREE.LinearFilter;t.flipY=o.flip??true;t.wrapS=t.wrapT=THREE.RepeatWrapping;return t}
/** Голова на цилиндре вокруг шеи: одна цельная развёртка, черты не ползут при упрощении. */
function cylinder(P,U,im,flip,ax,az){const H=1024,W=1024,c=canv(im.width,im.height);c.getContext('2d').drawImage(im,0,0);const D=px(c),n=P.length/3;let y0=1e9,y1=-1e9;for(let i=0;i<n;i++){y0=Math.min(y0,P[i*3+1]);y1=Math.max(y1,P[i*3+1])}
  const uvOf=(x,y,z)=>[Math.atan2(x-ax,z-az)/6.2832+.5,(y-y0)/(y1-y0)],o=canv(W,H),g=o.getContext('2d',{willReadFrequently:true}),O=g.createImageData(W,H),Z=new Float32Array(W*H).fill(-1)
  for(let i=0;i<n;i+=3){const q=[0,1,2].map(k=>{const j=(i+k)*3;return[...uvOf(P[j],P[j+1],P[j+2]),Math.hypot(P[j]-ax,P[j+2]-az),U[(i+k)*2],U[(i+k)*2+1]]}),a=q.map(v=>v[0]);if(Math.max(...a)-Math.min(...a)>.5)q.forEach(v=>{if(v[0]<.5)v[0]+=1})
    for(const s of[0,-1]){if(s&&Math.max(...q.map(v=>v[0]))<1)continue;tri((q[0][0]+s)*W,(1-q[0][1])*H,(q[1][0]+s)*W,(1-q[1][1])*H,(q[2][0]+s)*W,(1-q[2][1])*H,W,H,(x,y,u,v,w)=>{const k=y*W+x,r=u*q[0][2]+v*q[1][2]+w*q[2][2];if(r<=Z[k])return;Z[k]=r;let tu=u*q[0][3]+v*q[1][3]+w*q[2][3],tv=u*q[0][4]+v*q[1][4]+w*q[2][4];tu-=Math.floor(tu);tv-=Math.floor(tv);if(flip)tv=1-tv;const e=(Math.min(D.height-1,tv*D.height|0)*D.width+Math.min(D.width-1,tu*D.width|0))*4;for(let m=0;m<3;m++)O.data[k*4+m]=D.data[e+m];O.data[k*4+3]=255})}}
  for(let y=0;y<H;y++){let l=-1;for(let p=0;p<2*W;p++){const k=(y*W+p%W)*4;if(O.data[k+3]){l=k;continue}if(l>=0){for(let m=0;m<3;m++)O.data[k+m]=O.data[l+m]}}}for(let k=3;k<O.data.length;k+=4)O.data[k]=255
  g.putImageData(O,0,0);
  // зубы, полость рта и изнанка век: лежат глубже видимой кожи — на модели не нужны
  const keep=[];for(let i=0;i<n;i+=3){let deep=0;for(let k=0;k<3;k++){const j=(i+k)*3,[u,v]=uvOf(P[j],P[j+1],P[j+2]),x=Math.min(W-1,u*W|0),y=Math.min(H-1,(1-v)*H|0);if(P[j+2]-az>4&&Math.hypot(P[j]-ax,P[j+2]-az)<Z[y*W+x]-.45)deep++}if(deep<2)for(let k=0;k<3;k++)keep.push(P[(i+k)*3],P[(i+k)*3+1],P[(i+k)*3+2])}
  return{map:o,uvOf,keep}}
function wrapUV(p,I,uvOf){const P=[],U=[];for(let t=0;t<I.length;t+=3){const a=[0,1,2].map(k=>[p[I[t+k]*3],p[I[t+k]*3+1],p[I[t+k]*3+2]]),u=a.map(q=>uvOf(...q));if(Math.max(...u.map(v=>v[0]))-Math.min(...u.map(v=>v[0]))>.5)u.forEach(v=>{if(v[0]<.5)v[0]+=1});a.forEach((q,i)=>{P.push(...q);U.push(...u[i])})}return{p:new Float32Array(P),u:new Float32Array(U),i:Uint32Array.from({length:P.length/3},(_,i)=>i)}}
/** Волосы: пряди → плотность в объёме → одна гладкая форма. */
function blob(tris,cell,o){const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const t of tris)for(let i=0;i<9;i++){lo[i%3]=Math.min(lo[i%3],t[i]);hi[i%3]=Math.max(hi[i%3],t[i])}
  const pad=5,n=[0,1,2].map(a=>Math.ceil((hi[a]-lo[a])/cell)+pad*2),at=(x,y,z)=>(z*n[1]+y)*n[0]+x;let V=new Float32Array(n[0]*n[1]*n[2])
  for(const t of tris){const e=Math.max(Math.hypot(t[3]-t[0],t[4]-t[1],t[5]-t[2]),Math.hypot(t[6]-t[0],t[7]-t[1],t[8]-t[2])),m=Math.max(1,Math.ceil(e/cell*1.6));for(let a=0;a<=m;a++)for(let b=0;b<=m-a;b++){const u=a/m,v=b/m,q=[0,1,2].map(i=>Math.round((t[i]+(t[3+i]-t[i])*u+(t[6+i]-t[i])*v-lo[i])/cell)+pad);V[at(...q)]=1}}
  const st=[1,n[0],n[0]*n[1]];for(let it=0;it<(o.blur??3);it++)for(const s of st){const W=V.slice();for(let k=s;k<V.length-s;k++)W[k]=(V[k-s]+V[k]*2+V[k+s])/4;V=W}
  const iso=o.iso??.22,id=new Int32Array(V.length).fill(-1),P=[],T=[]
  for(let z=1;z<n[2]-2;z++)for(let y=1;y<n[1]-2;y++)for(let x=1;x<n[0]-2;x++){let c=0,s=[0,0,0];const E=[[0,0,0,1,0,0],[0,1,0,1,1,0],[0,0,1,1,0,1],[0,1,1,1,1,1],[0,0,0,0,1,0],[1,0,0,1,1,0],[0,0,1,0,1,1],[1,0,1,1,1,1],[0,0,0,0,0,1],[1,0,0,1,0,1],[0,1,0,0,1,1],[1,1,0,1,1,1]];for(const e of E){const a=V[at(x+e[0],y+e[1],z+e[2])]-iso,b=V[at(x+e[3],y+e[4],z+e[5])]-iso;if(a*b<0){const t=a/(a-b);for(let i=0;i<3;i++)s[i]+=e[i]+(e[3+i]-e[i])*t;c++}}if(c){id[at(x,y,z)]=P.length;P.push([x+s[0]/c,y+s[1]/c,z+s[2]/c])}}
  const quad=(a,b,c,d,f)=>{const q=[a,b,c,d].map(k=>id[k]);if(q.some(v=>v<0))return;f?T.push(q[0],q[1],q[2],q[0],q[2],q[3]):T.push(q[0],q[2],q[1],q[0],q[3],q[2])}
  for(let z=1;z<n[2]-2;z++)for(let y=1;y<n[1]-2;y++)for(let x=1;x<n[0]-2;x++){const k=at(x,y,z),v=V[k]>iso;st.forEach((s,a)=>{if((V[k+s]>iso)===v)return;const b=st[(a+1)%3],c=st[(a+2)%3];quad(k-b-c,k-c,k,k-b,v)})}
  const nb=P.map(()=>new Set());for(let t=0;t<T.length;t+=3)for(const[a,b]of[[0,1],[1,2],[2,0]]){nb[T[t+a]].add(T[t+b]);nb[T[t+b]].add(T[t+a])}
  // мелкие оторванные клочки не нужны
  const own=new Int32Array(P.length).fill(-1),size=[];for(let i=0;i<P.length;i++)if(own[i]<0){const q=[i];own[i]=size.length;let c=0;while(q.length){const j=q.pop();c++;for(const m of nb[j])if(own[m]<0){own[m]=own[i];q.push(m)}}size.push(c)}
  const big=Math.max(...size)*.12,K=[];for(let t=0;t<T.length;t+=3)if(size[own[T[t]]]>big)K.push(T[t],T[t+1],T[t+2])
  let Q=P;for(let it=0;it<(o.smooth??3);it++)Q=Q.map((p,i)=>{const m=[0,0,0];for(const j of nb[i])for(let a=0;a<3;a++)m[a]+=Q[j][a]/nb[i].size;return p.map((v,a)=>v*.5+m[a]*.5)})
  return{p:new Float32Array(Q.flatMap(q=>q.map((v,a)=>(v-pad)*cell+lo[a]))),i:new Uint32Array(K)}}
/** Крупные нарисованные пряди. */
function strands(rgb,N,st){const c=canv(N,N),g=c.getContext('2d',{willReadFrequently:true}),d=g.createImageData(N,N);let s=7;const rnd=()=>(s=(s*16807)%2147483647)/2147483647,K=26,a=Array.from({length:K},()=>[rnd(),.5+rnd()*.9,rnd()*6]),fine=Array.from({length:N},()=>rnd())
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const w=x/N+.012*Math.sin(y/N*9+Math.floor(x/N*K)),t=((w%1)+1)%1*K,i=t|0,f=t-i,[r,h,ph]=a[i%K];let l=.68+.5*Math.pow(Math.sin(Math.PI*f),.8)*h;l*=.86+.28*fine[x];l*=.8+.35*Math.sin(y/N*5+ph)**2;const k=(y*N+x)*4;for(let q=0;q<3;q++)d.data[k+q]=(rgb[q]+7)*l*1.15+(l>1.05?(l-1.05)*46:0);d.data[k+3]=255}
  g.putImageData(palette(d,20,6),0,0);return c}
export async function prep(n){return(await preparePhoto(await(await fetch('/docs/face_probe/sims/'+n)).blob())).crop}
export async function base(photo,id,long){const o={wide:.965,kuw:4,final:1024,contrast:1.1,...(long?{dark:.6,hairKuw:2,wig:true,part:id==='Female_Adult_08'}:{})},f=paint(await fit(id,photo,o),o);if(long)cullWig(f,{min:8})
  const an=(long?'f':'m')+'_idle_neutral_01',j=await(await fetch('/models/rocketbox/anim/'+an+'.json')).json(),mx=new THREE.AnimationMixer(f.m);f.pose=t=>{mx.clipAction(THREE.AnimationClip.parse(j)).play();mx.setTime(t);f.m.updateMatrixWorld(true)};return f}
/** Готовый герой: обычная группа без костей, снятая в позе. */
export async function make(f,st){await MS.ready;const G=new THREE.Group(),W=world(f.mesh),uv=f.mesh.geometry.attributes.uv,hd=new THREE.Vector3().setFromMatrixPosition(f.m.getObjectByName('Bip01_Head').matrixWorld);let n=0
  const add=(g,map)=>{const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map,vertexColors:true,side:2}));G.add(m);n+=g.index.count/3}
  const pick=re=>{const P=[],U=[];for(let i=0;i<f.mi.length;i++)if(re.test(f.mesh.material[f.mi[i-i%3]].name)){P.push(W[i*3],W[i*3+1],W[i*3+2]);U.push(uv.getX(i),uv.getY(i))}return[P,U]}
  for(const[re,t,h]of[[/head/,st.head,st.hTex],[/body/,st.body,st.bTex]]){const[P,U]=pick(re),mt=f.mesh.material.find(m=>re.test(m.name));if(/head/.test(re.source)){const c=cylinder(P,U,mt.map.image,mt.map.flipY,hd.x,hd.z+1),e=f.A,ex=e[1].x,ey=e[1].y,q=simplify(c.keep,null,t,(x,y,z)=>{const X=x-hd.x,Y=y-hd.y,Z=z-hd.z,k=1+(st.face??2.2)*ss(3,7,Z)*(1-ss(5,8,Math.abs(X)))*ss(-4,-1,Y)*(1-ss(8,11,Y));return[X*k,Y*k,Z*k]});add(lit(wrapUV(q.p,q.i,c.uvOf),st),tex(small(c.map,h,st,h*2)));continue}add(lit(simplify(P,U,t),st),tex(small(mt.map.image,h,st),{flip:mt.map.flipY}))}
  const tr=[],alpha=(im,flip)=>{const d=im.data?im:px((()=>{const c=canv(im.width,im.height);c.getContext('2d').drawImage(im,0,0);return c})());return(u,v)=>{u=u-Math.floor(u);v=v-Math.floor(v);if(flip)v=1-v;return d.data[(Math.min(d.height-1,v*d.height|0)*d.width+Math.min(d.width-1,u*d.width|0))*4+3]}}
  const cut=(P,U,A,d=0)=>{const mu=(a,b)=>a.map((v,i)=>(v+b[i])/2);if(d<3&&Math.max(Math.hypot(P[0][0]-P[1][0],P[0][1]-P[1][1],P[0][2]-P[1][2]),Math.hypot(P[0][0]-P[2][0],P[0][1]-P[2][1],P[0][2]-P[2][2]))>.8){const p=[mu(P[0],P[1]),mu(P[1],P[2]),mu(P[2],P[0])],u=[mu(U[0],U[1]),mu(U[1],U[2]),mu(U[2],U[0])];cut([P[0],p[0],p[2]],[U[0],u[0],u[2]],A,d+1);cut([p[0],P[1],p[1]],[u[0],U[1],u[1]],A,d+1);cut([p[2],p[1],P[2]],[u[2],u[1],U[2]],A,d+1);cut(p,u,A,d+1);return}
    if(f.wig){const e=f.face,x=(P[0][0]+P[1][0]+P[2][0])/3-hd.x,y=(P[0][1]+P[1][1]+P[2][1])/3-hd.y,z=(P[0][2]+P[1][2]+P[2][2])/3-hd.z;if(z>5&&y<11.5&&Math.abs(x)<6.3)return}
    if(A((U[0][0]+U[1][0]+U[2][0])/3,(U[0][1]+U[1][1]+U[2][1])/3)>110)tr.push(P.flat())}
  if(f.wig){const mt=f.wig[0].material,A=alpha(mt.map.image,mt.map.flipY);for(const w of f.wig){const Q=world(w),I=w.geometry.index?.array??Array.from({length:Q.length/3},(_,i)=>i),u=w.geometry.attributes.uv;for(let t=0;t<I.length;t+=3){const k=[I[t],I[t+1],I[t+2]];cut(k.map(i=>[Q[i*3],Q[i*3+1],Q[i*3+2]]),k.map(i=>[u.getX(i),u.getY(i)]),A)}}}
  else{const mt=f.mesh.material.find(m=>/opacity/.test(m.name));if(mt?.map?.image){const A=alpha(mt.map.image,mt.map.flipY),[P,U]=pick(/opacity/);for(let i=0;i<P.length/3;i+=3){const p=[0,1,2].map(k=>P.slice((i+k)*3,(i+k)*3+3));if(p[0][1]<hd.y+9)continue;cut(p,[0,1,2].map(k=>U.slice((i+k)*2,(i+k)*2+2)),A)}}}
  if(tr.length){const long=!!f.wig,b=blob(tr,long?.62:.5,long?{blur:3,iso:.19,smooth:4,...(window.HB??{})}:{blur:4,iso:.2,smooth:4}),q=MS.simplify(b.i,b.p,3,Math.min(b.i.length,(long?st.hairL:st.hairS)*3),1,[])[0]
    const P=[],U=[];for(let t=0;t<q.length;t+=3){const a=[0,1,2].map(k=>[b.p[q[t+k]*3],b.p[q[t+k]*3+1],b.p[q[t+k]*3+2]]),u=a.map(p=>Math.atan2(p[0]-hd.x,p[2]-hd.z+1)/6.2832);if(Math.max(...u)-Math.min(...u)>.5)u.forEach((v,i)=>{if(v<0)u[i]=v+1});if(Math.max(...u)-Math.min(...u)>.22)u.fill((u[0]+u[1]+u[2])/3);a.forEach((p,i)=>{P.push(...p);U.push(u[i],(p[1]-hd.y)/40)})}
    const g={p:new Float32Array(P),u:new Float32Array(U),i:Uint32Array.from({length:P.length/3},(_,i)=>i)},h=(f.hairLin??[.03,.02,.015]).map((v,i,a)=>{const l=lum(...a);return 255*Math.pow(cl((l+(v-l)*.7)*(long?.55:.6)),1/2.2)});add(lit(g,st,(x,y)=>.7+.3*ss(hd.y-22,hd.y+14,y)),tex(strands(h,st.hTex/2,st)))}
  G.userData={tris:n,hd};return G}
/** Кадр: в настоящем числе точек приставки, затем растянуть. */
export function view(G,ang,w,h,r,y,o={}){const sc=new THREE.Scene();sc.background=new THREE.Color(o.bg??0x7d93a8);sc.add(G);const k=o.px??1,c=canv(w*ang.length,h),g=c.getContext('2d');ang.forEach((q,i)=>{const t=q*Math.PI/180,d=r/Math.tan(12*Math.PI/180),cam=new THREE.PerspectiveCamera(24,w/h,1,3000),x=G.userData.hd.x*(o.follow??1),z=G.userData.hd.z*(o.follow??1);cam.position.set(x+Math.sin(t)*d,y,z+Math.cos(t)*d);cam.lookAt(x,y,z);const W=Math.round(w*k),H=Math.round(h*k);let R=shot(sc,cam,W*2,H*2),s=canv(W,H),sg=s.getContext('2d',{willReadFrequently:true});sg.imageSmoothingQuality='high';if(o.hard){R=shot(sc,cam,W,H)}sg.drawImage(R,0,0,W,H)
    if(o.bits){const m=px(s),D=m.data,B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5],e=256/(1<<o.bits);for(let p=0;p<D.length;p+=4){const j=p/4,b=(B[((j/W|0)%4)*4+j%W%4]/15-.5)*e;for(let v=0;v<3;v++)D[p+v]=Math.round(cl(D[p+v]+b,0,255)/e)*e}sg.putImageData(m,0,0)}
    g.imageSmoothingEnabled=!o.hard;g.imageSmoothingQuality='high';g.drawImage(s,i*w,0,w,h)});sc.remove(G);return c}
export const row=l=>{const c=canv(l.reduce((s,x)=>s+x.width,0),Math.max(...l.map(x=>x.height))),g=c.getContext('2d');let x=0;for(const i of l){g.drawImage(i,x,0);x+=i.width}return c}
export const save=(n,c,q)=>fetch('http://127.0.0.1:5311/save/'+n,{method:'POST',mode:'no-cors',body:c.toDataURL('image/jpeg',q??.8)})
