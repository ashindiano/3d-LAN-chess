/* Analyse a game played somewhere else: paste a chess.com link or a PGN, then the normal review opens on it.
 * chess.com has no public "game by link" lookup, so a link is searched for in the player's monthly archives
 * (official public API, asked by our server, or directly by the analyse-only site, which has none). A PGN needs no internet at all.
 * Uses the page's globals (S, me, tab, render, toLobby, ...); the review itself is review.js. */
const AN_USER = 'lanChessComUser', AN_MONTHS = 24;
let anSeq = 0, anGame = null; // anSeq: a newer search, or closing the window, makes older ones give up

/* ---------- reading what was pasted ---------- */
const AN_LINK = /(?:https?:\/\/)?(?:[\w-]+\.)*chess\.com\/\S*?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d{6,})[^\s"'<>()[\]{}]*/i;
const anPgn = t => /^\s*\[\w+\s+"/m.test(t) || /(^|\s)1\.\s*[a-hNO]/.test(t); // a PGN may mention its own link
function anLink(t) { // the game's id in a chess.com link: a number, or a long id with dashes
  const m = !anPgn(t) && AN_LINK.exec(t); return m ? m[1].toLowerCase() : null;
}
const anClean = t => anLink(t) ? AN_LINK.exec(t)[0].replace(/[.,;:!?]+$/, '') : t; // "Check out this game: <link>" -> just the link
function anParse(pgn) { // -> { moves, tags } or { error }
  const tags = {}; let t = String(pgn).replace(/\r/g, '').replace(/^\s*\[(\w+)\s+"(.*?)"\]\s*$/gm, (_, k, v) => { tags[k] = v; return ''; });
  if (tags.Variant && !/^(standard|chess)$/i.test(tags.Variant)) return { error: 'Only standard chess can be analysed, not ' + tags.Variant + '.' };
  if (tags.FEN && tags.FEN.split(' ')[0] !== new Chess().fen().split(' ')[0]) return { error: 'Only games from the normal starting position can be analysed.' };
  t = t.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  for (let p; p !== t;) { p = t; t = t.replace(/\([^()]*\)/g, ' '); } // side lines, innermost first
  const g = new Chess(), moves = [];
  for (const w of t.replace(/\$\d+/g, ' ').replace(/\d+\s*\.+/g, ' ').split(/\s+/)) {
    if (!w || /^[!?]+$/.test(w)) continue;
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(w)) { if (!tags.Result) tags.Result = w; break; } // only the first game
    const m = g.move(w.replace(/0-0-0/, 'O-O-O').replace(/0-0/, 'O-O').replace(/[!?]+$/, ''), { sloppy: true });
    if (!m) return { error: moves.length ? 'Move ' + rvNo(moves.length) + ' "' + w.slice(0, 12) + '" doesn\'t fit the game. Check that the whole PGN was copied.' : 'That isn\'t a chess.com game link or a PGN.' };
    moves.push(m.san);
  }
  return moves.length ? { moves, tags } : { error: 'There are no moves in that game.' };
}

/* ---------- finding a linked game ---------- */
async function anDirect({ user, month, id }) { // no server: the same lookup as chesscom() in server.js, from this browser
  if (!/^[\w-]{1,40}$/.test(user)) throw new Error('chess.com has no player with that username.');
  let r, d; try { r = await fetch('https://api.chess.com/pub/player/' + user.toLowerCase() + '/games/' + (month || 'archives')); if (r.ok) d = await r.json(); }
  catch { throw new Error('Could not reach chess.com. Paste the game\'s PGN instead.'); }
  if (r.status === 404) throw new Error('chess.com has no player with that username.');
  if (!r.ok) throw new Error('chess.com isn\'t answering right now. Paste the game\'s PGN instead.');
  if (!month) return { months: (d.archives || []).map(u => u.split('/').slice(-2).join('/')).reverse() }; // newest first
  return { game: (d.games || []).find(g => String(g.uuid).toLowerCase() === id || String(g.url).toLowerCase().split('/').pop() === id) || null };
}
async function anGet(q) { // our own server asks chess.com
  if (ONLY) return anDirect(q);
  let d; try { d = await (await fetch('/api/chesscom?' + new URLSearchParams(q))).json(); } catch { throw new Error('Could not reach the server. Try again.'); }
  if (d.error) throw new Error(d.error);
  return d;
}
async function anFind(id, user, say, live) { // newest month first; null if this search was given up
  for (const month of (await anGet({ user })).months.slice(0, AN_MONTHS)) {
    if (!live()) return null;
    say('Looking through ' + month.split('/').reverse().join('/') + '…');
    const { game } = await anGet({ user, month, id });
    if (!game) continue;
    if (game.rules !== 'chess' || !game.pgn) throw new Error('Only standard chess can be analysed, and this game is a variant.');
    return game.pgn;
  }
  throw new Error('That game isn\'t in ' + user + '\'s recent games. New games can take a few hours to appear; pasting the PGN always works.');
}

/* ---------- the window on the main screen ---------- */
function anLobby() { $('anBtn').innerHTML = '<b><svg class="ico" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>Analyse a game</b><span>Paste a chess.com link or PGN</span>'; }
function anHow(os) { // the copying steps for one kind of phone
  for (const e of $('anHow').querySelectorAll('[data-os]')) { const on = e.dataset.os === os; if (e.tagName === 'OL') e.style.display = on ? '' : 'none'; else { e.classList.toggle('on', on); e.setAttribute('aria-pressed', on); } }
}
function anOpen() {
  anHow(/Android/i.test(navigator.userAgent) ? 'android' : 'ios');
  anGame = null; $('anText').value = ''; $('anUser').value = localStorage.getItem(AN_USER) || ''; anShow(); anSay('');
  $('analyse').style.display = 'flex'; $('anText').focus();
}
const anSent = new URLSearchParams(location.search).get('analyse'); // /?analyse=<link>: how a phone's share menu (an Apple Shortcut) hands a game over
function anShared() { // once we know whether a game is being resumed
  if (!anSent) return;
  if (S) return toast('Finish or leave this game first, then share the link again', null, 5000);
  history.replaceState(null, '', location.pathname); anOpen(); $('anText').value = anClean(anSent); anShow();
  if ($('anUser').value || !anLink(anSent)) anRun(); else anSay('Add your chess.com username. It is remembered for next time.');
}
function anClose() { anSeq++; $('analyse').style.display = 'none'; }
function anSay(t, bad) { const e = $('anMsg'); e.textContent = t; e.style.color = bad ? '' : 'var(--mute)'; }
function anShow() { // the username is only needed for a link; the side is only asked when it isn't clear
  $('anUserRow').style.display = anLink($('anText').value) ? '' : 'none';
  $('anForm').style.display = anGame ? 'none' : ''; $('anSide').style.display = anGame ? '' : 'none';
  if (anGame) for (const [c, k] of [['w', 'White'], ['b', 'Black']]) $('anSide' + c).textContent = k + (anGame.tags[k] ? ': ' + anGame.tags[k] : '');
}
function anEdit(e) {
  if (e && /^insertFrom(Paste|Drop)/.test(e.inputType)) $('anText').value = anClean($('anText').value);
  anSeq++; $('anGo').disabled = false; anSay(''); anShow(); }
async function anRun() {
  const text = $('anText').value.trim(), id = anLink(text), user = $('anUser').value.trim().replace(/^@/, ''), n = ++anSeq, live = () => n === anSeq;
  if (!text) return anSay('Paste a game link or a PGN first.', true);
  if (id && !user) { anSay('Add your chess.com username, so the game can be found.', true); return $('anUser').focus(); }
  $('anGo').disabled = true;
  try {
    let pgn = text;
    if (id) { anSay('Asking chess.com…'); pgn = await anFind(id, user, anSay, live); if (!live()) return; localStorage.setItem(AN_USER, user); }
    const g = anParse(pgn); if (g.error) throw new Error(g.error);
    const is = k => !!user && (g.tags[k] || '').toLowerCase() === user.toLowerCase();
    if (is('White') || is('Black')) return anEnter(g, is('White') ? 'w' : 'b');
    anGame = g; anSay(''); anShow();
  } catch (e) { if (live()) anSay(e.message, true); }
  finally { if (live()) $('anGo').disabled = false; }
}

/* ---------- opening the review ---------- */
function anStatus(t) {
  const how = (/ by (.+)$/.exec(t.Termination || '') || / (on time)$/.exec(t.Termination || '') || [])[1] || '';
  const by = how && (how === 'on time' ? ' ' : ' by ') + how;
  return t.Result === '1-0' ? 'White wins' + by : t.Result === '0-1' ? 'Black wins' + by : t.Result === '1/2-1/2' ? 'Draw' + by : 'Unfinished game';
}
function anEnter(g, color) {
  anClose(); $('anGo').disabled = false;
  const b = new Chess(), captured = { w: [], b: [] }; let last = null;
  for (const san of g.moves) { last = b.move(san); if (last.captured) captured[last.color].push(last.captured); }
  rvStop(); me = { token: '', color, ana: true };
  S = { ana: true, title: '🔍 Game analysis', code: '', fen: b.fen(), turn: b.turn(), moves: g.moves, lastMove: { from: last.from, to: last.to }, captured, over: true, status: anStatus(g.tags),
    players: { white: g.tags.White || 'White', black: g.tags.Black || 'Black' }, online: {}, clock: { w: 0, b: 0 }, chat: [] };
  document.body.classList.add('ana'); $('lobby').style.display = 'none'; $('game').style.display = 'flex';
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // so ←/→ work right away
  flipped = color === 'b'; sel = null; legal = []; premove = null; lastKey = null; prevOver = null; lastChat = null; prevPlayers = null; overDismissed = overKey();
  viewPly = 0; tab('review'); render(); // from the first move
}
addEventListener('keydown', e => { if (e.key === 'Escape' && $('analyse').style.display === 'flex') anClose(); });
