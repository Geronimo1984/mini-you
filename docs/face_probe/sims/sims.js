// Проба: герой в духе The Sims 2 / 3 — нарисованная гладкая кожа, чёткие черты, крупные локоны. Игра это не использует.
import * as THREE from '/node_modules/.vite/deps/three.js'
import { fit, tri } from '/src/face/fit.js'
import { paint, kuwahara, px, med, patch } from '/src/face/paint.js'
import { marker, shot, blurred, renderer } from '/src/face/core.js'
import { cullWig } from '/src/face/wig.js'
import { preparePhoto } from '/src/face/engine.js'
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),ss=(a,b,x)=>{const t=cl((x-a)/(b-a));return t*t*(3-2*t)}
const canv=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h}),lum=(r,g,b)=>.3*r+.59*g+.11*b
const LOOK={wide:.965,kuw:7,final:512,contrast:1.05}
export const STYLE={
  s2:{eye:1.16,iris:.225,mid:.3,flat:.45,blush:.2,lip:.8,brow:.8,line:.85,cloth:6,sat:1.12,cheek:.12,nose:.94,head:1.05,rough:.85,skinR:9},
  s3:{eye:1.25,iris:.25,mid:.06,flat:.72,blush:.3,lip:.7,brow:.72,line:.7,cloth:11,sat:1.2,cheek:.4,nose:.86,head:1.09,rough:.6,skinR:16},
}
const EYES=[{up:[33,246,161,160,159,158,157,173,133],lo:[133,155,154,153,145,144,163,7,33],iris:468,out:33},{up:[263,466,388,387,386,385,384,398,362],lo:[362,382,381,380,374,373,390,249,263],iris:473,out:263}]
const BROWS=[[70,63,105,66,107,55,65,52,53,46],[300,293,334,296,336,285,295,282,283,276]]
const LIP={ou:[61,185,40,39,37,0,267,269,270,409,291],ol:[61,146,91,181,84,17,314,405,321,375,291],iu:[78,191,80,81,82,13,312,311,310,415,308],il:[78,95,88,178,87,14,317,402,318,324,308]}
const rgb=(c,a=1)=>`rgba(${c.map(v=>Math.round(cl(v,0,255))).join()},${a})`
const s2=v=>255*Math.pow(v,1/2.2)
function pick(D,L,i,r){return patch(D,L[i].x*D.width,L[i].y*D.height,r).map(s2)}
/** Плавная кривая через точки. */
function curve(g,P,move=true){if(move)g.moveTo(...P[0]);else g.lineTo(...P[0]);for(let i=1;i<P.length-1;i++){const m=[(P[i][0]+P[i+1][0])/2,(P[i][1]+P[i+1][1])/2];g.quadraticCurveTo(...P[i],...m)}g.lineTo(...P[P.length-1])}
/** Лицо спереди, 50 точек на сантиметр: черты рисуются здесь, потом ложатся на развёртку головы. */
function features(f,L,st,female){
  const K=50,Z=1200,A=f.A,cx=A[1].x,cy=A[1].y,at=i=>[(A[i].x-cx)*K+Z/2,Z/2-(A[i].y-cy)*K],D=px(f.ph)
  const layer=()=>{const c=canv(Z,Z);return[c,c.getContext('2d')]}
  const skin=[50,280,151,9].map(i=>pick(D,L,i,6)),sk=[0,1,2].map(c=>med(skin.map(s=>s[c])))
  const dot=(g,x,y,rx,ry,c,a)=>{g.save();g.translate(x,y);g.scale(rx,ry);const q=g.createRadialGradient(0,0,0,0,0,1);q.addColorStop(0,rgb(c,a));q.addColorStop(.5,rgb(c,a*.55));q.addColorStop(1,rgb(c,0));g.fillStyle=q;g.fillRect(-1,-1,2,2);g.restore()}
  const [soft,g0]=layer(),deep=sk.map((v,i)=>v*[.62,.48,.42][i]),pink=[sk[0]*1.02,sk[1]*.72,sk[2]*.7],lite=sk.map(v=>v*1.13+8)
  for(const i of[50,280]){const p=at(i);dot(g0,p[0],p[1]+.3*K,2.5*K,1.9*K,pink,female?st.blush*2.2:st.blush*1.1)}
  dot(g0,...at(4),.9*K,.7*K,pink,st.blush)
  const n=at(6),t=at(4);dot(g0,(n[0]+t[0])/2,(n[1]+t[1])/2,.42*K,2.2*K,lite,.5) // спинка носа
  for(const [i,s] of[[129,-1],[358,1]]){const p=at(i);dot(g0,p[0]-s*.1*K,p[1],.5*K,.75*K,deep,.42)}
  for(const [a,b] of[[193,-1],[417,1]]){const p=at(a);dot(g0,p[0],p[1],.75*K,1.1*K,deep,.3)}
  {const p=at(2);dot(g0,p[0],p[1]+.1*K,1.2*K,.4*K,deep,.4)} {const p=at(18);dot(g0,p[0],p[1]+.1*K,1.5*K,.45*K,deep,.42)} dot(g0,...at(199),1.4*K,.9*K,lite,.3)
  const [hard,g]=layer();g.lineJoin=g.lineCap='round'
  // ноздри
  for(const [a,b] of[[97,98],[326,327]]){const p=at(a),q=at(b);g.save();g.translate(p[0]*.55+q[0]*.45,p[1]*.6+q[1]*.4-.05*K);g.fillStyle=rgb(deep.map(v=>v*.55),.75);g.beginPath();g.ellipse(0,0,.27*K,.12*K,0,0,7);g.fill();g.restore()}
  // брови
  const bc=[0,1,2].map(c=>med(BROWS.flat().map(i=>pick(D,L,i,3)[c]))).map(v=>v*.62)
  for(const b of BROWS){const P=b.map(at);g.save();g.filter=`blur(${.05*K}px)`;g.fillStyle=rgb(bc,st.brow);g.beginPath();const top=P.slice(0,5),bot=P.slice(5);curve(g,top);curve(g,bot,false);g.closePath();g.fill();g.restore()}
  // губы
  const lc=[0,1,2].map(c=>med([37,267,0,17,84,314,91,321].map(i=>pick(D,L,i,3)[c]))),lip=[lc[0]*1.03+8,lc[1]*.9,Math.max(lc[2]*.98,lc[1]*(female?1.0:.92))]
  const pl=(a,b)=>{g.beginPath();curve(g,a.map(at));curve(g,[...b].reverse().map(at),false);g.closePath()}
  g.save();g.filter=`blur(${.04*K}px)`;pl(LIP.ou,LIP.iu);g.fillStyle=rgb(lip.map(v=>v*.84),st.lip);g.fill();pl(LIP.ol,LIP.il);g.fillStyle=rgb(lip,st.lip);g.fill();g.restore()
  {const a=at(17),b=at(14);dot(g,(a[0]+b[0])/2,(a[1]+b[1])/2,1.1*K,.22*K,lip.map(v=>v*1.15+38),.65)}
  const open=Math.abs(A[13].y-A[14].y)>.25;if(open){pl(LIP.iu,LIP.il);g.fillStyle='#efe6dc';g.fill()}
  g.save();g.filter=`blur(${.02*K}px)`;g.strokeStyle=rgb(lip.map(v=>v*.36),.85);g.lineWidth=.09*K;g.beginPath();curve(g,LIP.iu.map((i,k)=>open?at(i):[(at(i)[0]+at(LIP.il[k])[0])/2,(at(i)[1]+at(LIP.il[k])[1])/2]));g.stroke();g.restore()
  // глаза: белок, радужка с ободком, блик, ресницы
  const ir=EYES.map(e=>[1,2,3,4].map(k=>{const p=L[e.iris],q=L[e.iris+k];return patch(D,(p.x*.45+q.x*.55)*D.width,(p.y*.45+q.y*.55)*D.height,2).map(s2)})).flat(),ic0=[0,1,2].map(c=>med(ir.map(v=>v[c]))),il=lum(...ic0),ic1=ic0.map(v=>(il+(v-il)*1.15)*(il<72?72/Math.max(il,25):1.05)),ic=ic1[0]>ic1[2]?[ic1[0],Math.max(ic1[1],ic1[0]*.7),Math.max(ic1[2],ic1[0]*.46)]:ic1
  for(const e of EYES){const U=e.up.map(at),W=e.lo.map(at),c0=U[0],c1=U[8],w=Math.hypot(c0[0]-c1[0],c0[1]-c1[1]),up=U[4][1],lo=W[4][1],my=(up+lo)/2,r=w*st.iris,s=Math.sign(c0[0]-c1[0]);let mx=(c0[0]+c1[0])/2
    g.save();g.beginPath();curve(g,U);curve(g,W,false);g.closePath();g.save();g.clip()
    g.fillStyle='#eee9e6';g.fillRect(mx-w,my-w,w*2,w*2)
    const iy=my-.06*r;mx+=s*w*.03;let q=g.createRadialGradient(mx,iy,r*.15,mx,iy,r);q.addColorStop(0,rgb(ic.map(v=>v*1.35)));q.addColorStop(.6,rgb(ic));q.addColorStop(.86,rgb(ic.map(v=>v*.62)));q.addColorStop(1,rgb(ic.map(v=>v*.25)));g.fillStyle=q;g.beginPath();g.arc(mx,iy,r,0,7);g.fill()
    g.fillStyle='#0c0a0a';g.beginPath();g.arc(mx,iy,r*.42,0,7);g.fill()
    q=g.createLinearGradient(0,up,0,up+(lo-up)*.6);q.addColorStop(0,'rgba(40,25,25,.6)');q.addColorStop(1,'rgba(40,25,25,0)');g.fillStyle=q;g.fillRect(mx-w,up-5,w*2,lo-up)
    g.fillStyle='rgba(255,255,255,.95)';g.beginPath();g.arc(mx-r*.36,iy-r*.36,r*.2,0,7);g.fill();g.fillStyle='rgba(255,255,255,.35)';g.beginPath();g.arc(mx+r*.4,iy+r*.42,r*.14,0,7);g.fill();g.restore()
    const line=[24,15,14];g.strokeStyle=rgb(line,st.line);g.lineWidth=(female?.15:.09)*K;g.beginPath();curve(g,U);g.stroke()
    if(female){g.fillStyle=rgb(line,st.line);g.beginPath();g.moveTo(...U[0]);g.lineTo(U[0][0]+s*.38*K,U[0][1]-.2*K);g.lineTo(...U[2]);g.fill()}
    g.strokeStyle=rgb(deep.map(v=>v*.7),.5);g.lineWidth=.05*K;g.beginPath();curve(g,W);g.stroke()
    g.filter=`blur(${.04*K}px)`;g.strokeStyle=rgb(deep,.6);g.lineWidth=.07*K;g.beginPath();curve(g,U.map(p=>[p[0],p[1]-.33*K]).slice(1,8));g.stroke();g.restore()
    dot(g0,mx,up-.35*K,w*.7,.75*K,female?[deep[0]*.95,deep[1]*.85,deep[2]*.95]:deep,female?.5:.35)}
  return{soft:px(soft).data,hard:px(hard).data,Z,K,cx,cy}
}
/** Картинка головы: гладкая кожа + нарисованные черты. */
function face(f,L,st,female){
  const mat=f.mesh.material.find(k=>/head/.test(k.name)),im=mat.map.image,Q=im.width/im.height,N=1024,W=N*Q,c=canv(W,N),g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(im,0,0,W,N)
  const src=px(c),S=src.data,big=kuwahara(src,12).data,F=features(f,L,st,female),A=f.A,n=W*N,X=new Float32Array(n).fill(1e9),Y=new Float32Array(n),NZ=new Float32Array(n)
  const uv=f.mesh.geometry.attributes.uv,nr=f.mesh.geometry.attributes.normal,nm=new THREE.Matrix3().getNormalMatrix(f.mesh.matrixWorld),v=new THREE.Vector3()
  for(let i=0;i<f.mi.length;i+=3){if(f.mesh.material[f.mi[i]]!==mat)continue;const a=[0,1,2].map(k=>{const j=i+k;v.fromBufferAttribute(nr,j).applyMatrix3(nm).normalize();return{x:f.W[j*3],y:f.W[j*3+1],z:f.W[j*3+2],n:v.z,u:uv.getX(j)*W,v:(1-uv.getY(j))*N}});if(Math.min(a[0].z,a[1].z,a[2].z)<A[234].z-3)continue
    tri(a[0].u,a[0].v,a[1].u,a[1].v,a[2].u,a[2].v,W,N,(tx,ty,p,q,r)=>{const k=ty*W+tx;X[k]=p*a[0].x+q*a[1].x+r*a[2].x;Y[k]=p*a[0].y+q*a[1].y+r*a[2].y;NZ[k]=p*a[0].n+q*a[1].n+r*a[2].n})}
  const D=px(f.ph),pts=[];for(let k=0;k<n;k+=11)if(X[k]<1e8&&Math.abs(X[k]-A[1].x)<4&&Y[k]<A[1].y+1&&Y[k]>A[1].y-2)pts.push([S[k*4],S[k*4+1],S[k*4+2]])
  const sk=[0,1,2].map(q=>med(pts.map(p=>p[q]))),sl=lum(...sk),lf=liftOf(sl,st),wt=new Float32Array(n)
  // вес «это кожа»: внутри лица — всё, кроме черт; снаружи — по цвету
  for(let k=0;k<n;k++){const r=S[k*4],G=S[k*4+1],b=S[k*4+2],l=lum(r,G,b),d=Math.hypot(r/(l+8)-sk[0]/(sl+8),b/(l+8)-sk[2]/(sl+8))*1.6;let w=(1-ss(.25,.5,d))*(X[k]<1e8&&(Math.abs(X[k]-A[1].x)<5||Y[k]<A[2].y)?ss(.42,.68,l/sl):ss(.74,.92,l/sl))
    if(X[k]<1e8&&Y[k]<A[105].y-.2&&Math.abs(X[k]-A[1].x)<5.2)w=Math.max(w,.9);wt[k]=w}
  const at=k=>{const x=Math.round((X[k]-F.cx)*F.K+F.Z/2),y=Math.round(F.Z/2-(Y[k]-F.cy)*F.K);return x<1||y<1||x>F.Z-2||y>F.Z-2?-1:(y*F.Z+x)*4}
  const m=canv(W,N),mg=m.getContext('2d',{willReadFrequently:true}),md=mg.createImageData(W,N),ma=canv(W,N),ag=ma.getContext('2d',{willReadFrequently:true}),ad=ag.createImageData(W,N)
  for(let k=0;k<n;k++){let w=wt[k];if(X[k]<1e8){const j=at(k);if(j>=0)w*=1-Math.min(1,F.hard[j+3]/90)}for(let q=0;q<3;q++)md.data[k*4+q]=S[k*4+q]*w;md.data[k*4+3]=255;ad.data[k*4]=255*w;ad.data[k*4+3]=255}
  mg.putImageData(md,0,0);ag.putImageData(ad,0,0);const b1=blurred(m,st.skinR).data,b2=blurred(ma,st.skinR).data
  const out=new ImageData(W,N),O=out.data
  for(let k=0;k<n;k++){const w=wt[k],e=Math.max(b2[k*4],1)/255,has=ss(.03,.2,e);let p=[0,1,2].map(q=>{const s=has*(b1[k*4+q]/e)+(1-has)*sk[q];return s})
    const l=lum(...p),l1=sl+(l-sl)*(1-st.flat);p=p.map(v=>l+(v-l)*(1+(lf-1)*1.6));for(let q=0;q<3;q++){let s=p[q]*l1/Math.max(l,1);s=s*(1-st.mid)+big[k*4+q]*st.mid;p[q]=big[k*4+q]*(1-w)+up1(s,lf)*w}
    if(X[k]<1e8&&NZ[k]>-.2){const j=at(k);if(j>=0)for(const F1 of[F.soft,F.hard]){const a=F1[j+3]/255;for(let q=0;q<3;q++)p[q]=p[q]*(1-a)+F1[j+q]*a}}
    for(let q=0;q<3;q++)O[k*4+q]=p[q];O[k*4+3]=255}
  g.putImageData(out,0,0);const s=canv(512*Q,512),h=s.getContext('2d');h.imageSmoothingQuality='high';h.drawImage(c,0,0,s.width,512);setMap(mat,s);mat.roughness=st.rough;return sk}
