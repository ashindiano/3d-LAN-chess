/* Single player: the computer opponent.
 * Stockfish (the same engine the review uses) runs in a Web Worker on this device. The server treats the computer
 * as a normal seat; this page works out its moves and posts them.
 * Weak levels are made by hand, because Stockfish's own weakest setting still beats most beginners:
 *   slip  = chance of playing any legal move at all
 *   noise = how badly it misjudges each candidate move (random error in centipawns)
 *   depth / pv = how far it looks ahead, how many candidate moves it considers
 * Uses the page's globals (S, me, $, post, toast, ...) and review.js helpers. */
const CPU_LV = [
  { name: 'Beginner', slip: .35, noise: 260, depth: 2, pv: 12, ms: 300 },
  { name: 'Novice', slip: .16, noise: 160, depth: 3, pv: 12, ms: 300 },
  { name: 'Casual', slip: .05, noise: 90, depth: 4, pv: 10, ms: 400 },
  { name: 'Improver', slip: .025, noise: 68, depth: 5, pv: 10, ms: 500 },
  { name: 'Club', slip: .01, noise: 46, depth: 7, pv: 8, ms: 700 },
  { name: 'Expert', slip: 0, noise: 30, depth: 8, pv: 6, ms: 900 },
  { name: 'Master', slip: 0, noise: 0, depth: 13, pv: 1, ms: 1200 },
  { name: 'Maximum', slip: 0, noise: 0, depth: 40, pv: 1, ms: 2500 }
];
let cpuE = null, cpuKey = null, cpuEval = null, cpuDrawT = null;

function cpuPlan(L, ply) { // stronger levels vary their first moves a little, so games don't all start the same
  return ply < 8 && L.noise < 20 ? Object.assign({}, L, { noise: 20, pv: Math.max(L.pv, 4) }) : L;
}
function cpuChoose(lines, L, legal, rnd = Math.random) { // engine lines -> the move this level plays (uci)
  if (!lines.length || rnd() < L.slip) return legal[Math.floor(rnd() * legal.length)];
  if (!L.noise) return lines[0].pv[0];
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  let best = null, top = -Infinity;
  for (const l of lines) { const v = rvCp(l.score) + gauss() * L.noise; if (v > top) { top = v; best = l.pv[0]; } }
  return best;
}
async function cpuSearch(E, ucis, L, ms) {
  E.cmd('setoption name MultiPV value ' + L.pv); await E.ask('isready');
  return E.ask('position startpos' + (ucis.length ? ' moves ' + ucis.join(' ') : ''), 'go depth ' + L.depth + ' movetime ' + ms);
}
const cpuUci = m => m.from + m.to + (m.promotion || '');

