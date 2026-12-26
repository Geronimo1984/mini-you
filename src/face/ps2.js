// @ts-nocheck
// Герой в стиле игр PS2: мало треугольников, маленькие картинки с общей палитрой, волосы — настоящие пряди причёски.
// Вход — вылепленный и раскрашенный по фото герой (fit.js, paint.js, wig.js); выход — части для saved.ts (wearLow).
import * as THREE from 'three'
import { MeshoptSimplifier as MS } from 'meshoptimizer'
import { tri, world } from './fit.js'
import { blurred } from './core.js'
import { kuwahara, px } from './paint.js'

const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),ss=(a,b,x)=>{const t=cl((x-a)/(b-a));return t*t*(3-2*t)},lum=(r,g,b)=>.3*r+.59*g+.11*b
const canv=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
/** Числа подобраны с хозяйкой 26.12: head/body/cards/core/locks — треугольники, hTex/bTex/lockN — высота картинок. */
const ST={head:760,body:1900,cards:3000,core:420,locks:900,hTex:256,bTex:512,lockN:512,kuw:4,bKuw:1.5,bCon:1.06,bPal:220,con:1.2,sat:1.02,pal:112,amb:.62,dif:.62,crumbs:14,chunk:[-5.5,6.8]}
/** Сетка → меньше треугольников; вход — точки и развёртка подряд по тройкам. */
function simplify(P,U,target,warp){const key=new Map(),p=[],u=[],I=new Uint32Array(P.length/3);for(let i=0;i<I.length;i++){const k=[P[i*3].toFixed(3),P[i*3+1].toFixed(3),P[i*3+2].toFixed(3),U?U[i*2].toFixed(4):0,U?U[i*2+1].toFixed(4):0].join();let j=key.get(k);if(j===undefined){j=p.length/3;key.set(k,j);p.push(P[i*3],P[i*3+1],P[i*3+2]);u.push(U?U[i*2]:0,U?U[i*2+1]:0)}I[i]=j}
  // лицо на время растягиваем: там упрощаем бережнее
  const wp=warp?p.slice():p;if(warp)for(let i=0;i<p.length;i+=3){const q=warp(p[i],p[i+1],p[i+2]);wp[i]=q[0];wp[i+1]=q[1];wp[i+2]=q[2]}
  const[idx]=MS.simplify(I,new Float32Array(wp),3,Math.min(I.length,Math.floor(target)*3),1,[]);return{p:new Float32Array(p),u:new Float32Array(u),i:idx}}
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
  const keep=[];for(let i=0;i<n;i+=3){let deep=0;for(let k=0;k<3;k++){const j=(i+k)*3,[u,v]=uvOf(P[j],P[j+1],P[j+2]),x=Math.min(W-1,u*W|0),y=Math.min(H-1,(1-v)*H|0);if(P[j+2]-az>4&&Math.hypot(P[j]-ax,P[j+2]-az)<Z[y*W+x]-.45)deep++}
    if(deep<2)for(let k=0;k<3;k++)keep.push(P[(i+k)*3],P[(i+k)*3+1],P[(i+k)*3+2])}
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
  const big=Math.max(...size)*(o.one??.12),K=[];for(let t=0;t<T.length;t+=3)if(size[own[T[t]]]>big)K.push(T[t],T[t+1],T[t+2])
  let Q=P;for(let it=0;it<(o.smooth??3);it++)Q=Q.map((p,i)=>{const m=[0,0,0];for(const j of nb[i])for(let a=0;a<3;a++)m[a]+=Q[j][a]/nb[i].size;return p.map((v,a)=>v*.5+m[a]*.5)})
  return{p:new Float32Array(Q.flatMap(q=>q.map((v,a)=>(v-pad)*cell+lo[a]))),i:new Uint32Array(K)}}
