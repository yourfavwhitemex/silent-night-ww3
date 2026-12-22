// ===== Pixel-art shaders (GLSL ES 3.00). Everything renders into one small buffer: light is stepped, textures are
// snapped to texels, and a final pass maps every pixel to a limited palette with an ordered 4x4 Bayer dither. =====
const GL_HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
layout(std140) uniform Frame { mat4 uVP; mat4 uSVP; mat4 uIVP; vec4 uCam; vec4 uSun; vec4 uSunC; vec4 uAmbT; vec4 uAmbB; vec4 uFog; vec4 uZen; vec4 uHor; vec4 uMoon; vec4 uMisc; vec4 uFlash; vec4 uWind; vec4 uPx; vec4 uPL[8]; vec4 uPC[8]; };
#define time uCam.w
#define dawn uMisc.x
#define WP 12288.
const float BAY[16]=float[16](.03125,.53125,.15625,.65625,.78125,.28125,.90625,.40625,.21875,.71875,.09375,.59375,.96875,.46875,.84375,.34375);
float sat(float x){return clamp(x,0.,1.);}
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec2 wrapN(vec2 v){return v-WP*floor(v/WP+.5);}
vec3 skyBase(vec3 d){ float y=d.y; vec3 c=mix(uHor.rgb,uZen.rgb,pow(sat(y*1.15+.02),.5)); c*=mix(1.,.72,sat(-y*4.)); float m=max(dot(d,uMoon.xyz),0.); c+=uMoon.w*vec3(.30,.38,.62)*(pow(m,6.)*.10+pow(m,60.)*.20);
 vec2 sd=normalize(vec2(.86,.5)); float s=sat(dot(normalize(d.xz+1e-4),sd)); c+=dawn*vec3(1.15,.40,.16)*pow(s,3.)*exp(-abs(y)*5.)*.42; c+=uFlash.w*vec3(1.,.42,.16)*pow(sat(dot(d,uFlash.xyz)),9.)*.32; return c; }
vec3 fogged(vec3 c, vec3 P){ vec3 v=P-uCam.xyz; float d=length(v); vec3 r=v/max(d,1e-3); float b=uFog.y, ry=abs(r.y)<1e-3?1e-3:r.y; float a=uFog.x*exp(-max(uCam.y,0.)*b)*(1.-exp(-min(d*ry*b,60.)))/(ry*b); float b2=.034; float a2=uFog.z*exp(-max(uCam.y-4.,0.)*b2)*(1.-exp(clamp(-d*ry*b2,-60.,40.)))/(ry*b2); float f=1.-exp(-max(a+a2,0.)); vec3 fc=skyBase(normalize(vec3(r.x,max(r.y,0.)*.6+.015,r.z)))*1.02; return mix(c,fc,sat(f)); }
// texel size in metres for a surface at distance d: one or two screen pixels, in powers of two so texels lock together
float texel(float d,float lo){ return exp2(ceil(log2(max(d*uPx.x*1.15,lo)))); }
`;
const GL_FRAG = `
#ifdef RIG
float bay(){ return .46; }
#else
float bay(){ ivec2 i=ivec2(gl_FragCoord.xy)&3; return BAY[i.y*4+i.x]; }
#endif
float stepB(float v,float n){ return floor(v*n+bay()*.92)/n; }
`;
const GL_CLOUDF = `
float cnz(vec2 p){return textureLod(uNoise,p,0.).r;}
float cbase(vec2 p){ vec2 u=p/WP*4.+uWind.xz*time*.0000085; return cnz(u)*.60+cnz(u*3.+.3)*.27; }
float cdens(vec3 p){ float hh=(p.y-uCl.x)/(uCl.y-uCl.x); if(hh<0.||hh>1.)return 0.; vec2 u=p.xz/WP*4.+uWind.xz*time*.0000085; float n=cnz(u)*.60+cnz(u*3.+.3)*.27+cnz(u*11.+vec2(p.y*.0011,p.y*.0007))*.13; return sat((n-uCl.z-hh*hh*.17-(1.-smoothstep(0.,.14,hh))*.10)*9.); }
float cloudSh(vec3 P){ vec2 q=P.xz+uSun.xz/max(uSun.y,.2)*(uCl.x+60.-P.y); return mix(1.,.55,sat((cbase(q)+.065-uCl.z)*8.)); }
`;
const GL_LIT = GL_FRAG + `
uniform sampler2D uNoise; uniform sampler2DShadow uShadow; uniform sampler2D uGlow; uniform vec4 uCl;
` + GL_CLOUDF + `
float shadowAt(vec3 P, vec3 N){ vec4 s=uSVP*vec4(P+N*.25,1.); vec3 p=s.xyz*.5+.5; vec2 e=abs(p.xy-.5)*2.; if(max(e.x,e.y)>.97||p.z>1.)return 1.; p.z-=.0009; return step(.5,texture(uShadow,p)); }
vec4 glowAt(vec2 p){ return texture(uGlow,p/WP+.5)*mix(1.,.45,dawn); }
vec3 envStep(vec3 r,float ro){ float y=stepB(sat(r.y*.5+.5),5.); vec3 c=mix(uHor.rgb*.8,uZen.rgb*1.6+uHor.rgb*.5,y); float m=max(dot(r,uMoon.xyz),0.); c+=step(mix(.985,.80,ro),m)*uMoon.w*vec3(.9,1.,1.25)*mix(1.4,.25,ro); return c; }
vec3 lit(vec3 P,vec3 N,vec3 V,vec3 al,float ro,float me,float ao,float sh){
 vec3 L=uSun.xyz,H=normalize(L+V); float nl=sat(dot(N,L))*sh; nl=stepB(nl,4.); float up=stepB(N.y*.5+.5,3.); vec3 am=mix(uAmbB.rgb,uAmbT.rgb,up); vec3 df=al*(1.-me*.75);
 vec3 c=df*(nl*uSunC.rgb*.98+am*ao); float nh=sat(dot(N,H)); float sp=step(mix(.988,.86,ro),nh)*step(.05,nl)*(1.-ro); vec3 F=mix(vec3(.5),al*1.6,me); c+=F*sp*uSunC.rgb*1.5; c+=mix(vec3(.05),al,me)*envStep(reflect(-V,N),ro)*(1.-ro*.8)*ao*(.35+me*1.3);
 c+=df*uFlash.w*vec3(1.,.55,.25)*.16*step(.35,dot(N,uFlash.xyz)*.6+.4+bay()*.3);
 for(int i=0;i<8;i++){ if(uPC[i].w<=0.)continue; vec3 q=uPL[i].xyz-P; float d2=dot(q,q),R=uPL[i].w; float f=sat(1.-d2/(R*R)); if(f<=0.)continue; vec3 l=q*inversesqrt(d2+1e-4); float n=sat(dot(N,l)*.8+.2)*f*f/(1.+d2*uPC[i].w); n=stepB(sat(n*1.4),5.)/1.4; c+=(df+me*al)*n*uPC[i].rgb; }
 return c; }
`;
const GL_OUT = `out vec4 o;
void put(vec3 c){ float s=c.r+c.g+c.b; if(!(s<1e6))c=vec3(.02); o=vec4(clamp(c,vec3(0.),vec3(30.)),1.); }
`;
const SHN_DEF = n => `#define SHN ${n.toFixed(1)}\n`;

