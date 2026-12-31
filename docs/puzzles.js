/* Daily puzzles, solved on the normal board. The opening trainer (openings.js) borrows the board mode (PZ) and the pane.
 * Uses the page's globals (S, me, flipped, sel, legal, render, tab, ...) and review.js helpers. */
const PZ_DAYS = [0, 1, 3, 7, 21]; // days until an opening line comes back
let PZ = null, PZQ = [], pzMode = null, pzFin = false;

const bFen = () => PZ ? (PZ.flash ? PZ.flash.fen : PZ.fen) : S.fen; // the position the board is showing
const sqEl = sq => $('board').querySelector('[data-sq="' + sq + '"]');
const pzWant = () => PZ.p.seq[PZ.step]; // the move we're looking for right now
const pzUci = (g, u) => g.move(u.length > 4 ? { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] } : { from: u.slice(0, 2), to: u.slice(2, 4) });

/* ---------- daily puzzles: 10 a day from the Lichess open puzzle database (CC0), easy -> hard ---------- */
const PZ_DAY_KEY = 'lanChessDaily';
let pzDB = null;
const pzToday = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
function pzDay() { let d; try { d = JSON.parse(localStorage.getItem(PZ_DAY_KEY)); } catch { } return d && d.date === pzToday() ? d : { date: pzToday(), res: {} }; } // only today is kept
const pzDaySave = d => { try { localStorage.setItem(PZ_DAY_KEY, JSON.stringify(d)); } catch { } };
async function pzDailyList() { // same 10 for the whole day, picked by a random generator seeded with the date
  if (!pzDB) pzDB = await fetch('puzzles/daily.json').then(r => r.json());
  let seed = [...pzToday()].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const out = [];
  for (const [lo, hi, n] of [[800, 1200, 2], [1200, 1600, 3], [1600, 2000, 3], [2000, 2700, 2]]) {
    const pool = pzDB.filter(x => x[3] >= lo && x[3] < hi);
    for (let k = 0; k < n && pool.length; k++) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  }
  return out.sort((a, b) => a[3] - b[3]).map((x, i) => pzFromDB(x, i)).filter(Boolean); // easy -> hard
}
function pzFromDB([id, fen, moves, rating, themes], i) { // Lichess format: first move is the opponent's, then the solution
  const mv = moves.split(' '), g = new Chess(fen); if (!pzUci(g, mv[0])) return null;
  return { id: 'L' + id, daily: true, dayIdx: i, fen: g.fen(), color: g.turn(), seq: mv.slice(1), ok: [mv[1]], line: mv.slice(1), lm: mv[0], rating, themes: themes.split(' '), opp: 'Daily puzzle', ply: null };
}
const PZ_THEME = { mateIn1: 'There\'s a mate in 1.', mateIn2: 'There\'s a mate in 2.', mateIn3: 'There\'s a forced mate in 3.', mateIn4: 'There\'s a forced mate.', mateIn5: 'There\'s a forced mate.',
  fork: 'Look for a fork.', pin: 'Look for a pin.', skewer: 'Look for a skewer.', discoveredAttack: 'A discovered attack is possible.', doubleCheck: 'Look for a double check.',
  hangingPiece: 'Something is left undefended.', trappedPiece: 'A piece can be trapped.', sacrifice: 'A sacrifice works here.', deflection: 'Pull a defender away.',
  attraction: 'Lure a piece onto a bad square.', backRankMate: 'Look at the back rank.', promotion: 'Think about promoting.', advancedPawn: 'Your advanced pawn is the key.',
  capturingDefender: 'Take out a defender.', interference: 'Block a defender\'s line.', xRayAttack: 'Look for an x-ray attack.', intermezzo: 'An in-between move works.',
  quietMove: 'The best move is quiet: no capture, no check.', defensiveMove: 'Defend first.', clearance: 'Clear a line for another piece.', exposedKing: 'The king is exposed.' };
