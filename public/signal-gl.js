/* Signal: the renderer. Everything on the board is a cloud of glowing dots, drawn with plain WebGL2 (no library).
 * World: one square = 1 unit, the board is centred on 0,0, White sits at +z, y is up. */
const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const PIECE_H = { p: .82, r: .95, n: 1.24, b: 1.24, q: 1.42, k: 1.62 };

/* ---------- shapes: outline [radius, height], spun round the axis ---------- */
const ball = (r, y, from = -1.2, n = 9) => Array.from({ length: n }, (_, i) => { const a = lerp(from, Math.PI / 2, i / (n - 1)); return [Math.max(0, r * Math.cos(a)), y + r * Math.sin(a)]; });
const foot = k => [[0, 0], [.33 * k, 0], [.34 * k, .05], [.31 * k, .1], [.25 * k, .13], [.24 * k, .17]];
const OUTLINE = {
  p: [...foot(.92), [.13, .28], [.095, .43], [.17, .47], [.17, .5], [.09, .53], ...ball(.155, .665)],
  r: [...foot(1), [.18, .28], [.155, .6], [.17, .66], [.24, .7], [.245, .93], [.18, .93], [.17, .82], [0, .82]],
  n: [...foot(1), [.24, .24], [.2, .3], [0, .3]],
  b: [...foot(1), [.14, .32], [.1, .62], [.19, .67], [.19, .7], [.1, .73], [.16, .82], [.175, .91], [.13, 1.03], [.05, 1.13], ...ball(.045, 1.18)],
  q: [...foot(1.08), [.16, .34], [.11, .78], [.2, .84], [.2, .87], [.12, .91], [.15, 1.05], [.24, 1.25], [.16, 1.22], [.1, 1.29], ...ball(.06, 1.35)],
  k: [...foot(1.08), [.17, .34], [.125, .82], [.22, .88], [.22, .92], [.13, .96], [.16, 1.1], [.21, 1.28], [.17, 1.33], [.05, 1.38], [0, 1.39]]
};
const HORSE = [[-.24, .28], [-.28, .5], [-.24, .78], [-.13, 1.0], [-.05, 1.09], [-.02, 1.24], [.06, 1.1], [.15, 1.01], [.27, .85], [.38, .71], [.35, .61], [.26, .58], [.15, .67], [.06, .65], [.05, .57], [.13, .45], [.21, .28]];

