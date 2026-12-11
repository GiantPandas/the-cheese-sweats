/* ============================================================
   THE CHEESE SWEATS — a spelunking descent
   three.js · browser game · part 00: boot & rendering core
   ============================================================ */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ---------- tiny helpers ---------- */
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smoothstep = THREE.MathUtils.smoothstep;
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const $ = (id) => document.getElementById(id);

function fatal(msg) {
  const el = $('fatal');
  const m = $('fatalMsg');
  if (el) el.style.display = 'flex';
  if (m) m.textContent = msg;
}

/* ---------- deterministic value noise ---------- */
function ihash(x, y, z) {
  let n = x * 1619 + y * 31337 + z * 6971 + 1013;
  n = (n << 13) ^ n;
  return 1.0 - ((n * (n * n * 15731 + 789221) + 1376312581) & 0x7fffffff) / 1073741824.0;
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const n000 = ihash(xi, yi, zi), n100 = ihash(xi + 1, yi, zi);
  const n010 = ihash(xi, yi + 1, zi), n110 = ihash(xi + 1, yi + 1, zi);
  const n001 = ihash(xi, yi, zi + 1), n101 = ihash(xi + 1, yi + 1, zi + 1);
  const n011 = ihash(xi, yi + 1, zi + 1), n111 = ihash(xi + 1, yi + 1, zi + 1);
  const x00 = lerp(n000, n100, u), x10 = lerp(n010, n110, u);
  const x01 = lerp(n001, n101, u), x11 = lerp(n011, n111, u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}
function fbm(x, y, z) {
  return 0.55 * vnoise(x, y, z) +
         0.30 * vnoise(x * 2.13 + 11, y * 2.13 + 11, z * 2.13 + 11) +
         0.15 * vnoise(x * 4.7 + 29, y * 4.7 + 29, z * 4.7 + 29);
}

/* ---------- global game state ---------- */
let state = 'title';            // title | playing | paused | celebrating | ended
let score = 0, cheesePts = 0, sweat = 0, peakMult = 1;
let cheeseEaten = 0, combo = 0, comboTimer = 0;
let elapsed = 0, shake = 0, muted = false;
let celebT = 0, nextLyric = 0;
const keys = Object.create(null);

/* ---------- renderer / scene / camera ---------- */
let renderer, scene, camera, composer, bloomPass;

function initRenderer() {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  $('app').appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07050d);
  scene.fog = new THREE.FogExp2(0x0a0714, 0.02);

  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 320);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.65, 0.6, 0.62);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });
}

function initLights() {
  scene.add(new THREE.AmbientLight(0x2a2438, 1.1));
  scene.add(new THREE.HemisphereLight(0x3a3450, 0x1a1208, 0.7));
  // soft fill so the spelunker's back and nearby rock never go pure black
  const camFill = new THREE.PointLight(0xffe0b0, 4, 12, 1.6);
  camera.add(camFill);
  scene.add(camera);
}

/* ============================================================
   part 01: the tunnel curve + the cave itself
   A descending, winding tunnel built ring-by-ring from a
   CatmullRom curve, with noisy rock relief, a flattened walkable
   floor, and depth-banded vertex colors. Ends in a wide cavern.
   ============================================================ */
const CTRL = [];
const N_CTRL = 18, SEG_LEN = 34, DROP = 7.6;
for (let i = 0; i <= N_CTRL; i++) {
  CTRL.push(new THREE.Vector3(
    Math.sin(i * 0.85) * 11 + Math.sin(i * 2.7) * 2.5,
    -i * DROP,
    i * SEG_LEN
  ));
}
const curve = new THREE.CatmullRomCurve3(CTRL, false, 'catmullrom', 0.5);
const curveLen = curve.getLength();
const TOTAL_DESCENT = N_CTRL * DROP; // meters of depth

/* shared frame scratch (never nest frameAt users!) */
const _f = {
  p: new THREE.Vector3(), tan: new THREE.Vector3(),
  right: new THREE.Vector3(), up: new THREE.Vector3(),
};
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function frameAt(t) {
  _f.p.copy(curve.getPointAt(t));
  _f.tan.copy(curve.getTangentAt(t)).normalize();
  _f.right.crossVectors(WORLD_UP, _f.tan).normalize();
  _f.up.crossVectors(_f.tan, _f.right).normalize();
  return _f;
}

function radiusAt(t) {
  let r = 7.2 + Math.sin(t * 37) * 0.7 + Math.sin(t * 13 + 2) * 0.5;
  r += smoothstep(t, 0.84, 0.985) * 13; // the cheese cavern up front
  return r;
}
function floorDepthAt(t) { return radiusAt(t) * 0.72; }

const _fp = new THREE.Vector3();
function floorYAt(t) {
  curve.getPointAt(t, _fp);
  return _fp.y - floorDepthAt(t);
}
function chordHalfAt(t) {
  const r = radiusAt(t), fd = floorDepthAt(t);
  return Math.sqrt(Math.max(0.5, r * r - fd * fd));
}
function latMaxAt(t) { return Math.max(1.2, chordHalfAt(t) - 0.7); }

/* world position on the floor of the tunnel at curve param t,
   lateral offset `lat`, `yAboveFloor` above the floor plane */
const _pa = new THREE.Vector3();
function posAt(t, lat, yAboveFloor, out) {
  const f = frameAt(t);
  out.copy(f.p).addScaledVector(f.right, lat);
  out.y = f.p.y - floorDepthAt(t) + yAboveFloor;
  return out;
}