/** Исходные пряди причёски в маленькой картинке: крупные куски, чёткий край, цвет волос с фото. */
function lockTex(im,N,rgb,st){const n=im.width,h=im.height,S=im.data,c=canv(N,N),g=c.getContext('2d',{willReadFrequently:true}),d=g.createImageData(N,N),k=n/N;let m=0,q=0;const A=new Float32Array(N*N),L=new Float32Array(N*N)
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){let a=0,l=0;for(let j=0;j<k;j++)for(let i=0;i<k;i++){const e=((y*k+j|0)*n+(x*k+i|0))*4,w=S[e+3]/255;a+=w;l+=w*lum(S[e],S[e+1],S[e+2])}A[y*N+x]=a/(k*k);L[y*N+x]=a?l/a:0;if(a){m+=l/a;q++}}m/=q||1
  const B=A.map((v,i)=>{const x=i%N,y=i/N|0;let s=0,w=0;for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const X=x+a,Y=y+b;if(X<0||Y<0||X>=N||Y>=N)continue;s+=A[Y*N+X];w++}return s/w})
  for(let i=0;i<N*N;i++){const l=cl(Math.pow((L[i]||m)/m,1.2),.45,2.1);for(let z=0;z<3;z++)d.data[i*4+z]=(rgb[z]+6)*l*(1.25);d.data[i*4+3]=255}
  palette(d,24,5);const M=new Uint8Array(N*N);for(let i=0;i<N*N;i++)M[i]=(A[i]*.4+B[i]*.6)>(.3)?1:0
  // одиночные крошки картинки (не касаются прядей) — убрать, сами волоски не трогать
  if(st.crumbs){const seen=new Uint8Array(N*N);for(let i=0;i<N*N;i++)if(M[i]&&!seen[i]){const q=[i],all=[i];seen[i]=1;while(q.length){const j=q.pop(),x=j%N;for(const[k,ok]of[[j-1,x>0],[j+1,x<N-1],[j-N,j>=N],[j+N,j<N*N-N]])if(ok&&M[k]&&!seen[k]){seen[k]=1;q.push(k);all.push(k)}}if(all.length<st.crumbs)for(const k of all)M[k]=0}}
  for(let i=0;i<N*N;i++)d.data[i*4+3]=M[i]*255
  g.putImageData(d,0,0);const t=new THREE.DataTexture(new Uint8Array(d.data),N,N);t.colorSpace=THREE.SRGBColorSpace;t.minFilter=t.magFilter=THREE.LinearFilter;t.generateMipmaps=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.flipY=false;t.needsUpdate=true;return t}
/** Крупные нарисованные пряди. */
function strands(rgb,N,st){const c=canv(N,N),g=c.getContext('2d',{willReadFrequently:true}),d=g.createImageData(N,N);let s=7;const rnd=()=>(s=(s*16807)%2147483647)/2147483647,K=26,a=Array.from({length:K},()=>[rnd(),.5+rnd()*.9,rnd()*6]),fine=Array.from({length:N},()=>rnd())
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const w=x/N+.012*Math.sin(y/N*9+Math.floor(x/N*K)),t=((w%1)+1)%1*K,i=t|0,f=t-i,[r,h,ph]=a[i%K];let l=.68+.5*Math.pow(Math.sin(Math.PI*f),.8)*h;l*=.86+.28*fine[x];l*=.8+.35*Math.sin(y/N*5+ph)**2;const k=(y*N+x)*4;for(let q=0;q<3;q++)d.data[k+q]=(rgb[q]+7)*l*1.15+(l>1.05?(l-1.05)*46:0);d.data[k+3]=255}
  g.putImageData(palette(d,20,6),0,0);return c}
/** Только шея: нарисованные прежние волосы — в цвет кожи; лицо не трогаем. */
function neckSkin(c,marks){const W=c.width,H=c.height,g=c.getContext('2d',{willReadFrequently:true}),E=blurred(c,7).data,sm=[];for(const[x,y]of marks.skin){const k=((y|0)*W+(x|0))*4;sm.push([E[k],E[k+1],E[k+2]])}sm.sort((a,b)=>lum(...a)-lum(...b));const S=sm[sm.length>>1],sl=lum(...S),n=px(c),N=n.data,Z=blurred(c,3).data
  for(let y=marks.y1|0;y<H;y++)for(let x=0;x<W;x++){if(Math.abs(x/W-.5)*360>140)continue;const k=(y*W+x)*4,w=(1-ss(.5,.85,lum(Z[k],Z[k+1],Z[k+2])/sl))*ss(marks.y1,marks.y1+12,y);if(w)for(let z=0;z<3;z++)N[k+z]=N[k+z]*(1-w)+S[z]*.88*w}g.putImageData(n,0,0);return c}
