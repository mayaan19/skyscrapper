import * as THREE from 'three';

const VERT = /* glsl */ `out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;

const DEPTH = /* glsl */ `
uniform sampler2D tDepth; uniform vec4 uCam; // near, far, tan half fov x, y
float ld(vec2 u){ float z=texture(tDepth,u).r*2.-1.; return 2.*uCam.x*uCam.y/(uCam.y+uCam.x-z*(uCam.y-uCam.x)); }
vec3 vp(vec2 u){ float d=ld(u); return vec3((u*2.-1.)*uCam.zw*d,-d); }
`;

const AO = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o;
${DEPTH}
uniform vec2 uPx; uniform float uFrame; uniform int uN;
void main(){
  float raw=texture(tDepth,vUv).r;
  if(raw>=1.){ o=vec4(1.); return; }
  vec3 P=vp(vUv);
  vec3 r=vp(vUv+vec2(uPx.x,0.))-P, l=P-vp(vUv-vec2(uPx.x,0.)), t=vp(vUv+vec2(0.,uPx.y))-P, b=P-vp(vUv-vec2(0.,uPx.y));
  vec3 dx=abs(r.z)<abs(l.z)?r:l, dy=abs(t.z)<abs(b.z)?t:b;
  vec3 N=normalize(cross(dx,dy));
  float R=clamp(-P.z*.032,.32,5.);
  float a0=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy+uFrame*5.588238,vec2(.06711056,.00583715))));
  float rs=R/(-P.z*uCam.w)*.5;
  vec2 asp=vec2(uCam.w/uCam.z,1.);
  float s=0., bias=.012+.0016*-P.z/ (1.+-P.z*.004);
  for(int i=0;i<20;i++){
    if(i>=uN) break;
    float k=(float(i)+.5)/float(uN), q=a0+float(i)*2.399963*1.7;
    vec2 u=vUv+vec2(cos(q),sin(q))*asp*rs*k;
    vec3 v=vp(u)-P;
    float vv=dot(v,v), vn=dot(v,N)-bias;
    float f=max(R*R-vv,0.)/(R*R);
    s+=f*f*max(vn,0.)/(sqrt(vv)*.5+.05*R+.004)*.62;
  }
  float ao=clamp(1.-s*2.7/float(uN),0.,1.);
  o=vec4(ao,0.,0.,1.);
}`;

const BLUR = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o;
${DEPTH}
uniform sampler2D tAO; uniform vec2 uDir;
void main(){
  float d=ld(vUv), s=texture(tAO,vUv).r*.24, w=.24;
  for(int i=1;i<=3;i++){
    float g=i==1?.19:i==2?.11:.05;
    for(int k=-1;k<=1;k+=2){
      vec2 u=vUv+uDir*float(i*k); float e=ld(u);
      float q=g*exp(-abs(e-d)/(d*.004+.02));
      s+=texture(tAO,u).r*q; w+=q;
    }
  }
  o=vec4(s/w,0.,0.,1.);
}`;

const DOWN = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst;
vec3 S(vec2 d){ vec3 c=min(texture(tSrc,vUv+d*uPx).rgb,vec3(40.)); if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=max(l-1.15,0.)/max(l,1e-4); c/=1.+l*.05; } return c; }
void main(){ o=vec4((S(vec2(-1.,-1.))+S(vec2(1.,-1.))+S(vec2(-1.,1.))+S(vec2(1.,1.)))*.18+(S(vec2(0.))*.28),1.); }`;
const UP = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D tSrc,tBase; uniform vec2 uPx;
void main(){
  vec3 c=vec3(0.);
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ float w=(2.-abs(float(x)))*(2.-abs(float(y)))/16.; c+=w*texture(tSrc,vUv+vec2(x,y)*uPx).rgb; }
  o=vec4(texture(tBase,vUv).rgb+c*.82,1.);
}`;

const GRADE = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o;
${DEPTH}
uniform sampler2D tHdr,tAO,tBloom,tAtmo;
uniform mat4 uCamW; uniform vec3 uCamP, uSunDir; uniform vec4 uFog; // density, height falloff, night, bloom
uniform float uExposure; uniform vec3 uFogNight;
vec3 aces(vec3 v){ vec3 a=v*(v+.0245786)-.000090537, b=v*(.983729*v+.4329510)+.238081; return a/b; }
vec3 tone(vec3 c){
  const mat3 I=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
  const mat3 O=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  return clamp(O*aces(I*c),0.,1.);
}
void main(){
  vec3 c=texture(tHdr,vUv).rgb;
  float raw=texture(tDepth,vUv).r;
  if(raw<1.){
    float ao=texture(tAO,vUv).r;
    float l=dot(c,vec3(.3,.59,.11));
    ao=mix(ao,1.,smoothstep(.25,2.2,l)*.62);          // keep sunlit surfaces clean
    c*=mix(vec3(ao),vec3(1.),vec3(.0,.015,.03)*(1.-ao));
    vec3 P=vp(vUv), w=(uCamW*vec4(P,1.)).xyz, d=w-uCamP; float t=length(d); d/=t;
    // exponential height fog, integrated along the ray
    float k=uFog.y, dy=d.y*k; float q=abs(dy)<1e-5?t:(1.-exp(-dy*t))/dy;
    float f=1.-exp(-uFog.x*exp(-max(uCamP.y,0.)*k)*q);
    vec2 s=normalize(uSunDir.xz+1e-5), h=normalize(d.xz+1e-6);
    vec3 fc=texture(tAtmo,vec2(acos(clamp(dot(s,h),-1.,1.))/3.14159*.984+.008,.12)).rgb+uFogNight;
    c=mix(c,fc,clamp(f,0.,1.));
  }
  c+=texture(tBloom,vUv).rgb*uFog.w;
  c=tone(c*uExposure/.6);
  o=vec4(c,1.);
}`;