function buildTunnel() {
  const TSEG = 480, RSEG = 28;
  const pos = [], col = [], idx = [];
  const cTop = new THREE.Color(0x77604a);
  const cDeep = new THREE.Color(0x40344a);
  const cWarm = new THREE.Color(0x6e4a2f);
  const c = new THREE.Color();

  for (let i = 0; i <= TSEG; i++) {
    const t = i / TSEG;
    const fr = frameAt(t);
    const px = fr.p.x, py = fr.p.y, pz = fr.p.z;
    const rx = fr.right.x, ry = fr.right.y, rz = fr.right.z;
    const ux = fr.up.x, uy = fr.up.y, uz = fr.up.z;
    const r0 = radiusAt(t);
    const floorY = py - floorDepthAt(t);

    for (let j = 0; j < RSEG; j++) {
      const th = (j / RSEG) * TAU;
      const ct = Math.cos(th), st = Math.sin(th);
      // noise sampled on a circle in (cos,sin) so the ring seam matches
      const n = fbm(ct * 1.7 + t * 55, st * 1.7, t * 24 + 7);
      const n2 = fbm(ct * 3.3 + t * 90 + 31, st * 3.3, t * 47 + 3);
      const r = r0 * (0.88 + 0.24 * n + 0.06 * n2);

      let x = px + (rx * ct + ux * st) * r;
      let y = py + (ry * ct + uy * st) * r;
      const z = pz + (rz * ct + uz * st) * r;

      // flatten the bottom of the ring into a walkable floor
      if (y < floorY) y = floorY + 0.06 * n2;

      pos.push(x, y, z);

      const depth = clamp(-y / TOTAL_DESCENT, 0, 1);
      c.copy(cTop).lerp(cDeep, depth);
      const strata = 0.5 + 0.5 * Math.sin(y * 1.9 + n * 5);
      c.lerp(cWarm, strata * 0.16);
      c.multiplyScalar(1.0 + 0.35 * (0.5 + 0.5 * n2));
      col.push(c.r, c.g, c.b);
    }
  }

  for (let i = 0; i < TSEG; i++) {
    for (let j = 0; j < RSEG; j++) {
      const a = i * RSEG + j;
      const b = i * RSEG + (j + 1) % RSEG;
      const cc = (i + 1) * RSEG + j;
      const d = (i + 1) * RSEG + (j + 1) % RSEG;
      idx.push(a, cc, b, b, cc, d);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.96, metalness: 0.02,
    side: THREE.DoubleSide, flatShading: true,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

/* ============================================================
   part 02: cave decor (instanced rocks / stalactites / crystals)
   + particles: dust motes, ceiling drips, burst pool, sparkles
   ============================================================ */
function stdMat(color, opts) {
  return new THREE.MeshStandardMaterial(
    Object.assign({ color, roughness: 0.85, metalness: 0.05 }, opts || {})
  );
}

/* instancing scratch — placers write into these */
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v3 = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _v3c = new THREE.Vector3();
const _col = new THREE.Color();
const _euler = new THREE.Euler();

function makeInstanced(geo, mat, count, placer) {
  const im = new THREE.InstancedMesh(geo, mat, count);
  for (let i = 0; i < count; i++) {
    placer(i);
    _m4.compose(_v3, _q, _v3b);
    im.setMatrixAt(i, _m4);
    im.setColorAt(i, _col);
  }
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.castShadow = true;
  im.receiveShadow = true;
  scene.add(im);
  return im;
}

function scatterRocks() {
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const mat = stdMat(0x6b5a4a, { roughness: 1, flatShading: true });
  makeInstanced(geo, mat, 240, () => {
    const t = rand(0.015, 0.985);
    const lat = rand(-1, 1) * chordHalfAt(t) * rand(0.55, 1.0);
    const s = rand(0.35, 1.5);
    posAt(t, lat, s * 0.22, _v3);
    _euler.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
    _q.setFromEuler(_euler);
    _v3b.set(s * rand(0.8, 1.3), s * rand(0.55, 0.9), s * rand(0.8, 1.3));
    _col.setHSL(0.07 + rand(-0.02, 0.02), rand(0.15, 0.3), rand(0.16, 0.3));
  });
}

function scatterPebbles() {
  const geo = new THREE.IcosahedronGeometry(0.14, 0);
  const mat = stdMat(0x5f5044, { roughness: 1, flatShading: true });
  makeInstanced(geo, mat, 320, () => {
    const t = rand(0.01, 0.99);
    const lat = rand(-1, 1) * chordHalfAt(t) * 0.95;
    const s = rand(0.4, 1.2);
    posAt(t, lat, s * 0.08, _v3);
    _euler.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
    _q.setFromEuler(_euler);
    _v3b.setScalar(s);
    _col.setHSL(0.08, rand(0.1, 0.25), rand(0.14, 0.28));
  });
}

function scatterStalactites() {
  const geo = new THREE.ConeGeometry(0.5, 1, 7);
  const mat = stdMat(0x4a3c34, { roughness: 1, flatShading: true });
  makeInstanced(geo, mat, 170, () => {
    const t = rand(0.01, 0.985);
    const th = rand(0.36, 2.78); // upper arc of the ring
    const ct = Math.cos(th), st = Math.sin(th);
    const fr = frameAt(t);
    const r0 = radiusAt(t) * 0.92;
    _v3c.set(
      fr.right.x * ct + fr.up.x * st,
      fr.right.y * ct + fr.up.y * st,
      fr.right.z * ct + fr.up.z * st
    ).normalize(); // axis -> ceiling point
    _v3.copy(fr.p).addScaledVector(_v3c, r0);
    _q.setFromUnitVectors(WORLD_UP, _v3c.clone().negate()); // apex toward the middle
    _euler.set(rand(-0.18, 0.18), rand(-0.3, 0.3), rand(-0.18, 0.18));
    _q2.setFromEuler(_euler);
    _q.multiply(_q2);
    const sy = rand(1.6, 5.5), sxz = rand(0.45, 1.1);
    _v3b.set(sxz, sy, sxz);
    _col.setHSL(0.08, rand(0.1, 0.2), rand(0.12, 0.24));
  });
}

function scatterStalagmites() {
  const geo = new THREE.ConeGeometry(0.6, 1, 7);
  const mat = stdMat(0x55453a, { roughness: 1, flatShading: true });
  makeInstanced(geo, mat, 110, () => {
    const t = rand(0.02, 0.97);
    const latMax = latMaxAt(t);
    const side = Math.random() < 0.5 ? -1 : 1;
    const lo = Math.min(4.4, latMax * 0.55);
    const lat = side * rand(lo, Math.max(lo + 0.2, latMax - 0.4));
    const sy = rand(0.9, 3.6), sxz = rand(0.5, 1.2);
    posAt(t, lat, sy * 0.35, _v3);
    _euler.set(rand(-0.14, 0.14), rand(0, TAU), rand(-0.14, 0.14));
    _q.setFromEuler(_euler);
    _v3b.set(sxz, sy, sxz);
    _col.setHSL(0.07, rand(0.1, 0.22), rand(0.14, 0.26));
  });
}

function scatterCrystals() {
  const geo = new THREE.OctahedronGeometry(0.5, 0);
  const cyanMat = stdMat(0x59ffd9, { emissive: 0x2ee6c0, emissiveIntensity: 1.3, roughness: 0.25, metalness: 0.1, flatShading: true });
  const violetMat = stdMat(0xb06bff, { emissive: 0x8a3cf0, emissiveIntensity: 1.3, roughness: 0.25, metalness: 0.1, flatShading: true });
  const placer = () => {
    const t = rand(0.02, 0.97);
    const th = rand(0, TAU);
    const ct = Math.cos(th), st = Math.sin(th);
    const fr = frameAt(t);
    const r = radiusAt(t) * rand(0.8, 0.95);
    _v3.set(
      fr.p.x + (fr.right.x * ct + fr.up.x * st) * r,
      fr.p.y + (fr.right.y * ct + fr.up.y * st) * r,
      fr.p.z + (fr.right.z * ct + fr.up.z * st) * r
    );
    _euler.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
    _q.setFromEuler(_euler);
    const s = rand(0.35, 1.25);
    _v3b.set(s, s * rand(1.2, 2), s);
    _col.setRGB(1, 1, 1);
  };
  makeInstanced(geo, cyanMat, 45, placer);
  makeInstanced(geo, violetMat, 40, placer);
}

function crystalLights() {
  const spots = [0.07, 0.19, 0.31, 0.43, 0.55, 0.67, 0.79, 0.88];
  const colors = [0x59ffd9, 0xb06bff, 0xffb347, 0x59ffd9, 0xb06bff, 0x59ffd9, 0xffb347, 0xb06bff];
  spots.forEach((t, i) => {
    const lat = (i % 2 ? 1 : -1) * rand(2.2, 3.4);
    const L = new THREE.PointLight(colors[i], 70, 32, 1.7);
    posAt(t, lat, 1.3, L.position);
    scene.add(L);
  });
}

/* ---------- dust motes ---------- */
let dustPoints;
function makeDust() {
  const N = 650;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const t = rand(0.005, 0.99);
    const th = rand(0, TAU);
    const d = Math.sqrt(Math.random()) * radiusAt(t) * 0.75;
    const ct = Math.cos(th) * d, st = Math.sin(th) * d;
    const fr = frameAt(t);
    pos[i * 3] = fr.p.x + fr.right.x * ct + fr.up.x * st;
    pos[i * 3 + 1] = fr.p.y + fr.right.y * ct + fr.up.y * st;
    pos[i * 3 + 2] = fr.p.z + fr.right.z * ct + fr.up.z * st;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustPoints = new THREE.Points(g, new THREE.PointsMaterial({
    color: 0xffe9b0, size: 0.05, transparent: true, opacity: 0.4,
    sizeAttenuation: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dustPoints.frustumCulled = false;
  scene.add(dustPoints);
}

/* ---------- ceiling drips (with cave-plink SFX near the player) ---------- */
const drips = [];
let dripPoints;
function makeDrips() {
  const N = 34;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const t = rand(0.01, 0.98);
    const th = rand(0.5, 2.6);
    const ct = Math.cos(th), st = Math.sin(th);
    const fr = frameAt(t);
    const r = radiusAt(t) * 0.85;
    drips.push({
      t,
      x: fr.p.x + (fr.right.x * ct + fr.up.x * st) * r,
      y: fr.p.y + (fr.right.y * ct + fr.up.y * st) * r,
      z: fr.p.z + (fr.right.z * ct + fr.up.z * st) * r,
      vy: 0, active: false, wait: rand(0, 6),
    });
    pos[i * 3 + 1] = -9999;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dripPoints = new THREE.Points(g, new THREE.PointsMaterial({
    color: 0x9fd8ff, size: 0.07, transparent: true, opacity: 0.85,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dripPoints.frustumCulled = false;
  scene.add(dripPoints);
}

const _dripScratch = new THREE.Vector3();
function updateDrips(dt) {
  const attr = dripPoints.geometry.attributes.position;
  for (let i = 0; i < drips.length; i++) {
    const d = drips[i];
    if (!d.active) {
      d.wait -= dt;
      if (d.wait <= 0) { d.active = true; d.vy = 0; }
      attr.array[i * 3 + 1] = -9999;
      continue;
    }
    d.vy -= 14 * dt;
    d.y += d.vy * dt;
    if (d.y <= floorYAt(d.t) + 0.05) {
      d.active = false;
      d.wait = rand(2, 7);
      attr.array[i * 3 + 1] = -9999;
      _dripScratch.set(d.x, d.y, d.z);
      if (_dripScratch.distanceTo(rig.group.position) < 14 &&
          Math.random() < 0.4 && window.CheeseAudio) {
        CheeseAudio.drip();
      }
      continue;
    }
    attr.array[i * 3] = d.x;
    attr.array[i * 3 + 1] = d.y;
    attr.array[i * 3 + 2] = d.z;
  }
  attr.needsUpdate = true;
}

/* ---------- generic particle burst pool (cheese crumbs, sweat, hits, confetti) ---------- */
class BurstPool {
  constructor(max) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.grav = new Float32Array(max);
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -9999;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.13, vertexColors: true, transparent: true, opacity: 0.95,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.cursor = 0;
  }
  spawn(p, n, opts) {
    opts = opts || {};
    const colors = opts.colors || [new THREE.Color(0xffd24a)];
    const speed = opts.speed != null ? opts.speed : 3;
    const up = opts.up != null ? opts.up : 2;
    const life = opts.life != null ? opts.life : 0.9;
    const grav = opts.grav != null ? opts.grav : 9;
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      this.pos[i * 3] = p.x + rand(-0.15, 0.15);
      this.pos[i * 3 + 1] = p.y + rand(-0.15, 0.15);
      this.pos[i * 3 + 2] = p.z + rand(-0.15, 0.15);
      const a = rand(0, TAU), b = rand(-1, 1);
      const s = speed * rand(0.4, 1.2);
      const h = Math.sqrt(Math.max(0, 1 - b * b));
      this.vel[i * 3] = Math.cos(a) * h * s;
      this.vel[i * 3 + 1] = Math.abs(b) * s * 0.7 + up * rand(0.4, 1.2);
      this.vel[i * 3 + 2] = Math.sin(a) * h * s;
      this.life[i] = life * rand(0.6, 1.2);
      this.grav[i] = grav;
      const cc = colors[(Math.random() * colors.length) | 0];
      this.col[i * 3] = cc.r;
      this.col[i * 3 + 1] = cc.g;
      this.col[i * 3 + 2] = cc.b;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[i * 3 + 1] = -9999;
        continue;
      }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    if (any) this.points.geometry.attributes.position.needsUpdate = true;
  }
}
let burst;

/* ---------- sparkles over the cheese mountain ---------- */
let sparkles;
function makeSparkles(center, radius) {
  const N = 110;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = rand(0, TAU), rr = Math.sqrt(Math.random()) * radius;
    pos[i * 3] = center.x + Math.cos(a) * rr;
    pos[i * 3 + 1] = center.y + rand(0.2, 6);
    pos[i * 3 + 2] = center.z + Math.sin(a) * rr * 0.8;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sparkles = new THREE.Points(g, new THREE.PointsMaterial({
    color: 0xffe28a, size: 0.1, transparent: true, opacity: 0.8,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  sparkles.frustumCulled = false;
  scene.add(sparkles);
}

/* ============================================================
   part 03: swiss cheese — real holed wedges, the mountain,
   the golden trophy wheel, and the collection logic
   ============================================================ */
const cheeseMat = new THREE.MeshStandardMaterial({
  color: 0xf7c948, emissive: 0xcf8a00, emissiveIntensity: 0.3,
  roughness: 0.5, metalness: 0.05, side: THREE.DoubleSide,
});
const wheelMat = new THREE.MeshStandardMaterial({
  color: 0xf2bf35, emissive: 0xc07d00, emissiveIntensity: 0.55,
  roughness: 0.45, metalness: 0.08,
});

let wedgeGeo;

function wedgeGeometry() {
  const W = 3.0, H = 2.0, D = 1.5;
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(W, 0);
  s.lineTo(W, H);
  s.quadraticCurveTo(W * 0.45, H * 0.78, 0, 0); // slightly convex rind
  const hole = (cx, cy, r) => {
    const p = new THREE.Path();
    p.absarc(cx, cy, r, 0, TAU, true);
    s.holes.push(p);
  };
  hole(W * 0.62, H * 0.30, 0.30);
  hole(W * 0.80, H * 0.60, 0.24);
  hole(W * 0.42, H * 0.22, 0.17);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: D, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06,
    bevelSegments: 2, steps: 1, curveSegments: 14,
  });
  g.translate(-W / 2, 0, -D / 2);
  return g;
}

const cheeses = [];
const CHEESE_COUNT = 46;

function placeCheese() {
  wedgeGeo = wedgeGeometry();
  for (let i = 0; i < CHEESE_COUNT; i++) {
    const t = lerp(0.035, 0.83, i / (CHEESE_COUNT - 1)) + rand(-0.006, 0.006);
    const lat = rand(-0.78, 0.78) * latMaxAt(t);
    const floating = Math.random() < 0.3;
    const yOff = floating ? rand(0.95, 1.45) : 0.03;
    const s = rand(0.55, 0.95);
    const m = new THREE.Mesh(wedgeGeo, cheeseMat);
    posAt(t, lat, yOff, m.position);
    m.rotation.y = rand(0, TAU);
    m.scale.setScalar(s);
    m.castShadow = true;
    scene.add(m);
    cheeses.push({
      mesh: m, t, lat, yOff,
      baseY: m.position.y,
      phase: rand(0, TAU),
      floating, collected: false, s,
      tickEl: null,
    });
  }
}

/* the huge cheese pile + trophy at the bottom of the tunnel */
const mountain = { center: new THREE.Vector3(), trophy: null };

function buildMountain() {
  const tMid = 0.958;
  posAt(tMid, 0, 0, mountain.center);

  const pile = new THREE.Group();
  for (let i = 0; i < 34; i++) {
    const a = rand(0, TAU);
    const rr = Math.sqrt(Math.random()) * 7;
    const dx = Math.cos(a) * rr, dz = Math.sin(a) * rr * 0.85;
    const t = clamp(tMid + dz / curveLen, 0.94, 0.99);
    const h = Math.pow(Math.max(0, 1 - rr / 7.5), 1.4) * rand(1.2, 4.2);
    const m = new THREE.Mesh(wedgeGeo, cheeseMat);
    posAt(t, dx, h + 0.15, m.position);
    m.rotation.set(rand(-0.35, 0.35), rand(0, TAU), rand(-0.35, 0.35));
    m.scale.setScalar(rand(0.7, 1.5));
    m.castShadow = true;
    pile.add(m);
  }

  const wheels = [
    [3.2, -2.5, 2.0, 0.95],
    [-3.8, 1.8, 1.6, 0.8],
    [1.5, 3.6, 2.3, 1.1],
  ];
  wheels.forEach(([dx, dz, r, h]) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.06, h, 22), wheelMat);
    const t = clamp(tMid + dz / curveLen, 0.94, 0.99);
    posAt(t, dx, h * 0.45, w.position);
    w.rotation.set(rand(-0.2, 0.2), rand(0, TAU), rand(-0.25, 0.25));
    w.castShadow = true;
    pile.add(w);
  });
  scene.add(pile);

  // trophy: golden wheel on a rock pedestal at the heart of the pile
  const ped = new THREE.Mesh(
    new THREE.DodecahedronGeometry(1.3, 0),
    stdMat(0x3a2f2a, { roughness: 1, flatShading: true })
  );
  posAt(tMid, 0, 0.9, ped.position);
  ped.scale.set(1.2, 0.9, 1.2);
  ped.castShadow = true;
  scene.add(ped);

  const trophy = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.25, 0.55, 26),
    new THREE.MeshStandardMaterial({
      color: 0xffd23f, emissive: 0xff9d00, emissiveIntensity: 0.7,
      roughness: 0.3, metalness:0.35,
    })
  );
  posAt(tMid, 0, 2.15, trophy.position);
  trophy.userData.baseY = trophy.position.y;
  trophy.castShadow = true;
  scene.add(trophy);
  mountain.trophy = trophy;

  // warm "treasure glow" so the pile, the dog and the celebration are lit
  const mtLight = new THREE.PointLight(0xffb347, 22, 26, 1.7);
  mtLight.position.copy(mountain.center);
  mtLight.position.y += 3;
  scene.add(mtLight);

  makeSparkles(mountain.center, 8);
}

function updateCheese(dt) {
  cheeseMat.emissiveIntensity = 0.27 + 0.07 * Math.sin(elapsed * 2.4);
  for (const c of cheeses) {
    if (c.collected || !c.floating) continue;
    c.mesh.position.y = c.baseY + Math.sin(elapsed * 1.6 + c.phase) * 0.18;
    c.mesh.rotation.y += dt * 0.8;
  }
  if (mountain.trophy) {
    mountain.trophy.rotation.y += dt * 0.6;
    mountain.trophy.position.y =
      mountain.trophy.userData.baseY + Math.sin(elapsed * 2) * 0.12;
  }
  if (sparkles) sparkles.material.opacity = 0.55 + 0.35 * Math.sin(elapsed * 3.1);
}

/* ============================================================
   part 04: the actors — you (the spelunker), Cheddar the dog,
   bats and rats, all built from primitives
   ============================================================ */
let rig;   // spelunker
let dogRig; // Cheddar

function addPart(parent, geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

function buildSpelunker() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);

  const skin = stdMat(0xe8b489);
  const suit = stdMat(0x7c6448);
  const vest = stdMat(0x6a7245);
  const boot = stdMat(0x2c2520);
  const helm = stdMat(0xff8c1a, { emissive: 0x552200, emissiveIntensity: 0.25 });
  const pack = stdMat(0x8a5a33);
  const scarfM = stdMat(0xc23b2e);
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);

  // legs — pivot groups at the hips so they can swing
  const legL = new THREE.Group();
  legL.position.set(-0.13, 0.74, 0);
  body.add(legL);
  addPart(legL, cap(0.095, 0.42), suit, 0, -0.26, 0);
  addPart(legL, new THREE.BoxGeometry(0.16, 0.12, 0.28), boot, 0, -0.52, 0.04);
  const legR = legL.clone();
  legR.position.x = 0.13;
  body.add(legR);

  // torso + vest
  addPart(body, cap(0.29, 0.5), suit, 0, 1.12, 0);
  addPart(body, cap(0.315, 0.24), vest, 0, 1.2, 0);

  // arms — pivot groups at the shoulders
  const armL = new THREE.Group();
  armL.position.set(-0.37, 1.44, 0);
  body.add(armL);
  addPart(armL, cap(0.075, 0.36), suit, 0, -0.22, 0);
  addPart(armL, new THREE.SphereGeometry(0.075, 10, 8), skin, 0, -0.44, 0);
  const armR = armL.clone();
  armR.position.x = 0.37;
  body.add(armR);

  // head + helmet + headlamp
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 1.68, 0);
  body.add(headGrp);
  addPart(headGrp, new THREE.SphereGeometry(0.2, 16, 12), skin, 0, 0, 0);
  addPart(headGrp, new THREE.SphereGeometry(0.255, 16, 10, 0, TAU, 0, Math.PI * 0.55), helm, 0, 0.02, 0);
  const brim = addPart(headGrp, new THREE.TorusGeometry(0.26, 0.035, 8, 20), helm, 0, 0.01, 0);
  brim.rotation.x = Math.PI / 2;

  const lampBody = addPart(
    headGrp, new THREE.CylinderGeometry(0.06, 0.075, 0.12, 10),
    stdMat(0x808a94, { metalness: 0.6, roughness: 0.4 }), 0, 0.08, 0.24
  );
  lampBody.rotation.x = Math.PI / 2;
  addPart(
    headGrp, new THREE.CircleGeometry(0.055, 12),
    new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffedb0, emissiveIntensity: 2.6 }),
    0, 0.08, 0.305
  );

  // scarf + backpack + bedroll
  const scarf = addPart(body, new THREE.TorusGeometry(0.17, 0.05, 8, 16), scarfM, 0, 1.5, 0);
  scarf.rotation.x = Math.PI / 2;
  addPart(body, new THREE.BoxGeometry(0.42, 0.48, 0.22), pack, 0, 1.2, -0.3);
  const roll = addPart(body, new THREE.CylinderGeometry(0.09, 0.09, 0.46, 10), stdMat(0x9a8f7a), 0, 1.46, -0.3);
  roll.rotation.z = Math.PI / 2;

  // the headlamp: a shadow-casting spotlight + a warm fill point light
  const spot = new THREE.SpotLight(0xffe8c0, 340, 70, 0.62, 0.5, 1.55);
  spot.position.set(0, 1.76, 0.3);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0015;
  spot.shadow.camera.near = 0.5;
  spot.shadow.camera.far = 48;
  g.add(spot);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, 0.6, 7);
  g.add(spotTarget);
  spot.target = spotTarget;
  const lampPoint = new THREE.PointLight(0xffd9a0, 12, 12, 1.8);
  lampPoint.position.set(0, 1.7, 0.35);
  g.add(lampPoint);

  return { group: g, body, legL, legR, armL, armR, headGrp, spot, lampPoint };
}

