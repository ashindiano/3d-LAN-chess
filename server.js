/* LAN 2-player chess server. Pure Node + chess.js (open source rules engine). */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Chess } = require('chess.js');
const QRCode = require('qrcode-terminal/vendor/QRCode');
// QR codes with as few squares as possible: capital letters pack tighter than small ones, and a web address may be
// written in capitals as long as nothing but the server name and a game code (capitals already) is in it.
const QR_SET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
function qrOf(text) {
  const q = new QRCode(-1, 1), T = text.toUpperCase(); // 1: error correction level L
  if (/^https?:\/\/[^/?#]+(\/[0-9A-F]*)?$/.test(text) && [...T].every(c => QR_SET.includes(c))) q.dataList.push({ mode: 2, getLength: () => T.length, write: b => {
    const v = [...T].map(c => QR_SET.indexOf(c));
    for (let i = 0; i < v.length; i += 2) i + 1 < v.length ? b.put(v[i] * 45 + v[i + 1], 11) : b.put(v[i], 6);
  } });
  else q.addData(text);
  q.make(); return q;
}
function qrSvg(text) { // with the white margin scanners need
  const q = qrOf(text), n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 4}v${n + 4}H0z"/><path d="${d}"/></svg>`;
}
function qrLines(text) { // for the terminal: light squares are drawn, two rows to a line
  const q = qrOf(text), n = q.getModuleCount(), light = (y, x) => y < 0 || x < 0 || y >= n || x >= n || !q.isDark(y, x), out = [];
  for (let y = -2; y < n + 2; y += 2) { let l = ''; for (let x = -2; x < n + 2; x++) { const a = light(y, x), b = y + 1 < n + 2 && light(y + 1, x); l += a ? b ? '█' : '▀' : b ? '▄' : ' '; } out.push(l); }
  return out;
}
// The address people should use, if it isn't this machine's own (a domain name behind a proxy, say). Optional.
const PUBLIC_URL = (u => { if (!u) return ''; try { return new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u).origin; } catch { console.log('PUBLIC_URL is not a web address, ignoring it: ' + u); return ''; } })((process.env.PUBLIC_URL || '').trim());
const PORT = process.env.PORT || 8765;
const rooms = new Map(); // code -> room
const PUB = path.join(__dirname, 'public');
const DB = process.env.DB || path.join(__dirname, 'rooms.json');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };

