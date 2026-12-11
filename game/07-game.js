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