/** Где на развёртке щёки и лоб (цвет кожи) и где начинается шея. */
const marksOf=(f,c)=>{const q=i=>{const[u,v]=c.uvOf(f.A[i].x,f.A[i].y,f.A[i].z);return[u*1024,(1-v)*1024]};return{skin:[50,280,101,330,205,425,151,108,337,9].map(q),y1:q(152)[1]+25}}
/** Цвет волос с фото — чуть спокойнее и темнее, как рисовали под приставку. */
const hairRGB=(f,k)=>(f.hairLin??[.03,.02,.015]).map((v,i,a)=>{const l=lum(...a);return 255*Math.pow(cl((l+(v-l)*.7)*k),1/2.2)})
const soup=(ms)=>{const P=[],U=[];for(const w of ms){const Q=world(w),I=w.geometry.index?.array??Array.from({length:Q.length/3},(_,i)=>i),u=w.geometry.attributes.uv;for(const i of I){P.push(Q[i*3],Q[i*3+1],Q[i*3+2]);U.push(u.getX(i),u.getY(i))}}return[P,U]}
/** Длинная причёска: пряди как есть и тёмная основа под ними, чтобы не просвечивала голова. */
function longHair(f,hd,add){const im=f.wig[0].material.map.image,flip=f.wig[0].material.map.flipY,[P,U]=soup(f.wig)
  // клочок, который лежит на шее отдельно от волос, не нужен
  const ok=i=>!(P[i*3+1]-hd.y<ST.chunk[0]&&Math.abs(P[i*3]-hd.x)<ST.chunk[1]&&P[i*3+2]>hd.z-2),P2=[],U2=[];for(let i=0;i<P.length/3;i+=3)if(ok(i)&&ok(i+1)&&ok(i+2)){P2.push(...P.slice(i*3,i*3+9));U2.push(...U.slice(i*2,i*2+6))}
  const hair=lit(simplify(P2,U2,ST.cards),ST),n=hair.attributes.position,C=hair.attributes.color,L=new THREE.Vector3(-.45,.6,.68).normalize(),v=new THREE.Vector3()
  // свет — от середины головы наружу, иначе пряди рябят
  for(let i=0;i<n.count;i++){v.set(n.getX(i)-hd.x,(n.getY(i)-hd.y-4)*.6,n.getZ(i)-hd.z).normalize();const e=(ST.amb*(.62+.38*(.5+.5*v.y))+ST.dif*Math.max(0,v.dot(L)))*(.72+.28*ss(hd.y-20,hd.y+14,n.getY(i)));C.setXYZ(i,...[1.04,1,.95].map(k=>Math.pow(e*k,1.5)))}
  const t=lockTex(im,ST.lockN,hairRGB(f,.6),ST);t.flipY=flip;add(hair,t,true)
  // основа: непрозрачные места прядей → объём → одна форма
  const tr=[],A=(u,v)=>{u-=Math.floor(u);v-=Math.floor(v);if(flip)v=1-v;return im.data[(Math.min(im.height-1,v*im.height|0)*im.width+Math.min(im.width-1,u*im.width|0))*4+3]}
  const cut=(P,U,d=0)=>{const mu=(a,b)=>a.map((v,i)=>(v+b[i])/2);if(d<3&&Math.max(Math.hypot(P[0][0]-P[1][0],P[0][1]-P[1][1],P[0][2]-P[1][2]),Math.hypot(P[0][0]-P[2][0],P[0][1]-P[2][1],P[0][2]-P[2][2]))>.8){const p=[mu(P[0],P[1]),mu(P[1],P[2]),mu(P[2],P[0])],u=[mu(U[0],U[1]),mu(U[1],U[2]),mu(U[2],U[0])];cut([P[0],p[0],p[2]],[U[0],u[0],u[2]],d+1);cut([p[0],P[1],p[1]],[u[0],U[1],u[1]],d+1);cut([p[2],p[1],P[2]],[u[2],u[1],U[2]],d+1);cut(p,u,d+1);return}
    const x=(P[0][0]+P[1][0]+P[2][0])/3-hd.x,y=(P[0][1]+P[1][1]+P[2][1])/3-hd.y,z=(P[0][2]+P[1][2]+P[2][2])/3-hd.z;if(z>5&&y<11.5&&Math.abs(x)<6.3)return
    if(A((U[0][0]+U[1][0]+U[2][0])/3,(U[0][1]+U[1][1]+U[2][1])/3)>110)tr.push(P.flat())}
  for(let i=0;i<P.length/3;i+=3)cut([0,1,2].map(k=>P.slice((i+k)*3,(i+k)*3+3)),[0,1,2].map(k=>U.slice((i+k)*2,(i+k)*2+2)))
  if(!tr.length)return
  const b=blob(tr,.62,{blur:3,iso:.42,smooth:2}),q=MS.simplify(b.i,b.p,3,Math.min(b.i.length,ST.core*3),1,[])[0],Q=[],W=[]
  for(let t=0;t<q.length;t+=3){const a=[0,1,2].map(k=>[b.p[q[t+k]*3],b.p[q[t+k]*3+1],b.p[q[t+k]*3+2]]),u=a.map(p=>Math.atan2(p[0]-hd.x,p[2]-hd.z+1)/6.2832);if(Math.max(...u)-Math.min(...u)>.5)u.forEach((v,i)=>{if(v<0)u[i]=v+1});if(Math.max(...u)-Math.min(...u)>.22)u.fill((u[0]+u[1]+u[2])/3);a.forEach((p,i)=>{Q.push(...p);W.push(u[i],(p[1]-hd.y+36)/60)})}
  add(lit({p:new Float32Array(Q),u:new Float32Array(W),i:Uint32Array.from({length:Q.length/3},(_,i)=>i)},ST,(x,y)=>.7+.3*ss(hd.y-22,hd.y+14,y)),tex(strands(hairRGB(f,.55),ST.hTex/2,ST)))}
