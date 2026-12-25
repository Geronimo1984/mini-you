// @ts-nocheck
import * as THREE from 'three'
import { headOf, world } from './fit.js'
// Причёска с пробором: половина головы героя, где лоб открыт, сдвигается краем волос к центру и отражается.
// Кости лево/право меняются местами; у отражённой половины своё место в текстуре (u/2+0.5), лицо не зеркалится.
const ss=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
const mix=(a,b,t)=>{const l=(x,y)=>x.map((q,i)=>q+(y[i]-q)*t),w=new Map();a.w.forEach(([i,k])=>w.set(i,(w.get(i)||0)+k*(1-t)));b.w.forEach(([i,k])=>w.set(i,(w.get(i)||0)+k*t));const s=[...w].sort((x,y)=>y[1]-x[1]).slice(0,4);while(s.length<4)s.push([0,0]);const S=s.reduce((q,x)=>q+x[1],0)||1;return{p:l(a.p,b.p),n:l(a.n,b.n),u:l(a.u,b.u),w:s.map(([i,k])=>[i,k/S])}}
function write(mesh,out){
  const inv=mesh.matrixWorld.clone().invert(),nmi=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld).invert(),v=new THREE.Vector3()
  const all=out.flat(),g=new THREE.BufferGeometry(),pos=[],nor=[],uv=[],si=[],sW=[]
  for(const a of all){v.set(...a.p).applyMatrix4(inv);pos.push(v.x,v.y,v.z);v.set(...a.n).applyMatrix3(nmi).normalize();nor.push(v.x,v.y,v.z);uv.push(...a.u);a.w.forEach(([i,w])=>{si.push(i);sW.push(w)})}
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(si,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(sW,4))
  let s=0;out.forEach((a,k)=>{g.addGroup(s,a.length,k);s+=a.length});mesh.geometry=g
}
export function centerPart(m,o={}){
  const P0={xp:2.3,y0:163,y1:167.5,X:9.2,z0:-12,z1:0,y2:169,y3:173,...o},mesh=headOf(m),G=mesh.geometry,W=world(mesh),n=W.length/3
  const inv=mesh.matrixWorld.clone().invert(),nm=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld),nmi=nm.clone().invert(),v=new THREE.Vector3()
  let err=0;for(let i=0;i<n;i+=97){v.fromBufferAttribute(G.attributes.position,i).applyMatrix4(mesh.matrixWorld);err=Math.max(err,Math.hypot(v.x-W[i*3],v.y-W[i*3+1],v.z-W[i*3+2]))}
  const B=mesh.skeleton.bones,sw=B.map((b,i)=>{const t=b.name.replace(/Bip01_([LR])/,(_,s)=>'Bip01_'+(s==='L'?'R':'L')),j=B.findIndex(x=>x.name===t);return j<0?i:j})
  const mi=new Uint8Array(n);for(const g of G.groups)mi.fill(g.materialIndex,g.start,g.start+g.count)
  const at=G.attributes,isBody=k=>/body/.test(mesh.material[k].name),isHead=k=>/head/.test(mesh.material[k].name)
  const get=i=>{v.fromBufferAttribute(at.normal,i).applyMatrix3(nm).normalize();const w=[];for(let c=0;c<4;c++)w.push([at.skinIndex.getComponent(i,c),at.skinWeight.getComponent(i,c)]);return{p:[W[i*3],W[i*3+1],W[i*3+2]],n:[v.x,v.y,v.z],u:[at.uv.getX(i),at.uv.getY(i)],w}}
  const warp=a=>{const s=ss(P0.y0,P0.y1,a.p[1])*ss(P0.z0,P0.z1,a.p[2])*(1-ss(P0.y2,P0.y3,a.p[1]))*P0.xp;if(s>0&&a.p[0]<P0.X)a.p[0]=(a.p[0]-s)*P0.X/(P0.X-s);return a}
  // отдельные пряди (куски сетки), которые растут слева и заходят за центр (чёлка): разрез оставил бы торчащий край — убираем их целиком
  const up=new Map(),find=k=>{while(up.get(k)!==k)k=up.get(k);return k},key=i=>[0,1,2].map(c=>W[i*3+c].toFixed(2)).join()+'|'+G.attributes.uv.getX(i).toFixed(3)+','+G.attributes.uv.getY(i).toFixed(3),strand=k=>/opacity/.test(mesh.material[k].name)
  for(let i=0;i<n;i+=3)if(strand(mi[i])){const q=[key(i),key(i+1),key(i+2)];q.forEach(k=>up.has(k)||up.set(k,k));up.set(find(q[1]),find(q[0]));up.set(find(q[2]),find(q[0]))}
  const box=new Map();for(let i=0;i<n;i++)if(strand(mi[i])){const f=find(key(i)),b=box.get(f)||{x0:1e9,x1:-1e9,y0:1e9,z1:-1e9};b.x0=Math.min(b.x0,W[i*3]);b.x1=Math.max(b.x1,W[i*3]);b.y0=Math.min(b.y0,W[i*3+1]);b.z1=Math.max(b.z1,W[i*3+2]);box.set(f,b)}
  let dropped=0;const cut=i=>{const b=box.get(find(key(i)));return(b.x0<-4&&b.x1>0&&b.x1<4)||(b.x0<-.05&&b.x1<4&&b.x0>-4&&b.z1<0)}
  const out=mesh.material.map(()=>[]),body=[]
  for(let i=0;i<n;i+=3){const k=mi[i],T=[get(i),get(i+1),get(i+2)]
    if(isBody(k)){out[k].push(...T);if(T[0].p[1]>135)T.forEach(t=>body.push(t.p));continue}
    if(strand(k)&&cut(i)){dropped++;continue}
    T.forEach(warp);let poly=[];for(let j=0;j<3;j++){const a=T[j],b=T[(j+1)%3];if(a.p[0]>=0)poly.push(a);if((a.p[0]>=0)!==(b.p[0]>=0)){const c=mix(a,b,a.p[0]/(a.p[0]-b.p[0]));c.p[0]=0;poly.push(c)}}
    if(poly.length<3)continue
    const h=isHead(k);for(const q of poly)if(q.p[0]<.02){q.p[0]=0;q.n[0]=0}
    for(let j=1;j<poly.length-1;j++){const t=[poly[0],poly[j],poly[j+1]]
      out[k].push(...t.map(a=>({...a,u:h?[a.u[0]/2,a.u[1]]:a.u})))
      out[k].push(...[t[0],t[2],t[1]].map(a=>({p:[-a.p[0],a.p[1],a.p[2]],n:[-a.n[0],a.n[1],a.n[2]],u:h?[a.u[0]/2+.5,a.u[1]]:a.u,w:a.w.map(([i,q])=>[sw[i],q]),m:1})))}}
  // шов шеи: отражённая сторона к вершинам тела
  let snap=0;const C=new Map();for(const a of out[mesh.material.findIndex(x=>/head/.test(x.name))])if(a.m&&a.p[1]<152&&a.p[2]>-9){const key=a.p.map(x=>x.toFixed(2)).join();if(!C.has(key)){let d=.8,b=null;for(const q of body){const e=Math.hypot(q[0]-a.p[0],q[1]-a.p[1],q[2]-a.p[2]);if(e<d){d=e;b=q}}C.set(key,b)}const b=C.get(key);if(b){a.p=[...b];snap++}}
  const all=out.flat();write(mesh,out)
  // текстура головы: две копии рядом
  const mt=mesh.material.find(x=>/head/.test(x.name)),im=mt.map.image,c=document.createElement('canvas');c.width=im.width*2;c.height=im.height;const q=c.getContext('2d');q.drawImage(im,0,0);q.drawImage(im,im.width,0)
  const t=mt.map.clone();t.source=new THREE.Source(c);t.needsUpdate=true;mt.map=t;mesh.userData.wide=2
  return{dropped,strands:[...box.values()].map(b=>Object.values(b).map(v=>Math.round(v)).join('/')).join(' '),err:+err.toFixed(3),snap,verts:all.length}}