function buildDog() {
  const g = new THREE.Group();
  const fur = stdMat(0xd9a05b);
  const furL = stdMat(0xecd9b0);
  const dark = stdMat(0x33261d);

  const bodyM = addPart(g, new THREE.CapsuleGeometry(0.21, 0.44, 4, 10), fur, 0, 0.44, -0.05);
  bodyM.rotation.x = Math.PI / 2;
  addPart(g, new THREE.SphereGeometry(0.17, 12, 10), furL, 0, 0.46, 0.2); // chest

  const head = new THREE.Group();
  head.position.set(0, 0.68, 0.34);
  g.add(head);
  addPart(head, new THREE.SphereGeometry(0.19, 14, 12), fur, 0, 0, 0);
  const snout = addPart(head, new THREE.SphereGeometry(0.1, 10, 8), furL, 0, -0.05, 0.15);
  snout.scale.set(0.85, 0.7, 1.25);
  addPart(head, new THREE.SphereGeometry(0.045, 8, 6), dark, 0, -0.02, 0.27); // nose
  const earL = addPart(head, new THREE.SphereGeometry(0.09, 8, 6), fur, -0.16, 0.02, -0.02);
  earL.scale.set(0.5, 1.5, 0.85);
  earL.rotation.z = 0.35;
  const earR = addPart(head, new THREE.SphereGeometry(0.09, 8, 6), fur, 0.16, 0.02, -0.02);
  earR.scale.set(0.5, 1.5, 0.85);
  earR.rotation.z = -0.35;
  addPart(head, new THREE.SphereGeometry(0.032, 8, 6), dark, -0.08, 0.05, 0.16);
  addPart(head, new THREE.SphereGeometry(0.032, 8, 6), dark, 0.08, 0.05, 0.16);

  // legs + paws
  const legGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.3, 8);
  [[-0.12, 0.16], [0.12, 0.16], [-0.12, -0.2], [0.12, -0.2]].forEach(([x, z]) => {
    addPart(g, legGeo, fur, x, 0.17, z);
    addPart(g, new THREE.SphereGeometry(0.055, 8, 6), furL, x, 0.04, z + 0.02);
  });

  // tail (wags!)
  const tailGrp = new THREE.Group();
  tailGrp.position.set(0, 0.56, -0.28);
  g.add(tailGrp);
  const tail = addPart(tailGrp, new THREE.ConeGeometry(0.055, 0.36, 7), fur, 0, 0.16, -0.06);
  tail.rotation.x = -0.5;

  // collar + glowing tag
  const collar = addPart(g, new THREE.TorusGeometry(0.14, 0.028, 8, 16), stdMat(0xc23b2e), 0, 0.56, 0.26);
  collar.rotation.x = 1.25;
  addPart(
    g, new THREE.SphereGeometry(0.045, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xff9d00, emissiveIntensity: 1.3 }),
    0, 0.47, 0.33
  );

  return { group: g, head, tailGrp };
}

