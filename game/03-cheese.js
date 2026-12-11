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