const ipOf = req => {
  const ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  // Behind a reverse proxy on the same machine (e.g. Synology), use the client IP it forwards.
  // Only trusted from loopback, so LAN clients hitting the port directly can't fake it.
  if (ip !== '127.0.0.1' && ip !== '::1') return ip;
  const fwd = req.headers['x-real-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd ? fwd.replace(/^::ffff:/, '') : ip;
};
// This machine's network addresses, the one other devices can most likely reach first:
// home/office ranges before others, and containers, virtual machines and VPNs last.
const lanIps = (nets = require('os').networkInterfaces()) => {
  const rank = ({ name, ip }) => (/^(docker|br-|veth|virbr|vmnet|vboxnet|bridge|utun|tun|tap|tailscale|wg|zt)/i.test(name) ? 10 : 0)
    + (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : /^169\.254\./.test(ip) ? 9 : 3);
  return Object.entries(nets).flatMap(([name, list]) => list.filter(i => i.family === 'IPv4' && !i.internal).map(i => ({ name, ip: i.address })))
    .sort((a, b) => rank(a) - rank(b)).map(x => x.ip);
};
const code = () => { let c; do { c = crypto.randomBytes(3).toString('hex').toUpperCase(); } while (rooms.has(c)); return c; };

const TCS = { '1+0': [1, 0], '3+0': [3, 0], '3+2': [3, 2], '5+0': [5, 0], '10+0': [10, 0], '15+10': [15, 10] }; // minutes + increment seconds
const tcOf = k => TCS[k] ? { key: k, base: TCS[k][0] * 60000, inc: TCS[k][1] * 1000 } : null;
const freshClock = r => r.tc ? { w: r.tc.base, b: r.tc.base } : { w: 0, b: 0 };
const K = c => c === 'w' ? 'white' : 'black', other = c => c === 'w' ? 'b' : 'w';
const seatObj = (r, c) => r[K(c)];
const full = r => !!(r.white && r.black);
const seatByIp = (r, ip) => r.white && r.white.ip === ip ? 'w' : r.black && r.black.ip === ip ? 'b' : null;
const hostOf = r => r.host || 'w';
const newSeat = (name, ip, c) => ({ name: name || (c === 'w' ? 'White' : 'Black'), ip, token: crypto.randomBytes(16).toString('hex') });
function newRoom(name, ip, tc, pick) { // creator's colour: 'w', 'b' or random
  const c = pick === 'w' || pick === 'b' ? pick : (crypto.randomInt(2) ? 'w' : 'b');
  const r = { code: code(), white: null, black: null, host: c, game: new Chess(), lastMove: null, captured: { w: [], b: [] }, chat: [], events: [], end: null, drawOffer: null, tc: tcOf(tc), turnStart: null };
  r[K(c)] = newSeat(name, ip, c); r.clock = freshClock(r); rooms.set(r.code, r); return r;
}
/* Single player: the computer takes the other seat (no IP, token never handed out). Its moves are worked out by the
 * engine in the player's browser and posted with cpu:true, so clocks, resume and spectating work as in any game. */
function seatCpu(r, level, start) {
  r.cpu = level; r[K(other(r.host))] = newSeat('Computer (level ' + level + ')', null, other(r.host));
  r.start = Array.isArray(start) ? start.slice(0, 60).map(String) : []; // opening moves to begin from (opening trainer)
  resetGame(r);
}
/* Same device: two people share one browser. The creator's token moves whichever side is to play, so the second
 * seat has no IP and its token is never handed out. */
function seatLocal(r, name) { r.local = true; r[K(other(r.host))] = newSeat(name || 'Player 2', null, other(r.host)); resetGame(r); }
const sideFrom = (r, b) => b.side === 'w' || b.side === 'b' ? b.side : r.game.turn(); // same device: which player pressed the button
function playStart(r) { // stops at the first illegal move
  for (const san of r.start || []) {
    const mv = r.game.move(san); if (!mv) break;
    r.lastMove = { from: mv.from, to: mv.to }; if (mv.captured) r.captured[mv.color].push(mv.captured);
  }
}
// persist rooms so a server restart doesn't lose games
function persist() {
  const data = [...rooms.values()].map(({ events, game, ...r }) => ({ ...r, pgn: game.pgn() }));
  try { fs.writeFileSync(DB, JSON.stringify(data)); } catch { }
}
try {
  for (const d of JSON.parse(fs.readFileSync(DB, 'utf8'))) {
    const g = new Chess(); if (d.pgn) g.load_pgn(d.pgn);
    delete d.pgn; rooms.set(d.code, { clock: { w: 0, b: 0 }, turnStart: null, ...d, openSince: null, awaySince: null, emptySince: null, game: g, events: [] }); // timers restart, so players can reconnect
  }
} catch { }
function seatOf(r, token) {
  if (r.white && r.white.token === token) return 'w';
  if (r.black && r.black.token === token) return 'b';
  return null;
}
function status(r) {
  const g = r.game;
  if (r.end) return r.end;
  if (g.in_checkmate()) return (g.turn() === 'w' ? 'Black' : 'White') + ' wins by checkmate';
  if (g.in_stalemate()) return 'Draw — stalemate';
  if (g.insufficient_material()) return 'Draw — insufficient material';
  if (g.in_threefold_repetition()) return 'Draw — threefold repetition';
  if (g.in_draw()) return 'Draw — 50-move rule';
  return g.in_check() ? (g.turn() === 'w' ? 'White' : 'Black') + ' to move — check!' : (g.turn() === 'w' ? 'White' : 'Black') + ' to move';
}
function state(r, you) {
  return JSON.stringify({ code: r.code, you: you || null, host: hostOf(r), fen: r.game.fen(), turn: r.game.turn(), moves: r.game.history(),
    lastMove: r.lastMove, captured: r.captured, status: status(r), over: isOver(r), drawOffer: r.drawOffer, rematchOffer: r.rematchOffer || null, pgn: r.game.pgn(),
    cpu: r.cpu || null, local: !!r.local, tc: r.tc || null, clock: r.clock || { w: 0, b: 0 }, running: r.turnStart ? Date.now() - r.turnStart : null,
    online: { w: isOnline(r, 'w'), b: isOnline(r, 'b'), watchers: r.events.filter(e => !e._seat).length },
    players: { white: r.white && r.white.name, black: r.black && r.black.name }, chat: r.chat.slice(-50) });
}
const isOnline = (r, c) => (!!r.cpu && c !== hostOf(r)) || r.events.some(e => r.local ? e._seat : e._seat === c);
const hasPlayer = r => r.events.some(e => e._seat); // a person who plays here is connected
// what the lobby shows: games waiting for an opponent, and unfinished games someone is still playing
const isListed = r => !full(r) || !isOver(r) && (hasPlayer(r) || !r.emptySince || Date.now() - r.emptySince < AWAY_GRACE);
const isOver = r => r.game.game_over() || !!r.end;
function tick(r, stop) { // charge elapsed time to the side to move; optionally stop the clock
  if (!r.clock) r.clock = { w: 0, b: 0 };
  if (r.turnStart) charge(r, r.game.turn(), Date.now() - r.turnStart);
  r.turnStart = stop ? null : Date.now();
}
function charge(r, side, ms) { if (r.tc) r.clock[side] = Math.max(0, r.clock[side] - ms); else r.clock[side] += ms; }
function onlyMinor(r, side) { // side cannot possibly mate: bare king, or king + single minor piece
  const p = r.game.board().flat().filter(x => x && x.color === side && x.type !== 'k');
  return !p.length || (p.length === 1 && 'nb'.includes(p[0].type));
}
setInterval(() => { // flag fall: a timed clock reaching zero ends the game
  for (const r of rooms.values()) {
    if (!r.tc || !r.turnStart || isOver(r)) continue;
    const t = r.game.turn();
    if (r.clock[t] - (Date.now() - r.turnStart) > 0) continue;
    r.clock[t] = 0; r.turnStart = null; r.drawOffer = null;
    const o = t === 'w' ? 'b' : 'w';
    r.end = onlyMinor(r, o) ? 'Draw — timeout vs insufficient material' : (o === 'w' ? 'White' : 'Black') + ' wins on time';
    broadcast(r);
  }
}, 200);
// abandoned lobby games: nobody joined for 2 minutes and the creator is gone -> remove
const OPEN_TTL = +process.env.OPEN_TTL || 120000, AWAY_GRACE = +process.env.AWAY_GRACE || 10000; // the grace lets a creator reload the page
setInterval(() => {
  const now = Date.now(); let gone = false;
  for (const r of [...rooms.values()]) {
    r.openSince = full(r) ? null : r.openSince || now;
    r.awaySince = isOnline(r, hostOf(r)) ? null : r.awaySince || now;
    r.emptySince = hasPlayer(r) ? null : r.emptySince || now;
    if (r.openSince && r.awaySince && now - r.openSince >= OPEN_TTL && now - r.awaySince >= Math.min(AWAY_GRACE, OPEN_TTL)) { closeRoom(r, 'The game was closed: its creator left'); gone = true; }
  }
  if (gone) persist();
}, 1000);
function broadcast(r) { persist(); for (const res of r.events) res.write(`data: ${state(r, res._seat)}\n\n`); }

function resetGame(r) { r.game = new Chess(); r.lastMove = null; r.captured = { w: [], b: [] }; r.end = null; r.drawOffer = null; r.rematchOffer = null; playStart(r); r.clock = freshClock(r); r.turnStart = full(r) && !r.tc ? Date.now() : null; }
function freeSeat(r, c) { r[K(c)] = null; resetGame(r); } // guest seat opens -> room is a fresh game for the next joiner
function closeRoom(r, reason) { for (const ev of r.events) { ev.write(`event: closed\ndata: ${JSON.stringify({ reason: reason || '' })}\n\n`); ev.end(); } r.events = []; rooms.delete(r.code); }
function leaveSeat(r, s) { // leaving a started, unfinished game forfeits it (abandonment)
  const live = full(r) && !isOver(r) && r.game.history().length > 0;
  if (live) { tick(r, true); r.drawOffer = null; r.end = (s === 'w' ? 'Black' : 'White') + ' wins by abandonment'; }
  if (s === hostOf(r)) return closeRoom(r, r.cpu || r.local ? '' : live ? seatObj(r, s).name + ' left the game — you win by abandonment' : 'The host closed the game');
  if (live) r[K(s)] = null; else freeSeat(r, s); // keep the result on the board for the host; next joiner gets a fresh game
  broadcast(r);
}
function vacate(ip, keep) { // one seat per IP: entering a room frees this IP's seats elsewhere
  for (const r of [...rooms.values()]) {
    if (r === keep) continue;
    const c = seatByIp(r, ip); if (!c) continue;
    leaveSeat(r, c);
  }
}
function send(res, obj, st = 200) { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }
function body(req) { return new Promise(ok => { let d = ''; req.on('data', c => { if (d.length < 1e4) d += c; }); req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch { ok({}); } }); }); }

