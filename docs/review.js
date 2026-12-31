/* Post-game review of the player's own moves.
 * Stockfish 19 lite (WASM, GPLv3, see engine/COPYING.txt) runs in a Web Worker on this device:
 * every position is scored, each of your moves is graded by how much it cut your winning chances,
 * and simple board checks turn the engine's lines into plain-language reasons.
 * Uses the page's globals: S, me, curTab, flipped, cur(), goPly(), $, esc, VAL, Chess. */
const RV_LBL = { // label: [name, glyph, colour]
  best: ['Best', '★', '#5d9948'], excellent: ['Excellent', '!', '#7fa650'], good: ['Good', '✓', '#8b9a6e'],
  inaccuracy: ['Inaccuracy', '?!', '#e3aa24'], mistake: ['Mistake', '?', '#e2792b'], blunder: ['Blunder', '??', '#cf3a32']
};
const RV_BAD = ['inaccuracy', 'mistake', 'blunder'];
const RV_PN = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const RV_SQS = [...'abcdefgh'].flatMap(f => [1, 2, 3, 4, 5, 6, 7, 8].map(r => f + r));
let RV = null, rvWorker = null;

/* ---------- scores ---------- */
// cp/mate score for the side to move -> one number (mates beat any cp score, faster mates score higher)
const rvCp = s => s.mate != null ? (s.mate > 0 ? 1 : -1) * (100000 - Math.abs(s.mate) * 100) : s.cp;
const rvWin = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1); // centipawns -> winning chances, 0..100
const rvAccOf = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
function rvEvalTxt(p) { // White's view: +1.3, -0.4, M3, -M2
  if (!p) return '';
  const s = p.score, w = p.turn === 'w' ? 1 : -1;
  if (s.mate != null) { if (s.mate === 0) return p.turn === 'w' ? '0-1' : '1-0'; const m = s.mate * w; return (m > 0 ? 'M' : '-M') + Math.abs(m); }
  const v = s.cp * w / 100; return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
}
const rvNo = i => Math.floor(i / 2) + 1 + (i % 2 ? '…' : '.');

/* ---------- board helpers (chess.js has no attack map) ---------- */
function rvAttacks(g, sq) { // squares the piece on sq attacks
  const p = g.get(sq); if (!p) return [];
  const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1, out = [];
  const at = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8 ? String.fromCharCode(97 + x) + (y + 1) : null;
  const step = ds => ds.forEach(([dx, dy]) => { const s = at(f + dx, r + dy); if (s) out.push(s); });
  const ray = ds => ds.forEach(([dx, dy]) => { for (let k = 1; k < 8; k++) { const s = at(f + dx * k, r + dy * k); if (!s) break; out.push(s); if (g.get(s)) break; } });
  const O = [[1, 0], [-1, 0], [0, 1], [0, -1]], D = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  if (p.type === 'p') step(p.color === 'w' ? [[1, 1], [-1, 1]] : [[1, -1], [-1, -1]]);
  if (p.type === 'n') step([[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]);
  if (p.type === 'k') step([...O, ...D]);
  if ('rq'.includes(p.type)) ray(O);
  if ('bq'.includes(p.type)) ray(D);
  return out;
}
const rvGuarded = (g, sq, color) => RV_SQS.some(s => s !== sq && (g.get(s) || {}).color === color && rvAttacks(g, s).includes(sq));
const rvMat = (g, c) => g.board().flat().reduce((t, p) => t + (p && p.color === c ? VAL[p.type] : 0), 0);
const rvBal = (g, my) => rvMat(g, my) - rvMat(g, my === 'w' ? 'b' : 'w');
function rvPlay(fen, pv, n) { // play up to n engine moves; returns the game and the verbose moves
  const g = new Chess(fen), mv = [];
  for (const u of (pv || []).slice(0, n)) {
    const m = g.move(u.length > 4 ? { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] } : { from: u.slice(0, 2), to: u.slice(2, 4) });
    if (!m) break; mv.push(m);
  }
  return { g, mv, san: mv.map(m => m.san) };
}
// material balance after a forcing line settles: stop after a reply (even ply), never mid-exchange
function rvSettle(fen, pv, my, plies) {
  const L = rvPlay(fen, pv, plies), n = L.mv.length, stop = n < 2 ? n : n - (n % 2);
  const g = new Chess(fen); L.mv.slice(0, stop).forEach(m => g.move(m.san));
  return { bal: rvBal(g, my), mv: L.mv.slice(0, stop), san: L.san.slice(0, stop) };
}
const rvLine = (sans, from) => sans.map((s, k) => ((from + k) % 2 === 0 ? (Math.floor((from + k) / 2) + 1) + '. ' : k === 0 ? (Math.floor(from / 2) + 1) + '… ' : '') + s).join(' ');

