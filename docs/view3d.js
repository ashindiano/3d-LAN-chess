/* The 2D / 3D switch at the top of every page, and everything 3D (signal-gl.js does the drawing).
 * Boards: the normal squares stay in the page and stay in charge. They are made invisible and tilted with a CSS matrix so
 * that each lies exactly under its 3D square, so clicks, drags, premoves, puzzles and reviews need no code of their own here.
 * Main page: a board behind the panel plays a famous game. Piece pictures elsewhere are swapped for small 3D ones.
 * One board flat between two players stays flat: tilted pieces would be hard to read from the other side. */
let mode3d = true; try { mode3d = localStorage.getItem('lanChess3d') !== '0'; } catch { } // 3D unless you switched it off
document.documentElement.classList.toggle('m3d', mode3d); // before the page shows, so it doesn't flash
const SIG_CALM = matchMedia('(prefers-reduced-motion: reduce)').matches, SIG_TY = .3;
const sigBase = () => innerWidth > 920 && !dual() ? { el: .82, dist: 15.4 } : { el: .93, dist: 16 }; // a lower, closer look where there is room

const sigViews = {}; let sigLost = 0, sigLoop = false, sigPtr = null;

function sigSync() { // called when the view, a setting or the layout changes
  for (const n of [1, 2]) {
    const want = mode3d && !tabletop() && (n === 1 || dual());
    if (want && sigViews[n] === undefined) sigViews[n] = sigView(n);
    const v = sigViews[n], on = !!(want && v), w = $('wrap' + n);
    if (on !== w.classList.contains('sig3d')) { w.classList.toggle('sig3d', on); if (v) v.toggle(on); }
  }
  if (!sigLoop && $$sig().length) { sigLoop = true; requestAnimationFrame(sigFrame); }
}
const $$sig = () => [1, 2].filter(n => sigViews[n] && sigViews[n].on).map(n => sigViews[n]);
let sigLast = 0;
function sigFrame(ms) {
  const vs = $$sig(); if (!vs.length) { sigLoop = false; return; } requestAnimationFrame(sigFrame);
  const raw = (ms - sigLast) / 1000; sigLast = ms; for (const v of vs) if (v.box.offsetWidth) v.frame(ms / 1000 % 1000, Math.min(.05, raw), raw); sigScope(ms);
}

