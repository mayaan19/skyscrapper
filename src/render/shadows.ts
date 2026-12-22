import * as THREE from 'three';

/**
 * Nested sun shadow cascades. Every cascade is a directional light with its own map, but the patched light loop
 * treats them as one sun: each fragment uses the sharpest map that contains it, with contact hardening penumbrae.
 */
export const shadowJitter = { value: 0 };

let patched = false;
export function patchShadowChunks() {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  const mark = '\tfloat getShadow( sampler2D shadowMap';
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(mark, /* glsl */ `
	uniform float uShadowJitter;
	float kSunShadow( sampler2D map, vec2 size, float bias, float soft, vec3 sc ) {
		float tx = 1.0 / size.x;
		float zr = sc.z + bias;
		float a0 = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uShadowJitter * 5.588238, vec2( 0.06711056, 0.00583715 ) ) ) );
		float find = clamp( soft * 0.16, 2.0 * tx, 0.011 );
		float sb = 0.0, nb = 0.0;
		for ( int i = 0; i < 7; i ++ ) {
			float r = sqrt( ( float( i ) + 0.5 ) / 7.0 ), t = float( i ) * 2.399963 + a0;
			float d = unpackRGBAToDepth( texture2D( map, sc.xy + vec2( cos( t ), sin( t ) ) * r * find ) );
			if ( d < zr ) { sb += d; nb += 1.0; }
		}
		if ( nb < 0.5 ) return 1.0;
		float pen = clamp( ( zr - sb / nb ) * soft, 1.1 * tx, 0.014 );
		float s = 0.0;
		for ( int i = 0; i < 13; i ++ ) {
			float r = sqrt( ( float( i ) + 0.5 ) / 13.0 ), t = float( i ) * 2.399963 + a0;
			s += step( zr, unpackRGBAToDepth( texture2D( map, sc.xy + vec2( cos( t ), sin( t ) ) * r * pen ) ) );
		}
		return s / 13.0;
	}
${mark}`);

  const src = C.lights_fragment_begin;
  const a = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const b = src.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  C.lights_fragment_begin = src.slice(0, a) + /* glsl */ `#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	float sunVis = 1.0;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	float sunLeft = 1.0;
	DirectionalLightShadow directionalLightShadow;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
		if ( sunLeft > 0.002 ) {
			vec3 sc = vDirectionalShadowCoord[ i ].xyz / vDirectionalShadowCoord[ i ].w;
			vec2 q = abs( sc.xy - 0.5 ) * 2.0;
			float inC = ( 1.0 - smoothstep( 0.86, 0.97, max( q.x, q.y ) ) ) * step( sc.z, 1.0 ) * step( 0.0, sc.z );
			if ( inC > 0.0 ) {
				directionalLightShadow = directionalLightShadows[ i ];
				float s = kSunShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, sc );
				sunVis -= sunLeft * inC * ( 1.0 - s ) * directionalLightShadow.shadowIntensity;
				sunLeft *= 1.0 - inC;
			}
		}
	}
	#pragma unroll_loop_end
	#endif
	directionalLight = directionalLights[ 0 ];
	getDirectionalLightInfo( directionalLight, directLight );
	directLight.color *= receiveShadow ? clamp( sunVis, 0.0, 1.0 ) : 1.0;
	RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif

` + src.slice(b);
}

export class SunCascades {
  readonly lights: THREE.DirectionalLight[] = [];
  readonly group = new THREE.Group();
  private dir = new THREE.Vector3(0.4, 0.7, 0.5).normalize();
  private focus = new THREE.Vector3(1e9, 0, 0);
  private radius = 0;
  private bounds = new THREE.Box3();
  private softness = 0.4;

  constructor(size: number, count = 3) {
    for (let i = 0; i < count; i++) {
      const l = new THREE.DirectionalLight(0xffffff, 1);
      l.castShadow = true;
      l.shadow.mapSize.set(size, size);
      l.shadow.autoUpdate = false;
      this.lights.push(l);
      this.group.add(l, l.target);
    }
  }

