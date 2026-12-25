#!/bin/zsh
# Замер собранного приложения: measure.sh <имя> [скрипт до загрузки]. Проходит экран выбора и главную комнату,
# печатает кадры в секунду и память процессов игры. Прогресс игры не трогает: localStorage возвращается как был.
cd "$(dirname "$0")"
OUT=${TMPDIR:-/tmp}/mini-ty-$1; rm -f $OUT.jpg $OUT.jpg.txt
export MINIYOU_CHECK=$OUT.jpg MINIYOU_PRE="$2" MINIYOU_JS='
const wait=ms=>new Promise(r=>setTimeout(r,ms)), saved=JSON.stringify(localStorage);
const errs=[]; addEventListener("error",e=>errs.push(e.message)); addEventListener("unhandledrejection",e=>errs.push(String(e.reason)));
const fps=async()=>{let n=0,on=true;const k=()=>{n++;on&&requestAnimationFrame(k)};requestAnimationFrame(k);await wait(4000);on=false;return Math.round(n/4)};
const tap=el=>{for(const t of ["pointerdown","pointerup","click"]) el?.dispatchEvent(new (t=="click"?MouseEvent:PointerEvent)(t,{bubbles:true,clientX:innerWidth/2,clientY:innerHeight/2,isPrimary:true}))};
const mid=()=>document.elementFromPoint(innerWidth/2,innerHeight/2), cv=()=>[...document.querySelectorAll("canvas")].map(c=>c.width+"x"+c.height).join();
for(let i=0;i<3;i++){tap(mid());await wait(1000)}
await wait(3500); window.__reset?.(); const a={"экран":document.body.innerText.slice(0,60),fps:await fps(),"холсты":cv(),"кадр":window.__m?.()};
const inp=document.querySelector("input.ps-input"); let b=null;
if(inp && !window.__stay){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(inp,"тест");inp.dispatchEvent(new Event("input",{bubbles:true}));await wait(500);
 tap([...document.querySelectorAll("button")].find(x=>/Done|Готово/.test(x.innerText)));await wait(7000);window.__reset?.();b={"экран":document.body.innerText.slice(0,60),fps:await fps(),"холсты":cv(),"кадр":window.__m?.()};await wait(3000)}
window.webkit?.messageHandlers; localStorage.clear(); for(const [k,v] of Object.entries(JSON.parse(saved))) localStorage.setItem(k,v);
return JSON.stringify({a,b,errs},null,1)'
# копия со своим идентификатором: данные игры хозяйки и её открытое приложение не затрагиваются
T=${TMPDIR:-/tmp}/mini-you-test.app; rm -rf $T; cp -cR build/mini-you.app $T
plutil -replace CFBundleIdentifier -string local.mini-ty.test $T/Contents/Info.plist; codesign --force --sign - $T 2>/dev/null
OLD=$(pgrep -f "com.apple.WebKit" | sort)
$T/Contents/MacOS/mini-ty >/dev/null 2>&1 &
P=$!
for i in $(seq 55); do
  sleep 1; [ -f $OUT.jpg ] && break
  if (( i == 25 )); then
    for p in $P $(comm -13 <(echo $OLD) <(pgrep -f "com.apple.WebKit" | sort)); do
      echo "$1 ${i}с $(ps -o comm= -p $p | sed 's/.*\///') $(footprint -p $p 2>/dev/null | grep -m1 -oE 'Footprint: [0-9.]+ [KMG]B') cpu $(ps -o %cpu= -p $p)"
    done
  fi
done
sleep 5; kill $P 2>/dev/null
echo "$1 всего ${i}с"; cat $OUT.jpg.txt; echo; ls -l $OUT.jpg | awk '{print $5,$9}'