const X = sq => sq.charCodeAt(0) - 100.5, Z = sq => 4.5 - sq[1], sigYaw = (t, c) => t === 'n' ? (c === 'w' ? .5 : Math.PI - .5) : t === 'b' ? (c === 'w' ? 1 : -2) : 0;
function sigCast(R) { // the pieces on one 3D board: they glide, burst or appear to match a position
  let pieces = [], rip = 0;
  const hit = (x, z, amp) => { R.rip.set([x, z, 0, SIG_CALM ? amp * .3 : amp], rip * 4); rip = (rip + 1) % 6; };
  const spawn = (w, wait) => pieces.push({ ...w, x: X(w.sq), y: 0, z: Z(w.sq), yaw: sigYaw(w.t, w.c), form: 0, wait, burst: 0, exc: 0, lift: 0, seed: Math.random(), mv: null });
  return {
    clear() { pieces = []; }, shown: () => pieces.filter(p => !(p.wait > 0)),
    match(want, anim) { // want: [{sq, c, t}]
      const free = new Set(pieces.filter(p => !p.dying)); let open = [];
      for (const w of want) { const p = [...free].find(p => p.sq === w.sq && p.t === w.t && p.c === w.c); if (p) free.delete(p); else open.push(w); }
      if (open.length > 12) { pieces = []; for (const w of want) spawn(w, anim && !SIG_CALM ? (Math.abs(X(w.sq)) + 3.5 - Math.abs(Z(w.sq))) * .08 : 0); return; } // a different game
      let arrive = 0;
      for (const same of [true, false]) open = open.filter(w => { // the same kind first, then a pawn that promoted
        const p = [...free].filter(p => p.c === w.c && (!same || p.t === w.t)).sort((a, b) => Math.hypot(X(w.sq) - a.x, Z(w.sq) - a.z) - Math.hypot(X(w.sq) - b.x, Z(w.sq) - b.z))[0]; if (!p) return true;
        free.delete(p); p.sq = w.sq; const far = Math.hypot(X(w.sq) - p.x, Z(w.sq) - p.z), dur = !anim ? 0 : SIG_CALM ? .15 : .16 + far * .05; arrive = Math.max(arrive, dur);
        const end = () => { if (p.t !== w.t) { p.t = w.t; p.yaw = sigYaw(w.t, w.c); p.form = anim ? .25 : 1; } if (anim) { p.exc = 1; hit(p.x, p.z, 1); R.spark(p.x, .05, p.z, COL[p.c], 70, 1.7); } };
        p.mv = { x: p.x, y: p.y, z: p.z, X: X(w.sq), Z: Z(w.sq), t: 0, dur, h: far < .8 ? 0 : p.t === 'n' ? .9 : .25, end }; return false;
      });
      for (const p of free) { p.dying = true; p.hold = arrive * .85; p.fast = !anim; }
      for (const w of open) spawn(w, 0);
    },
    step(dt, { anim, danger, chosen, held, at }) {
      const ease = k => 1 - Math.exp(-dt * k);
      for (const p of pieces) {
        if (p.wait > 0) { p.wait -= dt; continue; }
        p.form = anim ? Math.min(1, p.form + dt * (SIG_CALM ? 5 : 1.2)) : 1; p.exc *= Math.exp(-dt * 3.2); if (p.sq === danger && !p.dying) p.exc = Math.max(p.exc, .45);
        if (p.dying) { if ((p.hold -= dt) > 0) continue; if (!p.burst && !p.fast) { hit(p.x, p.z, 1.8); R.spark(p.x, .1, p.z, COL[p.c], 220, 1.8); if (!SIG_CALM) R.kick = 1; } p.burst = p.fast ? 1 : Math.min(1, p.burst + .0001 + dt / (SIG_CALM ? .3 : 1.4)); continue; }
        if (p.mv) { const m = p.mv; m.t = m.dur ? Math.min(1, m.t + dt / m.dur) : 1; const e = m.t * m.t * (3 - 2 * m.t); p.x = lerp(m.x, m.X, e); p.z = lerp(m.z, m.Z, e); p.y = m.y * (1 - e) + Math.sin(m.t * Math.PI) * m.h; if (m.dur && !SIG_CALM) R.spark(p.x, p.y + .15, p.z, COL[p.c], 3, .35); if (m.t === 1) { p.mv = null; p.lift = 0; m.end(); } continue; }
        const grab = held && p.sq === held, q = grab ? at() : [X(p.sq), Z(p.sq)], k = ease(grab ? 30 : 14); p.x += (q[0] - p.x) * k; p.z += (q[1] - p.z) * k;
        p.lift += ((grab ? .3 : chosen && chosen.has(p.sq) ? .2 : 0) - p.lift) * ease(14); p.y = p.lift;
      }
      pieces = pieces.filter(p => p.burst < 1);
      for (let i = 0; i < 6; i++) if ((R.rip[i * 4 + 2] += dt) > 4) R.rip[i * 4 + 3] = 0;
      R.kick *= Math.exp(-dt * 6);
    }
  };
}

