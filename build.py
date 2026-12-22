# Builds the one-file game: python3 build.py
import base64,glob
b=lambda f:base64.b64encode(open('fonts/'+f,'rb').read()).decode()
t=open('src/index.tpl.html').read()
main='\n'.join(open(f).read() for f in sorted(glob.glob('src/*.js')) if '00_shared' not in f and '01_real' not in f)
for k,v in {'@@VT@@':b('vt.woff2'),'@@VX@@':b('vx.woff2'),'@@PS@@':b('ps.woff2'),'@@BG@@':b('bg.woff2'),'@@BO@@':b('bo.woff2'),'@@SHARED@@':open('src/00_shared.js').read()+open('src/01_real.js').read(),'@@MAIN@@':main,'@@PACK@@':open('assets/pack.json').read()}.items(): t=t.replace(k,v)
assert '</script' not in main.lower()
open('index.html','w').write(t); print(len(t)//1024,'KB')
