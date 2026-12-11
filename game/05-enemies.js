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