// --- objects: instanced, single model, or skinned
const VS_OBJ = `
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC; layout(location=3) in vec4 aM;
#ifdef INST
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;
#else
uniform mat4 uM; uniform vec4 uX;
#endif
#ifdef SKIN
layout(location=7) in uvec4 aB; layout(location=8) in vec4 aW; uniform mat4 uB[15];
#endif
uniform sampler2D uGlow;
out vec3 vP; out vec3 vN; out vec4 vC; out vec4 vM; out vec3 vL; out vec3 vNL; flat out vec3 vS; flat out vec4 vI; flat out int vId;
void main(){ vId=int(aM.z*255.+.5); vec3 p=aP,n=aN.xyz; vS=vec3(1.);
#ifdef SKIN
 mat4 b=uB[aB.x]*aW.x+uB[aB.y]*aW.y+uB[aB.z]*aW.z+uB[aB.w]*aW.w; p=(b*vec4(p,1.)).xyz; n=mat3(b)*n;
#endif
#ifdef INST
 vec3 ip=iA.xyz; ip.xz=uCam.xz+wrapN(ip.xz-uCam.xz);
 vS=iB.xyz; vec3 q=p*iB.xyz; vL=q; vNL=n; n/=iB.xyz; float cp=cos(iC.w),sp=sin(iC.w); q=vec3(q.x,q.y*cp-q.z*sp,q.y*sp+q.z*cp); n=vec3(n.x,n.y*cp-n.z*sp,n.y*sp+n.z*cp); float c=cos(iA.w),s=sin(iA.w);
 #ifdef SWAY
 float w=max(aP.y-1.,0.); float ft=floor(time*7.)/7.; q.xz+=(uWind.xz*.004+vec2(sin(ft*1.7+iA.x),cos(ft*1.4+iA.z))*.012*(1.+uFog.w*3.))*w*w*.35;
 #endif
 q=vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c)+ip; n=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); vI=vec4(iB.w,0.,iC.z,iC.x); vec4 g=textureLod(uGlow,iA.xz/WP+.5,0.); vI.y=max(g.r,iC.y); vP=q;
#else
 vL=aP; vNL=aN.xyz; vP=(uM*vec4(p,1.)).xyz; n=mat3(uM)*n; vI=uX;
#endif
 vN=n; vC=aC; vM=aM;
#ifdef SHADOW
 gl_Position=uSVP*vec4(vP,1.);
#else
 gl_Position=uVP*vec4(vP,1.);
#endif
}`;
const FS_SHADOW = `void main(){}`;
const FS_OBJ_PRE = `uniform vec2 uXg;\n`;
const FS_OBJ = GL_LIT + GL_OUT + `
in vec3 vP; in vec3 vN; in vec4 vC; in vec4 vM; in vec3 vL; in vec3 vNL; flat in vec3 vS; flat in vec4 vI; flat in int vId; uniform vec4 uRigL;
vec3 pal(float t){ t=fract(t)*8.; vec3 a[8]=vec3[8](vec3(.64,.50,.32),vec3(.52,.27,.19),vec3(.40,.44,.52),vec3(.68,.61,.48),vec3(.35,.22,.19),vec3(.56,.40,.28),vec3(.30,.40,.42),vec3(.62,.38,.28)); return a[int(t)]; }
float nzt(vec2 p){ return textureLod(uNoise,p,0.).r; }
void main(){ int id=vId; vec3 V=normalize(uCam.xyz-vP); float dist=length(uCam.xyz-vP);
#ifdef SKIN
 if(dist<.36)discard;
#endif
 vec3 N=normalize(vN); if(dot(N,V)<-.12)N=-N; vec3 al=pow(clamp(vC.rgb,0.,1.),vec3(2.2)); float ro=sat(vM.x),me=sat(vM.y),ao=sat(vM.w); vec3 em=vec3(0.); float seed=vI.x,glow=vI.y; vec3 an=abs(normalize(vNL)); float up=N.y; float ts=texel(dist,.03); vec3 Lq=(floor(vL/ts)+.5)*ts; vec2 wuv=an.y>.6?Lq.xz:(an.x>an.z?Lq.zy:Lq.xy); if(an.y>.6)
#ifdef INST
 wuv=(floor(vP.xz/ts)+.5)*ts;
#else
 wuv=Lq.xz;
#endif
 float px=dist*uPx.x; vec4 nz=textureLod(uNoise,wuv*.06,clamp(log2(px*15.),0.,5.)); float nf=nzt(wuv*.43); vec3 snow=mix(vec3(.62,.70,.88),vec3(.86,.92,1.),step(.5,nz.r+nf*.3-.15));
 if(id==1){ vec3 tint=pal(vI.z); al*=mix(vec3(1.),tint*1.9,.7); al*=nz.r>.56?1.12:nz.r<.40?.78:1.; if(an.y<.4){ float W=an.x>an.z?vS.z:vS.x; if(W<3.)W=30.; float u=(an.x>an.z?vL.z:vL.x); float n=max(1.,floor(W/2.9)); float lod=max(1.,exp2(ceil(log2(px/1.7)))); float cu=u/W*n+n*.5, fl=vL.y/3.05; vec2 cell=floor(vec2(cu,fl)/lod)*lod; vec2 f=fract(vec2(cu,fl)); float tw=max(px,.12); f=(floor(f*vec2(W/n,3.05)/tw)+.5)*tw/vec2(W/n,3.05);
   float w=step(.24,f.x)*step(f.x,.76)*step(.22,f.y)*step(f.y,.80); float w2=step(.17,f.x)*step(f.x,.83)*step(.14,f.y)*step(f.y,.88)-w; if(lod>1.){ vec2 g=fract(vec2(cu,fl)/lod); w=step(.3,g.x)*step(g.x,.8)*step(.25,g.y)*step(g.y,.75); w2=0.; } if(fl<0.){w=0.;w2=0.;}
   float h=h21(cell+floor(seed*911.)+(an.x>an.z?37.:0.)+(vNL.x+vNL.z>0.?11.:0.)); float bk=nzt(vP.xz*.00035+vec2(floor(time*2.)*.0008,0.)); float power=mix(1.,step(.47,bk),uMisc.w); float frac=mix(.30*power,.88,sat(glow*1.4)); frac=mix(frac,.40,dawn*.3); float on=step(h,frac); float h2=h21(cell+3.1+seed); vec3 wc=h2>.7?vec3(1.,.86,.48):h2>.25?vec3(1.,.62,.20):vec3(1.,.42,.12);
   float mull=max(step(abs(f.x-.5),max(tw/(W/n)*.5,.03)),step(abs(f.y-.54),max(tw/3.05*.5,.03)))*step(px,.3); vec3 wcol=wc*(f.y>.55?1.1:.8)*(1.-.6*mull);
   if(glow>.35&&dist<150.&&h21(cell+seed*57.)<.38){ vec2 q=(f-vec2(.42+.16*h21(cell+7.),.22))*vec2(2.9,3.05); q.x+=.06*sign(sin(floor(time*5.)/5.*2.+h*40.)); float hd=length(q-vec2(0.,.78))-.24, bd=max(length((q-vec2(0.,.08))*vec2(1.,.62))-.36,-q.y); if(min(hd,bd)<0.)wcol*=.05; }
   al=mix(al,vec3(.66,.60,.50)*(f.y>.8?1.15:.8),w2); al=mix(al,vec3(.012,.018,.040)+.03*step(.9,fract((f.x+f.y)*2.2))*vec3(.6,.8,1.3),w); em+=wcol*on*w*(2.1+.8*glow)*mix(1.,.6,dawn); if(f.y>.14&&f.y<.20&&f.x>.17&&f.x<.83&&lod<2.)al=snow; }
   float brick=step(.86,fract(wuv.y*2.5))*step(px,.13); al*=1.-.18*brick; if(vL.y+nz.b*1.6-.8<.45)al=snow; }
 else if(id==2){ float row=fract(wuv.y*2.2+(nf-.5)*.2); vec3 tl=al*(row<.3?.62:row>.85?1.25:.95)*(.8+.4*step(.5,nf)); float s=nz.g*.5+nz.r*.6+up*.18-.12*glow; al=s>.485+.05*(nf-.5)?snow:tl; ro=.9; }
 else if(id==3){ float ph=floor(vL.x*3.)+floor(vL.y*5.)+seed*50.; float tw=step(.35,fract(time*.7+h11(ph)))*.7+.3; em+=al*step(.10,glow)*tw*3.2; al*=.35; }
 else if(id==4){ em+=al*vC.a*4.5*(vI.w>0.?vI.w:1.); }
 else if(id==6){ float b=step(.55,fract(time*.62+seed*7.)); em+=al*(.2+b*5.); }
 else if(id==7){ al=snow; ro=.9; }
 else if(id==8){ al=mix(al,pal(vI.z)*vec3(1.05,.95,.95),.85); if(up>.55&&nz.r>.45)al=snow; }
 else if(id==9){ if(uRigL.a>.5&&al.r>al.g*6.)al*=uRigL.rgb; if(al.r<al.g*6.)al=al*1.45+.006; float f=nzt(wuv*vec2(1.7,.7)*2.1); al*=f>.60?1.22:f<.40?.74:1.; float rim=1.-sat(dot(N,V)); em+=al*step(.72,rim+bay()*.12)*(uAmbT.rgb*1.7+uSunC.rgb*.30); ro=.95; }
 else if(id==10){ em+=al*vec3(.09,.03,.02); }
 else if(id==11){ em+=vec3(1.,.74,.36)*(.6+.6*glow); al*=.5; }
 else if(id==12){ float s=nz.r*.55+nzt(Lq.xz*.31+Lq.y*.17+seed)*.45+up*.42-.10+vM.w*.10; float g=nzt(Lq.xz*.9+Lq.y*.6); vec3 gr=al*(g>.56?1.5:g<.42?.55:.95)*(.7+.6*seed); al=s>.60?snow:gr; ao*=.55+.45*step(.62,vM.w+bay()*.3); ro=.95; em+=vec3(1.,.62,.20)*step(.10,glow)*step(.985,h21(floor(vP.xy*2.)+floor(vP.z*2.)))*1.6*step(dist,350.); }
 else if(id==14){ float p=fract(time*1.9+seed); float b=(vC.r>vC.b)?step(p,.28)+step(.36,p)*step(p,.5):step(.5,p)*step(p,.76)+step(.82,p); em+=al*b*7.; }
 else if(id==15){ vec2 br=wuv*vec2(1.3,2.6); br.x+=step(1.,mod(br.y,2.))*.5; vec2 f=fract(br); float mo=max(step(f.x,.10),step(f.y,.16))*step(px,.22); al*=(nf>.58?1.18:nf<.42?.80:1.)*(1.-mo*.34); if(up>.6&&nz.g>.36)al=snow; if(an.y<.5&&vL.y>=0.&&vL.y+nz.b*1.4-.7<.4)al=snow; }
 else if(id==17){ em+=al*(.05+.8*vI.w+step(.08,glow)*2.6)*vec3(1.,.80,.50); al*=.4; }
 else if(id==18){ float g=nzt(vec2(wuv.x*.35,wuv.y*3.3)); al*=g>.56?1.2:g<.44?.68:.92; if(up>.7&&dist>14.)al=snow; }
 else if(id==19){ float f=nzt(floor(vP.xy*2.)*.1-vec2(0.,floor(time*8.)*.06)); em+=(f>.55?vec3(1.,.72,.20):vec3(1.,.30,.05))*2.4*step(.4,f); }
 else if(id==20){ al=mix(al,uRigL.rgb,uRigL.a); float g=nzt(wuv*vec2(2.,.5)*1.4); al*=g>.6?1.25:g<.42?.72:1.; ro=.30; }
 else { al*=nf>.62?1.12:nf<.38?.86:1.; }
 float sh=shadowAt(vP,N);
#ifdef INST
 sh*=cloudSh(vP); vec4 g=glowAt(vP.xz); float low=stepB(exp(-max(vL.y,0.)*.09),5.); float hAO=mix(.55,1.,stepB(sat(vL.y*.09+.25),3.)); em+=al*(vec3(1.,.50,.14)*g.r*low*.50+vec3(1.,.28,.07)*g.g*low*(.8+.3*sign(sin(time*9.+seed*9.)))*1.1); ao*=hAO;
#else
 em+=al*(vec3(1.,.66,.36)*uXg.y*(.75+.25*sat(-N.y))+uAmbT.rgb*.35);
#endif
 vec3 c=lit(vP,N,V,al,ro,me,ao,sh)+em; put(fogged(c,vP)); }`;

