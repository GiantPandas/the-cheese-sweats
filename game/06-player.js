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