const ACC = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D tNew,tOld; uniform float uK;
void main(){ o=vec4(mix(texture(tOld,vUv).rgb,texture(tNew,vUv).rgb,uK),1.); }`;

const OUT = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uSharp;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec3 c=texture(tSrc,vUv).rgb;
  vec3 n=texture(tSrc,vUv+vec2(0.,uPx.y)).rgb+texture(tSrc,vUv-vec2(0.,uPx.y)).rgb+texture(tSrc,vUv+vec2(uPx.x,0.)).rgb+texture(tSrc,vUv-vec2(uPx.x,0.)).rgb;
  c=clamp(c+(c-n*.25)*uSharp,0.,1.);
  vec2 q=vUv-.5; c*=1.-dot(q,q)*.34;
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,1.06);
  c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
  c+=(h(gl_FragCoord.xy)-.5)/255.;
  o=vec4(c,1.);
}`;

const LEVELS = 5;

/** HDR frame -> depth based AO -> fog -> bloom -> ACES, then progressive accumulation while the camera rests. */
export class Post {
  hdr!: THREE.WebGLRenderTarget;
  private ao: THREE.WebGLRenderTarget[] = [];
  private bloom: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private ldr!: THREE.WebGLRenderTarget;
  private acc: THREE.WebGLRenderTarget[] = [];
  private flip = 0;
  samples = 0;
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private quad: THREE.Mesh;
  private m: Record<string, THREE.ShaderMaterial>;
  private w = 0;
  private h = 0;
  aoTaps = 12;
  halfAO = true;
  readonly env = {
    tAtmo: { value: null as THREE.Texture | null }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uFog: { value: new THREE.Vector4(0, 0.004, 0, 0.1) }, uExposure: { value: 1 }, uFogNight: { value: new THREE.Color(0, 0, 0) },
  };
  private camU = { value: new THREE.Vector4() };
  private renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const mk = (fragmentShader: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader, uniforms: u, glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    const t = () => ({ value: null as THREE.Texture | null }), v = () => ({ value: new THREE.Vector2() });
    this.m = {
      ao: mk(AO, { tDepth: t(), uCam: this.camU, uPx: v(), uFrame: { value: 0 }, uN: { value: 12 } }),
      blur: mk(BLUR, { tDepth: t(), uCam: this.camU, tAO: t(), uDir: v() }),
      down: mk(DOWN, { tSrc: t(), uPx: v(), uFirst: { value: 0 } }),
      up: mk(UP, { tSrc: t(), tBase: t(), uPx: v() }),
      grade: mk(GRADE, { ...this.env, tDepth: t(), uCam: this.camU, tHdr: t(), tAO: t(), tBloom: t(), uCamW: { value: new THREE.Matrix4() }, uCamP: { value: new THREE.Vector3() } }),
      acc: mk(ACC, { tNew: t(), tOld: t(), uK: { value: 1 } }),
      out: mk(OUT, { tSrc: t(), uPx: v(), uSharp: { value: 0.12 } }),
    };
  }