// --- the world pass: marches one ray per pixel through a tiling height field, then paints land, sea, ice or sky
const VS_SKY = `layout(location=0) in vec3 aP; out vec2 vU; void main(){ vU=aP.xy; gl_Position=vec4(aP.xy,1.,1.); }`;
const FS_WORLD = `#define STEPS NSTEP\n` + GL_LIT + GL_OUT + `
in vec2 vU; uniform highp sampler2D uHeight; uniform highp sampler2D uHMax; uniform sampler2D uNrm; uniform sampler2D uGround;
float hAt(vec2 p){ return textureLod(uHeight,(p+6144.)/WP,0.).r; }
float hMax(vec2 p,int l){ int n=128>>l; ivec2 i=ivec2(floor((p+6138.)/WP*float(n))); i=(i%n+n)%n; return texelFetch(uHMax,i,l).r; }
float nzl(vec2 p,float l){ return textureLod(uNoise,p,l).r; }
void writeDepth(vec3 P){ vec4 q=uVP*vec4(P,1.); gl_FragDepth=clamp(q.z/q.w*.5+.5,0.,1.); }
vec3 iceCol(vec2 q,float lod,out float dr){ vec4 a=textureLod(uNoise,q*.011,lod); float ck=abs(nzl(q*.0065,lod*.5)-.5),ck2=abs(textureLod(uNoise,q*.021+3.3,lod*.5).g-.5); dr=step(.60,a.r+.08); float b=nzl(q*.05,lod); vec3 c=b>.56?vec3(.16,.42,.50):b>.44?vec3(.09,.30,.40):vec3(.05,.20,.32); if(ck<.007||ck2<.006)c=vec3(.50,.74,.80); if(dr>.5)c=vec3(.70,.80,.95); return c; }
vec3 skyCol(vec3 d){ bool sun=false; vec3 c=skyBase(d); float y=d.y,night=1.-dawn; if(y>-.05){ // stars sit on a pixel-sized grid
  vec3 a=abs(d); vec2 uv=a.x>a.y&&a.x>a.z?d.yz/a.x:a.y>a.z?d.xz/a.y:d.xy/a.z; float G=1./(uPx.x*3.2); vec2 i=floor(uv*G); float s=h21(i+floor(dot(sign(d),vec3(3.,7.,11.)))); vec2 f=fract(uv*G); float tw=step(.22,fract(time*(.35+s*3.)+s*90.)); float big=step(.9988,s); float on=step(.9925,s)*step(f.x,.36)*step(f.y,.36)*tw+big*step(abs(f.x-.18),.52)*step(f.y,.36)*.45; float band=nzl(d.xz*.7+d.y*.4,1.)*smoothstep(.45,.0,abs(dot(d,normalize(vec3(.7,.35,.6))))); c+=(on*vec3(.85,.93,1.2)*1.5+band*vec3(.05,.04,.11)*.7)*step(.02,y)*night*(1.-uFog.w);
  float au=uMisc.y*night; if(au>0.&&d.z<.45){ vec3 ac=vec3(0.); for(int k=0;k<8;k++){ float hh=.9+float(k)*.19; vec2 p=d.xz/(y+.22)*hh; float r=nzl(vec2(p.x*.055+time*.0011,p.y*.02+time*.0006),0.); float cur=smoothstep(.05,.0,abs(r-.5)); float ray=.4+.9*nzl(vec2(floor(p.x*46.)/46.*.9+floor(time*3.)*.0033,.3),0.); ac+=cur*ray*mix(vec3(.05,1.,.55),vec3(.60,.18,1.),float(k)/7.)*exp(-float(k)*.22); } c+=ac*.20*au*smoothstep(.02,.22,y)*smoothstep(.45,-.25,d.z); } }
 float mu=dot(d,uMoon.xyz),ang=acos(clamp(mu,-1.,1.)),R=.098; if(ang<R*1.02&&uMoon.w>0.){ vec3 X=normalize(cross(vec3(0.,1.,0.),uMoon.xyz)),Y=cross(uMoon.xyz,X); vec2 m=vec2(dot(d,X),dot(d,Y))/R; float g=max(uPx.x/R*1.3,.02); m=(floor(m/g)+.5)*g; float r=length(m); if(r<1.){ float cr=nzl(m*.13+.4,0.)*.6+nzl(m*.37+.2,0.)*.4; vec3 mc=cr>.60?vec3(.50,.55,.72):cr>.52?vec3(.72,.74,.80):vec3(1.,.96,.82); if(r+dot(m,vec2(-.35,.3))*.3>.93)mc*=.72; c=mix(c,mc*1.25,uMoon.w); } }
 if(dawn>.35){ float sa=acos(clamp(dot(d,uSun.xyz),-1.,1.)); float k=(dawn-.35)/.65; c+=k*(sa<.125?vec3(.55,.24,.05):sa<.19?vec3(.26,.10,.03):sa<.29?vec3(.10,.035,.015):vec3(0.)); sun=sa<.085; }
 if(y>.02){ vec2 p=uCam.xz+d.xz/y*(3400.-uCam.y); float n=nzl(p*.000035+uWind.xz*time*.000002,0.)*.6+nzl(vec2(p.x*.00005,p.y*.00021)+.4,0.)*.4; float k=stepB(sat((n-.50+uFog.w*.12)*6.),3.)*smoothstep(.02,.16,y)*.5; c=mix(c,mix(uHor.rgb*1.5+vec3(.02,.03,.06),vec3(1.3,.62,.42),dawn*.8),k*(sun?.35:1.)); }
 if(sun)c=mix(vec3(9.,7.6,3.4),c,.12); return c; }
void main(){ vec4 h4=uIVP*vec4(vU,1.,1.); vec3 rd=normalize(h4.xyz/h4.w-uCam.xyz),ro=uCam.xyz; float hl=max(length(rd.xz),.02); float t=uPx.w,tmax=9200.,hit=-1.; float tw=rd.y<0.?-ro.y/rd.y:1e9; tmax=min(tmax,tw); if(rd.y>0.)tmax=min(tmax,max(0.,(1250.-ro.y)/rd.y)); int l=3; float pt=t;
 for(int i=0;i<STEPS;i++){ if(t>tmax)break; vec3 p=ro+rd*t; if(l>=0){ float m=hMax(p.xz,l); if(p.y>m){ float cs=96.*exp2(float(l)); float st=cs/hl; if(rd.y<0.)st=min(st,(p.y-m)/-rd.y+.4); pt=t; t+=st; l=min(l+1,5); } else l--; continue; }
  float d=p.y-hAt(p.xz); if(d<t*.0007+.02){ hit=t; break; } pt=t; t+=max(d*.62,t*.0016+.10); if(d>70.)l=0; }
 if(hit<0.&&t<=tmax&&l<0)hit=t;
 if(hit>0.){ float a=pt,b=hit; for(int i=0;i<5;i++){ float m=(a+b)*.5; vec3 p=ro+rd*m; if(p.y<hAt(p.xz))b=m; else a=m; } t=b; } else t=tw;
 if(hit<0.&&(tw>9200.||tw<0.)){ gl_FragDepth=1.; put(skyCol(rd)); return; }
 vec3 P=ro+rd*t; writeDepth(P); vec3 V=-rd; float ts=texel(t,.12); vec2 q=(floor(P.xz/ts)+.5)*ts; float lod=clamp(log2(ts*2.),0.,6.); vec4 gl=glowAt(q); float fl=.85+.2*sign(sin(time*8.+floor(q.x*.05)));
 if(hit<0.){ // open sea, floes and frozen rivers
  vec2 w=uWind.xz*.004; float tq=floor(time*8.)/8.; float dpt=-hAt(q); vec4 a=textureLod(uNoise,q*.013+w*tq*.05+vec2(0.,tq*.008),lod*.6),b=textureLod(uNoise,q*.047-vec2(tq*.013,-tq*.006),lod*.6); float wv=a.g*.55+b.b*.45; float zz=wrapN(vec2(q.y,0.)).x+uCl.w*9000.; float land=step(zz+(nzl(q*.0012,0.)-.5)*700.,4020.); float floe=step(.505,nzl(q*.0043,0.)*.55+textureLod(uNoise,q*.017,lod*.5).g*.45)*step(zz,5100.); float dr; vec3 ic=iceCol(q,lod,dr);
  float k=dpt+(wv-.5)*7.; vec3 sea=k<1.6?vec3(.30,.66,.68):k<4.5?vec3(.13,.44,.54):k<9.?vec3(.06,.26,.42):k<17.?vec3(.030,.13,.30):vec3(.014,.055,.17); sea*=wv>.56?1.35:wv<.44?.72:1.; float ice=max(land,floe*.999); vec3 al=ice>.5?ic:sea; vec3 N=ice>.5?vec3(0.,1.,0.):normalize(vec3((a.g-.5)*.8,1.,(b.b-.5)*.8)); float sh=shadowAt(P,vec3(0.,1.,0.))*cloudSh(P); vec3 c=al*(stepB(sat(uSun.y+(N.x*uSun.x+N.z*uSun.z))*sh,4.)*uSunC.rgb*.9+uAmbT.rgb*1.05);
  float foam=(1.-ice)*step(k,.7+.6*sin(tq*1.6+q.x*.06)); float edge=(1.-land)*(1.-floe)*step(.485,nzl(q*.0043,0.)*.55+textureLod(uNoise,q*.017,lod*.5).g*.45)*step(zz,5100.); c=mix(c,(uSunC.rgb+uAmbT.rgb*2.)*.8,max(foam,edge*step(.5,wv))); vec3 R=reflect(rd,N); R.y=abs(R.y); float fr=.05+.8*pow(1.-sat(dot(N,V)),4.); fr=stepB(fr,5.); c=mix(c,skyBase(R)*1.1,fr*(1.-ice*.75)); float gm=pow(max(dot(R,uMoon.xyz),0.),mix(90.,30.,ice)); c+=step(.42,gm*(.5+wv))*uMoon.w*vec3(.75,.88,1.1)*(1.-ice*.7)*step(.47,wv); if(ice<.5&&step(.985,h21(floor(q/ts)+floor(time*3.)))>.5&&t<900.)c+=uSunC.rgb*.5; vec4 g2=glowAt(q-R.xz*150.); c+=(1.-ice*.7)*(vec3(1.,.5,.18)*g2.r+vec3(1.,.28,.08)*g2.g*fl)*.8*step(.5,wv+.05)*fr*2.+al*vec3(1.,.5,.15)*gl.r*.5; put(fogged(c,P)); return; }
 vec4 nt=textureLod(uNrm,(q+6144.)/WP,max(0.,lod-3.5)); vec3 N; N.xz=nt.xy*2.-1.; N.y=sqrt(max(.02,1.-dot(N.xz,N.xz))); N=normalize(N); float slope=N.y; vec4 g=textureLod(uGround,(P.xz+6144.)/WP,clamp(log2(ts/6.),0.,6.)); 
#define LO(f) max(0.,log2(ts*f*256.)-.7)
 vec4 n1=textureLod(uNoise,q*.011,LO(.011)),n2=textureLod(uNoise,q*.083,LO(.083)),n4=textureLod(uNoise,q*.31,LO(.31)); float n3=nzl(q*.0021,0.);
 N=normalize(N+vec3(n1.g-.5,0.,n1.b-.5)*.42+vec3(n2.g-.5,0.,n2.b-.5)*.40*sat(1.-t/700.));
 float dn=n1.r*.5+n2.r*.3+n4.r*.2; vec3 al=dn>.55?vec3(.90,.94,1.):dn>.46?vec3(.76,.83,.96):vec3(.62,.70,.89); float rgh=.95,ao=clamp(nt.z*2.,.6,1.1);
 float rk=slope+(n1.r-.5)*.26+(n2.r-.5)*.16; if(rk<.735){ float s=nzl(vec2(floor(P.y/ts)*ts*.045,(q.x+q.y)*.013),0.); al=s>.57?vec3(.23,.23,.31):s>.45?vec3(.135,.140,.205):vec3(.070,.075,.125); if(rk>.70)al=vec3(.36,.40,.52); }
 float fo=step(.34,g.a+(n2.g-.5)*.35); al=mix(al,n4.r>.5?vec3(.16,.26,.30):vec3(.10,.18,.24),fo*.75*step(.70,rk));
 float so=g.b*1.5*(.55+.8*n1.g); vec2 cc=q/34.,ci=floor(cc),cf=fract(cc)-.5; vec2 co=(h22(ci)-.5)*.5; float cr=length(cf-co)*34.,R=5.+7.*h21(ci+3.); if(so>.34+bay()*.3)al=n2.r>.52?vec3(.17,.13,.12):vec3(.10,.08,.085); if(g.b>.15&&h21(ci+9.)>.45&&cr<R){ al=cr<R*.55?vec3(.030,.028,.045):cr<R*.8?vec3(.07,.055,.06):vec3(.20,.17,.17); }
 float ice=step(.5,g.g); if(ice>.5){ float dr; al=iceCol(q,lod,dr); N=vec3(0.,1.,0.); }
 float sd=(.5-g.r)*48.+(n2.r-.5)*1.6; if(sd<0.&&P.y>3.){ float sl=nzl(q*.05,LO(.05))*.6+n4.b*.4; al=sl>.55?vec3(.46,.52,.66):sl>.47?vec3(.20,.22,.31):vec3(.085,.09,.14); float ce=abs((.5-g.r)*48.+6.3); if(ce<.35&&fract((P.x+P.z)*.07)<.5&&t<260.)al=vec3(.70,.60,.34); N=normalize(mix(N,vec3(0.,1.,0.),.6)); } else if(sd<1.7&&P.y>3.&&t<600.)al=vec3(.92,.96,1.);
 float sh=shadowAt(P,N)*cloudSh(P); vec3 c=lit(P,N,V,al,rgh,0.,ao,sh); if(ice>.5){ vec3 Rr=reflect(rd,normalize(vec3((n2.g-.5)*.06,1.,(n2.b-.5)*.06))); float fr=stepB(.06+.7*pow(1.-sat(V.y),4.),5.); c=mix(c,skyBase(vec3(Rr.x,abs(Rr.y),Rr.z)),fr); c+=step(.9965,dot(Rr,uMoon.xyz))*uMoon.w*vec3(.8,.9,1.1); }
 float lamps=nzl(q*.0125+.37,0.)>.52?1.15:.7; c+=al*(vec3(1.,.50,.13)*stepB(sat(gl.r),6.)*lamps*.46+vec3(1.,.26,.06)*stepB(sat(gl.g),5.)*fl*1.2); if(t<150.&&sd>1.7&&rk>.735&&ice<.5){ float s=h21(floor(q/ts)); if(s>.990&&fract(time*.8+s*77.)<.25)c+=vec3(.7,.85,1.2)*sh*(.7+gl.r); }
 put(fogged(c,P)); }`;