function buildBat() {
  const g = new THREE.Group();
  const darkMat = stdMat(0x2b2338, { roughness: 0.9 });
  const wingMat = stdMat(0x241d30, {
    side: THREE.DoubleSide, emissive: 0x1a0f2e, emissiveIntensity: 0.5, roughness: 0.9,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), darkMat);
  body.scale.set(1, 0.85, 1.35);
  body.castShadow = true;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), darkMat);
  head.position.set(0, 0.03, 0.2);
  g.add(head);

  const earGeo = new THREE.ConeGeometry(0.045, 0.13, 5);
  const earL = new THREE.Mesh(earGeo, darkMat);
  earL.position.set(-0.06, 0.13, 0.17);
  earL.rotation.x = -0.3;
  g.add(earL);
  const earR = earL.clone();
  earR.position.x = 0.06;
  g.add(earR);

  // glowing eyes — they bloom in the dark
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x331111, emissive: 0xff4422, emissiveIntensity: 2.4 });
  const eyeGeo = new THREE.SphereGeometry(0.028, 6, 5);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.05, 0.05, 0.26);
  g.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.05, 0.05, 0.26);
  g.add(eyeR);

  // scalloped bat wing, laid flat, flapping around the body axis
  const ws = new THREE.Shape();
  ws.moveTo(0, 0);
  ws.lineTo(0.3, 0.22);
  ws.lineTo(0.75, 0.26);
  ws.lineTo(1.0, 0.1);
  ws.lineTo(0.82, -0.02);
  ws.lineTo(0.62, 0.05);
  ws.lineTo(0.45, -0.06);
  ws.lineTo(0.22, -0.02);
  ws.lineTo(0, 0);
  const wingGeo = new THREE.ShapeGeometry(ws);

  const wingR = new THREE.Group(); // +X side
  wingR.position.set(0.08, 0.04, 0);
  g.add(wingR);
  const wmR = new THREE.Mesh(wingGeo, wingMat);
  wmR.rotation.x = -Math.PI / 2;
  wingR.add(wmR);

  const wingL = new THREE.Group(); // -X side (mirrored)
  wingL.position.set(-0.08, 0.04, 0);
  wingL.scale.x = -1;
  g.add(wingL);
  const wmL = new THREE.Mesh(wingGeo, wingMat);
  wmL.rotation.x = -Math.PI / 2;
  wingL.add(wmL);

  return { group: g, wingL, wingR };
}

function buildRat() {
  const g = new THREE.Group();
  const fur = stdMat(0x5f5560);
  const pinkish = stdMat(0x8a6a72);
  const dark = stdMat(0x2a2228);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.38, 4, 10), fur);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.2, 0);
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), fur);
  head.scale.set(0.9, 0.9, 1.15);
  head.position.set(0, 0.24, 0.26);
  g.add(head);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 6), pinkish);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.21, 0.4);
  g.add(snout);

  const earGeo = new THREE.SphereGeometry(0.075, 8, 6);
  const earL = new THREE.Mesh(earGeo, pinkish);
  earL.scale.set(1, 1, 0.35);
  earL.position.set(-0.09, 0.36, 0.2);
  g.add(earL);
  const earR = earL.clone();
  earR.position.x = 0.09;
  g.add(earR);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff3322, emissiveIntensity: 1.8 });
  const eyeGeo = new THREE.SphereGeometry(0.025, 6, 5);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.06, 0.27, 0.34);
  g.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.06, 0.27, 0.34);
  g.add(eyeR);

  // curly tail
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.22, -0.18),
    new THREE.Vector3(0, 0.3, -0.42),
    new THREE.Vector3(0.08, 0.22, -0.62),
    new THREE.Vector3(-0.04, 0.14, -0.8),
  ]);
  const tailGrp = new THREE.Group();
  g.add(tailGrp);
  const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.022, 5), pinkish);
  tailGrp.add(tail);

  // little legs
  const legGeo = new THREE.CylinderGeometry(0.03, 0.035, 0.12, 6);
  [[-0.09, 0.12], [0.09, 0.12], [-0.09, -0.12], [0.09, -0.12]].forEach(([x, z]) => {
    const l = new THREE.Mesh(legGeo, dark);
    l.position.set(x, 0.07, z);
    g.add(l);
  });

  return { group: g, tailGrp, body };
}

/* ============================================================
   part 05: enemy AI
   Bats hover in the dark, then dive-bomb you.
   Rats scuttle along the floor — some chase you, some
   specialize in stealing uncollected cheese wedges.
   ============================================================ */
const bats = [];
const rats = [];

const _btarget = new THREE.Vector3();
const _bdir = new THREE.Vector3();
const _baway = new THREE.Vector3();
const _bchest = new THREE.Vector3();
const _bclamp = new THREE.Vector3();

