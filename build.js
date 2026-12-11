/* ============================================================
   build.js — generates the distributable files:
     songData.js  ← base64 of CHeezeSweatsInstrumental.ogg
     game.js      ← concatenation of game/*.js parts (ES module)
     index.html   ← index.template.html with game.js inlined,
                    so the game works from a double-clicked file
   Run:  node build.js
   ============================================================ */
const fs = require('fs');
const path = require('path');
const dir = __dirname;

// 1. song data (base64 of the instrumental OGG)
const oggPath = path.join(dir, 'CHeezeSweatsInstrumental.ogg');
if (!fs.existsSync(oggPath)) {
  console.error('Missing CHeezeSweatsInstrumental.ogg');
  process.exit(1);
}
const ogg = fs.readFileSync(oggPath);
fs.writeFileSync(
  path.join(dir, 'songData.js'),
  '/* generated from CHeezeSweatsInstrumental.ogg — do not edit */\n' +
  'window.CHEESE_SONG_B64 = "' + ogg.toString('base64') + '";\n'
);

// 2. concatenate the game parts (00 → 07)
const gameDir = path.join(dir, 'game');
const parts = fs.readdirSync(gameDir).filter((f) => f.endsWith('.js')).sort();
if (parts.length !== 8) {
  console.error('Expected 8 game parts, found ' + parts.length);
  process.exit(1);
}
const gameJs = parts
  .map((f) => fs.readFileSync(path.join(gameDir, f), 'utf8'))
  .join('\n\n');
fs.writeFileSync(path.join(dir, 'game.js'), gameJs);

// 3. standalone index.html (everything inline except songData.js + audio.js)
const tpl = fs.readFileSync(path.join(dir, 'index.template.html'), 'utf8');
const tag = '<script type="module" src="game.js"></script>';
if (!tpl.includes(tag)) throw new Error('template marker not found');
if (gameJs.includes('</script>')) throw new Error('game code contains a </script> sequence');
const out = tpl.replace(tag, '<script type="module">\n' + gameJs + '\n</script>');
fs.writeFileSync(path.join(dir, 'index.html'), out);

console.log('parts:      ' + parts.join(', '));
console.log('game.js:    ' + gameJs.length + ' bytes');
console.log('songData.js:' + fs.statSync(path.join(dir, 'songData.js')).size + ' bytes');
console.log('index.html: ' + out.length + ' bytes');