/** Свои волосы героя (короткая стрижка, хвост…): пряди как есть, без ресниц. */
function ownHair(f,hd,pick,add,locks){const mt=f.mesh.material.find(m=>/opacity/.test(m.name));if(!mt?.map?.image)return
  const[P,U]=pick(/opacity/),eye=(f.A[33].y+f.A[263].y)/2,lash=i=>P[i*3+2]-hd.z>4&&Math.abs(P[i*3]-hd.x)<6.5&&Math.abs(P[i*3+1]-eye)<2.6,P2=[],U2=[];for(let i=0;i<P.length/3;i+=3)if(!(lash(i)&&lash(i+1)&&lash(i+2))){P2.push(...P.slice(i*3,i*3+9));U2.push(...U.slice(i*2,i*2+6))}
  if(!P2.length)return
  const im=mt.map.image,c=canv(ST.lockN,Math.round(ST.lockN*im.height/im.width));c.getContext('2d').drawImage(im,0,0,c.width,c.height);const d=px(c),D=d.data;for(let k=3;k<D.length;k+=4)D[k]=D[k]>90?255:0
  const t=new THREE.DataTexture(new Uint8Array(D),c.width,c.height);t.flipY=false;if(mt.map.flipY)for(let i=1;i<U2.length;i+=2)U2[i]=1-U2[i]
  Object.assign(t,{colorSpace:THREE.SRGBColorSpace,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,needsUpdate:true})
  add(lit(simplify(P2,U2,Math.max(locks,Math.min(2000,P2.length/9*.5))),ST,(x,y)=>.8+.2*ss(hd.y+8,hd.y+16,y)),t,true)}
/** look — поправки к картинке головы (обычным героям сглаживать меньше: у них не фото, а чистая картинка).
 *  Герой в новом виде: группа без костей (в позе покоя); дети — голова, тело, волосы. */