  setSun(dir: THREE.Vector3, color: THREE.Color, intensity: number, softness: number, on: boolean) {
    const moved = this.dir.distanceToSquared(dir) > 1e-9 || softness !== this.softness;
    this.dir.copy(dir);
    this.softness = softness;
    for (const l of this.lights) {
      l.color.copy(color);
      l.intensity = intensity;
      l.shadow.intensity = on ? 1 : 0;
    }
    if (moved) this.invalidate();
  }
  setBounds(b: THREE.Box3) { this.bounds.copy(b); this.invalidate(); }
  invalidate() { this.radius = 0; }

  /** Refits cascades around what the camera looks at. Returns true if any map has to be redrawn. */
  update(cam: THREE.PerspectiveCamera, target: THREE.Vector3): boolean {
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    const dist = Math.max(1, cam.position.distanceTo(target));
    const R = THREE.MathUtils.clamp(dist * 0.52, 13, 62);
    const c = cam.position.clone().addScaledVector(fwd, Math.min(dist, R * 0.86));
    c.y = Math.max(0, c.y);
    const all = this.radius === 0;
    if (!all && c.distanceTo(this.focus) < this.radius * 0.16 && Math.abs(R / this.radius - 1) < 0.22) return false;
    this.focus.copy(c);
    this.radius = R;
    const n = this.lights.length;
    for (let i = 0; i < n; i++) {
      if (i === n - 1) { if (all) this.fitAll(this.lights[i]); } else this.fit(this.lights[i], c, i === 0 ? R : R * 3.4);
    }
    return true;
  }

  private place(l: THREE.DirectionalLight, center: THREE.Vector3, hw: number, hh: number, near: number, far: number) {
    const cam = l.shadow.camera, D = far;
    l.target.position.copy(center);
    l.position.copy(center).addScaledVector(this.dir, near);
    cam.left = -hw; cam.right = hw; cam.top = hh; cam.bottom = -hh;
    cam.near = 0.1; cam.far = near + D;
    cam.updateProjectionMatrix();
    l.updateMatrixWorld(); l.target.updateMatrixWorld();
    const depth = cam.far - cam.near, texel = (2 * Math.max(hw, hh)) / l.shadow.mapSize.x;
    // penumbra in uv per unit of normalised depth: angular sun size times depth range over frustum width
    l.shadow.radius = (depth * (0.004 + this.softness * 0.034)) / (2 * Math.max(hw, hh));
    l.shadow.bias = -(texel * 0.55) / depth;
    l.shadow.normalBias = texel * 1.25;
    l.shadow.needsUpdate = true;
  }
  private fit(l: THREE.DirectionalLight, c: THREE.Vector3, R: number) {
    // snap to texels so the pattern does not crawl while orbiting
    const step = ((2 * R) / l.shadow.mapSize.x) * 8;
    const s = new THREE.Vector3(Math.round(c.x / step) * step, Math.round(c.y / step) * step, Math.round(c.z / step) * step);
    this.place(l, s, R, R, 460, R * 2 + 60);
  }
  private fitAll(l: THREE.DirectionalLight) {
    const m = new THREE.Matrix4().lookAt(this.dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).invert();
    const b = new THREE.Box3(), v = new THREE.Vector3();
    const { min, max } = this.bounds;
    for (let i = 0; i < 8; i++) b.expandByPoint(v.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(m));
    const c = b.getCenter(new THREE.Vector3()).applyMatrix4(m.invert());
    const s = b.getSize(new THREE.Vector3());
    this.place(l, c, s.x / 2 + 4, s.y / 2 + 4, s.z / 2 + 40, s.z / 2 + 40);
  }
  dispose() { this.lights.forEach((l) => l.dispose()); }
}