/* chess.com's official public API, for "Analyse a game". Asked from here because it turns some browsers away. It has no
 * lookup by game, so the page asks for the list of months, then month by month for one game's id. */
const CHESSCOM = process.env.CHESSCOM_API || 'https://api.chess.com';
async function chesscom(q) { // -> [status, answer]
  const user = (q.get('user') || '').toLowerCase(), month = q.get('month'), id = (q.get('id') || '').toLowerCase();
  if (!/^[\w-]{1,40}$/.test(user) || month && !/^\d{4}\/\d\d$/.test(month)) return [400, { error: 'chess.com has no player with that username.' }];
  try {
    const r = await fetch(`${CHESSCOM}/pub/player/${user}/games/${month || 'archives'}`, { headers: { 'User-Agent': 'lan-chess-review/1.0' }, signal: AbortSignal.timeout(20000) });
    if (r.status === 404) return [404, { error: 'chess.com has no player with that username.' }];
    if (!r.ok) return [502, { error: 'chess.com isn\'t answering right now. Paste the game\'s PGN instead.' }];
    const d = await r.json();
    if (!month) return [200, { months: (d.archives || []).map(u => u.split('/').slice(-2).join('/')).reverse() }]; // newest first
    const g = (d.games || []).find(g => String(g.uuid).toLowerCase() === id || String(g.url).toLowerCase().split('/').pop() === id);
    return [200, { game: g ? { rules: g.rules, pgn: g.pgn } : null }];
  } catch { return [502, { error: 'Could not reach chess.com. Paste the game\'s PGN instead.' }]; }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); const p = url.pathname;
  if (req.method === 'GET' && !p.startsWith('/api') && p !== '/events') {
    let f; try { f = path.join(PUB, p === '/' || /^\/[0-9A-F]{6}$/i.test(p) ? 'index.html' /* /ABC123 is an invite link */ : decodeURIComponent(p)); } catch { f = ''; }
    if (f.startsWith(PUB + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile()) {
      // the analysis engine and puzzle set are large and rarely change: let browsers keep them for a day
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': p.startsWith('/engine/') || p.startsWith('/puzzles/') ? 'public, max-age=86400' : 'no-store' });
      return fs.createReadStream(f).pipe(res);
    }
    res.writeHead(404); return res.end('not found');
  }
  const ip = ipOf(req);
  if (p === '/events') { // SSE stream (players + spectators)
    const r = rooms.get(url.searchParams.get('code'));
    if (!r) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res._seat = seatOf(r, url.searchParams.get('token'));
    r.events.push(res); broadcast(r);
    const ka = setInterval(() => res.write(':\n\n'), 25000); // keep-alive for mobile/proxies
    req.on('close', () => { clearInterval(ka); r.events = r.events.filter(e => e !== res); broadcast(r); });
    return;
  }
  const b = await body(req);
  if (p === '/api/info') { // LAN addresses, so invite links work even when the host opened localhost
    return send(res, { ips: lanIps(), port: PORT, publicUrl: PUBLIC_URL });
  }
  if (p === '/api/qr' && req.method === 'GET') {
    const u = url.searchParams.get('u') || '';
    if (!/^https?:\/\/[\x21-\x7e]{1,200}$/.test(u)) return send(res, { error: 'Bad link' }, 400);
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' }); return res.end(qrSvg(u));
  }
  if (p === '/api/chesscom' && req.method === 'GET') { const [st, o] = await chesscom(url.searchParams); return send(res, o, st); }
  if (p === '/api/rooms' && req.method === 'GET') { // lobby room list; ?code= looks one game up, listed or not (invite links)
    const one = url.searchParams.get('code');
    return send(res, [...rooms.values()].filter(r => one ? r.code === one : isListed(r)).map(r => ({ code: r.code, host: (seatObj(r, hostOf(r)) || {}).name, white: r.white && r.white.name, black: r.black && r.black.name,
      status: full(r) ? 'playing' : 'open', tc: r.tc ? r.tc.key : null, local: !!r.local })));
  }
  if (p === '/api/create') { // create room; creator IP-locked to the chosen (or random) colour
    vacate(ip); const r = newRoom((b.name || '').slice(0, 20), ip, b.tc, b.color);
    const lv = Math.floor(+b.cpu); if (lv >= 1 && lv <= 8) seatCpu(r, lv, b.moves);
    else if (b.local) seatLocal(r, String(b.name2 || '').trim().slice(0, 20));
    persist();
    return send(res, { code: r.code, token: seatObj(r, r.host).token, color: r.host });
  }
  if (p === '/api/join') { // join by room code; seats locked per IP
    const r = rooms.get((b.code || '').toUpperCase());
    if (!r) return send(res, { error: 'Game not found' }, 404);
    if (r.local) return send(res, { error: 'Game is full' }, 409); // both players are at one screen: everyone else only watches, even from the same address
    const mine = seatByIp(r, ip);
    if (mine) return send(res, { code: r.code, token: seatObj(r, mine).token, color: mine });
    if (full(r)) return send(res, { error: 'Game is full' }, 409);
    vacate(ip, r);
    const c = r.white ? 'b' : 'w'; r[K(c)] = newSeat((b.name || '').slice(0, 20), ip, c);
    if (isOver(r) || r.game.history().length) resetGame(r); else if (!r.tc) r.turnStart = Date.now(); // new opponent = new game
    broadcast(r);
    return send(res, { code: r.code, token: seatObj(r, c).token, color: c });
  }
  if (p === '/api/resume') { // reload: same token + same IP resumes same room/seat
    if (!b.token) { // no saved token (cleared storage / new tab): find this IP's seat
      for (const r of [...rooms.values()].reverse()) {
        const c = !r.local && seatByIp(r, ip); if (c) return send(res, { code: r.code, token: seatObj(r, c).token, color: c });
      }
      return send(res, { error: 'No game for this IP' }, 404);
    }
    const r = rooms.get((b.code || '').toUpperCase());
    if (!r) return send(res, { error: 'Game gone' }, 404);
    const s = seatOf(r, b.token);
    if (!s) return send(res, { error: 'Bad token' }, 403);
    const seat = seatObj(r, s);
    if (seat.ip !== ip) return send(res, { error: 'Game locked to another player IP' }, 403);
    return send(res, { code: r.code, token: b.token, color: s });
  }
  const r = rooms.get((b.code || '').toUpperCase());
  if (!r) return send(res, { error: 'Game not found' }, 404);
  if (p === '/api/move') {
    let s = seatOf(r, b.token);
    if (!s) return send(res, { error: 'Spectators cannot move' }, 403);
    if (b.cpu) { // the player's browser delivers the computer's move; ply guards against a late or duplicate one
      if (!r.cpu || b.ply !== r.game.history().length) return send(res, { error: 'Out of date' }, 409);
      s = other(s);
    } else if (r.local) s = r.game.turn(); // one browser plays both sides
    if (!full(r)) return send(res, { error: 'Wait for an opponent' }, 409);
    if (isOver(r)) return send(res, { error: 'Game over' }, 409);
    if (r.game.turn() !== s) return send(res, { error: 'Not your turn' }, 409);
    let mv; const t0 = r.turnStart;
    try { mv = r.game.move({ from: b.from, to: b.to, promotion: 'qrbn'.includes(b.promotion) && b.promotion ? b.promotion : 'q' }); } catch { }
    if (!mv) return send(res, { error: 'Illegal move' }, 400);
    if (t0) charge(r, s, Date.now() - t0);
    if (r.tc && t0) r.clock[s] += r.tc.inc; // increment (Fischer)
    // timed games: clocks start after each side's first move (as on chess.com)
    r.turnStart = isOver(r) || (r.tc && r.game.history().length < 2) ? null : Date.now();
    r.lastMove = { from: mv.from, to: mv.to }; r.drawOffer = null;
    if (mv.captured) r.captured[s].push(mv.captured);
    broadcast(r);
    return send(res, { ok: true });
  }
  if (p === '/api/resign') {
    let s = seatOf(r, b.token); if (!s) return send(res, { error: 'Forbidden' }, 403);
    if (isOver(r)) return send(res, { error: 'Game over' }, 409);
    if (r.local) s = sideFrom(r, b); // same screen: each player has their own buttons
    tick(r, true); r.end = (s === 'w' ? 'Black' : 'White') + ' wins by resignation'; broadcast(r); return send(res, { ok: true });
  }
  if (p === '/api/draw') { // offer / accept / decline a draw
    let s = seatOf(r, b.token); if (!s || !full(r) || isOver(r)) return send(res, { error: 'Not allowed' }, 403);
    if (b.cpu && r.cpu) s = other(s); // the computer's answer
    if (r.local) s = sideFrom(r, b);
    if (b.action === 'offer' && !r.drawOffer) r.drawOffer = s;
    else if (b.action === 'accept' && r.drawOffer && r.drawOffer !== s) { tick(r, true); r.end = 'Draw by agreement'; r.drawOffer = null; }
    else if (b.action === 'decline' && r.drawOffer && r.drawOffer !== s) r.drawOffer = null;
    broadcast(r); return send(res, { ok: true });
  }
  if (p === '/api/rematch') { // only seated players, only after the game ended
    let s = seatOf(r, b.token); if (!s) return send(res, { error: 'Forbidden' }, 403);
    if (!isOver(r)) return send(res, { error: 'Game still in progress' }, 409);
    if (r.local) s = sideFrom(r, b); // same screen: one player asks, the other accepts
    if (!full(r)) return send(res, { error: 'Your opponent has left' }, 409);
    // rematch needs both players: first call offers, the opponent's call accepts; decline withdraws
    if (b.action === 'decline') r.rematchOffer = null;
    else if (r.cpu && r.start && r.start.length) resetGame(r); // opening practice: same position, same side
    else if (r.cpu || r.rematchOffer && r.rematchOffer !== s) { // accepted: swap colours, as on chess.com
      [r.white, r.black] = [r.black, r.white]; r.host = other(hostOf(r));
      for (const e of r.events) if (e._seat) e._seat = other(e._seat);
      resetGame(r);
    }
    else r.rematchOffer = s;
    broadcast(r); return send(res, { ok: true, started: !isOver(r) });
  }
  if (p === '/api/leave' || p === '/api/close') { // leave seat / close room entirely
    const s = seatOf(r, b.token);
    if (!s) return send(res, { error: 'Not seated' }, 403);
    if (p === '/api/close' && s !== hostOf(r)) return send(res, { error: 'Only the host can close the game' }, 403);
    leaveSeat(r, s); persist(); // guest frees the seat; host leaving closes the room
    return send(res, { ok: true });
  }
  if (p === '/api/chat') {
    const s = seatOf(r, b.token);
    r.chat.push({ seat: s, who: s ? seatObj(r, s).name : (String(b.name || '').slice(0, 20) || 'Spectator'), text: String(b.text || '').slice(0, 200) });
    broadcast(r); return send(res, { ok: true });
  }
  send(res, { error: 'unknown' }, 404);
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Chess server on http://localhost:${PORT} (LAN-ready)`);
  const lan = lanIps().map(ip => `http://${ip}:${PORT}/`), urls = PUBLIC_URL ? [PUBLIC_URL + '/', ...lan] : lan;
  if (!urls.length) return console.log('No network found: only this computer can play for now.');
  const tty = process.stdout.isTTY; // fixed colours, so it also scans in a light-themed terminal; plain text in log files
  console.log('\nScan to play' + (PUBLIC_URL ? '' : ' (same Wi-Fi or network)') + ':\n\n' + qrLines(urls[0]).map(l => '  ' + (tty ? '\x1b[97;40m' + l + '\x1b[0m' : l)).join('\n') + '\n\n  ' + urls[0]);
  if (urls.length > 1) console.log((PUBLIC_URL ? '  On this network: ' : '  If that one does not open, try: ') + urls.slice(1).join('  '));
  console.log('');
});