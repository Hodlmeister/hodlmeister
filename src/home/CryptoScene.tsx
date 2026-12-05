import { type RefObject, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Theme } from '../lib/theme';

/**
 * The app's background (Home and the data tabs, switched off with the ✦ button in the top bar): a breathing sphere of points (the network, the ledger) with a tilted ring of
 * orbiting "blocks" around it, and a few bright nodes on its surface. When a new Bitcoin block arrives, a wave
 * sweeps over the sphere. At the cursor floats a small sphere of the same points, and points stream between
 * the two both ways: a click (or holding the button) makes more flow in than out and the small one grows,
 * a right-click lets it drain back. On touch screens a tap does the first, a double-tap the second.
 * All motion runs in the vertex shaders, so the CPU only updates a handful of uniforms per frame.
 * On Home the sphere sits right of the portfolio and the orb is live; on the other tabs it drifts to the middle
 * and the clicks stay with the page (no orb, no swallowed right-click).
 */

// ---------------------------------------------------------------- knobs: tweak the scene here
export const CONFIG = {
  /** Points on the sphere; narrow screens (< 768 px) get the smaller number. */
  sphere: { desktop: 12000, mobile: 5000, radius: 2.15 },
  /** Points in the orbit ring around it. */
  ring: { desktop: 4500, mobile: 2000, inner: 3.0, outer: 4.6, thickness: 0.07 },
  /** Share of sphere points drawn as bright pulsing nodes (0 to 1). */
  nodeShare: 0.015,
  /** Auto-rotation of the whole scene, radians per second. */
  rotationSpeed: 0.06,
  /** How fast the ring orbits (radians per second at its inner edge). */
  orbitSpeed: 0.16,
  /** Speed and strength of the surface noise ("breathing"). */
  noise: { speed: 0.32, amplitude: 0.26, scrollBoost: 0.55 },
  /** How far the scene tilts after the cursor, radians. */
  mouseTilt: { x: 0.22, y: 0.4 },
  /** How hard points get pushed away from the cursor (0 = off). */
  mouseRepel: 0.38,
  /** Base point size in px at 1x pixel ratio. */
  pointSize: 2.4,
  /** How quickly colors cross-fade on a theme switch (higher = faster). */
  themeFade: 4,
  /** The new-block wave: seconds to sweep the sphere, and how far it lifts the points. */
  blockWave: { seconds: 2.2, lift: 0.45 },
  /**
   * The cursor orb: points it shows while empty, and its radius empty and full (world units; the big sphere
   * is 2.15). As it grows it lights up more points, in step with its surface, so it keeps the same density.
   */
  orb: { desktop: 800, mobile: 350, radius: 0.16, grown: 0.9 },
  /** Points streaming between the big sphere and the orb. */
  flow: { desktop: 2600, mobile: 1100 },
  /** How much one click fills the orb (0 to 1), and how fast holding the button fills it, per second. */
  fill: { click: 0.14, hold: 0.42 },
  /** Seconds a tapped orb stays on a touch screen while it is empty. */
  touchLinger: 4,
};

/** Colors per theme. a / b: the sphere's two tones, c: nodes and cursor glow. opacity: overall alpha. */
export const PALETTES: Record<Theme, { a: string; b: string; c: string; opacity: number; additive: boolean }> = {
  dark: { a: '#3b82f6', b: '#10e5a5', c: '#f7a440', opacity: 0.95, additive: true },
  light: { a: '#1e3a8a', b: '#0f766e', c: '#d9620b', opacity: 0.85, additive: false },
};

