/* ============================================================
   THE CHEESE SWEATS — audio engine (classic script → window.CheeseAudio)
   - Synthesized SFX through a cave-echo network
   - Ambient cave drone + wind + random water drips
   - The user's instrumental song (base64 in songData.js), looped
   ============================================================ */
window.CheeseAudio = (function () {
  let ctx = null;
  let master = null;
  let echoIn = null;
  let noiseBuf = null;
  let muted = false;
  let volume = 0.85;
  let songSrc = null;
  let songGain = null;
  const ambience = { started: false, timers: [] };

  function init() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
    } catch (e) {
      console.warn('AudioContext failed', e);
      return false;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    master.connect(comp);
    comp.connect(ctx.destination);

    // Cave echo network (feedback delay + damped lowpass)
    echoIn = ctx.createGain();
    echoIn.gain.value = 1;
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.27;
    const fb = ctx.createGain();
    fb.gain.value = 0.44;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2300;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    echoIn.connect(delay);
    delay.connect(lp);
    lp.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(master);

    // 1s of white noise, reused by all noise voices
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  function now() { return ctx.currentTime; }

  function route(node, echoAmt) {
    node.connect(master);
    if (echoAmt > 0) {
      const g = ctx.createGain();
      g.gain.value = echoAmt;
      node.connect(g);
      g.connect(echoIn);
    }
  }

  function tone(o) {
    if (!ctx || muted) return;
    const type = o.type || 'sine';
    const f0 = o.f0 || 440;
    const f1 = o.f1 != null ? o.f1 : null;
    const dur = o.dur != null ? o.dur : 0.2;
    const gain = o.gain != null ? o.gain : 0.2;
    const attack = o.attack != null ? o.attack : 0.006;
    const echo = o.echo != null ? o.echo : 0.25;
    const when = o.when || 0;
    const t0 = now() + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, f0), t0);
    if (f1 != null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    route(g, echo);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(o) {
    if (!ctx || muted || !noiseBuf) return;
    const dur = o.dur != null ? o.dur : 0.2;
    const gain = o.gain != null ? o.gain : 0.2;
    const f0 = o.f0 != null ? o.f0 : 800;
    const f1 = o.f1 != null ? o.f1 : null;
    const type = o.type || 'lowpass';
    const q = o.q != null ? o.q : 1;
    const echo = o.echo != null ? o.echo : 0.2;
    const when = o.when || 0;
    const t0 = now() + when;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(Math.max(20, f0), t0);
    if (f1 != null) flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, gain), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt);
    flt.connect(g);
    route(g, echo);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  const api = {
    init,
    isReady() { return !!ctx; },

    setMuted(m) {
      muted = m;
      if (master) master.gain.setTargetAtTime(m ? 0 : volume, ctx.currentTime, 0.05);
    },
    isMuted() { return muted; },

    getVolume() { return volume; },
    setVolume(v) {
      volume = Math.max(0, Math.min(1, v));
      if (master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.05);
    },

    /* ---- SFX ---- */
    munch() {
      noise({ dur: 0.13, gain: 0.5, f0: 950, f1: 240, echo: 0.15 });
      tone({ type: 'square', f0: 190, f1: 118, dur: 0.1, gain: 0.1, echo: 0.1 });
    },
    collect(combo) {
      api.munch();
      const c = Math.min(combo || 1, 12);
      const base = 620 * Math.pow(1.055, c);
      for (let i = 0; i < 3; i++) {
        tone({ type: 'sine', f0: base * (1 + i * 0.26), dur: 0.15, gain: 0.15, echo: 0.5, when: i * 0.07 });
      }
    },
    jump() { tone({ type: 'sine', f0: 270, f1: 520, dur: 0.16, gain: 0.13, echo: 0.2 }); },
    land(hard) {
      noise({ dur: hard ? 0.2 : 0.1, gain: hard ? 0.42 : 0.18, f0: 320, f1: 85, echo: 0.3 });
      tone({ type: 'sine', f0: 110, f1: 58, dur: 0.12, gain: hard ? 0.24 : 0.1, echo: 0.2 });
    },
    step() {
      noise({ dur: 0.05, gain: 0.06, f0: 650 + Math.random() * 350, f1: 280, echo: 0.12 });
    },
    hurt() {
      tone({ type: 'sawtooth', f0: 320, f1: 85, dur: 0.35, gain: 0.28, echo: 0.45 });
      noise({ dur: 0.28, gain: 0.24, f0: 1300, f1: 180, echo: 0.3 });
    },
    swat() {
      noise({ dur: 0.16, gain: 0.32, f0: 1600, f1: 250, echo: 0.25 });
      tone({ type: 'sine', f0: 340, f1: 110, dur: 0.12, gain: 0.12, echo: 0.2, when: 0.03 });
    },
    batSqueak() {
      const n = 2 + ((Math.random() * 2) | 0);
      for (let i = 0; i < n; i++) {
        tone({ type: 'sawtooth', f0: 2350 + Math.random() * 700, f1: 1650, dur: 0.07, gain: 0.08, echo: 0.5, when: i * 0.09 });
      }
    },
    ratSqueak() {
      for (let i = 0; i < 2; i++) {
        tone({ type: 'triangle', f0: 3050 + Math.random() * 500, f1: 2250, dur: 0.055, gain: 0.075, echo: 0.45, when: i * 0.07 });
      }
    },
    stolen() {
      tone({ type: 'square', f0: 300, f1: 140, dur: 0.28, gain: 0.16, echo: 0.4 });
      tone({ type: 'square', f0: 235, f1: 105, dur: 0.3, gain: 0.13, echo: 0.4, when: 0.13 });
    },
    sweatUp() {
      tone({ type: 'triangle', f0: 520, f1: 780, dur: 0.14, gain: 0.14, echo: 0.4 });
      tone({ type: 'triangle', f0: 780, f1: 1170, dur: 0.18, gain: 0.14, echo: 0.4, when: 0.12 });
    },
    drip() {
      tone({ type: 'sine', f0: 1200 + Math.random() * 400, f1: 400, dur: 0.16, gain: 0.11, echo: 0.95 });
    },
    fanfare() {
      const notes = [293.66, 349.23, 440.0, 587.33]; // D4 F4 A4 D5
      notes.forEach((f, i) => {
        tone({ type: 'triangle', f0: f, dur: 0.5, gain: 0.2, echo: 0.5, when: i * 0.13 });
        tone({ type: 'square', f0: f * 2, dur: 0.3, gain: 0.05, echo: 0.5, when: i * 0.13 });
      });
      [293.66, 349.23, 440.0, 587.33, 698.46].forEach((f) => {
        tone({ type: 'triangle', f0: f, dur: 1.7, gain: 0.13, echo: 0.6, when: 0.56 });
      });
      noise({ dur: 0.7, gain: 0.1, f0: 3200, f1: 900, type: 'highpass', echo: 0.6, when: 0.56 });
    },

    /* ---- Ambience ---- */
    startAmbience() {
      if (!ctx || ambience.started) return;
      ambience.started = true;
      // Low cave drone
      const o1 = ctx.createOscillator();
      o1.type = 'triangle';
      o1.frequency.value = 41;
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = 82.7;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 190;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now());
      g.gain.linearRampToValueAtTime(0.05, now() + 3);
      o1.connect(lp);
      o2.connect(lp);
      lp.connect(g);
      g.connect(master);
      o1.start();
      o2.start();
      // Windy noise bed with slow LFO
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 430;
      bp.Q.value = 0.8;
      const wg = ctx.createGain();
      wg.gain.value = 0.012;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.06;
      const lfoG = ctx.createGain();
      lfoG.gain.value = 0.008;
      lfo.connect(lfoG);
      lfoG.connect(wg.gain);
      src.connect(bp);
      bp.connect(wg);
      wg.connect(master);
      src.start();
      lfo.start();
      // Random water drips
      const scheduleDrip = () => {
        const id = setTimeout(() => {
          if (!muted && Math.random() < 0.85) api.drip();
          scheduleDrip();
        }, 2200 + Math.random() * 4500);
        ambience.timers.push(id);
      };
      scheduleDrip();
    },

    /* ---- The song ---- */
    async playSong() {
      if (!ctx) return false;
      if (songSrc) {
        try { songSrc.stop(); } catch (e) { /* already stopped */ }
        songSrc = null;
      }
      const b64 = window.CHEESE_SONG_B64;
      if (!b64) return false;
      try {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const buf = await ctx.decodeAudioData(bytes.buffer);
        songGain = ctx.createGain();
        songGain.gain.setValueAtTime(0.0001, now());
        songGain.gain.exponentialRampToValueAtTime(0.5, now() + 2.5);
        songGain.connect(master);
        songSrc = ctx.createBufferSource();
        songSrc.buffer = buf;
        songSrc.loop = true;
        songSrc.connect(songGain);
        songSrc.start();
        return true;
      } catch (e) {
        console.warn('Song decode failed (OGG Vorbis not supported by this browser?)', e);
        return false;
      }
    },

    stopSong() {
      if (songSrc) {
        try { songSrc.stop(); } catch (e) { /* noop */ }
        songSrc = null;
      }
    },
  };

  return api;
})();