function pieceCloud(type) { // -> dots (x y z, normal, 3 random numbers, kind) and a solid hull that dims what is behind
  const V = [], hull = [], idx = [], O = OUTLINE[type], rnd = Math.random;
  const dot = (x, y, z, nx, ny, nz, kind) => { const l = Math.hypot(nx, ny, nz) || 1; V.push(x, y, z, nx / l, ny / l, nz / l, rnd(), rnd(), rnd(), kind); };
  const gone = (a, y) => type === 'r' ? y > .84 && Math.sin(a * 5) > .35 // battlements
    : type === 'q' ? y > 1.1 && y < 1.27 && Math.sin(a * 8) > .75 - (y - 1.1) * 4 // crown
      : type === 'b' ? Math.abs(y - .93 - Math.cos(a) * .35 * .16) < .022 && Math.cos(a) > -.2 : false; // the cut in the mitre
  for (let i = 1; i < O.length; i++) {
    const [r0, y0] = O[i - 1], [r1, y1] = O[i], len = Math.hypot(r1 - r0, y1 - y0); if (len < 1e-4) continue;
    const nr = (y1 - y0) / len, ny = -(r1 - r0) / len;
    const n = Math.round((r0 + r1) / 2 * len * 5600);
    for (let k = 0; k < n; k++) { const t = rnd(), a = rnd() * TAU, r = lerp(r0, r1, t), y = lerp(y0, y1, t); if (!gone(a, y)) dot(r * Math.cos(a), y, r * Math.sin(a), nr * Math.cos(a), ny, nr * Math.sin(a), 0); }
  }
  const radiusAt = y => { let r = 0; for (let i = 1; i < O.length; i++) { const [r0, y0] = O[i - 1], [r1, y1] = O[i]; if (y1 > y0 && y >= y0 && y <= y1) r = Math.max(r, lerp(r0, r1, (y - y0) / (y1 - y0))); } return r; };
  const top = O[O.length - 1][1];
  for (let y = .02; y < top; y += .032) { // scan lines
    const r = radiusAt(y), n = Math.round(r * 270), sl = radiusAt(y - .015) - radiusAt(y + .015);
    for (let k = 0; k < n; k++) { const a = k / n * TAU; if (!gone(a, y)) dot(r * Math.cos(a), y, r * Math.sin(a), Math.cos(a), clamp(sl / .03, -2, 2), Math.sin(a), 1); }
  }
  const spine = type === 'n' ? .3 : top - .05;
  for (let y = .06; y < spine; y += .007) dot(0, y, 0, 0, 0, 1, 2);
  for (let y = .1; y < spine; y += .075) { const r = radiusAt(y) * .42; for (let k = 0; k < 36; k++) { const a = k / 36 * TAU; dot(r * Math.cos(a), y + Math.cos(a * 2) * .012, r * Math.sin(a), 0, 1, 0, 2); } }

  const SEG = 20, keep = O.map(([r, y]) => [r * .97, y]);
  keep.forEach(([r, y]) => { for (let s = 0; s < SEG; s++) hull.push(r * Math.cos(s / SEG * TAU), y, r * Math.sin(s / SEG * TAU)); });
  for (let i = 0; i < keep.length - 1; i++) for (let s = 0; s < SEG; s++) { const a = i * SEG + s, b = i * SEG + (s + 1) % SEG, c = a + SEG, d = b + SEG; idx.push(a, c, b, b, c, d); }

  if (type === 'k') for (const [cx, cy, w, h] of [[0, 1.52, .04, .15], [0, 1.55, .13, .04]]) for (let k = 0; k < 240; k++) {
    const s = Math.floor(rnd() * 4), u = rnd() * 2 - 1, z = (rnd() * 2 - 1) * .035; // the cross: the four long sides of two bars
    if (s < 2) dot(cx + (s ? w : -w), cy + u * h, z, s ? 1 : -1, 0, 0, 1); else dot(cx + u * w, cy + (s === 2 ? h : -h), z, 0, s === 2 ? 1 : -1, 0, 1);
  }
  if (type === 'n') {
    const edge = (x, y) => { let d = 9; HORSE.forEach(([x1, y1], i) => { const [x2, y2] = HORSE[(i + 1) % HORSE.length], t = clamp(((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2), 0, 1); d = Math.min(d, Math.hypot(x - lerp(x1, x2, t), y - lerp(y1, y2, t))); }); return d; };
    const row = y => { const xs = []; HORSE.forEach(([x1, y1], i) => { const [x2, y2] = HORSE[(i + 1) % HORSE.length]; if ((y1 > y) !== (y2 > y)) xs.push(lerp(x1, x2, (y - y1) / (y2 - y1))); }); return xs.sort((a, b) => a - b); };
    const depth = (x, y) => { const q = 1 - Math.min(1, edge(x, y) / .13); return (.13 + Math.max(0, .5 - y) * .25) * Math.sqrt(1 - q * q); };
    const skin = (x, y, kind) => { const e = .012, z = depth(x, y), gx = (depth(x + e, y) - depth(x - e, y)) / (2 * e), gy = (depth(x, y + e) - depth(x, y - e)) / (2 * e); for (const s of [1, -1]) dot(x, y, s * z, -gx, -gy, s, kind); };
    const inside = (x, y) => { const xs = row(y); for (let i = 0; i + 1 < xs.length; i += 2) if (x > xs[i] && x < xs[i + 1]) return true; return false; };
    for (let k = 0; k < 1700; k++) { const x = lerp(-.29, .39, rnd()), y = lerp(.28, 1.24, rnd()); if (inside(x, y)) skin(x, y, 0); }
    for (let y = .3; y < 1.23; y += .04) { const xs = row(y); for (let i = 0; i + 1 < xs.length; i += 2) for (let x = xs[i] + .002; x < xs[i + 1]; x += .02) skin(x, y, 1); }
    HORSE.forEach(([x1, y1], i) => { const [x2, y2] = HORSE[(i + 1) % HORSE.length], n = Math.hypot(x2 - x1, y2 - y1) / .01; for (let k = 0; k < n; k++) dot(lerp(x1, x2, k / n), lerp(y1, y2, k / n), 0, y2 - y1, x1 - x2, 0, 1); });
    const back = [[-.05, .3], [-.12, .5], [-.1, .75], [0, .93], [.14, .85], [.28, .7]]; // neck bones, then the skull
    for (let i = 1; i < back.length; i++) for (let k = 0; k < 24; k++) dot(lerp(back[i - 1][0], back[i][0], k / 24), lerp(back[i - 1][1], back[i][1], k / 24), 0, 0, 0, 1, 2);
    for (let k = 0; k < 26; k++) for (const s of [1, -1]) dot(.09 + .028 * Math.cos(k / 26 * TAU), .9 + .028 * Math.sin(k / 26 * TAU), s * .11, 0, 0, s, 2); // eyes
    for (let y = .29; y < 1.2; y += .05) { const a = row(y), b = row(Math.min(1.235, y + .05)); if (a.length < 2 || b.length < 2) continue; const o = hull.length / 3; hull.push(a[0], y, 0, a[a.length - 1], y, 0, b[0], y + .05, 0, b[b.length - 1], y + .05, 0); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o, o + 2, o + 1, o + 1, o + 2, o + 3); }
  }
  return { dots: new Float32Array(V), hull: new Float32Array(hull), idx: new Uint16Array(idx) };
}