export async function make(f,look={}){await MS.ready;const G=new THREE.Group(),W=world(f.mesh),uv=f.mesh.geometry.attributes.uv,hd=new THREE.Vector3().setFromMatrixPosition(f.m.getObjectByName('Bip01_Head').matrixWorld);G.userData={hd}
  const add=(g,map,cut)=>G.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({map,vertexColors:true,side:THREE.DoubleSide,alphaTest:cut?.5:0})))
  const pick=re=>{const P=[],U=[];for(let i=0;i<f.mi.length;i++)if(re.test(f.mesh.material[f.mi[i-i%3]].name)){P.push(W[i*3],W[i*3+1],W[i*3+2]);U.push(uv.getX(i),uv.getY(i))}return[P,U]},mat=re=>f.mesh.material.find(m=>re.test(m.name))
  {const[P,U]=pick(/head/),mt=mat(/head/),c=cylinder(P,U,mt.map.image,mt.map.flipY,hd.x,hd.z+1),q=simplify(c.keep,null,ST.head,(x,y,z)=>{const X=x-hd.x,Y=y-hd.y,Z=z-hd.z,k=1+2.2*ss(3,7,Z)*(1-ss(5,8,Math.abs(X)))*ss(-4,-1,Y)*(1-ss(8,11,Y));return[X*k,Y*k,Z*k]});add(lit(wrapUV(q.p,q.i,c.uvOf),ST),tex(small(f.wig?neckSkin(c.map,marksOf(f,c)):c.map,ST.hTex*(look.big??1),{...ST,...look},ST.hTex*2*(look.big??1))))}
  {const[P,U]=pick(/body/),mt=mat(/body/);add(lit(simplify(P,U,look.body??ST.body),ST),tex(small(mt.map.image,ST.bTex,{...ST,kuw:ST.bKuw,con:ST.bCon,pal:ST.bPal}),{flip:mt.map.flipY}))}
  // каска, снаряжение и прочее своё у героя — отдельными частями
  for(const mt of f.mesh.material){if(/head|body|opacity/.test(mt.name)||!mt.map?.image)continue;const[P,U]=pick(new RegExp('^'+mt.name+'$'));if(P.length)add(lit(simplify(P,U,Math.max(120,P.length/9*.35)),ST),tex(small(mt.map.image,ST.hTex,{...ST,kuw:ST.bKuw,con:ST.bCon,pal:ST.bPal}),{flip:mt.map.flipY}))}
  G.userData.solid=G.children.length // дальше — волосы: у них свой свет
  if(f.wig)longHair(f,hd,add);else ownHair(f,hd,pick,add,look.locks??ST.locks)
  return G}