// ---------------------------------------------------------------- shaders
// 3D simplex noise, Ashima Arts / Stefan Gustavson (MIT)
const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const VERTEX = /* glsl */ `
uniform float uTime;
uniform float uPulse;
uniform float uWaveLift;
uniform float uScroll;
uniform float uSize;
uniform float uPixelRatio;
uniform vec2 uMouse;
uniform float uMouseStrength;
uniform float uRepel;
uniform float uNodeShare;
uniform float uNoiseSpeed;
uniform float uNoiseAmp;
uniform float uScrollBoost;
uniform float uOrbitSpeed;
uniform float uRingInner;
uniform mat3 uRingTilt;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
attribute float aRand;
attribute float aKind;
varying vec3 vColor;
varying float vAlpha;
${NOISE}
void main() {
  vec3 p = position;
  float node = 0.0;
  if (aKind < 0.5) {
    // sphere: points pushed in and out along their normal by two octaves of noise
    vec3 n = normalize(p);
    float t = uTime * uNoiseSpeed;
    float n1 = snoise(n * 1.35 + vec3(t, t * 0.6, -t * 0.4));
    float n2 = snoise(n * 3.4 - vec3(t * 0.8));
    float amp = uNoiseAmp + uScroll * uScrollBoost;
    p = n * (length(position) + n1 * amp + n2 * amp * 0.3);
    node = step(1.0 - uNodeShare, aRand);
    vColor = mix(uColorA, uColorB, smoothstep(-0.55, 0.75, n1));
    // new block: a band of light runs from pole to pole while uPulse falls from 1 to 0
    float lat = acos(clamp(n.y, -1.0, 1.0)) / 3.14159;
    float wave = exp(-pow(lat - (1.0 - uPulse), 2.0) * 90.0) * smoothstep(0.0, 0.12, uPulse);
    p += n * wave * uWaveLift;
    vColor = mix(vColor, uColorC, wave);
  } else {
    // ring: each point orbits in the ring's plane, inner points faster (a bit like Kepler)
    float r = length(p.xz);
    float a = atan(p.z, p.x) + uTime * uOrbitSpeed * (uRingInner / r);
    p = vec3(cos(a) * r, p.y + sin(uTime * 0.7 + aRand * 6.2831) * 0.035, sin(a) * r);
    p = uRingTilt * p;
    vColor = mix(uColorB, uColorA, aRand);
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);

  // the cursor pushes points aside in screen space, whatever the rotation
  vec2 d = mv.xy - uMouse;
  float push = uMouseStrength * exp(-dot(d, d) * 1.4);
  mv.xy += normalize(d + 1e-5) * push * uRepel;
  gl_Position = projectionMatrix * mv;

  float size = uSize * (0.55 + aRand * 0.9) * (1.0 + node * 1.6 + push * 1.2);
  if (aKind > 0.5) size *= 0.7;
  gl_PointSize = size * uPixelRatio * (7.0 / -mv.z);

  vAlpha = mix(0.22, 1.0, smoothstep(-10.5, -4.8, mv.z)); // the far side of the sphere fades back
  if (node > 0.5) {
    vColor = uColorC;
    vAlpha *= 0.75 + 0.5 * sin(uTime * 2.2 + aRand * 400.0);
  }
  vColor = mix(vColor, uColorC, push * 0.55);
}`;

const FRAGMENT = /* glsl */ `
uniform float uOpacity;
uniform float uDark;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  // dark: soft glowing dots; light: crisp discs that read on a pale background
  float a = mix(smoothstep(0.5, 0.3, d), pow(smoothstep(0.5, 0.0, d), 1.6) * 1.5, uDark);
  gl_FragColor = vec4(vColor, a * vAlpha * uOpacity);
  #include <colorspace_fragment>
}`;

