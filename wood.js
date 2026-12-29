// The clearing: a flat pinstripe whose lines step back into depth and become tree trunks around open ground.
// One line is pink. It stands at the edge of the clearing and ends up beside the second statement.
import * as THREE from './vendor/three.module.min.js';

const HORIZON = 0.42;   // height of the horizon on screen, -1 bottom to 1 top
const EYE = 2.2;        // camera height
const WALK = 22;        // how far the camera walks while the page scrolls
const FOV = 40;
const F = 1 / Math.tan((FOV * Math.PI) / 360);

const vert = /* glsl */`
  attribute vec2 corner;          // x: side of the line, y: 0 foot, 1 top
  attribute vec4 tree;            // x, z, lean, seed
  attribute vec3 info;            // stripe position, kind (0 trunk, 1 shadow, 2 pink), shown in pinstripe
  uniform vec2 uRes;
  uniform float uOpen, uDpr;
  varying float vSide, vHalf, vAlpha, vKind;
  void main() {
    float kind = info.y;
    vec3 foot = vec3(tree.x, 0., tree.y);
    vec3 top = kind > .5 && kind < 1.5 ? foot + vec3(.35, 0., 2.6) : foot + vec3(tree.z, 16., 0.);
    vec4 c0 = projectionMatrix * viewMatrix * vec4(foot, 1.);
    vec4 c1 = projectionMatrix * viewMatrix * vec4(top, 1.);
    float d = c0.w;

    // the middle opens first, the edges follow
    float m = clamp(uOpen * 1.5 - abs(info.x) * .5, 0., 1.);
    m = m * m * (3. - 2. * m);

    vec2 wood0 = c0.xy / max(d, .2), wood1 = c1.xy / max(c1.w, .2);
    vec2 a = mix(vec2(info.x, -1.15), wood0, m);
    vec2 b = mix(vec2(info.x, 1.15), wood1, m);
    vec2 along = (b - a) * uRes;
    vec2 n = normalize(vec2(-along.y, along.x) + 1e-5);

    float w = mix(1.1, clamp(15. / max(d, .5) + .55, .7, 4.2), m);
    if (kind > 1.5) w = mix(1.6, 2.4, m);
    if (kind > .5 && kind < 1.5) w = 1.;
    w *= uDpr;

    float near = smoothstep(1.4, 4.5, d);
    float depth = mix(.86, .2, smoothstep(6., 62., d));
    vAlpha = mix(info.z * .34, depth * near, m);
    if (kind > .5 && kind < 1.5) vAlpha = m * near * .16 * (1. - corner.y);
    if (kind > 1.5) vAlpha = mix(.9, near, m);

    vHalf = w * .5;
    vSide = corner.x * (vHalf + 1.);
    vKind = kind;
    vec2 p = mix(a, b, corner.y) + n * vSide * 2. / uRes;
    gl_Position = vec4(p, 0., 1.);
  }`;

const frag = /* glsl */`
  precision highp float;
  uniform vec3 uInk, uTape;
  varying float vSide, vHalf, vAlpha, vKind;
  void main() {
    float edge = clamp(vHalf + .5 - abs(vSide), 0., 1.);
    gl_FragColor = vec4(vKind > 1.5 ? uTape : uInk, edge * vAlpha);
    #include <colorspace_fragment>
  }`;

const rng = seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function plant(aspect, count) {
  const rand = rng(1891), trees = [];
  // ground that must stay open, so the words always sit on white: a cone from each end of the walk
  const open = (aspect < 1 ? aspect * 1.12 : aspect * 0.64) / F;
  const clear = (x, z) => {
    const d0 = z, d1 = z - WALK;
    if (d0 > 0 && d0 < 27 && Math.abs(x) < open * d0) return true;
    return d1 > 0 && d1 < 27 && Math.abs(x) < open * d1;
  };
  let guard = 0;
  while (trees.length < count && guard++ < count * 40) {
    const z = 3 + Math.pow(rand(), 0.8) * 70;
    const x = (rand() * 2 - 1) * (z * aspect / F * 1.25 + 5);
    if (clear(x, z)) continue;
    trees.push({ x, z, lean: (rand() - 0.5) * 0.9, seed: rand() });
  }
  return trees;
}