function sigView(n) {
  const bd = $(n === 1 ? 'board' : 'board2'), box = bd.parentNode, wrap = $('wrap' + n), sfx = n === 1 ? '' : '2', cv = document.createElement('canvas'), ac = new AbortController(), sig = { signal: ac.signal };
  cv.className = 'sigcv'; cv.setAttribute('aria-hidden', 'true'); let R = null; try { R = signalRenderer(cv); } catch (e) { console.warn('3D board:', e.message); } if (!R) return null;
  box.insertBefore(cv, box.firstChild);
  cv.addEventListener('webglcontextlost', () => { // phones do this to pages in the background: flat colours for a moment, then a fresh 3D board
    ac.abort(); cv.remove(); v.toggle(false); wrap.classList.remove('sig3d'); sigViews[n] = null; if (++sigLost < 6) setTimeout(() => { sigViews[n] = undefined; sigSync(); }, 1000);
  });
  const flat = [bd, $('rvArrows' + sfx)], badge = $('rvBadge' + sfx), goal = [0, 0, 0, 0];
  let cells = [], seen = null, flip = null, slow = 0, az = 0, el = sigBase().el, zoom = 1, css = '', reached = '';
  const look = { az: 0, el: 0, zoom: 1, s: 1, x: 0, y: 0 }, now = { s: 1, x: 0, y: 0 }, fingers = new Map(); let turned = 0, spot = [0, 0]; // how far you have turned the scene; s, x, y: enlarged and moved by two fingers
  const cast = sigCast(R);

  function read() { // the squares were repainted: match the 3D pieces to them
    const anim = lookPrefs(n).anim, want = []; cells = [...bd.children].map(e => ({ e, sq: e.dataset.sq, i: X(e.dataset.sq) + 3.5 + (e.dataset.sq[1] - 1) * 8, legal: !!e.querySelector('.dot,.ring'), img: e.querySelector('.piece') }));
    if (!cells.length) { cast.clear(); return; }
    for (const c of cells) if (c.img) { const m = /([wb])([KQRBNP])\.svg/.exec(c.img.getAttribute('src')); want.push({ sq: c.sq, c: m[1], t: m[2].toLowerCase() }); }
    const f = cells[0].sq === 'h1'; if (flip === null) az = f ? Math.PI : 0; flip = f; reached = '';
    cast.match(want, anim);
  }
  function reach() { // a tall piece covers squares behind it: stretch its (invisible) picture so the whole body can be grabbed
    const key = az.toFixed(1) + el.toFixed(1) + zoom.toFixed(1); if (key === reached) return; reached = key; const s = flip ? -1 : 1, ex = R.eye[0] * s, ey = R.eye[1], ez = R.eye[2] * s;
    cells.forEach(c => {
      c.e.style.zIndex = Math.round(400 - Math.hypot(X(c.sq) * s - ex, Z(c.sq) * s - ez) * 8) + (c.legal ? 400 : 0); // nearer squares on top, legal ones first
      if (!c.img) return; const t = /[KQRBNP](?=\.svg)/.exec(c.img.getAttribute('src'))[0].toLowerCase(), h = PIECE_H[t] * .92, k = h / (ey - h);
      const dx = (X(c.sq) * s - ex) * k, dy = (Z(c.sq) * s - ez) * k, len = Math.hypot(dx, dy) + .25;
      Object.assign(c.img.style, { left: '24%', width: '52%', top: (75 - len * 100) + '%', height: len * 100 + '%', transformOrigin: '50% ' + (len - .25) / len * 100 + '%', rotate: Math.atan2(dx, -dy) + 'rad' });
    });
  }
  function tilt() { // the matrix that lays the flat board onto the 3D one
    const B = bd.offsetWidth, W = cv.clientWidth, Hh = cv.clientHeight, m = R.vp, s = flip ? -1 : 1, k = 8 * s / B, C = i => [m[i] * k, m[8 + i] * k, m[12 + i] - 4 * s * (m[i] + m[8 + i])], x = C(0), y = C(1), w = C(3), d = w[2], o = [];
    for (const c of [0, 1, 2]) { if (c === 2) o.push(0, 0, 1, 0); o.push(((x[c] + w[c]) / 2 * W - spot[0] * w[c]) / d, ((w[c] - y[c]) / 2 * Hh - spot[1] * w[c]) / d, 0, w[c] / d); }
    const t = 'matrix3d(' + o.map(v => +v.toFixed(9)).join(',') + ')'; if (t !== css) { css = t; for (const e of flat) { e.style.transformOrigin = '0 0'; e.style.transform = t; } }
    if (badge.style.display !== 'none') { badge.style.transformOrigin = -badge.offsetLeft + 'px ' + -badge.offsetTop + 'px'; badge.style.transform = t + ' translate(-70%,-30%)'; }
  }
  function floor(e, y) { // where the pointer meets the plane at height y
    const b = cv.getBoundingClientRect(), d = R.ray((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height), k = (y - R.eye[1]) / d[1]; return [clamp(R.eye[0] + d[0] * k, -4.6, 4.6), clamp(R.eye[2] + d[2] * k, -4.6, 4.6)];
  }
  const inside = e => { const b = cv.getBoundingClientRect(); return e.clientX >= b.left && e.clientX < b.right; }; // two boards share the window
  const scene = e => v.on && box.offsetWidth && inside(e) && ([cv, box, wrap, $('game'), document.body, document.documentElement].includes(e.target) || bd.contains(e.target));
  const turnedView = () => { document.documentElement.classList.toggle('turned', $$sig().some(x => x.turned())); };
  // One finger or the mouse, anywhere but on a piece you can move, turns the scene. Two fingers, anywhere on it, work like a map:
  // pinch to zoom at that spot, slide to move the board, twist to turn it. The wheel zooms too.
  let two = false, grip = null, twist = 0; // two: this touch became a two-finger one; twist: turned so far, true once it is clearly meant
  const hold = () => { const [a, b] = [...fingers.values()], dx = b[0] - a[0], dy = b[1] - a[1]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.max(20, Math.hypot(dx, dy)), a: Math.atan2(dy, dx) }; };
  addEventListener('pointerdown', e => {
    if (!inside(e)) return; if (!v.on) { $('ghost').style.opacity = ''; return; } $('ghost').style.opacity = 0; sigPtr = e;
    const touch = e.pointerType === 'touch'; if (e.button || drag && !touch) return;
    if (!scene(e) && !(touch && fingers.size && !e.target.closest('button,input,textarea,select,a'))) return;
    if (!fingers.size) { turned = 0; two = false; } fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size < 2) return;
    two = true; turned = 99; grip = hold(); twist = 0;
    if (drag) { const on = drag.on; drag = null; $('ghost').style.display = 'none'; if (on) { sel = null; legal = []; if (S && S.fen) render(); } } // it was never about the piece under the finger
  }, sig);
  addEventListener('pointermove', e => {
    if (drag && drag.id === e.pointerId) sigPtr = e; const p = fingers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (!two) {
      if (drag) return; turned += Math.hypot(dx, dy); if (turned < 8) return;
      look.az -= dx * .006; look.el = clamp(look.el + dy * .005, .25 - sigBase().el, 1.5 - sigBase().el);
    } else {
      if (fingers.size < 2) return; // the last finger leaving
      const g = hold(), b = box.getBoundingClientRect(), s = clamp(look.s * g.d / grip.d, .6, 5), k = s / look.s, lim = b.width * s * .6, mid = b.width * (s - 1) / 2, da = Math.atan2(Math.sin(g.a - grip.a), Math.cos(g.a - grip.a));
      look.x = clamp(g.x - b.left - (grip.x - b.left - look.x) * k, -lim - mid, lim - mid); look.y = clamp(g.y - b.top - (grip.y - b.top - look.y) * k, -lim - mid, lim - mid); look.s = s;
      if (twist === true) look.az += da; else if (Math.abs(twist += da) > .14) twist = true;
      grip = g;
    }
    turnedView();
  }, sig);
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (!fingers.delete(e.pointerId)) return; if (fingers.size > 1) grip = hold(); if (turned >= 8) { noClick = true; setTimeout(() => noClick = false, 0); } }, sig);
  addEventListener('click', e => { if (noClick && v.on && bd.contains(e.target)) e.stopPropagation(); }, { capture: true, signal: ac.signal });
  addEventListener('wheel', e => { if (!scene(e)) return; if (innerWidth <= 920) return; e.preventDefault(); look.zoom = clamp(look.zoom * Math.exp(e.deltaY * .001), .5, 1.6); turnedView(); }, { passive: false, signal: ac.signal });

  const v = {
    on: false, box, R,
    turned: () => !!(look.az || look.el || look.zoom !== 1 || look.s !== 1 || look.x || look.y), straighten() { look.az = Math.atan2(Math.sin(look.az), Math.cos(look.az)); const k = flip ? Math.PI : 0; az = k + Math.atan2(Math.sin(az - k), Math.cos(az - k)); look.az = look.el = look.x = look.y = 0; look.zoom = look.s = 1; turnedView(); },
    toggle(on) { v.on = on; css = ''; seen = null; cast.clear(); flip = null; if (!on) { for (const e of flat) e.style.transform = e.style.transformOrigin = ''; badge.style.transform = badge.style.transformOrigin = ''; if (S && S.fen) render(); } },
    frame(t, dt, raw) {
      if (bd.firstChild !== seen) { seen = bd.firstChild; read(); } if (!cells.length) return;
      if (!R.lite && raw < .5) { slow = raw > .034 ? slow + 1 : Math.max(0, slow - 1); if (slow > 60) { slow = 0; R.slower(); } } // a struggling device drops the glow
      const ease = k => 1 - Math.exp(-dt * k), held = drag && drag.on && drag.bd === bd ? drag.from : null, hints = !wrap.classList.contains('nolegal');
      const chosen = new Set(boardOk(bd) ? [sel] : [W.sel]); let danger = null;
      for (const c of cells) {
        const k = c.e.classList, on = x => k.contains(x); if (on('check')) danger = c.sq;
        goal[0] = c.legal && hints ? 1 : 0; goal[1] = chosen.has(c.sq) || on('pzok') ? 1 : on('hl') ? .4 : 0; goal[2] = on('check') || on('pzbad') ? 1 : on('pre') ? .55 : 0; goal[3] = on('hover') || on('pzhint') ? 1 : 0;
        for (let j = 0; j < 4; j++) R.sq[c.i * 4 + j] += (goal[j] - R.sq[c.i * 4 + j]) * ease(12);
      }
      cast.step(dt, { anim: lookPrefs(n).anim, danger, chosen, held: sigPtr && held, at: () => floor(sigPtr, .2) });
      const base = sigBase(), k = ease(8), still = SIG_CALM || held || fingers.size ? 0 : 1, A = (flip ? Math.PI : 0) + look.az + still * Math.sin(t * .31) * .03, E = clamp(base.el + look.el + still * Math.sin(t * .23) * .012, .25, 1.5);
      az += (A - az) * k; el += (E - el) * k; zoom += (look.zoom - zoom) * k; // it floats: a slow drift, never quite still
      const a = cv.getBoundingClientRect(), b = box.getBoundingClientRect(); spot = [b.left - a.left, b.top - a.top]; const q = ease(fingers.size ? 40 : 12); for (const i in now) now[i] += (look[i] - now[i]) * q;
      R.stage = { x: spot[0] + now.x, y: spot[1] + now.y, size: b.width * now.s };
      R.resize(); R.camera(az, el, base.dist * zoom, SIG_TY + still * Math.sin(t * .5) * .05); reach(); tilt(); R.draw(t, dt, cast.shown());
    }
  };
  return v;
}