/* ---------- reasons in plain words ---------- */
function rvFork(fen, uci, my) { // does this move attack two valuable or loose enemy pieces at once?
  const L = rvPlay(fen, [uci], 1); if (!L.mv.length) return null;
  const g = L.g, to = L.mv[0].to, mover = g.get(to), opp = my === 'w' ? 'b' : 'w';
  const hit = rvAttacks(g, to).map(s => [s, g.get(s)]).filter(([s, p]) => p && p.color === opp &&
    (p.type === 'k' || VAL[p.type] > VAL[mover.type] || !rvGuarded(g, s, opp)) && p.type !== 'p');
  return hit.length >= 2 ? hit.map(([s, p]) => p.type === 'k' ? 'king' : RV_PN[p.type] + ' on ' + s) : null;
}
function rvExplain(R, m) {
  const i = m.i, my = R.color, b = R.pos[i], a = R.pos[i + 1], best = b.lines[0], reply = a.lines[0], out = [];
  const played = rvPlay(R.fens[i], [R.ucis[i]], 1).mv[0];
  if (new Chess(R.fens[i + 1]).in_checkmate()) return ['Checkmate — game over in style.'];
  if (m.label === 'best') { out.push(m.only ? 'The only good move here — well found.' : 'This is the engine\'s top choice.'); }
  if (!RV_BAD.includes(m.label)) return out;
  const bestSan = best ? rvPlay(R.fens[i], best.pv, 1).san[0] : null, start = rvBal(new Chess(R.fens[i]), my);
  if (reply && reply.score.mate > 0) {
    const L = rvPlay(R.fens[i + 1], reply.pv, reply.score.mate * 2 - 1);
    out.push('This allows mate in ' + reply.score.mate + ': ' + rvLine(L.san, i + 1) + '.');
    return out;
  }
  if (best && best.score.mate > 0 && !(reply && reply.score.mate < 0)) {
    out.push('You had a forced mate in ' + best.score.mate + ' starting with ' + bestSan + '.');
    return out;
  }
  // what the opponent's best answer wins
  const after = reply ? rvSettle(R.fens[i + 1], reply.pv, my, 6) : { bal: start, mv: [], san: [] };
  const lost = start - after.bal;
  if (lost >= 2) {
    const ci = after.mv.findIndex(x => x.color !== my && x.captured), cap = after.mv[ci], what = cap ? RV_PN[cap.captured] : 'material';
    let end = ci < 0 ? after.mv.length : ci + 1; while (end < after.mv.length && after.mv[end].captured) end++; // stop once the captures are over
    after.san = after.san.slice(0, end);
    if (cap && played && cap.to === played.to && VAL[cap.captured] >= lost - .5)
      out.push('Your ' + what + ' on ' + cap.to + ' can simply be taken: ' + rvLine(after.san, i + 1) + '.');
    else out.push('Your opponent wins ' + (cap && lost >= VAL[cap.captured] - .5 ? 'your ' + what : 'material') + ' with ' + rvLine(after.san, i + 1) + '.');
  }
  // what your best move would have won
  if (best && best.pv[0] !== R.ucis[i]) {
    const gain = rvSettle(R.fens[i], best.pv, my, 6).bal - start, fork = rvFork(R.fens[i], best.pv[0], my);
    if (fork && gain >= 2) out.push(bestSan + ' was a fork, hitting the ' + fork.join(' and the ') + '.');
    else if (gain >= 2 && gain + lost >= 2) {
      const cap = rvPlay(R.fens[i], best.pv, 6).mv.find(x => x.color === my && x.captured);
      out.push('You missed ' + (cap ? 'winning a ' + RV_PN[cap.captured] : 'a chance to win material') + ' with ' + bestSan + '.');
    }
  }
  if (!out.length) out.push(m.wb >= 55 && m.wa < 45 ? 'This turns a better position into a worse one.' :
    m.wb >= 75 && m.wa < m.wb - 10 ? 'This lets a lot of your advantage slip away.' :
    m.wa < 25 ? 'Your position was already difficult; this makes it harder to hold.' : 'This makes your position noticeably worse.');
  if (reply && lost < 2) { const r = rvPlay(R.fens[i + 1], reply.pv, 1).san[0]; if (r) out.push('The strong reply is ' + r + '.'); }
  return out;
}