// --- volumetric clouds: marched through a slab, lit in steps, cut out with a hard dithered edge
const FS_CLOUD = `#define CST NCLD\n` + GL_FRAG + `uniform sampler2D uNoise; uniform sampler2D uDepth; uniform vec4 uCl; uniform vec2 uNF; in vec2 vU; out vec4 o;
` + GL_CLOUDF + `
void main(){ vec4 h4=uIVP*vec4(vU,1.,1.); vec3 rd=normalize(h4.xyz/h4.w-uCam.xyz),ro=uCam.xyz; float zd=texelFetch(uDepth,ivec2(gl_FragCoord.xy),0).r; vec4 w4=uIVP*vec4(vU,zd*2.-1.,1.); float tz=zd>=.99999?1e9:length(w4.xyz/w4.w-ro); float a=(uCl.x-ro.y)/rd.y,b=(uCl.y-ro.y)/rd.y; if(abs(rd.y)<1e-4){ if(ro.y<uCl.x||ro.y>uCl.y)discard; a=0.;b=5200.; } float t0=max(min(a,b),0.),t1=min(min(max(a,b),tz),5600.); if(t1<=t0)discard; float n=float(CST),st=min((t1-t0)/n,150.),t=t0+st*bay(); float al=0.,tn=0.,ft=0.; 
 for(int i=0;i<CST;i++){ if(t>t1||al>.94)break; vec3 p=ro+rd*t; float d=cdens(p); if(d>.01){ float l=exp(-cdens(p+uSun.xyz*62.)*1.7)*.8+.2*sat((p.y-uCl.x)/(uCl.y-uCl.x)); float k=(1.-exp(-d*st*.022))*(1.-al)*smoothstep(4.,70.,t); tn+=l*k; ft+=t*k; al+=k; } t+=st; }
 if(al<.46+.20*bay())discard; tn/=al; ft/=al; tn=floor(tn*5.+bay()*.9)/5.; float mu=max(dot(rd,uMoon.xyz),0.); vec3 lo=mix(vec3(.045,.055,.14),vec3(.42,.20,.30),dawn),hi=mix(vec3(.25,.33,.62),vec3(1.7,.95,.62),dawn); vec3 c=mix(lo,hi,tn)+uMoon.w*pow(mu,14.)*vec3(.4,.45,.6)*tn; c+=uFlash.w*vec3(1.,.42,.16)*pow(sat(dot(rd,uFlash.xyz)*.5+.5),5.)*.28; c+=vec3(.10,.03,.02)*(1.-dawn)*(1.-tn)*step(.0,rd.y)*.6; c*=1.-uFog.w*.35; vec3 P=ro+rd*ft; c=mix(c,skyBase(normalize(vec3(rd.x,max(rd.y,.03),rd.z))),sat(ft/6200.)); o=vec4(c,1.); }`;

