// @ts-nocheck
// Герой по фото, шаг 1: точки лица на фото и на голове героя (MediaPipe) → форма головы под лицо человека.
// Единицы — сантиметры модели Rocketbox, голова смотрит в +z.
import * as THREE from 'three'
import { loadRaw } from '../scenes/rooms/heroes'
import { marker, shot } from './core.js'
import { centerPart } from './hair.js'
import { putWig } from './wig.js'
const V=THREE.Vector3
export const OVAL=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
export const SKIN=[50,280,101,330,117,346,205,425,151,108,337,9,187,411,69,299] // щёки и лоб
export function headOf(m){let k;m.traverse(o=>{if(o.isMesh&&(!k||o.geometry.attributes.position.count>k.geometry.attributes.position.count))k=o});return k}
function matIdx(mesh){const n=mesh.geometry.attributes.position.count,a=new Uint8Array(n);for(const g of mesh.geometry.groups)a.fill(g.materialIndex,g.start,g.start+g.count);return a}
function flat(m,on){m.traverse(o=>{if(o.isMesh){[].concat(o.material).forEach(k=>{k.visible=on||!/opacity/.test(k.name)})}})}
export function world(mesh){const p=mesh.geometry.attributes.position,out=new Float32Array(p.count*3),v=new V();for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);mesh.applyBoneTransform(i,v);v.applyMatrix4(mesh.matrixWorld);out.set([v.x,v.y,v.z],i*3)}return out}
export async function modelMarks(m,mesh,W,mi){
  // рамка головы: вершины материала головы
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(let i=0;i<mi.length;i++)if(/head/.test(mesh.material[mi[i]].name)){y1=Math.max(y1,W[i*3+1])}
  y0=y1-30;const cy=(y0+y1)/2,h=21,S=900
  const sc=new THREE.Scene();sc.background=new THREE.Color(0x8899aa);sc.add(m,new THREE.AmbientLight(0xffffff,2.2));const dl=new THREE.DirectionalLight(0xffffff,1.6);dl.position.set(0,40,100);sc.add(dl)
  const cam=new THREE.OrthographicCamera(-h,h,h,-h,1,1000);cam.position.set(0,cy,300);cam.lookAt(0,cy,0)
  flat(m,false);let c=shot(sc,cam,S,S);const K=await marker();let r=K.detect(c);flat(m,true)
  if(!r.faceLandmarks[0]){c=shot(sc,cam,S,S);r=K.detect(c)}
  if(!r.faceLandmarks[0])throw Error('лицо на модели не найдено')
  // карта глубины спереди (только материал головы)
  const Z=depth(W,mi,mesh,h,cy,S)
  const pts=r.faceLandmarks[0].slice(0,468).map(p=>{const x=(p.x*2-1)*h,y=cy-(p.y*2-1)*h,px=Math.min(S-1,Math.max(0,Math.round(p.x*S))),py=Math.min(S-1,Math.max(0,Math.round(p.y*S)));return{x,y,z:Z[py*S+px],mz:-p.z*2*h}})
  // вне сетки глубины нет — берём по ближайшей точке с глубиной
  for(const p of pts)if(p.z<-1e8){let b=1e9,z=0;for(const q of pts)if(q.z>-1e8){const d=(q.x-p.x)**2+(q.y-p.y)**2;if(d<b){b=d;z=q.z}}p.z=z}
  return{pts,cam:{h,cy,S},c,T:r.facialTransformationMatrixes[0].data}
}
export function tri(ax,ay,bx,by,cx,cy,W,H,f){const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(W-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(H-1,Math.ceil(Math.max(ay,by,cy)));const D=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(D)<1e-9)return
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const u=((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy))/D,v=((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy))/D,w=1-u-v;if(u>=-.02&&v>=-.02&&w>=-.02)f(x,y,u,v,w)}}
export function depth(W,mi,mesh,h,cy,S){const Z=new Float32Array(S*S).fill(-1e9);for(let i=0;i<mi.length;i+=3){if(!/head/.test(mesh.material[mi[i]].name))continue;const X=k=>(W[(i+k)*3]/h+1)/2*S,Y=k=>(1-(W[(i+k)*3+1]-cy)/h)/2*S;tri(X(0),Y(0),X(1),Y(1),X(2),Y(2),S,S,(x,y,u,v,w)=>{const z=u*W[i*3+2]+v*W[i*3+5]+w*W[i*3+8];const j=y*S+x;if(z>Z[j])Z[j]=z})}return Z}
export async function fit(id,photo,o={}){
  const log={};const m=await loadRaw(id);m.updateMatrixWorld(true);if(o.part)log.part=centerPart(m);const mesh=headOf(m),mi=matIdx(mesh),W=world(mesh)
  const M=await modelMarks(m,mesh,W,mi),A=M.pts
  const ph=photo,w=ph.width,H=ph.height
  const r=(await marker()).detect(ph),L=r.faceLandmarks[0].slice(0,468),T=r.facialTransformationMatrixes[0].data
  // поворот головы на фото -> анфас
  const R=new THREE.Matrix4().fromArray(T);const q=new THREE.Quaternion(),s0=new V(),t0=new V();R.decompose(t0,q,s0);const qm=new THREE.Quaternion();new THREE.Matrix4().fromArray(M.T).decompose(new V(),qm,new V());const qi=qm.clone().multiply(q.clone().invert());const eu=new THREE.Euler().setFromQuaternion(qi,'YXZ');log.turn=[eu.y,eu.x,eu.z].map(v=>+(v*57.3).toFixed(1))
  const B=L.map(p=>new V(p.x*w,-p.y*H,-p.z*w).applyQuaternion(qi))
  // подобие B->A по x,y
  const mean=a=>a.reduce((s,p)=>[s[0]+p.x,s[1]+p.y,s[2]+(p.mz??p.z)],[0,0,0]).map(v=>v/a.length)
  const ma=mean(A),mb=mean(B);let sa=0,sb=0,re=0,im=0
  A.forEach((a,i)=>{const ax=a.x-ma[0],ay=a.y-ma[1],bx=B[i].x-mb[0],by=B[i].y-mb[1];sb+=bx*bx+by*by;re+=bx*ax+by*ay;im+=bx*ay-by*ax})
  const c=re/sb,s=im/sb,k=Math.hypot(c,s);log.roll=+(Math.atan2(s,c)*57.3).toFixed(1)
  const G=B.map(b=>{const x=b.x-mb[0],y=b.y-mb[1];return{x:c*x-s*y+ma[0],y:s*x+c*y+ma[1],z:(b.z-mb[2])*k+ma[2]}})
  if(o.wide)G.forEach(g=>{g.x=ma[0]+(g.x-ma[0])*(1+(o.wide-1)*Math.min(1,Math.abs(g.x-ma[0])/5))})
  // симметрия: форма головы — среднее с отражённой половиной (фото чуть повёрнуто), сила sym
  const D=A.map((a,i)=>[G[i].x-a.x,G[i].y-a.y,(G[i].z-a.mz)*(o.dz??.6)])
  const wid=(P,i,j)=>Math.abs(P[i].x-P[j].x);log.ratioPhoto=+(wid(G,234,454)/(G[10].y-G[152].y)).toFixed(3);log.ratioModel=+(wid(A,234,454)/(A[10].y-A[152].y)).toFixed(3);log.jawRatio=+(wid(G,172,397)/(G[10].y-G[152].y)).toFixed(3);log.width=[wid(A,234,454),wid(G,234,454)].map(v=>+v.toFixed(2));log.jaw=[wid(A,172,397),wid(G,172,397)].map(v=>+v.toFixed(2));log.height=[A[10].y-A[152].y,G[10].y-G[152].y].map(v=>+v.toFixed(2))
  const field=(P,val,x,y,z,sg,eps)=>{let S=eps,a=0,b=0,d=0;for(let i=0;i<P.length;i++){const e=Math.exp(-((P[i].x-x)**2+(P[i].y-y)**2+((P[i].z-z)*.6)**2)/(2*sg*sg));S+=e;a+=e*val[i][0];b+=e*val[i][1];d+=e*val[i][2]}return[a/S,b/S,d/S]}
  const res=D.map((d,i)=>{const f=field(A,D,A[i].x,A[i].y,A[i].z,3,1e-3);return[d[0]-f[0],d[1]-f[1],d[2]-f[2]]})
  const chin=A[152].y,N=mi.length,W2=W.slice(),cache=new Map()
  const inv=new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld).invert(),pos=mesh.geometry.attributes.position,v=new V()
  for(let i=0;i<N;i++){const x=W[i*3],y=W[i*3+1],z=W[i*3+2];if(y<chin-9||Math.abs(x)>20)continue
    const key=x.toFixed(3)+y.toFixed(3)+z.toFixed(3);let d=cache.get(key)
    if(!d){const a=field(A,D,x,y,z,3,1e-3),b=field(A,res,x,y,z,.75,.15);const n=Math.max(0,Math.min(1,(y-(chin-8))/8)),f=n*n*(3-2*n);const back=Math.max(0,Math.min(1,(z-(A[1].z-24))/14));d=[(a[0]+b[0])*f,(a[1]+b[1])*f,(a[2]+b[2])*f*back];cache.set(key,d)}
    W2[i*3]+=d[0];W2[i*3+1]+=d[1];W2[i*3+2]+=d[2];v.set(...d).applyMatrix3(inv);pos.setXYZ(i,pos.getX(i)+v.x,pos.getY(i)+v.y,pos.getZ(i)+v.z)}
  pos.needsUpdate=true;mesh.geometry.computeBoundingSphere()
  const A2=A.map((a,i)=>({x:a.x+D[i][0],y:a.y+D[i][1],z:a.z+D[i][2]}))
  if(o.wig){const wig=await putWig(m,mesh,A2,{},log);return{m,mesh,wig,mi:matIdx(mesh),W:world(mesh),A:A2,L,ph,M,log,G}}
  return{m,mesh,mi,W:W2,A:A2,L,ph,M,log,G}
}