function spawnEnemies() {
  const NB = 12;
  for (let i = 0; i < NB; i++) {
    const b = buildBat();
    const t = clamp(0.06 + (i / (NB - 1)) * 0.78 + rand(-0.02, 0.02), 0.03, 0.86);
    const bat = {
      group: b.group, wingL: b.wingL, wingR: b.wingR,
      t,
      lat: rand(-0.6, 0.6) * latMaxAt(t),
      hoverY: rand(2.4, 4.4),
      bobPh: rand(0, TAU), flapPh: rand(0, TAU),
      state: 'hover', cooldown: rand(0, 2), timer: 0,
      vel: new THREE.Vector3(),
      squeakT: rand(2, 8),
    };
    posAt(bat.t, bat.lat, bat.hoverY, bat.group.position);
    scene.add(bat.group);
    bats.push(bat);
  }

  const NR = 10;
  for (let i = 0; i < NR; i++) {
    const r = buildRat();
    const t = clamp(0.05 + (i / (NR - 1)) * 0.8 + rand(-0.02, 0.02), 0.03, 0.87);
    const rat = {
      group: r.group, tailGrp: r.tailGrp, body: r.body,
      t,
      lat: rand(-0.8, 0.8) * latMaxAt(t),
      state: 'idle', timer: 0, bobPh: rand(0, TAU),
      thief: Math.random() < 0.4,
      target: null,
      squeakT: rand(3, 9),
    };
    posAt(rat.t, rat.lat, 0, rat.group.position);
    scene.add(rat.group);
    rats.push(rat);
  }
}

function keepInsideCave(pos, scratch) {
  const fr = frameAt(player.t);
  scratch.copy(pos).sub(fr.p);
  const rr = scratch.length();
  const lim = radiusAt(player.t) * 0.8;
  if (rr > lim && rr > 0.001) {
    scratch.multiplyScalar(lim / rr);
    pos.copy(fr.p).add(scratch);
  }
}

function updateBats(dt) {
  _bchest.copy(rig.group.position);
  _bchest.y += 0.95;

  for (const b of bats) {
    const dT = Math.abs(b.t - player.t);
    b.group.visible = dT < 0.14;
    if (dT >= 0.09) continue;

    b.cooldown = Math.max(0, b.cooldown - dt);
    b.squeakT -= dt;

    // wing flap
    const rate = b.state === 'dive' ? 26 : 15;
    b.flapPh += dt * rate;
    const flap = Math.sin(b.flapPh) * 0.85 + 0.15;
    b.wingL.rotation.z = -flap;
    b.wingR.rotation.z = flap;

    const distChest = b.group.position.distanceTo(_bchest);

    if (b.state === 'hover') {
      b.bobPh += dt;
      posAt(b.t, b.lat, b.hoverY + Math.sin(b.bobPh * 1.7) * 0.6, _btarget);
      b.group.position.lerp(_btarget, 1 - Math.exp(-3 * dt));
      const fr = frameAt(b.t);
      b.group.rotation.y = Math.atan2(fr.tan.x, fr.tan.z);
      b.group.rotation.x = Math.sin(b.bobPh * 1.7) * 0.1;
      if (b.squeakT <= 0 && distChest < 16 && window.CheeseAudio) {
        CheeseAudio.batSqueak();
        b.squeakT = rand(4, 9);
      }
      if (distChest < 13 && b.cooldown <= 0 && Math.random() < dt * 1.2) {
        b.state = 'dive';
        b.timer = 0;
        if (Math.random() < 0.7 && window.CheeseAudio) CheeseAudio.batSqueak();
      }
    } else if (b.state === 'dive') {
      b.timer += dt;
      const speed = 6 + b.timer * 4;
      _baway.copy(_bchest).sub(b.group.position);
      const dist = _baway.length();
      if (dist > 0.001) _baway.multiplyScalar(1 / dist);
      b.vel.lerp(_baway.multiplyScalar(speed), 1 - Math.exp(-6 * dt));
      b.group.position.addScaledVector(b.vel, dt);
      keepInsideCave(b.group.position, _bclamp);
      const hs = Math.hypot(b.vel.x, b.vel.z);
      if (hs > 0.1) b.group.rotation.y = Math.atan2(b.vel.x, b.vel.z);
      b.group.rotation.x = clamp(-Math.atan2(b.vel.y, hs), -0.7, 0.7);

      if (dist < 1.15 && b.cooldown <= 0) {
        damage(50, 1.0, 'bat');
        b.cooldown = 3.5;
        b.state = 'retreat';
        b.timer = 0;
      } else if (b.timer > 1.8) {
        b.state = 'retreat';
        b.timer = 0;
      }
    } else { // retreat
      b.timer += dt;
      _baway.copy(b.group.position).sub(_bchest);
      _baway.y = Math.abs(_baway.y) + 1.5;
      if (_baway.lengthSq() > 0.001) _baway.normalize();
      b.vel.lerp(_baway.multiplyScalar(8), 1 - Math.exp(-5 * dt));
      b.group.position.addScaledVector(b.vel, dt);
      keepInsideCave(b.group.position, _bclamp);
      const hs = Math.hypot(b.vel.x, b.vel.z);
      if (hs > 0.1) b.group.rotation.y = Math.atan2(b.vel.x, b.vel.z);
      if (b.timer > 1.2) {
        b.state = 'hover';
        b.t = clamp(player.t + rand(0.03, 0.06), 0.03, 0.88);
        b.lat = rand(-0.6, 0.6) * latMaxAt(b.t);
        b.hoverY = rand(2.4, 4.4);
        b.vel.set(0, 0, 0);
      }
    }
  }
}

const RAT_SPEED = 5.2;

/* A melee swipe: knock every bat within `range` of the player's chest
   away and upward, and give them a cooldown so they can't immediately
   re-dive. Returns how many bats were swatted. */
function swatBats(range) {
  _bchest.copy(rig.group.position);
  _bchest.y += 0.95;
  let hit = 0;
  for (const b of bats) {
    const d = b.group.position.distanceTo(_bchest);
    if (d < range && d > 0.001) {
      _baway.copy(b.group.position).sub(_bchest);
      if (_baway.lengthSq() > 0.0001) _baway.normalize();
      b.state = 'retreat';
      b.timer = 0;
      b.cooldown = Math.max(b.cooldown, 3.0);
      b.vel.copy(_baway).multiplyScalar(14);
      b.vel.y = Math.max(b.vel.y, 4);
      hit++;
    }
  }
  return hit;
}

function scuttle(r, dt, faceAway) {
  r.body.position.y = 0.2 + Math.abs(Math.sin(r.bobPh * 22)) * 0.045;
  r.tailGrp.rotation.y = Math.sin(r.bobPh * 9) * 0.45;
  let dx = rig.group.position.x - r.group.position.x;
  let dz = rig.group.position.z - r.group.position.z;
  if (faceAway) { dx = -dx; dz = -dz; }
  const targetYaw = Math.atan2(dx, dz);
  let dy = targetYaw - r.group.rotation.y;
  while (dy > Math.PI) dy -= TAU;
  while (dy < -Math.PI) dy += TAU;
  r.group.rotation.y += dy * Math.min(1, dt * 10);
}

function updateRats(dt) {
  for (const r of rats) {
    const dT = Math.abs(r.t - player.t);
    r.group.visible = dT < 0.14;
    if (dT >= 0.1) continue;

    r.squeakT -= dt;
    r.bobPh += dt;

    posAt(r.t, r.lat, 0, _btarget);
    const distPlayer = _btarget.distanceTo(rig.group.position);

    if (r.state === 'idle') {
      r.group.position.lerp(_btarget, 1 - Math.exp(-8 * dt));
      r.tailGrp.rotation.y = Math.sin(r.bobPh * 2.5) * 0.3;
      r.body.position.y = 0.2 + Math.sin(r.bobPh * 2) * 0.012;
      if (distPlayer < 13 && window.CheeseAudio) {
        if (r.thief) {
          let best = null, bestD = 10;
          for (const c of cheeses) {
            if (c.collected || Math.abs(c.t - r.t) > 0.05) continue;
            const d = c.mesh.position.distanceTo(r.group.position);
            if (d < bestD) { bestD = d; best = c; }
          }
          if (best) { r.target = best; r.state = 'steal'; }
          else r.state = 'chase';
        } else {
          r.state = 'chase';
        }
        if (Math.random() < 0.5) CheeseAudio.ratSqueak();
      }
    } else if (r.state === 'chase') {
      const dtRate = player.t - r.t;
      r.t += Math.sign(dtRate) * Math.min(Math.abs(dtRate), (RAT_SPEED * dt) / curveLen);
      r.lat += clamp(player.lat - r.lat, -RAT_SPEED * 0.75 * dt, RAT_SPEED * 0.75 * dt);
      posAt(r.t, r.lat, 0, _btarget);
      r.group.position.lerp(_btarget, 1 - Math.exp(-14 * dt));
      scuttle(r, dt, false);
      if (distPlayer < 0.95) {
        damage(75, 0.8, 'rat');
        r.state = 'flee';
        r.timer = 0;
        if (window.CheeseAudio) CheeseAudio.ratSqueak();
      }
      if (r.squeakT <= 0 && window.CheeseAudio) {
        CheeseAudio.ratSqueak();
        r.squeakT = rand(2.5, 6);
      }
    } else if (r.state === 'steal') {
      const c = r.target;
      if (!c || c.collected) { r.state = 'chase'; continue; }
      const dtRate = c.t - r.t;
      r.t += Math.sign(dtRate) * Math.min(Math.abs(dtRate), (RAT_SPEED * 1.1 * dt) / curveLen);
      r.lat += clamp(c.lat - r.lat, -RAT_SPEED * 0.8 * dt, RAT_SPEED * 0.8 * dt);
      posAt(r.t, r.lat, 0, _btarget);
      r.group.position.lerp(_btarget, 1 - Math.exp(-14 * dt));
      scuttle(r, dt, false);
      if (r.group.position.distanceTo(c.mesh.position) < 1.0) {
        c.collected = true;
        c.mesh.visible = false;
        if (c.tickEl) c.tickEl.classList.add('stolen');
        popup('STOLEN!', c.mesh.position, 'stolen');
        if (window.CheeseAudio) CheeseAudio.stolen();
        r.state = 'flee';
        r.timer = 0;
        r.target = null;
      }
    } else { // flee
      r.timer += dt;
      const away = Math.sign(r.t - player.t) || 1;
      r.t = clamp(r.t + away * (RAT_SPEED * 1.2 * dt) / curveLen, 0.02, 0.9);
      const lMax = latMaxAt(r.t);
      r.lat = clamp(r.lat + Math.sign(r.lat || 1) * RAT_SPEED * dt, -lMax, lMax);
      posAt(r.t, r.lat, 0, _btarget);
      r.group.position.lerp(_btarget, 1 - Math.exp(-12 * dt));
      scuttle(r, dt, true);
      if (r.timer > 2.2) {
        r.state = 'idle';
        r.t = clamp(player.t + (Math.random() < 0.5 ? -1 : 1) * rand(0.03, 0.06), 0.02, 0.88);
        r.lat = rand(-0.8, 0.8) * latMaxAt(r.t);
      }
    }
  }
}

