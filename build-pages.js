/* Builds dist/: "Analyse a game", the demo and playing the computer, as a static site (GitHub Pages). Run: npm run build:pages
 * It is the same page with ANALYSE_ONLY set, so there is no second copy to look after. */
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, 'public'), OUT = path.join(__dirname, 'dist');

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true, filter: f => path.basename(f) !== '.DS_Store' && path.relative(SRC, f) !== 'puzzles' }); // daily puzzles aren't offered here

let html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
for (const [from, to] of [
  ['<title>LAN Chess</title>', '<title>Chess Analysis</title><script>window.ANALYSE_ONLY=true</script>'],
  ['content="LAN Chess"', 'content="Chess Analysis"'],
  ['<h1>LAN Chess</h1><p>Challenge a friend. Outsmart the machine.</p>', '<h1>Chess Analysis</h1><p>See where your game was won and lost.</p>'],
  ['<div id="rooms"></div>', '<div id="rooms"></div><p class="an" style="color:var(--mute);font-size:12px">Engine: <a style="color:inherit" href="https://github.com/nmrugg/stockfish.js">Stockfish.js</a>, <a style="color:inherit" href="engine/COPYING.txt">GPLv3</a></p>'],
]) {
  if (html.split(from).length !== 2) throw new Error('index.html changed: expected exactly one ' + from);
  html = html.replace(from, () => to);
}
// each script's address changes with its contents, so a browser never mixes a new page with old scripts it has saved
html = html.replace(/src="([\w-]+\.js)"/g, (_, f) => 'src="' + f + '?v=' + require('crypto').createHash('sha1').update(fs.readFileSync(path.join(OUT, f))).digest('hex').slice(0, 8) + '"');
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.writeFileSync(path.join(OUT, '.nojekyll'), ''); // GitHub Pages: serve the files as they are
console.log('Built ' + path.relative(process.cwd(), OUT) + '/');