// кожа в Sims светлее и ровнее, чем на фото с тенью: поднимаем до общей яркости, светлую почти не трогаем
const liftOf=(sl,st)=>cl((st.light??158)/sl,1,1.3),up1=(v,f)=>255*Math.pow(cl(v/255),1/(1+(f-1)*1.5))
function setMap(mt,c){const t=mt.map.clone();t.source=new THREE.Source(c);t.needsUpdate=true;mt.map=t;mt.needsUpdate=true}
/** Одежда: крупные мазки, чище цвет; кожа рук — гладкая. */
function body(f,st,sk){const mt=f.mesh.material.find(k=>/body/.test(k.name)),i=mt.map.image,c=canv(i.width,i.height),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(i,0,0);const s=px(c),k1=kuwahara(s,st.cloth),b=blurred(c,st.skinR*.6).data,O=k1.data,S=s.data,sl=lum(...sk)
  for(let k=0;k<O.length;k+=4){const l0=lum(S[k],S[k+1],S[k+2]),d=Math.hypot(S[k]/(l0+8)-sk[0]/(sl+8),S[k+2]/(l0+8)-sk[2]/(sl+8))*1.6,w=(1-ss(.12,.24,d))*ss(.45,.7,l0/sl),lf=liftOf(sl,st),l=lum(O[k],O[k+1],O[k+2]);for(let q=0;q<3;q++)O[k+q]=(l+(O[k+q]-l)*st.sat)*(1-w)+up1(b[k+q],lf)*w}
  g.putImageData(k1,0,0);setMap(mt,c)}
