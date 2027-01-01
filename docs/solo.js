/* Playing the computer on the analyse page, where there is no server: this does the server's part of the work for that one game, here in the browser.
 * It answers the same requests and sends the same states as server.js, so the rest of the page can't tell the difference. Keep the two in step.
 * The game is saved on this device, so it is still there after a reload. */
const SOLO_KEY = 'lanChessSolo', SOLO_TC = { '1+0': [1, 0], '3+0': [3, 0], '3+2': [3, 2], '5+0': [5, 0], '10+0': [10, 0], '15+10': [15, 10] }; // minutes + increment seconds
let soloR = null, soloEs = null;
const soloOther = c => c === 'w' ? 'b' : 'w', soloSide = c => c === 'w' ? 'White' : 'Black', soloOver = r => !!r.end || r.game.game_over();

function soloSave() {
  try { if (!soloR) return localStorage.removeItem(SOLO_KEY); const { game, ...r } = soloR; localStorage.setItem(SOLO_KEY, JSON.stringify({ ...r, moves: game.history() })); } catch { } // storage full or blocked: play on without it
}
function soloLoad() {
  try {
    const { moves, ...d } = JSON.parse(localStorage.getItem(SOLO_KEY)), game = new Chess(); for (const m of moves) if (!game.move(m)) return null;
    return { ...d, game, turnStart: d.turnStart ? Date.now() : null }; // the clock waits while the page is closed
  } catch { return null; }
}
function soloReset(r) {
  r.game = new Chess(); r.lastMove = null; r.captured = { w: [], b: [] }; r.end = null; r.drawOffer = null;
  r.clock = r.tc ? { w: r.tc.base, b: r.tc.base } : { w: 0, b: 0 }; r.turnStart = r.tc ? null : Date.now();
}
function soloCharge(r) { // the time used so far goes to the side to move
  if (!r.turnStart) return; const t = r.game.turn(), ms = Date.now() - r.turnStart;
  r.clock[t] = r.tc ? Math.max(0, r.clock[t] - ms) : r.clock[t] + ms; r.turnStart = Date.now();
}
function soloStatus(r) {
  const g = r.game, t = soloSide(g.turn()); if (r.end) return r.end;
  if (g.in_checkmate()) return soloSide(soloOther(g.turn())) + ' wins by checkmate';
  if (g.in_stalemate()) return 'Draw — stalemate';
  if (g.insufficient_material()) return 'Draw — insufficient material';
  if (g.in_threefold_repetition()) return 'Draw — threefold repetition';
  if (g.in_draw()) return 'Draw — 50-move rule';
  return t + ' to move' + (g.in_check() ? ' — check!' : '');
}
function soloState(r) {
  const cpu = 'Computer (level ' + r.cpu + ')';
  return { code: r.code, you: r.you, host: r.you, fen: r.game.fen(), turn: r.game.turn(), moves: r.game.history(), lastMove: r.lastMove, captured: r.captured, status: soloStatus(r), over: soloOver(r),
    drawOffer: r.drawOffer, rematchOffer: null, pgn: r.game.pgn(), cpu: r.cpu, local: false, tc: r.tc, clock: r.clock, running: r.turnStart ? Date.now() - r.turnStart : null,
    online: { w: true, b: true, watchers: 0 }, players: { white: r.you === 'w' ? r.name : cpu, black: r.you === 'b' ? r.name : cpu }, chat: [] };
}
function soloSend() { soloSave(); const e = soloEs, d = soloR && JSON.stringify(soloState(soloR)); if (d) Promise.resolve().then(() => { if (e && e === soloEs && e.onmessage) e.onmessage({ data: d }); }); }
class SoloEvents { // stands in for EventSource
  constructor() { this.onmessage = null; this.h = {}; soloEs = this; soloSend(); }
  addEventListener(n, f) { this.h[n] = f; }
  close() { if (soloEs === this) soloEs = null; }
}

