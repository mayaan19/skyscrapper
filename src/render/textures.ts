import * as THREE from 'three';

/** Procedural, tileable PBR sets baked on the GPU: albedo + roughness, and normal + height + cavity. */
export type TexId =
  | 'concrete' | 'boards' | 'granite' | 'limestone' | 'travertine' | 'paint' | 'asphalt' | 'gravel'
  | 'paver' | 'basalt' | 'screed' | 'wood' | 'brushed' | 'veneer' | 'carpet' | 'fabric' | 'leather' | 'marble' | 'terrazzo' | 'plaster';

export interface TexSet { a: THREE.Texture; b: THREE.Texture; tile: number }

const DEFS: Record<TexId, { type: number; tile: number }> = {
  concrete: { type: 0, tile: 2.4 }, boards: { type: 1, tile: 2.4 }, granite: { type: 2, tile: 0.9 },
  limestone: { type: 3, tile: 2 }, travertine: { type: 4, tile: 2 }, paint: { type: 5, tile: 1.6 },
  asphalt: { type: 6, tile: 1.1 }, gravel: { type: 7, tile: 1.3 }, paver: { type: 8, tile: 1.2 },
  basalt: { type: 9, tile: 1.2 }, screed: { type: 10, tile: 4.2 }, wood: { type: 11, tile: 1.6 },
  brushed: { type: 12, tile: 0.8 },
  veneer: { type: 13, tile: 2.1 }, carpet: { type: 14, tile: 0.62 }, fabric: { type: 15, tile: 0.3 }, leather: { type: 16, tile: 0.55 },
  marble: { type: 17, tile: 3.4 }, terrazzo: { type: 18, tile: 1.3 }, plaster: { type: 19, tile: 1.4 },
};

const NOISE = /* glsl */ `
precision highp float;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p,vec2 per){
  vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  vec2 a=mod(i,per), b=mod(i+1.,per);
  return mix(mix(h1(a),h1(vec2(b.x,a.y)),f.x),mix(h1(vec2(a.x,b.y)),h1(b),f.x),f.y);
}
float fb(vec2 u,vec2 per,int o){
  float s=0.,a=.5,t=0.; vec2 p=u*per;
  for(int i=0;i<8;i++){ if(i>=o) break; s+=a*vn(p+float(i)*0.,per); t+=a; a*=.5; p*=2.; per*=2.; }
  return s/t;
}
// F1, F2, id
vec3 vo(vec2 u,float n){
  vec2 p=u*n, i=floor(p), f=p-i; float a=8.,b=8.,id=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec2 g=vec2(x,y), c=mod(i+g,n), o=h2(c+n*1.7); float d=length(g+o-f);
    if(d<a){ b=a; a=d; id=h1(c+n*3.1); } else if(d<b) b=d;
  }
  return vec3(a,b,id);
}
`;