/* ---------- engine ---------- */
function rvEngine(onFail) {
  const w = new Worker('engine/stockfish-19-lite-single.js');
  let cb = null, lines = [];
  w.onmessage = e => {
    const l = String(e.data);
    if (l.startsWith('info') && l.includes(' pv ')) {
      const mp = +((/ multipv (\d+)/.exec(l) || [0, 1])[1]), sc = / score (cp|mate) (-?\d+)/.exec(l), pv = / pv (.+)$/.exec(l);
      if (sc && pv) lines[mp - 1] = { score: sc[1] === 'cp' ? { cp: +sc[2] } : { mate: +sc[2] }, pv: pv[1].trim().split(/\s+/) };
    } else if (l.startsWith('bestmove')) { const r = lines.filter(Boolean); r.best = l.split(' ')[1]; lines = []; const f = cb; cb = null; f && f(r); }
    else if (l === 'uciok' || l === 'readyok') { const f = cb; cb = null; f && f(); }
  };
  w.onerror = e => { e.preventDefault && e.preventDefault(); onFail(); };
  const cmd = c => w.postMessage(c);
  return { w, cmd, ask: (...cs) => new Promise(r => { cb = r; cs.forEach(cmd); }) };
}
function rvStop() { if (rvWorker) { rvWorker.terminate(); rvWorker = null; } RV = null; }
const rvKey = () => (dual() ? 'both' : me && me.color) + '|' + (S.moves || []).join(' ');
const rvCan = () => !!(S && S.fen && S.over && me && !me.spec && (S.moves || []).length);
function rvStart(retry) {
  if (!rvCan()) return;
  const key = rvKey();
  if (RV && RV.key === key && (RV.status !== 'error' || !retry)) return rvRender();
  rvStop();
  try { const c = JSON.parse(sessionStorage.getItem('lanChessReview') || 'null'); if (c && c.key === key) { RV = c; if (c.both) rvSplit(c); return rvRender(); } } catch { }
  const g = new Chess(), fens = [g.fen()], ucis = [];
  for (const san of S.moves) { const m = g.move(san); if (!m) break; ucis.push(m.from + m.to + (m.promotion || '')); fens.push(g.fen()); }
  RV = { key, both: dual(), color: me.color, status: 'run', done: 0, fens, ucis, sans: S.moves.slice(0, ucis.length), pos: [] };
  rvRun(RV); rvRender();
}
async function rvRun(R) {
  const fail = () => { if (RV === R) { R.status = 'error'; rvStop2(); rvRender(); } };
  const rvStop2 = () => { if (rvWorker) { rvWorker.terminate(); rvWorker = null; } };
  let E; try { E = rvEngine(fail); } catch { return fail(); }
  rvWorker = E.w;
  const t0 = setTimeout(fail, 20000); // engine never answered (e.g. WebAssembly blocked)
  await E.ask('uci'); clearTimeout(t0); if (RV !== R) return;
  for (let i = 0; i < R.fens.length; i++) {
    const g = new Chess(R.fens[i]), t = g.turn(), mine = R.both || t === R.color;
    let lines = [];
    if (!g.game_over()) {
      E.cmd('setoption name MultiPV value ' + (mine ? 3 : 1));
      await E.ask('isready'); if (RV !== R) return;
      // full move history, so the engine knows about repetitions
      lines = await E.ask('position startpos' + (i ? ' moves ' + R.ucis.slice(0, i).join(' ') : ''), 'go depth 16 movetime ' + (mine ? 1500 : 700));
      if (RV !== R) return;
    }
    const sg = t === 'w' ? 1 : -1;
    R.pos[i] = g.in_checkmate() ? { turn: t, lines: [], score: { mate: 0 }, w: -sg * 100000 }
      : !lines.length ? { turn: t, lines: [], score: { cp: 0 }, w: 0 }
      : { turn: t, lines, score: lines[0].score, w: sg * rvCp(lines[0].score) };
    R.done = i + 1; rvRender();
  }
  rvStop2(); if (R.both) rvSplit(R); else rvGrade(R);
  try { sessionStorage.setItem('lanChessReview', JSON.stringify(R.both ? Object.assign({}, R, { side: null }) : R)); } catch { } // this game only, so a reload doesn't redo it
  rvRender(); if (typeof render === 'function' && S) render();
}
function rvGrade(R) {
  const sg = R.color === 'w' ? 1 : -1; R.moves = [];
  for (let i = 0; i < R.ucis.length; i++) {
    const b = R.pos[i], a = R.pos[i + 1]; if (b.turn !== R.color) continue;
    const wb = rvWin(sg * b.w), wa = rvWin(sg * a.w), loss = Math.max(0, wb - wa), isBest = !!b.lines[0] && b.lines[0].pv[0] === R.ucis[i];
    const label = isBest ? 'best' : loss < 2 ? 'excellent' : loss < 5 ? 'good' : loss < 10 ? 'inaccuracy' : loss < 20 ? 'mistake' : 'blunder';
    const only = isBest && b.lines.length > 1 && wb >= 30 && wb - rvWin(rvCp(b.lines[1].score)) >= 20;
    const m = { i, san: R.sans[i], label, loss, wb, wa, only, acc: rvAccOf(loss) };
    m.why = rvExplain(R, m); R.moves.push(m);
  }
  R.acc = R.moves.length ? R.moves.reduce((t, m) => t + m.acc, 0) / R.moves.length : null;
  R.status = 'done';
}