const PZ_SKIP = ['short', 'long', 'veryLong', 'oneMove', 'master', 'masterVsMaster', 'superGM', 'crushing', 'advantage', 'equality', 'mate'];
const PZ_NAME = { attackingF2F7: 'Attacking f2/f7', enPassant: 'En passant', mateIn1: 'Mate in 1', mateIn2: 'Mate in 2', mateIn3: 'Mate in 3', mateIn4: 'Mate in 4', mateIn5: 'Mate in 5', xRayAttack: 'X-ray attack' };
const pzThemes = p => (p.themes || []).filter(t => !PZ_SKIP.includes(t)).map(t => PZ_NAME[t] || t.replace(/([A-Z]|\d+)/g, ' $1').toLowerCase().replace(/^./, c => c.toUpperCase())).join(' · ');
async function pzEnterDaily() {
  let list; try { list = await pzDailyList(); } catch { return toast('Could not load the daily puzzles'); }
  const d = pzDay(), left = list.filter(p => !d.res[p.id]);
  pzEnter(left.length ? left : list, 'daily', '📅 Daily puzzles', 'Rated ' + list[0].rating + '–' + list[list.length - 1].rating);
  if (!left.length) toast('Done for today — replaying for practice. New ones tomorrow.');
}

/* ---------- running a set of puzzles ---------- */
function pzStart(list, mode) {
  if (!list || !list.length) return;
  PZQ = list.slice(); pzMode = mode; pzFin = false;
  pzNext(); tab('puzzles');
}
function pzNext() {
  const p = PZQ.shift();
  if (!p) { pzFin = true; render(); return; }
  sel = null; legal = []; flipped = p.color === 'b';
  PZ = { p, fen: p.fen, lm: p.lm ? { from: p.lm.slice(0, 2), to: p.lm.slice(2, 4) } : null, hint: 0, hints: [], tries: 0, done: false, msg: null, flash: null, step: 0, help: false, wait: false };
  if (S && S.solo) { me.color = p.color; const nm = localStorage.getItem('lanChessName') || 'You'; S.players = p.color === 'w' ? { white: nm, black: p.opp } : { white: p.opp, black: nm }; }
  render();
  if (PZ.lm && prefs.anim) animate(PZ.lm.from, PZ.lm.to);
}
function pzGrade(clean) { // the first result of the day counts
  const d = pzDay(); if (!d.res[PZ.p.id]) d.res[PZ.p.id] = clean ? 'clean' : PZ.done === 'shown' ? 'shown' : 'help'; pzDaySave(d);
}

