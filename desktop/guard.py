# guard.py имя файл.js pre.js : копия приложения под присмотром, предел 2000 МБ и 75 с
import subprocess as sp,sys,os,time,re,json,base64,shutil
name,js,pre=sys.argv[1:4]; T=os.environ.get('TMPDIR','/tmp').rstrip('/'); app=T+'/mini-you-test.app'; out=f'{T}/mt-{name}.jpg'
D=os.path.dirname(os.path.abspath(__file__))
for f in (out,out+'.txt'):
    if os.path.exists(f): os.remove(f)
shutil.rmtree(app,ignore_errors=True); sp.run(['cp','-cR',D+'/build/mini-you.app',app],check=True)
sp.run(['plutil','-replace','CFBundleIdentifier','-string','local.mini-ty.test',app+'/Contents/Info.plist']); sp.run(['codesign','--force','--sign','-',app],stderr=sp.DEVNULL)
kits=lambda:set(sp.run(['pgrep','-f','com.apple.WebKit'],capture_output=True,text=True).stdout.split())
old=kits(); p=sp.Popen([app+'/Contents/MacOS/mini-ty'],env={**os.environ,'MINIYOU_CHECK':out,'MINIYOU_JS':open(js).read(),'MINIYOU_PRE':open(pre).read()},stdout=sp.DEVNULL,stderr=sp.DEVNULL)
t0=time.time(); log=[]; why='готово'
def mem(q):
    m=re.search(r'Footprint: ([\d.]+) ([KMG])B',sp.run(['footprint','-p',q],capture_output=True,text=True).stdout)
    return float(m[1])*{'K':1/1024,'M':1,'G':1024}[m[2]] if m else 0
while True:
    time.sleep(.6); ps=[str(p.pid)]+sorted(kits()-old); tot=sum(map(mem,ps)); log.append((round(time.time()-t0),round(tot)))
    if tot>2000: why='СТОП: память'; break
    if os.path.exists(out): break
    if p.poll() is not None: why='вышло само'; break
    if time.time()-t0>75: why='СТОП: время'; break
if why=='готово': time.sleep(2)
p.kill(); time.sleep(1)
for q in kits()-old: sp.run(['kill',q])
print(why,'память МБ по секундам:',log)
if os.path.exists(out+'.txt'):
    s=open(out+'.txt').read(); 
    for i,m in enumerate(re.findall(r'data:image/jpeg;base64,([A-Za-z0-9+/=]+)',s)):
        open(f'{os.path.dirname(os.path.abspath(js))}/{name}{i}.jpg','wb').write(base64.b64decode(m))
    print(re.sub(r'data:image/jpeg;base64,[A-Za-z0-9+/=]+','<кадр>',s)[:int(os.environ.get('LIM','1800'))])
shutil.rmtree(app,ignore_errors=True)