/* ---------- drawing ---------- */
const rvMy = (ply, R = RV && RV.both ? RV.side && RV.side[ply % 2 ? 'b' : 'w'] : RV) => R && R.status === 'done' && R.moves.find(m => m.i === ply);
function rvGlyph(i) { const m = rvMy(i); if (!m || !RV_BAD.includes(m.label)) return ''; const L = RV_LBL[m.label]; return ' <b class="rvg" style="background:' + L[2] + '">' + L[1] + '</b>'; }
const rvXY = (sq, flip = flipped) => { const f = sq.charCodeAt(0) - 97, r = +sq[1]; return [(flip ? 7 - f : f) + .5, (flip ? r - 1 : 8 - r) + .5]; };
function rvArrow(from, to, col, flip, short = 0, op = .82) { // short: stop this far before the middle of the target square
  const [x1, y1] = rvXY(from, flip), [cx, cy] = rvXY(to, flip), dx = cx - x1, dy = cy - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, px = -uy, py = ux, x2 = cx - ux * short, y2 = cy - uy * short;
  const hl = .42, hw = .3, sw = .1, bx = x2 - ux * hl, by = y2 - uy * hl, P = (x, y) => x.toFixed(3) + ',' + y.toFixed(3);
  const pts = [P(x1 + px * sw, y1 + py * sw), P(bx + px * sw, by + py * sw), P(bx + px * hw, by + py * hw), P(x2, y2), P(bx - px * hw, by - py * hw), P(bx - px * sw, by - py * sw), P(x1 - px * sw, y1 - py * sw)];
  return '<polygon points="' + pts.join(' ') + '" fill="' + col + '" opacity="' + op + '"/>';
}
function rvBoard(on, o = {}) { // arrow, label badge and eval bar over the board
  const n = o.n === 2 ? 2 : '', ar = $('rvArrows' + n), bd = $('rvBadge' + n), eb = $('evalBar' + n), R = o.R || RV, flip = o.R ? o.flip : flipped;
  if (!on) { ar.style.display = bd.style.display = eb.style.display = 'none'; return; }
  const p = o.R ? o.p : cur(), m = rvMy(p - 1, R), pos = R.pos[p];
  const wv = pos ? rvWin(pos.w) : 50; eb.style.display = 'block';
  const fill = eb.firstElementChild; fill.style.height = wv + '%'; fill.style.top = flip ? '0' : 'auto'; fill.style.bottom = flip ? 'auto' : '0';
  eb.title = rvEvalTxt(pos);
  if (!m) { ar.style.display = bd.style.display = 'none'; return; }
  const best = R.pos[m.i].lines[0], L = RV_LBL[m.label], to = R.ucis[m.i].slice(2, 4);
  ar.innerHTML = best && best.pv[0] !== R.ucis[m.i] ? rvArrow(best.pv[0].slice(0, 2), best.pv[0].slice(2, 4), '#5d9948', flip) : '';
  ar.style.display = 'block';
  const [x, y] = rvXY(to, flip); bd.style.left = (x + .5) * 12.5 + '%'; bd.style.top = (y - .5) * 12.5 + '%';
  bd.style.background = L[2]; bd.textContent = L[1]; bd.style.display = 'grid';
}
let rvTo = null, rvT = null; // fast-forward state: target ply, timer
let rvLinesOpen = false; // "Engine's top moves" starts folded; stays as you leave it
function rvNext(dir) { // ply of the previous/next mistake from where you are (or are heading), or null
  if (!RV || RV.status !== 'done') return null;
  const p = rvTo != null ? rvTo : cur(), bad = RV.moves.filter(m => RV_BAD.includes(m.label)).map(m => m.i + 1);
  const t = dir > 0 ? bad.find(x => x > p) : bad.reverse().find(x => x < p);
  return t == null ? null : t;
}
function rvJump(dir) { const t = rvNext(dir); if (t != null) rvGo(t); }
function rvGo(t) { // walk to ply t one move at a time, quickly, so you see how the position got there
  clearTimeout(rvT); rvTo = t;
  const gap = Math.max(45, Math.min(130, 1300 / Math.max(1, Math.abs(t - cur()))));
  let at = cur();
  const step = () => {
    if (!RV || cur() !== at) { rvTo = null; return; } // you navigated yourself: stop
    if (at === t) { rvTo = null; return; }
    const back = t < at; at += back ? -1 : 1;
    goPly(at); // stepping forward plays the move sound itself
    if (back && typeof sound === 'function') sound(RV.sans[at] || '', false); // tick going backwards too
    if (cur() !== at) { rvTo = null; return; }
    rvT = setTimeout(step, gap);
  };
  step();
}
function rvCard(R, p, h) {
  const m = rvMy(p - 1, R);
  if (!m) {
    const opp = p > 0 ? '<b>' + rvNo(p - 1) + ' ' + esc(R.sans[p - 1]) + '</b> by ' + (S.local ? esc(S.players[R.color === 'w' ? 'black' : 'white']) : 'your opponent') : 'Start of the game';
    return '<div class="rvcard"><div class="rvhead"><span>' + opp + '</span><span class="ev">' + rvEvalTxt(R.pos[p]) + '</span></div>' +
      '<div class="rvwhy" style="color:var(--mute)">' + (p < R.pos.length - 1 ? 'Press → to see how your next move scored.' : 'End of the game.') + '</div></div>';
  }
  const L = RV_LBL[m.label], b = R.pos[m.i];
  const name = m.label === 'best' ? 'is the best move' : m.label === 'excellent' ? 'is excellent' : m.label === 'good' ? 'is good' : 'is ' + (m.label === 'inaccuracy' ? 'an ' : 'a ') + L[0].toLowerCase();
  const lines = b.lines.map((l, k) => { const sans = rvPlay(R.fens[m.i], l.pv, 6).san, w = { turn: b.turn, score: l.score };
    return '<div class="rvline' + (l.pv[0] === R.ucis[m.i] ? ' mine' : '') + '"><b>' + rvEvalTxt(w) + '</b><span>' + esc(rvLine(sans, m.i)) + '</span></div>'; }).join('');
  const bestSan = b.lines[0] ? rvPlay(R.fens[m.i], b.lines[0].pv, 1).san[0] : '';
  return '<div class="rvcard" style="border-left:4px solid ' + L[2] + '"><div class="rvhead"><b class="rvg" style="background:' + L[2] + '">' + L[1] + '</b><span>' + rvNo(m.i) + ' ' + esc(m.san) + ' ' + name + '</span><span class="ev">' + rvEvalTxt(R.pos[m.i + 1]) + '</span></div>' +
    m.why.map(t => '<div class="rvwhy">' + esc(t) + '</div>').join('') +
    (m.label !== 'best' && bestSan ? '<div class="rvwhy"><b style="color:#7fc25a">Best was ' + esc(bestSan) + '</b>' + (m.loss >= 1 ? ' <span style="color:var(--mute)">(you lost ' + Math.round(m.loss) + '% winning chances)</span>' : '') + '</div>' : '') +
    (lines ? '<button class="rvtog" onclick="' + h.toggle + '">' + (h.lines() ? '▾' : '▸') + ' Engine\'s top moves</button>' + (h.lines() ? lines : '') : '') + '</div>';
}
const RV_ONE = { go: n => 'goPly(' + n + ')', jump: d => 'rvJump(' + d + ')', next: d => rvNext(d), lines: () => rvLinesOpen, toggle: 'rvLinesOpen=!rvLinesOpen;rvRender()' };
function rvBody(R, p, h) { // a finished review; h: the click handlers for whoever is reading it
  const cnt = Object.keys(RV_LBL).map(k => [k, R.moves.filter(m => m.label === k).length]).filter(([, n]) => n);
  const keys = R.moves.filter(m => m.loss >= 5).sort((a, b) => b.loss - a.loss).slice(0, 3).sort((a, b) => a.i - b.i);
  return '<div class="rvsum"><div class="rvacc">' + (R.acc == null ? '–' : Math.round(R.acc)) + '<small>ACCURACY</small></div><div class="rvcounts">' +
    cnt.map(([k, n]) => '<span><b class="rvg" style="background:' + RV_LBL[k][2] + '">' + RV_LBL[k][1] + '</b>' + n + ' ' + RV_LBL[k][0].toLowerCase() + '</span>').join('') + '</div></div>' +
    rvCard(R, p, h) +
    '<div class="rvnav"><button class="btn-s" onclick="' + h.jump(-1) + '"' + (h.next(-1) == null ? ' disabled' : '') + '>‹ Previous mistake</button><button class="btn-s" onclick="' + h.jump(1) + '"' + (h.next(1) == null ? ' disabled' : '') + '>Next mistake ›</button></div>' +
    (keys.length ? '<div class="rvsub">Key moments</div><div class="rvkeys">' + keys.map(m => '<button class="btn-s' + (p === m.i + 1 ? ' on' : '') + '" onclick="' + h.go(m.i + 1) + '"><b class="rvg" style="background:' + RV_LBL[m.label][2] + '">' + RV_LBL[m.label][1] + '</b>' + rvNo(m.i) + ' ' + esc(m.san) + '<span>−' + Math.round(m.loss) + '%</span></button>').join('') + '</div>'
      : '<div class="rvwhy" style="color:#7fc25a">No mistakes this game — nicely played.</div>');
}
function rvRender() {
  const tb = $('tabRev'); if (!tb) return;
  if (dual()) return rvRenderOwn();
  document.documentElement.classList.remove('reviewing');
  const can = rvCan();
  if (!can) { if (RV) rvStop(); tb.style.display = 'none'; if (curTab === 'review' || (curTab === 'puzzles' && !pzMode)) tab('moves'); rvBoard(false); return; }
  tb.style.display = '';
  if (RV && RV.key !== rvKey()) rvStop();
  if (!RV) return rvStart(); // game just ended: analyse in the background right away (rvStart renders again)
  const ob = $('overReview'); if (ob) ob.innerHTML = '&#9733; Review my moves' + (RV.status === 'run' ? ' <span style="color:var(--mute);font-weight:500">· ' + Math.round(RV.done / RV.fens.length * 100) + '%</span>' : '');
  const R = RV, box = $('review'), st = box.scrollTop, p = cur();
  rvBoard(curTab === 'review' && R && R.status === 'done');
  if (curTab !== 'review') return;
  if (!R) box.innerHTML = '<div class="rvcard">Review your moves with the chess engine. It runs on this device.<button class="btn-g" style="margin-top:8px" onclick="rvStart()">Start review</button></div>';
  else if (R.status === 'error') box.innerHTML = demoCard() + '<div class="rvcard">The analysis engine could not start in this browser.<button class="btn-s" style="margin-top:8px" onclick="rvStart(true)">Try again</button></div>';
  else if (R.status === 'run') {
    const pc = Math.round(R.done / R.fens.length * 100);
    box.innerHTML = demoCard() + '<div class="rvcard"><div class="rvhead"><span>' + demoText('Analysing your moves…') + '</span><span class="ev">' + pc + '%</span></div><div class="rvprog"><i style="width:' + pc + '%"></i></div>' +
      '<div class="rvwhy" style="color:var(--mute)">Checking ' + R.fens.length + ' positions on this device.</div></div>';
  } else {
    box.innerHTML = demoCard() + demoText(rvBody(R, p, RV_ONE));
    box.scrollTop = st;
  }
}

