// @ts-nocheck
// Готовая причёска: «Long reddish hair for game» — CarlosTorresVFX (Sketchfab, CC BY 4.0; изменены цвет, длина, посадка,
// число треугольников; из файла убраны рельеф и блики)
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { renderer } from './core.js'
import { styleMesh } from './hair.js'
const HAIR = `${import.meta.env.BASE_URL}models/face/hair_long.glb`
export async function loadWig(u){const g=(await new GLTFLoader().loadAsync(u)).scene;g.updateMatrixWorld(true);return g}
// Посадка готовой причёски: манекен из файла совмещается с нашей головой по глазам, подбородку, носу и ширине лица.
const ssm=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
const REF={eye:144.7,chin:132.8,nose:15,width:14.3}
/** Самое дальнее пересечение луча с треугольниками (общий Raycaster на тысячах лучей слишком медленный); −1 — мимо. */
function farthest(T,ox,oy,oz,dx,dy,dz){let far=-1
  for(let i=0;i<T.length;i+=9){const ax=T[i],ay=T[i+1],az=T[i+2],e1=T[i+3]-ax,e2=T[i+4]-ay,e3=T[i+5]-az,f1=T[i+6]-ax,f2=T[i+7]-ay,f3=T[i+8]-az
    const px=dy*f3-dz*f2,py=dz*f1-dx*f3,pz=dx*f2-dy*f1,det=e1*px+e2*py+e3*pz;if(det===0)continue
    const tx=ox-ax,ty=oy-ay,tz=oz-az,u=(tx*px+ty*py+tz*pz)/det;if(u<0||u>1)continue
    const qx=ty*e3-tz*e2,qy=tz*e1-tx*e3,qz=tx*e2-ty*e1,v=(dx*qx+dy*qy+dz*qz)/det;if(v<0||u+v>1)continue
    const t=(f1*qx+f2*qy+f3*qz)/det;if(t>far)far=t}
  return far}