/** Локоны: из тонких прядей — крупные куски с чистым краем и широкими мазками. */
function hair(D,w,h,o){const n=w*h,al=canv(w,h),ag=al.getContext('2d',{willReadFrequently:true}),ai=ag.createImageData(w,h),co=canv(w,h),cg=co.getContext('2d',{willReadFrequently:true}),ci=cg.createImageData(w,h)
  for(let k=0;k<n;k++){const a=D[k*4+3];ai.data[k*4]=a;ai.data[k*4+3]=ci.data[k*4+3]=255;for(let q=0;q<3;q++)ci.data[k*4+q]=D[k*4+q]*a/255}
  ag.putImageData(ai,0,0);cg.putImageData(ci,0,0);const A=blurred(al,o.a).data,A2=blurred(al,o.c).data,C=blurred(co,o.c).data,out=new Uint8ClampedArray(n*4);let L=0,m=0
  for(let k=0;k<n;k++){const e=Math.max(2,A2[k*4])/255;for(let q=0;q<3;q++)out[k*4+q]=C[k*4+q]/e;out[k*4+3]=255*ss(o.t-.12,o.t+.12,A[k*4]/255);if(out[k*4+3]>128){L+=lum(out[k*4],out[k*4+1],out[k*4+2]);m++}}
  L/=m||1;for(let k=0;k<n;k++){const l=lum(out[k*4],out[k*4+1],out[k*4+2]),r=(L*Math.pow(l/L,o.p??1.7)*(o.g??1.15)+4)/Math.max(l,1),sa=o.s??1;for(let q=0;q<3;q++)out[k*4+q]=(l+(out[k*4+q]-l)*sa)*r}
  return out}
