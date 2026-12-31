/* Opening trainer. Each line is taught in three steps:
 *   1. Learn:    an arrow shows your move and the panel says why; you play it, the opponent answers.
 *   2. Recall:   the same line from memory, with hints. A clean run comes back after 1, 3, 7, 21 days, a shaky one soon.
 *   3. Play on:  a real game against the computer from the position you just learned.
 * "Mixed drill" lets the opponent pick any line you know. Lines live in openings-data.js; progress stays on this device.
 * Runs on the puzzle board (PZ with p.op set), using the page's globals plus review.js and puzzles.js helpers. */
const OP_KEY = 'lanChessOpenings';
let OP = null, opSeq = 0; // opSeq cancels an opponent reply that is still on its way

const opAll = () => { try { return JSON.parse(localStorage.getItem(OP_KEY)) || {}; } catch { return {}; } };
const opId = (o, l) => o.id + '/' + l.n;
const opLines = () => OPENINGS.flatMap(o => o.lines.map(l => ({ o, l })));
const opDue = () => { const a = opAll(), now = Date.now(); return opLines().filter(({ o, l }) => (a[opId(o, l)] || {}).due <= now); };
const opMoves = (o, l) => o.lines[0].m.slice(0, l.at || 0).concat(l.m).map(x => { const i = x.indexOf('|'); return { san: x.slice(0, i), why: x.slice(i + 1) }; });
function opPos(mv) { // position after each half-move
  const g = new Chess(), out = [{ fen: g.fen(), lm: null }];
  for (const m of mv) { const r = g.move(m.san); if (!r) break; out.push({ fen: g.fen(), lm: { from: r.from, to: r.to } }); }
  return out;
}
const opMine = p => (p % 2 === 0) === (OP.o.side === 'w'); // is it the learner's turn after p half-moves?
const opBtn = (cls, js, txt) => '<button class="' + cls + '" onclick="' + js + '">' + txt + '</button>';

/* ---------- screens ---------- */
function opEnter() {
  me = { token: '', color: 'w', solo: true };
  S = { solo: true, title: '📖 Openings', sub: '', code: '', fen: new Chess().fen(), moves: [], players: {}, over: true, status: 'Openings', online: {}, clock: { w: 0, b: 0 }, chat: [], captured: { w: [], b: [] } };
  document.body.classList.add('solo'); $('lobby').style.display = 'none'; $('game').style.display = 'flex';
  lastKey = null; viewPly = null; premove = null; prevOver = null; overDismissed = null; lastChat = null; prevPlayers = null;
  pzMode = 'opening'; pzFin = false; opHome(); tab('puzzles');
}
function opBoard(p, live) { // put a position on the board; live = the learner may move
  const side = OP.o ? OP.o.side : 'w', nm = localStorage.getItem('lanChessName') || 'You', other = 'Opening trainer';
  me.color = side; S.players = side === 'w' ? { white: nm, black: other } : { white: other, black: nm };
  sel = null; legal = []; PZ = { p: { op: true, color: side }, fen: p.fen, lm: p.lm, done: !live, wait: false, flash: null, hint: 0, hints: [] };
  render();
}
function opTop() { $('pzBox').scrollTop = 0; }
function opHome() { opSeq++; OP = { view: 'home' }; flipped = false; opBoard({ fen: new Chess().fen(), lm: null }, false); opTop(); }
function opIntro(id) {
  opSeq++; const o = OPENINGS.find(x => x.id === id), pos = opPos(opMoves(o, o.lines[0]));
  OP = { view: 'intro', o }; flipped = o.side === 'b'; opBoard(pos[pos.length - 1], false); opTop();
}