function sigSound(san, by) { // each square's own two tones: file in the left ear, rank in the right
  const n = dual() && !tabletop() && (by || (cur() % 2 ? 'w' : 'b')) === 'b' ? 2 : 1; if (!sigViews[n] || !sigViews[n].on) return false;
  if (!(prefs.sound || dual() && prefs2.sound)) return true;
  const to = san.startsWith('O-O') ? (san.startsWith('O-O-O') ? 'c' : 'g') + (cur() % 2 ? 1 : 8) : (san.match(/[a-h][1-8]/g) || ['e4']).pop(), f = [120 * (to.charCodeAt(0) - 96), 120 * to[1]];
  const take = san.includes('x'), check = /[+#]/.test(san), rate = AC.sampleRate, len = Math.round(rate * .9), b = AC.createBuffer(2, len, rate);
  for (const c of [0, 1]) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < len; i++) { const t = i / rate; d[i] = Math.sin(TAU * f[c] * t + c * .6) * Math.min(1, t * 200) * Math.exp(-t * 6) * .16; if (check) d[i] += Math.sin(TAU * 960 * t) * Math.exp(-t * 9) * .1 * (.5 + .5 * Math.sin(TAU * 14 * t)); if (take) { l += (Math.random() * 2 - 1 - l) * .4 * Math.exp(-t * 7); d[i] += l * Math.exp(-t * 6) * .4; } } }
  const s = AC.createBufferSource(); s.buffer = b; sigTone(to, f); s.connect(sigOut()); s.start(); return true;
}