// the orb at the cursor (aKind 0) and the points streaming to and from it (aKind 1), in world space
const ORB_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
uniform vec3 uCursor;
uniform vec3 uCenter;
uniform float uBigR;
uniform float uOrbR;
uniform float uOrbFill;
uniform float uShow;
uniform float uIn;
uniform float uOut;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
attribute float aRand;
attribute float aSeed;
attribute float aKind;
varying vec3 vColor;
varying float vAlpha;
${NOISE}
vec3 bezier(vec3 a, vec3 c, vec3 b, float t) { float s = 1.0 - t; return s * s * a + 2.0 * s * t * c + t * t * b; }
void main() {
  vec3 p;
  float size = uSize;
  float alpha = 1.0;
  if (aKind < 0.5) {
    // the orb: a spinning, wobbling ball of points; the side facing the camera is brighter
    float a = uTime * 0.7;
    vec3 n = vec3(cos(a) * position.x + sin(a) * position.z, position.y, -sin(a) * position.x + cos(a) * position.z);
    float t = uTime * 0.9;
    float wob = snoise(n * 2.3 + vec3(t, -t * 0.7, t * 0.5));
    p = uCursor + n * uOrbR * uShow * (1.0 + wob * 0.16);
    vColor = mix(uColorA, uColorC, 0.2 + 0.6 * smoothstep(-0.4, 0.8, wob));
    alpha = 0.6 + 0.4 * smoothstep(-0.3, 1.0, n.z);
    size *= 0.85 + aRand * 0.8;
    // only the first uOrbFill of the points (in a shuffled order, aSeed) are lit: more of them as it grows
    float on = 1.0 - smoothstep(uOrbFill * 0.85, uOrbFill, aSeed);
    alpha *= on;
    size *= on;
  } else {
    // a stream point: half of them flow in, half out; uIn / uOut decide how many of each are lit
    bool inward = aSeed < 0.5;
    float share = inward ? uIn : uOut;
    float lit = 1.0 - smoothstep(share - 0.12, share, fract(aRand * 3.71));
    vec3 d = uCursor - uCenter;
    float L = max(length(d), 1e-3);
    vec3 u = d / L;
    vec3 side = normalize(cross(u, vec3(0.0, 0.0, 1.0)) + vec3(0.0, 0.0, 1e-4));
    // leave the big sphere mostly from the side that faces the orb, land on the orb's near side
    vec3 a = uCenter + normalize(position * 0.75 + u) * uBigR;
    vec3 b = uCursor + normalize(position * 0.7 - u) * uOrbR * uShow;
    // a few braided streams: points share one of five arcs, scattered a little around it
    float lane = floor(fract(aSeed * 7.31) * 5.0) / 4.0 - 0.5;
    vec3 c = (a + b) * 0.5 + side * (lane * 0.62 + (fract(aRand * 17.9) - 0.5) * 0.05) * L
           + vec3(0.0, 0.0, (fract(aRand * 13.7) - 0.5) * L * 0.08);
    float speed = 0.16 + 0.3 * fract(aRand * 7.13);
    float t = fract(uTime * speed + aRand);
    float k = inward ? t * t * (3.0 - 2.0 * t) : t;          // drawn in: slow start, then a pull
    p = inward ? bezier(a, c, b, k) : bezier(b, c, a, k);
    float arc = sin(3.14159 * t);
    p += side * sin(t * 11.0 + aRand * 40.0 + uTime * 1.7) * 0.05 * arc;
    vColor = inward ? mix(uColorB, uColorC, k) : mix(uColorC, uColorA, k);
    alpha = pow(arc, 0.6) * lit;
    size *= (0.7 + 0.7 * arc) * (0.75 + fract(aRand * 5.3) * 0.6);
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size * uPixelRatio * (7.0 / -mv.z);
  vAlpha = alpha * uShow;
}`;

// ---------------------------------------------------------------- geometry
function buildGeometry(sphereCount: number, ringCount: number) {
  const total = sphereCount + ringCount;
  const pos = new Float32Array(total * 3);
  const rand = new Float32Array(total);
  const kind = new Float32Array(total);
  const golden = Math.PI * (3 - Math.sqrt(5));
  // Fibonacci sphere: evenly spread points, with a little jitter so it doesn't look machined
  for (let i = 0; i < sphereCount; i++) {
    const y = 1 - (i / (sphereCount - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    const R = CONFIG.sphere.radius * (1 + (Math.random() - 0.5) * 0.04);
    pos.set([Math.cos(th) * r * R, y * R, Math.sin(th) * r * R], i * 3);
    rand[i] = Math.random();
  }
  const { inner, outer, thickness } = CONFIG.ring;
  for (let j = 0; j < ringCount; j++) {
    const i = sphereCount + j;
    const t = Math.pow(Math.random(), 1.6); // denser towards the inside
    const r = inner + (outer - inner) * t;
    const a = Math.random() * Math.PI * 2;
    pos.set([Math.cos(a) * r, (Math.random() - 0.5) * thickness * (1 + t * 3), Math.sin(a) * r], i * 3);
    rand[i] = Math.random();
    kind[i] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  // positions move in the shader; a generous bound keeps three from culling the cloud
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), outer + 1);
  return g;
}

function buildOrbGeometry(orbCount: number, flowCount: number) {
  const total = orbCount + flowCount;
  const pos = new Float32Array(total * 3);
  const rand = new Float32Array(total);
  const seed = new Float32Array(total);
  const kind = new Float32Array(total);
  const golden = Math.PI * (3 - Math.sqrt(5));
  // the orb's points in lighting order: a shuffled rank, so any first share of them spreads over the whole ball
  const rank = Array.from({ length: orbCount }, (_, i) => i);
  for (let i = orbCount - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rank[i], rank[j]] = [rank[j], rank[i]]; }
  for (let i = 0; i < orbCount; i++) {
    const y = 1 - (i / (orbCount - 1)) * 2, r = Math.sqrt(1 - y * y), th = golden * i;
    pos.set([Math.cos(th) * r, y, Math.sin(th) * r], i * 3);
    rand[i] = Math.random();
    seed[i] = (rank[i] + 0.5) / orbCount;
  }
  for (let j = 0; j < flowCount; j++) {
    const i = orbCount + j;
    // a random direction: where on each sphere this point leaves and lands
    const z = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    pos.set([Math.cos(a) * r, Math.sin(a) * r, z], i * 3);
    rand[i] = Math.random();
    seed[i] = Math.random();
    kind[i] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
  return g;
}

// ---------------------------------------------------------------- shared state
interface Pointer {
  /** -1..1, like normalized device coordinates */
  x: number; y: number;
  /** a mouse is over the window */
  inside: boolean;
  /** the last tap was a touch: the orb stays where it was tapped */
  touch: boolean;
  tapAt: number;
  /** left button held: keep filling */
  holding: boolean;
  /** how full the orb should be, 0 to 1 */
  target: number;
}
/** Written each frame: where the big sphere is and how big (world units), and how full the orb is. */
interface Anchor { x: number; y: number; scale: number; level: number }

type Palette = { a: THREE.Color; b: THREE.Color; c: THREE.Color; opacity: number; dark: number };
const paletteOf = (theme: Theme): Palette => {
  const p = PALETTES[theme];
  return { a: new THREE.Color(p.a), b: new THREE.Color(p.b), c: new THREE.Color(p.c), opacity: p.opacity, dark: theme === 'dark' ? 1 : 0 };
};
/** Moves a material's color uniforms a step (f, 0..1) towards a palette. */
function fadeTowards(u: Record<string, THREE.IUniform>, target: Palette, f: number) {
  (u.uColorA.value as THREE.Color).lerp(target.a, f);
  (u.uColorB.value as THREE.Color).lerp(target.b, f);
  (u.uColorC.value as THREE.Color).lerp(target.c, f);
  u.uOpacity.value += (target.opacity - u.uOpacity.value) * f;
  u.uDark.value += (target.dark - u.uDark.value) * f;
}
/** Additive blending in the dark, normal in the light: flips at once on a theme switch. */
function useBlending(material: THREE.ShaderMaterial, theme: Theme) {
  const { invalidate } = useThree();
  useEffect(() => {
    const blending = PALETTES[theme].additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (material.blending !== blending) {
      material.blending = blending;
      material.needsUpdate = true;
    }
    invalidate();
  }, [theme, material, invalidate]);
}

// ---------------------------------------------------------------- the points

function Particles({ theme, reducedMotion, pulse, pointer, scroll, anchor, home }: {
  theme: Theme; reducedMotion: boolean; pulse: number; pointer: RefObject<Pointer>; scroll: RefObject<number>; anchor: RefObject<Anchor>;
  /** the Home hero layout (sphere on the right); off on the other tabs: in the middle */
  home: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const { size, invalidate } = useThree();
  useEffect(() => invalidate(), [home, invalidate]); // a static (reduced-motion) scene redraws on a tab switch
  const narrow = size.width < 768;

  const geometry = useMemo(
    () => buildGeometry(narrow ? CONFIG.sphere.mobile : CONFIG.sphere.desktop, narrow ? CONFIG.ring.mobile : CONFIG.ring.desktop),
    [narrow],
  );
  const material = useMemo(() => {
    const p = PALETTES[theme];
    return new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: p.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uPulse: { value: 0 },
        uWaveLift: { value: CONFIG.blockWave.lift },
        uScroll: { value: 0 },
        uSize: { value: CONFIG.pointSize },
        uPixelRatio: { value: 1 },
        uMouse: { value: new THREE.Vector2(99, 99) },
        uMouseStrength: { value: 0 },
        uRepel: { value: CONFIG.mouseRepel },
        uNodeShare: { value: CONFIG.nodeShare },
        uNoiseSpeed: { value: CONFIG.noise.speed },
        uNoiseAmp: { value: CONFIG.noise.amplitude },
        uScrollBoost: { value: CONFIG.noise.scrollBoost },
        uOrbitSpeed: { value: CONFIG.orbitSpeed },
        uRingInner: { value: CONFIG.ring.inner },
        uRingTilt: { value: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.42, 0, -0.3))) },
        uColorA: { value: new THREE.Color(p.a) },
        uColorB: { value: new THREE.Color(p.b) },
        uColorC: { value: new THREE.Color(p.c) },
        uOpacity: { value: p.opacity },
        uDark: { value: theme === 'dark' ? 1 : 0 },
      },
    });
    // built once with the first theme; later switches cross-fade the uniforms below
  }, []);

  // Free GPU buffers and the compiled program when the page (or the particle count) goes away.
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  // Theme switch: blending flips at once, the colors fade towards the new palette in useFrame.
  const target = useMemo(() => paletteOf(theme), [theme]);
  useBlending(material, theme);

  // a new block (pulse counts up): start the wave; the first value is the page load, not a block
  const firstPulse = useRef(pulse);
  useEffect(() => {
    if (pulse !== firstPulse.current && !reducedMotion) material.uniforms.uPulse.value = 1;
  }, [pulse, reducedMotion, material]);

  const smooth = useRef({ mx: 0, my: 0, strength: 0, scroll: 0, spin: 0, center: home ? 0 : 1 });

  useFrame((state, delta) => {
    const u = material.uniforms;
    const s = smooth.current;
    const dt = Math.min(delta, 0.05); // no jump after a background tab wakes up
    const ease = (k: number) => 1 - Math.exp(-k * dt);

    // colors: snap with reduced motion (the frame loop only runs on demand), else cross-fade
    fadeTowards(u, target, reducedMotion ? 1 : ease(CONFIG.themeFade));
    u.uPixelRatio.value = state.gl.getPixelRatio();

    // hero: the sphere sits to the right of the numbers (above them on narrow screens); scrolling pulls it
    // to the middle and closer. With reduced motion s.scroll stays 0: the static hero layout.
    const vp = state.viewport;
    const wide = vp.width > 7.5;
    // off Home it glides to the middle, as if scrolled down
    if (reducedMotion) s.center = home ? 0 : 1;
    else s.center += ((home ? 0 : 1) - s.center) * ease(2.2);
    const k = Math.max(Math.min(1, s.scroll * 3), s.center);
    const a = anchor.current;
    if (group.current) {
      // wide: right of the numbers; it gives a little of itself to the orb as that fills
      const g = group.current;
      g.position.x = wide ? vp.width * 0.22 * (1 - k) : 0;
      g.position.y = (wide ? 0.35 : 1.55) * (1 - k);
      g.scale.setScalar((wide ? 0.86 : 0.64) * (1 + s.scroll * 0.35) * (1 - a.level * 0.12));
      a.x = g.position.x; a.y = g.position.y; a.scale = g.scale.x;
    }
    if (reducedMotion) return;

    u.uTime.value += dt;
    u.uPulse.value = Math.max(0, u.uPulse.value - dt / CONFIG.blockWave.seconds);
    const ptr = pointer.current;
    s.mx += (ptr.x - s.mx) * ease(3);
    s.my += (ptr.y - s.my) * ease(3);
    s.strength += ((ptr.inside ? 1 : 0) - s.strength) * ease(2.5);
    s.scroll += (scroll.current - s.scroll) * ease(4);
    s.spin += dt * CONFIG.rotationSpeed * (1 + s.scroll * 2.5);

    // the cursor at the sphere's depth: the viewport is measured there (camera looks at the origin)
    (u.uMouse.value as THREE.Vector2).set((s.mx * vp.width) / 2, (s.my * vp.height) / 2);
    u.uMouseStrength.value = s.strength;
    u.uScroll.value = s.scroll;

    const g = group.current;
    if (!g) return;
    g.rotation.y = s.spin + s.mx * CONFIG.mouseTilt.y;
    g.rotation.x = -s.my * CONFIG.mouseTilt.x + s.scroll * 0.6;
  });

  return (
    <group ref={group}>
      <points geometry={geometry} material={material} frustumCulled={false} />
    </group>
  );
}

// ---------------------------------------------------------------- the orb at the cursor and the stream
function Orb({ theme, pointer, anchor, home }: { theme: Theme; pointer: RefObject<Pointer>; anchor: RefObject<Anchor>; home: boolean }) {
  const { size } = useThree();
  const narrow = size.width < 768;
  const geometry = useMemo(
    // enough points for the full orb at the empty orb's density: the count grows with the surface, r²
    () => buildOrbGeometry(
      Math.ceil((narrow ? CONFIG.orb.mobile : CONFIG.orb.desktop) * (CONFIG.orb.grown / CONFIG.orb.radius) ** 2),
      narrow ? CONFIG.flow.mobile : CONFIG.flow.desktop,
    ),
    [narrow],
  );
  const material = useMemo(() => {
    const p = PALETTES[theme];
    return new THREE.ShaderMaterial({
      vertexShader: ORB_VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: p.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: CONFIG.pointSize },
        uPixelRatio: { value: 1 },
        uCursor: { value: new THREE.Vector3() },
        uCenter: { value: new THREE.Vector3() },
        uBigR: { value: CONFIG.sphere.radius },
        uOrbR: { value: CONFIG.orb.radius },
        uOrbFill: { value: (CONFIG.orb.radius / CONFIG.orb.grown) ** 2 },
        uShow: { value: 0 },
        uIn: { value: 0.35 },
        uOut: { value: 0.35 },
        uColorA: { value: new THREE.Color(p.a) },
        uColorB: { value: new THREE.Color(p.b) },
        uColorC: { value: new THREE.Color(p.c) },
        uOpacity: { value: p.opacity },
        uDark: { value: theme === 'dark' ? 1 : 0 },
      },
    });
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  const target = useMemo(() => paletteOf(theme), [theme]);
  useBlending(material, theme);

  const o = useRef({ x: 0, y: 0, placed: false, show: 0, flow: 0 });

  useFrame((state, delta) => {
    const u = material.uniforms;
    const dt = Math.min(delta, 0.05);
    const ease = (k: number) => 1 - Math.exp(-k * dt);
    const ptr = pointer.current, a = anchor.current, s = o.current, vp = state.viewport;
    fadeTowards(u, target, ease(CONFIG.themeFade));
    u.uPixelRatio.value = state.gl.getPixelRatio();
    u.uTime.value += dt;

    // filling: holding the button keeps raising the goal; the level follows it, a little behind
    if (ptr.holding) ptr.target = Math.min(1, ptr.target + CONFIG.fill.hold * dt);
    a.level += (ptr.target - a.level) * ease(1.3);
    // which way the stream leans: in while the level climbs to its goal, out while it drains
    const lean = Math.max(-1, Math.min(1, (ptr.target - a.level) * 7));
    s.flow += (lean - s.flow) * ease(4);
    const inn = Math.max(0, s.flow), out = Math.max(0, -s.flow);
    u.uIn.value = Math.min(1.1, 0.5 + 0.6 * inn - 0.38 * out);
    u.uOut.value = Math.min(1.1, 0.5 + 0.6 * out - 0.38 * inn);

    // follows the cursor closely (a touch orb flies to the tap); shows while a mouse is in, or a tapped one lingers
    const tx = (ptr.x * vp.width) / 2, ty = (ptr.y * vp.height) / 2;
    const visible = !home ? false : ptr.touch
      ? ptr.target > 0.001 || a.level > 0.02 || performance.now() - ptr.tapAt < CONFIG.touchLinger * 1000
      : ptr.inside;
    if (!s.placed && visible) { s.x = tx; s.y = ty; s.placed = true; }
    s.x += (tx - s.x) * ease(ptr.touch ? 5 : 11);
    s.y += (ty - s.y) * ease(ptr.touch ? 5 : 11);
    s.show += ((visible ? 1 : 0) - s.show) * ease(visible ? 4 : 2.5);
    (u.uCursor.value as THREE.Vector3).set(s.x, s.y, 0);
    (u.uCenter.value as THREE.Vector3).set(a.x, a.y, 0);
    u.uBigR.value = CONFIG.sphere.radius * a.scale;
    const orbR = CONFIG.orb.radius + (CONFIG.orb.grown - CONFIG.orb.radius) * Math.sqrt(a.level);
    u.uOrbR.value = orbR;
    u.uOrbFill.value = (orbR / CONFIG.orb.grown) ** 2;
    u.uShow.value = s.show;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

// ---------------------------------------------------------------- the canvas
/** Clicks on these belong to the page, not to the orb. */
const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [role="tab"], [contenteditable=""], [contenteditable="true"]';
const onControl = (e: Event) => e.target instanceof Element && !!e.target.closest(INTERACTIVE);
export default function CryptoScene({ theme, reducedMotion, pulse, home, paused }: {
  theme: Theme; reducedMotion: boolean;
  /** increases by one with every new block */
  pulse: number;
  /** Home: hero layout and the orb; elsewhere the sphere sits in the middle and clicks belong to the page */
  home: boolean;
  /** covered by a full-page view: keep the scene, stop drawing it */
  paused: boolean;
}) {
  // Pointer and scroll live in refs, read every frame: no React re-render per mouse move.
  // The canvas itself ignores the pointer (it sits behind the content), so listen on window.
  const pointer = useRef<Pointer>({ x: 0, y: 0, inside: false, touch: false, tapAt: 0, holding: false, target: 0 });
  const anchor = useRef<Anchor>({ x: 0, y: 0, scale: 1, level: 0 });
  const scroll = useRef(0);
  // read by the listeners below, so a tab switch doesn't re-register them
  const homeRef = useRef(home);
  homeRef.current = home;
  useEffect(() => {
    if (home) return;
    const p = pointer.current; // leaving Home: the orb drains and hides
    p.target = 0; p.holding = false;
  }, [home]);
  useEffect(() => {
    if (reducedMotion) return;
    const p = pointer.current;
    const at = (e: MouseEvent) => {
      p.x = (e.clientX / innerWidth) * 2 - 1;
      p.y = -((e.clientY / innerHeight) * 2 - 1);
    };
    let lastType = 'mouse';
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return; // a finger scrolling the page doesn't drag the orb along
      at(e);
      p.inside = true;
      p.touch = false;
    };
    const onDown = (e: PointerEvent) => {
      lastType = e.pointerType;
      if (e.pointerType !== 'mouse' || !homeRef.current || onControl(e)) return;
      at(e);
      if (e.button === 0) { p.holding = true; p.target = Math.min(1, p.target + CONFIG.fill.click); }
      else if (e.button === 2) { p.holding = false; p.target = 0; }
    };
    const onUp = () => { p.holding = false; };
    // touch: a tap (a click without a scroll) fills, a second one within 320 ms lets it all go
    const onClick = (e: MouseEvent) => {
      if (lastType === 'mouse' || !homeRef.current || onControl(e)) return;
      const now = performance.now();
      at(e);
      p.touch = true;
      p.inside = false;
      if (now - p.tapAt < 320) { p.target = 0; p.tapAt = 0; }
      else { p.target = Math.min(1, p.target + CONFIG.fill.click * 1.4); p.tapAt = now; }
    };
    // right-click lets the orb drain; the menu stays on links, buttons and fields
    const onMenu = (e: MouseEvent) => { if (homeRef.current && !onControl(e)) e.preventDefault(); };
    const onOut = (e: MouseEvent) => { if (!e.relatedTarget) { p.inside = false; p.holding = false; } }; // left the window
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', onDown, { passive: true });
    addEventListener('pointerup', onUp, { passive: true });
    addEventListener('pointercancel', onUp, { passive: true });
    addEventListener('blur', onUp);
    addEventListener('click', onClick, { passive: true });
    addEventListener('contextmenu', onMenu);
    document.addEventListener('mouseout', onOut);
    return () => {
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerdown', onDown);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      removeEventListener('blur', onUp);
      removeEventListener('click', onClick);
      removeEventListener('contextmenu', onMenu);
      document.removeEventListener('mouseout', onOut);
    };
  }, [reducedMotion]);
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      scroll.current = max > 0 ? Math.min(1, scrollY / max) : 0;
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="scene" aria-hidden="true" hidden={paused}>
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0, 7], fov: 45, near: 0.1, far: 50 }}
        gl={{ antialias: false, alpha: true, powerPreference: 'high-performance' }}
        frameloop={paused ? 'never' : reducedMotion ? 'demand' : 'always'}
      >
        <Particles theme={theme} reducedMotion={reducedMotion} pulse={pulse} pointer={pointer} scroll={scroll} anchor={anchor} home={home} />
        {!reducedMotion && <Orb theme={theme} pointer={pointer} anchor={anchor} home={home} />}
      </Canvas>
    </div>
  );
}