const BAKE = /* glsl */ `
${NOISE}
uniform int uType;
in vec2 vUv;
layout(location=0) out vec4 oA;
layout(location=1) out vec4 oH;
void main(){
  vec2 u=vUv; vec3 c=vec3(1.); float r=.8, h=0.;
  if(uType==0||uType==1){
    float lo=fb(u,vec2(4.),4), mi=fb(u+.31,vec2(18.),4), fi=vn(u*256.,vec2(256.));
    vec3 v=vo(u,34.); float hole=(1.-smoothstep(.05,.05+.24*fract(v.z*7.),v.x))*step(.72,v.z);
    vec3 v2=vo(u+.5,90.); hole=max(hole,(1.-smoothstep(.08,.26,v2.x))*step(.86,v2.z)*.7);
    float t=.9+.2*(lo-.5)+.13*(mi-.5)+.05*(fi-.5);
    c=vec3(t)*mix(vec3(1.02,1.,.97),vec3(.97,.99,1.02),mi);
    h=mi*.0007+fi*.00022-hole*.0024; r=.8+.12*(mi-.5)+.05*fi;
    if(uType==1){
      float n=20., b=floor(u.x*n), x=fract(u.x*n);
      float id=h1(vec2(b,3.)), id2=h1(vec2(b,9.));
      float gr=fb(vec2(u.x,u.y+id*3.),vec2(190.,5.),3), kn=vo(vec2(u.x,u.y*.34+id),12.).x;
      float e=min(x,1.-x);
      float lap=smoothstep(.0,.07,e);
      float lift=min(fract(u.y*2.),1.-fract(u.y*2.));
      c*=(.88+.22*id)*(.92+.16*gr); c*=mix(.7,1.,lap); c*=mix(.74,1.,smoothstep(0.,.006,lift));
      h+=(id2-.5)*.0032+gr*.0011+(1.-lap)*.0022-(1.-smoothstep(0.,.005,lift))*.004;
      h+=smoothstep(.1,.02,kn)*.0009; r+=.05;
    }
    c*=1.-hole*.32;
  } else if(uType==2){
    vec3 g=vo(u,74.), g2=vo(u+.37,150.); float lo=fb(u,vec2(5.),4);
    float k=g.z, q=g2.z;
    c=k<.46?vec3(1.12,1.08,1.05):k<.74?vec3(.93,.9,.88):k<.87?vec3(1.3,1.27,1.24):vec3(.42,.42,.44);
    c=mix(c,q<.8?vec3(1.02):vec3(.36,.37,.39),.34); c*=.95+.1*lo;
    float gb=smoothstep(.0,.12,g.y-g.x);
    h=(g.z-.5)*.00035*gb+g2.z*.00016; r=.5+.2*step(.87,k)+.12*(q-.5)+.08*lo;
  } else if(uType==3){
    float lo=fb(u,vec2(3.),5), bed=fb(u,vec2(3.,22.),4), fi=vn(u*300.,vec2(300.));
    vec3 v=vo(u,60.), w=vo(u*1.+.2,26.);
    float pit=(1.-smoothstep(.06,.3,v.x))*step(.84,v.z), sh=smoothstep(.02,.0,abs(w.x-.33*w.z-.1))*step(.8,w.z);
    c=vec3(.99)+.13*(lo-.5)+.13*(bed-.5)+.05*(fi-.5); c*=mix(vec3(1.02,1.,.965),vec3(.97,.985,1.),bed);
    c+=sh*.06; c*=1.-pit*.2; h=bed*.0005+fi*.00016-pit*.0015; r=.76+.1*(bed-.5)+.05*fi;
  } else if(uType==4){
    float wv=fb(u,vec2(3.),4)*.07;
    float bd=fb(vec2(u.x,u.y+wv),vec2(2.,30.),4), b2=fb(vec2(u.x,u.y+wv*.7),vec2(3.,8.),3);
    float pit=smoothstep(.66,.74,fb(vec2(u.x,u.y+wv),vec2(26.,120.),2))*smoothstep(.48,.62,bd);
    c=mix(vec3(1.07,1.04,.99),vec3(.86,.8,.72),smoothstep(.35,.72,bd))*(.92+.16*b2);
    c*=1.-pit*.36; h=bd*.0003-pit*.0022; r=.58+.16*(bd-.5)+pit*.3;
  } else if(uType==5){
    float op=fb(u,vec2(90.),2), lo=fb(u,vec2(3.),3), md=fb(u,vec2(11.),3);
    c=vec3(1.)+.018*(lo-.5)+.014*(md-.5); h=op*.00004+lo*.0011; r=.82+.2*(md-.5)+.06*(op-.5);
  } else if(uType==6){
    vec3 v=vo(u,82.), w=vo(u+.4,170.); float lo=fb(u,vec2(4.),5);
    float st=smoothstep(.48,.16,v.x);
    vec3 s=mix(vec3(.62),vec3(1.7,1.62,1.5),v.z*v.z); s*=mix(vec3(1.),vec3(1.12,1.,.9),step(.7,fract(v.z*9.)));
    c=mix(vec3(.62),s,st*.72)*(.82+.36*lo); c*=.9+.2*w.z;
    h=st*.0021+smoothstep(.5,.1,w.x)*.0007; r=.88+.08*(1.-st)-.06*v.z;
  } else if(uType==7){
    vec3 v=vo(u,30.), w=vo(u+.33,52.); float e=v.y-v.x, lo=fb(u,vec2(4.),4);
    float dome=smoothstep(0.,.42,e);
    vec3 s=mix(vec3(.66,.65,.63),vec3(1.32,1.27,1.18),v.z); s*=.9+.2*w.z;
    c=s*mix(.3,1.,smoothstep(0.,.2,e))*(.86+.28*lo); h=sqrt(dome)*.013; r=.86;
  } else if(uType==8){
    float lo=fb(u,vec2(5.),4), fi=vn(u*330.,vec2(330.)); vec3 v=vo(u,120.);
    float pit=(1.-smoothstep(.08,.3,v.x))*step(.86,v.z);
    c=vec3(.97)+.12*(lo-.5)+.15*(fi-.5); c=mix(c,c*vec3(.66,.64,.62),step(.9,fract(v.z*5.))*.5); c*=1.-pit*.3;
    h=fi*.0004-pit*.0012+lo*.0004; r=.86+.08*(fi-.5);
  } else if(uType==9){
    float lo=fb(u,vec2(5.),5), fi=vn(u*300.,vec2(300.)); vec3 v=vo(u,96.);
    float pit=(1.-smoothstep(.04,.22,v.x))*step(.82,v.z);
    c=vec3(.98)+.22*(lo-.5)+.16*(fi-.5); c*=1.-pit*.35; h=fi*.0003-pit*.0014; r=.66+.16*(lo-.5)+.06*fi;
  } else if(uType==10){
    float lo=fb(u,vec2(3.),5), md=fb(u+.2,vec2(13.),4), fi=vn(u*420.,vec2(420.));
    float w=fb(u,vec2(6.),4);
    float cr=abs(fb(u+.13,vec2(4.),5)-.5);
    float crack=smoothstep(.0035,.0,cr)*smoothstep(.55,.7,w);
    c=vec3(.96)+.3*(lo-.5)+.16*(md-.5)+.03*(fi-.5); c*=1.-crack*.4;
    h=lo*.0006+md*.0002-crack*.0012; r=.5+.3*(md-.5)+.22*(lo-.5);
  } else if(uType==11){
    float g=fb(vec2(u.x,u.y+fb(u,vec2(2.,4.),3)*.05),vec2(3.,70.),4), f=fb(u,vec2(14.,300.),2);
    c=mix(vec3(.72,.66,.6),vec3(1.2,1.15,1.08),g)*(.9+.2*f); h=g*.0006+f*.0003; r=.62+.2*(g-.5);
  } else if(uType==13){
    // sliced veneer: cathedral figure, fine pores along the grain
    float w=fb(u,vec2(2.,3.),4), fig=fb(vec2(u.x,u.y+w*.11),vec2(2.,17.),4), rg=.5+.5*sin((u.y*13.+w*5.+fig*2.)*6.2831853);
    float po=vn(vec2(u.x*46.,u.y*620.),vec2(46.,620.)), f=fb(u,vec2(9.,210.),3);
    c=mix(vec3(.8,.76,.72),vec3(1.16,1.13,1.08),fig*.6+rg*.22+f*.18); c*=1.-.2*smoothstep(.66,.95,po); h=fig*.0001+f*.00016-smoothstep(.7,.95,po)*.00022; r=.52+.16*(f-.5)+.1*(1.-fig);
  } else if(uType==14){
    // tufted loop pile
    vec3 v=vo(u,104.); float lo=fb(u,vec2(5.),4), ln=.5+.5*sin(u.x*6.2831853*52.), id=v.z;
    c=vec3(.72+.42*smoothstep(.55,.05,v.x))*(.86+.26*id)*(.9+.2*lo)*(.94+.08*ln); h=smoothstep(.6,.05,v.x)*.0022+ln*.0004; r=.97;
  } else if(uType==15){
    // plain weave with slubby yarns
    vec2 q=u*vec2(72.); vec2 i=floor(q), f=fract(q)-.5; float ch=mod(i.x+i.y,2.);
    float a=ch<.5?sqrt(max(0.,1.-4.*f.y*f.y)):sqrt(max(0.,1.-4.*f.x*f.x)), b=ch<.5?1.-1.4*f.x*f.x:1.-1.4*f.y*f.y;
    float y=h1(vec2(ch<.5?i.y:i.x,ch*7.)), n=vn(u*300.,vec2(300.));
    c=vec3(.6+.42*a*b)*(.88+.22*y)*(.93+.14*n); h=a*b*.0009; r=.94+.06*n;
  } else if(uType==16){
    vec3 v=vo(u,38.), w=vo(u+.3,84.); float lo=fb(u,vec2(5.),4); float e=smoothstep(.0,.16,v.y-v.x)*.7+smoothstep(.0,.2,w.y-w.x)*.3;
    c=vec3(.86+.2*e)*(.9+.2*lo); h=e*.00042; r=.42+.2*(1.-e)+.16*(lo-.5);
  } else if(uType==17){
    // calacatta: soft clouds, broad and hairline veins
    vec2 w=vec2(fb(u,vec2(3.),5),fb(u+.37,vec2(3.),5))-.5; float a=abs(fb(u+w*.32,vec2(2.,3.),6)-.5), b=abs(fb(u+.21+w*.5,vec2(5.,4.),6)-.5), cl=fb(u+w*.2,vec2(4.),5);
    float m=smoothstep(.055,.0,a)*.75*smoothstep(.35,.6,cl)+smoothstep(.014,.0,a)*.5+smoothstep(.012,.0,b)*.42*smoothstep(.4,.7,cl);
    c=vec3(1.08,1.075,1.06)-.14*(1.-cl); c=mix(c,vec3(.5,.5,.52),clamp(m,0.,1.)*.72); h=0.; r=.2+.08*m+.05*(cl-.5);
  } else if(uType==18){
    vec3 v=vo(u,21.), w=vo(u+.41,47.), z=vo(u+.17,96.); float cv=smoothstep(.06,.0,v.x-.13-.2*fract(v.z*9.)), cw=smoothstep(.05,.0,w.x-.1-.2*fract(w.z*7.)), cz=smoothstep(.05,.0,z.x-.22*z.z);
    vec3 k1=v.z<.3?vec3(1.3,1.27,1.2):v.z<.55?vec3(.52,.5,.49):v.z<.8?vec3(1.02,.86,.7):vec3(.8,.84,.86), k2=w.z<.5?vec3(1.22,1.2,1.16):w.z<.8?vec3(.58,.57,.57):vec3(.95,.8,.66);
    c=vec3(.98,.965,.94)*(.95+.1*fb(u,vec2(9.),3)); c=mix(c,vec3(.72),cz*.6); c=mix(c,k2,cw); c=mix(c,k1,cv); h=0.; r=.3-.06*cv;
  } else if(uType==19){
    float op=fb(u,vec2(130.),3), lo=fb(u,vec2(3.),4), ro=fb(vec2(u.x,u.y),vec2(60.,16.),3);
    c=vec3(1.)+.025*(lo-.5)+.012*(ro-.5); h=op*.00012+lo*.0009; r=.9+.08*(op-.5);
  } else {
    float s=fb(u,vec2(3.,260.),3), l=fb(u,vec2(4.),3);
    c=vec3(.98)+.05*(s-.5)+.03*(l-.5); h=s*.00006+l*.0003; r=.8+.42*(s-.5)+.16*(l-.5);
  }
  oA=vec4(clamp(c*.6,0.,1.),clamp(r,0.,1.)); oH=vec4(h,0.,0.,1.);
}`;

