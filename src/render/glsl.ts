/** GLSL shared by the surface and glass shaders. Everything is evaluated in metres so nothing ever stretches. */

export const K_COMMON = /* glsl */ `
float kh(float n){ return fract(sin(n*127.1+3.7)*43758.5453); }
float kh2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 kh22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec4 kh42(vec2 p){ vec4 q=fract(vec4(p.xyxy)*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
// box filtered line: coverage of a stripe of half width hw at distance d for a pixel of size px
float kLine(float d,float hw,float px){ return clamp((d+hw)/px+.5,0.,1.)-clamp((d-hw)/px+.5,0.,1.); }

/** Hairline scratches in three rotated layers. x: coverage, yz: groove slope in uv space. */
vec3 kScratch(vec2 uv,float dens,float px){
  vec3 o=vec3(0.);
  for(int l=0;l<3;l++){
    float k=float(l), sc=1.+k*.63, a=.7+k*1.9;
    float ca=cos(a), sa=sin(a);
    vec2 p=vec2(ca*uv.x+sa*uv.y,-sa*uv.x+ca*uv.y)*sc+k*17.3;
    vec2 id=floor(p), f=fract(p)-.5;
    vec4 r=kh42(id+k*71.);
    if(r.x<dens){
      float an=(r.y-.5)*2.7; vec2 d=vec2(cos(an),sin(an));
      vec2 q=f-(r.zw-.5)*.3;
      float u=dot(q,d), v=dot(q,vec2(-d.y,d.x))+(r.z-.5)*.6*u*u;
      float L=mix(.09,.4,r.w*r.w);
      float w=mix(.0009,.0036,fract(r.x*91.7))*smoothstep(L,L*.2,abs(u));
      float c=kLine(abs(v),w,px*sc)*step(abs(u),L);
      o.x=max(o.x,c*(.45+.55*r.z));
      o.yz+=c*sign(v)*vec2(-d.y,d.x);
    }
  }
  return o;
}
`;

export const K_SCENE = /* glsl */ `
uniform sampler2D tNoise;
uniform sampler2D tSdf;
uniform sampler2D tLevel;
uniform vec4 uSdfXf;     // origin xz, 1/size, 1 when a podium forms the base
uniform vec2 uPivot;
uniform vec4 uScr;       // intensity, density, scale, upper floor share
uniform vec4 uScr2;      // glass, metal, chips, -
uniform vec4 uDirt;      // streaks, rain, rust, grime
uniform vec4 uImp;       // faded, colour variation, misalignment, tint variation
uniform vec4 uWin;       // dark share, broken share, blinds share, seed
uniform vec4 uGlowP;     // glow strength, lit ratio, seed, lobby strength
uniform vec3 uGlassT;    // transmittance of the facade glass
uniform vec4 uLobby;     // glass line recess, soffit y, plinth y, night factor
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyIrr;
uniform vec4 uLamps[16];
uniform int uLampN;
uniform vec3 uLampCol;

vec2 kSdf(vec2 p){ return texture2D(tSdf,(p-uSdfXf.xy)*uSdfXf.z).rg; }
/** Metres from the facade line of the floor plate this fragment belongs to. */
float kInside(vec2 xz,float fi){
  vec4 L=texelFetch(tLevel,ivec2(int(clamp(fi+.5,0.,255.)),0),0);
  vec2 d=xz-uPivot; float c=cos(L.y), s=sin(L.y);
  vec2 q=vec2(d.x*c-d.y*s,d.x*s+d.y*c)/L.x+uPivot;
  vec2 v=kSdf(q);
  return L.w>.5 ? v.g : (v.r-L.z)*L.x;
}
/** Which zones of a floor have their lights on. */
float kLit(float fi,vec2 xz){
  if(fi<.5) return 1.;
  float f=kh(fi*1.37+uGlowP.z);
  float n=texture2D(tNoise,xz*.0075+vec2(f*7.3,fi*.137)).r;
  float v=f*.62+n*.38;
  float e=1.-uGlowP.y;
  return smoothstep(e-.03,e+.03,mix(.08,.93,v)*.999+.02);
}
/** Baked light of the floors around the visitor. Three layers per slot: artificial light + sky share, directions, occlusion. */
uniform highp sampler2DArray tGI;
uniform vec4 uGiF;
uniform vec4 uGiXf[4];
uniform samplerCube uProbe;
uniform vec4 uProbeP;    // capture point, strength
uniform vec3 uProbeMin, uProbeMax;
uniform vec4 uInt;       // lamp strength, daylight gain, luminaire luminance, cabin light
uniform vec3 uCabin;
int kSlot(float fi){ vec4 q=abs(uGiF-fi); return q.x<.5?0:q.y<.5?1:q.z<.5?2:q.w<.5?3:-1; }
vec3 kProbe(vec3 R,vec3 P,float rough){
  vec3 a=(uProbeMax-P)/(R+1e-5), b=(uProbeMin-P)/(R+1e-5), m=max(a,b); float t=min(min(m.x,m.y),m.z);
  vec3 q=P+R*max(t,0.)-uProbeP.xyz; bool inR=all(greaterThan(P,uProbeMin-.3))&&all(lessThan(P,uProbeMax+.3));
  return textureLod(uProbe,inR?q:R,rough*5.5).rgb;
}
vec3 kLightTone(float fi){ return mix(vec3(1.,.8,.58),vec3(.9,.96,1.),smoothstep(.25,.8,kh(fi*2.71+uGlowP.z*.3))); }
`;

