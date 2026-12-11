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