/* ---------- running a line ---------- */
function opStart(o, l, mode, queue, mixed) { // mode: 'learn' | 'recall'
  opSeq++; const mv = opMoves(o, l);
  OP = { view: 'run', o, l, mode, mv, pos: opPos(mv), ply: 0, help: false, tries: 0, hint: 0, msg: null, fin: false, queue: queue || [], mixed: !!mixed };
  flipped = o.side === 'b'; opTurn(); opTop();
}
function opTurn() { // show the position; if it's the opponent's move, play it after a moment
  const live = !OP.fin && opMine(OP.ply); opBoard(OP.pos[OP.ply], live);
  if (OP.fin || live) return;
  const seq = ++opSeq;
  setTimeout(() => {
    if (seq !== opSeq || !OP || OP.view !== 'run') return;
    OP.ply++; OP.tries = 0; OP.hint = 0; sound(OP.mv[OP.ply - 1].san, false); opTurn();
    const m = OP.pos[OP.ply].lm; if (prefs.anim) animate(m.from, m.to);
  }, OP.ply ? 900 : 600);
}
function opSibling(san) { // the same position with this move belongs to another line of the opening
  const at = OP.ply, seen = OP.mv.slice(0, at).map(m => m.san).join(' ');
  return OP.o.lines.find(l => { const m = opMoves(OP.o, l); return l !== OP.l && m[at] && m[at].san === san && m.slice(0, at).map(x => x.san).join(' ') === seen; });
}
function opMove(from, to, promotion) {
  const g = new Chess(PZ.fen), m = g.move({ from, to, promotion: promotion || 'q' }); if (!m) return render();
  let want = OP.mv[OP.ply]; const sib = m.san !== want.san && opSibling(m.san);
  if (sib && OP.mixed) { OP.l = sib; OP.mv = opMoves(OP.o, sib); OP.pos = opPos(OP.mv); want = OP.mv[OP.ply]; } // your choice: follow it
  if (m.san === want.san) {
    OP.ply++; OP.msg = OP.mode === 'recall' ? { t: 'ok', s: '✓ ' + m.san + ' — ' + want.why } : null; OP.tries = 0; OP.hint = 0;
    sound(m.san, false);
    if (OP.ply >= OP.mv.length) opFinish();
    return opTurn();
  }
  if (!sib) OP.tries++;
  if (OP.mode === 'recall' && !sib) OP.help = true;
  OP.msg = sib ? { t: 'info', s: m.san + ' is a good move too: it leads to “' + sib.n + '”. This line goes another way.' }
    : { t: 'bad', s: OP.mode === 'learn' ? 'Follow the arrow: this line continues ' + want.san + '.' : m.san + ' isn\'t the move in this line. Try again.' };
  if (OP.tries >= 2) OP.hint = 2; // don't leave anyone stuck
  const cur = PZ; PZ.flash = { fen: g.fen(), lm: { from, to }, bad: sib ? null : to }; sound(m.san, false); render();
  setTimeout(() => { if (PZ !== cur) return; PZ.flash = null; if (!sib && AC) tone(180, .22, .1, 0, 'sawtooth'); render(); }, 650);
}
function opHint() { if (!OP || OP.view !== 'run' || OP.fin || PZ.done) return; OP.hint++; if (OP.hint >= 2) OP.help = true; render(); }
function opBack() { // learn mode: step back to your previous move
  let p = OP.ply - 1; while (p >= 0 && !opMine(p)) p--;
  if (p < 0) return; opSeq++; OP.ply = p; OP.msg = null; OP.tries = 0; opTurn();
}
function opFinish() {
  OP.fin = true; if (AC) { tone(784, .12, .12, .12, 'sine'); tone(1175, .3, .12, .22, 'sine'); }
  if (OP.mode !== 'recall') return;
  const a = opAll(), id = opId(OP.o, OP.l), p = a[id] || { box: 0, due: 0 }, clean = !OP.help;
  if (!clean) { p.box = 0; p.due = Date.now() + 10 * 60e3; }
  else if (p.due <= Date.now()) { p.box = Math.min(p.box + 1, PZ_DAYS.length - 1); p.due = Date.now() + PZ_DAYS[p.box] * 864e5; } // early practice doesn't move the date
  a[id] = p; try { localStorage.setItem(OP_KEY, JSON.stringify(a)); } catch { }
}
const opWhen = p => { const d = Math.ceil((p.due - Date.now()) / 864e5); return p.due <= Date.now() ? 'review due' : p.box === 0 ? 'review soon' : 'review in ' + d + (d === 1 ? ' day' : ' days'); };

function opLine(id, n, mode) { const o = OPENINGS.find(x => x.id === id); opStart(o, o.lines[n], mode); }
function opAgain(mode) { opStart(OP.o, OP.l, mode, OP.queue); }
function opNextUp() { const q = OP.queue.slice(), n = q.shift(); if (n) opStart(n.o, n.l, 'recall', q, n.mixed); else opHome(); }
function opReview() { const q = opDue().slice(0, 10), n = q.shift(); if (n) opStart(n.o, n.l, 'recall', q); }
function opMixed() {
  const a = opAll(), o = OP.o, q = o.lines.filter(l => a[opId(o, l)]).map(l => ({ o, l, mixed: true }));
  for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
  const n = q.shift(); if (n) opStart(n.o, n.l, 'recall', q, true);
}
async function opPlayOn() { // a real game against the computer from here
  const r = await post('/api/create', { name: localStorage.getItem('lanChessName') || 'You', cpu: cpuSel, color: OP.o.side, tc: '', moves: OP.mv.map(m => m.san) }).catch(() => ({ error: 'Could not start the game' }));
  if (r.error) return toast(r.error); enterWith(r);
}