/* ============================================================
   part 06: the player — rail movement along the tunnel curve,
   jumping, third-person orbit camera, damage & cheese pickup
   ============================================================ */
const player = {
  t: 0.012, lat: 0, jumpY: 0, vy: 0, grounded: true,
  yaw: 0, pitch: 0.14, stun: 0, invuln: 0,
  walkPhase: 0, moveAmount: 0, lastStep: 0,
};
let locked = false;
let orbitYaw = 0;
let swatCooldown = 0;
let swatAnimT = 0;
const SWAT_DUR = 0.3;
const SWAT_RANGE = 4.5;

const _ppos = new THREE.Vector3();
const _chest = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _rightH = new THREE.Vector3();
const _wish = new THREE.Vector3();
const _rel = new THREE.Vector3();

function sweatMult() { return 1 + Math.floor(sweat / 20); }

function placeRig() {
  posAt(player.t, player.lat, player.jumpY, _ppos);
  rig.group.position.copy(_ppos);
  rig.group.rotation.y = player.yaw;
}

function placeDog() {
  posAt(0.948, -2.2, 0, dogRig.group.position);
  const f = frameAt(0.948);
  dogRig.group.rotation.y = Math.atan2(-f.tan.x, -f.tan.z);
}

function lockPointer() {
  const el = renderer.domElement;
  try {
    const p = el.requestPointerLock({ unadjustedMovement: true });
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        try { el.requestPointerLock(); } catch (e) { /* ignore */ }
      });
    }
  } catch (e) {
    try { el.requestPointerLock(); } catch (e2) { /* ignore */ }
  }
}

function initInput() {
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Space') e.preventDefault();
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'KeyF') trySwat();
    if (e.code === 'Enter' && state === 'ended') resetGame();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  renderer.domElement.addEventListener('mousedown', (e) => {
    if (state !== 'playing') return;
    if (!locked) { lockPointer(); return; }
    if (e.button === 0) trySwat();
  });
  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === renderer.domElement;
    if (!locked && state === 'playing') pauseGame();
  });

  document.addEventListener('mousemove', (e) => {
    if (!locked || state !== 'playing') return;
    player.yaw -= e.movementX * 0.0026;
    player.pitch = clamp(player.pitch - e.movementY * 0.0022, -0.35, 0.95);
  });

  window.addEventListener('blur', () => {
    if (state === 'playing') pauseGame();
  });
}

function trySwat() {
  if (state !== 'playing' || player.stun > 0) return;
  if (swatCooldown > 0) return;
  swatCooldown = 0.55;
  swatAnimT = SWAT_DUR;
  const hit = swatBats(SWAT_RANGE);
  if (window.CheeseAudio) CheeseAudio.swat();
  if (hit > 0) {
    _chest.copy(rig.group.position);
    _chest.y += 1.2;
    burst.spawn(_chest, 10, {
      colors: [new THREE.Color(0xffffff), new THREE.Color(0xbfe8ff)],
      speed: 3.5, up: 1.5, life: 0.5, grav: 6,
    });
  }
}

function updatePlayer(dt) {
  player.stun = Math.max(0, player.stun - dt);
  player.invuln = Math.max(0, player.invuln - dt);
  swatCooldown = Math.max(0, swatCooldown - dt);
  comboTimer -= dt;
  if (comboTimer <= 0) combo = 0;

  // desired direction from camera yaw
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const sprint = !!(keys.ShiftLeft || keys.ShiftRight);

  _fwd.set(Math.sin(player.yaw), 0, Math.cos(player.yaw));
  // right = forward × up; (cos,0,-sin) pointed left, which flipped A/D
  _rightH.set(-Math.cos(player.yaw), 0, Math.sin(player.yaw));
  _wish.set(0, 0, 0).addScaledVector(_fwd, f).addScaledVector(_rightH, s);
  const wishLen = _wish.length();
  if (wishLen > 0.001) _wish.divideScalar(wishLen);

  const stunned = player.stun > 0;
  const speed = (sprint ? 10.5 : 6.8) * (1 - sweat * 0.0022) * (stunned ? 0 : 1);
  player.moveAmount = lerp(
    player.moveAmount,
    stunned || wishLen < 0.001 ? 0 : speed,
    1 - Math.exp(-8 * dt)
  );

  if (!stunned && wishLen > 0.001) {
    const fr = frameAt(player.t);
    const alongTan = _wish.dot(fr.tan);
    player.t += (alongTan * player.moveAmount * dt) / curveLen;
    player.lat += _wish.dot(fr.right) * player.moveAmount * dt;
  }
  player.t = clamp(player.t, 0.004, 0.996);
  player.lat = clamp(player.lat, -latMaxAt(player.t), latMaxAt(player.t));

  // jump & gravity
  if (keys.Space && player.grounded && !stunned && window.CheeseAudio) {
    player.vy = 9.2;
    player.grounded = false;
    CheeseAudio.jump();
  }
  if (!player.grounded) {
    player.vy -= 24 * dt;
    player.jumpY += player.vy * dt;
    if (player.jumpY <= 0) {
      const hard = player.vy < -6;
      player.jumpY = 0;
      player.vy = 0;
      player.grounded = true;
      if (window.CheeseAudio) CheeseAudio.land(hard);
      if (hard) shake = Math.max(shake, 0.15);
    }
  }

  placeRig();

  // walk cycle
  const speedFrac = clamp(player.moveAmount / 8, 0, 1.3);
  player.walkPhase += dt * (4 + player.moveAmount * 1.15);
  const swing = Math.sin(player.walkPhase) * 0.65 * Math.min(1, speedFrac + 0.15);
  rig.legL.rotation.x = swing;
  rig.legR.rotation.x = -swing;
  rig.armL.rotation.x = -swing * 0.8;
  rig.armR.rotation.x = swing * 0.8;
  rig.body.position.y = Math.abs(Math.sin(player.walkPhase)) * 0.05 * speedFrac;
  rig.body.rotation.x = speedFrac * 0.06;
  if (stunned) {
    rig.body.rotation.z = Math.sin(elapsed * 26) * 0.14;
    rig.armL.rotation.x = -1.2;
    rig.armR.rotation.x = -1.2;
  } else {
    rig.body.rotation.z = 0;
  }
  if (!player.grounded) {
    rig.legL.rotation.x = -0.45;
    rig.legR.rotation.x = 0.35;
    rig.armL.rotation.x = -2.2;
    rig.armR.rotation.x = -2.2;
  }

  // swat swipe (briefly overrides the arm pose)
  if (swatAnimT > 0) {
    swatAnimT -= dt;
    const p = clamp(1 - swatAnimT / SWAT_DUR, 0, 1);
    const swipe = Math.sin(p * Math.PI);
    rig.armR.rotation.x = -1.9 * swipe;
    rig.armR.rotation.z = -0.5 * swipe;
    rig.body.rotation.y = 0.35 * swipe;
  }

  // footsteps
  if (player.grounded && player.moveAmount > 1.5 &&
      player.walkPhase - player.lastStep > Math.PI && window.CheeseAudio) {
    player.lastStep = player.walkPhase;
    CheeseAudio.step();
  }

  // sweat drips when really sweating
  if (sweat > 40 && Math.random() < dt * (sweat / 100) * 6) {
    _chest.copy(rig.group.position);
    _chest.y += 1.8;
    burst.spawn(_chest, 1, {
      colors: [new THREE.Color(0xbfe8ff)], speed: 0.6, up: 0.4, life: 0.7, grav: 7,
    });
  }

  updateCamera(dt, false);
  checkCollect();
  checkLyrics();

  // reached the bottom?
  if (player.t >= 0.955) triggerCelebration();
}

function checkCollect() {
  _chest.copy(rig.group.position);
  _chest.y += 0.95;
  for (const c of cheeses) {
    if (c.collected) continue;
    if (Math.abs(c.t - player.t) > 0.03) continue;
    if (_chest.distanceTo(c.mesh.position) < 1.95) collectCheese(c);
  }
}