// Свои волосы героя → шапочка под готовую причёску
export function styleMesh(mesh,o){
  const G=mesh.geometry,W=world(mesh),at=G.attributes,nm=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld),v=new THREE.Vector3(),out=mesh.material.map(()=>[])
  for(const g of G.groups)for(let i=g.start;i<g.start+g.count;i++){v.fromBufferAttribute(at.normal,i).applyMatrix3(nm).normalize();const w=[];for(let c=0;c<4;c++)w.push([at.skinIndex.getComponent(i,c),at.skinWeight.getComponent(i,c)]);out[g.materialIndex].push({p:[W[i*3],W[i*3+1],W[i*3+2]],n:[v.x,v.y,v.z],u:[at.uv.getX(i),at.uv.getY(i)],w})}
  const n=styleHair(out,mesh,mix,o);write(mesh,out);return n}
/** Квадрат расстояния от точки до отрезка и до ближайшего из отрезков. */
const seg=(p,e)=>{const a=e[0],b=e[1],x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=p[0]-a[0],v=p[1]-a[1],w=p[2]-a[2],L=x**2+y**2+z**2,t=L?Math.max(0,Math.min(1,(u*x+v*y+w*z)/L)):0;return(u-t*x)**2+(v-t*y)**2+(w-t*z)**2}
function closest(p,edge){let d=1e9;for(let i=0;i<edge.length;i++){const v=seg(p,edge[i]);if(v<d)d=v}return d}
function styleHair(out,mesh,mix,o){
  const hi=mesh.material.findIndex(x=>/head/.test(x.name)),oi=mesh.material.findIndex(x=>/opacity/.test(x.name)),im=mesh.material[hi].map.image,c=document.createElement('canvas');c.width=c.height=256;const q=c.getContext('2d',{willReadFrequently:true});q.drawImage(im,0,0,256,256);const D=q.getImageData(0,0,256,256).data
  const dark=a=>{const u=a.u[0]%1,x=Math.min(255,Math.max(0,u*256|0)),y=Math.min(255,Math.max(0,(1-a.u[1])*256|0)),k=(y*256+x)*4;return .3*D[k]+.59*D[k+1]+.11*D[k+2]<92}
  const face=p=>Math.abs(p[0])<5.2&&p[1]>146&&p[1]<166.5&&p[2]>-4,key=p=>p.map(x=>x.toFixed(2)).join()
  const isHair=(k,t)=>{if(t.some(a=>a.p[1]<125))return false;if(k===oi)return!t.every(a=>a.p[2]>3.5&&a.p[1]<165&&Math.abs(a.p[0])<6);if(k!==hi||t.every(a=>face(a.p)))return false;const m={u:[0,1].map(i=>(t[0].u[i]+t[1].u[i]+t[2].u[i])/3)};return[...t,m].filter(dark).length>=2}
  const skin=new Set(),edge=[],near=[],hair=[]
  for(const k of[hi,oi]){const keep=[];for(let i=0;i<out[k].length;i+=3){const t=out[k].slice(i,i+3);if(isHair(k,t))hair.push([k,t]);else{keep.push(...t);if(k===hi)t.forEach(a=>{const s=key(a.p);if(!skin.has(s)){skin.add(s);if(a.p[1]>153&&a.p[2]>-9)near.push(a.p)}})}}out[k]=keep}
  const seen=new Set();for(const[k,t]of hair)if(k===hi)for(let i=0;i<3;i++){const a=t[i].p,b=t[(i+1)%3].p;if(skin.has(key(a)))edge.push(skin.has(key(b))?[a,b]:[a,a])}
  for(let i=0;i<out[hi].length;i+=3){const t=[0,1,2].map(j=>out[hi][i+j].p);if(t[0][1]>153&&t[0][2]>-9)for(let j=0;j<3;j++)near.push(t[j].map((x,c)=>(x+t[(j+1)%3][c])/2))}
  { // шапочка под готовую причёску: короткие волосы прижаты к черепу, длинные и отдельные пряди убраны
    const cc=new Map(),put=p=>{const s=key(p);if(cc.has(s))return cc.get(s);const w=ss(0,2.2,Math.sqrt(closest(p,edge))),t=o.cap.skull(p),r=t?p.map((x,i)=>x+(t[i]-x)*w):p;cc.set(s,r);return r}
    let tr=hair.filter(([k,t])=>k===hi&&(t[0].p[1]+t[1].p[1]+t[2].p[1])/3>o.cap.y0||(t.every(a=>a.p[1]>147)&&t.some(a=>edge.some(e=>seg(a.p,e)<1.2)&&a.p[2]>-6)));const n=tr.length
    for(let l=0;l<1;l++){const nx=[];for(const[k,[a,b,c]]of tr){const x=mix(a,b,.5),y=mix(b,c,.5),z=mix(c,a,.5);nx.push([k,[a,x,z]],[k,[x,b,y]],[k,[z,y,c]],[k,[x,y,z]])}tr=nx}
    for(const[k,t]of tr)out[k].push(...t.map(a=>({...a,p:put(a.p)})))
    return{cap:n*4,hair:hair.flatMap(([k,t])=>t)}}
}