// --- particles: chunky sprites with ramped colours; smoke is cut by the dither pattern instead of blended
const VS_PART = `
layout(location=0) in vec3 aP; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC; uniform vec3 uCR,uCU; out vec2 vU; out vec4 vCol; flat out int vT; out vec3 vW; flat out float vSd; flat out float vPs;
void main(){ int ty=int(iC.w); vT=ty; vSd=fract(iC.w); vec3 p=iA.xyz; vec2 q=aP.xy; vU=q; float s=iA.w; float d=length(p-uCam.xyz); float mn=d*uPx.x*(ty==2?.55:.75); if(ty!=5)s=max(s,mn); vPs=s/(d*uPx.x); float ro=floor(vSd*8.)*.7854; if(ty==2){ vec3 v=iC.xyz; vec3 V=normalize(uCam.xyz-p); vec3 sd=normalize(cross(v+1e-4,V)); p+=v*q.y*.5+sd*q.x*s; } else { if(ty==0||ty==6){ float c=cos(ro),n=sin(ro); q=vec2(q.x*c-q.y*n,q.x*n+q.y*c); } p+=(uCR*q.x+uCU*q.y)*s; } vW=p; vCol=iB; gl_Position=uVP*vec4(p,1.); }`;
const FS_PART = GL_LIT + `out vec4 o;
in vec2 vU; in vec4 vCol; flat in int vT; in vec3 vW; flat in float vSd; flat in float vPs;
void main(){ float d=length(vW-uCam.xyz); vec2 u=vPs>3.?(floor(vU*vPs)+.5)/vPs:vU; float r=length(u); float b=bay();
 if(vT==0||vT==6){ float n=textureLod(uNoise,u*.16+vSd*3.7,0.).r*.6+textureLod(uNoise,u*.42+vSd*9.1,0.).g*.4; float a=sat(1.25-r-(n-.5)*1.5)*vCol.a*smoothstep(1.5,8.,d); if(a<.26+b*.40)discard; float l=u.y*.45+u.x*uSun.x*.25+(n-.5)*1.8+.5; float k=floor(sat(l)*3.+b*.8)/3.; vec3 c=vCol.rgb*(mix(uAmbB.rgb,uAmbT.rgb*1.7,k)*1.2+uSunC.rgb*k*.75); for(int i=0;i<8;i++){ if(uPC[i].w<=0.)continue; vec3 q=uPL[i].xyz-vW; float d2=dot(q,q),f=sat(1.-d2/(uPL[i].w*uPL[i].w)); c+=vCol.rgb*uPC[i].rgb*floor(f*f/(1.+d2*uPC[i].w)*4.+b)/4.*.7; } if(vT==6){ float e=1.-r+(n-.5)*.9; c=e>.75?vec3(2.4,2.2,1.3):e>.52?vec3(2.1,1.25,.30):e>.30?vec3(1.5,.48,.08):vec3(.50,.10,.05); } c=fogged(c,vW); o=vec4(c,1.); }
 else if(vT==1){ if(vPs<2.2){ o=vec4(vCol.rgb*vCol.a*.8*step(r,1.1),0.); return; } float g=sat(1.-r); g=g>.72?1.:g>.45?.36:g>.2?.12:.03; if(g<.05&&b>.45)discard; if(g<.2&&b>.75)discard; o=vec4(vCol.rgb*g*vCol.a*smoothstep(.5,5.,d),0.); }
 else if(vT==2){ o=vec4(vCol.rgb*vCol.a*step(abs(vU.x),.8)*(1.-abs(vU.y)*.6),0.); }
 else if(vT==3){ float w=.86-r; float g=step(abs(w),.09)+.35*step(0.,w)*step(w,.22)*step(b,.5); if(g<=0.)discard; o=vec4(vCol.rgb*vCol.a*g*(vPs>40.?.35:.8),0.); }
 else if(vT==4){ vec2 a=abs(u); float g=step(min(a.x,a.y),1.1/max(vPs,1.2))*step(max(a.x,a.y),.9)+step(max(a.x,a.y),2.1/max(vPs,2.2))*.7; if(g<=0.)discard; o=vec4(vCol.rgb*vCol.a*g*.9,0.); }
 else discard; }`;