/** Surface shading injected into MeshStandardMaterial. */
export const SURF_VERT_PARS = /* glsl */ `
attribute vec4 aMeta;
#ifndef USE_INSTANCING
attribute vec4 aFace;
#endif
#ifdef HAS_TINT
attribute vec3 aTint;
varying vec3 vTint;
#endif
#ifdef ASSET
uniform vec4 uAtlas;
#endif
#ifdef FAR
uniform vec4 uGiF;
#endif
uniform float uMis;
uniform float uBlind;
uniform vec4 uImp;
uniform vec4 uWin;
varying vec4 vFace;
varying vec4 vMeta;
varying vec2 vUvM;
varying vec3 vWP;
varying vec3 vWN;
`;

export const SURF_VERT = /* glsl */ `
vec3 transformed = vec3( position );
vMeta = aMeta;
#ifdef HAS_TINT
vTint = aTint;
#endif
#ifdef FAR
{ vec4 q=abs(uGiF-aMeta.x); if(min(min(q.x,q.y),min(q.z,q.w))<.5) transformed=vec3(0.); }
#endif
#ifdef ASSET
{
  vec4 w4=instanceMatrix*vec4(transformed,1.);
  vWP=(modelMatrix*w4).xyz; vWN=normalize(mat3(modelMatrix)*(mat3(instanceMatrix)*normal)); vFace=vec4(50.,50.,100.,100.);
  if(uAtlas.z>1.5) vUvM=uv;
  else if(uAtlas.z>.5){ float c=floor(aMeta.y*uAtlas.x*uAtlas.y*.9999); vUvM=(uv+vec2(mod(c,uAtlas.x),floor(c/uAtlas.x)))/uAtlas.xy; }
  else vUvM=uv+floor(aMeta.y*37.)*.173;
}
#elif defined( USE_INSTANCING )
{
  vec3 aX=instanceMatrix[0].xyz, aY=instanceMatrix[1].xyz, aZ=instanceMatrix[2].xyz;
  vec3 sz=vec3(length(aX),length(aY),length(aZ));
  vec3 T=aX/sz.x, B=aY/sz.y, N=aZ/sz.z;
  float mr=uMis*uImp.z;
  if(mr>0.){
    vec3 r=fract(aMeta.y*vec3(57.31,131.7,211.9))-.5;
    transformed.z+=mr*(r.x*.014+position.x*sz.x*r.y*.012+position.y*sz.y*r.z*.012)/sz.z;
    transformed.x+=mr*r.y*.005/sz.x;
  }
  if(uBlind>.5){
    float q=fract(aMeta.y*37.7), d=fract(aMeta.y*83.1);
    float drop=q<uWin.z ? mix(.12,1.,d*d*.75+.25*step(.8,d)) : 0.;
    transformed.y=.5-(.5-position.y)*drop;
    if(drop<=0.) transformed=vec3(0.);
    sz.y*=max(drop,.001);
  }
  vec4 w4=instanceMatrix*vec4(transformed,1.);
  vWP=(modelMatrix*w4).xyz;
  vWN=normalize(mat3(modelMatrix)*(mat3(instanceMatrix)*(normal/(sz*sz))));
  vec3 lp=w4.xyz; // position in the moving frame of the part, equal to the world for everything static
  if(uv.x<-.5){
    vec3 an=abs(normal);
    if(an.z>.5){ vFace=vec4((position.xy+.5)*sz.xy,sz.xy); vUvM=vec2(dot(lp,T),abs(B.y)>.5?lp.y:dot(lp,B)); }
    else if(an.x>.5){ vFace=vec4((position.zy+.5)*sz.zy,sz.zy); vUvM=vec2(dot(lp,N),abs(B.y)>.5?lp.y:dot(lp,B)); }
    else { vFace=vec4((position.xz+.5)*sz.xz,sz.xz); vUvM=vec2(dot(lp,T),dot(lp,N)); }
  } else if(abs(normal.y)>.9){
    vUvM=lp.xz; vFace=vec4(50.,50.,100.,100.);
  } else {
    vUvM=vec2(uv.x*PI*sz.x,uv.y*sz.y+instanceMatrix[3].y+aMeta.y*3.);
    vFace=vec4(50.,uv.y*sz.y,100.,sz.y);
  }
}
#else
  vWP=(modelMatrix*vec4(transformed,1.)).xyz;
  vWN=normalize(mat3(modelMatrix)*normal);
  vUvM=uv; vFace=aFace;
#endif
`;