const DERIVE = /* glsl */ `
precision highp float;
uniform sampler2D tH;
uniform float uTile;
uniform float uRes;
in vec2 vUv;
out vec4 o;
float H(vec2 d){ return texture(tH,fract(vUv+d/uRes)).r; }
void main(){
  float e=uTile/uRes, c=H(vec2(0.));
  float dx=(H(vec2(1.,0.))-H(vec2(-1.,0.)))/(2.*e), dy=(H(vec2(0.,1.))-H(vec2(0.,-1.)))/(2.*e);
  float av=0.; for(int i=0;i<8;i++){ float a=float(i)*.7854; av+=H(vec2(cos(a),sin(a))*4.); av+=H(vec2(cos(a),sin(a))*9.); }
  av/=16.;
  float cav=clamp(1.-max(av-c,0.)*420.,.35,1.);
  vec3 n=normalize(vec3(-dx,-dy,1.));
  o=vec4(n.xy*.5+.5,clamp(c*40.+.5,0.,1.),cav);
}`;

const COPY = /* glsl */ `
precision highp float; uniform sampler2D tH; in vec2 vUv; out vec4 o; void main(){ o=texture(tH,vUv); }`;

const NOISE_TEX = /* glsl */ `
${NOISE}
in vec2 vUv; out vec4 o;
float st(float v){ return clamp((v-.5)*1.7+.5,0.,1.); }
void main(){
  vec2 u=vUv;
  float s=fb(u,vec2(48.,2.),4)*.7+fb(u+.21,vec2(110.,3.),3)*.3;
  o=vec4(st(fb(u,vec2(4.),6)),st(fb(u+.41,vec2(15.),5)),st(fb(u+.17,vec2(56.),3)),clamp((s-.5)*2.1+.5,0.,1.));
}`;

