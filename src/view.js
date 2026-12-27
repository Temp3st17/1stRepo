// Renderer: mirrored pass for the wet road, bloom, colour grading, rain, spray, and the before/after wipe.
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { uniforms } from './city.js';
import { noiseTexture } from './textures.js';

const FINAL = {
  uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 }, uFlash: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uBlur, uTime, uAspect, uFlash; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); }
    void main(){
      vec2 c = vUv - vec2(.5, .56); float r = length(c * vec2(uAspect, 1.));
      float amt = uBlur * smoothstep(.22, .85, r); vec3 col = vec3(0.); float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      for (int i = 0; i < 8; i++) { float t = (float(i) + j) / 8.; vec2 u = vUv - c * amt * t; col += texture2D(tDiffuse, u).rgb; } col /= 8.;
      float ca = .0025 * r * r; col.r = mix(col.r, texture2D(tDiffuse, vUv - c * ca * 2.).r, .5); col.b = mix(col.b, texture2D(tDiffuse, vUv + c * ca * 2.).b, .5);
      col = max(col * .92 - .006, 0.); float l = dot(col, vec3(.2126, .7152, .0722));
      col = mix(col, col * vec3(.72, .93, 1.28), smoothstep(.16, .0, l) * .75);   // blue into the shadows
      col = mix(col, col * vec3(1.14, 1.0, .82), smoothstep(.08, .7, l) * .7);     // amber into the light
      col = aces(col); col = mix(vec3(dot(col, vec3(.2126, .7152, .0722))), col, 1.12);
      col *= 1. - .42 * smoothstep(.35, 1.1, r); col += uFlash * vec3(.5, .8, 1.);
      col = pow(max(col, 0.), vec3(1. / 2.2)); col += (fract(j * 91.7 + uTime) - .5) * .022;
      gl_FragColor = vec4(col, 1.);
    }`,
};

function envScene() { // small neon street that the paint reflects
  const s = new T.Scene(), b = (w, h, d, x, y, z, r, g, bl) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(r, g, bl), side: T.DoubleSide })); m.position.set(x, y, z); s.add(m); };
  b(200, 120, 200, 0, 20, 0, .018, .02, .032); b(60, .1, 60, 0, -4, 0, .05, .035, .02);
  for (let i = -4; i <= 4; i++) { b(3, .3, 1.2, i % 2 ? -5 : 5, 9, i * 9, 26, 15, 6); b(.5, 5, 1.6, -12, 5, i * 8 + 3, ...(i % 3 ? [1, 7, 7] : [8, 1.2, .7])); b(.5, 5, 1.6, 12, 6, i * 8, ...(i % 2 ? [8, 5, 1.6] : [8, 1, .6])); b(1, 3, 6, -14, 0, i * 8, 2.6, 1.5, .6); b(1, 3, 6, 14, 0, i * 8, 2.6, 1.5, .6); }
  for (const q of [-1, 1]) b(24, 14, .5, 0, 6, q * 60, 3.4, 1.9, .7); return s;
}

export class View {
  constructor(canvas) {
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = T.NoToneMapping; r.autoClear = true;
    this.scene = new T.Scene(); this.scene.background = new T.Color(.0035, .005, .011); this.scene.fog = new T.FogExp2(new T.Color(.05, .0245, .0085), .0085);
    this.plain = new T.Scene(); this.plain.background = new T.Color(0x5b5f70); this.plain.add(new T.HemisphereLight(0xffffff, 0x8890a0, 2.1)); const sun = new T.DirectionalLight(0xffffff, 1.6); sun.position.set(-3, 6, 4); this.plain.add(sun);
    this.cam = new T.PerspectiveCamera(60, 1, .2, 900); this.cam.layers.enable(1); this.mir = new T.PerspectiveCamera(60, 1, .2, 500);
    uniforms.uNoise.value = noiseTexture();
    const pm = new T.PMREMGenerator(r); this.scene.environment = pm.fromScene(envScene(), .02, .1, 300).texture; pm.dispose();
    this.scene.add(new T.HemisphereLight(0x2c3a58, 0x2a1c10, .38));
    this.lampL = Array.from({ length: 4 }, () => { const l = new T.PointLight(0xffa552, 85, 32, 1.9); this.scene.add(l); return l; });
    this.beam = new T.SpotLight(0xf2f4ff, 70, 70, .5, .8, 1.7); this.scene.add(this.beam, this.beam.target);
    this.rt = new T.WebGLRenderTarget(512, 512, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }); uniforms.uRefl.value = this.rt.texture;
    this.comp = new EffectComposer(r, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }));
    this.bloom = new UnrealBloomPass(new T.Vector2(4, 4), .4, .5, 1.0); this.fin = new ShaderPass(FINAL);
    this.comp.addPass(new RenderPass(this.scene, this.cam)); this.comp.addPass(this.bloom); this.comp.addPass(this.fin);
    this.tier = 0; this.wipe = 0; this.rain(); this.spray(); this.size();
  }
  size() {
    const w = innerWidth || 1, h = innerHeight || 1, dpr = Math.min(devicePixelRatio || 1, [2, 1.5, 1.1, .8, .6][this.tier]); this.w = w; this.h = h;
    this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); this.comp.setPixelRatio(dpr); this.comp.setSize(w, h); const k = [.6, .5, .5, .5, .45][this.tier] * dpr;
    this.rt.setSize(Math.max(64, w * k | 0), Math.max(64, h * k | 0)); this.cam.aspect = w / h; this.fin.uniforms.uAspect.value = w / h; this.rainM.uniforms.uPx.value = h * dpr; this.sprayM.uniforms.uPx.value = h * dpr;
  }
  rain() {
    const n = 2600, p = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const q = [Math.random(), Math.random(), Math.random()]; p.set([...q, ...q], i * 6); e[i * 2 + 1] = 1; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('end', new T.BufferAttribute(e, 1));
    this.rainM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: uniforms.uTime, uCam: { value: new T.Vector3() }, uVel: { value: new T.Vector3() }, uPx: { value: 1 }, uAmt: { value: 1 } },
      vertexShader: `attribute float end; uniform float uTime; uniform vec3 uCam, uVel; varying float a; void main(){ vec3 B = vec3(34., 20., 34.); vec3 p = position * B; p.y -= uTime * 21.; p.x += uTime * 2.; p = mod(p - uCam, B) - B * .5 + uCam; p += end * (vec3(-.05, .62, 0.) + uVel * .011); vec4 v = viewMatrix * vec4(p, 1.); a = smoothstep(1.2, 4., -v.z) * smoothstep(20., 8., -v.z) * (1. - end * .8); gl_Position = projectionMatrix * v; }`,
      fragmentShader: 'varying float a; uniform float uAmt; void main(){ gl_FragColor = vec4(vec3(.42, .36, .31) * a * .55 * uAmt, 1.); }' });
    const l = new T.LineSegments(g, this.rainM); l.frustumCulled = false; l.layers.set(1); this.scene.add(l);
  }
  spray() {
    const n = this.pn = 900; this.pp = new Float32Array(n * 3); this.pv = new Float32Array(n * 3); this.pc = new Float32Array(n * 3); this.ps = new Float32Array(n * 2); this.pl = new Float32Array(n * 3); this.pi = 0;
    const g = this.pg = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(this.pp, 3)); g.setAttribute('color', new T.BufferAttribute(this.pc, 3)); g.setAttribute('sz', new T.BufferAttribute(this.ps, 2));
    this.sprayM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexColors: true, uniforms: { uPx: { value: 1 } },
      vertexShader: 'attribute vec2 sz; uniform float uPx; varying vec4 c; void main(){ vec4 v = viewMatrix * vec4(position,1.); c = vec4(color, sz.y * smoothstep(.8, 3., -v.z)); gl_Position = projectionMatrix * v; gl_PointSize = min(sz.x * uPx * projectionMatrix[1][1] * .5 / -v.z, 260.); }',
      fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; float f = max(0., 1. - d); gl_FragColor = vec4(c.rgb * c.a * f * f, 1.); }' });
    const o = new T.Points(g, this.sprayM); o.frustumCulled = false; o.layers.set(1); o.renderOrder = 5; this.scene.add(o);
  }
  puff(x, y, z, vx, vy, vz, life, size, r, g, b) { const i = this.pi = (this.pi + 1) % this.pn; this.pp.set([x, y, z], i * 3); this.pv.set([vx, vy, vz], i * 3); this.pc.set([r, g, b], i * 3); this.pl.set([life, life, size], i * 3); }
  particles(dt) {
    for (let i = 0; i < this.pn; i++) { const l = this.pl[i * 3] -= dt; if (l <= 0) { this.ps[i * 2 + 1] = 0; continue; } const t = l / this.pl[i * 3 + 1]; for (let k = 0; k < 3; k++) this.pp[i * 3 + k] += this.pv[i * 3 + k] * dt; this.pv[i * 3 + 1] -= 6 * dt; if (this.pp[i * 3 + 1] < .05) this.pp[i * 3 + 1] = .05; this.ps[i * 2] = this.pl[i * 3 + 2] * (1.8 - t); this.ps[i * 2 + 1] = t * t; }
    for (const k of ['position', 'color', 'sz']) this.pg.attributes[k].needsUpdate = true;
  }
  render(blur) {
    const { r, cam, mir } = this; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.rainM.uniforms.uCam.value.copy(cam.position); this.fin.uniforms.uBlur.value = blur; this.fin.uniforms.uTime.value = uniforms.uTime.value % 10;
    if (this.wipe < 1) {
      // Mirror the camera in the road (y = 0) and render what it sees
      const q = new T.Quaternion(), f = new T.Vector3(0, 0, -1), u = new T.Vector3(0, 1, 0); cam.getWorldQuaternion(q); f.applyQuaternion(q); u.applyQuaternion(q);
      mir.position.set(cam.position.x, -cam.position.y, cam.position.z); mir.up.set(u.x, -u.y, u.z); mir.lookAt(mir.position.x + f.x, mir.position.y - f.y, mir.position.z + f.z); mir.updateMatrixWorld(); mir.projectionMatrix.copy(cam.projectionMatrix); mir.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
      uniforms.uReflM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(mir.projectionMatrix).multiply(mir.matrixWorldInverse);
      r.setScissorTest(false); r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, mir); r.setRenderTarget(null); this.comp.render();
    }
    if (this.wipe > 0) { r.setRenderTarget(null); r.setScissorTest(true); r.setScissor(0, 0, this.w * this.wipe, this.h); r.setViewport(0, 0, this.w, this.h); r.render(this.plain, cam); r.setScissorTest(false); }
  }
}