/* ---------- the scope: every sample of the sound is a dot, left ear across, right ear up ---------- */
let sigAn = null, sigScopeTill = 0; const sigBuf = [new Float32Array(2048), new Float32Array(2048)];
function sigOut() {
  if (!sigAn) { const g = AC.createGain(), sp = AC.createChannelSplitter(2); sigAn = { g, ch: [0, 1].map(c => { const a = AC.createAnalyser(); a.fftSize = 2048; sp.connect(a, c); return a; }) }; g.connect(sp); g.connect(AC.destination); }
  return sigAn.g;
}
function sigTone(sq, f) { const e = $('scopeTxt'); if (e) e.innerHTML = '<b>' + sq + '</b> left ' + f[0] + ', right ' + f[1] + ' Hz'; sigScopeTill = performance.now() + 2500; }
function sigScope(ms) {
  const c = $('scope'), n = c ? Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1)) : 0; if (!n || c.height === n && ms > sigScopeTill) return; if (c.height !== n) c.width = c.height = n;
  const x = c.getContext('2d'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 0, n, n); x.globalCompositeOperation = 'source-over'; x.fillStyle = '#22343b'; x.fillRect(n / 2, 0, 1, n); x.fillRect(0, n / 2, n, 1);
  if (!sigAn) return; sigAn.ch.forEach((a, i) => a.getFloatTimeDomainData(sigBuf[i])); x.globalCompositeOperation = 'lighter'; x.fillStyle = 'rgba(79,214,148,.55)'; const s = Math.max(1.2, n / 220); let top = 0; for (const b of sigBuf) for (let i = 0; i < 2048; i += 3) top = Math.max(top, Math.abs(b[i])); const k = top > .003 ? n * .44 / top : 0; // keeps its size while the sound fades
  for (let i = 0; i < 2048; i++) x.fillRect(n / 2 + sigBuf[0][i] * k - s / 2, n / 2 - sigBuf[1][i] * k - s / 2, s, s);
}