function cpuStop() { if (cpuE) cpuE.w.terminate(); cpuE = null; cpuKey = null; cpuEval = null; clearTimeout(cpuDrawT); cpuDrawT = null; }
function cpuFail() {
  cpuStop();
  if (S && S.cpu && !S.over) toast('The computer player could not start. Tap here to try again.', () => { $('toast').className = ''; cpuTick(); }, 15000);
}
function cpuTick() { // called whenever the server sends a new state
  if (!S || !S.cpu || !S.fen || me.spec) return;
  if (S.over) return cpuStop();
  if (S.drawOffer === me.color && !cpuDrawT) cpuDrawT = setTimeout(cpuDraw, 900);
  if (S.turn === me.color) { cpuKey = null; return; }
  const key = S.code + '|' + S.moves.join(' '); if (key === cpuKey) return; // already on it
  cpuKey = key; cpuMove(key);
}
async function cpuMove(key) {
  const t0 = Date.now(), code = S.code, ply = S.moves.length, g = new Chess(), ucis = [];
  for (const san of S.moves) { const m = g.move(san); if (!m) return; ucis.push(cpuUci(m)); }
  const L = cpuPlan(CPU_LV[S.cpu - 1] || CPU_LV[0], ply), legal = g.moves({ verbose: true }).map(cpuUci);
  const left = S.tc ? S.clock[S.turn] : Infinity, budget = left / 30 + (S.tc ? S.tc.inc * .6 : 0); // never flag by thinking
  try {
    if (!cpuE) {
      const E = cpuE = rvEngine(() => { if (cpuE === E) cpuFail(); });
      const t = setTimeout(() => { if (cpuE === E) cpuFail(); }, 20000); await E.ask('uci'); clearTimeout(t);
    }
  } catch { return cpuFail(); }
  if (cpuKey !== key) return;
  const lines = await cpuSearch(cpuE, ucis, L, Math.max(30, Math.min(L.ms, budget))); if (cpuKey !== key) return;
  if (lines[0]) cpuEval = rvCp(lines[0].score);
  const u = cpuChoose(lines, L, legal);
  const pause = Math.min(500 + Math.random() * 700, budget) - (Date.now() - t0); // an instant reply feels wrong
  if (pause > 0) await new Promise(r => setTimeout(r, pause));
  if (cpuKey !== key) return;
  const retry = () => setTimeout(() => { if (cpuKey === key) { cpuKey = null; cpuTick(); } }, 2000);
  post('/api/move', { code, token: me.token, cpu: true, ply, from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).then(r => { if (r.error) retry(); }, retry);
}
function cpuDraw() { // takes a draw once the opening is over and it isn't better
  cpuDrawT = null; if (!S || !S.cpu || S.over || S.drawOffer !== me.color) return;
  const yes = S.moves.length >= 30 && cpuEval != null && cpuEval <= 15;
  post('/api/draw', { code: S.code, token: me.token, cpu: true, action: yes ? 'accept' : 'decline' }).then(() => { if (!yes) toast('The computer declined the draw'); }).catch(() => { });
}

/* ---------- lobby: who to play, how strong ---------- */
let vsMode = 'lan', vsWhere = 'lan', cpuSel = Math.min(8, Math.max(1, +localStorage.getItem('lanChessCpu') || 1));
function pickVs(m) {
  vsMode = m; if (m !== 'cpu') vsWhere = m; // remembered while you look at the computer option
  $('err').textContent = ''; renderVs();
  if (m === 'local') { pairFill(); const e = [$('nmw'), $('nmb')].find(x => !x.value); if (e) e.focus(); } // straight to the missing name
}
/* Same device: both names on one card. The owner of this device (the name from the first step) starts as White. */
let pairOwn = 'w', pairRnd = localStorage.getItem('lanChessPairRandom') === '1';
function pairRandom(on) { pairRnd = on; localStorage.setItem('lanChessPairRandom', on ? '1' : '0'); pairOk(); pairLabels(); }
function pairLabels() {
  $('pair').classList.toggle('rnd', pairRnd); $('pairRnd').checked = pairRnd;
  $('lbw').textContent = pairRnd ? 'Player 1' : 'White · moves first'; $('lbb').textContent = pairRnd ? 'Player 2' : 'Black';
}
function pairFill() {
  const mine = 'nm' + pairOwn, theirs = pairOwn === 'w' ? 'nmb' : 'nmw';
  $(mine).value = localStorage.getItem('lanChessName') || ''; $(theirs).value = $(theirs).value || localStorage.getItem('lanChessName2') || ''; pairOk();
}
function pairOk() { $('nmw').classList.remove('bad'); $('nmb').classList.remove('bad'); $('err').textContent = ''; }
function pairSwap() { [$('nmw').value, $('nmb').value] = [$('nmb').value, $('nmw').value]; pairOwn = pairOwn === 'w' ? 'b' : 'w'; pairOk(); }
function pairEnter(c) { const o = $(c === 'w' ? 'nmb' : 'nmw'); if ($('nm' + c).value.trim() && !o.value.trim()) o.focus(); else createRoom(); }
function pairRead() { // both names, or null after pointing at the problem
  const w = $('nmw').value.trim(), b = $('nmb').value.trim();
  const bad = !w ? 'nmw' : !b ? 'nmb' : w.toLowerCase() === b.toLowerCase() ? (pairOwn === 'w' ? 'nmb' : 'nmw') : null;
  if (bad) {
    pairOk(); const e = $(bad); void e.offsetWidth; e.classList.add('bad'); e.focus();
    $('err').textContent = w && b ? 'Use two different names, so the right person gets the glory' : 'Almost there. Add a name for ' + (bad === 'nmw' ? pairRnd ? 'player 1' : 'White' : pairRnd ? 'player 2' : 'Black'); return null;
  }
  const name = pairOwn === 'w' ? w : b, name2 = pairOwn === 'w' ? b : w;
  localStorage.setItem('lanChessName', name); localStorage.setItem('lanChessName2', name2); $('name').value = name; $('hiName').textContent = name;
  return { name, name2, color: pairRnd ? 'random' : pairOwn }; // the server draws the colours
}
let lvOpen = false; // folded to the current choice, like the time control
function toggleLevels(o) { lvOpen = o; renderVs(); const b = $('levels').querySelector(o ? '.on' : '.tcnow'); if (b) b.focus(); }
function pickLevel(n) { cpuSel = n; localStorage.setItem('lanChessCpu', n); toggleLevels(false); }
const ico = p => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
const ICO = {
  friend: ico('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.500-6s6.500 2.400 6.500 6M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500c2.200.8 3.500 2.800 3.500 5.500"/>'),
  cpu: ico('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M10 10h4v4h-4zM9 2.500V6M15 2.500V6M9 18v3.500M15 18v3.500M2.500 9H6M2.500 15H6M18 9h3.500M18 15h3.500"/>'),
  book: ico('<path d="M12 6.500C10 5 7 4.500 3 4.500v14c4 0 7 .5 9 2 2-1.500 5-2 9-2v-14c-4 0-7 .5-9 2zM12 6.500v14"/>'),
  day: ico('<rect x="3.500" y="5" width="17" height="15.500" rx="2"/><path d="M3.500 10h17M8 2.500V6M16 2.500V6"/>')
};
const VS_HINT = { lan: 'You each play on your own device. Send a link to invite them.', local: 'A board each. One screen, one winner.', cpu: 'Eight levels, from friendly to merciless.' };
function renderVs() {
  $('vs').innerHTML = [[vsWhere, ICO.friend, 'A friend'], ['cpu', ICO.cpu, 'The computer']].map(([c, i, l]) => '<button class="tc' + (vsMode === c ? ' on' : '') + '" aria-pressed="' + (vsMode === c) + '" onclick="pickVs(\'' + c + '\')">' + i + '<b>' + l + '</b></button>').join('');
  $('vsHint').textContent = vsMode === 'local' && matchMedia(TABLE_Q).matches ? 'Lay the screen flat between you. One board, one winner.' : VS_HINT[vsMode];
  const same = vsMode === 'local';
  $('where').innerHTML = '<button class="sw2' + (same ? ' on' : '') + '" role="switch" aria-checked="' + same + '" aria-label="Play on the same screen" onclick="pickVs(\'' + (same ? 'lan' : 'local') + '\')"><span>Online</span><i></i><span>Same screen</span></button>';
  $('where').style.display = vsMode === 'cpu' ? 'none' : '';
  $('levels').innerHTML = !lvOpen ? '<button class="tcnow" aria-expanded="false" onclick="toggleLevels(true)"><b>' + cpuSel + ' · ' + CPU_LV[cpuSel - 1].name + '</b><span>Change ▾</span></button>' : CPU_LV.map((L, i) => '<button class="tc' + (cpuSel === i + 1 ? ' on' : '') + '" aria-pressed="' + (cpuSel === i + 1) + '" onclick="pickLevel(' + (i + 1) + ')"><b>' + (i + 1) + '</b><small>' + L.name + '</small></button>').join('');
  $('levels').style.display = $('lvLbl').style.display = vsMode === 'cpu' ? '' : 'none';
  pairLabels(); $('pair').style.display = $('pairRndRow').style.display = $('pairLbl').style.display = vsMode === 'local' ? '' : 'none';
  if (!inviteCode) $('cols').style.display = $('colLbl').style.display = vsMode === 'local' ? 'none' : ''; // the names card sets the colours
  if (!inviteCode) $('mainBtn').textContent = { cpu: 'Take on the computer', local: 'Start the match', lan: 'Create game and invite' }[vsMode];
}