function nearest(P,n,x,y,z,D,N){for(let q=0;q<n;q++){const a=P[q*3]-x,b=(P[q*3+1]-y)*1.5,e=P[q*3+2]-z,d=a*a+b*b+e*e;if(d>=D[3])continue;let c=3;while(c>0&&D[c-1]>d){D[c]=D[c-1];N[c]=N[c-1];c--}D[c]=d;N[c]=q}}
export async function putWig(m,mesh,A,o,log){
  const g=await loadWig(HAIR),eye=(A[33].y+A[263].y)/2,s=(eye-A[152].y)/(REF.eye-REF.chin)*(o.sy??1),sx=(A[454].x-A[234].x)/REF.width*(o.sx??1),sz=(o.sz??1)*(s+sx)/2,mx=(A[454].x+A[234].x)/2
  const T=new THREE.Matrix4().makeScale(sx,s,sz);T.setPosition(mx,eye-REF.eye*s+(o.dy??0),A[1].z-REF.nose*sz+(o.dz??0));log.wig={s:+s.toFixed(3),sx:+sx.toFixed(3),sz:+sz.toFixed(3)}
  const parts=[];let dummy;g.traverse(q=>{if(!q.isMesh)return;const G=q.geometry.clone().applyMatrix4(q.matrixWorld).applyMatrix4(T);if(/Wig/.test(q.material.name)){dummy=new THREE.Mesh(G,new THREE.MeshBasicMaterial({side:2}))}else parts.push([G,q.material])})
  // шапочка по черепу манекена
  const c=new THREE.Vector3(mx,eye+2,A[1].z-11.5);const soup=dummy.geometry.index?dummy.geometry.toNonIndexed():dummy.geometry,ST=Float64Array.from(soup.attributes.position.array)
  const skull=p=>{const d=new THREE.Vector3(...p).sub(c).normalize();const h=farthest(ST,c.x,c.y,c.z,d.x,d.y,d.z);if(h<0)return null;const r=h-(o.capIn??.25);return[c.x+d.x*r,c.y+d.y*r,c.z+d.z*r]}
  const cap=styleMesh(mesh,{cap:{skull,y0:eye-(o.capLow??5)}});log.cap=cap.cap
  if(o.brow!==0)for(const[G]of parts){const p=G.attributes.position,top=A[10].y;for(let i=0;i<p.count;i++){const x=p.getX(i)-mx,y=p.getY(i),z=p.getZ(i);const w=ssm(A[1].z-9,A[1].z-4,z)*(1-ssm(top-1,top+2.5,y))*ssm(eye-3,eye+2,y)*(1-ssm(4.5,7.5,Math.abs(x)));if(w>0){const k=w*(o.brow??1);p.setX(i,mx+x+Math.sign(x||1)*k*(5.9-Math.min(5.9,Math.abs(x)))*.75);p.setZ(i,z-k*1.0)}}}
  // длина: ниже подбородка вытянуть; сзади — по спине, спереди — поверх груди
  const yb=A[152].y+1,L=o.long??1.75;for(const[G]of parts){const p=G.attributes.position;for(let i=0;i<p.count;i++){const y=p.getY(i);if(y>=yb)continue;const d=yb-y,z=p.getZ(i),Lz=(o.longFront??.95)+(L-(o.longFront??.95))*(1-ssm(-8,-2,z)),e=d*(1+(Lz-1)*ssm(0,6,d));p.setY(i,yb-e);const b=1-ssm(-9,-3,z),f=ssm(-3,1,z);p.setZ(i,z-b*e*(o.back??.22)+f*e*(o.front??.3))}}
  // веса костей — от ближайших прежних волос
  const src=[],sk=new Set();for(const a of cap.hair){const k=a.p.map(x=>x.toFixed(1)).join();if(!sk.has(k)){sk.add(k);src.push(a)}}
  const SN=src.length,SP=new Float64Array(SN*3),D4=new Float64Array(4),N4=new Int32Array(4);src.forEach((a,i)=>SP.set(a.p,i*3))
  let tri=0;const inv=mesh.matrixWorld.clone().invert(),out=[]
  for(const[G,mat]of parts){const p=G.attributes.position,n=p.count,si=new Uint16Array(n*4),sw=new Float32Array(n*4)
    const one=i=>{const x=p.getX(i),y=p.getY(i),z=p.getZ(i);D4.fill(1e9)
      // четыре ближайшие прежние точки: по обычным массивам чисел, без сортировок
      nearest(SP,SN,x,y,z,D4,N4)
      const best=[];for(let c=0;c<4;c++)if(D4[c]<1e9)best.push([D4[c],src[N4[c]]])
      const w=new Map();for(const[d,a]of best)for(const[b,v]of a.w)w.set(b,(w.get(b)||0)+v/(d+.5));const e=[...w].sort((q,r)=>r[1]-q[1]).slice(0,4),S=e.reduce((q,r)=>q+r[1],0);e.forEach(([b,v],c)=>{si[i*4+c]=b;sw[i*4+c]=v/S})}
    for(let i=0;i<n;i++)one(i)
    G.setAttribute('skinIndex',new THREE.BufferAttribute(si,4));G.setAttribute('skinWeight',new THREE.BufferAttribute(sw,4));G.applyMatrix4(inv);tri+=G.index.count/3
    const q=new THREE.SkinnedMesh(G,new THREE.MeshStandardMaterial({name:'wig',map:mat.map,roughness:.75,metalness:0,alphaTest:o.cut??.35,side:2,alphaToCoverage:true}));q.frustumCulled=false;q.position.copy(mesh.position);q.quaternion.copy(mesh.quaternion);q.scale.copy(mesh.scale);mesh.parent.add(q);q.updateMatrixWorld(true);q.bind(mesh.skeleton,mesh.bindMatrix);out.push(q)}
  log.wigTris=tri;return out}