function hairs(f,st,o){const mt=f.mesh.material.find(k=>/opacity/.test(k.name));if(mt&&mt.map.image){const i=mt.map.image,c=canv(i.width,i.height),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(i,0,0);const s=px(c),r=hair(s.data,c.width,c.height,{a:3,c:6,t:.42,p:.6,g:.8,...(window.SG??{})});g.putImageData(new ImageData(r,c.width,c.height),0,0);setMap(mt,c);mt.alphaTest=.4}
  if(f.wig){const q=f.wig[0].material,i=q.map.image,r=hair(i.data,i.width,i.height,o.wig),t=new THREE.DataTexture(new Uint8Array(r),i.width,i.height);for(const k of['colorSpace','generateMipmaps','minFilter','magFilter','flipY','wrapS','wrapT','anisotropy'])t[k]=q.map[k];t.needsUpdate=true;f.wig.forEach(w=>{w.material.map=t;w.material.alphaTest=.5;w.material.alphaToCoverage=true;w.material.roughness=.6;w.material.needsUpdate=true})}}
/** Черты: глаза крупнее, нос мягче, щёки полнее. */
function shape(f,st){const A=f.A,G=f.mesh.geometry,pos=G.attributes.position,inv=new THREE.Matrix3().setFromMatrix4(f.mesh.matrixWorld).invert(),v=new THREE.Vector3(),W=f.W,mid=A[1].x
  const eye=EYES.map(e=>({x:(A[e.up[0]].x+A[e.up[8]].x)/2,y:(A[e.up[4]].y+A[e.lo[4]].y)/2,z:A[e.up[4]].z}))
  for(let i=0;i<W.length/3;i++){const x=W[i*3],y=W[i*3+1],z=W[i*3+2];if(z<A[234].z-2||y<A[152].y-3||y>A[10].y+2)continue;let d=[0,0,0]
    for(const e of eye){const r=((x-e.x)/2.1)**2+((y-e.y)/1.5)**2+((z-e.z)/3.2)**2,w=Math.exp(-r*r)*(st.eye-1);d[0]+=(x-e.x)*w;d[1]+=(y-e.y)*w*1.1}
    {const w=Math.exp(-((((x-mid)/1.7)**2+((y-A[4].y)/1.6)**2)**2))*(1-st.nose)*ss(A[1].z-4.5,A[1].z-2,z);d[0]-=(x-mid)*w;d[1]+=w*1.2;d[2]-=w*3.2}
    for(const c of[205,425]){const w=Math.exp(-(((x-A[c].x)/2.4)**2+((y-A[c].y)/2.2)**2))*st.cheek*ss(A[234].z,A[234].z+3,z);d[0]+=Math.sign(x-mid)*w*.6;d[2]+=w*.7}
    v.set(...d).applyMatrix3(inv);pos.setXYZ(i,pos.getX(i)+v.x,pos.getY(i)+v.y,pos.getZ(i)+v.z)}
  pos.needsUpdate=true;const b=f.m.getObjectByName('Bip01_Head');b.userData.k=st.head}