/* ---------- same-screen game: a review for each player, under and on their own board ----------
 * The engine goes through the game once (RV.both); RV.side.w and RV.side.b hold the two graded reviews. */
let rvOpen = {}, rvLines2 = {}, rvWalk = {}; // per colour: panel open, engine lines unfolded, walk in progress {to, t}
const rvWho = c => c === 'w' ? 1 : 2, rvAt = c => V[c] === null ? S.moves.length : V[c];
function rvSplit(R) {
  R.side = {};
  for (const c of 'wb') {
    const r = Object.assign({}, R, { color: c, both: false, side: null }); rvGrade(r); R.side[c] = r;
  }
  R.status = 'done';
}
function rvOwnStop(c) { if (rvWalk[c]) clearTimeout(rvWalk[c].t); delete rvWalk[c]; }
function rvOwnToggle(c, on) { rvOpen[c] = on === undefined ? !rvOpen[c] : on; rvOwnStop(c); resGone[c] = true;
  if (tabletop() && rvOpen[c]) { const o = c === 'w' ? 'b' : 'w'; rvOwnStop(o); rvOpen[o] = false; resGone[o] = true; } // one board: one review at a time
  render(); }
function rvOwnGo(c, n) { rvOwnStop(c); goOwn(rvWho(c), n); }
function rvOwnNext(c, dir) {
  const p = rvWalk[c] ? rvWalk[c].to : rvAt(c), bad = RV.side[c].moves.filter(m => RV_BAD.includes(m.label)).map(m => m.i + 1);
  const t = dir > 0 ? bad.find(x => x > p) : bad.reverse().find(x => x < p); return t == null ? null : t;
}
function rvOwnJump(c, dir) { // walk there move by move, on this board only
  const to = rvOwnNext(c, dir); if (to == null) return; rvOwnStop(c);
  const w = rvWalk[c] = { to }, gap = Math.max(45, Math.min(130, 1300 / Math.max(1, Math.abs(to - rvAt(c))))); let at = rvAt(c);
  const step = () => {
    if (rvWalk[c] !== w) return;
    if (!RV || !dual() || rvAt(c) !== at || at === to) { rvOwnStop(c); if (S && S.fen) render(); return; } // arrived, or they moved on themselves
    at += to < at ? -1 : 1; goOwn(rvWho(c), at); w.t = setTimeout(step, gap);
  };
  step();
}
function rvRenderOwn() {
  $('tabRev').style.display = 'none'; if (curTab === 'review') tab('moves');
  const can = rvCan();
  if (!can) { if (RV) rvStop(); rvOpen = {}; rvLines2 = {}; rvOwnStop('w'); rvOwnStop('b'); }
  else { if (RV && RV.key !== rvKey()) rvStop(); if (!RV) return rvStart(); } // rvStart renders again
  document.documentElement.classList.toggle('reviewing', !!(rvOpen.w || rvOpen.b));
  for (const c of 'wb') {
    const n = rvWho(c), e = $('rv' + n), on = can && !!rvOpen[c], R = can && RV.side && RV.side[c], p = rvAt(c);
    e.style.display = on ? 'flex' : 'none';
    rvBoard(on && !!R, { R, p, flip: c === 'b', n }); if (!on) continue;
    const h = { go: k => 'rvOwnGo(\'' + c + '\',' + k + ')', jump: d => 'rvOwnJump(\'' + c + '\',' + d + ')', next: d => rvOwnNext(c, d), lines: () => rvLines2[c], toggle: 'rvLines2.' + c + '=!rvLines2.' + c + ';rvRender()' };
    const pc = Math.round(RV.done / RV.fens.length * 100);
    const html = '<div class="rvtop"><b>' + esc(nameOf(c)) + '\'s review</b><button class="btn-s" onclick="rvOwnToggle(\'' + c + '\',false)">Close</button></div><div class="rvbox">' + (R ? rvBody(R, p, h)
      : RV.status === 'error' ? '<div class="rvcard">The analysis engine could not start in this browser.<button class="btn-s" style="margin-top:8px" onclick="rvStart(true)">Try again</button></div>'
      : '<div class="rvcard"><div class="rvhead"><span>Analysing your moves…</span><span class="ev">' + pc + '%</span></div><div class="rvprog"><i style="width:' + pc + '%"></i></div></div>') + '</div>';
    if (e._h !== html) { const st = e.lastChild ? e.lastChild.scrollTop : 0; e.innerHTML = e._h = html; e.lastChild.scrollTop = st; }
  }
}
