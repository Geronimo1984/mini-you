// @ts-nocheck
// Герой по фото, шаг 2: лицо с фото → текстура головы героя (свет снят, волосы и борода учтены, живописные мазки),
// тон кожи и волос — на всё тело.
import * as THREE from 'three'
import { tri, depth, OVAL, SKIN } from './fit.js'
import { tintWig } from './wig.js'
import { blurred } from './core.js'
export const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),ss=(a,b,x)=>{const t=cl((x-a)/(b-a));return t*t*(3-2*t)}
// байт → линейный свет: таблица вместо степени на каждую точку
const LIN=Float64Array.from({length:256},(_,v)=>Math.pow(v/255,2.2)),L2=v=>LIN[v],SRGB=Float32Array.from({length:65537},(_,i)=>255*Math.pow(i/65536,1/2.2)),S2=v=>SRGB[v<=0?0:v>=1?65536:v*65536+.5|0]
export const px=c=>c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height)
const canv=(w,h,d)=>{const c=document.createElement('canvas');c.width=w;c.height=h;if(d)c.getContext('2d').putImageData(d,0,0);return c}
export const med=a=>Float64Array.from(a).sort()[a.length>>1]
export function patch(d,x,y,r){const o=[[],[],[]];for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){const X=cl(Math.round(x+i),0,d.width-1),Y=cl(Math.round(y+j),0,d.height-1),k=(Y*d.width+X)*4;for(let c=0;c<3;c++)o[c].push(d.data[k+c])}return o.map(med).map(L2)}
function lsq(X,y){const n=X[0].length,A=Array.from({length:n},()=>new Float64Array(n+1));X.forEach((r,i)=>{for(let a=0;a<n;a++){for(let b=0;b<n;b++)A[a][b]+=r[a]*r[b];A[a][n]+=r[a]*y[i]}});for(let a=0;a<n;a++){A[a][a]+=1e-6;for(let b=0;b<n;b++)if(b!==a){const f=A[b][a]/A[a][a];for(let c=a;c<=n;c++)A[b][c]-=f*A[a][c]}}return A.map((r,i)=>r[n]/r[i])}
// живописное сглаживание (Кувахара): плоские мазки, края целы
export function kuwahara(im,r){const{width:w,height:h,data:s}=im,o=new ImageData(w,h),I=[0,1,2,3].map(()=>new Float64Array((w+1)*(h+1)));
  for(let y=0;y<h;y++){const a=[0,0,0,0];for(let x=0;x<w;x++){const k=(y*w+x)*4,l=.3*s[k]+.59*s[k+1]+.11*s[k+2];a[0]+=s[k];a[1]+=s[k+1];a[2]+=s[k+2];a[3]+=l*l;for(let c=0;c<4;c++)I[c][(y+1)*(w+1)+x+1]=I[c][y*(w+1)+x+1]+a[c]}}
  const[I0,I1,I2,I3]=I,W=w+1,O=o.data
  // четыре соседних квадрата: чем ровнее квадрат, тем больше его вес; по строке на вызов — короткие функции Safari
  // успевает разогнать, один длинный цикл — нет
  const row=y=>{for(let x=0;x<w;x++){let S=0,R=0,G=0,B=0
    for(let z=0;z<4;z++){const x0=cl(z&1?x:x-r,0,w-1),y0=cl(z&2?y:y-r,0,h-1),x1=cl((z&1?x:x-r)+r+1,x0+1,w),y1=cl((z&2?y:y-r)+r+1,y0+1,h),n=(x1-x0)*(y1-y0),a=y1*W+x1,b=y0*W+x1,c=y1*W+x0,d=y0*W+x0
      const m0=(I0[a]-I0[b]-I0[c]+I0[d])/n,m1=(I1[a]-I1[b]-I1[c]+I1[d])/n,m2=(I2[a]-I2[b]-I2[c]+I2[d])/n,l=.3*m0+.59*m1+.11*m2,v=Math.max(0,(I3[a]-I3[b]-I3[c]+I3[d])/n-l*l),g=1/(1+v*v*.02)
      S+=g;R+=g*m0;G+=g*m1;B+=g*m2}
    const k=(y*w+x)*4;O[k]=R/S;O[k+1]=G/S;O[k+2]=B/S;O[k+3]=s[k+3]}}
  for(let y=0;y<h;y++)row(y)
  return o}