export async function hero(photo,id,long,style){
  const o=long?{...LOOK,dark:.6,hairKuw:2,wig:true,part:id==='Female_Adult_08'}:LOOK,f=paint(await fit(id,photo,o),o);if(long)cullWig(f,{min:8})
  if(style){const st={...STYLE[style],...(window.ST?.[style]??{})},L=(await marker()).detect(photo).faceLandmarks[0],female=/Female/.test(id);const sk=face(f,L,st,female);body(f,st,sk);hairs(f,st,{wig:{a:11,c:7,t:.46,p:1.5,s:.55,...(window.WG??{})}});shape(f,st)}
  return f}
export async function prep(n){const b=await(await fetch('/docs/face_probe/sims/'+n)).blob();return(await preparePhoto(b)).crop}
export function view(f,ang,w,h,r,y,bg=0x7d93a8){const sc=new THREE.Scene();sc.background=new THREE.Color(bg);sc.add(new THREE.HemisphereLight(0xffffff,0x9a8f88,2.1));const a=new THREE.DirectionalLight(0xfff3e4,1.5);a.position.set(-70,230,170);const b=new THREE.DirectionalLight(0xbfd0ff,.5);b.position.set(130,170,-40);sc.add(a,b,f.m)
  const hd=f.m.getObjectByName('Bip01_Head');if(hd.userData.k)hd.scale.setScalar(hd.userData.k);f.m.updateMatrixWorld(true)
  const c=canv(w*ang.length,h),g=c.getContext('2d');ang.forEach((q,i)=>{const t=q*Math.PI/180,d=r/Math.tan(12*Math.PI/180),cam=new THREE.PerspectiveCamera(24,w/h,1,3000);cam.position.set(Math.sin(t)*d,y,Math.cos(t)*d);cam.lookAt(0,y,0);const R=shot(sc,cam,w*2,h*2);g.imageSmoothingQuality='high';g.drawImage(R,i*w,0,w,h)});return c}
export async function pose(f,an,t){const j=await(await fetch('/models/rocketbox/anim/'+an+'.json')).json(),mx=new THREE.AnimationMixer(f.m);mx.clipAction(THREE.AnimationClip.parse(j)).play();mx.setTime(t)}
export const row=l=>{const c=canv(l.reduce((s,x)=>s+x.width,0),Math.max(...l.map(x=>x.height))),g=c.getContext('2d');let x=0;for(const i of l){g.drawImage(i,x,0);x+=i.width}return c}
export const col=l=>{const c=canv(Math.max(...l.map(x=>x.width)),l.reduce((s,x)=>s+x.height,0)),g=c.getContext('2d');let y=0;for(const i of l){g.drawImage(i,0,y);y+=i.height}return c}
export const save=(n,c,q)=>fetch('http://127.0.0.1:5311/save/'+n,{method:'POST',mode:'no-cors',body:q?c.toDataURL('image/jpeg',q):c.toDataURL('image/png')})
