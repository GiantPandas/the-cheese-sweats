# 🧀 THE CHEESE SWEATS — a spelunking descent

A 3D browser game built with [three.js](https://threejs.org). You are a spelunker
descending a winding cave tunnel, eating wedges of swiss cheese while bats dive-bomb
you and rats try to steal your loot. The more cheese you eat, the more you **sweat** —
and the sweats multiply your score. At the bottom of the tunnel waits a mountain of
cheese… and Cheddar, your dog, who went down ahead of you.

Inspired by the song *"Cheese Sweats"* — the game plays the instrumental track
(`CHeezeSweatsInstrumental.ogg`) and the lyrics appear as captions as you descend.

## ▶ Play it

**Option A — just open it:** double-click `index.html`.
(Works from `file://`; needs internet once to fetch three.js from the CDN.)

**Option B — local server** (recommended):

```sh
python -m http.server 8000
# then open http://localhost:8000
```

## 🎮 Controls

| Key | Action |
|-----|--------|
| WASD / arrows | move |
| Mouse | look around (click to capture the pointer) |
| Shift | sprint |
| Space | jump |
| LMB / F | swat bats away |
| M | mute |
| Enter | play again (on the end screen) |

There's a **volume slider** on the title menu — it controls all game audio (SFX,
ambience, and the song) and is remembered between sessions. **M** toggles mute in-game.

## 🏆 Scoring

- **Cheese wedge** — 100 × your current sweat multiplier
- **Sweat multiplier** — +8 sweat per wedge; every 20 sweat raises the multiplier
  (x1 → x6). But too much cheese slows you down a little…
- **Combos** — eat wedges in quick succession for a rising pickup jingle
- **Rats** — nibble you (−75) and *steal* uncollected wedges
- **Bats** — dive-bomb you (−50); **swat** them (LMB/F) to knock them off before they connect
- **Reaching the bottom** — +2500 depth bonus, +1000 for Cheddar's joy,
  +300 per point of your peak sweat multiplier
- High score is saved in your browser (localStorage)

## 🛠 Project layout

```
index.html            ← built, standalone playable file (double-click me)
index.template.html   ← the HTML/CSS shell used by the build
game.js               ← built: concatenation of game/*.js
game/00-boot.js       ← renderer, scene, noise, global state
game/01-curve.js      ← the tunnel curve + cave geometry builder
game/02-decor.js      ← rocks, stalactites, crystals, particles, drips
game/03-cheese.js     ← holed swiss wedges, the cheese mountain, trophy
game/04-actors.js     ← spelunker, Cheddar the dog, bats, rats (models)
game/05-enemies.js    ← bat dive-bomb + rat chase/steal AI
game/06-player.js     ← rail movement, jump, orbit camera, damage/pickup
game/07-game.js       ← HUD, lyrics, game flow, celebration, main loop
audio.js              ← WebAudio SFX (cave echo), ambience, the song
songData.js           ← built: base64 of the instrumental OGG
build.js              ← regenerates game.js, songData.js, index.html
cheeseSweats.txt      ← the song lyrics
CHeezeSweatsInstrumental.ogg ← the song (played in-game)
```

After editing anything in `game/`, run `node build.js` to rebuild.

## Technical notes

- The tunnel is a custom ring-extruded mesh along a descending CatmullRom curve,
  with fBm rock relief, a flattened walkable floor, and depth-banded vertex colors.
- Player movement is "rail-based": position is parameterized along the curve, so
  you can never clip through walls; enemies, cheese and decor are placed by curve
  parameter too.
- All SFX are synthesized (WebAudio) through a feedback-delay cave echo; the song
  is decoded from embedded base64 and looped.
- Post-processing: UnrealBloomPass makes the crystals, cheese glow, bat eyes and
  the trophy shine. ACES tone mapping + exponential fog for cave atmosphere.
- three.js **0.187.0** loaded from jsDelivr via an import map.