export function startWood(canvas, { reduced }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
  renderer.setClearColor(0xffffff, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  const css = getComputedStyle(document.documentElement);
  const uniforms = {
    uRes: { value: new THREE.Vector2(1, 1) }, uOpen: { value: reduced ? 1 : 0 }, uDpr: { value: 1 },
    uInk: { value: new THREE.Color(css.getPropertyValue('--ink-hex').trim()) },
    uTape: { value: new THREE.Color(css.getPropertyValue('--tape-hex').trim()) },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  let mesh, shape = '';

  const state = { open: reduced ? 1 : 0, walk: 0, px: 0, tx: 0, visible: true };
  let raf = 0;

  function build(w, h) {
    const aspect = w / h, stripes = Math.max(17, Math.round(w / 24) | 1);
    const key = `${stripes}:${aspect.toFixed(2)}`;
    if (key === shape) return;
    shape = key;
    const count = w < 700 ? 230 : 460;
    const trees = plant(aspect, Math.max(count, stripes));
    const at = t => (F * t.x) / (t.z * aspect);
    const pick = trees.slice(0, stripes).sort((a, b) => at(a) - at(b));
    pick.forEach((t, i) => { t.sx = ((i + 0.5) / stripes) * 2 - 1; t.on = 1; });
    trees.slice(stripes).forEach(t => { t.sx = Math.max(-1, Math.min(1, at(t))); t.on = 0; });

    const rows = [];
    trees.forEach(t => rows.push([t, 1]));
    trees.forEach(t => rows.push([t, 0]));
    const pinkX = aspect < 1 ? -0.32 * 9 * aspect : -4.1;
    rows.push([{ x: pinkX, z: 31, lean: 0, seed: 0.5, sx: pick[Math.round(stripes * 0.41)].sx, on: 1 }, 2]);

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    geo.setAttribute('corner', new THREE.Float32BufferAttribute([-1, 0, 1, 0, -1, 1, 1, 1], 2));
    geo.setIndex([0, 1, 2, 2, 1, 3]);
    geo.instanceCount = rows.length;
    geo.setAttribute('tree', new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap(([t]) => [t.x, -t.z, t.lean, t.seed])), 4));
    geo.setAttribute('info', new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap(([t, k]) => [t.sx, k, t.on])), 3));
    if (mesh) { mesh.geometry.dispose(); mesh.geometry = geo; }
    else { mesh = new THREE.Mesh(geo, material); mesh.frustumCulled = false; scene.add(mesh); }
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, w < 700 ? 1.75 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    uniforms.uRes.value.set(w * dpr, h * dpr);
    uniforms.uDpr.value = dpr;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[9] = -HORIZON;   // shifted like an architect's lens, so the trunks stay upright
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    build(w, h);
    draw();
  }

  function draw() {
    uniforms.uOpen.value = state.open;
    camera.position.set(state.px * 0.55, EYE, -state.walk * WALK);
    renderer.render(scene, camera);
  }

  // Draws only while something is changing, so the page costs nothing when it is still.
  function wake() {
    if (raf || !state.visible) return;
    let prev = performance.now();
    const step = now => {
      const dt = Math.min((now - prev) / 1000, 0.05); prev = now;
      state.px += (state.tx - state.px) * (1 - Math.exp(-dt * 3.2));
      draw();
      raf = Math.abs(state.tx - state.px) > 0.002 && state.visible ? requestAnimationFrame(step) : 0;
    };
    raf = requestAnimationFrame(step);
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => { state.visible = e.isIntersecting; if (state.visible) wake(); }).observe(canvas);
  if (!reduced && matchMedia('(pointer: fine)').matches) {
    addEventListener('pointermove', e => { state.tx = (e.clientX / innerWidth) * 2 - 1; wake(); }, { passive: true });
  }
  resize();
  return { state, draw: () => { if (state.visible) wake(); } };
}
