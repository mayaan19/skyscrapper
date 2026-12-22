import * as THREE from 'three';

const SKY = /* glsl */ `
uniform sampler2D tAtmo;
uniform vec3 uSunDir, uSunCol, uSkyIrr, uMoonDir;
uniform vec4 uSkyP;    // cloud cover, seed, night, haze
uniform vec4 uCity;    // amount, height scale, 1 = background pass, city glow
varying vec3 vDir;
float h11(float n){ return fract(sin(n*127.1+3.7)*43758.5453); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+1.),f.x),f.y); }
float fb(vec2 p,int o){ float a=.5,s=0.; mat2 m=mat2(.8,.6,-.6,.8); for(int i=0;i<7;i++){ if(i>=o) break; s+=a*vn(p); p=m*p*2.07+11.3; a*=.5; } return s; }
vec3 atmo(vec3 d){
  float el=asin(clamp(d.y,0.,1.));
  vec2 s=normalize(uSunDir.xz+vec2(1e-5)), q=normalize(d.xz+vec2(1e-6));
  float az=acos(clamp(dot(s,q),-1.,1.))/3.14159265;
  return texture2D(tAtmo,vec2(az,sqrt(el/1.5707963))*(63./64.)+.5/64.).rgb;
}
vec3 nightSky(vec3 d){
  vec3 c=mix(vec3(.0105,.0135,.024),vec3(.0024,.0042,.011),smoothstep(0.,.7,d.y));
  c+=vec3(.045,.029,.016)*exp(-max(d.y,0.)*7.)*uCity.x;
  vec3 a=abs(d); vec2 u=a.y>max(a.x,a.z)?d.xz/a.y:(a.x>a.z?d.yz/a.x:d.xy/a.z);
  vec2 g=u*150., id=floor(g); float r=h21(id+floor(d.y*2.)*17.);
  vec2 o=vec2(h21(id+3.),h21(id+9.))*.7+.15;
  float st=smoothstep(.09,.0,length(fract(g)-o))*step(.988,r);
  c+=st*vec3(.8,.88,1.)*.55*smoothstep(.04,.35,d.y)*(.3+.7*h11(r*91.));
  float m=dot(d,uMoonDir); c+=vec3(.75,.8,.9)*smoothstep(.99991,.99995,m)*1.6+vec3(.05,.06,.085)*pow(max(m,0.),260.);
  return c;
}
/** Cumulus deck with a high cirrus veil, lit from the sun side. Returns premultiplied colour. */
vec4 clouds(vec3 d){
  if(d.y<.012||uSkyP.x<=.001) return vec4(0.);
  vec2 sd=normalize(uSunDir.xz+1e-5);
  float mu=max(dot(d,uSunDir),0.);
  vec2 p=d.xz/(d.y+.1)*.92+uSkyP.y;
  vec2 w=vec2(fb(p*.9+3.1,3),fb(p*.9+7.7,3))-.45;
  p+=w*.55;
  float cov=mix(.74,.36,uSkyP.x);
  float n=fb(p,7), n2=fb(p+sd*.16,5);
  float a=smoothstep(cov,cov+.24,n);
  float thick=smoothstep(cov+.04,cov+.42,n);
  float lit=clamp(.62+(n-n2)*2.6-thick*.34,0.,1.);
  float se=clamp(uSunDir.y*3.+.25,0.,1.);
  vec3 sun=uSunCol*(.3+.75*pow(mu,14.)*(1.-thick)), amb=uSkyIrr*.36;
  vec3 c=mix(amb*.92+uSunCol*.05*se,sun+amb,lit);
  // thin ice clouds
  vec2 q=d.xz/(d.y+.22)*vec2(.55,1.5)+uSkyP.y*2.;
  float ci=smoothstep(.5,.86,fb(q+fb(q*1.6,3)*.9,6))*.42*smoothstep(.0,.5,uSkyP.x+.18);
  vec3 cc=uSunCol*(.17+.3*pow(mu,6.))+amb*.55;
  float fade=smoothstep(.012,.17,d.y);
  a*=fade; ci*=fade;
  vec4 o=vec4(cc*ci,ci);
  o=vec4(c*a,a)+o*(1.-a);
  o.rgb+=nightSky(vec3(0.,1.,0.))*a*uSkyP.z*2.2;
  return o;
}
vec3 skyBase(vec3 d){
  vec3 c=atmo(d);
  if(uSkyP.z>0.) c+=nightSky(d)*uSkyP.z;
  vec4 k=clouds(d);
  c=c*(1.-k.a)+k.rgb;
  float hz=uSkyP.w*exp(-max(d.y,0.)*9.);
  vec3 h=atmo(vec3(d.x,.03,d.z)); if(uSkyP.z>0.) h+=nightSky(vec3(0.,.05,1.))*uSkyP.z;
  return mix(c,h,clamp(hz,0.,1.));
}
/** Hazy skyline in three depth layers so mirrored facades have something urban to reflect. */
vec3 skyline(vec3 d,vec3 c){
  if(uCity.x<.01||d.y>.36) return c;
  float el=atan(d.y,length(d.xz)), az=atan(d.x,d.z)/6.2831853+.5;
  vec3 hz=atmo(vec3(d.x,.035,d.z));
  if(uSkyP.z>0.) hz+=nightSky(vec3(0.,.04,1.))*uSkyP.z;
  vec2 sh=normalize(uSunDir.xz+1e-5), dh=normalize(d.xz+1e-6);
  float front=.5-.5*dot(sh,dh);
  float fe=max(fwidth(el),1e-5);
  for(int k=0;k<3;k++){
    float fk=float(k), n=floor(mix(330.,150.,fk/2.));
    float x=az*n; float id=floor(x), f=x-id;
    float fx=clamp(fwidth(x),1e-4,.5); if(fx>.4) fx=.02;
    float r=h11(id+fk*91.), r2=h11(id*1.7+fk*13.), r3=h11(id*2.3+fk*37.);
    float clump=.35+1.3*smoothstep(.35,.75,vn(vec2(az*22.+fk*5.,fk*3.)));
    float h=(.007+.026*r*r+.052*step(.9,r2)*r3)*clump*uCity.y*(1.+.45*fk);
    float hw=.5*mix(.62,1.,r3);
    float cx=abs(f-.5);
    float inx=1.-smoothstep(hw-fx,hw+fx*.2,cx);
    float base=.0055*uCity.y*(1.+.5*fk)*(.7+.6*vn(vec2(x*.35,fk)));
    float top=max(h*step(.5,inx+.001),base);
    float a=1.-smoothstep(top-fe*.7,top+fe*.7,el);
    if(a<=0.) continue;
    float vis=mix(.2,.62,fk/2.)*(1.-uSkyP.w*.55);
    float tone=mix(.13,.42,r2);
    vec3 lit=vec3(tone)*mix(vec3(1.03,1.,.95),vec3(.9,.97,1.05),r)*(uSunCol*(.07+.27*front)+uSkyIrr*.3);
    // window bands fade out with resolution
    float rows=smoothstep(.0012,.0004,fe);
    lit*=1.-.22*rows*step(.45,fract(el*620.));
    vec3 b=mix(hz,lit,vis);
    if(uSkyP.z>0.){
      vec2 g=vec2(f*9.,el*430.); float q=h21(floor(g)+id*3.1+fk*7.);
      float wn=step(.66,q)*step(.22,fract(g.x))*step(.35,fract(g.y));
      vec3 wc=mix(vec3(1.,.72,.4),vec3(.8,.9,1.),step(.7,h11(q*77.)));
      b+=wc*wn*uSkyP.z*uCity.w*(.1+.5*q)*vis*rows;
      b+=wc*.035*uSkyP.z*uCity.w*vis*(1.-rows);
    }
    c=mix(c,b,a*uCity.x);
  }
  return c;
}
/** What a downward ray sees in reflections: streets and roofs, greyed by distance. */
vec3 groundRef(vec3 d){
  vec2 q=d.xz/max(-d.y,.012)*150.;
  float dist=length(q);
  vec3 hz=atmo(vec3(d.x,.035,d.z)); if(uSkyP.z>0.) hz+=nightSky(vec3(0.,.04,1.))*uSkyP.z;
  vec2 g=q/62., id=floor(g), f=fract(g);
  float st=step(.17,f.x)*step(.13,f.y);
  float t=mix(.2,mix(.1,.42,h21(id+5.))*(.8+.4*h21(floor(g*4.))),uCity.x)*mix(.5,1.,mix(1.,st,uCity.x));
  float el=max(uSunDir.y,0.);
  vec3 c=vec3(t)*vec3(1.,.985,.95)*(uSunCol*el+uSkyIrr)*.3183;
  if(uSkyP.z>0.) c+=vec3(1.,.66,.34)*uSkyP.z*uCity.x*uCity.w*.05*(1.-st);
  return mix(c,hz,1.-exp(-dist/2600.));
}
`;

