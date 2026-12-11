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