export const SURF_FRAG_PARS = /* glsl */ `
#ifdef HAS_TINT
varying vec3 vTint;
#endif
uniform vec4 uMix;       // tint share, wood blend, vertical grain, -
uniform vec3 uWoodL, uWoodD;
const vec3 TONES[12]=vec3[12](vec3(.80,.785,.75),vec3(.74,.755,.76),vec3(.50,.465,.41),vec3(.085,.09,.098),vec3(.27,.33,.26),vec3(.055,.105,.165),vec3(.42,.17,.10),vec3(.60,.40,.13),vec3(.17,.085,.125),vec3(.07,.135,.10),vec3(.62,.54,.42),vec3(.03,.03,.033));
varying vec4 vFace;
varying vec4 vMeta;
varying vec2 vUvM;
varying vec3 vWP;
varying vec3 vWN;
uniform sampler2D tA;    // albedo factor, roughness
uniform sampler2D tB;    // normal xy, height, cavity
uniform int uKind;
uniform vec4 uTexP;      // tile, normal strength, roughness scale, albedo contrast
uniform vec4 uJoint;     // panel w, h, joint width, running bond
uniform vec4 uJoint2;    // fitted, joint darkness, expansion joint spacing, bevel radius
uniform vec4 uWear;      // scratches, dirt, rust, chips response
uniform vec4 uSurf;      // colour variation, interior mode, emissive mode, metal scratch share
uniform vec3 uAlt;
uniform vec4 uPad;
uniform float uSection;
uniform vec3 uEmis;
${K_COMMON}
${K_SCENE}
float gAO; float gSpecAO; vec3 gExtra; float gBack;

vec3 kPerturb(vec3 n,vec2 s,vec2 uv){
  vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition);
  vec2 a=dFdx(uv), b=dFdy(uv);
  vec3 p1=cross(q1,n), p0=cross(n,q0);
  vec3 T=p1*a.x+p0*b.x, B=p1*a.y+p0*b.y;
  float d=max(dot(T,T),dot(B,B));
  float k=d==0.?0.:inversesqrt(d);
  return normalize(n+T*(s.x*k)+B*(s.y*k));
}
`;