async function soloPost(url, b) { // stands in for the server's answers
  const act = url.split('/').pop();
  if (act === 'create') {
    const you = b.color === 'w' || b.color === 'b' ? b.color : Math.random() < .5 ? 'w' : 'b', t = SOLO_TC[b.tc];
    soloR = { code: 'SOLO' + Date.now(), you, name: String(b.name).slice(0, 20), cpu: b.cpu, tc: t ? { key: b.tc, base: t[0] * 60000, inc: t[1] * 1000 } : null }; soloReset(soloR); soloSave();
    return { code: soloR.code, token: 'solo', color: you };
  }
  if (act === 'resume') { soloR = soloR || soloLoad(); return soloR && b.code === soloR.code ? { code: soloR.code, token: 'solo', color: soloR.you } : { error: 'No game' }; }
  const r = soloR; if (!r || b.code !== r.code) return { error: 'Game not found' };
  const s = b.cpu ? soloOther(r.you) : r.you, over = soloOver(r);
  if (act === 'move') {
    if (b.cpu && b.ply !== r.game.history().length) return { error: 'Out of date' };
    if (over) return { error: 'Game over' };
    if (r.game.turn() !== s) return { error: 'Not your turn' };
    const timed = !!r.turnStart; soloCharge(r);
    const m = r.game.move({ from: b.from, to: b.to, promotion: b.promotion || 'q' }); if (!m) return { error: 'Illegal move' };
    if (r.tc && timed) r.clock[s] += r.tc.inc;
    r.turnStart = soloOver(r) || r.tc && r.game.history().length < 2 ? null : Date.now(); // timed games: clocks start after each side's first move
    r.lastMove = { from: m.from, to: m.to }; r.drawOffer = null; if (m.captured) r.captured[s].push(m.captured);
  } else if (act === 'resign') {
    if (over) return { error: 'Game over' }; soloCharge(r); r.turnStart = null; r.drawOffer = null; r.end = soloSide(soloOther(s)) + ' wins by resignation';
  } else if (act === 'draw') {
    if (over) return { error: 'Not allowed' };
    if (b.action === 'offer') r.drawOffer = r.drawOffer || s;
    else if (r.drawOffer && r.drawOffer !== s) { r.drawOffer = null; if (b.action === 'accept') { soloCharge(r); r.turnStart = null; r.end = 'Draw by agreement'; } }
  } else if (act === 'rematch') {
    if (!over) return { error: 'Game still in progress' }; r.you = soloOther(r.you); soloReset(r); // swap colours, as on chess.com
  } else if (act === 'leave' || act === 'close') { soloR = null; soloSave(); $('lobby').classList.remove('play'); return { ok: true }; }
  else return { error: 'unknown' };
  soloSend(); return { ok: true, started: act === 'rematch' };
}
setInterval(() => { // a clock that reaches zero ends the game
  const r = soloR; if (!r || !r.tc || !r.turnStart || soloOver(r)) return;
  const t = r.game.turn(), o = soloOther(t); if (r.clock[t] > Date.now() - r.turnStart) return;
  const left = r.game.board().flat().filter(x => x && x.color === o && x.type !== 'k'); // can the other side still mate?
  r.clock[t] = 0; r.turnStart = null; r.drawOffer = null;
  r.end = !left.length || left.length === 1 && 'nb'.includes(left[0].type) ? 'Draw — timeout vs insufficient material' : soloSide(o) + ' wins on time'; soloSend();
}, 200);
addEventListener('pagehide', () => { if (soloR && !soloOver(soloR)) { soloCharge(soloR); soloSave(); } }); // keeps the clocks right over a reload

/* ---------- the start page: "Play the computer" opens the same choices as on your own server ---------- */
function soloMenu(on) { $('lobby').classList.toggle('play', on); $('err').textContent = ''; const e = on ? $('mainBtn') : $('cpuBtn'); if (e) e.focus({ preventScroll: true }); }
function soloLobby() { vsMode = 'cpu'; renderVs(); $('cpuBtn').innerHTML = '<b>' + ICO.cpu + 'Play the computer</b><span>Eight levels, right here</span>'; }