/* ---------- playing a move ---------- */
function pzSolved(g, m) {
  PZ.flash = null; PZ.fen = g.fen(); PZ.lm = { from: m.from, to: m.to }; PZ.done = 'ok'; PZ.okSq = m.to;
  const clean = PZ.tries === 0 && !PZ.help; pzGrade(clean);
  PZ.msg = { t: 'ok', s: (clean ? 'Correct! ' : 'Solved, with some help. ') + (g.in_checkmate() ? 'Checkmate.' : 'Well found.') };
  sound(m.san, false); if (AC) { tone(784, .12, .12, .12, 'sine'); tone(1175, .3, .12, .22, 'sine'); }
  render();
}
function pzWrong(g, m) {
  PZ.tries++;
  PZ.msg = { t: 'bad', s: 'Not quite. ' + m.san + ' isn\'t it. Try again.' };
  PZ.flash = { fen: g.fen(), lm: { from: m.from, to: m.to }, bad: m.to }; sound(m.san, false); render();
  setTimeout(() => { if (!PZ || !PZ.flash) return; PZ.flash = null; if (AC) tone(180, .22, .1, 0, 'sawtooth'); const b = $('board'); b.classList.remove('pzshake'); void b.offsetWidth; b.classList.add('pzshake'); render(); }, 650);
}
function pzReply(g, cur) { // multi-move puzzle: the opponent answers, then it's your turn again
  setTimeout(() => {
    if (PZ !== cur) return;
    const r = pzUci(g, PZ.p.seq[PZ.step + 1]); if (!r) return;
    PZ.fen = g.fen(); PZ.lm = { from: r.from, to: r.to }; PZ.step += 2; PZ.wait = false;
    if (PZ.hint >= 2) PZ.help = true; PZ.hint = 0; // hints were for the last move
    PZ.msg = { t: 'info', s: 'Your opponent replied ' + r.san + '. Find the next move.' };
    sound(r.san, false); render(); if (prefs.anim) animate(r.from, r.to);
  }, 550);
}
async function pzMove(from, to, promotion) {
  if (OP) return opMove(from, to, promotion);
  const g = new Chess(PZ.fen), m = g.move({ from, to, promotion: promotion || 'q' }); if (!m) return render();
  const u = from + to + (m.promotion || ''), p = PZ.p, cur = PZ;
  if (PZ.hint >= 2) PZ.help = true;
  if (u !== pzWant() && !g.in_checkmate()) return pzWrong(g, m); // the exact solution move, or any checkmate
  if (PZ.step + 1 >= p.seq.length || g.in_checkmate()) return pzSolved(g, m);
  PZ.fen = g.fen(); PZ.lm = { from, to }; PZ.wait = true; PZ.msg = { t: 'ok', s: 'Good! Keep going.' }; sound(m.san, false); render();
  pzReply(g, cur);
}
function pzHint() { // nudge -> which piece -> which square -> the answer
  if (!PZ || PZ.done || PZ.wait || PZ.flash) return;
  const p = PZ.p, L = rvPlay(PZ.fen, [pzWant()], 1), m = L.mv[0]; if (!m) return;
  PZ.hint++;
  if (PZ.hint === 1) PZ.hints.push(PZ.step ? 'Keep up the pressure.' : pzDailyNudge(p));
  if (PZ.hint === 2) { PZ.hints.push('Look at your ' + RV_PN[m.piece] + ' on ' + m.from + '.'); }
  if (PZ.hint === 3) PZ.hints.push('Move it to ' + m.to + '.');
  if (PZ.hint >= 4) {
    PZ.help = true; PZ.fen = L.g.fen(); PZ.lm = { from: m.from, to: m.to }; PZ.done = 'shown'; PZ.okSq = m.to; pzGrade(false);
    PZ.msg = { t: 'info', s: 'The answer was ' + m.san + '.' };
    sound(m.san, false); render(); if (prefs.anim) animate(m.from, m.to);
    pzPlayRest(L.g, PZ.step + 1, PZ);
    return;
  }
  render();
}
function pzPlayRest(g, k, cur) { // after "show the answer": play out the rest of the solution
  if (k >= PZ.p.seq.length) return;
  setTimeout(() => { if (PZ !== cur) return; const r = pzUci(g, PZ.p.seq[k]); if (!r) return; PZ.fen = g.fen(); PZ.lm = { from: r.from, to: r.to }; PZ.okSq = r.to;
    sound(r.san, false); render(); if (prefs.anim) animate(r.from, r.to); pzPlayRest(g, k + 1, cur); }, 700);
}
function pzDailyNudge(p) { for (const t of p.themes) if (PZ_THEME[t]) return PZ_THEME[t]; return 'Look for the most forcing move: checks, captures, threats.'; }