export const SURF_FRAG = /* glsl */ `
gAO=1.; gSpecAO=1.; gExtra=vec3(0.); gBack=0.;
{
  vec2 fw=max(fwidth(vUvM),vec2(1e-5));
  float px=max(fw.x,fw.y);
  vec2 uvm=vUvM, fl=vFace.xy, fs=vFace.zw, slope=vec2(0.);
  vec2 ed2=min(fl,fs-fl);
  float ed=min(ed2.x,ed2.y);
  float hgt=vWP.y, up=vWN.y, vert=1.-abs(up);
  float rnd=vMeta.y, pid=rnd, joint=0.;
  int flag=int(vMeta.w+.5);

  // ---- panel, stone and paving joints -------------------------------------
  if(uJoint.z>0.){
    vec2 pd=uJoint.xy, g;
    if(uJoint2.x>.5){ vec2 cnt=max(vec2(1.),floor(fs/pd+.5)); if(fs.x>49.) cnt.x=max(1.,floor(fs.x/pd.x)); pd=fs/cnt; g=fl/pd; }
    else g=uvm/pd;
    if(uJoint.w>0.) g.x+=uJoint.w*mod(floor(g.y+.001),2.);
    vec2 ci=floor(g), cf=(g-ci)*pd, jd=min(cf,pd-cf);
    if(uJoint2.x>.5&&fs.x>49.){ jd.x=1.; ci.x=0.; }
    float jw=uJoint.z*.5;
    vec2 jl=vec2(kLine(jd.x,jw,fw.x),kLine(jd.y,jw,fw.y));
    joint=max(jl.x,jl.y);
    pid=kh2(ci+floor(rnd*917.)*.37+(uJoint2.x>.5?0.:3.));
    uvm+=kh22(ci+.5+floor(rnd*61.))*5.3;
    // arris: the slab edge rolls into the joint
    float bw=.007;
    if(px<.02){
      vec2 sd=sign(cf-pd*.5);
      vec2 r=(1.-smoothstep(vec2(jw),vec2(jw+bw),jd))*(1.-jl);
      slope+=sd*r*.55*(1.-smoothstep(.004,.02,px));
    }
    if(uJoint2.z>0.){
      vec2 q=abs(fract(vUvM/uJoint2.z+.5)-.5)*uJoint2.z;
      float ej=max(kLine(q.x,.011,fw.x),kLine(q.y,.011,fw.y));
      joint=max(joint,ej);
    }
  }

  // ---- base material ----------------------------------------------------------
  vec2 tuv=(uMix.z>.5?uvm.yx:uvm)/uTexP.x;
  if(uKind==22) diffuseColor.rgb=TONES[clamp(flag,0,11)];
  if(uMix.y>0.) diffuseColor.rgb=mix(uWoodL,uWoodD,clamp(uMix.y>1.5?vMeta.z:vMeta.w,0.,1.));
#ifdef HAS_TINT
  diffuseColor.rgb*=mix(vec3(1.),vTint,uMix.x);
#endif
  vec4 A=texture2D(tA,tuv), Bt=texture2D(tB,tuv);
  vec3 alb=mix(vec3(1.),A.rgb/.6,uTexP.w);
  vec3 nz=texture2D(tNoise,vUvM*.031+pid*.7).rgb;
  diffuseColor.rgb*=alb*(.93+.14*nz.r);
  slope+=(Bt.xy*2.-1.)*uTexP.y;
  roughnessFactor=clamp(A.a*uTexP.z*(.94+.12*nz.g),.045,1.);
  gAO*=mix(1.,Bt.a,.75);

  if(uKind==2){           // vertical board or blade direction already in the texture, lift lines per storey
    diffuseColor.rgb*=.96+.08*pid;
  }
  if(uKind==12){          // helipad markings
    vec2 q=(vWP.xz-uPad.xy)/uPad.z; float r=length(q), pq=px/uPad.z;
    float ring=kLine(abs(r-.86),.035,pq)+kLine(abs(r-.52),.022,pq);
    float H=kLine(abs(abs(q.x)-.17),.045,pq)*step(abs(q.y),.3)+step(abs(q.x),.17)*kLine(abs(q.y),.042,pq);
    float wearP=smoothstep(.25,.6,nz.b*.5+nz.g*.6);
    vec3 green=vec3(.085,.2,.16);
    diffuseColor.rgb=mix(green*(.8+.4*nz.r)*alb,vec3(.055),step(.955,r));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.78,.74),clamp(ring+H,0.,1.)*(.72+.28*wearP));
  }

  // ---- per panel tone, sun fade ---------------------------------------------------
  float cv=uSurf.x;
  diffuseColor.rgb*=1.+(pid-.5)*uImp.y*.62*cv;
  diffuseColor.rgb*=1.+(vec3(kh(pid*91.),kh(pid*47.),kh(pid*13.))-.5)*uImp.y*.085*cv;
  if(uImp.x>0.&&cv>0.&&vert>.4){
    float fd=uImp.x*smoothstep(.35,1.,kh(pid*311.7+floor(rnd*53.)))*smoothstep(0.,30.,hgt+8.);
    float lum=dot(diffuseColor.rgb,vec3(.3,.59,.11));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(lum)*1.12+.045,fd*.72);
    roughnessFactor=mix(roughnessFactor,.85,fd*.5);
  }

  // ---- fine bevel on every hard edge ------------------------------------------------
  float bv=uJoint2.w;
  if(bv>0.&&px<bv*1.6&&fs.x<90.){
    float k=1.-smoothstep(bv*.4,bv*1.6,px);
    vec2 e=smoothstep(vec2(bv),vec2(0.),fs-fl)-smoothstep(vec2(bv),vec2(0.),fl);
    slope+=e*.75*k;
  }

  // ---- weathering ----------------------------------------------------------------------
  float low=exp(-max(hgt-.2,0.)/2.4), zone=smoothstep(16.,1.,hgt);
  float edgeW=exp(-ed/.045)*step(fs.x,90.), corner=vMeta.z;
  if(uWear.x+uWear.y+uWear.z+uWear.w>0.){
    vec4 n1=texture2D(tNoise,vUvM*vec2(.21,.21)+.13);
    vec4 n2=texture2D(tNoise,vUvM*vec2(.9,.9)+.71);
    float td=fs.y-fl.y;
    float below=(flag==1||flag==3||flag==4)?1.:(flag==2?.45:.18);

    // run-off: narrow vertical trails that start under sills and copings
    if(uDirt.x>0.&&uWear.y>0.&&vert>.5){
      float s1=texture2D(tNoise,vec2(vUvM.x*.52,vUvM.y*.021+rnd)).a;
      float s2=texture2D(tNoise,vec2(vUvM.x*1.7+.3,vUvM.y*.05)).a;
      float tr=smoothstep(.42,.86,s1*.62+s2*.42);
      float reach=mix(.35,2.4,n1.r);
      float m=exp(-min(fl.x,fs.x-fl.x)/.06)*.75*step(fs.x,40.);
      float d=(tr+m*n2.g)*exp(-td/reach)*below;
      d*=uDirt.x*uWear.y*(.55+.45*zone+.35*corner);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.34+vec3(.018,.015,.011),clamp(d*1.05,0.,.85));
      roughnessFactor=mix(roughnessFactor,.88,clamp(d*.8,0.,.8));
    }
    // broad rain washing across storeys
    if(uDirt.y>0.&&uWear.y>0.&&vert>.5){
      float r1=texture2D(tNoise,vec2(vUvM.x*.085+.4,hgt*.0042)).a;
      float r2=texture2D(tNoise,vec2(vUvM.x*.33,hgt*.011+.2)).a;
      float w=smoothstep(.38,.78,r1*.6+r2*.42)*(.65+.7*n1.g);
      diffuseColor.rgb*=1.-clamp(w*uDirt.y*uWear.y*.5,0.,.7);
      roughnessFactor=mix(roughnessFactor,roughnessFactor*.86+.12,w*uDirt.y*.7);
    }
    // rust bleeding from fixings
    if(uDirt.z>0.&&uWear.z>0.&&vert>.4){
      float r=texture2D(tNoise,vec2(vUvM.x*.93+.17,vUvM.y*.012+rnd*.5)).a;
      float fx=exp(-min(fl.x,fs.x-fl.x)/.035)*step(fs.x,40.);
      float m=(smoothstep(.7,.93,r+uDirt.z*.16)*.8+fx*smoothstep(.45,.7,n2.r)*.9)*exp(-td/mix(.25,1.5,n1.b))*max(below,.3);
      m=clamp(m*uDirt.z*uWear.z*(1.+corner*.5)*1.5,0.,.9);
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.24,.085,.028),vec3(.42,.19,.07),n2.g)*.85,m);
      metalnessFactor*=1.-m; roughnessFactor=mix(roughnessFactor,.92,m);
    }
    // splash zone, dust on ledges, hands and feet near the ground
    if(uDirt.w>0.){
      float g=low*(.32+1.1*n1.r*n2.r*1.6);
      g+=.4*exp(-ed/.03)*zone*step(fs.x,90.)*n2.g;
      g+=max(up,0.)*.24*n1.g*step(.5,uWear.y);
      g=clamp(g*uDirt.w*mix(.35,1.,uWear.y),0.,.9);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.5+vec3(.036,.031,.025),g*.78);
      roughnessFactor=mix(roughnessFactor,.93,g*.75); metalnessFactor*=1.-g*.6;
    }
    // scratches, dense at the base and on exposed edges
    float sAmt=uScr.x*uWear.x*mix(1.,uScr2.y,uSurf.w);
    if(sAmt>0.){
      float z=mix(uScr.w,1.,zone);
      float fq=mix(7.,1.1,uScr.z);
      float dn=clamp(uScr.y*(.25+.95*z)*(1.+.7*edgeW+.5*corner),0.,1.);
      vec3 s=kScratch(vUvM*fq+rnd*3.,dn,px*fq);
      float rub=edgeW*smoothstep(.62,.8,n2.b*.5+n2.g*.55+uScr.x*.12)*z;
      float m=clamp((s.x*(.6+.9*z)+rub*.7)*sAmt*1.5,0.,1.);
      vec3 bare=metalnessFactor>.4||uSurf.w>.5 ? diffuseColor.rgb*1.5+.09 : diffuseColor.rgb*1.24+.045;
      diffuseColor.rgb=mix(diffuseColor.rgb,min(bare,vec3(.86)),m*.72);
      roughnessFactor=mix(roughnessFactor,clamp(roughnessFactor*.8+.16,.2,1.),m);
      slope+=s.yz*sAmt*1.1*(1.-smoothstep(.002,.012,px));
    }
    // spalled arrises exposing aggregate
    if(uScr2.z>0.&&uWear.w>0.&&fs.x<90.){
      float cr=uScr2.z*uWear.w*(.25+.75*zone+.4*corner)*.13;
      float e=ed+(n2.b-.5)*.055+(n2.g-.5)*.05;
      float gate=smoothstep(.62-.34*uScr2.z,.74,n1.g*.55+n1.b*.5);
      float m=(1.-smoothstep(cr*.6,cr*.78+.002,e))*gate;
      if(m>0.){
        float ag=texture2D(tNoise,vUvM*4.3).b;
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb*.62,vec3(.5,.47,.43),smoothstep(.45,.7,ag)*.6),m);
        slope+=(vec2(n2.b,ag)-.5)*2.4*m; gAO*=1.-.45*m*smoothstep(cr*.2,cr*.7,e); roughnessFactor=mix(roughnessFactor,.96,m);
      }
    }
  }
  if(uJoint.z>0.){
    diffuseColor.rgb*=1.-joint*uJoint2.y; roughnessFactor=mix(roughnessFactor,.95,joint); metalnessFactor*=1.-joint*.8; gAO*=1.-joint*.35;
  }

  if(uKind==10){          // foliage
    float t=vMeta.x, q=vMeta.y;
    vec3 a=mix(vec3(.052,.098,.022),vec3(.115,.15,.036),t), b=mix(vec3(.09,.15,.04),vec3(.17,.19,.05),t);
    diffuseColor.rgb=mix(a,b,q)*(.75+.5*kh(q*77.));
    diffuseColor.rgb*=mix(1.,.8,step(.5,abs(vUvM.x-.5)*2.));
    roughnessFactor=.62;
  }
  if(uKind==11) diffuseColor.rgb*=.8+.4*kh(rnd*31.);   // timber boards
  if(uKind==20||uKind==21){ // printed or displayed image
    vec4 im=texture2D(tA,vUvM);
    diffuseColor.rgb=uKind==21?vec3(.012):im.rgb*(im.a>.02?1./max(im.a,.2):1.); if(uKind==20) diffuseColor.a*=im.a;
    if(uKind==21) gExtra+=im.rgb*im.rgb*uEmis; roughnessFactor=uKind==21?.16:.62; slope=vec2(0.);
  }
  if(uKind==24){            // timber slats with shadow gaps
    float q=uMix.z>.5?vUvM.x:vUvM.y, a=abs(fract(q/.06)-.5)*2., g=smoothstep(.62,.7,a)*(1.-smoothstep(.02,.09,px)); float far1=smoothstep(.02,.09,px);
    diffuseColor.rgb*=mix(1.,.06,g)*mix(1.,.72,far1); slope+=(uMix.z>.5?vec2(1.,0.):vec2(0.,1.))*sign(fract(q/.06)-.5)*smoothstep(.45,.62,a)*(1.-g)*.8*(1.-far1); gAO*=1.-.6*g;
  }
  if(uKind==25){            // interior leaf: midrib, veins, waxy highlight
    float m=abs(vUvM.x-.5)*2., rib=smoothstep(.1,.02,m), ve=smoothstep(.75,1.,abs(sin((vUvM.y*9.-m*1.4)*3.14159)));
    vec3 g=mix(vec3(.035,.082,.022),vec3(.095,.155,.04),kh(floor(vUvM.y*.2)+vMeta.y*19.)); diffuseColor.rgb=g*(.75+.5*vUvM.y)*(1.-.18*ve)+rib*vec3(.05,.07,.025); roughnessFactor=.42+.2*m; slope=vec2(sign(vUvM.x-.5)*.16*(1.-m),0.);
  }
  if(uKind==26){            // flat bar grating
    vec2 q=abs(fract(vUvM/vec2(.1,.034))-.5); float hole=step(q.x,.455)*step(q.y,.36)*(1.-smoothstep(.01,.03,px)); diffuseColor.rgb*=1.-.93*hole; gAO*=1.-.7*hole;
  }
  if(uKind==9){            // blind fabric with fine slats
    float s=kLine(abs(fract(vUvM.y/.05)-.5),.09,fw.y/.05);
    diffuseColor.rgb*=(.78+.3*kh(rnd*19.))*(1.-.32*s);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.55,.57,.6),step(.78,kh(rnd*7.)));
  }
  normal=kPerturb(normal,slope,vUvM);
}
`;

