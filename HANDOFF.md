# HANDOFF — THE CHEESE SWEATS (three.js spelunking game)

> **STATUS: COMPLETE (2026-12-10).** Game built, headless-tested, pushed to
> https://github.com/GiantPandas/the-cheese-sweats and live at
> https://giantpandas.github.io/the-cheese-sweats/ (verified booting in headless
> Chrome with the song embedded, zero errors). Everything below is historical
> context for future edits — do not redo the completed steps.

Read this first, then continue the mission below. Written 2026-12-10 after several
client-glitch restarts. Everything is on disk. **No git repo exists in the project
dir yet** — the GitHub push + Pages setup is the main remaining deliverable.

## Mission

A beautiful, high-detail, playable-in-browser 3D cavern game with three.js:
the player is a spelunker descending a winding tunnel, collecting swiss cheese
wedges while bats dive-bomb and rats chase/steal. More cheese = more "cheese
sweats" = higher score multiplier. At the bottom: a huge glowing cheese mountain
+ the player's dog Cheddar + a celebration (dance, confetti, fanfare, orbit cam).
Based on the user's song "Cheese Sweats": lyrics (`cheeseSweats.txt`) appear as
in-game captions at depth milestones; the instrumental (`CHeezeSweatsInstrumental.ogg`)
plays looped in-game (decoded from base64 in generated `songData.js`).

**Final deliverable:** push to a PUBLIC GitHub repo (user owns all rights) and
enable GitHub Pages ("make the page") so the game is live at
https://<owner>.github.io/<repo>/ (index.html sits at repo root, so Pages serves it).

## Current state (verified)

- All source written; `node build.js` clean; syntax-checked; zero page errors in
  headless Chrome across full flow: title → DESCEND → walk/jump → cavern →
  celebration triggers at t≥0.955 → end screen tally + localStorage best.
- Rendering bugs FIXED and verified via screenshots:
  - `player.group.position` → `rig.group.position` (was throwing every frame in
    updateBats/updateDrips and black-screening gameplay).
  - THREE.Clock → THREE.Timer (Clock deprecated in 0.187).
  - PCFSoftShadowMap → PCFShadowMap (PCFSoft removed in 0.187).
  - Cheese-emoji favicon added (was a 404).
- Lighting pass applied and screenshot-verified: ambient 1.1 / hemi 0.7 /
  exposure 1.25 / fog 0.02 / camera fill light; brighter rock vertex colors;
  headlamp 340cd; crystal lights 70cd; cheese emissive 0.38 (pulses 0.34±0.08);
  crystal emissive 1.3; bloom 0.65/0.6/0.55. Cave, character, crystals, cheese,
  stalactites all read well in 02-playing.png.
- Cheese mountain moved from t=0.92 (was BEHIND the celebration trigger — player
  never saw it) to tMid=0.958 so the celebration happens ON the pile; dog at
  t=0.948; added warm "treasure" PointLight (0xffb347, 40cd, 30 range) at the
  pile; trophy emissive 0.85; orbit cam pulled back to dist 10.5 / pitch 0.5
  (was inside the glow blowout).
- A final verification test run was in flight when this handoff was written;
  screenshots 04-cavern.png / 05-celebration.png in the test dir show the LAST
  iteration. If they still look blown out, trim mtLight (40→25) or trophy
  emissive (0.85→0.6) first.

## Immediate next steps

1. (If the last test's screenshots aren't checked yet) read
   `C:\Users\Raver\AppData\Local\Temp\opencode\cheese-test\04-cavern.png` and
   `05-celebration.png`; confirm the cheese pile reads as piled wedges/wheels,
   not a white blob. Tune only if needed (see tunables below).
2. Make sure the local server is up: `python -m http.server 8765 --bind 127.0.0.1`
   from the project dir (check `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8765/index.html`).
3. Re-run smoke test if anything changed:
   `cd C:\Users\Raver\AppData\Local\Temp\opencode\cheese-test && node test.js`
4. GitHub (the main remaining task):
   - `git --version`, `gh auth status` (if gh missing/unauthenticated, ask user).
   - `git init` in project dir; commit everything (OGG + songData.js are fine public).
   - Create public repo (suggest `the-cheese-sweats`; confirm name with user), push main.
   - Enable Pages: `gh api repos/<owner>/<repo>/pages -X POST -f "source[branch]=main" -f "source[path]=/"`.
   - Give the user the live URL.
5. Optional polish only if time permits — do NOT over-engineer.

## Environment facts

