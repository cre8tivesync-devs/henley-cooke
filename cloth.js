// The swatch: one piece of cloth, five weaves, one per service. Choosing a service sews in the next weave behind a pink thread.
import * as THREE from './vendor/three.module.min.js';

const vert = /* glsl */`
  uniform float uTime, uStir;
  uniform vec2 uPoint;
  varying vec2 vUv;
  varying vec3 vN;
  float drape(vec2 p) {
    float f = .085 * sin(p.x * 3.1 + p.y * 1.3 + .4) + .05 * sin(p.x * 5.7 - p.y * 2.1 + 1.7);
    f += .16 * pow(max(0., p.x * .55 + p.y * .5 - .28), 2.) * 1.6;                 // lifted corner
    float r = distance(p, uPoint);
    f += uStir * .075 * sin(r * 9. - uTime * 7.) * exp(-r * 1.5);                  // ripple while the weave changes
    return f;
  }
  void main() {
    vUv = uv;
    vec3 p = position;
    float e = .01, h = drape(p.xy);
    vN = normalize(vec3(h - drape(p.xy + vec2(e, 0.)), h - drape(p.xy + vec2(0., e)), e));
    p.z += h;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  }`;

const frag = /* glsl */`
  precision highp float;
  uniform float uFrom, uTo, uMix;
  uniform vec3 uInk, uTape;
  varying vec2 vUv;
  varying vec3 vN;
  const vec2 SIZE = vec2(40., 50.);
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float rule(float x, float every, float w) { float d = abs(fract(x / every + .5) - .5) * every; float a = fwidth(x) * .9; return 1. - smoothstep(w - a, w + a, d); }
  float band(float x, float every, float share) { float d = abs(fract(x / every) - .5) * every; float a = fwidth(x) * .9; return 1. - smoothstep(share * .5 * every - a, share * .5 * every + a, d); }

  vec4 weave(float id, vec2 p) {                       // rgb colour, a how much of it covers the ground
    vec3 chalk = vec3(.80, .87, .81);
    float grain = .72 + .28 * noise(p * 9.);
    if (id < .5) {                                     // pinstripe
      return vec4(chalk, rule(p.x, 2.5, .07) * (.45 + .55 * band(p.y, .34, .62)));
    } else if (id < 1.5) {                             // chalk stripe
      float s = rule(p.x + (noise(p * 3.) - .5) * .1, 5., .2);
      return vec4(chalk, s * (.4 + .5 * noise(p * vec2(12., 5.))));
    } else if (id < 2.5) {                             // herringbone
      float c = 2.6, k = floor(p.x / c), x = fract(p.x / c) * c;
      float side = mod(k, 2.) < .5 ? x : c - x;
      return vec4(chalk, band(p.y + side, .82, .5) * .42 * grain);
    } else if (id < 3.5) {                             // windowpane
      float g = max(rule(p.x, 8., .09), rule(p.y, 10., .09));
      return vec4(chalk, g * .8 * grain);
    }                                                  // glen check with a pink overcheck
    float bx = band(p.x, 10., .5), by = band(p.y, 10., .5);
    float fx = band(p.x, .62, .5), fy = band(p.y, .62, .5);
    float g = mix(fx * .22, fx * .5, bx) * .6 + mix(fy * .22, fy * .5, by) * .6;
    float over = max(rule(p.x + 2.5, 10., .07), rule(p.y + 2.5, 10., .07));
    return mix(vec4(chalk, g * .8), vec4(uTape, 1.), over * .85);
  }
  vec3 cloth(float id, vec2 p) {
    float twill = .5 + .5 * sin((p.x + p.y) * 13.);
    float fade = clamp(1.2 - fwidth(p.x) * 7., 0., 1.);
    vec3 ground = uInk * (1. + (twill - .5) * .5 * fade + (noise(p * 6.) - .5) * .22);
    vec4 w = weave(id, p);
    return mix(ground, w.rgb, w.a);
  }
  float zig(float x) { return abs(fract(x) - .5) * 2.; }
  void main() {
    vec2 p = vUv * SIZE;
    // edges cut with pinking shears
    float n = 34., cut = .75;
    float ex = cut * zig(p.y / SIZE.y * n), ey = cut * zig(p.x / SIZE.x * n * .8);
    float edge = min(min(p.x - ex, SIZE.x - p.x - ex), min(p.y - ey, SIZE.y - p.y - ey));
    float alpha = smoothstep(0., fwidth(p.x) * 1.4, edge);
    if (alpha < .01) discard;

    float line = (vUv.x * .75 + (1. - vUv.y) * .45) - mix(-.1, 1.3, uMix);
    vec3 col = line < 0. ? cloth(uTo, p) : cloth(uFrom, p);
    float moving = step(.001, uMix) * step(uMix, .999);
    float stitch = (1. - smoothstep(.0035, .006, abs(line))) * step(.38, fract((p.y + p.x * .5) * .55));
    col = mix(col, uTape, stitch * moving);

    vec3 nrm = normalize(vN), light = normalize(vec3(-.55, .6, .75));
    float lit = max(dot(nrm, light), 0.);
    float sheen = pow(max(dot(reflect(-light, nrm), vec3(0., 0., 1.)), 0.), 6.);
    col *= .34 + 1.02 * lit;
    col += sheen * .035;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }`;