function collectCheese(c) {
  c.collected = true;
  c.mesh.visible = false;
  if (c.tickEl) c.tickEl.classList.add('eaten');
  combo++;
  comboTimer = 4;
  cheeseEaten++;
  const mult = sweatMult();
  const pts = 100 * mult;
  score += pts;
  cheesePts += pts;
  const before = sweat;
  sweat = Math.min(100, sweat + 8);
  peakMult = Math.max(peakMult, sweatMult());

  popup('+' + pts, c.mesh.position, mult >= 4 ? 'epic' : 'good');
  if (Math.floor(sweat / 20) > Math.floor(before / 20)) {
    _chest.copy(rig.group.position);
    _chest.y += 2.1;
    popup('SWEAT LEVEL UP — x' + sweatMult(), _chest, 'epic');
    if (window.CheeseAudio) CheeseAudio.sweatUp();
  }
  burst.spawn(c.mesh.position, 14, {
    colors: [new THREE.Color(0xffd24a), new THREE.Color(0xffe89a), new THREE.Color(0xe8a020)],
    speed: 3.2, up: 2.2, life: 0.8, grav: 9,
  });
  if (sweat > 25) {
    _chest.copy(rig.group.position);
    _chest.y += 1.75;
    burst.spawn(_chest, 8, {
      colors: [new THREE.Color(0xbfe8ff)], speed: 1.4, up: 1.6, life: 0.8, grav: 8,
    });
  }
  if (window.CheeseAudio) CheeseAudio.collect(combo);
  updateHUD();
}

function damage(points, stunDur, source) {
  if (player.invuln > 0 || state !== 'playing') return;
  score = Math.max(0, score - points);
  sweat = Math.max(0, sweat - 5);
  combo = 0;
  player.stun = stunDur;
  player.invuln = 1.4;
  shake = 0.55;
  if (window.CheeseAudio) CheeseAudio.hurt();
  const flash = $('flash');
  flash.classList.remove('on');
  void flash.offsetWidth; // restart the CSS animation
  flash.classList.add('on');
  _chest.copy(rig.group.position);
  _chest.y += 1.6;
  popup('-' + points, _chest, 'bad');
  burst.spawn(_chest, 10, {
    colors: [new THREE.Color(0xff5544)], speed: 2.6, up: 1.6, life: 0.7, grav: 8,
  });
  updateHUD();
}

function snapCamera() {
  updateCamera(10, false); // huge dt → the lerp snaps
}

function updateCamera(dt, orbitMode) {
  const fr = frameAt(player.t);
  const dist = orbitMode ? 10.5 : 5.4;
  const pitch = orbitMode ? 0.5 : player.pitch;
  const yaw = orbitMode ? orbitYaw : player.yaw;

  _fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
  _camTarget.copy(rig.group.position).addScaledVector(_fwd, -dist * Math.cos(pitch));
  _camTarget.y += 1.55 + dist * Math.sin(pitch);

  // keep the camera inside the tunnel
  _rel.copy(_camTarget).sub(fr.p);
  const lim = radiusAt(player.t);
  const cR = clamp(_rel.dot(fr.right), -lim * 0.7, lim * 0.7);
  const cU = clamp(_rel.dot(fr.up), -lim * 0.55, lim * 0.7);
  const cT = _rel.dot(fr.tan);
  _camTarget.copy(fr.p)
    .addScaledVector(fr.right, cR)
    .addScaledVector(fr.up, cU)
    .addScaledVector(fr.tan, cT);
  const floorLim = floorYAt(player.t) + 0.4;
  if (_camTarget.y < floorLim) _camTarget.y = floorLim;

  camera.position.lerp(_camTarget, 1 - Math.exp(-12 * dt));

  _lookTarget.copy(rig.group.position);
  _lookTarget.y += 1.35;
  if (orbitMode) {
    _lookTarget.y += 0.2;
  } else {
    _lookTarget.addScaledVector(_fwd, 1.6);
  }
  camera.lookAt(_lookTarget);

  // screen shake
  if (shake > 0.001) {
    camera.position.x += rand(-1, 1) * shake * 0.25;
    camera.position.y += rand(-1, 1) * shake * 0.25;
    camera.position.z += rand(-1, 1) * shake * 0.25;
    shake *= Math.exp(-4.5 * dt);
  }

  // sprint FOV kick
  const targetFov = 72 + (sprintFovWanted() ? 6 : 0);
  camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-6 * dt));
  camera.updateProjectionMatrix();
}

function sprintFovWanted() {
  return !!(keys.ShiftLeft || keys.ShiftRight) && player.moveAmount > 8;
}

/* ============================================================
   part 07: HUD, lyrics, game flow (title → descend → celebrate →
   end screen), the main loop, and boot
   ============================================================ */
const LYRICS = [
  [0.04, 'There goes my dog again…'],
  [0.16, "Chasin' the depths…"],
  [0.30, 'Now I\'m in a cave…'],
  [0.44, 'And I got the cheese sweats…'],
  [0.58, 'Cheese sweats!'],
  [0.70, 'Sweaty in a cave…'],
  [0.82, 'And I\'m covered in cheese…'],
  [0.90, 'Cheddar is waiting up ahead!'],
];

let lyricTimeout = null;
function showLyric(text) {
  const el = $('lyric');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(lyricTimeout);
  lyricTimeout = setTimeout(() => el.classList.remove('show'), 5200);
}
function checkLyrics() {
  if (nextLyric < LYRICS.length && player.t >= LYRICS[nextLyric][0]) {
    showLyric(LYRICS[nextLyric][1]);
    nextLyric++;
  }
}

/* ---------- HUD ---------- */
function updateHUD() {
  $('score').textContent = score;
  $('depth').textContent = '\u2212' + Math.round(player.t * TOTAL_DESCENT) + ' m';
  $('cheeseCount').textContent = cheeseEaten + ' / ' + CHEESE_COUNT;
  const mult = sweatMult();
  $('sweatFill').style.width = sweat + '%';
  $('sweatMult').textContent = 'x' + mult;
  $('sweatWrap').classList.toggle('max', sweat >= 100);
  $('combo').textContent = combo > 1 ? 'COMBO x' + combo : '';
  $('progressFill').style.height = player.t * 100 + '%';
  $('progressDot').style.top = player.t * 100 + '%';
}

const _pv = new THREE.Vector3();
function popup(text, worldPos, cls) {
  _pv.copy(worldPos).project(camera);
  if (_pv.z > 1) return;
  const x = (_pv.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-_pv.y * 0.5 + 0.5) * window.innerHeight;
  const el = document.createElement('div');
  el.className = 'popup ' + (cls || '');
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), 1150);
}

function buildTicks() {
  const rail = $('cheeseTicks');
  rail.innerHTML = '';
  cheeses.forEach((c) => {
    const el = document.createElement('div');
    el.className = 'tick';
    el.style.top = c.t * 100 + '%';
    rail.appendChild(el);
    c.tickEl = el;
  });
}

function getBest() {
  try { return parseInt(localStorage.getItem('cheeseSweatsBest') || '0', 10) || 0; }
  catch (e) { return 0; }
}
function setBest(v) {
  try { localStorage.setItem('cheeseSweatsBest', String(v)); } catch (e) { /* ignore */ }
}

/* ---------- game flow ---------- */
function startGame() {
  if (state === 'playing') return;
  if (window.CheeseAudio) {
    CheeseAudio.init();
    CheeseAudio.playSong();
    CheeseAudio.startAmbience();
  }
  state = 'playing';
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  lockPointer();
  updateHUD();
  setTimeout(() => $('hint').classList.add('fade'), 12000);
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  $('pause').classList.remove('hidden');
}

function resumeGame() {
  if (state !== 'paused') return;
  state = 'playing';
  $('pause').classList.add('hidden');
  lockPointer();
}

function toggleMute() {
  muted = !muted;
  if (window.CheeseAudio) CheeseAudio.setMuted(muted);
  $('muteState').textContent = muted ? '\u{1F507}' : '\u{1F50A}';
}

/* ---------- celebration at the bottom ---------- */
let dogState = 'wait'; // wait | run | hop
let dogRunT = 0;
let confettiTimer = 0;
let confettiBursts = 0;
const _dogTarget = new THREE.Vector3();
const _d2 = new THREE.Vector3();

function triggerCelebration() {
  if (state !== 'playing') return;
  state = 'celebrating';
  celebT = 0;
  orbitYaw = player.yaw + Math.PI * 0.5;
  dogState = 'run';
  dogRunT = 0;
  confettiTimer = 0;
  confettiBursts = 0;
  if (document.exitPointerLock) document.exitPointerLock();
  if (window.CheeseAudio) CheeseAudio.fanfare();
  showLyric('I got the cheese sweats!');
  $('hud').classList.add('hidden');
}

function updateCelebration(dt) {
  celebT += dt;

  // the spelunker dances
  const ph = celebT * 6;
  rig.body.position.y = Math.abs(Math.sin(ph)) * 0.45;
  rig.armL.rotation.x = 0;
  rig.armR.rotation.x = 0;
  rig.armL.rotation.z = 2.3 + Math.sin(celebT * 8) * 0.35;
  rig.armR.rotation.z = -2.3 - Math.sin(celebT * 8 + 1) * 0.35;
  rig.legL.rotation.x = Math.sin(ph) * 0.4;
  rig.legR.rotation.x = -Math.sin(ph) * 0.4;
  rig.group.rotation.y += dt * 0.8;
  rig.headGrp.rotation.z = Math.sin(celebT * 5) * 0.15;

  // Cheddar runs to you, then hops
  if (dogState === 'run') {
    dogRunT += dt;
    _dogTarget.copy(rig.group.position);
    _dogTarget.x += 1.2;
    _d2.copy(_dogTarget).sub(dogRig.group.position);
    const d = _d2.length();
    if (d > 0.4) {
      _d2.normalize();
      dogRig.group.position.addScaledVector(_d2, Math.min(d, 7 * dt));
      dogRig.group.position.y = floorYAt(player.t) + Math.abs(Math.sin(celebT * 14)) * 0.25;
      dogRig.group.rotation.y = Math.atan2(_d2.x, _d2.z);
    } else {
      dogState = 'hop';
    }
  } else if (dogState === 'hop') {
    dogRig.group.position.y = floorYAt(player.t) + Math.abs(Math.sin(celebT * 7)) * 0.35;
    _d2.copy(rig.group.position).sub(dogRig.group.position);
    dogRig.group.rotation.y = Math.atan2(_d2.x, _d2.z);
  }
  dogRig.tailGrp.rotation.z = Math.sin(celebT * 16) * 0.6;
  dogRig.tailGrp.rotation.x = Math.sin(celebT * 16 + 1) * 0.2;

  // confetti over the cheese mountain
  confettiTimer -= dt;
  if (confettiTimer <= 0 && confettiBursts < 9 && celebT > 0.6) {
    confettiBursts++;
    confettiTimer = 0.35;
    _d2.copy(mountain.center);
    _d2.y += 4;
    burst.spawn(_d2, 34, {
      colors: [
        new THREE.Color(0xffd24a), new THREE.Color(0xff8c1a),
        new THREE.Color(0xfff6d8), new THREE.Color(0x59ffd9),
      ],
      speed: 6, up: 5, life: 2.2, grav: 5.5,
    });
  }

  // the trophy glows brighter as you celebrate
  if (mountain.trophy) {
    mountain.trophy.material.emissiveIntensity = 0.7 + Math.min(1.0, celebT * 0.35);
  }

  orbitYaw += dt * 0.4;
  updateCamera(dt, true);

  if (celebT > 7) showEndScreen();
}