// --- falling snow: whole pixels in a box that wraps around the camera
const VS_SNOW = `layout(location=0) in vec3 aP; uniform vec4 uS; uniform vec3 uVel; uniform vec3 uCR,uCU; flat out float vA;
void main(){ float i=float(gl_InstanceID); vec3 h=vec3(h11(i*1.37+.1),h11(i*2.11+4.7),h11(i*3.71+9.2)); vec3 B=vec3(uS.x); float sp=.7+.6*h11(i*5.3); vec3 fall=vec3(uWind.x,-3.2-2.4*uFog.w,uWind.z)*sp; vec3 p=h*B+fall*time+vec3(sin(time*1.3+i),0.,cos(time*1.1+i))*.35; p=mod(p-uCam.xyz,B)-B*.5+uCam.xyz; float d=length(p-uCam.xyz); vA=d<uS.x*.5&&d>1.2?1.:0.; vec4 a=uVP*vec4(p,1.),b=uVP*vec4(p+(fall-uVel)*uS.z,1.); if(vA<.5||a.w<.2||b.w<.2){ gl_Position=vec4(2.,2.,2.,1.); return; } vec2 s=a.xy/a.w,e=b.xy/b.w; vec2 res=uPx.yz; vec2 dv=(e-s)*res*.5; float L=length(dv); dv=L>.01?dv/L:vec2(0.,1.); L=clamp(L,1.,11.); float w=(d<9.&&h.x>.55?2.:1.); vec2 pc=(floor((s*.5+.5)*res)+.5); vec2 q=pc+dv*(aP.y*.5+.5)*max(L,w)+vec2(-dv.y,dv.x)*aP.x*w*.55; gl_Position=vec4(q/res*2.-1.,a.z/a.w,1.); }`;
const FS_SNOW = `flat in float vA; out vec4 o; void main(){ o=vec4(uAmbT.rgb*2.6+uSunC.rgb*.7,1.); }`;