/* ---------- shaders ---------- */
const HEAD = '#version 300 es\nprecision highp float;\n';
const POINT = `
uniform mat4 uVP; uniform float uPx; out vec3 vC;
void put(vec3 p, float size, vec3 c){
  gl_Position = uVP * vec4(p, 1.); float s = size * uPx / gl_Position.w;
  gl_PointSize = max(s, 1.5) + .5; vC = c * min(1., s * s / 2.25 + .2);
}`;
const SH = {
  dotF: HEAD + `in vec3 vC; out vec4 o; void main(){ vec2 d = gl_PointCoord * 2. - 1.; float r = dot(d, d); if (r > 1.) discard; o = vec4(vC * (1. - smoothstep(.35, 1., r)), 1.); }`,
  board: HEAD + POINT + `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aQ; // x z square phase | local x z, light, random
uniform vec4 uSq[64]; uniform vec4 uRip[6]; uniform float uT;  // square: legal, glow, danger, cursor
void main(){
  int i = int(aP.z); vec4 q = uSq[i]; float f = float(i % 8) + 1., r = float(i / 8) + 1., s = aP.w * 6.28318;
  vec3 g = vec3(aP.x, 0., aP.y); float wave = 0.;
  for (int k = 0; k < 6; k++){ vec4 R = uRip[k]; if (R.w <= 0.) continue; float d = distance(aP.xy, R.xy) - R.z * 4.5; wave += R.w * exp(-d * d * 5.) * exp(-R.z * 1.5) * sin(d * 9.); }
  g.y += wave * .3 + .008 * sin(uT * .9 + aP.x * 1.7 + aP.y * 1.3);
  // the figure this square's two tones draw: left ear across, right ear up the board
  vec3 fig = vec3(aP.x - aQ.x + .4 * sin(f * s + uT * .6), .07 + .05 * sin(s + uT * 1.7), aP.y - aQ.y - .4 * sin(r * s));
  vec3 p = mix(g, fig, q.x);
  float rim = smoothstep(.40, .47, max(abs(aQ.x), abs(aQ.y)));
  vec3 c = vec3(.50, .62, .66) * (aQ.z > .5 ? .30 : .035 + .10 * rim) * (.7 + .6 * aQ.w);
  c += vec3(.6, .85, .9) * abs(wave) * 1.3;
  c = mix(c, vec3(.36, 1., .66) * .85, q.x);
  c += vec3(.36, 1., .66) * q.y * (.12 + .5 * rim) + vec3(1., .12, .2) * q.z * (.6 + .4 * sin(uT * 7.)) + vec3(.9, 1., .95) * q.w * (rim * 1.1 + .06 + q.x * .5);
  put(p, .0145 + .005 * q.x, c * 1.15);
}`,
  piece: HEAD + POINT + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aR; // 3 random, kind
uniform vec3 uAt, uEye, uCol, uCore; uniform vec4 uFx; uniform vec2 uYaw; uniform float uT; // fx: form, burst, excite, seed
vec3 turn(vec3 v){ return vec3(v.x * uYaw.x + v.z * uYaw.y, v.y, -v.x * uYaw.y + v.z * uYaw.x); }
void main(){
  vec3 n = turn(aN), p = turn(aP), h = aR.xyz * 2. - 1.; float form = uFx.x, b = uFx.y, ex = uFx.z;
  p += n * ex * (.022 * sin(aP.y * 38. - uT * 22.) + .014 * h.x);               // ringing, like a struck string
  float late = clamp(form * 1.6 - aP.y * .4, 0., 1.);                           // drawn from the base up
  p = mix(vec3(h.x * .7, aP.y + 1.2 + h.y, h.z * .7), p, late * late * (3. - 2. * late));
  float e = 1. - (1. - b) * (1. - b); vec3 d = normalize(h + n * .8 + 1e-3);
  p += d * e * (.5 + 1.7 * aR.y); p.y += e * (.8 * aR.z) - b * b * .7;
  float w = e * 2.2 * (aR.x - .2); p.xz = mat2(cos(w), sin(w), -sin(w), cos(w)) * p.xz;
  p += uAt; p.y = max(p.y, .01);
  float rim = pow(1. - abs(dot(n, normalize(uEye - p))), 1.6);
  float band = exp(-pow((aP.y - fract(uT * .16 + uFx.w) * 2.6) * 14., 2.));      // slow scan passing up the body
  float k = aR.w < .5 ? .05 + .36 * rim : aR.w < 1.5 ? .13 + .55 * rim : .5;
  vec3 c = (aR.w > 1.5 ? uCore : uCol) * k * (1. + band * 1.1 + ex * .9 + (1. - late) * .8);
  c = mix(c, uCore * 1.3, min(1., b * 2.) * .5) * (1. - b) * (.35 + .65 * late);
  put(p, .0105 * (1. + b * .8), c);
}`,
  hullV: HEAD + `layout(location=0) in vec3 aP; uniform mat4 uVP; uniform vec3 uAt; uniform vec2 uYaw; void main(){ gl_Position = uVP * vec4(vec3(aP.x * uYaw.x + aP.z * uYaw.y, aP.y, -aP.x * uYaw.y + aP.z * uYaw.x) + uAt, 1.); }`,
  hullF: HEAD + `uniform float uA; out vec4 o; void main(){ o = vec4(.004, .006, .008, uA); }`,
  spark: HEAD + POINT + `layout(location=0) in vec4 aP; layout(location=1) in vec3 aC; void main(){ put(aP.xyz, .019, aC * aP.w); }`,
  quad: HEAD + `out vec2 v; void main(){ v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v * 2. - 1., 0., 1.); }`,
  blur: HEAD + `in vec2 v; uniform sampler2D uS; uniform vec2 uD; out vec4 o; void main(){ vec3 c = texture(uS, v).rgb * .227; c += (texture(uS, v + uD * 1.385).rgb + texture(uS, v - uD * 1.385).rgb) * .316; c += (texture(uS, v + uD * 3.231).rgb + texture(uS, v - uD * 3.231).rgb) * .07; o = vec4(c, 1.); }`,
  final: HEAD + `in vec2 v; uniform sampler2D uS, uB; uniform float uT, uKick, uGlow; out vec4 o;