const VERT = /* glsl */ `
varying vec3 vDir;
void main(){ vDir=(modelMatrix*vec4(position,0.)).xyz; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(vDir,1.); gl_Position=p.xyww; gl_Position.z=p.w*.999999; }`;

const VIEW = /* glsl */ `
${SKY}
void main(){
  vec3 d=normalize(vDir), c;
  if(d.y<0.) c=skyBase(vec3(d.x,.004,d.z));
  else { c=skyBase(d); }
  c=skyline(vec3(d.x,max(d.y,.0),d.z),c);
  float s=dot(d,uSunDir);
  c+=uSunCol*(26.*smoothstep(.99994,.999978,s)+.5*pow(max(s,0.),1400.))*step(0.,d.y);
  gl_FragColor=vec4(min(c,vec3(60.)),1.);
}`;
const ENV = /* glsl */ `
${SKY}
void main(){
  vec3 d=normalize(vDir);
  vec3 c=d.y<0.?groundRef(d):skyline(d,skyBase(d));
  float s=dot(d,uSunDir);
  c+=uSunCol*.35*pow(max(s,0.),420.)*step(0.,d.y);
  gl_FragColor=vec4(min(c,vec3(24.)),1.);
}`;

export class Sky {
  readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  readonly cube: THREE.WebGLCubeRenderTarget;
  readonly uniforms = {
    tAtmo: { value: null as THREE.Texture | null },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color() },
    uSkyIrr: { value: new THREE.Color() },
    uMoonDir: { value: new THREE.Vector3(-0.42, 0.62, 0.66).normalize() },
    uSkyP: { value: new THREE.Vector4() },
  };
  private env: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private scene = new THREE.Scene();
  private cam: THREE.CubeCamera;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  readonly city = { view: new THREE.Vector4(1, 1, 1, 1), env: new THREE.Vector4(1, 2.6, 0, 1) };
  private renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer, size: number) {
    this.renderer = renderer;
    const g = new THREE.SphereGeometry(1, 48, 32);
    const make = (fragmentShader: string, city: THREE.Vector4) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader, uniforms: { ...this.uniforms, uCity: { value: city } } as unknown as Record<string, THREE.IUniform>,
        side: THREE.BackSide, depthWrite: false, depthTest: true,
      }));
      m.frustumCulled = false;
      return m;
    };
    this.dome = make(VIEW, this.city.view);
    this.dome.renderOrder = -100;
    this.env = make(ENV, this.city.env);
    this.scene.add(this.env);
    this.cube = new THREE.WebGLCubeRenderTarget(size, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    this.cam = new THREE.CubeCamera(0.1, 10, this.cube);
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }

  /** Redraws the reflection cube and prefilters it for image based lighting. */
  refresh(): THREE.Texture {
    this.cam.update(this.renderer, this.scene);
    const next = this.pmrem.fromCubemap(this.cube.texture, this.envRT ?? undefined);
    this.envRT = next;
    return next.texture;
  }
  dispose() {
    this.cube.dispose(); this.pmrem.dispose(); this.envRT?.dispose();
    this.dome.geometry.dispose(); this.dome.material.dispose(); this.env.material.dispose();
  }
}