/* ---------- the switch ---------- */
function can3d() { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return false; const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return true; }
function set3d(on, keep) {
  if (on && !can3d()) { on = false; if (keep) toast("This browser can't show the 3D view"); }
  mode3d = on; if (keep) localStorage.setItem('lanChess3d', on ? '1' : '0');
  document.documentElement.classList.toggle('m3d', on); $('viewSw').classList.toggle('on', on); $('viewSw').setAttribute('aria-checked', on);
  document.querySelector('meta[name=theme-color]').content = on ? '#050708' : '#302e2b';
  sigIcons(); sigSync(); homeSync(); if (!on) $('lobby').style.transform = '';
}

function sigIcons() { // small 3D pictures of the twelve pieces, for avatars, captures, choices and results
  let st = $('sigIcons'); if (st || !mode3d) return; const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;left:-999px;top:0;width:112px;height:112px'; document.body.append(cv);
  try {
    const R = signalRenderer(cv), out = document.createElement('canvas'), x = out.getContext('2d', { willReadFrequently: true }); let css = ''; if (!R) return; R.board = false;
    for (const c of 'wb') for (const t in OUTLINE) {
      const h = PIECE_H[t]; R.camera(0, .3, h * 1.9 + 1.1, h * .5); R.draw(.1, 0, [{ t, c, x: 0, y: 0, z: 0, yaw: t === 'n' ? (c === 'w' ? .3 : Math.PI - .3) : sigYaw(t, c), form: 1, burst: 0, exc: 0, seed: .6 }]);
      out.width = cv.width; out.height = cv.height; x.drawImage(cv, 0, 0); const im = x.getImageData(0, 0, out.width, out.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) { const m = Math.max(d[i], d[i + 1], d[i + 2]), a = clamp((m - 14) / 190, 0, 1); for (let j = 0; j < 3; j++) d[i + j] = m ? d[i + j] / m * 255 : 0; d[i + 3] = a * 255; } // glow on black -> see-through
      x.putImageData(im, 0, 0); css += '.m3d img[src$="' + c + t.toUpperCase() + '.svg"]:not(.piece):not(#ghost){content:url(' + out.toDataURL() + ')}\n';
    }
    st = document.createElement('style'); st.id = 'sigIcons'; st.textContent = css; document.head.append(st);
  } catch (e) { console.warn('3D icons:', e.message); } finally { const g = cv.getContext('webgl2'), l = g && g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); cv.remove(); }
}