function tallyRow(label, sub, pts) {
  return '<div class="tallyRow"><span>' + label + ' <i>' + sub + '</i></span><b>+' + pts + '</b></div>';
}

function showEndScreen() {
  state = 'ended';
  const depthBonus = 2500;
  const dogBonus = 1000;
  const sweatBonus = peakMult * 300;
  const total = score + depthBonus + dogBonus + sweatBonus;

  $('tally').innerHTML =
    tallyRow('\u{1F9C0} Wedges eaten', cheeseEaten + ' wedges', cheesePts) +
    tallyRow('\u{1F4A6} Peak sweat multiplier', 'x' + peakMult, sweatBonus) +
    tallyRow('\u{1F573}️ Reached the bottom', '\u2212' + Math.round(TOTAL_DESCENT) + ' m', depthBonus) +
    tallyRow('\u{1F415} Cheddar\'s joy', 'good dog', dogBonus);
  $('endTotal').textContent = total;

  const best = getBest();
  const isNew = total > best;
  if (isNew) setBest(total);
  $('endBest').textContent = 'Best: ' + Math.max(best, total) + (isNew ? '  — NEW HIGH SCORE!' : '');
  $('endScreen').classList.remove('hidden');
}

function resetGame() {
  score = 0; cheesePts = 0; sweat = 0; peakMult = 1;
  cheeseEaten = 0; combo = 0; comboTimer = 0;
  nextLyric = 0; celebT = 0; shake = 0;

  player.t = 0.012; player.lat = 0; player.jumpY = 0; player.vy = 0;
  player.grounded = true; player.yaw = 0; player.pitch = 0.14;
  player.stun = 0; player.invuln = 0; player.walkPhase = 0; player.moveAmount = 0;
  swatCooldown = 0; swatAnimT = 0;

  for (const c of cheeses) {
    c.collected = false;
    c.mesh.visible = true;
    if (c.tickEl) c.tickEl.classList.remove('eaten', 'stolen');
  }

  bats.forEach((b, i) => {
    b.t = clamp(0.06 + (i / (bats.length - 1)) * 0.78 + rand(-0.02, 0.02), 0.03, 0.86);
    b.lat = rand(-0.6, 0.6) * latMaxAt(b.t);
    b.hoverY = rand(2.4, 4.4);
    b.state = 'hover';
    b.cooldown = rand(0, 2);
    b.vel.set(0, 0, 0);
    posAt(b.t, b.lat, b.hoverY, b.group.position);
  });
  rats.forEach((r, i) => {
    r.t = clamp(0.05 + (i / (rats.length - 1)) * 0.8 + rand(-0.02, 0.02), 0.03, 0.87);
    r.lat = rand(-0.8, 0.8) * latMaxAt(r.t);
    r.state = 'idle';
    r.target = null;
    r.timer = 0;
    posAt(r.t, r.lat, 0, r.group.position);
  });

  dogState = 'wait';
  placeDog();

  rig.armL.rotation.set(0, 0, 0);
  rig.armR.rotation.set(0, 0, 0);
  rig.legL.rotation.set(0, 0, 0);
  rig.legR.rotation.set(0, 0, 0);
  rig.body.position.y = 0;
  rig.body.rotation.set(0, 0, 0);
  rig.headGrp.rotation.z = 0;
  if (mountain.trophy) mountain.trophy.material.emissiveIntensity = 0.7;

  placeRig();
  snapCamera();
  $('endScreen').classList.add('hidden');
  $('hud').classList.remove('hidden');
  state = 'playing';
  lockPointer();
  updateHUD();
}

/* ---------- main loop ---------- */
const timer = new THREE.Timer();

function animate() {
  requestAnimationFrame(animate);
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  elapsed += dt;

  if (state === 'playing') {
    updatePlayer(dt);
    updateBats(dt);
    updateRats(dt);
    updateCheese(dt);
    updateDrips(dt);
    burst.update(dt);
    updateHUD();
    dogRig.tailGrp.rotation.z = Math.sin(elapsed * 3) * 0.35;
    dogRig.head.rotation.z = Math.sin(elapsed * 1.4) * 0.08;
  } else if (state === 'celebrating') {
    updateCelebration(dt);
    updateCheese(dt);
    updateDrips(dt);
    burst.update(dt);
  } else if (state === 'title') {
    orbitYaw = elapsed * 0.18;
    updateCamera(dt, true);
    rig.body.position.y = Math.sin(elapsed * 2) * 0.02; // breathing
    dogRig.tailGrp.rotation.z = Math.sin(elapsed * 3) * 0.35;
  } else if (state === 'ended') {
    updateCheese(dt);
    burst.update(dt);
    dogRig.tailGrp.rotation.z = Math.sin(elapsed * 6) * 0.5;
  }
  // paused: everything freezes

  // headlamp flicker
  const flick = 1 + 0.03 * Math.sin(elapsed * 13) + 0.02 * Math.sin(elapsed * 31);
  rig.spot.intensity = 230 * flick;

  composer.render();
}

/* ---------- boot ---------- */
function boot() {
  try {
    initRenderer();
  } catch (e) {
    fatal('WebGL could not start: ' + e.message);
    return;
  }
  initLights();
  buildTunnel();
  scatterRocks();
  scatterPebbles();
  scatterStalactites();
  scatterStalagmites();
  scatterCrystals();
  crystalLights();
  makeDust();
  makeDrips();
  burst = new BurstPool(220);
  placeCheese();
  buildMountain();
  rig = buildSpelunker();
  scene.add(rig.group);
  dogRig = buildDog();
  scene.add(dogRig.group);
  spawnEnemies();
  placeRig();
  placeDog();
  buildTicks();
  initInput();
  snapCamera();
  updateHUD();

  const best = getBest();
  $('bestScore').textContent = best > 0 ? 'Best score: ' + best : '';
  $('btnDescend').addEventListener('click', startGame);
  $('btnResume').addEventListener('click', resumeGame);
  $('btnAgain').addEventListener('click', resetGame);

  // volume slider on the title menu (persisted in localStorage)
  const volSlider = $('volume');
  const volPct = $('volumePct');
  function applyVolumeUI(v01, persist) {
    const pct = Math.round(v01 * 100);
    volPct.textContent = pct + '%';
    volSlider.style.setProperty('--fill', pct + '%');
    if (window.CheeseAudio) CheeseAudio.setVolume(v01);
    if (persist) {
      try { localStorage.setItem('cheeseSweatsVol', String(pct)); } catch (e) { /* ignore */ }
    }
  }
  let savedVol = 85;
  try {
    const sv = parseInt(localStorage.getItem('cheeseSweatsVol'), 10);
    if (!isNaN(sv)) savedVol = clamp(sv, 0, 100);
  } catch (e) { /* ignore */ }
  volSlider.value = savedVol;
  applyVolumeUI(savedVol / 100, false);
  volSlider.addEventListener('input', () => applyVolumeUI(volSlider.value / 100, true));

  if (window.__bootTimer) clearTimeout(window.__bootTimer);

  // debug hooks (used by the smoke test, harmless in play)
  window.__CS = {
    get state() { return state; },
    get score() { return score; },
    get playerT() { return player.t; },
    get depth() { return Math.round(player.t * TOTAL_DESCENT); },
    get cheeseEaten() { return cheeseEaten; },
    get sweat() { return sweat; },
    warp(t) {
      player.t = clamp(t, 0.004, 0.996);
      player.lat = 0;
      placeRig();
      snapCamera();
    },
    celebrate() { triggerCelebration(); },
    swat() { trySwat(); },
    get bats() { return bats.map((b) => ({ t: +b.t.toFixed(3), state: b.state })); },
    get volume() { return window.CheeseAudio ? CheeseAudio.getVolume() : -1; },
    get lat() { return player.lat; },
    get yaw() { return player.yaw; },
    get nearestBatDist() {
      let best = 1e9;
      for (const b of bats) {
        const d = b.group.position.distanceTo(rig.group.position);
        if (d < best) best = d;
      }
      return +best.toFixed(2);
    },
  };

  animate();
}

window.addEventListener('error', (e) => {
  if (!window.__CS) fatal('Startup error: ' + (e.message || 'unknown'));
});

boot();