const VERT = /* glsl */ `out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;

export class TextureLab {
  sets = {} as Record<TexId, TexSet>;
  noise!: THREE.Texture;
  private targets: THREE.WebGLRenderTarget[] = [];
  private byTex = new Map<THREE.Texture, THREE.WebGLRenderTarget>();
  private renderer: THREE.WebGLRenderer;
  private size: number;

  constructor(renderer: THREE.WebGLRenderer, size: number) {
    this.renderer = renderer;
    this.size = size;
    this.bake();
  }

  private bake() {
    const { renderer, size } = this;
    const scene = new THREE.Scene(), cam = new THREE.Camera();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const quad = new THREE.Mesh(geo);
    quad.frustumCulled = false;
    scene.add(quad);
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader, uniforms, glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
    });
    const final = (srgb = false) => {
      const t = new THREE.WebGLRenderTarget(size, size, {
        generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false,
        anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
      });
      void srgb;
      this.targets.push(t);
      this.byTex.set(t.texture, t);
      return t;
    };
    const draw = (m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget) => {
      quad.material = m;
      renderer.setRenderTarget(t);
      renderer.render(scene, cam);
    };
    const mrt = new THREE.WebGLRenderTarget(size, size, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const bakeM = mat(BAKE, { uType: { value: 0 } });
    const der = mat(DERIVE, { tH: { value: mrt.textures[1] }, uTile: { value: 1 }, uRes: { value: size } });
    const cpy = mat(COPY, { tH: { value: mrt.textures[0] } });
    for (const id of Object.keys(DEFS) as TexId[]) {
      const d = DEFS[id];
      bakeM.uniforms.uType.value = d.type;
      der.uniforms.uTile.value = d.tile;
      draw(bakeM, mrt);
      const a = final(), b = final();
      draw(cpy, a);
      draw(der, b);
      this.sets[id] = { a: a.texture, b: b.texture, tile: d.tile };
    }
    const n = final();
    const nm = mat(NOISE_TEX, {});
    draw(nm, n);
    this.noise = n.texture;
    renderer.setRenderTarget(null);
    mrt.dispose(); bakeM.dispose(); der.dispose(); cpy.dispose(); nm.dispose(); geo.dispose();
  }

  /** Reads a baked set back to canvases for glTF export. */
  toCanvas(tex: THREE.Texture, map: (r: number, g: number, b: number, a: number) => [number, number, number], size = 512): HTMLCanvasElement {
    const t = this.byTex.get(tex)!;
    const S = this.size, buf = new Uint8Array(S * S * 4);
    this.renderer.readRenderTargetPixels(t, 0, 0, S, S, buf);
    const cv = document.createElement('canvas');
    const N = Math.min(size, S), k = S / N;
    cv.width = cv.height = N;
    const g = cv.getContext('2d')!, img = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (Math.floor((N - 1 - y) * k) * S + Math.floor(x * k)) * 4, o = (y * N + x) * 4;
      const [r, gg, b] = map(buf[i] / 255, buf[i + 1] / 255, buf[i + 2] / 255, buf[i + 3] / 255);
      img.data[o] = r * 255; img.data[o + 1] = gg * 255; img.data[o + 2] = b * 255; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return cv;
  }

  dispose() { this.targets.forEach((t) => t.dispose()); }
}

/** Atlas of eight abstract spray tags drawn from random strokes; no letters, words or marks of anyone. */
export function graffitiAtlas(seed: number): THREE.CanvasTexture {
  const W = 1024, H = 1024, cw = 512, ch = 256;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  let s = (seed * 9301 + 49297) >>> 0;
  const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const pal = ['#15171a', '#e9e6df', '#b3202c', '#1d4f9e', '#1f8a5b', '#e0a21a', '#7b3aa0', '#e2622a', '#2aa3b8'];
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 8; i++) {
    const x0 = (i % 2) * cw, y0 = Math.floor(i / 2) * ch;
    g.save();
    g.beginPath(); g.rect(x0 + 2, y0 + 2, cw - 4, ch - 4); g.clip();
    const main = pal[Math.floor(r() * pal.length)], edge = pal[Math.floor(r() * 2)];
    const n = 4 + Math.floor(r() * 4), bubble = i % 3 !== 2;
    const path: [number, number][][] = [];
    for (let k = 0; k < n; k++) {
      // each glyph is a closed looping scribble
      const cx = x0 + 70 + ((cw - 140) * (k + 0.5)) / n, cy = y0 + ch / 2 + (r() - 0.5) * 26;
      const pts: [number, number][] = [];
      const m = 4 + Math.floor(r() * 3);
      for (let q = 0; q < m; q++) pts.push([cx + (r() - 0.5) * (cw / n) * 1.25, cy + (q / (m - 1) - 0.5) * (ch - 96) * (q % 2 ? 1 : -1) + (r() - 0.5) * 34]);
      path.push(pts);
    }
    const trace = (dx = 0, dy = 0) => {
      for (const pts of path) {
        g.beginPath();
        g.moveTo(pts[0][0] + dx, pts[0][1] + dy);
        for (let q = 1; q < pts.length; q++) {
          const a = pts[q - 1], b = pts[q];
          g.quadraticCurveTo(a[0] + (b[1] - a[1]) * 0.35 + dx, a[1] - (b[0] - a[0]) * 0.35 + dy, b[0] + dx, b[1] + dy);
        }
        g.stroke();
      }
    };
    if (bubble) {
      g.strokeStyle = edge; g.lineWidth = 42; trace(5, 6);
      g.strokeStyle = main; g.lineWidth = 27; trace();
      g.globalAlpha = 0.5; g.strokeStyle = '#ffffff'; g.lineWidth = 4; trace(-6, -7); g.globalAlpha = 1;
    } else { g.strokeStyle = main; g.lineWidth = 9 + r() * 6; trace(); }
    // soft overspray and drips
    for (let k = 0; k < 420; k++) {
      const p = path[Math.floor(r() * n)], q = p[Math.floor(r() * p.length)], a = r() * 6.28, d = Math.pow(r(), 0.5) * 62;
      g.globalAlpha = 0.05 + r() * 0.22; g.fillStyle = r() < 0.7 ? main : edge;
      g.beginPath(); g.arc(q[0] + Math.cos(a) * d, q[1] + Math.sin(a) * d, 0.6 + r() * 1.6, 0, 6.3); g.fill();
    }
    g.globalAlpha = 0.85; g.strokeStyle = main;
    for (let k = 0; k < 7; k++) {
      const p = path[Math.floor(r() * n)], q = p[Math.floor(r() * p.length)];
      g.lineWidth = 1.5 + r() * 2.4; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(q[0] + (r() - 0.5) * 3, Math.min(y0 + ch - 8, q[1] + 20 + r() * 74)); g.stroke();
    }
    g.restore();
  }
  // uneven paint coverage
  g.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 9000; k++) { g.globalAlpha = r() * 0.35; g.fillRect(r() * W, r() * H, 1 + r() * 2.5, 1 + r() * 2.5); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
