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