// цвет точки в общий массив: циклы идут по миллионам точек, новые массивы на каждой забивали память
const T3=[0,0,0],lin3=(D,k)=>{T3[0]=LIN[D[k]];T3[1]=LIN[D[k+1]];T3[2]=LIN[D[k+2]];return T3}
export function paint(f,o={}){
  const{m,mesh,mi,W,A,L,ph,M,log}=f,PD=px(ph),w=ph.width,H=ph.height,{h,cy,S}=M.cam
  const mat=mesh.material.find(k=>/head/.test(k.name)),bod=mesh.material.find(k=>/body/.test(k.name)),opa=mesh.material.find(k=>/opacity/.test(k.name))
  const N=o.size??1024,Q=mesh.userData.wide??1,NW=N*Q,src=canv(NW,N);src.getContext('2d').drawImage(mat.map.image,0,0,NW,N);const TD=px(src),tdD=TD.data,pdD=PD.data
  // 1. вершина -> точка на фото: аффинно по 3D-точкам + местная поправка
  const X=A.map(a=>[a.x,a.y,a.z,1]),cx=lsq(X,L.map(p=>p.x*w)),cyy=lsq(X,L.map(p=>p.y*H)),dot=(c,r)=>c[0]*r[0]+c[1]*r[1]+c[2]*r[2]+c[3]*r[3]
  const rs=L.map((p,i)=>[p.x*w-dot(cx,X[i]),p.y*H-dot(cyy,X[i])])
  const toPh=(x,y,z)=>{let s=.02,a=0,b=0;for(let i=0;i<A.length;i++){const e=Math.exp(-((A[i].x-x)**2+(A[i].y-y)**2)/(2*.45*.45));s+=e;a+=e*rs[i][0];b+=e*rs[i][1]}const r=[x,y,z,1];return[dot(cx,r)+a/s,dot(cyy,r)+b/s]}
  // 2. свет на фото: яркость кожи как плоскость по лицу, делим на неё
  const sk=SKIN.map(i=>({x:A[i].x,y:A[i].y-A[1].y,c:patch(PD,L[i].x*w,L[i].y*H,Math.max(2,Math.round(w/200)))}))
  const base=[0,1,2].map(c=>med(sk.map(s=>s.c[c])));// точки под волосами, очками и в глубокой тени свет не описывают — отбрасываем; наклон сдерживаем
  const lb0=Math.log(.3*base[0]+.59*base[1]+.11*base[2]),good=sk.filter(s=>{const l=Math.log(.3*s.c[0]+.59*s.c[1]+.11*s.c[2]+1e-4)-lb0;return l>-1.15&&l<.8}),use=good.length>=8?good:sk;log.skinPts=good.length
  const reg=[[0,.4,0],[0,0,.4]];const pl=[0,1,2].map(c=>lsq([...use.map(s=>[1,s.x/8,s.y/8]),...reg],[...use.map(s=>Math.log(s.c[c]/base[c]+1e-3)),0,0]))
  const light=(x,y,c)=>Math.exp((o.delight??.85)*cl(pl[c][0]+pl[c][1]*cl(x/8,-1,1)+pl[c][2]*cl((y-A[1].y)/8,-1,1),-.9,.9))
  // 2а. закрытая волосами или дальняя сторона берётся отражением с открытой
  const lmv=a=>.3*a[0]+.59*a[1]+.11*a[2],mid=A[1].x,cm=Math.hypot(cx[0],cyy[0]),PB=blurred(ph,cm*.4),pbD=PB.data
  const bl=(X,Y,x,y)=>{const k=(cl(Y|0,0,H-1)*w+cl(X|0,0,w-1))*4;return Math.log((.3*L2(pbD[k])/light(x,y,0)+.59*L2(pbD[k+1])/light(x,y,1)+.11*L2(pbD[k+2])/light(x,y,2))+2e-3)}
  const yaw=log.turn[0],far=-Math.sign(yaw)*ss(11,24,Math.abs(yaw)),eyes=[[33,133],[362,263]].map(([a,b])=>[(A[a].x+A[b].x)/2,(A[a].y+A[b].y)/2])
  const mirror=(x,y,X,Y,X2,Y2)=>{if(o.mirror===false)return 0;const dx=x-mid,me=bl(X,Y,x,y),occ=ss(.7,1.2,bl(X2,Y2,2*mid-x,y)-me)*(1-ss(-1.5,-1,me-lb0))*ss(.5,1.6,Math.abs(dx))*(y>A[2].y-1?1:.6);let e=0;for(const q of eyes)e=Math.max(e,Math.exp(-((x-q[0])**2+(y-q[1])**2)/2.2));return Math.max(occ,Math.abs(far)*ss(.6,3.6,dx*Math.sign(far))*(1-e))}
  // 2б. борода: подбородок и челюсть заметно не цвета щёк
  const chr=(a,b)=>{const p=lmv(a)+1e-3,q=lmv(b)+1e-3;return Math.hypot(a[0]/p-b[0]/q,a[1]/p-b[1]/q,a[2]/p-b[2]/q)},rad=Math.max(2,Math.round(cm*.25))
  const jw=[199,175,208,428,171,396,170,395,149,378].map(i=>patch(PD,L[i].x*w,L[i].y*H,rad)),jc=[0,1,2].map(c=>med(jw.map(q=>q[c]))),jl=Math.log(lmv(jc)/lmv(base)),jd=chr(jc,base)
  const beard=o.beard===false?0:Math.max(ss(.38,.62,jd),ss(.75,1.25,-jl));log.beard=[+beard.toFixed(2),+jd.toFixed(2),+jl.toFixed(2)]
  const jaw=(x,y)=>{const t=Math.abs(x-mid)/Math.abs(A[361].x-mid),lineY=A[164].y+(A[361].y+1.2-A[164].y)*cl(t);const n=.25*Math.sin(x*3.1+y*1.7)+.18*Math.sin(x*7.3-y*2.9),side=ss(.8,1,t)*1;return 1-ss(lineY+side-2.4+n,lineY+side+1.2+n,y)}
  // 3. цвет кожи: текстура героя -> кожа человека
  const uv=mesh.geometry.attributes.uv,Zb=depth(W,mi,mesh,h,cy,S),nr=mesh.geometry.attributes.normal,nm=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld),v=new THREE.Vector3()
  const oval=OVAL.map(i=>[A[i].x,A[i].y]);const c0=[(A[234].x+A[454].x)/2,(A[10].y+A[152].y)/2]
  const inside=(x,y)=>{let d=1e9,n=false;for(let i=0,j=oval.length-1;i<oval.length;j=i++){const[a,b]=oval[i],[e,g]=oval[j];if((b>y)!==(g>y)&&x<(e-a)*(y-b)/(g-b)+a)n=!n;const t=cl(((x-a)*(e-a)+(y-b)*(g-b))/((e-a)**2+(g-b)**2)),D=Math.hypot(x-a-t*(e-a),y-b-t*(g-b));if(D<d)d=D}return n?d:-d}
  const col=new Float32Array(NW*N*3),al=new Float32Array(NW*N),cov=new Uint8Array(NW*N),FX=new Float32Array(NW*N),FY=new Float32Array(NW*N),part=new Float32Array(NW*N),JW=new Float32Array(NW*N)
  const top=A[10].y
  for(let i=0;i<mi.length;i+=3){if(mesh.material[mi[i]]!==mat)continue
    const a=[0,1,2].map(k=>{const j=i+k,x=W[j*3],y=W[j*3+1],z=W[j*3+2];v.fromBufferAttribute(nr,j).applyMatrix3(nm).normalize();return{x,y,z,n:v.z,u:uv.getX(j)*NW,v:(1-uv.getY(j))*N,p:Math.abs(x)<13&&y>A[152].y-5&&y<A[10].y+5&&z>A[234].z-6?toPh(x,y,z):[0,0],q:Math.abs(x)<13&&y>A[152].y-5&&y<A[10].y+5&&z>A[234].z-6?toPh(2*mid-x,y,z):[0,0]}})
    tri(a[0].u,a[0].v,a[1].u,a[1].v,a[2].u,a[2].v,NW,N,(tx,ty,p,q,r)=>{const g=k=>p*a[0][k]+q*a[1][k]+r*a[2][k],x=g('x'),y=g('y'),z=g('z'),n=g('n'),k=ty*NW+tx
      if(beard&&Math.abs(x-mid)<9&&z>A[234].z-1.5)JW[k]=Math.max(JW[k],beard*jaw(x,y)*ss(A[152].y-2.4,A[152].y-.2,y)*ss(A[234].z-1.5,A[234].z+.5,z));cov[k]=1
      if(Q>1&&y>top+.6)part[k]=Math.max(part[k],(1-ss(.0,.12,Math.abs(x-.10*Math.sin(z*1.1)-.06*Math.sin(z*2.9+1))))*ss(-7,1,z)*ss(top+.6,top+1.6,y))
      const ix=cl(Math.round((x/h+1)/2*S),0,S-1),iy=cl(Math.round((1-(y-cy)/h)/2*S),0,S-1);if(z<Zb[iy*S+ix]-.7)return
      const d=inside(x,y),e=ss(.15,o.feather??1.5,d-(y>top-3?.9*ss(top-3,top,y):0))*ss(.12,.42,n);if(e<=al[k])return
      const X=p*a[0].p[0]+q*a[1].p[0]+r*a[2].p[0],Y=p*a[0].p[1]+q*a[1].p[1]+r*a[2].p[1];if(X<1||Y<1||X>w-2||Y>H-2)return
      const at=(xx,yy,c)=>L2(pdD[(yy*w+xx)*4+c]),smp=(X,Y,c)=>{const X0=X|0,Y0=Y|0,fx=X-X0,fy=Y-Y0;return at(X0,Y0,c)*(1-fx)*(1-fy)+at(X0+1,Y0,c)*fx*(1-fy)+at(X0,Y0+1,c)*(1-fx)*fy+at(X0+1,Y0+1,c)*fx*fy};al[k]=e;FX[k]=x;FY[k]=y
      const Xm=p*a[0].q[0]+q*a[1].q[0]+r*a[2].q[0],Ym=p*a[0].q[1]+q*a[1].q[1]+r*a[2].q[1],mw=Xm>1&&Ym>1&&Xm<w-2&&Ym<H-2?mirror(x,y,X,Y,Xm,Ym):0
      for(let c=0;c<3;c++)col[k*3+c]=smp(X,Y,c)/light(x,y,c)*(1-mw)+(mw?smp(Xm,Ym,c)/light(2*mid-x,y,c)*mw:0)})}
  // мягко выровнять крупные пятна света и цвета: сетка по лицу, вес — только кожа
  if(o.even!==0){const q=48,qx=q,cs=22/q,gx=k=>(FX[k]+11)/cs,gy=k=>(A[1].y+11-FY[k])/cs,g=new Float64Array(q*qx*4),mc=[[],[],[]];for(let k=0;k<NW*N;k+=5)if(al[k]>.8)for(let c=0;c<3;c++)mc[c].push(col[k*3+c]);const mm=mc.map(med),ml=.3*mm[0]+.59*mm[1]+.11*mm[2]
    for(let k=0;k<NW*N;k++){if(al[k]<.35)continue;const R=col[k*3],Gg=col[k*3+1],B=col[k*3+2],l=.3*R+.59*Gg+.11*B+1e-5;const lip=ss(1.12,1.3,(R/Gg)/(mm[0]/mm[1]));const wt=al[k]*(1-JW[k])*(1-lip)*ss(.25,.55,l/ml);const j=cl(gy(k)|0,0,q-1)*q+cl(gx(k)|0,0,q-1);g[j*4]+=wt*Math.log(R+1e-4);g[j*4+1]+=wt*Math.log(Gg+1e-4);g[j*4+2]+=wt*Math.log(B+1e-4);g[j*4+3]+=wt}
    const G2=new Float64Array(q*qx*3),sg=3.2;for(let y=0;y<q;y++)for(let x=0;x<qx;x++){let S=0,a=[0,0,0];for(let j=Math.max(0,y-9);j<Math.min(q,y+10);j++)for(let i=Math.max(0,x-9);i<Math.min(qx,x+10);i++){const e=Math.exp(-((i-x)**2+(j-y)**2)/(2*sg*sg)),t=(j*qx+i)*4;S+=e*g[t+3];for(let c=0;c<3;c++)a[c]+=e*g[t+c]}for(let c=0;c<3;c++)G2[(y*qx+x)*3+c]=S>1e-3?a[c]/S-Math.log(mm[c]):0}
    for(let k=0;k<NW*N;k++){if(!al[k])continue;const X=cl(gx(k)-.5,0,q-1.001),Y=cl(gy(k)-.5,0,q-1.001),x=X|0,y=Y|0,fx=X-x,fy=Y-y,jq=1-.8*JW[k],d=T3,g0=(y*qx+x)*3,g1=g0+qx*3;for(let c=0;c<3;c++)d[c]=jq*(G2[g0+c]*(1-fx)*(1-fy)+G2[g0+3+c]*fx*(1-fy)+G2[g1+c]*(1-fx)*fy+G2[g1+3+c]*fx*fy);const L0=.3*d[0]+.59*d[1]+.11*d[2];for(let c=0;c<3;c++)col[k*3+c]*=Math.exp(-(L0*(o.even??.6)+(d[c]-L0)*.9))}}
  // тон кожи героя: медиана под маской лица
  const st=[[],[],[]],pt=[[],[],[]];for(let k=0;k<NW*N;k+=7)if(al[k]>.9)for(let c=0;c<3;c++){st[c].push(L2(tdD[k*4+c]));pt[c].push(col[k*3+c])}
  const sT=st.map(med),sP0=pt.map(med),lm0=a=>.3*a[0]+.59*a[1]+.11*a[2]
  // баланс белого: тон кожи наполовину к нейтральному свету героя
  const wb=sP0.map((p,c)=>Math.pow((sT[c]/lm0(sT))/(p/lm0(sP0)),o.wb??.45)),sP=sP0.map((p,c)=>p*wb[c]);for(let k=0;k<NW*N;k++)if(al[k])for(let c=0;c<3;c++)col[k*3+c]*=wb[c]
  // экспозиция фото приводится к яркости героя наполовину: лицо не темнее и не светлее мира игры
  const lum=a=>.3*a[0]+.59*a[1]+.11*a[2],ex=Math.pow(lum(sT)/lum(sP),o.expo??.6),gain=sT.map((t,c)=>sP[c]*ex/t);log.gain=gain.map(g=>+g.toFixed(2));log.ex=+ex.toFixed(2)
  const ls=lum(sT),s0=sT[0]/ls,s1=sT[1]/ls,s2=sT[2]/ls,skinW=(r,g,b)=>{const l=.3*r+.59*g+.11*b+1e-4,x=r/l-s0,y=g/l-s1,z=b/l-s2,d=Math.sqrt(x*x+y*y+z*z);return(1-ss(.35,.75,d))*ss(.1,.35,l/ls)}
  // 4. волосы: цвет над лбом на фото
  const up=[L[10].x-L[152].x,L[10].y-L[152].y],hs=[.13,.17,.21].flatMap(t=>[-.12,0,.12].map(s=>patch(PD,(L[10].x+up[0]*t+s*.8)*w,(L[10].y+up[1]*t)*H,4)))
  const hP=[0,1,2].map(c=>med(hs.map(s=>s[c]))).map(x=>x*ex)
  const od=opa?px((()=>{const c=canv(opa.map.image.width,opa.map.image.height);c.getContext('2d').drawImage(opa.map.image,0,0);return c})()):null
  const ho=[[],[],[]];if(od)for(let k=0;k<od.data.length;k+=28)if(od.data[k+3]>200)for(let c=0;c<3;c++)ho[c].push(L2(od.data[k+c]));if(ho[0].length<50){ho.forEach(a=>a.length=0);for(let k=0;k<NW*N;k+=5){const t=[0,1,2].map(c=>L2(tdD[k*4+c]));if(lum(t)<.06&&cov[k]&&!al[k])t.forEach((v,c)=>ho[c].push(v))}if(!ho[0].length)ho.forEach(a=>a.push(.02))}const hT=ho.map(med),hl=cl(lum(hP)/lum(hT),.35,2.4),hg=hT.map((t,c)=>hl*Math.pow(cl(hP[c]/t/hl,.5,2),.35));log.hair=hg.map(g=>+g.toFixed(2))
  f.hairLin=hP.map(x=>x*(o.dark??1));if(f.wig)tintWig(f,o);const out=new ImageData(NW,N),outD=out.data
  const mixRow=y=>{for(let k=y*NW,e=k+NW;k<e;k++){const t=lin3(tdD,k*4),s=skinW(t[0],t[1],t[2]);const dark=(1-s)*(1-ss(.12,.3,lum(t)));for(let c=0;c<3;c++){let b=t[c]*(1+(gain[c]-1)*s)*(1+(hg[c]-1)*dark*(o.hair===false?0:1));if(dark>0)b*=1+((o.dark??1)-1)*dark;b=b*(1-part[k])+sP[c]*ex*(o.partTone??.24)*part[k];if(JW[k])b=b*(1-JW[k])+(jc[c]*.72+base[c]*lmv(jc)/lmv(base)*.28)*(1+(wb[c]-1)*.35)*ex*.92*(.72+.28*lum(t)/lum(sT))*JW[k];const a=al[k];b=b*(1-a)+col[k*3+c]*ex*a;outD[k*4+c]=S2(b)}outD[k*4+3]=255}}
  for(let y=0;y<N;y++)mixRow(y)
  // заполнить пустые места рядом с краем кусков — мазки не тянут чужой цвет через шов
  if(Q>1){let c0=cov;for(let it=0;it<14;it++){const c1=c0.slice();for(let y=1;y<N-1;y++)for(let x=1;x<NW-1;x++){const k=y*NW+x;if(c0[k])continue;let S=0,a=[0,0,0];for(const d of[-1,1,-NW,NW])if(c0[k+d]){S++;for(let c=0;c<3;c++)a[c]+=outD[(k+d)*4+c]}if(S){c1[k]=1;for(let c=0;c<3;c++)outD[k*4+c]=a[c]/S}}c0=c1}}
  let res=out;if(o.kuw){res=kuwahara(out,o.kuw);if(o.hairKuw!==undefined){const s2=(o.hairKuw?kuwahara(out,o.hairKuw):out).data,rD=res.data;for(let k=0;k<NW*N;k++){const t=lin3(tdD,k*4),hw=(1-al[k])*(1-ss(.12,.3,lum(t)))*(1-skinW(t[0],t[1],t[2]));for(let c=0;c<3;c++)rD[k*4+c]+=(s2[k*4+c]-rD[k*4+c])*hw}}}
  let cv=canv(NW,N,res);if(o.final){const c=canv(o.final*Q,o.final);const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(cv,0,0,o.final*Q,o.final);cv=c}
  if(o.contrast){const g=cv.getContext('2d',{willReadFrequently:true}),d=g.getImageData(0,0,cv.width,cv.height),D=d.data;for(let k=0;k<D.length;k++)if(k%4<3)D[k]=(D[k]-127.5)*o.contrast+127.5;g.putImageData(d,0,0)}
  const setMap=(mt,c)=>{const t=mt.map.clone();t.image=c;t.source=new THREE.Source(c);t.needsUpdate=true;mt.map=t;mt.needsUpdate=true}
  setMap(mat,cv)
  if(bod){const i=bod.map.image,c=canv(i.width,i.height);c.getContext('2d').drawImage(i,0,0);const d=px(c),dD=d.data;for(let k=0;k<dD.length;k+=4){const t=lin3(dD,k),s=skinW(t[0],t[1],t[2]);for(let c=0;c<3;c++)dD[k+c]=S2(t[c]*(1+(gain[c]-1)*s))}setMap(bod,canv(i.width,i.height,d))}
  if(od&&o.hair!==false){const oD=od.data;for(let k=0;k<oD.length;k+=4)for(let c=0;c<3;c++)oD[k+c]=S2(L2(oD[k+c])*hg[c]*(o.dark??1));setMap(opa,canv(od.width,od.height,od))}
  f.tex=cv;return f}