// --- smoke columns and flames over burning places
const VS_COL = `layout(location=0) in vec3 aP; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; uniform vec3 uCR,uCU; out vec2 vU; out vec4 vCol; flat out int vT; out vec3 vW; flat out float vSd; flat out float vPs;
void main(){ float s=iA.w; vSd=iB.y; vU=aP.xy; float fl=iB.z; float rate=fl>.5?.75:.045; float tm=fl>.5?floor(time*12.)/12.:time; float k=fract(iB.x+tm*rate+iB.y*7.); vec3 p=iA.xyz; p.xz=uCam.xz+wrapN(p.xz-uCam.xz); float sz; if(fl>.5){ p+=vec3((h11(iB.y*91.)-.5)*3.*s,k*5.5*s,(h11(iB.y*37.)-.5)*3.*s); sz=(1.9-1.3*k)*s; vT=6; vCol=vec4(1.,1.,1.,smoothstep(0.,.1,k)*(1.25-k)); } else { float H=150.*s; p+=vec3(uWind.x*k*k*11.+sin(k*9.+iB.y*20.)*4.*s,k*H,uWind.z*k*k*11.+cos(k*7.+iB.y*20.)*4.*s); sz=(3.2+30.*k)*s; vT=0; vCol=vec4(vec3(.17,.155,.20)+k*.10,smoothstep(0.,.05,k)*(1.15-k)); } float c=cos(floor(vSd*8.)*.785),n=sin(floor(vSd*8.)*.785); vec2 q=vec2(aP.x*c-aP.y*n,aP.x*n+aP.y*c); vec3 w=p+(uCR*q.x+uCU*q.y)*sz; vW=w; float d=length(p-uCam.xyz); vPs=sz/(d*uPx.x); if(d>6500.||(fl>.5&&d>1700.)||vPs<.4)vCol.a=0.; gl_Position=vCol.a<=0.?vec4(2.,2.,2.,1.):uVP*vec4(w,1.); }`;

// --- light cones: two dithered tones
const VS_BEAM = `layout(location=0) in vec3 aP; uniform vec4 uA,uB,uC2; out vec3 vW; out float vK; out vec3 vN;
void main(){ vec3 d=normalize(uB.xyz); vec3 s=normalize(cross(d,abs(d.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.))),u=cross(s,d); float k=aP.y; float r=mix(uA.w,uB.w,k); vec3 rd=s*aP.x+u*aP.z; vN=rd; vK=k; vW=uA.xyz+d*k*uC2.w+rd*r; gl_Position=uVP*vec4(vW,1.); }`;
const FS_BEAM = GL_FRAG + `in vec3 vW; in float vK; in vec3 vN; uniform vec4 uC2; uniform vec2 uC3; out vec4 o; void main(){ vec3 V=normalize(uCam.xyz-vW); float f=pow(abs(dot(normalize(vN),V)),uC3.x); float d=length(uCam.xyz-vW); float a=f*pow(sat(1.-vK),uC3.y*.7)*smoothstep(6.,150.,d)*exp(-d*uFog.x*.7); a=floor(a*4.+bay()*.95)/4.; if(a<=0.)discard; o=vec4(uC2.rgb*a*.9,0.); }`;

// --- reins and cables
const VS_LINE = `layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC; out vec3 vP; out vec4 vC; void main(){ float d=length(aP-uCam.xyz); vP=aP+aN.xyz*max(0.,d*uPx.x*.42-aC.a*.08); vC=aC; gl_Position=uVP*vec4(vP,1.); }`;
const FS_LINE = GL_FRAG + `out vec4 o; in vec3 vP; in vec4 vC; void main(){ vec3 al=pow(clamp(vC.rgb,0.,1.),vec3(2.2)); o=vec4(fogged(al*(uAmbT.rgb*2.+uSunC.rgb*.55+vec3(.10,.07,.04)),vP),1.); }`;

// --- snow globe shield: dithered glass with sparkles
const FS_GLOBE = GL_FRAG + `uniform sampler2D uNoise; in vec3 vP; in vec3 vN; in vec4 vC; in vec4 vM; in vec3 vL; in vec3 vNL; flat in vec3 vS; flat in vec4 vI; flat in int vId; out vec4 o; void main(){ vec3 V=normalize(uCam.xyz-vP),N=normalize(vN); float f=1.-abs(dot(N,V)); float b=bay(); vec3 c=vec3(0.); float g=step(.80,f)*1.+step(.62,f+b*.16-.08)*.45+step(.93,b)*.10; c=vec3(.42,.72,1.15)*g; vec3 q=vL*13.; vec3 i=floor(q+vec3(0.,floor(time*4.)*.5,0.)); c+=step(.955,h21(i.xy+i.z*7.))*step(.3,b)*vec3(1.,1.1,1.3)*.9; float hl=dot(N,normalize(uSun.xyz+V)); c+=step(.965,hl)*vec3(1.2); c+=vec3(1.,.75,.3)*step(abs(vL.y+.62),.03)*.9; c+=vec3(1.,.85,.6)*vI.x*(.3+f); if(g<=0.&&c.r<=0.)discard; o=vec4(c*vI.w,0.); }`;

// --- custom sprite sheets: camera-facing cells with hard transparency
const VS_SPR = `layout(location=0) in vec3 aP; uniform vec4 uA,uB,uUV; uniform vec3 uCR,uCU; out vec2 vU; out vec3 vW; void main(){ float c=cos(uB.z),s=sin(uB.z); vec2 q=aP.xy*uB.xy; q=vec2(q.x*c-q.y*s,q.x*s+q.y*c); vW=uA.xyz+uCR*q.x+uCU*q.y; vU=mix(uUV.xy,uUV.zw,vec2(aP.x*.5+.5,.5-aP.y*.5)); gl_Position=uVP*vec4(vW,1.); }`;
const FS_SPR = GL_FRAG + `uniform sampler2D uTex; uniform vec4 uB; in vec2 vU; in vec3 vW; out vec4 o; void main(){ vec4 t=texture(uTex,vU); if(t.a<.5)discard; vec3 al=pow(t.rgb,vec3(2.2)); o=vec4(fogged(al*(vec3(.62)+uAmbT.rgb*1.4+uSunC.rgb*.35)*uB.w,vW),1.); }`;

