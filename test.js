/* Runtime smoke test: loads the real page in jsdom against the live server. */
const { JSDOM } = require('jsdom'), http = require('http');
const PORT = process.env.PORT || 8765, B = 'http://localhost:' + PORT;
const lan = Object.values(require('os').networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal);
const L = lan && 'http://' + lan.address + ':' + PORT;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + ' — ' + name); if (!cond) process.exitCode = 1; };

(async () => {
  const html = await (await fetch(B + '/')).text();
  const load = (url, seed) => new JSDOM(html, { url, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
    beforeParse(w) { if (seed) seed(w); // polyfill browser APIs jsdom lacks, before page scripts run
      w.matchMedia = q => ({ matches: /orientation:portrait/.test(q) ? !!w.__phone : true });
      w.fetch = (u, o) => fetch(new URL(u, w.location.href), o);
      w.EventSource = class {
        constructor(url) {
          this.onmessage = null; this._h = {};
          this._req = http.get(new URL(url, w.location.href), res => {
            let buf = '';
            res.on('data', c => { buf += c; const parts = buf.split('\n\n'); buf = parts.pop();
              for (const p of parts) {
                const dm = p.match(/^data: (.*)$/m), em = p.match(/^event: (.*)$/m);
                if (dm && this.onmessage) this.onmessage({ data: dm[1] });
                if (em && this._h[em[1]]) this._h[em[1]]();
              } });
          });
        }
        addEventListener(n, f) { this._h[n] = f; }
        close() { this._req.destroy(); }
      };
    } });
  const dom = load(B + '/'), w = dom.window;
  await sleep(800); // let chess.js load and initial scripts run
  ok('page loaded, chess.js global present', typeof w.Chess === 'function');
  const $ = id => w.document.getElementById(id);
  const part = p => !process.env.PART || process.env.PART === p; // PART=core|cpu|local|analyse runs one part (each needs its own server)
  if (part('core')) {
  { const d = w.document, h = d.documentElement; let el = null; // jsdom has no full screen: stand in for the browser
    ok('full screen: no button where the browser cannot do it', !h.classList.contains('canfs'));
    Object.defineProperty(d, 'fullscreenEnabled', { value: true }); Object.defineProperty(d, 'fullscreenElement', { get: () => el });
    h.requestFullscreen = async () => { el = h; d.dispatchEvent(new w.Event('fullscreenchange')); }; d.exitFullscreen = async () => { el = null; d.dispatchEvent(new w.Event('fullscreenchange')); };
    w.renderFull(); $('fsLobby').click(); ok('full screen: the button turns it on and becomes exit', el === h && $('fsLobby').getAttribute('aria-label') === 'Exit full screen' && $('fsRow').textContent === 'Exit full screen');
    d.activeElement.blur(); w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'f' })); ok('full screen: F leaves it again', el === null && $('fsRow').textContent === 'Full screen');
    const nav = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 5 }; for (const k in nav) Object.defineProperty(w.navigator, k, { get: () => nav[k], configurable: true });
    w.renderFull(); ok('full screen: no button on an iPad', !h.classList.contains('canfs') && ['fsAct', 'fsLobby'].every(i => w.getComputedStyle($(i)).display === 'none'));
    nav.maxTouchPoints = 0; w.renderFull(); $('fsLobby').click(); ok('full screen: a Mac still goes full screen directly', el === h); $('fsLobby').click();
    $('name').focus(); w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'f' })); ok('full screen: typing an f in a name does nothing', d.activeElement !== $('name') || el === null); }
  // lobby: rooms list rendered?
  await sleep(300);
  ok('lobby shows available rooms panel', $('rooms').innerHTML.length > 0);
  // create room
  $('name').value = 'Tester';
  w.eval("colorSel='w'"); w.createRoom();
  await sleep(600);
  ok('game view visible after create', $('game').style.display === 'flex');
  ok('board has 64 squares', w.document.querySelectorAll('.sq').length === 64);
  ok('board shows 32 pieces', w.document.querySelectorAll('.piece').length === 32);
  ok('waiting tag shown, with the invite link at hand', $('turnTag').innerHTML.includes('Waiting') && !!$('turnTag').querySelector('button'));
  const opp = L ? await (await fetch(L + '/api/join', { method: 'POST', body: JSON.stringify({ code: w.eval('S.code'), name: 'Opp' }) })).json() : null;
  await sleep(300);
  // white plays e2-e4 (board index: rank 8->1 top-down, file a->h)
  const sqs = w.document.querySelectorAll('.sq');
  sqs[52].click(); // e2
  await sleep(50);
  ok('legal-move dots shown after selecting e2', w.document.querySelectorAll('.dot').length === 2);
  sqs[36].click(); // e4
  await sleep(600);
  const st = w.eval('JSON.stringify({moves:S.moves, turn:S.turn, status:S.status})');
  const s = JSON.parse(st);
  ok('move e4 applied (server rules)', s.moves[0] === 'e4' && s.turn === 'b');
  if (opp) ok('turn: online opponent shown as thinking', $('top').classList.contains('turn') && /Thinking/.test($('top').textContent) && !$('bot').classList.contains('turn'));
  ok('status says Black to move', s.status.includes('Black to move'));
  ok('move list rendered', $('moves').innerHTML.includes('e4'));
  // white tries to move again -> rejected
  sqs[51].click(); await sleep(50); sqs[43].click(); // d2-d3 attempt
  await sleep(400);
  ok('opponent-turn move rejected', w.eval('S.moves.length') === 1);
  ok('premove queued (d2-d3) during opponent turn', w.eval('JSON.stringify(premove)') === '{"from":"d2","to":"d3"}');
  if (opp) {
    await fetch(L + '/api/move', { method: 'POST', body: JSON.stringify({ code: opp.code, token: opp.token, from: 'e7', to: 'e5' }) });
    await sleep(700);
    ok('premove fired after opponent replied', w.eval('S.moves.join(" ")') === 'e4 e5 d3');
    const pieceAt = sq => { const i = w.document.querySelector('[data-sq="' + sq + '"] img'); return i ? i.src.split('/').pop() : null; };
    w.goPly(1); await sleep(50);
    ok('review: back to move 1 shows position after e4', pieceAt('e4') === 'wP.svg' && pieceAt('e5') === null && pieceAt('d3') === null && pieceAt('d2') === 'wP.svg');
    ok('review: viewed move highlighted + past tag shown', w.document.querySelector('#moves .cur').textContent === 'e4' && w.document.getElementById('pastTag').style.display === 'block');
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft' })); await sleep(50);
    ok('review: ArrowLeft steps to start position', w.eval('viewPly') === 0 && pieceAt('e2') === 'wP.svg' && pieceAt('e4') === null);
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'End' })); await sleep(50);
    ok('review: End returns to live', w.eval('viewPly') === null && pieceAt('d3') === 'wP.svg' && w.document.getElementById('pastTag').style.display === 'none');
  }
  { // spectator: SSE without a token counts as a watcher and cannot move
    const code0 = w.eval('S.code');
    const sst = await new Promise(res => { const q = http.get(B + '/events?code=' + code0, r => r.once('data', () => setTimeout(async () => { const d = await new Promise(ok => http.get(B + '/events?code=' + code0, r2 => r2.once('data', x => { r2.destroy(); ok(JSON.parse(String(x).slice(6))); }))); q.destroy(); res(d); }, 100))); });
    ok('spectators counted', sst.online.watchers >= 1);
    ok('spectator move refused', (await (await fetch(B + '/api/move', { method: 'POST', body: JSON.stringify({ code: code0, token: '', from: 'g1', to: 'f3' }) })).json()).error);
  }
  // flip
  w.flipBoard();
  ok('flip board keeps 64 squares', w.document.querySelectorAll('.sq').length === 64);
  w.flipBoard();
  w.flipBoard(); // Black's view: top-left must be h1 (white rook)
  ok('flipped board orientation', w.document.querySelector('.sq img').src.endsWith('wR.svg') && w.document.querySelectorAll('.sq')[63].querySelector('img').src.endsWith('bR.svg'));
  w.flipBoard();
  const code = w.eval('S.code');
  // leave room (white = creator -> room destroyed, closed event -> lobby)
  w.leaveRoom(); await sleep(50);
  if (opp) {
    ok('leave asks in the page first', $('ask').style.display === 'flex' && /forfeits/.test($('askText').textContent));
    $('askNo').click(); await sleep(50); ok('staying keeps the game', $('ask').style.display === 'none' && $('game').style.display === 'flex');
    w.leaveRoom(); await sleep(50); $('askYes').click();
  }
  await sleep(600);
  ok('left room: back in lobby', $('lobby').style.display === '' && $('game').style.display === 'none');
  ok('leaving your own game shows no "host closed" notice', !/closed/.test($('toast').textContent));
  ok('room destroyed on server', !(await (await fetch(B + '/api/rooms')).json()).some(r => r.code === code));
  // two-IP API game: loopback = White, LAN address = Black
  if (!lan) { console.log('SKIP — no LAN IPv4 for 2-player test'); } else {
    const P = (base, u, b) => fetch(base + u, { method: 'POST', body: JSON.stringify(b) }).then(r => r.json());
    const c = await P(B, '/api/create', { name: 'W', color: 'w' }), j = await P(L, '/api/join', { code: c.code, name: 'B' });
    ok('second IP joins as Black', j.color === 'b');
    ok('spectator cannot rematch', (await P(B, '/api/rematch', { code: c.code })).error);
    ok('rematch refused mid-game', (await P(B, '/api/rematch', { code: c.code, token: c.token })).error);
    ok('resume by IP without token', (await P(L, '/api/resume', {})).token === j.token);
    const mv = (t, from, to, promotion) => P(t === c ? B : L, '/api/move', { code: c.code, token: t.token, from, to, promotion });
    for (const [t, f, to] of [[c, 'f2', 'f3'], [j, 'e7', 'e5'], [c, 'g2', 'g4'], [j, 'd8', 'h4']]) await mv(t, f, to);
    let st = await new Promise(res => http.get(B + '/events?code=' + c.code, r => r.once('data', d => { r.destroy(); res(JSON.parse(String(d).slice(6))); })));
    ok('checkmate detected', st.status === 'Black wins by checkmate' && st.over);
    const ro = await P(B, '/api/rematch', { code: c.code, token: c.token });
    ok('rematch is only an offer until accepted', ro.ok && !ro.started);
    ok('rematch starts when opponent accepts', (await P(L, '/api/rematch', { code: c.code, token: j.token })).started);
    st = await new Promise(res => http.get(B + '/events?code=' + c.code + '&token=' + c.token, r => r.once('data', d => { r.destroy(); res(JSON.parse(String(d).slice(6))); })));
    ok('rematch swaps colours (creator now Black)', st.you === 'b' && st.players.white === 'B' && st.players.black === 'W');
    for (const [t, f, to] of [[j, 'h2', 'h4'], [c, 'g7', 'g5'], [j, 'h4', 'g5'], [c, 'g8', 'f6'], [j, 'g5', 'g6'], [c, 'f6', 'e4'], [j, 'g6', 'g7'], [c, 'e4', 'd6']]) await mv(t, f, to);
    await mv(j, 'g7', 'h8', 'n');
    st = await new Promise(res => http.get(B + '/events?code=' + c.code, r => r.once('data', d => { r.destroy(); res(JSON.parse(String(d).slice(6))); })));
    ok('under-promotion to knight', st.moves.at(-1) === 'gxh8=N');
    await P(B, '/api/draw', { code: c.code, token: c.token, action: 'offer' });
    await P(L, '/api/draw', { code: c.code, token: j.token, action: 'accept' });
    st = await new Promise(res => http.get(B + '/events?code=' + c.code, r => r.once('data', d => { r.destroy(); res(JSON.parse(String(d).slice(6))); })));
    ok('draw by agreement', st.status === 'Draw by agreement');
    ok('guest cannot close the room', (await P(L, '/api/close', { code: c.code, token: j.token })).error);
    await P(B, '/api/close', { code: c.code, token: c.token });
    { // abandonment: guest leaves mid-game -> host wins, seat opens; host leaves mid-game -> room closes with reason
      const a = await P(B, '/api/create', { name: 'H', color: 'w' }), g = await P(L, '/api/join', { code: a.code, name: 'G' });
      await P(B, '/api/move', { code: a.code, token: a.token, from: 'e2', to: 'e4' });
      await P(L, '/api/leave', { code: a.code, token: g.token });
      const sa = await new Promise(res => http.get(B + '/events?code=' + a.code, r => r.once('data', d => { r.destroy(); res(JSON.parse(String(d).slice(6))); })));
      ok('guest leaving mid-game loses (abandonment)', sa.status === 'White wins by abandonment' && sa.over && !sa.players.black);
      const g2 = await P(L, '/api/join', { code: a.code, name: 'G2' });
      const sb = await new Promise(res => http.get(B + '/events?code=' + a.code, r => r.once('data', d => { r.destroy(); res(JSON.parse(String(d).slice(6))); })));
      ok('next joiner gets a fresh game', !sb.over && sb.moves.length === 0 && sb.players.black === 'G2');
      await P(B, '/api/move', { code: a.code, token: a.token, from: 'd2', to: 'd4' });
      const why = new Promise(res => http.get(B + '/events?code=' + a.code, r => { let buf = ''; r.on('data', d => { buf += d; const m = buf.match(/event: closed\ndata: (.*)/); if (m) { r.destroy(); res(JSON.parse(m[1]).reason); } }); }));
      await sleep(150); await P(B, '/api/leave', { code: a.code, token: a.token });
      ok('host leaving mid-game: guest told they win', /you win by abandonment/.test(await why));
    }
    const cols = new Set(); for (let i = 0; i < 12; i++) { const x = await P(B, '/api/create', { name: 'R' }); cols.add(x.color); }
    ok('random colour gives both White and Black', cols.size === 2);
    const cb = await P(B, '/api/create', { name: 'R', color: 'b' }), jb = await P(L, '/api/join', { code: cb.code, name: 'J' });
    ok('chosen Black: creator Black, joiner White', cb.color === 'b' && jb.color === 'w');
    await P(B, '/api/close', { code: cb.code, token: cb.token });
    // timed game: 3+2 -> clocks idle until both sides moved once, then increment applies
    const tc = await P(B, '/api/create', { name: 'W', tc: '3+2', color: 'w' }), tj = await P(L, '/api/join', { code: tc.code, name: 'B' });
    const tmv = (t, base, from, to) => P(base, '/api/move', { code: tc.code, token: t.token, from, to });
    await tmv(tc, B, 'e2', 'e4'); await tmv(tj, L, 'e7', 'e5'); await sleep(300); await tmv(tc, B, 'g1', 'f3');
    st = await new Promise(res => http.get(B + '/events?code=' + tc.code, r => r.once('data', d => { r.destroy(); res(JSON.parse(String(d).slice(6))); })));
    ok('timed: increment added (white > 3:00 after a quick move)', st.clock.w > 180000 && st.clock.w <= 182000 && st.clock.b === 180000);
    { const get = async u => { const r = await fetch(B + u); return [r.status, r.headers.get('content-type'), await r.text()]; };
      const [s1, t1, svg] = await get('/api/qr?u=' + encodeURIComponent('http://192.168.0.42:8765/?join=ABCDEF')), [s2] = await get('/api/qr?u=javascript:alert(1)');
      const page = await get('/ABCDEF'), none = await get('/ABCDEG1'); ok('invite: the short link opens the page, other paths do not', page[0] === 200 && /LAN Chess/.test(page[2]) && none[0] === 404);
      const wide = async u => +/viewBox="0 0 (\d+)/.exec((await get('/api/qr?u=' + encodeURIComponent(u)))[2])[1] - 4;
      ok('qr: as few squares as possible', await wide('http://192.168.0.42:8765/') === 21 && await wide('http://192.168.0.42:8765/ABCDEF') === 25 && await wide('https://chess.yourdomain.com/ABCDEF') === 25);
      ok('qr: the server draws a link and refuses anything else', s1 === 200 && t1 === 'image/svg+xml' && /^<svg /.test(svg) && s2 === 400); }
    ok('timed: room list shows time control', (await (await fetch(B + '/api/rooms')).json()).find(r => r.code === tc.code).tc === '3+2');
    console.log('TIMED_ROOM ' + tc.code);
  }
  }
  if (part('cpu'))
  { // single player: the computer holds the other seat, its moves come through the player's browser
    const P = (u, b) => fetch(B + u, { method: 'POST', body: JSON.stringify(b) }).then(r => r.json());
    const state = c => new Promise(res => http.get(B + '/events?code=' + c.code + '&token=' + c.token, r => r.once('data', d => { r.destroy(); res(JSON.parse(String(d).slice(6))); })));
    const c = await P('/api/create', { name: 'Solo', color: 'w', cpu: 3 }), mv = (o) => P('/api/move', { code: c.code, token: c.token, ...o });
    let st = await state(c);
    ok('cpu: computer seated and online', st.cpu === 3 && /Computer/.test(st.players.black) && st.online.b);
    ok('cpu: seat cannot be taken or played by a stranger', (await P('/api/move', { code: c.code, cpu: true, ply: 0, from: 'e2', to: 'e4' })).error);
    ok('cpu: computer cannot move on your turn', (await mv({ cpu: true, ply: 0, from: 'e7', to: 'e5' })).error);
    await mv({ from: 'e2', to: 'e4' });
    ok('cpu: stale move refused', (await mv({ cpu: true, ply: 0, from: 'e7', to: 'e5' })).error);
    ok('cpu: reply accepted', (await mv({ cpu: true, ply: 1, from: 'e7', to: 'e5' })).ok);
    await P('/api/draw', { code: c.code, token: c.token, action: 'offer' }); await P('/api/draw', { code: c.code, token: c.token, action: 'decline', cpu: true });
    ok('cpu: can decline a draw', (await state(c)).drawOffer === null);
    await P('/api/resign', { code: c.code, token: c.token });
    ok('cpu: rematch starts at once', (await P('/api/rematch', { code: c.code, token: c.token })).started);
    st = await state(c); ok('cpu: rematch swaps colours', st.you === 'b' && /Computer/.test(st.players.white));
    const o = await P('/api/create', { name: 'Solo', color: 'b', cpu: 1, moves: ['e4', 'd5', 'exd5'] });
    st = await state(o); ok('cpu: game starts from an opening', st.moves.join(' ') === 'e4 d5 exd5' && st.turn === 'b' && st.captured.w[0] === 'p' && st.lastMove.to === 'd5');
    await P('/api/resign', { code: o.code, token: o.token }); await P('/api/rematch', { code: o.code, token: o.token });
    st = await state(o); ok('cpu: opening rematch keeps position and colour', st.moves.length === 3 && st.you === 'b' && !st.over);
    await P('/api/close', { code: o.code, token: o.token });
    const badLines = w.eval("opLines().filter(({o,l})=>{const m=opMoves(o,l);return opPos(m).length!==m.length+1||(m.length%2===1)!==(o.side==='w')||m.some(x=>!x.why)}).map(({o,l})=>opId(o,l)).join()");
    ok('openings: every line is legal, explained and ends on your move', badLines === '');
  }
  if (part('local'))
  { // same device: one browser plays both sides
    const P = (u, b) => fetch(B + u, { method: 'POST', body: JSON.stringify(b) }).then(r => r.json());
    const on = (bd, sq) => $(bd).querySelector('[data-sq="' + sq + '"]'), own = () => w.eval('S.turn') === 'w' ? 'board' : 'board2';
    const click = async sq => { on(own(), sq).click(); await sleep(50); };
    const play = async (a, b) => { await click(a); await click(b); await sleep(250); };
    w.localStorage.setItem('lanChessName', 'Tester'); w.setName(); w.pickVs('cpu');
    ok('lobby: computer hides the where choice', $('where').style.display === 'none' && $('vs').children.length === 2);
    $('vs').children[0].click(); ok('lobby: another player asks where', $('where').style.display === '' && w.eval('vsMode') === 'lan');
    $('where').firstChild.click(); ok('lobby: switch turns same screen on', w.eval('vsMode') === 'local' && $('where').firstChild.getAttribute('aria-checked') === 'true');
    ok('local: names card shown, own name filled in, other focused', $('pair').style.display === '' && $('cols').style.display === 'none' && $('nmw').value === 'Tester' && w.document.activeElement === $('nmb'));
    await w.createRoom(); ok('local: missing name is pointed out', /name for Black/.test($('err').textContent) && $('nmb').classList.contains('bad'));
    $('nmb').value = 'tester'; await w.createRoom(); ok('local: same name twice refused', /different names/.test($('err').textContent));
    $('nmb').value = 'Bea'; w.pairSwap(); ok('local: swap exchanges colours', $('nmw').value === 'Bea' && $('nmb').value === 'Tester'); w.pairSwap();
    w.pairRandom(true); ok('local: random asks the server to draw colours', w.pairRead().color === 'random' && $('lbw').textContent === 'Player 1');
    const got = new Set(); for (let i = 0; i < 16; i++) got.add((await P('/api/create', { ...w.pairRead(), local: true })).color);
    ok('local: random gives both colours', got.size === 2); w.pairRandom(false);
    w.pairEnter('b'); await sleep(400);
    ok('local: starts at once with both names', w.eval('S.local') && w.eval('S.players.black') === 'Bea' && /Tester's turn/.test($('status').textContent) && $('statusBox').classList.contains('toW'));
    { const code = w.eval('S.code'), as = (u, b) => P(u, { code, ...b });
      const j = await as('/api/join', { name: 'X' }), r = await P('/api/resume', {});
      ok('local: others get no seat, even from the same address', j.error === 'Game is full' && !j.token && r.code !== code);
      const tries = await Promise.all([['resign', { side: 'w' }], ['draw', { action: 'offer', side: 'b' }], ['rematch', {}], ['leave', {}], ['close', {}]].map(([u, b]) => as('/api/' + u, { ...b, token: '' })));
      ok('local: spectators cannot resign, draw, rematch or close', tries.every(t => t.error)); }
    ok('local: outsider cannot move', (await P('/api/move', { code: w.eval('S.code'), token: '', from: 'e2', to: 'e4' })).error);
    { // the invite link, opened in the same browser: same address and the same saved seat
      const saved = w.localStorage.getItem('lanChess'), code = w.eval('S.code');
      const d2 = load(B + '/?join=' + code, x => x.localStorage.setItem('lanChess', saved)), w2 = d2.window; await sleep(1200);
      ok('local: invite link opens as spectator in the same browser', w2.eval('!!(me&&me.spec)') && w2.eval('S.code') === code && w2.document.getElementById('ctl1').innerHTML === '' && w2.eval('S.you') === null);
      ok('local: watching tab stays a spectator after a reload', w2.sessionStorage.getItem('lanChessWatch') === code);
      w2.leaveRoom(); ok('local: leaving the watching tab keeps the players\' saved game', w2.localStorage.getItem('lanChess') === saved); w2.close();
      const d3 = load(B + '/', x => { x.localStorage.setItem('lanChess', saved); }), w3 = d3.window; await sleep(1000);
      ok('local: the players themselves still resume by reopening the page', w3.eval('!!me&&!me.spec') && w3.eval('S.code') === code); w3.eval('es.close()'); w3.close();
    }
    ok('turn: only the player to move is highlighted', $('bot').classList.contains('turn') && /Your turn/.test($('bot').textContent) && !$('bot2').classList.contains('turn') && !/Your turn/.test($('bot2').textContent));
    await play('f2', 'f3'); ok('turn: highlight moves with the turn', !$('bot').classList.contains('turn') && $('bot2').classList.contains('turn') && /Your turn/.test($('bot2').textContent));
    ok('local: turn passes to player 2', /Bea's turn/.test($('status').textContent) && $('statusBox').classList.contains('toB'));
    ok('full screen: beside Settings for both players', ['ctl1', 'ctl2'].every(c => { const s = [...$(c).children].find(x => x.textContent === 'Settings'); return s && s.nextSibling && s.nextSibling.classList.contains('fsb'); }) && $('fsAct').previousElementSibling.title === 'Settings' && !w.document.querySelector('.shead .fsb'));
    await click('a2'); ok('local: only the side to move can be picked', w.eval('sel') === null);
    ok('local: two boards, each facing its player', $('board').children.length === 64 && $('board2').children.length === 64 && $('board').lastChild.dataset.sq === 'h1' && $('board2').lastChild.dataset.sq === 'a8');
    ok('local: a move shows on both boards', on('board', 'f3').querySelector('img') && on('board2', 'f3').querySelector('img'));
    on('board', 'e7').click(); await sleep(50); ok('local: cannot move on the other player\'s board', w.eval('sel') === null);
    await play('e7', 'e5');
    await play('g2', 'g4');
    await play('d8', 'h4'); await sleep(300);
    ok('local: each player gets their own result card', w.eval('S.moves.join(" ")') === 'f3 e5 g4 Qh4#' && $('over').style.display === 'none' && /You Lost.*Checkmated this time/.test($('res1').textContent) && /You Won!.*beautifully done/.test($('res2').textContent) && /wK/.test($('res1').querySelector('.ovic img').src) && /bK/.test($('res2').querySelector('.ovic img').src));
    w.eval(`{const pos=[],n=S.moves.length;for(let i=0;i<=n;i++)pos.push({turn:i%2?'b':'w',score:{cp:0},w:[20,-90,-60,-900,-100000][i],lines:i===n?[]:[{score:{cp:i===2?-60:10},pv:[['e2e4'],['e7e5'],['d2d4'],['d8h4']][i]}]});
      rvStop();const g=new Chess(),fens=[g.fen()],ucis=[];for(const x of S.moves){const m=g.move(x);ucis.push(m.from+m.to);fens.push(g.fen())}
      RV={key:rvKey(),both:true,status:'done',done:n+1,fens,ucis,sans:S.moves.slice(),pos};rvSplit(RV)}`); // an analysed game, without the engine
    w.rvOwnToggle('w', true);
    ok('local: one player opens a review, the other keeps the result card', $('rv1').style.display === 'flex' && $('rv2').style.display === 'none' && $('res1').style.display === 'none' && $('res2').style.display === 'flex' && $('tabRev').style.display === 'none');
    w.rvOwnToggle('b', true); ok('review: no graph', !w.document.querySelector('.rvGraph') && /ACCURACY/.test($('rv1').textContent)); ok('local: both reviews at once, each with its own moves', /Tester's review/.test($('rv1').textContent) && /blunder/.test($('rv1').textContent) && /Bea's review/.test($('rv2').textContent) && !/blunder/.test($('rv2').textContent));
    w.rvOwnGo('w', 1); await sleep(30); ok('local: review steps only its own board', w.eval('V.w') === 1 && w.eval('V.b') === null && $('rvBadge').style.display === 'grid' && on('board', 'g2').querySelector('img') && !on('board2', 'g2').querySelector('img'));
    w.rvOwnJump('w', 1); await sleep(400); ok('local: next mistake walks there on its own board', w.eval('V.w') === 3 && w.eval('V.b') === null);
    w.rvOwnToggle('w', false); ok('local: closing one review leaves the other', $('rv1').style.display === 'none' && $('rv2').style.display === 'flex' && $('rvBadge').style.display === 'none');
    w.eval('resGone={};render()');
    w.closeRes('w'); ok('local: closing one card leaves the other', $('res1').style.display === 'none' && $('res2').style.display === 'flex');
    w.rematch('', 'w'); await sleep(200); ok('local: rematch waits for the other player', w.eval('S.over') && /Tester wants a rematch/.test($('apr2').textContent) && $('apr1').style.display === 'none');
    w.rematch('decline', 'b'); await sleep(200); ok('local: declining tells only the player who asked', /Bea declined/.test($('note1').textContent) && !/declined/.test($('note2').textContent + $('toast').textContent));
    w.rematch('', 'w'); await sleep(200); w.rematch('', 'b'); await sleep(400);
    ok('local: accepted rematch swaps colours', w.eval('S.moves.length') === 0 && w.eval('S.players.white') === 'Bea' && w.eval('me.color') === 'w');
    const btn = (c, t) => [...$(c).querySelectorAll('button')].find(x => x.textContent === t);
    ok('local: no chat, own buttons for each player', w.document.querySelector('.tabs [data-t=chat]').style.display === 'none' && ['ctl1', 'ctl2'].every(c => ['Draw', 'Resign', 'Settings'].every(t => btn(c, t)) && !btn(c, 'Leave')) && w.document.querySelectorAll('#leaveBoth button').length === 1);
    await play('e2', 'e4'); ok('local: White is on the left after colours swap', /Bea/.test($('bot').textContent) && /Tester/.test($('bot2').textContent) && $('board').lastChild.dataset.sq === 'h1');
    btn('ctl1', 'Resign').click(); await sleep(50); ok('local: resign is confirmed over the player\'s own board', !!btn('apr1', 'Keep playing') && $('apr2').style.display === 'none'); btn('apr1', 'Resign').click(); await sleep(300); // Bea (White) resigns on Black's turn
    ok('local: a player can resign from their own side any time', w.eval('S.status') === 'Black wins by resignation');
    btn('ctl1', 'Rematch').click(); await sleep(200); [...$('apr2').querySelectorAll('button')][1].click(); await sleep(300); btn('ctl1', 'Draw').click(); await sleep(200);
    ok('local: draw offer waits for the other player', !w.eval('S.over') && btn('ctl1', 'Offered').disabled && /Tester offers a draw/.test($('apr2').textContent) && $('apr2').style.display === 'flex' && $('apr1').style.display === 'none');
    btn('apr2', 'Decline').click(); await sleep(200); ok('local: draw can be declined', w.eval('S.drawOffer') === null && !!btn('ctl2', 'Draw'));
    btn('ctl2', 'Draw').click(); await sleep(200); [...$('apr1').querySelectorAll('button')][1].click(); await sleep(300);
    ok('local: draw accepted by the other player', w.eval('S.status') === 'Draw by agreement' && /Draw/.test($('res1').textContent) && /Draw/.test($('res2').textContent));
    // independent settings and premoves (creator = player 1 = first board)
    btn('ctl1', 'Rematch').click(); await sleep(200); [...$('apr2').querySelectorAll('button')][1].click(); await sleep(300);
    const own2 = true; // White left, Black right
    btn('ctl1', 'Settings').click(); btn('ctl2', 'Settings').click();
    ok('local: both settings panels open at once, named', /Bea/.test($('set1').textContent) && /Tester/.test($('set2').textContent) && $('set1').style.display === 'flex' && $('set2').style.display === 'flex');
    [...$('set2').querySelectorAll('.th')].find(x => /Blue/.test(x.textContent)).click();
    ok('local: theme changes one board only', w.eval("prefs.theme==='blue'&&prefs2.theme==='green'") && $('wrap2').style.getPropertyValue('--dark') === '#8ca2ad' && $('wrap1').style.getPropertyValue('--dark') === '#739552');
    w.set3d(true, true); ok('3D view: stays 2D, and says so, where the browser cannot draw it', !w.document.documentElement.classList.contains('m3d') && $('viewSw').getAttribute('aria-checked') === 'false' && /3D/.test($('toast').textContent) && $('board2').querySelectorAll('.piece').length === 32);
    w.setPref('coords', false, 2); ok('local: coordinates hidden on one board only', $('wrap2').classList.contains('nocoords') && !$('wrap1').classList.contains('nocoords'));
    w.closeSettings(1); w.closeSettings(2);
    const wb = own2 ? 'board' : 'board2', bb = own2 ? 'board2' : 'board', tap = async (bd, q) => { on(bd, q).click(); await sleep(20); };
    await tap(bb, 'e7'); await tap(bb, 'e5'); ok('local: waiting player can queue a premove', w.eval('JSON.stringify(W.move)') === '{"from":"e7","to":"e5"}' && on(bb, 'e5').classList.contains('pre') && !on(wb, 'e5').classList.contains('pre'));
    await tap(wb, 'e2'); ok('local: selecting on one board leaves the other alone', w.eval('sel') === 'e2' && !!w.eval('W.move')); await tap(wb, 'e4'); await sleep(500);
    ok('local: premove plays right after the move', w.eval('S.moves.join(" ")') === 'e4 e5');
    await tap(wb, 'g1'); await tap(wb, 'g1'); await tap(bb, 'd7'); await tap(bb, 'd7'); ok('select: tapping a selected piece again keeps it selected, on your turn or not', w.eval('sel') === 'g1' && w.eval('legal.length') > 0 && w.eval('W.sel') === 'd7');
    await tap(wb, 'a5'); ok('select: tapping elsewhere still lets go', w.eval('sel') === null);
    await tap(wb, 'd2'); await tap(wb, 'd4'); await sleep(300);
    ok('local: a piece picked while waiting stays picked', w.eval('sel') === 'd7' && w.eval('legal.join()') === 'd6,d5');
    await tap(bb, 'd5'); await sleep(200); w.setPref('premove', false, own2 ? 2 : 1);
    await tap(bb, 'a7'); await tap(bb, 'a6'); ok('local: premoves can be off, and only that player is told', !w.eval('W.move') && /Premoves are off/.test($(own2 ? 'note2' : 'note1').textContent) && !/Premoves/.test($(own2 ? 'note1' : 'note2').textContent + $('toast').textContent));
    await tap(wb, 'a2'); await tap(wb, 'a3'); await sleep(300); await tap(wb, 'b2'); await tap(wb, 'b3'); ok('local: and on for the other', w.eval('W.move&&W.move.to') === 'b3');
    w.setPref('premove', true, own2 ? 2 : 1);
    { const n = id => $(id).querySelectorAll('polygon').length; w.setPref('arrow', false, 2);
      ok('arrow: last move arrow is each player\'s own setting', n('lmArrow') === 1 && n('lmArrow2') === 0); w.setPref('arrow', true, 2);
      const tip = id => $(id).firstChild.getAttribute('points').split(' ')[3].split(',').map(Number), last = w.eval('S.lastMove.to'), f = last.charCodeAt(0) - 97, r = +last[1] - 1, near = (p, x, y) => Math.abs(p[0] - x) <= .31 && Math.abs(p[1] - y) <= .31;
      ok('arrow: points at the square moved to, from both sides', near(tip('lmArrow'), f + .5, 7.5 - r) && near(tip('lmArrow2'), 7.5 - f, r + .5)); }
    // independent back / forward; position now: e4 e5 d4 d5 a3
    const has = (bd, q) => !!on(bd, q).querySelector('img'), N = w.eval('S.moves.length');
    btn('ctl2', '‹').click(); btn('ctl2', '‹').click(); await sleep(50);
    ok('local: stepping back moves one board only', has('board', 'a3') && !has('board2', 'a3') && !has('board2', 'd5') && $('pastTag2').style.display === 'block' && $('pastTag').style.display === 'none');
    w.goOwn(2, 1e9); w.eval('W={}'); w.goOwn(own2 ? 1 : 2, 0); await tap(bb, 'g8'); await tap(bb, 'f6'); await sleep(300);
    ok('local: one player looks back while the other moves', w.eval('S.moves.length') === N + 1 && has(bb, 'f6') && !has(wb, 'f6') && has(wb, 'e2')); w.goOwn(own2 ? 1 : 2, 1e9);
    w.goOwn(2, 1e9); w.goOwn(1, 0); await sleep(50); ok('local: first board to the start, second stays live', has('board', 'e2') && !has('board2', 'e2'));
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'd' })); await sleep(50); ok('local: D steps the first board forward', has('board', 'e4') && !has('board', 'e5'));
    on('board', 'a1').click(); await sleep(50); ok('local: clicking an old position returns to live', has('board', 'a3'));
    ok('local: controls sit below each board', $('ctl1').compareDocumentPosition($('board')) & 2 && $('ctl2').compareDocumentPosition($('board2')) & 2);
    w.resignNow('w'); await sleep(200); w.rematch('', 'w'); await sleep(150); w.rematch('', 'b'); await sleep(300);
    ok('local: settings follow the player to the other board', /Tester/.test($('bot').textContent) && $('wrap1').style.getPropertyValue('--dark') === '#8ca2ad' && $('wrap1').classList.contains('nocoords') && $('wrap2').style.getPropertyValue('--dark') === '#739552');
    // upright phone: one shared board between the players
    w.__phone = true; w.eval('render()'); const root = w.document.documentElement.classList, sqs = q => on('board', q);
    ok('table: one board for both on a phone', root.contains('tabletop') && $('board').children.length === 64 && !$('board2').innerHTML && !!sqs('e7').querySelector('.piece.b') && !!sqs('e2').querySelector('.piece.w'));
    const tapT = async (...q) => { for (const x of q) { sqs(x).click(); await sleep(30); } await sleep(200); };
    await tapT('e7', 'e5'); ok('table: a tap never plays or queues for the waiting player', w.eval('S.moves.length') === 0 && !w.eval('W.move') && w.eval('sel') === null);
    await tapT('e2', 'e4', 'd7', 'd5'); ok('table: both colours move on the same board', w.eval('S.moves.join(" ")') === 'e4 d5');
    const dragT = async (a, b) => { const ev = (t, x, y) => { const e = new w.MouseEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }); Object.defineProperty(e, 'pointerId', { value: 7 }); return e; };
      sqs(a).dispatchEvent(ev('pointerdown', 0, 0)); w.document.elementFromPoint = () => sqs(b); w.dispatchEvent(ev('pointermove', 20, 20)); w.dispatchEvent(ev('pointerup', 20, 20)); await sleep(50); };
    await tapT('e4'); await dragT('d5', 'e4'); ok('table: the waiting player drags a premove, the other keeps their piece', w.eval('W.move&&W.move.to') === 'e4' && w.eval('sel') === 'e4' && !!sqs('d5').querySelector('.piece.b') && sqs('d5').classList.contains('pre'));
    await tapT('b1'); await tapT('c3'); await sleep(300); ok('table: the premove plays after the move', w.eval('S.moves.join(" ")') === 'e4 d5 Nc3 dxe4');
    await dragT('e4', 'e3'); await tapT('e4'); ok('table: tapping the queued piece cancels the premove', !w.eval('W.move'));
    await tapT('c3', 'e4'); ok('table: capturing the other colour by tapping', w.eval('S.moves.length') === 5);
    w.goOwn(2, '-1'); await sleep(30); ok('table: back moves the shared board, both are told', w.eval('V.w') === 4 && w.eval('V.b') === 4 && !!sqs('c3').querySelector('.piece.w') && $('pastTag').style.display === 'block' && $('pastTag2').style.display === 'block');
    await tapT('a1'); ok('table: tapping an old position returns to live', w.eval('V.w') === null);
    w.setPref('theme', 'coral', 2); ok('table: one theme for the shared board', w.eval('prefs.theme') === 'coral' && $('wrap1').style.getPropertyValue('--dark') === '#d08b6e');
    w.openSettings(1); w.openSettings(2); ok('table: one settings panel at a time', $('set1').style.display === 'none' && $('set2').style.display === 'flex'); w.closeSettings(2);
    $('ctl2').querySelector('[aria-label="Moves and more"]').click(); ok('table: the menu opens facing whoever asked', root.contains('menu') && root.contains('m2')); w.closeMenu();
    w.resignNow('b'); await sleep(250); ok('table: both get their own result', $('res1').style.display === 'flex' && $('res2').style.display === 'flex' && /You Won/.test($('res1').textContent) && /You Lost/.test($('res2').textContent));
    ok('arrow: one on the shared board', $('lmArrow').querySelectorAll('polygon').length === 1);
    w.rvOwnToggle('w', true); w.rvOwnToggle('b', true); ok('table: one review at a time', $('rv1').style.display === 'none' && $('rv2').style.display === 'flex' && $('res1').style.display === 'none'); w.rvOwnToggle('b', false);
    w.__phone = false; w.eval('render()'); ok('table: turning to a wide screen brings back two boards', !root.contains('tabletop') && $('board2').children.length === 64);
    { const code = w.eval('S.code'), saved = w.localStorage.getItem('lanChess'), list = await (await fetch(B + '/api/rooms')).json(), dq = load(B + '/' + code, x => x.localStorage.setItem('lanChess', saved)); await sleep(1200);
      ok('list: a finished game is not listed, but its link still opens to watch', w.eval('S.over') && !list.some(r => r.code === code) && dq.window.eval('!!(me&&me.spec)') && dq.window.eval('S.code') === code); dq.window.leaveRoom(); dq.window.close(); }
    $('roomCode').click(); ok('qr: the small code opens a big one', $('qr').style.display === 'flex' && $('qrTitle').textContent === 'Scan to watch' && decodeURIComponent($('qrBig').getAttribute('src')).endsWith('/' + w.eval('S.code')) && $('qrImg').getAttribute('src') === $('qrBig').getAttribute('src')); w.closeQr();
    w.leaveRoom(); await sleep(50); if ($('ask').style.display === 'flex') $('askYes').click(); await sleep(400); ok('local: leaving closes the game', $('lobby').style.display === '' && !$('board2').innerHTML && !w.document.documentElement.classList.contains('dual'));
  }
  if (part('analyse')) {
    const id = '191255258738', uuid = 'c302fe3c-0404-11f2-924d-f9fbe301000f', asked = [];
    const PGN = '[Event "Live Chess"]\n[White "Someone"]\n[Black "Tester99"]\n[Result "1-0"]\n[UTCDate "2026.12.30"]\n[Termination "Someone won by checkmate"]\n\n1. e4 {[%clk 0:03:00]} 1... e5 {[%clk 0:03:00]} 2. Qh5 $6 (2. Nf3 Nc6 (2... d6)) 2... Nc6 3. Bc4 Nf6?? 4. Qxf7# 1-0\n';
    // a stand-in for chess.com: start the server with CHESSCOM_API=http://localhost:8899
    const fake = http.createServer((q, r) => { const u = q.url; asked.push(u); const J = (x, st = 200) => { r.writeHead(st); r.end(JSON.stringify(x)); };
      if (u.includes('/nobody/')) return J({}, 404);
      if (u.endsWith('/archives')) return J({ archives: ['2026/11', '2026/12'].map(m => 'https://api.chess.com/pub/player/tester99/games/' + m) });
      J({ games: u.endsWith('/11') ? [{ url: 'https://www.chess.com/game/live/' + id, uuid, rules: 'chess', pgn: PGN }] : [{ url: 'https://www.chess.com/game/live/999999999', uuid: 'x', rules: 'chess960', pgn: PGN }] }); });
    await new Promise(r => fake.listen(8899, r));
    const seat = w.localStorage.getItem('lanChess'), go = async (text, user) => { w.anOpen(); $('anText').value = text; w.anEdit(); if (user != null) $('anUser').value = user; await w.anRun(); await sleep(50); }, msg = () => $('anMsg').textContent;
    ok('lobby: no puzzles made from your mistakes', !$('pzBtn') && !/My puzzles/.test($('lobby').textContent));
    { await w.pzEnterDaily(); await sleep(300); const n = w.eval('PZQ.length'), wrong = w.eval("(()=>{const m=new Chess(PZ.fen).moves({verbose:true}).find(m=>{const g=new Chess(PZ.fen);g.move(m.san);return m.from+m.to+(m.promotion||'')!==pzWant()&&!g.in_checkmate()});return [m.from,m.to,m.promotion]})()");
      await w.pzMove(...wrong); ok('daily: a wrong move is refused', w.eval('PZ.msg.t') === 'bad' && !w.eval('PZ.done')); await sleep(750);
      for (let i = 0; i < 12 && !w.eval('PZ.done'); i++) { const u = w.eval('pzWant()'); await w.pzMove(u.slice(0, 2), u.slice(2, 4), u[4]); await sleep(650); }
      ok('daily: playing the solution solves it', w.eval('PZ.done') === 'ok' && w.eval('Object.values(pzDay().res).join()') === 'help' && /Next puzzle/.test($('pzBox').textContent));
      w.pzNext(); for (let i = 0; i < 4; i++) w.pzHint(); ok('daily: hints lead to the answer', w.eval('PZ.done') === 'shown' && w.eval('PZQ.length') === n - 1); await sleep(100);
      w.eval('PZQ=[]'); w.pzNext(); ok('daily: the set ends with a summary', /2 \/ 10/.test($('pzBox').textContent)); w.pzExit();
      w.opEnter(); ok('openings: the trainer still opens', /Playing White/.test($('pzBox').textContent)); w.pzExit(); }
    ok('analyse: its own button on the main screen', /Analyse a game/.test($('anBtn').textContent));
    { w.anOpen(); const names = () => [...$('anSteps').querySelectorAll('b')].map(e => e.textContent).join(), a = names(); w.anHow('android'); const b = names(); w.anHow('ios'); $('anWay').click(); const c = names(), shown = $('anHow').style.display;
      $('anText').value = '1. e4'; w.anEdit(); ok('analyse: pictures of each step, gone once something is pasted', a === '1. Share,2. Copy link' && b === '1. More,2. Export PGN,3. Copy' && c === '1. Analysis,2. Options,3. Share,4. Copy' && shown === '' && $('anHow').style.display === 'none' && $('anGo').style.display === ''); w.anClose(); }
    ok('analyse: link formats', ['https://www.chess.com/game/live/' + id, 'https://www.chess.com/live/game/' + id + '?username=a', 'https://www.chess.com/analysis/game/live/' + id + '/review'].every(l => w.anLink(l) === id) && w.anLink('https://www.chess.com/game/live/' + uuid) === uuid && w.anLink('[Link "https://www.chess.com/game/live/' + id + '"]\n\n1. e4') === null);
    { const paste = t => { w.anOpen(); $('anText').value = t; $('anText').dispatchEvent(new w.InputEvent('input', { inputType: 'insertFromPaste' })); return $('anText').value; }, link = 'https://www.chess.com/game/live/' + id;
      ok('analyse: pasting keeps only the chess.com link', paste('Check out this #chess game: a vs b - ' + link + '.\nSent from my iPhone') === link && paste('(' + link + '?move=3) wow') === link + '?move=3' && paste('see www.chess.com/game/' + uuid + ' !') === 'www.chess.com/game/' + uuid && $('anUserRow').style.display === '');
      ok('analyse: a pasted PGN is left alone', paste(PGN + '[Link "' + link + '"]').startsWith('[Event') && paste('1. e4 {' + link + '} e5') === '1. e4 {' + link + '} e5'); }
    await go('https://www.chess.com/game/live/' + id, ''); ok('analyse: a link needs a username', /username/.test(msg()) && $('anUserRow').style.display === '' && !asked.length);
    await go('https://www.chess.com/game/live/' + id, 'nobody'); ok('analyse: unknown username is explained', /no player/.test(msg()) && !$('anGo').disabled);
    await go('https://www.chess.com/game/live/12345678', 'Tester99'); ok('analyse: a game that is not found points to the PGN', /PGN/.test(msg()));
    await go('https://www.chess.com/game/live/999999999', 'Tester99'); ok('analyse: variants are refused', /variant/.test(msg()));
    ok('analyse: odd usernames never reach chess.com', (await fetch(B + '/api/chesscom?user=' + encodeURIComponent('../x'))).status === 400);
    await go('hello there'); ok('analyse: nonsense is refused', /isn't a chess.com/.test(msg()));
    await go('1. e4 e5 2. Ke3'); ok('analyse: an illegal move is named', /2\..*Ke3/.test(msg()));
    await go('https://www.chess.com/game/live/' + id, 'tester99');
    ok('analyse: a link opens the review from your side', w.eval('S.moves.join(" ")') === 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#' && w.eval('me.color') === 'b' && w.eval('flipped') && w.eval('curTab') === 'review' && w.eval('S.status') === 'White wins by checkmate' && $('over').style.display === 'none');
    ok('analyse: every tab uses the slim layout', ['moves', 'review'].every(t => { w.tab(t); w.eval('render()'); return w.document.body.classList.contains('rvw'); }) && /White wins by checkmate/.test($('moves').textContent));
    w.goPly(1); ok('analyse: the moves can be stepped through', !!w.document.querySelector('[data-sq=e4] .piece'));
    await w.leaveRoom(); ok('analyse: leaving returns to the main screen and keeps a saved seat', $('lobby').style.display === '' && !w.document.body.classList.contains('ana') && w.localStorage.getItem('lanChess') === seat);
    await go(PGN.replace('Tester99', 'Other')); ok('analyse: asks for the side when it is not clear', $('anSide').style.display === '' && /Someone/.test($('anSidew').textContent));
    $('anSidew').click(); ok('analyse: the chosen side is reviewed', w.eval('me.color') === 'w' && !w.eval('flipped') && $('navPlay').style.display === 'none'); await w.leaveRoom(); fake.close();
    ok('demo: every famous game is legal and ends as it says', w.eval("DEMOS.every(d=>{const g=anParse(d.moves);if(g.error)return false;const b=new Chess();g.moves.forEach(m=>b.move(m));return d.notes.every(n=>n[0]<=g.moves.length)&&(!/Checkmate/.test(d.notes[d.notes.length-1][1])||b.in_checkmate())})"));
    { const hid = $('demos').hidden; $('demoOn').click(); const n = $('demos').children.length; ok('demo: the switch on the main screen shows the games', hid && !$('demos').hidden && n === 6); $('demos').children[3].click(); const start = w.eval('cur()'), t = /13 years old/.test($('review').textContent) && w.eval('me.color') === 'b' && w.eval('S.demo.name') === $('demos').children[3].firstChild.textContent;
      await sleep(5200); ok('demo: a famous game opens and plays itself', n === 6 && start === 0 && t && w.eval('cur()') >= 1 && $('navPlay').title === 'Pause');
      ok('demo: the review names the players instead of saying "you"', /Analysing Fischer.s moves/.test(w.eval("demoText('Analysing your moves…')")) && w.eval("demoText('Your opponent wins your rook')").startsWith('Byrne wins Fischer') && !/\byour?\b/i.test($('review').textContent) && ![...w.document.querySelectorAll('.player')].some(e => /\(you\)/.test(e.textContent)));
      w.goPly(34); ok('demo: stepping through it yourself pauses it, and shows the note', $('navPlay').title === 'Play' && /leaves his queen/.test($('review').textContent));
      $('navPlay').click(); const on = $('navPlay').title === 'Pause'; $('navPlay').click(); ok('demo: play and pause', on && $('navPlay').title === 'Play' && w.eval('cur()') === 34);
      $('navPlay').click(); await w.leaveRoom(); await sleep(100); ok('demo: leaving it returns to the main screen', $('lobby').style.display === '' && !w.document.body.classList.contains('ana')); }
    { const d2 = load(B + '/?analyse=' + encodeURIComponent('Check out this game: https://www.chess.com/game/live/' + id)); await sleep(1200); const q = i => d2.window.document.getElementById(i);
      ok('analyse: a shared link opens the window, filled in', q('analyse').style.display === 'flex' && q('anText').value === 'https://www.chess.com/game/live/' + id && q('anUserRow').style.display === '' && d2.window.location.search === ''); d2.window.close();
      const d3 = load(B + '/?analyse=' + encodeURIComponent('1. e4 e5 2. Nf3')); await sleep(1200); ok('analyse: a shared PGN goes straight to the side question', d3.window.document.getElementById('anSide').style.display === ''); d3.window.close(); }
  }
  console.log('DONE');
  w.close(); process.exit(process.exitCode || 0);
})().catch(e => { console.error('TEST CRASH:', e.message); process.exit(1); });