void main(){ vec2 d = v - .5; vec2 s = d * uKick * .006;
  vec3 c = vec3(texture(uS, v + s).r, texture(uS, v).g, texture(uS, v - s).b) + texture(uB, v).rgb * uGlow;
  c = 1. - exp(-c * 1.55); c += vec3(.012, .016, .019) * (1. - dot(d, d) * 2.);
  c += (fract(sin(dot(gl_FragCoord.xy + uT, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .008;
  o = vec4(c, 1.); }`
};

const COL = { w: [.52, .66, .76], b: [1.0, .34, .13], coreW: [.30, .62, 1.0], coreB: [1.0, .78, .30] };

function signalRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) return null;
  const hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const P = { board: prog(SH.board, SH.dotF), piece: prog(SH.piece, SH.dotF), hull: prog(SH.hullV, SH.hullF), spark: prog(SH.spark, SH.dotF), blur: prog(SH.quad, SH.blur), final: prog(SH.quad, SH.final) };
  const vao = (data, sizes, use) => { const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use || gl.STATIC_DRAW); const st = sizes.reduce((a, c) => a + c, 0); let o = 0; sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st * 4, o * 4); o += n; }); return { v, b, n: data.length / st }; };

  const N = 26, bd = [];
  for (let s = 0; s < 64; s++) { const f = s % 8, r = s >> 3; for (let i = 0; i < N * N; i++) { const lx = ((i % N) + .5) / N * .96 - .48, lz = (Math.floor(i / N) + .5) / N * .96 - .48; bd.push(f - 3.5 + lx, 3.5 - r + lz, s, i / (N * N), lx, lz, (f + r) % 2, Math.random()); } }
  const board = vao(new Float32Array(bd), [4, 4]);
  const shape = {};
  for (const t in OUTLINE) { const c = pieceCloud(t); shape[t] = { dots: vao(c.dots, [3, 3, 4]), hull: vao(c.hull, [3]), n: c.idx.length }; const e = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, c.idx, gl.STATIC_DRAW); }
  const MAXS = 3000, sd = new Float32Array(MAXS * 7), sparks = vao(sd, [4, 3], gl.DYNAMIC_DRAW), pool = [];
  gl.bindVertexArray(null); const empty = gl.createVertexArray();

  const target = (w, h) => {
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h };
  };
  const drop = r => { gl.deleteTexture(r.t); gl.deleteFramebuffer(r.f); };
  let rt = null, W = 0, H = 0;
  const R = {
    lite: false, scale: 1, board: true, shift: 0 /* moves the picture sideways, -1 to 1 */, stage: null /* {x, y, size} in page pixels: fit the picture to this square of a larger canvas */, fx: 1, fy: 1, ox: 0, oy: 0, sq: new Float32Array(256), rip: new Float32Array(24), kick: 0, vp: new Float32Array(16), eye: [0, 10, 10], basis: null, asp: 1, tan: Math.tan(17 * Math.PI / 180),
    slower() { if (R.scale > .6) R.scale *= .8; else R.lite = true; }, // a struggling device: fewer pixels first, then no glow
    resize() {
      const d = R.lite ? 1 : Math.min(3, Math.max(window.devicePixelRatio || 1, 1.5) /* finer than the screen on ordinary monitors */, Math.max(1, Math.sqrt(8e6 / (canvas.clientWidth * canvas.clientHeight || 1)))) * R.scale, w = Math.max(2, Math.round(canvas.clientWidth * d)), h = Math.max(2, Math.round(canvas.clientHeight * d));
      if (rt && w === W && h === H) return; W = canvas.width = w; H = canvas.height = h; R.asp = w / h;
      if (rt) rt.forEach(drop); const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2); rt = [target(w, h), target(bw, bh), target(bw, bh)];
    },
    camera(az, el, dist, ty) { // orbit round the board
      const e = R.eye = [Math.sin(az) * Math.cos(el) * dist, ty + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist];
      const x = [Math.cos(az), 0, -Math.sin(az)], z = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      R.basis = { x, y, z }; const f = 1 / R.tan, g = R.stage, cw = canvas.clientWidth, ch = canvas.clientHeight, n = .5, far = 80, a = -(far + n) / (far - n), b = -2 * far * n / (far - n), dot = v => -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]);
      R.fx = g ? f * g.size / cw : f / R.asp; R.fy = g ? f * g.size / ch : f; R.ox = g ? (g.x + g.size / 2) / cw * 2 - 1 : R.shift; R.oy = g ? 1 - (g.y + g.size / 2) / ch * 2 : 0;
      for (let c = 0; c < 4; c++) { const X = c < 3 ? x[c] : dot(x), Y = c < 3 ? y[c] : dot(y), Z = c < 3 ? z[c] : dot(z); R.vp.set([X * R.fx - Z * R.ox, Y * R.fy - Z * R.oy, Z * a + (c === 3 ? b : 0), -Z], c * 4); }
    },
    project(x, y, z) { const m = R.vp, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w * .5 + .5, .5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * .5]; },
    ray(u, v) { const { x, y, z } = R.basis, a = (u * 2 - 1 - R.ox) / R.fx, b = (1 - v * 2 - R.oy) / R.fy; return [0, 1, 2].map(i => x[i] * a + y[i] * b - z[i]); },
    spark(x, y, z, col, n, power) { for (let i = 0; i < (R.lite ? n / 3 : n) && pool.length < MAXS; i++) { const a = Math.random() * TAU, s = Math.random() * power; pool.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.random() * power * 1.3, vz: Math.sin(a) * s, life: 1, k: .8 + Math.random() * 1.6, c: col }); } },
    draw(t, dt, pieces) {
      R.resize(); const px = H * R.fy / 2 * 1.9;
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt[0].f); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      const use = p => { gl.useProgram(p.p); if (p.u.uVP) gl.uniformMatrix4fv(p.u.uVP, false, R.vp); if (p.u.uPx) gl.uniform1f(p.u.uPx, px); if (p.u.uT) gl.uniform1f(p.u.uT, t); return p.u; };
      let u; if (R.board) { u = use(P.board); gl.uniform4fv(u.uSq, R.sq); gl.uniform4fv(u.uRip, R.rip); gl.bindVertexArray(board.v); gl.drawArrays(gl.POINTS, 0, board.n); }
      const far = p => (p.x - R.eye[0]) ** 2 + (p.z - R.eye[2]) ** 2;
      for (const p of [...pieces].sort((a, b) => far(b) - far(a))) {
        const s = shape[p.t], w = p.c === 'w', cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), solid = p.form * (1 - Math.min(1, p.burst * 5));
        if (solid > .02) { u = use(P.hull); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.uniform3f(u.uAt, p.x, p.y, p.z); gl.uniform2f(u.uYaw, cy, sy); gl.uniform1f(u.uA, .72 * solid); gl.bindVertexArray(s.hull.v); if (p.t !== 'n') { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); } gl.drawElements(gl.TRIANGLES, s.n, gl.UNSIGNED_SHORT, 0); gl.disable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE); }
        u = use(P.piece); gl.uniform3f(u.uAt, p.x, p.y, p.z); gl.uniform3fv(u.uEye, R.eye); gl.uniform3fv(u.uCol, w ? COL.w : COL.b); gl.uniform3fv(u.uCore, w ? COL.coreW : COL.coreB); gl.uniform4f(u.uFx, p.form, p.burst, p.exc, p.seed); gl.uniform2f(u.uYaw, cy, sy);
        gl.bindVertexArray(s.dots.v); gl.drawArrays(gl.POINTS, 0, s.dots.n);
      }
      let n = 0;
      for (let i = pool.length - 1; i >= 0; i--) { const q = pool[i]; q.life -= dt * q.k; if (q.life <= 0) { pool[i] = pool[pool.length - 1]; pool.pop(); continue; } q.vy -= dt * 2.6; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < .01) { q.y = .01; q.vy *= -.4; } sd.set([q.x, q.y, q.z, q.life * 1.4, ...q.c], n++ * 7); }
      if (n) { use(P.spark); gl.bindVertexArray(sparks.v); gl.bindBuffer(gl.ARRAY_BUFFER, sparks.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sd, 0, n * 7); gl.drawArrays(gl.POINTS, 0, n); }

      gl.disable(gl.BLEND); gl.bindVertexArray(empty); gl.activeTexture(gl.TEXTURE0);
      if (!R.lite) { u = use(P.blur); gl.uniform1i(u.uS, 0); gl.viewport(0, 0, rt[1].w, rt[1].h); let src = rt[0]; for (const [i, k] of [[1, 1], [2, 1], [1, 2.4], [2, 2.4]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, rt[i].f); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform2f(u.uD, i === 1 ? k / rt[1].w : 0, i === 2 ? k / rt[1].h : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); src = rt[i]; } }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); u = use(P.final); gl.uniform1i(u.uS, 0); gl.uniform1i(u.uB, 1); gl.uniform1f(u.uKick, R.kick); gl.uniform1f(u.uGlow, R.lite ? 0 : .5);
      gl.bindTexture(gl.TEXTURE_2D, rt[0].t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, rt[2].t); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0);
    }
  };
  return R;
}