/* ---------- main page: Morphy's Opera Game (Paris, 1858) plays behind the panel ---------- */
const HOME_GAME = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(' ');
let home = null, homeRun = false, homeLost = 0;
function homeSync() {
  if (!mode3d || homeRun) return;
  if (!home) {
    const cv = document.createElement('canvas'); cv.id = 'home3d'; cv.setAttribute('aria-hidden', 'true'); let R = null; document.body.prepend(cv); try { R = signalRenderer(cv); } catch { } if (!R) return cv.remove();
    const h = home = { cv, R, cast: sigCast(R), g: new Chess(), ply: 0, next: 3.5, last: 0, slow: 0 };
    cv.addEventListener('webglcontextlost', () => { cv.remove(); if (home === h) home = null; if (++homeLost < 6) setTimeout(homeSync, 1000); });
  }
  homeRun = true; requestAnimationFrame(homeFrame);
}
function homeFrame(ms) {
  const h = home; if (!h || !mode3d) { homeRun = false; if (h) h.cv.style.display = 'none'; return; } requestAnimationFrame(homeFrame);
  const on = $('lobby').style.display !== 'none'; h.cv.style.display = on ? '' : 'none'; const raw = (ms - h.last) / 1000, dt = Math.min(.05, raw), t = ms / 1000; h.last = ms; if (!on) return;
  if (!h.R.lite && raw < .5) { h.slow = raw > .034 ? h.slow + 1 : Math.max(0, h.slow - 1); if (h.slow > 60) { h.slow = 0; h.R.slower(); } }
  const set = () => h.cast.match(h.g.SQUARES.map(sq => { const p = h.g.get(sq); return p && { sq, c: p.color, t: p.type }; }).filter(Boolean), true);
  if (!h.set) { h.set = true; set(); }
  if ((h.next -= dt) < 0 && !SIG_CALM) { if (h.ply < HOME_GAME.length) { h.g.move(HOME_GAME[h.ply++]); h.next = h.ply === HOME_GAME.length ? 7 : 2.1; } else { h.g = new Chess(); h.ply = 0; h.next = 4; } set(); }
  const lm = h.g.history({ verbose: true }).pop(), R = h.R, k = 1 - Math.exp(-dt * 8); let danger = null;
  if (h.g.in_check()) danger = h.g.SQUARES.find(s => { const p = h.g.get(s); return p && p.type === 'k' && p.color === h.g.turn(); });
  for (let i = 0; i < 64; i++) { const sq = 'abcdefgh'[i % 8] + ((i >> 3) + 1), a = lm && lm.to === sq ? 1 : 0, b = lm && lm.from === sq ? .5 : 0, c = danger === sq ? 1 : 0; R.sq[i * 4] += (0 - R.sq[i * 4]) * k; R.sq[i * 4 + 1] += (Math.max(a, b) - R.sq[i * 4 + 1]) * k; R.sq[i * 4 + 2] += (c - R.sq[i * 4 + 2]) * k; }
  h.cast.step(dt, { anim: true, danger });
  const wide = innerWidth >= 1200; R.shift = wide ? -.46 : 0; R.resize(); R.camera(.55 + (SIG_CALM ? 0 : t * .05), .56, wide ? 14.5 : 11, wide ? .3 : 0); R.draw(t % 1000, dt, h.cast.shown());
}
if (matchMedia('(hover: hover) and (pointer: fine)').matches && !SIG_CALM) addEventListener('pointermove', e => { // the panel leans towards the pointer
  if (!mode3d || $('lobby').style.display === 'none') return; $('lobby').style.transform = 'perspective(1500px) rotateY(' + ((e.clientX / innerWidth - .5) * 5).toFixed(2) + 'deg) rotateX(' + ((.5 - e.clientY / innerHeight) * 4).toFixed(2) + 'deg)';
});