// --- post: bloom, ink outlines, palette
const VS_FS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; out vec2 vU; void main(){ vU=aP.xy*.5+.5; gl_Position=vec4(aP.xy,0.,1.); }`;
const PH = `#version 300 es
precision highp float; in vec2 vU; out vec4 o; uniform sampler2D uT; uniform vec2 uPx;
`;
const FS_DOWN = PH + `uniform float uK; void main(){ vec3 c=texture(uT,vU).rgb*4.; c+=texture(uT,vU+uPx*vec2(-1.,-1.)).rgb+texture(uT,vU+uPx*vec2(1.,-1.)).rgb+texture(uT,vU+uPx*vec2(-1.,1.)).rgb+texture(uT,vU+uPx*vec2(1.,1.)).rgb; c/=8.; if(uK>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uK*.6,uK*2.2,l); c=min(c,vec3(5.)); } o=vec4(c,1.); }`;
const FS_UP = PH + `uniform float uK; void main(){ vec2 p=uPx; vec3 c=texture(uT,vU+vec2(-2.*p.x,0.)).rgb+texture(uT,vU+vec2(2.*p.x,0.)).rgb+texture(uT,vU+vec2(0.,2.*p.y)).rgb+texture(uT,vU+vec2(0.,-2.*p.y)).rgb; c+=2.*(texture(uT,vU+p).rgb+texture(uT,vU-p).rgb+texture(uT,vU+vec2(p.x,-p.y)).rgb+texture(uT,vU+vec2(-p.x,p.y)).rgb); o=vec4(c/12.*uK,1.); }`;
const FS_FIN = PH + `uniform sampler2D uBl; uniform sampler2D uDepth; uniform sampler2D uLut; uniform vec4 uQ,uQ2; uniform vec4 uNF;
const float B4[16]=float[16](.03125,.53125,.15625,.65625,.78125,.28125,.90625,.40625,.21875,.71875,.09375,.59375,.96875,.46875,.84375,.34375);
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ld(ivec2 p){ float z=texelFetch(uDepth,clamp(p,ivec2(0),ivec2(uNF.zw)-1),0).r*2.-1.; return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x)); }
vec3 look(vec3 c,float row){ ivec3 i=ivec3(clamp(c,0.,1.)*31.+.5); return texelFetch(uLut,ivec2(i.r+i.b*32,i.g+int(row)*32),0).rgb; }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); if(uQ2.w>.5&&texelFetch(uDepth,p,0).r>=.99999){ o=vec4(0.); return; } vec3 c=texelFetch(uT,p,0).rgb; float d=ld(p),e=0.; for(int k=0;k<4;k++){ ivec2 q=p+(k==0?ivec2(1,0):k==1?ivec2(-1,0):k==2?ivec2(0,1):ivec2(0,-1)); float n=ld(q); if(n-d>max(uQ.x>.5?.06:.22,d*(d<55.?.045:.12)))e=1.; } if(d<55.)c*=mix(1.,.16,e); else if(d<420.)c*=mix(1.,.52,e);
 c+=texture(uBl,vU).rgb*.55; c*=uQ2.y; c=mix(c,c*vec3(.72,.92,1.30),uQ.w*.6); vec3 x=c*1.15; c=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2)); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.22); vec2 w=vU-.5; c*=1.-dot(w,w)*.42; if(uQ.y>0.){ float v=smoothstep(.10,.5,dot(w,w))*uQ.y; c=mix(c,vec3(.75,.05,.06)*(.4+l),step(B4[(p.y&3)*4+(p.x&3)],v)); }
 if(uQ2.x<.999){ vec2 g=vec2(p)/uNF.w*7.; float row=floor(g.y); g.x+=mod(row,2.)*.5; float aw=7.*uNF.z/uNF.w; vec2 cell=floor(g),f=(fract(g)-.5)*2.; float an=atan(f.y,f.x)+.5236,sec=1.0472; float hd=.866/cos(mod(an+sec*.5,sec)-sec*.5); float lp=uQ2.x*2.7-(cell.x/aw*.8+(6.-cell.y)/7.*.35)*1.05; float rr=length(f)/hd*.82; if(rr>lp){ float sp=step(.80,pow(abs(cos(an*3.)),18.))*step(length(f),.8)*step(.12,length(f)); c=vec3(.035,.055,.17)+sp*vec3(.16,.26,.44); if(rr<lp+.13)c=vec3(.50,.74,1.); if(rr<lp+.05)c=vec3(.92,.98,1.); } }
 float b=B4[(p.y&3)*4+(p.x&3)]-.5; vec3 q=c+b*vec3(.064,.060,.074)*(d<34.?.30:1.)*(1.-.35*uQ2.z); vec3 a=look(q,0.); if(uQ2.z>.01)a=mix(a,look(q,1.),step(b+.5,uQ2.z)); o=vec4(a,1.); }`;

// --- palettes: midnight and Christmas morning, baked into lookup tables
const PAL_NIGHT = '05060f 0a0c1e 0f1430 141c46 1a275e 213476 2b448f 3757a8 466dc0 5a86d4 749fe4 92b8f0 b0cff8 cfe4fd eaf5ff ffffff 15102a 221840 33225a 462e74 5d3f8c 7a58a4 9a7abc bda2d6 0a1c22 10302f 17463b 205f46 2f7c4f 4a9c56 78bf60 b4dc78 0d2f3a 124a55 1a6a70 26908a 3cb8a0 6fdcb8 b0f4d2 1c0c10 34121a 541822 7c1c28 a82430 d2343a ee5a4c f98a70 fcb8a0 2a160e 43230f 603416 80491f a3632c c4843f dca860 ecca8c f8e6be 4a2a08 7a4608 b06c0c e0940e f8bc28 ffdc5c fff2a4 1e1e28 30323e 464a58 5c6a8e 8292b8 a4b6da 5a1008 8c2206 c04408 ec7014 ff9c34'.split(' ');
const PAL_DAWN = PAL_NIGHT.concat('2e1a3a 4a2850 6e3a66 964f78 bc6a86 da8a92 eeae a4 f8d0b8 fde8d0 3c4878 5a6a9c 8090bc a8b4d4 ccd4e6 e8b070 f4c890 f0905c d86a4c'.replace('eeae a4', 'eeaea4').split(' '));
function bakeLut() { // nearest colour in a perceptual space for every cell of a 32x32x32 cube
  const lab = (r, g, b) => { const f = v => { v /= 255; return v > .04045 ? Math.pow((v + .055) / 1.055, 2.4) : v / 12.92; }, R0 = f(r), G0 = f(g), B0 = f(b), l = Math.cbrt(.4122 * R0 + .5363 * G0 + .0514 * B0), m = Math.cbrt(.2119 * R0 + .6807 * G0 + .1074 * B0), s = Math.cbrt(.0883 * R0 + .2817 * G0 + .63 * B0); return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s]; }, d = new Uint8Array(1024 * 64 * 4); [PAL_NIGHT, PAL_DAWN].forEach((P, row) => { const cs = P.map(h => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4), 16)]), L = cs.map(c => lab(...c)); for (let b = 0; b < 32; b++) for (let g = 0; g < 32; g++) for (let r = 0; r < 32; r++) { const q = lab(r * 8.226, g * 8.226, b * 8.226); let bi = 0, bd = 1e9; for (let i = 0; i < L.length; i++) { const a = (L[i][0] - q[0]) * 1.15, e = L[i][1] - q[1], f = L[i][2] - q[2], k = a * a + e * e + f * f; if (k < bd) { bd = k; bi = i; } } const o = ((g + row * 32) * 1024 + r + b * 32) * 4; d[o] = cs[bi][0]; d[o + 1] = cs[bi][1]; d[o + 2] = cs[bi][2]; d[o + 3] = 255; } }); return d;
}