/** Готовую группу — на скелет: вес костей берём у ближайшей точки подробной модели, место точки пересчитываем в позу покоя. */
export function rig(f,G){const src=(ms)=>{const l=[];for(const m of ms){const W=world(m),g=m.geometry,I=g.attributes.skinIndex,w=g.attributes.skinWeight;for(let i=0;i<I.count;i++)l.push([W[i*3],W[i*3+1],W[i*3+2],I,w,i])}const C=new Map(),k=(x,y,z)=>(x>>2)+','+(y>>2)+','+(z>>2);for(const p of l){const s=k(p[0],p[1],p[2]);C.has(s)?C.get(s).push(p):C.set(s,[p])}
    return(x,y,z)=>{let b=null,d=1e9;for(let R=1;R<6;R++){for(let a=-R;a<=R;a++)for(let e=-R;e<=R;e++)for(let q=-R;q<=R;q++){if(R>1&&Math.max(Math.abs(a),Math.abs(e),Math.abs(q))<R)continue;for(const p of C.get(((x>>2)+a)+','+((y>>2)+e)+','+((z>>2)+q))??[]){const D=(p[0]-x)**2+(p[1]-y)**2+(p[2]-z)**2;if(D<d){d=D;b=p}}}if(b)return b}return b??l[0]}}
  const body=src([f.mesh]),hair=f.wig?src(f.wig):body,sk=f.mesh.skeleton,B=sk.bones.map((b,i)=>new THREE.Matrix4().multiplyMatrices(b.matrixWorld,sk.boneInverses[i])),M=new THREE.Matrix4(),v=new THREE.Vector3(),nm=new THREE.Vector3()
  // нормали подробной модели в мире: стыки развёртки склеены, затем среднее в шаре 1,6 см
  const WP=world(f.mesh),SN=new Map(),ky=(a,b,c)=>a.toFixed(2)+','+b.toFixed(2)+','+c.toFixed(2),cell=new Map(),ck=(a,b,c)=>Math.floor(a/1.6)+','+Math.floor(b/1.6)+','+Math.floor(c/1.6),a1=new THREE.Vector3(),b1=new THREE.Vector3(),c1=new THREE.Vector3()
  for(let t=0;t<f.mi.length;t+=3){if(/opacity/.test(f.mesh.material[f.mi[t]].name))continue;a1.fromArray(WP,t*3);b1.fromArray(WP,t*3+3).sub(a1);c1.fromArray(WP,t*3+6).sub(a1);b1.cross(c1);for(let q=0;q<3;q++){const o=(t+q)*3,s=ky(WP[o],WP[o+1],WP[o+2]);let e=SN.get(s);if(!e){e={p:[WP[o],WP[o+1],WP[o+2]],n:new THREE.Vector3()};SN.set(s,e);const z=ck(...e.p);cell.has(z)?cell.get(z).push(e):cell.set(z,[e])}e.n.add(b1)}}
  for(const e of SN.values())e.n.normalize()
  const soft=(x,y,z,ref)=>{/* ref — куда смотрит сама грань: у двойной ткани изнанку не берём */const o=new THREE.Vector3();let best=null,bd=1e9;for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)for(let c=-1;c<2;c++)for(const e of cell.get(ck(x+a*1.6,y+b*1.6,z+c*1.6))??[]){const d=Math.hypot(e.p[0]-x,e.p[1]-y,e.p[2]-z);if(d<bd&&e.n.dot(ref)>.15){bd=d;best=e}}if(!best)return o.copy(ref);for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)for(let c=-1;c<2;c++)for(const e of cell.get(ck(x+a*1.6,y+b*1.6,z+c*1.6))??[]){const d=Math.hypot(e.p[0]-x,e.p[1]-y,e.p[2]-z);if(d<1.6&&e.n.dot(best.n)>.2&&e.n.dot(ref)>0)o.addScaledVector(e.n,1-d/1.6)}return(o.lengthSq()?o:o.copy(best.n)).normalize()}
  const solid=G.userData.solid
  return G.children.map((m,mi)=>{const g=m.geometry.index?m.geometry.clone():m.geometry,P=g.attributes.position,n=P.count,near=mi>=solid?hair:body,hd=G.userData.hd,Cc=g.attributes.color,pos=new Float32Array(n*3),I=new Uint16Array(n*4),w=new Float32Array(n*4);g.computeVertexNormals();const RN=g.attributes.normal,rf=new THREE.Vector3(),N=new Float32Array(n*3)
    for(let i=0;i<n;i++){v.fromBufferAttribute(P,i);const[,,,si,sw,j]=near(v.x,v.y,v.z),e=M.elements.fill(0);for(let c=0;c<4;c++){const b=si.getComponent(j,c),z=sw.getComponent(j,c);I[i*4+c]=b;w[i*4+c]=z;for(let q=0;q<16;q++)e[q]+=B[b].elements[q]*z}
      // свет без граней: у лица и тела — нормали подробной модели (среднее у ближайших точек), у волос — от середины головы наружу
      if(mi>=solid)nm.set(v.x-hd.x,(v.y-hd.y-4)*.6,v.z-hd.z).normalize();else nm.copy(soft(v.x,v.y,v.z,rf.fromBufferAttribute(RN,i)))
      const up=.5+.5*nm.y;if(mi<solid){const c=.66+.1*up;Cc.setXYZ(i,c,c,c)}
      M.multiply(f.mesh.bindMatrix).invert();v.applyMatrix4(M).toArray(pos,i*3);nm.transformDirection(M).toArray(N,i*3)}
    const im=m.material.map.image,d=im.data?im:px(im),A=(array,size)=>({array,size,norm:false})
    return{geo:{attributes:{position:A(pos,3),normal:A(N,3),uv:A(g.attributes.uv.array.slice(),2),color:A(g.attributes.color.array.slice(),3),skinIndex:A(I,4),skinWeight:A(w,4)},index:g.index.array.slice(),groups:[]},map:{data:new Uint8Array(d.data),w:d.width,h:d.height,flipY:m.material.map.flipY},cut:m.material.alphaTest>0}})}