/* ---------- drawing ---------- */
function opStatus() { // [headline, small line]
  if (OP.view === 'home') return ['Learn an opening', 'Pick one to start'];
  if (OP.view === 'intro') return [OP.o.name, 'The position you are aiming for'];
  const t = OP.mixed && !OP.fin ? 'Mixed drill' : OP.l.n;
  return [OP.o.name + ' · ' + t, OP.fin ? 'Line complete' : opMine(OP.ply) ? '<span class="you">Your move</span>' : 'Opponent is replying…'];
}
function opPaint() {
  const ar = $('rvArrows'); $('rvBadge').style.display = $('evalBar').style.display = 'none'; ar.innerHTML = '';
  if (OP.view === 'run' && !OP.fin && !PZ.done && !PZ.flash) {
    const m = OP.pos[OP.ply + 1].lm; if (OP.mode === 'learn' || OP.hint >= 2) ar.innerHTML = rvArrow(m.from, m.to, '#5aa0e6');
  }
  ar.style.display = ar.innerHTML ? 'block' : 'none';
  if (PZ.flash && PZ.flash.bad) { const e = sqEl(PZ.flash.bad); if (e) e.classList.add('pzbad'); }
}
function opPane() {
  const box = $('pzBox'), a = opAll(), lobby = opBtn('btn-s', 'pzExit()', 'Back to lobby');
  if (OP.view === 'home') {
    const due = opDue().length;
    box.innerHTML = (due ? opBtn('btn-g', 'opReview()', 'Review ' + due + ' due line' + (due > 1 ? 's' : '')) : '') +
      [['w', 'Playing White'], ['b', 'Playing Black']].map(([c, t]) => '<div class="rvsub">' + t + '</div><div class="rvkeys">' + OPENINGS.filter(o => o.side === c).map(o => {
        const k = o.lines.filter(l => a[opId(o, l)]).length;
        return opBtn('btn-s', 'opIntro(\'' + o.id + '\')', '<b>' + esc(o.name) + '</b><span>' + (o.vs ? 'vs 1.' + o.vs + ' · ' : '') + o.level + ' · ' + k + '/' + o.lines.length + '</span>');
      }).join('') + '</div>').join('') + '<div class="rvnav">' + lobby + '</div>';
    return;
  }
  const o = OP.o;
  if (OP.view === 'intro') {
    const known = o.lines.filter(l => a[opId(o, l)]).length;
    box.innerHTML = '<div class="rvcard"><div class="rvhead"><span>' + esc(o.name) + '</span><span class="ev">' + o.level + '</span></div><div class="rvwhy">' + esc(o.idea) + '</div></div>' +
      '<div class="rvsub">Lines</div>' + o.lines.map((l, i) => { const p = a[opId(o, l)];
        return '<div class="rvcard"><div class="rvhead"><span>' + (i + 1) + '. ' + esc(l.n) + '</span><span class="ev">' + (p ? opWhen(p) : 'new') + '</span></div><div class="rvnav">' +
          opBtn(p ? 'btn-s' : 'btn-g opgo', 'opLine(\'' + o.id + '\',' + i + ',\'learn\')', 'Learn') + opBtn('btn-s', 'opLine(\'' + o.id + '\',' + i + ',\'recall\')', 'From memory') + '</div></div>'; }).join('') +
      (known > 1 ? opBtn('btn-s', 'opMixed()', '🔀 Mixed drill: ' + known + ' lines, any order') : '') +
      '<div class="rvsub">Your plan</div><ul class="oplan">' + o.plan.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul><div class="rvnav">' + opBtn('btn-s', 'opHome()', '‹ All openings') + '</div>';
    return;
  }
  const n = OP.mv.length, p = OP.ply, learn = OP.mode === 'learn', mine = opMine(p), said = k => '<b>' + rvNo(k) + ' ' + esc(OP.mv[k].san) + '</b> ' + esc(OP.mv[k].why);
  const head = '<div class="rvhead"><span>' + (learn ? '① Learn' : '② From memory') + '</span><span class="ev">' + p + ' / ' + n + '</span></div><div class="rvprog"><i style="width:' + p / n * 100 + '%"></i></div>';
  const msg = OP.msg ? '<div class="pzmsg ' + OP.msg.t + '">' + esc(OP.msg.s) + '</div>' : '', all = opBtn('btn-s', 'opIntro(\'' + o.id + '\')', '‹ ' + esc(o.name));
  const sofar = p ? '<div class="rvwhy opsofar">' + esc(rvLine(OP.mv.slice(0, p).map(m => m.san), 0)) + '</div>' : '';
  if (OP.fin && learn) {
    box.innerHTML = '<div class="rvcard">' + head + '<div class="rvwhy">' + said(n - 1) + '</div><div class="rvwhy">That is the whole line. Now play it without the arrows.</div>' + opBtn('btn-g', 'opAgain(\'recall\')', 'Play it from memory ›') + '</div>' + sofar + '<div class="rvnav">' + all + opBtn('btn-s', 'opAgain(\'learn\')', 'Repeat') + '</div>';
    return;
  }
  if (OP.fin) {
    const next = o.lines.findIndex(l => !a[opId(o, l)]), pr = a[opId(o, OP.l)];
    box.innerHTML = '<div class="rvcard">' + head + (OP.help ? msg : '<div class="pzmsg ok">Perfect: no mistakes, no arrows.</div>') + '<div class="rvwhy">' + (OP.help ? 'You needed some help, so this line comes back soon.' : 'Next ' + opWhen(pr) + '.') + '</div>' +
      (OP.queue.length ? opBtn('btn-g', 'opNextUp()', 'Next line · ' + OP.queue.length + ' left ›') : OP.help ? opBtn('btn-g', 'opAgain(\'recall\')', 'Try again') : next >= 0 ? opBtn('btn-g', 'opLine(\'' + o.id + '\',' + next + ',\'learn\')', 'Learn next: ' + esc(o.lines[next].n) + ' ›') : '') + '</div>' +
      '<div class="rvcard"><div class="rvhead"><span>③ Play on from here</span></div><ul class="oplan">' + o.plan.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' +
      '<label class="oplv">Difficulty <select onchange="pickLevel(+this.value)">' + CPU_LV.map((L, i) => '<option value="' + (i + 1) + '"' + (cpuSel === i + 1 ? ' selected' : '') + '>' + (i + 1) + ' · ' + L.name + '</option>').join('') + '</select></label>' +
      opBtn('btn-s', 'opPlayOn()', '🤖 Play computer') + '</div><div class="rvnav">' + all + '</div>';
    return;
  }
  const last = p - 1;
  box.innerHTML = '<div class="rvcard">' + head + (learn
    ? (last >= 0 ? '<div class="rvwhy opthem">' + said(last) + '</div>' : '') + (mine ? '<div class="rvwhy"><span class="opyou">Your move</span> ' + said(p) + '</div>' : '') + msg
    : msg + (mine && last >= 0 ? '<div class="rvwhy">Opponent played <b>' + rvNo(last) + ' ' + esc(OP.mv[last].san) + '</b>. What do you play?</div>' : mine ? '<div class="rvwhy">You start. What do you play?</div>' : '') +
      (OP.hint >= 1 && mine ? '<div class="pzhinttxt">💡 ' + esc(OP.mv[p].why) + '</div>' : '') +
      (OP.hint < 2 ? '<button class="btn-s" onclick="opHint()"' + (mine ? '' : ' disabled') + '>' + (OP.hint ? '💡 Show the move' : '💡 Hint') + '</button>' : '')) +
    '</div>' + sofar + '<div class="rvnav">' + all + (learn ? '<button class="btn-s" onclick="opBack()"' + (p > (o.side === 'w' ? 0 : 1) ? '' : ' disabled') + '>‹ Step back</button>' : '') + '</div>';
}
function opLobby() {
  const b = $('opBtn'); if (!b) return; const due = opDue().length, k = Object.keys(opAll()).length;
  b.innerHTML = '<b>' + ICO.book + 'Learn openings</b><span>' + (due ? due + ' line' + (due > 1 ? 's' : '') + ' to review' : k ? k + ' of ' + opLines().length + ' lines learned' : 'Start strong, one move at a time') + '</span>';
}