- Project dir: `C:\Users\Raver\Documents\OpenCodeProjects\ProjectCheeze`
- Test dir: `C:\Users\Raver\AppData\Local\Temp\opencode\cheese-test`
  (puppeteer-core installed; `test.js` drives headless Chrome, writes
  01-title…06-end.png there, prints state logs)
- Chrome: `C:/Program Files/Google/Chrome/Application/chrome.exe`
- Working headless flags: `--no-sandbox --enable-unsafe-swiftshader --use-gl=angle
  --use-angle=swiftshader --mute-audio --autoplay-policy=no-user-gesture-required`
- SwiftShader renders ~5fps → the game's dt clamp makes headless "game time" run
  ~4x slower than wall time. Test waits are sized for that; NOT a game bug.
- Node v24, Python 3.14. three.js **0.187.0** via jsDelivr import map.
- Debug hook: `window.__CS` → `{state, score, playerT, depth, cheeseEaten, sweat,
  warp(t), celebrate()}`. Pointer lock doesn't work headless (keys still drive).
- bash-on-Windows: use bash syntax (`> /dev/null`, no `if exist`/`2>nul`).
- context7 MCP tool needs BOTH `query` and `libraryName` keys (logged in
  AGENT_FRUSTRATIONS.md).
- Do NOT use `--virtual-time-budget` with headless Chrome on rAF pages (hangs).

## File map

```
index.html               built standalone game (double-click playable; needs internet for CDN)
index.template.html      HTML/CSS shell + import map + all UI (build input)
game.js                  built = concatenation of game/*.js (never edit directly)
game/00-boot.js          renderer/scene/camera/composer/bloom, noise, global state, initLights
game/01-curve.js         tunnel curve (18 ctrl pts, −136.8m over ~630 units), frameAt/posAt/
                         radiusAt/floorYAt, ring-extruded cave mesh w/ flattened floor + strata colors
game/02-decor.js         instanced rocks/pebbles/stalactites/stalagmites/crystals + 8 point lights,
                         dust, ceiling drips (plink SFX), BurstPool particles, sparkles
game/03-cheese.js        holed swiss wedge geometry, 46 wedges (t 0.035–0.83, 30% floating),
                         mountain at tMid 0.958 + wheels + trophy + treasure light
game/04-actors.js        spelunker (helmet+shadow-casting headlamp), Cheddar the dog,
                         bats (flap + glowing eyes), rats (curly tail)
game/05-enemies.js       bat AI hover→dive→retreat; rat AI idle/chase/steal/flee (40% thieves)
game/06-player.js        rail movement (t/lat/jumpY), orbit camera w/ wall clamp+shake+FOV kick,
                         damage(), collectCheese(), sweat multiplier, placeRig/placeDog
game/07-game.js          HUD, lyric captions, popups, start/pause/celebrate/end/reset,
                         localStorage best, main loop (THREE.Timer), boot(), __CS
audio.js                 classic script → window.CheeseAudio: synthesized SFX via cave-echo
                         feedback delay, ambience drone/wind/drips, playSong() from base64
songData.js              generated base64 of the OGG
build.js                 regenerates game.js + songData.js + index.html
cheeseSweats.txt         lyrics (source of in-game captions)
CHeezeSweatsInstrumental.ogg   the song (exact odd capitalization matters for build.js)
README.md                player-facing docs
HANDOFF.md               this file
```

## Tuning quick reference

- Movement: walk 6.8 / sprint 10.5 (sweat slows up to −22%), jump vy 9.2, g 24.
  t clamped [0.004, 0.996]; lat clamped ±latMaxAt(t).
- Cheese: +100×mult, +8 sweat each; mult = 1+floor(sweat/20) → x1..x6; combo jingle.
- Enemies: bats hit −50/stun 1s (dive <13u); rats −75/0.8s (chase <13u) + steal wedges.
  Invuln 1.4s after hits.
- Celebration at t≥0.955: 7s of dance/dog/confetti/fanfare/orbit cam → end screen.
  Bonuses: depth +2500, dog +1000, peakMult×300.
- Lighting (if too dark/bright): exposure 1.25, ambient 1.1, hemi 0.7, fog 0.02,
  headlamp 340cd/70/0.62/pen0.5/decay1.55, lampPoint 12cd, crystal lights 70cd,
  mtLight 40cd, bloom (0.65, 0.6, 0.55), cheese emissive 0.38, trophy 0.85.
- Lyric milestones: t = 0.04/0.16/0.30/0.44/0.58/0.70/0.82/0.90 (07-game.js LYRICS).