/* ---------- drawing ---------- */
function pzPaint() { // board extras: hint square, hint arrow, right/wrong squares
  if (!PZ) return;
  if (OP) return opPaint();
  const ar = $('rvArrows'); $('rvBadge').style.display = $('evalBar').style.display = 'none';
  const m = PZ.done ? null : rvPlay(PZ.fen, [pzWant()], 1).mv[0];
  ar.innerHTML = PZ.hint >= 3 && !PZ.done && m ? rvArrow(m.from, m.to, '#5aa0e6') : ''; ar.style.display = ar.innerHTML ? 'block' : 'none';
  const mark = (sq, c) => { const e = sq && sqEl(sq); if (e) e.classList.add(c); };
  if (PZ.hint >= 2 && !PZ.done && m) mark(m.from, 'pzhint');
  if (PZ.flash) mark(PZ.flash.bad, 'pzbad');
  if (PZ.done) mark(PZ.okSq, PZ.done === 'ok' ? 'pzok' : 'pzhint');
}
function pzPane() {
  const tb = $('tabPz'); if (!tb) return;
  tb.style.display = pzMode ? '' : 'none'; tb.textContent = OP ? 'Lesson' : 'Puzzles';
  if (!pzMode && curTab === 'puzzles') return tab(rvCan() ? 'review' : 'moves');
  if (!pzMode || curTab !== 'puzzles') return;
  if (OP) return opPane();
  const box = $('pzBox');
  const backBtn = '<button class="btn-s" onclick="pzExit()">Back to lobby</button>';
  if (pzFin || !PZ) {
    const r = Object.values(pzDay().res), c = r.filter(x => x === 'clean').length;
    box.innerHTML = '<div class="rvcard"><div class="rvhead"><span>📅 Today\'s puzzles</span><span class="ev">' + r.length + ' / 10</span></div><div class="rvwhy">You solved <b>' + c + '</b> of ' + r.length + ' without help' +
      (c === 10 ? ' — a perfect day!' : '.') + '</div><div class="rvwhy" style="color:var(--mute)">10 new puzzles tomorrow.</div>' + backBtn + '</div>';
    return;
  }
  const p = PZ.p, side = p.color === 'w' ? 'White' : 'Black';
  const hintLbl = ['💡 Hint', '💡 Show the piece', '💡 Show the square', 'Show the answer'][Math.min(PZ.hint, 3)];
  const th = PZ.done ? pzThemes(p) : '', res = pzDay().res;
  box.innerHTML = '<div class="rvcard"><div class="rvhead"><span>📅 Daily puzzle ' + (p.dayIdx + 1) + '</span><span class="ev">' + Object.keys(res).length + ' / 10 done</span></div>' +
    '<div class="pzdots">' + Array.from({ length: 10 }, (_, k) => '<i class="' + (k === p.dayIdx ? 'now ' : '') + (res[PZ_DAYIDS[k]] || '') + '"></i>').join('') + '</div>' +
    '<div class="rvwhy">' + side + ' to move. Find the best move' + (p.seq.length > 1 ? ' — and keep going until it\'s finished' : '') + '.</div>' +
    '<div class="rvwhy" style="color:var(--mute);font-size:12px">Puzzle rating ' + p.rating + '</div>' +
    PZ.hints.map(h => '<div class="pzhinttxt">💡 ' + esc(h) + '</div>').join('') +
    (PZ.msg ? '<div class="pzmsg ' + PZ.msg.t + '">' + esc(PZ.msg.s) + '</div>' : '') +
    (PZ.done ? (th ? '<div class="rvwhy"><span style="color:var(--mute)">Themes:</span> ' + esc(th) + '</div>' : '') + '<button class="btn-g" onclick="pzNext()">' + (PZQ.length ? 'Next puzzle ›' : 'Finish') + '</button>'
      : '<button class="btn-s" onclick="pzHint()"' + (PZ.wait ? ' disabled' : '') + '>' + hintLbl + '</button>') +
    '</div><div class="rvnav">' + backBtn + '</div><div style="color:var(--mute);font-size:11px;text-align:center">Puzzles from the Lichess open database (CC0)</div>';
}

/* ---------- puzzles from the lobby (no game running) ---------- */
let PZ_DAYIDS = []; // today's puzzle ids in order, for the progress dots
function pzLobby() { // lobby buttons: always there, so you know where puzzles live
  opLobby();
  const db = $('pzDayBtn'); if (db) { const n = Object.keys(pzDay().res).length; db.innerHTML = '<b>' + ICO.day + 'Daily puzzles</b><span>' + (n >= 10 ? 'All 10 done. See you tomorrow' : n ? n + ' of 10 solved' : '10 fresh puzzles today') + '</span>'; }
}
function pzEnter(list, mode, title, sub) { // puzzles on their own, with no game running
  pzDailyIds();
  me = { token: '', color: 'w', solo: true };
  S = { solo: true, title, sub, code: '', fen: list[0].fen, moves: [], players: {}, over: true, status: 'Puzzles', online: {}, clock: { w: 0, b: 0 }, chat: [], captured: { w: [], b: [] } };
  document.body.classList.add('solo'); $('lobby').style.display = 'none'; $('game').style.display = 'flex';
  lastKey = null; viewPly = null; premove = null; prevOver = null; overDismissed = null; lastChat = null; prevPlayers = null;
  pzStart(list, mode);
}
function pzDailyIds() { pzDailyList().then(l => { PZ_DAYIDS = l.map(p => p.id); pzPane(); }).catch(() => { }); }
function pzExit() {
  OP = null; opSeq++;
  PZ = null; PZQ = []; pzMode = null; pzFin = false; S = null; me = null; sel = null; legal = []; flipped = false;
  document.body.classList.remove('solo'); $('game').style.display = 'none'; $('lobby').style.display = ''; $('board').innerHTML = '';
  ['rvArrows', 'rvBadge', 'evalBar'].forEach(id => $(id).style.display = 'none');
  refreshRooms(); pzLobby();
}