/** Runs after three's own lighting: large scale occlusion, room lighting, street lamps. */
export const SURF_LIT = /* glsl */ `
{
  vec3 wn=inverseTransformDirection(normal,viewMatrix);
  vec3 V=normalize(cameraPosition-vWP);
  vec3 R=reflect(-V,wn);
  int im=int(uSurf.y+.5);
  float fi=vMeta.x;
  int slot=im==1||im==2?kSlot(fi):-1;
  if(im==4){
    // lift cabins and shafts carry their own light
    float k=mix(.5,1.,smoothstep(-.6,.9,wn.y))*uInt.w;
    reflectedLight.indirectDiffuse*=0.; reflectedLight.directDiffuse*=0.; reflectedLight.directSpecular*=0.;
    gExtra+=diffuseColor.rgb*(1.-metalnessFactor*.8)*uCabin*k*gAO;
    vec2 fab=DFGApprox(normal,geometryViewDir,material.roughness);
    reflectedLight.indirectSpecular=(uProbeP.w>0.?kProbe(R,vWP,material.roughness):uCabin*.35)*(material.specularColor*fab.x+material.specularF90*fab.y)*gAO;
    if(uSurf.z>.5&&uSurf.z<1.5) gExtra+=uCabin*uInt.z*.8;
    if(uSurf.z>2.5) gExtra+=diffuseColor.rgb*uEmis;
  } else if(slot>=0){
    float s3=float(slot)*3.; vec2 gp=(vWP.xz+wn.xz*.26-uGiXf[slot].xy)*uGiXf[slot].z;
    vec4 A=texture(tGI,vec3(gp,s3)), B=texture(tGI,vec3(gp,s3+1.)), C=texture(tGI,vec3(gp,s3+2.));
    float u1=max(wn.y,0.), d1=max(-wn.y,0.), ht=clamp((vWP.y-uGiXf[slot].w)/2.6,0.,1.);
    float oc=mix(1.,C.r,(.35+.65*u1)*smoothstep(.75,.0,vWP.y-uGiXf[slot].w));
    vec3 art=A.rgb*(.52+.48*u1-.26*d1)*(1.+.62*dot(wn.xz,B.xy)*(1.-u1))+C.g*A.rgb*.0;
    art*=mix(1.,mix(.78,1.16,ht),1.-u1-d1);
    float day=A.a*(.6+.34*u1-.24*d1)*(1.+.8*dot(wn.xz,B.zw)*(1.-u1));
    vec3 sun=uSunCol*max(dot(normalize(B.zw+1e-4),normalize(uSunDir.xz+1e-4)),0.)*(1.-uSunDir.y*uSunDir.y)*.5;
    vec3 E=(uSkyIrr+sun)*uGlassT*day*uInt.y*.3183+art*uInt.x;
    reflectedLight.indirectDiffuse=diffuseColor.rgb*(1.-metalnessFactor)*E*gAO*oc;
    reflectedLight.directDiffuse*=uGlassT; reflectedLight.directSpecular*=uGlassT;
    vec2 fab=DFGApprox(normal,geometryViewDir,material.roughness);
    vec3 env=uProbeP.w>0.?kProbe(R,vWP,material.roughness)*uProbeP.w:E*1.4;
    reflectedLight.indirectSpecular=env*(material.specularColor*fab.x+material.specularF90*fab.y)*mix(gAO*oc,1.,.4);
    if(uSurf.z>.5&&uSurf.z<1.5) gExtra+=kLightTone(fi)*uInt.z*vMeta.z;
    if(uSurf.z>2.5) gExtra+=diffuseColor.rgb*uEmis;
  } else if(im==1||im==2){
    // room: daylight falls off from the glass line, reflections only where the ray leaves through a window
    float d=max(kInside(vWP.xz,fi)-(im==2?uLobby.x:.2),0.);
    float ch=im==2?uLobby.y-uLobby.z:3.4;
    float o=up_w(wn);
    float day=(.6*exp(-d/(ch*1.05))+.1*exp(-d/11.)+.018)*o;
    reflectedLight.indirectDiffuse*=day*uGlassT*gAO;
    float reach=ch*length(R.xz)/max(abs(R.y),.02);
    float esc=smoothstep(.75,1.7,reach/(d*1.3+.25));
    reflectedLight.indirectSpecular*=esc*.75*uGlassT;
    reflectedLight.directDiffuse*=uGlassT; reflectedLight.directSpecular*=uGlassT;
    float lit=kLit(fi,vWP.xz);
    vec3 lc=kLightTone(fi)*(im==2?uGlowP.w*vec3(1.,.9,.76):vec3(uGlowP.x));
    float lo=wn.y>.5?1.:(wn.y<-.5?.42:.74);
    gExtra+=diffuseColor.rgb*(1.-metalnessFactor)*lc*lit*lo*gAO*(im==2?1.:(.75+.25*smoothstep(0.,3.,d)));
    if(uSurf.z>.5&&uSurf.z<1.5) gExtra+=vec3(5.)*lc*lit;
    if(uSurf.z>2.5) gExtra+=diffuseColor.rgb*uEmis*.5;
  } else if(im==3){
    // soffit: bright near the facade line, dim towards the lobby core
    float d=max(kInside(vWP.xz,0.),0.);
    float day=.52*exp(-d/3.4)+.13*exp(-d/12.)+.02;
    reflectedLight.indirectDiffuse*=day*gAO; reflectedLight.indirectSpecular*=day*1.1;
    gExtra+=diffuseColor.rgb*uGlowP.w*vec3(1.,.9,.76)*.34;
  } else {
    // outdoor contact shading around the base, from the plan distance field
    float dOut=-mix(kSdf(vWP.xz).r,kSdf(vWP.xz).g,uSdfXf.w);
    float ao=1.;
    if(vWP.y<uLobby.z+.35&&wn.y>.4){
      float under=smoothstep(.4,-2.2,dOut);
      ao=1.-.42*exp(-max(dOut,0.)/6.)-.2*exp(-max(dOut,0.)/1.3)-.24*under;
    } else if(vWP.y<uLobby.y&&dOut<.3) ao=mix(.42,1.,smoothstep(-2.6,.3,dOut));
    reflectedLight.indirectDiffuse*=ao*gAO; reflectedLight.indirectSpecular*=mix(ao,1.,.25)*gAO;
    if(uLobby.w>.01&&vWP.y<26.){
      vec3 e=vec3(0.);
      for(int i=0;i<16;i++){
        if(i>=uLampN) break;
        vec3 L=uLamps[i].xyz-vWP; float d2=dot(L,L); L*=inversesqrt(d2);
        e+=uLampCol*uLamps[i].w*max(dot(wn,L),0.)*smoothstep(.05,.75,L.y)/(d2+1.5);
      }
      // light spilling out of the lobby
      float sp=exp(-max(dOut+uLobby.x*.6,0.)/4.2)*smoothstep(9.,0.,vWP.y-uLobby.z);
      e+=vec3(1.,.84,.62)*uGlowP.w*sp*(.55+.45*max(wn.y,0.))*.8;
      gExtra+=diffuseColor.rgb*(1.-metalnessFactor*.6)*e*.3183;
    }
  }
  if(uSurf.z>1.5) gExtra+=uEmis;
  if(uKind==10){
    // light through leaves
    float bl=max(dot(-wn,uSunDir),0.);
    gExtra+=diffuseColor.rgb*vec3(1.25,1.35,.5)*uSunCol*bl*.12;
  }
}
`;