const shadowFrag = /* glsl */`
  precision highp float; varying vec2 vUv; uniform vec3 uInk;
  void main() { vec2 d = smoothstep(0., .16, vUv) * smoothstep(0., .16, 1. - vUv); gl_FragColor = vec4(uInk, d.x * d.y * .3);
    #include <colorspace_fragment>
  }`;

export function startCloth(canvas, { reduced }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  const css = getComputedStyle(document.documentElement);
  const ink = new THREE.Color(css.getPropertyValue('--ink-hex').trim());
  const uniforms = {
    uTime: { value: 0 }, uStir: { value: 0 }, uPoint: { value: new THREE.Vector2(-0.3, 0.3) },
    uFrom: { value: 0 }, uTo: { value: 0 }, uMix: { value: 1 },
    uInk: { value: ink.clone().multiplyScalar(1.5) }, uTape: { value: new THREE.Color(css.getPropertyValue('--tape-hex').trim()) },
  };
  const swatch = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2, 64, 80), new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, side: THREE.DoubleSide }));
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 2.35), new THREE.ShaderMaterial({ uniforms: { uInk: { value: ink } }, transparent: true, depthWrite: false, fragmentShader: shadowFrag, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }' }));
  shadow.position.set(0.09, -0.12, -0.2);
  const group = new THREE.Group();
  group.add(shadow, swatch);
  scene.add(group);

  const s = { rx: 0, ry: 0, tx: 0, ty: 0, visible: false, moving: false };
  let raf = 0;

  function draw() {
    group.rotation.set(-0.2 + s.rx, 0.2 + s.ry, 0.05);
    renderer.render(scene, camera);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = Math.max(4.9, 4.15 / camera.aspect);
    camera.updateProjectionMatrix();
    draw();
  }
  function wake() {
    if (raf || !s.visible) return;
    let prev = performance.now();
    const step = now => {
      const dt = Math.min((now - prev) / 1000, 0.05); prev = now;
      const k = 1 - Math.exp(-dt * 4);
      s.rx += (s.tx - s.rx) * k; s.ry += (s.ty - s.ry) * k;
      uniforms.uTime.value += dt;
      if (uniforms.uMix.value < 1) uniforms.uMix.value = Math.min(1, uniforms.uMix.value + dt / 0.95);
      uniforms.uStir.value *= Math.exp(-dt * 1.9);
      draw();
      const busy = uniforms.uMix.value < 1 || uniforms.uStir.value > 0.01 || Math.abs(s.tx - s.rx) + Math.abs(s.ty - s.ry) > 0.001;
      raf = busy && s.visible ? requestAnimationFrame(step) : 0;
    };
    raf = requestAnimationFrame(step);
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => { s.visible = e.isIntersecting; if (s.visible) wake(); }).observe(canvas);
  if (!reduced && matchMedia('(pointer: fine)').matches) {
    canvas.closest('section').addEventListener('pointermove', e => {
      s.ty = ((e.clientX / innerWidth) - 0.5) * 0.24; s.tx = ((e.clientY / innerHeight) - 0.5) * 0.16; wake();
    }, { passive: true });
  }
  resize();

  return {
    show(id) {
      if (id === uniforms.uTo.value) return;
      uniforms.uFrom.value = uniforms.uTo.value;
      uniforms.uTo.value = id;
      if (reduced) { uniforms.uMix.value = 1; draw(); return; }
      uniforms.uMix.value = 0; uniforms.uStir.value = 1; uniforms.uTime.value = 0;
      wake();
    },
  };
}