// цвет — с фото: рисунок прядей берём по яркости, тон — волосы человека
export function tintWig(f,o){const mt=f.wig[0].material,im=mt.map.image,N=1024,c=document.createElement('canvas');c.width=c.height=N;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0,N,N);const d=g.getImageData(0,0,N,N),D=d.data,lum=[]
  for(let k=0;k<D.length;k+=4)if(D[k+3]>150&&k%28===0)lum.push(.3*D[k]+.59*D[k+1]+.11*D[k+2]);lum.sort((a,b)=>a-b);const md=lum[lum.length>>1]||60;f.log.wigLum=Math.round(md)
  // построчно — короткие функции Safari успевает разогнать
  const [h0,h1,h2]=f.hairLin.map(v=>v*(o.wigGain??1.25)),st=o.strand??1.2,out=v=>255*Math.pow(Math.min(1,v),1/2.2)
  const tint=y=>{for(let k=y*N*4,e=k+N*4;k<e;k+=4){if(!D[k+3]){D[k]=T0[0];D[k+1]=T0[1];D[k+2]=T0[2];continue}const l=D[k+3]<60?.8:Math.min(2.2,Math.pow((.3*D[k]+.59*D[k+1]+.11*D[k+2]+2)/(md+2),st));D[k]=out(h0*l);D[k+1]=out(h1*l);D[k+2]=out(h2*l)}},T0=[h0,h1,h2].map(v=>out(v*.8))
  for(let y=0;y<N;y++)tint(y)
  for(let it=0;it<(o.thick??2);it++){const a=new Uint8Array(N*N);for(let k=0;k<N*N;k++)a[k]=D[k*4+3];const grow=y=>{for(let x=1;x<N-1;x++){const k=y*N+x;D[k*4+3]=Math.max(a[k],.85*Math.max(a[k-1],a[k+1]),.6*Math.max(a[k-N],a[k+N]))}};for(let y=1;y<N-1;y++)grow(y)}
  const t=new THREE.DataTexture(new Uint8Array(D),N,N);t.colorSpace=THREE.SRGBColorSpace;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.flipY=mt.map.flipY;t.needsUpdate=true;t.wrapS=mt.map.wrapS;t.wrapT=mt.map.wrapT;t.anisotropy=8;f.wig.forEach(q=>{q.material.map=t;q.material.needsUpdate=true})}
// Невидимые треугольники: снимаем со многих сторон, каждый треугольник — свой цвет; кого не видно нигде — убираем.
export function cullWig(f,o={}){const sc=new THREE.Scene();sc.background=new THREE.Color(0);const mts=[],R=renderer(),S=o.res??900;let id=1;const map=f.wig[0].material.map,geos=[]
  const mk=()=>new THREE.ShaderMaterial({side:2,uniforms:{map:{value:map},cut:{value:f.wig[0].material.alphaTest}},vertexShader:'attribute vec3 idc;varying vec3 c;varying vec2 u;void main(){c=idc;u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D map;uniform float cut;varying vec3 c;varying vec2 u;void main(){if(texture2D(map,u).a<cut)discard;gl_FragColor=vec4(c,1.);}'})
  for(const q of f.wig){const G=q.geometry.toNonIndexed(),n=G.attributes.position.count,c=new Float32Array(n*3);for(let i=0;i<n;i++){const t=id+(i/3|0);c[i*3]=(t&255)/255;c[i*3+1]=(t>>8&255)/255;c[i*3+2]=(t>>16)/255}G.setAttribute('idc',new THREE.BufferAttribute(c,3));const g=new THREE.Mesh(G,mk());g.applyMatrix4(q.matrixWorld);g.frustumCulled=false;sc.add(g);geos.push([q,id,n/3]);id+=n/3}
  // голова и тело закрывают изнанку
  const W=f.W,B=new THREE.BufferGeometry();B.setAttribute('position',new THREE.BufferAttribute(W.slice(),3));const bm=new THREE.Mesh(B,new THREE.MeshBasicMaterial({color:0,side:2}));bm.frustumCulled=false;sc.add(bm)
  const rt=new THREE.WebGLRenderTarget(S,S,{colorSpace:THREE.NoColorSpace}),buf=new Uint8Array(S*S*4),cnt=new Uint32Array(id),cy=f.A[1].y-4,H=20;let shots=0
  for(const el of[-25,5,35,75])for(let a=0;a<360;a+=el>60?90:30){const e=el*Math.PI/180,t=a*Math.PI/180,cam=new THREE.OrthographicCamera(-H,H,H,-H,1,900);cam.position.set(300*Math.cos(e)*Math.sin(t),cy+300*Math.sin(e),300*Math.cos(e)*Math.cos(t));cam.lookAt(0,cy,0);R.setRenderTarget(rt);R.render(sc,cam);R.readRenderTargetPixels(rt,0,0,S,S,buf);shots++;for(let i=0;i<buf.length;i+=4){const v=buf[i]|buf[i+1]<<8|buf[i+2]<<16;if(v&&v<id)cnt[v]++}}
  R.setRenderTarget(null);rt.dispose();const min=o.min??6;let keep=0;for(const[q,s,n]of geos){const I=q.geometry.index.array,o2=[];for(let t=0;t<n;t++)if(cnt[s+t]>=min)o2.push(I[t*3],I[t*3+1],I[t*3+2]);keep+=o2.length/3;q.geometry.setIndex(o2)}f.log.wigKeep=keep;return keep}