  setSize(w: number, h: number, msaa: number) {
    if (w === this.w && h === this.h && this.hdr?.samples === msaa) return;
    this.free();
    this.w = w; this.h = h;
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: msaa, depthTexture });
    const rt = (ww: number, hh: number, type: THREE.TextureDataType = THREE.HalfFloatType) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(ww)), Math.max(1, Math.round(hh)), { type, depthBuffer: false });
    const k = this.halfAO ? 0.5 : 1;
    this.ao = [rt(w * k, h * k, THREE.UnsignedByteType), rt(w * k, h * k, THREE.UnsignedByteType)];
    for (let i = 0; i < LEVELS; i++) {
      this.bloom.push(rt(w / 2 ** (i + 1), h / 2 ** (i + 1)));
      if (i < LEVELS - 1) this.up.push(rt(w / 2 ** (i + 1), h / 2 ** (i + 1)));
    }
    this.ldr = rt(w, h); this.acc = [rt(w, h), rt(w, h)];
    this.samples = 0;
  }

  private pass(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(t);
    this.renderer.render(this.scene, this.cam);
  }

  /** Call after the scene was rendered into `hdr`. */
  run(cam: THREE.PerspectiveCamera, frame: number, accumulate: boolean) {
    const { m, w, h } = this, th = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom;
    this.camU.value.set(cam.near, cam.far, th * cam.aspect, th);
    const depth = this.hdr.depthTexture;
    m.ao.uniforms.tDepth.value = depth; m.ao.uniforms.uFrame.value = accumulate ? frame % 64 : 0; m.ao.uniforms.uN.value = this.aoTaps;
    m.ao.uniforms.uPx.value.set(1 / w, 1 / h);
    this.pass(m.ao, this.ao[0]);
    m.blur.uniforms.tDepth.value = depth;
    m.blur.uniforms.tAO.value = this.ao[0].texture; m.blur.uniforms.uDir.value.set(1 / this.ao[0].width, 0);
    this.pass(m.blur, this.ao[1]);
    m.blur.uniforms.tAO.value = this.ao[1].texture; m.blur.uniforms.uDir.value.set(0, 1 / this.ao[0].height);
    this.pass(m.blur, this.ao[0]);

    let src = this.hdr.texture, sw = w, sh = h;
    for (let i = 0; i < LEVELS; i++) {
      m.down.uniforms.tSrc.value = src; m.down.uniforms.uPx.value.set(1 / sw, 1 / sh); m.down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      this.pass(m.down, this.bloom[i]);
      src = this.bloom[i].texture; sw = this.bloom[i].width; sh = this.bloom[i].height;
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      m.up.uniforms.tSrc.value = src; m.up.uniforms.tBase.value = this.bloom[i].texture; m.up.uniforms.uPx.value.set(1 / sw, 1 / sh);
      this.pass(m.up, this.up[i]);
      src = this.up[i].texture; sw = this.up[i].width; sh = this.up[i].height;
    }
    const g = m.grade.uniforms;
    g.tDepth.value = depth; g.tHdr.value = this.hdr.texture; g.tAO.value = this.ao[0].texture; g.tBloom.value = src;
    g.uCamW.value.copy(cam.matrixWorld); g.uCamP.value.copy(cam.position);
    this.pass(m.grade, this.ldr);

    if (!accumulate) this.samples = 0;
    const a = this.acc[this.flip], b = this.acc[1 - this.flip];
    m.acc.uniforms.tNew.value = this.ldr.texture; m.acc.uniforms.tOld.value = a.texture; m.acc.uniforms.uK.value = 1 / (this.samples + 1);
    this.pass(m.acc, b);
    this.flip = 1 - this.flip;
    this.samples++;
    m.out.uniforms.tSrc.value = b.texture; m.out.uniforms.uPx.value.set(1 / w, 1 / h);
    m.out.uniforms.uSharp.value = this.samples > 3 ? 0.28 : 0.1;
    this.pass(m.out, null);
  }

  private free() {
    this.hdr?.depthTexture?.dispose(); this.hdr?.dispose(); this.ldr?.dispose();
    [...this.ao, ...this.bloom, ...this.up, ...this.acc].forEach((t) => t.dispose());
    this.ao = []; this.bloom = []; this.up = []; this.acc = [];
  }
  dispose() { this.free(); Object.values(this.m).forEach((x) => x.dispose()); this.quad.geometry.dispose(); }
}
