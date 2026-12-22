// ===== SHARED: runs in the page and inside the world-building web worker =====
const TAU = Math.PI * 2, PI = Math.PI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sat = v => v < 0 ? 0 : v > 1 ? 1 : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function rngOf(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const PERM = (() => { const r = rngOf(9127), p = new Uint8Array(512), a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) p[i] = a[i & 255]; return p; })();
function noise2(x, y) { // gradient noise, about -1..1
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (h, a, b) => { switch (h & 7) { case 0: return a + b; case 1: return a - b; case 2: return b - a; case 3: return -a - b; case 4: return a * 1.41; case 5: return -a * 1.41; case 6: return b * 1.41; default: return -b * 1.41; } };
  const A = PERM[X] + Y, B = PERM[X + 1] + Y;
  return lerp(lerp(g(PERM[A], fx, fy), g(PERM[B], fx - 1, fy), u), lerp(g(PERM[A + 1], fx, fy - 1), g(PERM[B + 1], fx - 1, fy - 1), u), v);
}
function fbm(x, y, o) { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise2(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= .5; } return s; }
function ridged(x, y, o) { let s = 0, a = .5, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(noise2(x, y)); n *= n * w; s += a * n; w = sat(n * 1.6); x = x * 2.07 + 31.3; y = y * 2.07 + 11.9; a *= .5; } return s; }

const WP = 12288, wd = v => v - WP * Math.round(v / WP);   // the world repeats every 12,288 m
const HN = 1024, HS = 12, HALF = (HN - 1) * HS / 2, GN = 2048, GS = 6, GHALF = (GN - 1) * GS / 2;
const CELL = 384, CN = 32, CHALF = CELL * CN / 2;   // instance culling cells
const IFL = 12;                                      // floats per instance: x y z yaw | sx sy sz seed | a b tint pitch

const PLACES = [
  { id: 'capital', name: 'Aldermoor', x: 0, z: 400, r: 980, h: 9, ang: .22, bw: 98, bd: 74, kind: 'city' },
  { id: 'port', name: 'Port Halvard', x: -1500, z: 3350, r: 800, h: 7, ang: 0, bw: 110, bd: 84, kind: 'port' },
  { id: 'star', name: 'Evenstar', x: -4050, z: -350, r: 1050, h: 12, ang: -.35, bw: 104, bd: 80, kind: 'metro' },
  { id: 'field', name: 'Kestrel Airfield', x: 3700, z: 700, r: 820, h: 24, ang: .5, kind: 'air' },
  { id: 'nml', name: "No Man's Land", x: 3700, z: 3050, r: 1000, h: 20, ang: 0, kind: 'nml' },
  { id: 'v1', name: 'Wrenfold', x: -2000, z: -1500, r: 260, ang: .5, bw: 78, bd: 62, kind: 'village' },
  { id: 'v2', name: 'Tannholt', x: 2000, z: -1450, r: 280, ang: -.3, bw: 78, bd: 62, kind: 'village' },
  { id: 'v3', name: 'Merrow', x: 1800, z: 2350, r: 260, ang: .1, bw: 78, bd: 62, kind: 'village' },
  { id: 'v4', name: 'Oxbridge', x: -3500, z: 1850, r: 260, ang: .8, bw: 78, bd: 62, kind: 'village' },
  { id: 'v5', name: 'Hollin Pass', x: 700, z: -3500, r: 230, ang: .2, bw: 78, bd: 62, kind: 'village' },
  { id: 'v6', name: 'Larkrise', x: 4700, z: -1500, r: 250, ang: -.6, bw: 78, bd: 62, kind: 'village' },
  { id: 'pole', name: 'North Pole', x: -500, z: -4350, r: 430, h: 150, ang: -.494, kind: 'pole' } // Santa's home: the runway points at the moon
];
const RIVER = [[900, -2900], [760, -2300], [300, -1700], [420, -1000], [-60, -500], [-330, 100], [-190, 700], [-420, 1400], [-300, 2100], [120, 2800], [260, 3600], [200, 4600], [150, 5600]];
const HIGHWAYS = [
  [[-1450, 3300], [-1050, 2500], [-700, 1700], [280, 1250], [330, 420], [640, -420], [1250, -1000], [1990, -1330], [3300, -1650], [4690, -1390]],
  [[-3300, -720], [-2700, -1150], [-2010, -1390], [-1300, -700], [-700, -150], [330, 420], [1700, 560], [2800, 420], [3400, 1500], [3700, 3050], [2700, 2750], [1830, 2240], [900, 1800], [280, 1250]],
  [[-3950, 700], [-3850, 1100], [-3390, 1880], [-2500, 2700], [-1450, 3300]],
  [[1990, -1330], [1500, -2300], [1100, -2950], [790, -3440]]
];
const RAIL = [[-900, 2950], [-1700, 1900], [-2500, 600], [-2900, -1150], [-1700, -2050], [500, -2050], [2300, -800], [2500, 700], [1500, 1750], [300, 2350]];
const LAKES = [{ x: -1500, z: -3300, r: 300, h: 150 }, { x: 2500, z: -3200, r: 340, h: 170 }, { x: -3300, z: -2700, r: 240, h: 130 }, { x: 900, z: -2950, r: 150, h: 0 }, { x: -2800, z: 3300, r: 210, h: 14 }, { x: 5000, z: -300, r: 230, h: 40 }, { x: 1500, z: -100, r: 120, h: 16 }];

function catmull(pts, step, closed) { // even-ish resample of a polyline through control points
  const out = [], n = pts.length, seg = closed ? n : n - 1, P = i => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)];
  for (let i = 0; i < seg; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), L = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.max(1, Math.round(L / step));
    for (let j = 0; j < k; j++) { const t = j / k, t2 = t * t, t3 = t2 * t, f = q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3); out.push([f(0), f(1)]); }
  }
  if (!closed) out.push([...pts[n - 1]]);
  return out;
}

function buildWorld(progress, pkg) {
  const real = pkg ? realPrep(pkg, progress) : null, PS = real ? real.places : PLACES, LK = real ? [] : LAKES, XM = real && real.mask, mAt = (x, z) => XM[clamp(Math.round((z + GHALF) / GS), 0, GN - 1) * GN + clamp(Math.round((x + GHALF) / GS), 0, GN - 1)];
  const R = rngOf(1224), rr = (a, b) => a + (b - a) * R();
  const H = new Float32Array(HN * HN), ground = new Uint8Array(GN * GN * 4);
  const river = real ? [] : catmull(RIVER, 40, false);
  // coarse distance field to the river
  const RQ = 256, RS = 2 * HALF / (RQ - 1), rd = new Float32Array(RQ * RQ).fill(1e9);
  if (!real) for (let j = 0; j < RQ; j++) for (let i = 0; i < RQ; i++) { const x = i * RS - HALF, z = j * RS - HALF; let m = 1e9; for (let k = 0; k < river.length - 1; k++) { const a = river[k], b = river[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)), q = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (q < m) m = q; } rd[j * RQ + i] = m; }
  const riverD = (x, z) => { const u = clamp((x + HALF) / RS, 0, RQ - 1.001), v = clamp((z + HALF) / RS, 0, RQ - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * RQ + i; return lerp(lerp(rd[o], rd[o + 1], a), lerp(rd[o + RQ], rd[o + RQ + 1], a), b); };
  const rawH = (x, z) => {
    const wx = x + 260 * noise2(x / 1900 + 5, z / 1900), wz = z + 260 * noise2(x / 1900, z / 1900 + 9);
    let h = 52 + 95 * fbm(wx / 1500, wz / 1500, 5);
    const m = sstep(-1750, -3700, z + 380 * noise2(x / 1300, 3.3)), edge = Math.max(sstep(4900, 6000, Math.abs(x)), sstep(4700, 5900, -z));
    if (m > 0 || edge > 0) { const rg = ridged(wx / 1700 + 3, wz / 1700, 6); h += m * (rg * 900 - 130) + edge * (120 + 330 * rg); }
    return h;
  };
  if (real) realGround(real, H, progress); else for (const p of PLACES) if (p.h === undefined) p.h = clamp(rawH(p.x, p.z), 20, 210);
  if (!real) for (let j = 0; j < HN; j++) {
    if (j % 64 === 0) progress(.04 + .4 * j / HN, 'Raising the mountains');
    const z = j * HS - HALF;
    for (let i = 0; i < HN; i++) {
      const x = i * HS - HALF; let h = rawH(x, z);
      for (const l of LAKES) { const d = Math.hypot(x - l.x, z - l.z) / l.r + .16 * noise2(x / 130, z / 130); if (d < 2.6) h = lerp(h, l.h - 1.5 + 14 * sat(d - 1.02), sstep(2.6, 1.02, d)); }
      for (const p of PLACES) { const d = Math.hypot(x - p.x, z - p.z) / p.r; if (d < 1.65) { const f = p.kind === 'nml' ? 16 * fbm(x / 160, z / 160, 3) : p.kind === 'village' ? 5 * noise2(x / 190, z / 190) : 0; h = lerp(h, p.h + f, sstep(1.65, 1.02, d)); } }
      { const p = PLACES[11], dx = x - p.x, dz = z - p.z, f = Math.abs(dz * -.8804 + dx * .4742), l = Math.abs(dx * .8804 + dz * .4742); if (f < 2600) h = lerp(h, Math.min(h, p.h + 6 + Math.max(0, f - 700) * .10 + 9 * noise2(x / 170, z / 170)), sstep(1.15, .55, l / (f * .55 + 330))); } // an open valley under the moon, for takeoff
      const s = sstep(3950, 4550, z + 230 * noise2(x / 800, 7.7) + 90 * noise2(x / 210, 2.2)); h = lerp(h, -26, s);
      const q = riverD(x, z); if (q < 900) { const v = -5 + Math.pow(Math.max(0, q - 24), 1.12) * .42, k = 7, e = Math.max(k - Math.abs(h - v), 0) / k; h = Math.min(h, v) - e * e * k * .25; }
      H[j * HN + i] = h;
    }
  }
  // make the edges meet: blend the last kilometre into the opposite side
  { const w = 90, B = new Float32Array(w), src = H.slice(); for (let i = 0; i < w; i++) B[i] = sstep(0, 1, (i + 1) / w); for (let j = 0; j < HN; j++) for (let i = 0; i < w; i++) { const o = j * HN + HN - w + i; H[o] = lerp(src[o], src[j * HN + (w - 1 - i)], B[i]); } const s2 = H.slice(); for (let j = 0; j < w; j++) for (let i = 0; i < HN; i++) { const o = (HN - w + j) * HN + i; H[o] = lerp(s2[o], s2[(w - 1 - j) * HN + i], B[j]); } }
  const hAt = (x, z) => { const u = clamp((x + HALF) / HS, 0, HN - 1.001), v = clamp((z + HALF) / HS, 0, HN - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * HN + i; return lerp(lerp(H[o], H[o + 1], a), lerp(H[o + HN], H[o + HN + 1], a), b); };

  if (real) for (const p of PS) p.h = Math.max(4, hAt(p.x, p.z));
  progress(.46, 'Laying roads and rails');
  // ---- instances, colliders, targets
  const inst = {}, col = [], targets = [], sites = { fire: [], smoke: [], search: [], sam: [], flak: [], heli: [], siren: [], people: [], mast: [], cables: [], tree: [], lamp: [] };
  const put = (t, x, y, z, yaw, sx, sy, sz, a, b, tint, pitch) => { (inst[t] || (inst[t] = [])).push(x, y, z, yaw || 0, sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz, R(), a || 0, b || 0, tint === undefined ? R() : tint, pitch || 0); };
  const solid = (x, z, hx, hz, yaw, y0, y1) => col.push(x, z, hx, hz, Math.cos(yaw), Math.sin(yaw), y0, y1);
  // local (right, forward -z) to world for a yaw about +y
  const L2W = (x, z, yaw, lx, lz) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [x + lx * c + lz * s, z - lx * s + lz * c]; };

  // ---- roads + rail profile and terrain blending
  const lineOf = (pts, closed, minY, lift, pass) => { const L = real ? pts : catmull(pts, 12, closed), n = L.length, y = L.map(p => Math.max(minY, hAt(p[0], p[1]))); for (let k = 0; k < pass; k++) for (let i = 0; i < n; i++) { if (!closed && (i === 0 || i === n - 1)) continue; y[i] = Math.max(minY, (y[(i + n - 1) % n] + y[i] * 2 + y[(i + 1) % n]) / 4); } return L.map((p, i) => [p[0], y[i] + lift, p[1]]); };
  const roads = (real ? real.routes : HIGHWAYS).map(h => lineOf(h, false, real ? 4.2 : 7.5, .1, real ? 12 : 90)), rail = lineOf(real ? real.track : RAIL, true, real ? 5 : 10, 1.2, real ? 60 : 260);
  const bd2 = new Float32Array(HN * HN).fill(1e9), by = new Float32Array(HN * HN);
  const carve = (line, closed) => { for (let k = 0; k < line.length; k++) { const p = line[k], i0 = Math.round((p[0] + HALF) / HS), j0 = Math.round((p[2] + HALF) / HS); for (let j = j0 - 5; j <= j0 + 5; j++) for (let i = i0 - 5; i <= i0 + 5; i++) { if (i < 0 || j < 0 || i >= HN || j >= HN) continue; const d = Math.hypot(i * HS - HALF - p[0], j * HS - HALF - p[2]), o = j * HN + i; if (d < bd2[o]) { bd2[o] = d; by[o] = p[1]; } } } };
  if (!real) roads.forEach(l => carve(l)); carve(rail);
  for (let o = 0; o < H.length; o++) if (bd2[o] < 62) { const dy = by[o] - H[o]; if (dy > 7 || dy < -26) continue; H[o] = lerp(by[o] - .5, H[o], sstep(17, 60, bd2[o])); }
  const roadTag = line => line.map(p => { const h = hAt(p[0], p[2]); return h < p[1] - 5 ? 1 : h > p[1] + 9 ? 2 : 0; });   // 1 bridge, 2 tunnel
  const roadT = roads.map(roadTag), railT = roadTag(rail);
  const along = (line, tag, closed, kind) => {
    const n = line.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = line[i], b = line[(i + 1) % n], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(b[1] - a[1], L), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2;
      if (kind === 'rail') put('track', mx, my, mz, yaw, 1, 1, L / 12, 0, 0, .5, pitch);
      if (tag[i] === 1) { put(kind === 'rail' ? 'railbridge' : 'bridge', mx, my - .1, mz, yaw, 1, 1, L / 12, 0, 0, .5, pitch); if (i % 3 === 0) { const g = Math.min(hAt(mx, mz), 0) - 3; put('pier', mx, g, mz, yaw, 1, my - g - 1, 1, 0, 0, .5); } solid(mx, mz, kind === 'rail' ? 3 : 7, L / 2, yaw, my - 2, my + 1); }
      const nx = tag[(i + 1) % n]; if (nx === 2 && tag[i] !== 2) put('portal', a[0], a[1] - .6, a[2], yaw, 1, 1, 1); if (tag[i] === 2 && nx !== 2) put('portal', b[0], b[1] - .6, b[2], yaw + PI, 1, 1, 1);
    }
  };
  roads.forEach((l, i) => along(l, roadT[i], false, 'road')); along(rail, railT, true, 'rail');

  // ---- ground map: R road distance, G ice, B soot, A forest
  const roadSd = new Float32Array(GN * GN).fill(24);
  const segSd = (x0, z0, x1, z1, hw) => { const ex = hw + 24, i0 = Math.max(0, Math.floor((Math.min(x0, x1) - ex + GHALF) / GS)), i1 = Math.min(GN - 1, Math.ceil((Math.max(x0, x1) + ex + GHALF) / GS)), j0 = Math.max(0, Math.floor((Math.min(z0, z1) - ex + GHALF) / GS)), j1 = Math.min(GN - 1, Math.ceil((Math.max(z0, z1) + ex + GHALF) / GS)), dx = x1 - x0, dz = z1 - z0, q = 1 / (dx * dx + dz * dz + 1e-6); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = i * GS - GHALF - x0, z = j * GS - GHALF - z0, t = sat((x * dx + z * dz) * q), d = Math.hypot(x - dx * t, z - dz * t) - hw, o = j * GN + i; if (d < roadSd[o]) roadSd[o] = d; } };
  roads.forEach((l, q) => { for (let i = 0; i < l.length - 1; i++) if (roadT[q][i] === 0) segSd(l[i][0], l[i][2], l[i + 1][0], l[i + 1][2], 6.5); });
  if (real) for (const l of real.lines) if (l.c !== 'rail') for (let i = 0; i + 1 < l.p.length; i++) segSd(l.p[i][0], l.p[i][1], l.p[i + 1][0], l.p[i + 1][1], l.w);
  const hwyD = (x, z) => { const i = Math.round((x + GHALF) / GS), j = Math.round((z + GHALF) / GS); return i < 0 || j < 0 || i >= GN || j >= GN ? 24 : roadSd[j * GN + i]; };
  const hwySnap = roadSd.slice(); const hwy0 = (x, z) => { const i = clamp(Math.round((x + GHALF) / GS), 0, GN - 1), j = clamp(Math.round((z + GHALF) / GS), 0, GN - 1); return hwySnap[j * GN + i]; };
  const railGrid = new Set(); rail.forEach(p => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) railGrid.add((Math.round(p[0] / 14) + a) * 4096 + Math.round(p[2] / 14) + b); });
  const nearRail = (x, z) => railGrid.has(Math.round(x / 14) * 4096 + Math.round(z / 14));
  const freeAt = (x, z, m) => hAt(x, z) > 3.5 && hwy0(x, z) > m && !nearRail(x, z) && (real ? !(mAt(x, z) & 11) : riverD(x, z) > 44);
  const flat = (x, z, r) => { const a = hAt(x - r, z), b = hAt(x + r, z), c = hAt(x, z - r), d = hAt(x, z + r); return Math.max(a, b, c, d) - Math.min(a, b, c, d); };
  const lowest = (x, z, r) => Math.min(hAt(x, z), hAt(x - r, z - r), hAt(x + r, z - r), hAt(x - r, z + r), hAt(x + r, z + r));
  const target = (type, place, x, y, z, r, t) => { if (real && type === 'village' && place[0] !== 'v') type = 'chimney'; targets.push({ id: targets.length, type, place, x, y, z, r, it: t || null, ii: t ? inst[t].length / IFL - 1 : -1 }); };

  // building placers (all sit on the lowest corner)
  const bld = (t, x, z, yaw, w, h, d, tint) => { const y = lowest(x, z, Math.min(w, d) * .5) - .3; put(t, x, y, z, yaw, w, h, d, 0, 0, tint); solid(x, z, w / 2, d / 2, yaw, y, y + h * (t === 'house' || t === 'town' ? .88 : 1)); return y; };
  const chim = (t, x, y, z, yaw, w, h, d) => { const q = t === 'house' ? [.24, 1.03, .1] : [.2, 1.02, -.18], p = L2W(x, z, yaw, q[0] * w, q[2] * d); return [p[0], y + q[1] * h, p[1]]; };
  const fire = (x, y, z, s) => { sites.fire.push([x, y, z, s]); };

  const city = p => {
    const ca = Math.cos(p.ang), sa = Math.sin(p.ang), W = (u, v) => [p.x + u * ca + v * sa, p.z - u * sa + v * ca], nu = Math.ceil(p.r / p.bw), nv = Math.ceil(p.r / p.bd), village = p.kind === 'village', port = p.kind === 'port', metro = p.kind === 'metro', RW = village ? 4 : 6.5;
    // streets
    for (let k = -nu; k <= nu + 1; k++) { const u = (k - .5) * p.bw, h2 = p.r * p.r - u * u; if (h2 < 0) continue; const e = Math.sqrt(h2); for (let v = -e; v < e; v += 24) { const a = W(u, v), b = W(u, Math.min(e, v + 24)); if (Math.min(hAt(a[0], a[1]), hAt(b[0], b[1])) > 3 && riverD(a[0], a[1]) > 36) segSd(a[0], a[1], b[0], b[1], RW); } }
    for (let k = -nv; k <= nv + 1; k++) { const v = (k - .5) * p.bd, h2 = p.r * p.r - v * v; if (h2 < 0) continue; const e = Math.sqrt(h2); for (let u = -e; u < e; u += 24) { const a = W(u, v), b = W(Math.min(e, u + 24), v); if (Math.min(hAt(a[0], a[1]), hAt(b[0], b[1])) > 3 && riverD(a[0], a[1]) > 36) segSd(a[0], a[1], b[0], b[1], RW); } }
    const yawA = p.ang; let nT = 0;
    const special = {}; const setS = (a, b, n) => special[a + ',' + b] = n;
    if (village) { setS(0, 0, 'plaza'); setS(0, 1, 'church'); } else { setS(0, 0, 'plaza'); setS(1, 0, 'church'); setS(-2, 1, 'hospital'); setS(2, 2, 'hospital'); setS(2, -2, 'orphan'); setS(-1, -3, 'orphan'); setS(-3, -2, 'park'); setS(3, 1, 'park'); setS(0, 3, 'clock'); setS(-4, 0, 'shelter'); setS(1, -4, 'shelter'); setS(4, -3, 'shelter'); setS(-3, 4, 'shelter'); setS(4, 3, 'shelter'); if (metro) { setS(0, -1, 'cathedral'); setS(-1, 2, 'park'); } }
    for (let bi = -nu; bi <= nu; bi++) for (let bj = -nv; bj <= nv; bj++) {
      const cu = bi * p.bw, cv = bj * p.bd, dc = Math.hypot(cu, cv) / p.r; if (dc > .97) continue;
      const c = W(cu, cv), iw = p.bw - RW * 2 - 5, id = p.bd - RW * 2 - 5, sp = special[bi + ',' + bj], ok = freeAt(c[0], c[1], 8);
      // street furniture
      if (R() < (village ? .7 : .85)) { const q = W(cu - p.bw / 2 + RW + 1.4, cv + rr(-.4, .4) * id); if (freeAt(q[0], q[1], 3)) { const y = hAt(q[0], q[1]); put('lamp', q[0], y, q[1], yawA + PI / 2); sites.lamp.push([q[0], y + 5.4, q[1]]); } }
      for (let k = 0; k < (village ? 1 : 2); k++) if (R() < .6) { const q = W(cu - p.bw / 2 + rr(-3.6, 3.6), cv + rr(-.45, .45) * id); if (freeAt(q[0], q[1], 0) || hwy0(q[0], q[1]) > 2 && hAt(q[0], q[1]) > 4) put('car', q[0], hAt(q[0], q[1]), q[1], yawA + (R() < .5 ? 0 : PI) + rr(-.5, .5) * (R() < .3 ? 1 : .1)); }
      if (sp && ok) {
        const y = hAt(c[0], c[1]);
        if (sp === 'plaza') {
          const s = village ? .55 : metro ? 1.5 : 1.15; put('xtree', c[0], y, c[1], 0, s, s, s); sites.tree.push([c[0], y, c[1], 30 * s, p.id]); solid(c[0], c[1], 5 * s, 5 * s, 0, y, y + 27 * s);
          const n = village ? 7 : 16; for (let k = 0; k < n; k++) { const a = k / n * TAU, ru = Math.min(iw, 62) * .42, rv = Math.min(id, 56) * .42, q = W(cu + Math.cos(a) * ru, cv + Math.sin(a) * rv); put('stall', q[0], hAt(q[0], q[1]), q[1], yawA + PI / 2 - a); }
          for (let k = 0; k < (village ? 10 : 26); k++) { const q = W(cu + rr(-.4, .4) * iw, cv + rr(-.4, .4) * id); put('person', q[0], hAt(q[0], q[1]), q[1], R() * TAU, 1, rr(.8, 1.1), 1); }
        } else if (sp === 'church' || sp === 'cathedral') { const s = sp === 'cathedral' ? 1.7 : village ? .8 : 1.1; put('church', c[0], y - .4, c[1], yawA, s, s, s); solid(c[0], c[1], 7 * s, 15 * s, yawA, y, y + 15 * s); const q = L2W(c[0], c[1], yawA, 0, -15 * s); solid(q[0], q[1], 3.6 * s, 3.6 * s, yawA, y, y + 38 * s); }
        else if (sp === 'clock') { put('clock', c[0], y - .3, c[1], yawA); solid(c[0], c[1], 5, 5, yawA, y, y + 46); }
        else if (sp === 'hospital') { put('hospital', c[0], y - .3, c[1], yawA); solid(c[0], c[1], 27, 11, yawA, y, y + 19); target('hospital', p.id, c[0], y + 19.3, c[1], 9, 'hospital'); }
        else if (sp === 'orphan') { put('orphan', c[0], y - .3, c[1], yawA); solid(c[0], c[1], 17, 9, yawA, y, y + 14); const q = L2W(c[0], c[1], yawA, 8, 0); target('orphanage', p.id, q[0], y + 19.2, q[1], 5, 'orphan'); }
        else if (sp === 'shelter') { shelter(c[0], c[1], yawA, p.id); }
        else for (let k = 0; k < 26; k++) { const q = W(cu + rr(-.45, .45) * iw, cv + rr(-.45, .45) * id); pine(q[0], q[1]); }
        continue;
      }
      if (port && c[1] > 3350 + 60 * noise2(c[0] / 200, 1) || port && dc > .35 && R() < .55) { industrial(c, cu, cv, iw, id, W, yawA, p); continue; }
      const core = metro ? .52 : .34, t = dc + rr(-.09, .09);
      if (!village && !port && t < core) {
        if (R() < (metro ? .62 : .4)) { const w = rr(26, 36), d = rr(24, 32), h = (metro ? rr(80, 190) : rr(48, 105)) * (1.15 - dc); if (ok && freeAt(...W(cu - w / 2, cv - d / 2), 6) && freeAt(...W(cu + w / 2, cv + d / 2), 6)) { const dmg = R() < .3, y = bld(dmg ? 'towerD' : 'tower', c[0], c[1], yawA, w, h, d); if (dmg) { fire(c[0], y + h * .9, c[1], 1.5); } else if (R() < .35) target('rooftop', p.id, c[0], y + h + .2, c[1], 9, 'tower'); } }
        else for (const [su, sv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const w = iw * .5 - 3, d = id * .5 - 2, q = W(cu + su * iw * .26, cv + sv * id * .26); if (!freeAt(q[0], q[1], 13)) continue; const h = rr(20, 44), y = bld('apt', q[0], q[1], yawA, w, h, d); if (R() < .3) target('rooftop', p.id, q[0], y + h + .2, q[1], 8, 'apt'); else if (R() < .06) fire(q[0], y + h, q[1], 1); }
      } else if (!village && t < (metro ? .75 : .68)) { // terraces around the block edge
        for (const sv of [-1, 1]) { let u = -iw / 2; const base = rr(13, 19); while (u < iw / 2 - 7) { const w = Math.min(rr(8.5, 12.5), iw / 2 - u), q = W(cu + u + w / 2, cv + sv * (id / 2 - 7)); u += w; if (w < 7 || !freeAt(q[0], q[1], 12) || R() < .05) continue; const yw = yawA + (sv > 0 ? PI : 0), h = base + rr(-2.2, 2.6); if (R() < .05) { bld('ruin', q[0], q[1], yw, w, h * .7, 13); if (R() < .4) fire(q[0], hAt(q[0], q[1]) + 5, q[1], .9); continue; } const y = bld('town', q[0], q[1], yw, w, h, 13); if (R() < .2) { const e = chim('town', q[0], y, q[1], yw, w, h, 13); target('chimney', p.id, e[0], e[1], e[2], 4.5, 'town'); nT++; } } }
        if (R() < .5) for (let k = 0; k < 3; k++) { const q = W(cu + rr(-.3, .3) * iw, cv + rr(-3, 3)); pine(q[0], q[1], .6); }
      } else for (const sv of [-1, 1]) { const n = village ? 3 : 4; for (let k = 0; k < n; k++) { const q = W(cu + (k + .5 - n / 2) * iw / n + rr(-1.5, 1.5), cv + sv * (id * .27) + rr(-1.5, 1.5)); if (!freeAt(q[0], q[1], 9) || R() < .1) { if (R() < .6) pine(q[0], q[1], .8); continue; } const w = rr(9, 12), h = rr(8, 10.5), d = rr(8, 10), yw = yawA + (sv > 0 ? PI : 0) + rr(-.06, .06); if (!village && R() < .05) { bld('ruin', q[0], q[1], yw, w, h * .7, d); if (R() < .5) fire(q[0], hAt(q[0], q[1]) + 3, q[1], .8); continue; } const y = bld('house', q[0], q[1], yw, w, h, d); const e = chim('house', q[0], y, q[1], yw, w, h, d); if (R() < (village ? .5 : .3)) target(village ? 'village' : 'chimney', p.id, e[0], e[1], e[2], 4.5, 'house'); if (R() < .5) { const f = W(cu + (k + .5 - n / 2) * iw / n + 6.5, cv + sv * id * .44); pine(f[0], f[1], .7); } if (village && R() < .25 && k < 2) put('snowman', ...[0].flatMap(() => { const g = W(cu + (k + 1 - n / 2) * iw / n, cv + sv * id * .46); return [g[0], hAt(g[0], g[1]), g[1]]; }), yw); } }
    }
    // bridges carrying the avenues over the river
    if (p.id === 'capital') for (const k of [-3, -1, 1, 3, 5]) { const v = (k - .5) * p.bd; let a = null, b = null; for (let u = -p.r * .95; u < p.r * .95; u += 4) { const q = W(u, v), wet = riverD(q[0], q[1]) < 40; if (wet && a === null) a = u; if (wet) b = u; } if (a !== null) { const m = W((a + b) / 2, v), L = b - a + 26; put('citybridge', m[0], p.h - .2, m[1], yawA + PI / 2, 1, 1, L / 60); solid(m[0], m[1], 7, L / 2, yawA + PI / 2, p.h - 2, p.h + 1); } }
  };
  const pine = (x, z, s) => { const y = hAt(x, z); if (y < 3 || hwy0(x, z) < 5 || nearRail(x, z)) return; const k = (s || 1) * rr(.75, 1.35); put('pine', x, y - .3, z, R() * TAU, k, k * rr(.9, 1.2), k); };
  const shelter = (x, z, yaw, place) => { const y = hAt(x, z); put('shelter', x, y - .3, z, yaw); solid(x, z, 6, 8, yaw, y, y + 4); const q = L2W(x, z, yaw, 0, -11); target('shelter', place, q[0], hAt(q[0], q[1]) + .4, q[1], 6, 'shelter'); for (let k = 0; k < 16; k++) { const a = rr(-1.2, 1.2), r = rr(13, 24), c = L2W(x, z, yaw, Math.sin(a) * r, -Math.cos(a) * r); put('person', c[0], hAt(c[0], c[1]), c[1], R() * TAU, 1, rr(.7, 1.1), 1); } const e = L2W(x, z, yaw, 9, -16); put('ambul', e[0], hAt(e[0], e[1]), e[1], yaw + .6); sites.people.push([x, y, z]); };
  const industrial = (c, cu, cv, iw, id, W, yaw, p) => {
    const q = (a, b) => W(cu + a * iw, cv + b * id), can = v => freeAt(v[0], v[1], 14), k = R();
    if (!can(c)) return;
    if (k < .4) { for (const a of [-.25, .25]) { const v = q(a, 0); if (can(v)) bld('ware', v[0], v[1], yaw, iw * .44, rr(9, 14), id * .8); } }
    else if (k < .6) { const y = hAt(c[0], c[1]) - .3; put('factory', c[0], y, c[1], yaw); solid(c[0], c[1], 26, 15, yaw, y, y + 15); for (const a of [-16, -6]) { const v = L2W(c[0], c[1], yaw, a, 18); solid(v[0], v[1], 2, 2, 0, y, y + 44); sites.smoke.push([v[0], y + 44, v[1], .8]); } }
    else if (k < .78) for (const [a, b] of [[-.3, -.2], [0, -.2], [.3, -.2], [-.15, .25], [.17, .25]]) { const v = q(a, b); if (can(v)) { const y = hAt(v[0], v[1]) - .3; put('silo', v[0], y, v[1], 0); solid(v[0], v[1], 7, 7, 0, y, y + 13); if (R() < .1) fire(v[0], y + 13, v[1], 1.3); } }
    else for (let i = 0; i < 16; i++) { const v = q(((i % 8) - 3.5) / 9, i < 8 ? -.2 : .2); if (!can(v)) continue; const n = 1 + (R() * 3 | 0); for (let j = 0; j < n; j++) put('cont', v[0], hAt(v[0], v[1]) + j * 2.7, v[1], yaw + PI / 2 * 0, 1, 1, 1); solid(v[0], v[1], 1.4, 6.2, yaw, hAt(v[0], v[1]), hAt(v[0], v[1]) + n * 2.7); }
  };

  let cn = 0; if (real) realTown({ targets, real, PS, put, bld, chim, target, hAt, freeAt, hwyD, nearRail, pine, shelter, city, solid, sites, L2W, R, rr, mAt, progress, lowest }); else for (const p of PLACES) { progress(.5 + .02 * cn++, 'Building ' + p.name); if (['city', 'port', 'metro', 'village'].includes(p.kind)) city(p); }

  // ---- harbour front
  if (!real) { const p = PLACES[1]; for (let k = -5; k <= 5; k++) { const x = p.x + k * 125; let z = 3700; while (hAt(x, z) > 4 && z < 4800) z += 6; const y = hAt(x, z - 26); if (k % 2 === 0) { put('crane', x, y - .3, z - 16, 0); solid(x, z - 16, 6, 6, 0, y, y + 40); solid(x, z + 4, 2.5, 30, 0, y + 36, y + 41); } if (k % 3 !== 1) { put('ship', x + 30, -1, z + 62, PI / 2 + rr(-.08, .08), 1, 1, 1); solid(x + 30, z + 62, 9, 46, PI / 2, -2, 9); target('ship', 'port', x + 30 + 0, 14.8, z + 62, 8, 'ship'); } }
    for (let k = 0; k < 7; k++) { put('ship', p.x + rr(-2200, 2600), -1, rr(4900, 5700), R() * TAU, 1.3, 1.3, 1.3); } }
  // ---- airfield
  { const p = PS[3], can = (x, z) => !real || freeAt(x, z, 2), c = Math.cos(p.ang), s = Math.sin(p.ang), W = (u, v) => [p.x + u * c + v * s, p.z - u * s + v * c]; if (!p.real) for (const u of [0, 150]) { const a = W(u, -680), b = W(u, 680); segSd(a[0], a[1], b[0], b[1], u ? 11 : 23); } if (!p.real) for (const v of [-560, 0, 560]) { const a = W(0, v), b = W(260, v); segSd(a[0], a[1], b[0], b[1], 10); }
    for (let k = 0; k < 8; k++) { const q = W(245, -470 + k * 115 + (k > 3 ? 70 : 0)); if (!can(...q)) continue; const y = hAt(q[0], q[1]); put('hangar', q[0], y - .3, q[1], p.ang - PI / 2); solid(q[0], q[1], 18, 15, p.ang - PI / 2, y, y + 14); const j = W(188, -470 + k * 115 + (k > 3 ? 70 : 0)); put('pjet', j[0], hAt(j[0], j[1]) + 1.4, j[1], p.ang + PI / 2); }
    { const q = W(215, 30), y = hAt(q[0], q[1]); if (can(...q)) put('ctrl', q[0], y, q[1], p.ang); solid(q[0], q[1], 4, 4, 0, y, y + 34); } for (const [u, v] of [[-190, -400], [-190, 300], [330, 0]]) { const q = W(u, v); if (can(...q)) put('radar', q[0], hAt(q[0], q[1]), q[1], R() * TAU); }
    for (let k = -14; k <= 14; k++) for (const u of [-26, 26]) { const q = W(u, k * 47); if (can(...q)) put('rwlight', q[0], hAt(q[0], q[1]), q[1], 0); }
    for (const [u, v] of [[-240, -200], [-240, 160], [360, -300], [360, 340], [60, -760], [60, 760]]) { const q = W(u, v), y = hAt(q[0], q[1]); if (!can(...q)) continue; put('sam', q[0], y, q[1], R() * TAU); sites.sam.push([q[0], y + 2, q[1]]); } }
  // ---- no man's land
  { const p = PS[4]; for (let k = 0; k < (real ? 0 : 10); k++) { const a = k / 10 * TAU + rr(-.2, .2), r = rr(.2, .86) * p.r, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (freeAt(x, z, 14)) shelter(x, z, R() * TAU, 'nml'); }
    for (let k = 0; k < 190; k++) { const a = R() * TAU, r = Math.sqrt(R()) * p.r, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!freeAt(x, z, 10)) continue; const q = R(); if (q < .42) { bld('ruin', x, z, R() * TAU, rr(9, 18), rr(6, 15), rr(8, 14)); if (R() < .32) fire(x, hAt(x, z) + 3, z, rr(.8, 1.6)); } else if (q < .62) put('wreck', x, hAt(x, z), z, R() * TAU); else put('deadtree', x, hAt(x, z), z, R() * TAU, 1, rr(.7, 1.3), 1); } }
  // ---- mountain cabins
  let cab = 0; for (let k = 0; k < (real ? 30000 : 9000) && cab < (real ? 24 : 34); k++) { const x = rr(-4600, 5000), z = real ? rr(-5000, 5000) : rr(-5000, -2300), y = hAt(x, z); if (real && Math.hypot(PS[3].x - x, PS[3].z - z) < PS[3].r * 1.1) continue; if (real ? k < 9000 && y < real.high || k < 24000 && PS.some(p => Math.hypot(p.x - x, p.z - z) < p.r) || flat(x, z, 14) > 8 : y < 40 || y > 430 || flat(x, z, 14) > 7 || !freeAt(x, z, 14)) continue; if (targets.some(t => t.type === 'cabin' && Math.hypot(t.x - x, t.z - z) < 330) || !real && Math.hypot(PS[11].x - x, PS[11].z - z) < 560) continue; const yw = R() * TAU, b = lowest(x, z, 5) - .3; put('cabin', x, b, z, yw); solid(x, z, 5, 4, yw, b, b + 6.2); const q = L2W(x, z, yw, 3.1, .4); target('cabin', 'mount', q[0], b + 7.7, q[1], 4.5, 'cabin'); cab++; for (let i = 0; i < 9; i++) { const a = R() * TAU, r = rr(14, 40); pine(x + Math.cos(a) * r, z + Math.sin(a) * r); } }
  // ---- masts, power lines, guns, searchlights
  for (const [x, z] of [[900, -650], [-900, 1500], [-3000, 600], [-4700, -1500], [2900, 1700], [1200, 1300], [-2300, 2700], [-200, -2500], [3300, -2300], [-2600, -2100], [-5000, 700]]) { if (real && !freeAt(x, z, 4)) continue; const y = hAt(x, z); put('mast', x, y, z, 0); solid(x, z, 1.8, 1.8, 0, y, y + 92); sites.mast.push([x, y + 92, z]); }
  if (!real) for (const line of [[[1050, 250], [1900, 250], [2900, 200], [3250, -100]], [[-900, 900], [-1300, 1600], [-1650, 2600]], [[-1050, 100], [-1900, 100], [-2900, -200]], [[2900, 2100], [2200, 1500], [1100, 900]]]) { const L = catmull(line, 175, false); let prev = null; for (let i = 0; i < L.length; i++) { const [x, z] = L[i], n = L[Math.min(L.length - 1, i + 1)], o = L[Math.max(0, i - 1)], yaw = Math.atan2(-(n[0] - o[0]), -(n[1] - o[1])), y = hAt(x, z); put('pylon', x, y - .3, z, yaw); solid(x, z, 2.2, 2.2, yaw, y, y + 33); const cur = [[-6, 27], [6, 27], [-4.5, 32], [4.5, 32]].map(([a, h]) => { const q = L2W(x, z, yaw, a, 0); return [q[0], y + h, q[1]]; }); if (prev) for (let k = 0; k < 4; k++) sites.cables.push([...prev[k], ...cur[k]]); prev = cur; } }
  const ring = (t, list, p, n, f0, f1) => { for (let k = 0; k < n; k++) for (let tr = 0; tr < 12; tr++) { const a = (k + R() * .7) / n * TAU, r = rr(f0, f1) * p.r, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!freeAt(x, z, 8)) continue; const y = hAt(x, z); if (t) put(t, x, y, z, R() * TAU); list.push([x, y + 1.6, z, p.id]); break; } };
  const P = Object.fromEntries(PS.map(p => [p.id, p]));
  ring('slight', sites.search, P.capital, 7, .75, 1.12); ring('slight', sites.search, P.port, 6, .4, 1); ring('slight', sites.search, P.star, 8, .7, 1.1); ring('slight', sites.search, P.field, 4, .4, .7); ring('slight', sites.search, P.nml, 4, .4, 1);
  ring('flak', sites.flak, P.capital, 5, 1.04, 1.2); ring('flak', sites.flak, P.port, 4, 1.02, 1.2); ring('flak', sites.flak, P.star, 7, 1.02, 1.2); ring('flak', sites.flak, P.field, 5, .5, 1); ring('flak', sites.flak, P.nml, 6, .3, 1);
  ring('sam', sites.sam, P.capital, 3, 1.1, 1.3); ring('sam', sites.sam, P.star, 5, 1.05, 1.3); ring('sam', sites.sam, P.nml, 4, .5, 1.1); ring('sam', sites.sam, P.port, 3, 1.05, 1.3);
  for (const [x, z] of [[-900, -3200], [1900, -2700], [3400, -3300], [-2600, -3500]]) { if (real && !freeAt(x, z, 4)) continue; const y = hAt(x, z); put('sam', x, y, z, 0); sites.sam.push([x, y + 2, z, 'mount']); }
  for (const id of ['capital', 'capital', 'port', 'star', 'star', 'nml', 'field']) sites.heli.push([P[id].x, P[id].h, P[id].z, P[id].r, id]);
  for (const id of ['capital', 'port', 'star']) sites.siren.push([P[id].x, P[id].h + 20, P[id].z]);

  if (!real) { const p = PS[11], a = L2W(p.x, p.z, p.ang, 0, 300), b = L2W(p.x, p.z, p.ang, 0, -300); segSd(a[0], a[1], b[0], b[1], 13); const c = L2W(p.x, p.z, p.ang, 0, 210), d = L2W(p.x, p.z, p.ang, -62, 210); segSd(c[0], c[1], d[0], d[1], 7); }
  // ---- ground map bake
  progress(.72, 'Dusting everything with snow');
  for (let j = 0; j < GN; j++) { const z = j * GS - GHALF; for (let i = 0; i < GN; i++) { const o = j * GN + i, x = i * GS - GHALF; let ice = XM && XM[o] & 1 ? 1 : 0; for (const l of LK) { const dx = x - l.x, dz = z - l.z; if (dx * dx + dz * dz < l.r * l.r * 2) { const d = Math.sqrt(dx * dx + dz * dz) / l.r + .16 * noise2(x / 130, z / 130); ice = Math.max(ice, sstep(1.04, .97, d)); } } let soot = 0; const n = PS[4], dn = Math.hypot(x - n.x, z - n.z) / n.r; if (dn < 1.3) soot = sstep(1.25, .6, dn) * (.45 + .5 * fbm(x / 90, z / 90, 3)); ground[o * 4] = clamp(Math.round((.5 - roadSd[o] / 48) * 255), 0, 255); ground[o * 4 + 1] = ice * 255; ground[o * 4 + 2] = sat(soot) * 255; } }
  for (const f of sites.fire) { const i0 = Math.round((f[0] + GHALF) / GS), j0 = Math.round((f[2] + GHALF) / GS); for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const o = (j0 + j) * GN + i0 + i; if (o < 0 || o >= GN * GN) continue; ground[o * 4 + 2] = Math.max(ground[o * 4 + 2], 190 * sat(1 - Math.hypot(i, j) / 5.5)); } }
  // ---- forests
  progress(.8, 'Planting pine forests');
  const forest = (x, z) => fbm(x / 620 + 4, z / 620 + 8, 3) * 1.7 + .12;
  let wd2 = .62; if (real) { let c = 0; for (let q = 0; q < XM.length; q += 7) if (XM[q] & 4) c++; wd2 = Math.min(.62, 26000 / Math.max(1, c * 7 * 36 / 289)); }
  const bad = (x, z) => { for (const p of PS) if (Math.hypot(x - p.x, z - p.z) < p.r * 1.03) return true; for (const l of LK) if (Math.hypot(x - l.x, z - l.z) < l.r * 1.2) return true; return false; };
  for (let z = -5900; z < (real ? 5900 : 4500); z += 17) for (let x = -5900; x < 5900; x += 17) { const mk = real ? mAt(x, z) : 0; if (mk & 11) continue; const f = real ? (mk & 4 ? wd2 : mk & 16 ? .055 : mk & 32 ? .012 : .035 + Math.max(0, forest(x, z)) * .06) : forest(x, z); if (f < (real ? 0 : .05) || R() > f * 1.25) continue; const px = x + rr(-8, 8), pz = z + rr(-8, 8), y = hAt(px, pz); if (y < 5 || y > (real ? 1200 : 520) + 60 * noise2(px / 200, pz / 200) || flat(px, pz, 8) > 13) continue; if (real ? mAt(px, pz) & 11 : bad(px, pz)) continue; pine(px, pz, 1.08); }
  if (inst.pine) for (let k = 0; k < inst.pine.length; k += IFL) { const i0 = Math.round((inst.pine[k] + GHALF) / GS), j0 = Math.round((inst.pine[k + 2] + GHALF) / GS); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const o = ((j0 + j) * GN + i0 + i) * 4 + 3; if (o > 0 && o < ground.length) ground[o] = Math.min(255, ground[o] + (i || j ? 26 : 60)); } }

  // ---- holiday props from the asset library, on their own random stream
  { const Q = rngOf(2512), q = (a, b) => a + (b - a) * Q(), ok = (x, z, m) => hAt(x, z) > 4 && hwyD(x, z) > m && !nearRail(x, z); const drop = (t, x, z, yaw, s) => put(t, x, hAt(x, z) - .05, z, yaw, s, s, s);
    for (const [x, y, z, h, id] of sites.tree) { const p = PS.find(k => k.id === id), big = h > 25, n = big ? 14 : 9, r = big ? 21 : 12.5; for (let k = 0; k < n; k++) { const a = k / n * TAU; if (ok(x + Math.cos(a) * r, z + Math.sin(a) * r, 0)) drop('cane', x + Math.cos(a) * r, z + Math.sin(a) * r, -a, 1); } for (let k = 0; k < (big ? 5 : 3); k++) { const a = k * 2.2 + .6, e = big ? 7.5 : 5; drop('giftpile', x + Math.cos(a) * e, z + Math.sin(a) * e, q(0, 6), big ? 1.1 : .75); }
      for (let t = 0, c = 0; t < 60 && c < (big ? 2 : 1); t++) { const a = q(0, TAU), e = q(big ? 40 : 30, big ? 130 : 90), gx = x + Math.cos(a) * e, gz = z + Math.sin(a) * e; if (!ok(gx, gz, 7.5)) continue; let hit = false; for (let i = 0; i < col.length && !hit; i += 8) if (Math.hypot(gx - col[i], gz - col[i + 1]) < 6.5 + Math.hypot(col[i + 2], col[i + 3])) hit = true; if (hit) continue; const yw = Math.atan2(gx - x, gz - z); drop('ginger', gx, gz, yw, 1); solid(gx, gz, 4.6, 4.6, yw, hAt(gx, gz), hAt(gx, gz) + 10); c++; } }
    const near = (t, n, f) => { const a = inst[t]; if (!a) return; for (let i = 0; i < a.length; i += IFL) if (Q() < n) f(a[i], a[i + 2], a[i + 3]); };
    near('shelter', 1, (x, z, yw) => { for (const s of [-1, 1]) { const c = L2W(x, z, yw, s * 7.5, -13); if (ok(c[0], c[1], 1)) drop('ctree', c[0], c[1], q(0, 6), .8); } const g = L2W(x, z, yw, -5.5, -17); drop('giftpile', g[0], g[1], q(0, 6), .55); }); near('cabin', 1, (x, z, yw) => { const c = L2W(x, z, yw, -7, -6); drop('ctree', c[0], c[1], q(0, 6), .85); const s = L2W(x, z, yw, 4, -7.5); drop('snowman', s[0], s[1], yw, 1); }); for (const t of ['hospital', 'orphan', 'church']) near(t, 1, (x, z, yw) => { for (const s of [-1, 1]) { const c = L2W(x, z, yw, s * (t === 'hospital' ? 12 : 8), t === 'church' ? -21 : -17); if (ok(c[0], c[1], .5)) drop('ctree', c[0], c[1], q(0, 6), 1.1); } }); near('snowman', .4, (x, z, yw) => { const c = L2W(x, z, yw, 2.4, .6); if (ok(c[0], c[1], .5)) drop('snowpile', c[0], c[1], q(0, 6), 1); }); }
  // ---- the North Pole: workshop, striped pole, big tree, elf cabins and a lit runway
  if (!real) { const p = PS[11], Q = rngOf(1225), W2 = (u, v) => L2W(p.x, p.z, p.ang, u, v), set = (t, u, v, yaw, s) => { const q = W2(u, v), y = hAt(q[0], q[1]); put(t, q[0], y - .1, q[1], p.ang + yaw, s || 1, s || 1, s || 1); return [q[0], y, q[1]]; };
    { const q = set('workshop', -66, 214, -PI / 2); solid(q[0], q[2], 8.5, 18, p.ang, q[1], q[1] + 17); const t = W2(-66, 214 + 13); solid(t[0], t[1], 4.5, 4.5, p.ang, q[1], q[1] + 38); target('chimney', 'pole', ...(() => { const c = W2(-63, 214 - 9); return [c[0], q[1] + 20.6, c[1]]; })(), 5, null); }
    { const q = set('npole', -27, 246, 0); solid(q[0], q[2], 1.2, 1.2, 0, q[1], q[1] + 25); } { const q = set('xtree', -46, 160, 0, 1.15); sites.tree.push([q[0], q[1], q[2], 34, 'pole']); solid(q[0], q[2], 5.5, 5.5, 0, q[1], q[1] + 31); for (let k = 0; k < 14; k++) { const a = k / 14 * TAU, c = W2(-46 + Math.cos(a) * 20, 160 + Math.sin(a) * 20); if (Math.cos(a) * 20 - 46 < -20) put('cane', c[0], hAt(c[0], c[1]), c[1], p.ang - a); } for (let k = 0; k < 5; k++) set('giftpile', -46 + Math.cos(k * 2.2) * 8, 160 + Math.sin(k * 2.2) * 8, Q() * 6, 1.1); }
    for (let v = -290; v <= 290; v += 20) for (const s of [-1, 1]) set('rwlight', s * 15.5, v, 0); for (const [u, v] of [[-30, 196], [-31, 230], [24, 238], [25, 205], [24, 172]]) set(Q() < .5 ? 'giftpile' : 'cane', u, v, Q() * 6, 1);
    // cabins ring the runway; every one has a chimney and somebody waiting
    let n = 0; for (const [u, v, k] of [[70, 230, 0], [120, 130, 0], [62, 60, 1], [150, 10, 0], [80, -70, 0], [170, -150, 0], [70, -200, 1], [150, -290, 0], [-130, 120, 0], [-70, 40, 1], [-160, -10, 0], [-80, -90, 0], [-175, -160, 0], [-85, -230, 1], [-230, 60, 0], [235, 90, 0], [40, 350, 0], [-150, 310, 0], [240, -90, 0], [-20, -385, 0]]) { const c = W2(u, v), yw = p.ang + (u > 0 ? PI / 2 : -PI / 2) + (Q() - .5) * .5, y = lowest(c[0], c[1], 5) - .3; if (k) { put('ginger', c[0], y, c[1], yw); solid(c[0], c[1], 4.6, 4.6, yw, y, y + 10); } else { put('cabin', c[0], y, c[1], yw); solid(c[0], c[1], 5, 4, yw, y, y + 6.2); const q = L2W(c[0], c[1], yw, 3.1, .4); target('village', 'pole', q[0], y + 7.7, q[1], 4.5, 'cabin'); n++; } const g = L2W(c[0], c[1], yw, -8, -7); put('ctree', g[0], hAt(g[0], g[1]), g[1], Q() * 6); const e = L2W(c[0], c[1], yw, 5, -8); put('elf', e[0], hAt(e[0], e[1]), e[1], yw); put('lamp', ...(() => { const l = L2W(c[0], c[1], yw, 0, -11); sites.lamp.push([l[0], hAt(l[0], l[1]) + 5.4, l[1]]); return [l[0], hAt(l[0], l[1]), l[1]]; })(), yw); }
    for (let k = 0; k < 26; k++) { const u = -52 + (Q() - .5) * 60, v = 190 + (Q() - .5) * 90; if (u > -20 || Math.hypot(u + 66, v - 214) < 21 || Math.hypot(u + 46, v - 160) < 9) continue; set('elf', u, v, Q() * TAU, .9 + Q() * .2); } for (let k = 0; k < 90; k++) { const a = Q() * TAU, r = p.r * (.72 + Q() * .5), u = Math.cos(a) * r, v = Math.sin(a) * r; if (Math.abs(u) < 46) continue; const c = W2(u, v); pine(c[0], c[1], 1); } }
  // ---- normals
  progress(.88, 'Carving the snowdrifts');
  const nrm = new Uint8Array(HN * HN * 4);
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) { const o = j * HN + i, l = H[j * HN + (i + HN - 1) % HN], r = H[j * HN + (i + 1) % HN], u = H[((j + HN - 1) % HN) * HN + i], d = H[((j + 1) % HN) * HN + i], nx = l - r, nz = u - d, ny = 2 * HS, q = 1 / Math.hypot(nx, ny, nz); nrm[o * 4] = (nx * q * .5 + .5) * 255; nrm[o * 4 + 1] = (nz * q * .5 + .5) * 255; nrm[o * 4 + 2] = clamp(128 + ((l + r + u + d) / 4 - H[o]) * -14, 0, 255); nrm[o * 4 + 3] = 255; }

  // ---- sort instances into culling cells
  progress(.92, 'Counting chimneys');
  const out = {}, order = {};
  for (const t in inst) {
    const a = inst[t], n = a.length / IFL, start = new Uint32Array(CN * CN + 1), cell = new Uint32Array(n);
    for (let i = 0; i < n; i++) { const c = clamp(Math.floor((a[i * IFL] + CHALF) / CELL), 0, CN - 1) + clamp(Math.floor((a[i * IFL + 2] + CHALF) / CELL), 0, CN - 1) * CN; cell[i] = c; start[c + 1]++; }
    for (let i = 0; i < CN * CN; i++) start[i + 1] += start[i];
    const cur = start.slice(), data = new Float32Array(a.length), map = new Uint32Array(n);
    for (let i = 0; i < n; i++) { const k = cur[cell[i]]++; map[i] = k; for (let q = 0; q < IFL; q++) data[k * IFL + q] = a[i * IFL + q]; }
    out[t] = { data, start, n }; order[t] = map;
  }
  for (const t of targets) if (t.it) t.ii = order[t.it][t.ii];
  return { H, nrm, ground, inst: out, col: new Float32Array(col), targets, sites, roads, roadT, rail, railT, mini: real ? realMini(real.mask, roadSd) : null, meta: real ? { places: PS, sea: real.sea, ships: targets.some(t => t.type === 'ship'), name: real.name, bld: real.B.length, home: real.home || null, streets: real.streets } : null };
}

// ===== Smooth character meshes: signed-distance shapes turned into triangles =====
// prim: {t:'e' ellipsoid|'c' capsule|'b' round box, a,b,r,r2, k blend, m material index, bone, cut}
function sdfPrim(p, x, y, z) {
  if (p.t === 'c') { const ax = p.a[0], ay = p.a[1], az = p.a[2], dx = p.b[0] - ax, dy = p.b[1] - ay, dz = p.b[2] - az, h = sat(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz)), X = x - ax - dx * h, Y = y - ay - dy * h, Z = z - az - dz * h; return Math.sqrt(X * X + Y * Y + Z * Z) - (p.r + (p.r2 - p.r) * h); }
  let X = x - p.a[0], Y = y - p.a[1], Z = z - p.a[2];
  if (p.rx) { const c = Math.cos(p.rx), s = Math.sin(p.rx), q = Y * c + Z * s; Z = -Y * s + Z * c; Y = q; }
  if (p.rz) { const c = Math.cos(p.rz), s = Math.sin(p.rz), q = X * c + Y * s; Y = -X * s + Y * c; X = q; }
  if (p.t === 'e') { const a = X / p.r[0], b = Y / p.r[1], c = Z / p.r[2], k0 = Math.sqrt(a * a + b * b + c * c), a2 = a / p.r[0], b2 = b / p.r[1], c2 = c / p.r[2], k1 = Math.sqrt(a2 * a2 + b2 * b2 + c2 * c2); return k0 < 1e-6 ? -Math.min(...p.r) : k0 * (k0 - 1) / k1; }
  if (p.t === 't') { const q = Math.hypot(X, Z) - p.r[0]; return Math.hypot(q, Y * (p.sq || 1)) - p.r[1]; }
  const qx = Math.abs(X) - p.r[0] + p.q, qy = Math.abs(Y) - p.r[1] + p.q, qz = Math.abs(Z) - p.r[2] + p.q; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(0, Math.max(qx, qy, qz)) - p.q;
}
function polygonize(prims, mats, lo, hi, vx, paint) {
  const nx = Math.ceil((hi[0] - lo[0]) / vx) + 1, ny = Math.ceil((hi[1] - lo[1]) / vx) + 1, nz = Math.ceil((hi[2] - lo[2]) / vx) + 1, D = new Float32Array(nx * ny * nz);
  const field = (x, y, z) => { let d = 1e3; for (let i = 0; i < prims.length; i++) { const p = prims[i], e = sdfPrim(p, x, y, z); if (p.neg) { d = Math.max(d, -e); continue; } const k = p.k; if (k > 0) { const h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * .25; } else if (e < d) d = e; } return d; };
  // coarse pass first: only cells near the surface get the full-resolution field
  const Q = 4, qx = Math.ceil(nx / Q), qy = Math.ceil(ny / Q), qz = Math.ceil(nz / Q), band = vx * Q * 1.9;
  for (let c = 0; c < qz; c++) for (let b = 0; b < qy; b++) for (let a = 0; a < qx; a++) {
    const d0 = field(lo[0] + (a * Q + 1.5) * vx, lo[1] + (b * Q + 1.5) * vx, lo[2] + (c * Q + 1.5) * vx), near = Math.abs(d0) < band;
    for (let k = c * Q; k < Math.min(nz, c * Q + Q); k++) for (let j = b * Q; j < Math.min(ny, b * Q + Q); j++) for (let i = a * Q; i < Math.min(nx, a * Q + Q); i++) D[i + nx * (j + ny * k)] = near ? field(lo[0] + i * vx, lo[1] + j * vx, lo[2] + k * vx) : d0;
  }
  const vi = new Int32Array(nx * ny * nz).fill(-1), P = [], sx = 1, sy = nx, sz = nx * ny, cr = [0, sx, sy, sx + sy, sz, sz + sx, sz + sy, sz + sx + sy], ed = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const o = i + j * sy + k * sz; let m = 0; for (let c = 0; c < 8; c++) if (D[o + cr[c]] < 0) m |= 1 << c; if (m === 0 || m === 255) continue; let ax = 0, ay = 0, az = 0, n = 0; for (const [a, b] of ed) { const da = D[o + cr[a]], db = D[o + cr[b]]; if (da < 0 === db < 0) continue; const t = da / (da - db); ax += (a & 1) + ((b & 1) - (a & 1)) * t; ay += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; az += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; } vi[o] = P.length / 3; P.push(lo[0] + (i + ax / n) * vx, lo[1] + (j + ay / n) * vx, lo[2] + (k + az / n) * vx); }
  const I = [], quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; f ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = i + j * sy + k * sz, s = D[o] < 0; if (s !== D[o + sx] < 0) quad(vi[o - sy - sz], vi[o - sz], vi[o], vi[o - sy], s); if (s !== D[o + sy] < 0) quad(vi[o - sx - sz], vi[o - sx], vi[o], vi[o - sz], s); if (s !== D[o + sz] < 0) quad(vi[o - sx - sy], vi[o - sy], vi[o], vi[o - sx], s); }
  // vertex attributes: smooth normals from the field, colours and skin weights from the nearest shapes
  const n = P.length / 3, buf = new ArrayBuffer(n * 32), f = new Float32Array(buf), u = new Uint8Array(buf), s8 = new Int8Array(buf), e = vx * .6;
  for (let i = 0; i < n; i++) {
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], gx, gy, gz, l;
    { const d = field(x, y, z); gx = field(x + e, y, z) - field(x - e, y, z); gy = field(x, y + e, z) - field(x, y - e, z); gz = field(x, y, z + e) - field(x, y, z - e); l = 1 / (Math.hypot(gx, gy, gz) || 1); const q = clamp(d, -vx, vx) * .8; x -= gx * l * q; y -= gy * l * q; z -= gz * l * q; }
    const o = i * 32; f[i * 8] = x; f[i * 8 + 1] = y; f[i * 8 + 2] = z; s8[o + 12] = gx * l * 127; s8[o + 13] = gy * l * 127; s8[o + 14] = gz * l * 127;
    let best = 1e9, mi = 0; const w = new Map(); let dm = 1e9; const ds = prims.map(p => p.neg ? 1e9 : sdfPrim(p, x, y, z)); for (let q = 0; q < prims.length; q++) { const d = ds[q] - (prims[q].pri || 0); if (d < best) { best = d; mi = prims[q].m; } if (ds[q] < dm) dm = ds[q]; }
    for (let q = 0; q < prims.length; q++) { const e2 = Math.exp(-(ds[q] - dm) / .028); if (e2 > .02) w.set(prims[q].bone, (w.get(prims[q].bone) || 0) + e2); }
    let c = mats[mi]; if (paint) c = paint(x, y, z, mi, c) || c;
    u[o + 16] = c[0]; u[o + 17] = c[1]; u[o + 18] = c[2]; u[o + 19] = (c[3] || 0) * 255; u[o + 20] = c[4] * 255; u[o + 21] = (c[5] || 0) * 255; u[o + 22] = c[6] || 0; u[o + 23] = 255;
    const ws = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), tot = ws.reduce((a, b) => a + b[1], 0); for (let q = 0; q < 4; q++) { u[o + 24 + q] = ws[q] ? ws[q][0] : 0; u[o + 28 + q] = ws[q] ? Math.round(ws[q][1] / tot * 255) : 0; }
  }
  return { v: new Uint8Array(buf), i: new Uint32Array(I), n };
}

// colour rows: r,g,b, emissive, roughness, metal, shader id (9 = fur/cloth fuzz, 10 = skin)
const cap = (a, b, r, r2, k, m, bone, x) => ({ t: 'c', a, b, r, r2, k, m, bone, ...x }), ell = (a, r, k, m, bone, x) => ({ t: 'e', a, r, k, m, bone, ...x });

function deerMesh(vx) { // forward is -z, hooves at y=0, withers about 1.15 m
  const F = 0, D = 1, C = 2, HF = 3, LE = 4, GO = 5, NO = 6, RD = 7;
  const mats = [[122, 78, 46, 0, .85, 0, 9], [82, 50, 30, 0, .88, 0, 9], [214, 192, 160, 0, .9, 0, 9], [30, 24, 22, 0, .45, 0, 0], [98, 20, 18, 0, .42, 0, 0], [240, 184, 74, 0, .22, 1, 0], [26, 20, 20, 0, .3, 0, 0], [150, 24, 24, 0, .5, 0, 0]];
  const p = [
    ell([0, .97, -.36], [.215, .285, .33], .1, F, 0), ell([0, .97, .02], [.215, .235, .42], .16, F, 0), ell([0, .99, .43], [.205, .25, .3], .16, F, 1),
    ell([0, .82, -.5], [.13, .2, .17], .1, C, 0), cap([0, 1.05, -.52], [0, 1.4, -.8], .165, .105, .12, F, 2), cap([0, .93, -.62], [0, 1.28, -.84], .1, .07, .08, C, 2),
    ell([0, 1.5, -.88], [.095, .1, .135], .06, F, 3), cap([0, 1.485, -.95], [0, 1.4, -1.16], .078, .055, .05, F, 3), ell([0, 1.375, -1.175], [.06, .052, .06], .04, D, 3), ell([0, 1.345, -1.12], [.046, .036, .07], .03, C, 3), ell([0, 1.395, -1.228], [.03, .024, .02], .012, NO, 3, { pri: .012 }),
    ell([.055, 1.535, -.945], [.034, .03, .04], .03, D, 3), ell([-.055, 1.535, -.945], [.034, .03, .04], .03, D, 3),
    ell([.15, 1.585, -.82], [.085, .034, .045], .02, F, 13, { rz: .5 }), ell([-.15, 1.585, -.82], [.085, .034, .045], .02, F, 14, { rz: -.5 }),
    cap([0, 1.09, .7], [0, .98, .82], .06, .035, .05, C, 4)
  ];
  [[.125, -.42, 5, 0], [-.125, -.42, 7, 0], [.13, .47, 9, 1], [-.13, .47, 11, 1]].forEach(([x, z, b, h]) => {
    if (h) { p.push(ell([x * .95, .87, z], [.095, .2, .155], .1, F, b)); p.push(cap([x, .75, z - .02], [x, .52, z + .07], .083, .045, .06, F, b)); p.push(cap([x, .52, z + .07], [x, .13, z - .0], .043, .031, .02, D, b + 1)); }
    else { p.push(ell([x, .86, z], [.08, .17, .115], .1, F, b)); p.push(cap([x, .75, z], [x, .48, z - .01], .068, .043, .06, F, b)); p.push(cap([x, .48, z - .01], [x, .13, z], .041, .03, .02, D, b + 1)); }
    p.push(cap([x, .13, z], [x, .035, z - .035], .036, .05, .015, HF, b + 1));
  });
  const belts = (x, y, z, mi, c) => { // leather harness painted as raised-looking bands
    if (mi === HF || mi === NO) return; const gz = z + .2, body = y > .62 && y < 1.3 && z < .75 && z > -.75;
    if (body && Math.abs(z + .12) < .035 && Math.abs(x) < .3) return mats[LE]; if (body && Math.abs(z - .34) < .026) return mats[LE]; if (z > -.12 && z < .74 && Math.abs(y - .98) < .026 && Math.abs(x) > .1) return mats[LE];
    const q = (y - .95) * .62 + (z + .57) * .78; if (z < -.38 && z > -.86 && Math.abs(q) < .034 && y > .68 && y < 1.34) return Math.abs(q) < .012 ? mats[GO] : mats[RD];
    if (z < -1.02 && z > -1.055 && y > 1.3) return mats[LE]; if (mi === F && y < .86 && y > .6 && Math.abs(z) < .32 && Math.abs(x) < .1) return mats[C]; };
  return polygonize(p, mats, [-.33, -.03, -1.3], [.33, 1.72, .92], vx, belts);
}
function santaMesh(vx) { // seated, hips at y=0, facing -z
  const R = 0, W = 1, S = 2, B = 3, G = 4, H = 5, N = 6, L = 7;
  const mats = [[176, 18, 24, 0, .78, 0, 9], [244, 240, 234, 0, .95, 0, 9], [232, 168, 138, 0, .55, 0, 10], [26, 22, 22, 0, .35, 0, 0], [236, 178, 70, 0, .22, 1, 0], [250, 247, 242, 0, .92, 0, 9], [226, 128, 108, 0, .5, 0, 10], [122, 36, 36, 0, .5, 0, 10]];
  const p = [
    ell([0, .2, .02], [.33, .3, .3], .1, R, 0), ell([0, .42, -.02], [.335, .31, .305], .12, R, 1), ell([0, .66, .03], [.265, .2, .205], .12, R, 1),
    { t: 't', a: [0, .245, -.005], r: [.318, .03], sq: .62, k: .01, m: B, bone: 0, pri: .01 }, { t: 'b', a: [0, .245, -.345], r: [.062, .052, .02], q: .012, k: 0, m: G, bone: 0, pri: .02 }, { t: 'b', a: [0, .245, -.362], r: [.036, .028, .012], q: .008, k: 0, m: B, bone: 0, pri: .03 },
    { t: 't', a: [0, .035, .0], r: [.318, .062], k: .02, m: W, bone: 0, pri: .01 }, cap([0, .16, -.325], [0, .56, -.315], .035, .035, .012, W, 1, { pri: .008 }),
    { t: 't', a: [0, .8, .0], r: [.125, .068], k: .03, m: W, bone: 1, pri: .008 },
    // legs and boots
    cap([.15, .02, -.1], [.17, -.0, -.5], .135, .105, .07, R, 0), cap([-.15, .02, -.1], [-.17, -.0, -.5], .135, .105, .07, R, 0), cap([.17, -.02, -.53], [.18, -.3, -.58], .1, .092, .03, B, 0), cap([-.17, -.02, -.53], [-.18, -.3, -.58], .1, .092, .03, B, 0), { t: 't', a: [.172, -.1, -.545], r: [.09, .04], k: .015, m: W, bone: 0, pri: .01 }, { t: 't', a: [-.172, -.1, -.545], r: [.09, .04], k: .015, m: W, bone: 0, pri: .01 }, cap([.18, -.41, -.56], [.185, -.42, -.74], .085, .075, .05, B, 0), cap([-.18, -.41, -.56], [-.185, -.42, -.74], .085, .075, .05, B, 0),
    // head
    ell([0, .985, -.015], [.158, .172, .165], .02, S, 2), ell([.078, .955, -.135], [.056, .05, .05], .04, N, 2), ell([-.078, .955, -.135], [.056, .05, .05], .04, N, 2), ell([0, .965, -.196], [.043, .038, .044], .022, N, 2, { pri: .004 }), ell([.162, .985, .0], [.026, .044, .034], .015, S, 2), ell([-.162, .985, .0], [.026, .044, .034], .015, S, 2),
    ell([.064, 1.05, -.156], [.048, .017, .022], .008, H, 2, { rz: .22, pri: .012 }), ell([-.064, 1.05, -.156], [.048, .017, .022], .008, H, 2, { rz: -.22, pri: .012 }),
    // beard and moustache
    ell([0, .845, -.115], [.158, .125, .11], .05, H, 2, { pri: .006 }), ell([.105, .905, -.05], [.075, .12, .1], .05, H, 2), ell([-.105, .905, -.05], [.075, .12, .1], .05, H, 2), ell([0, .7, -.215], [.15, .15, .09], .08, H, 5, { pri: .008 }), ell([.055, .6, -.262], [.08, .11, .055], .05, H, 5, { pri: .008 }), ell([-.05, .57, -.265], [.075, .11, .052], .05, H, 5, { pri: .008 }), cap([.018, .925, -.2], [.112, .892, -.158], .03, .014, .02, H, 2, { pri: .014 }), cap([-.018, .925, -.2], [-.112, .892, -.158], .03, .014, .02, H, 2, { pri: .014 }), ell([0, .888, -.196], [.03, .014, .018], 0, L, 2, { pri: .008 }),
    // hat
    { t: 't', a: [0, 1.095, -.005], r: [.142, .05], k: .02, m: W, bone: 2, pri: .012 }, cap([0, 1.12, 0], [0, 1.25, .05], .142, .1, .04, R, 2), cap([0, 1.25, .05], [.02, 1.36, .15], .1, .066, .06, R, 3), cap([.02, 1.36, .15], [.05, 1.31, .3], .066, .036, .05, R, 4), ell([.055, 1.285, .345], [.062, .062, .062], .01, W, 4, { pri: .01 })
  ];
  // arms: rest pose reaching forward and down; bones 6,7 = +x arm, 8,9 = -x arm
  for (const [s, b] of [[1, 6], [-1, 8]]) { p.push(ell([s * .27, .68, .02], [.12, .125, .125], .07, R, b)); p.push(cap([s * .29, .67, .01], [s * .4, .44, -.08], .108, .092, .05, R, b)); p.push(cap([s * .4, .44, -.08], [s * .33, .37, -.32], .094, .078, .03, R, b + 1)); p.push(cap([s * .335, .37, -.325], [s * .331, .367, -.345], .092, .092, .012, W, b + 1, { pri: .006 })); p.push(ell([s * .325, .36, -.425], [.062, .058, .07], .02, B, b + 1)); p.push(cap([s * .3, .39, -.415], [s * .275, .4, -.46], .026, .022, .02, B, b + 1)); p.push(ell([s * .322, .352, -.475], [.052, .046, .032], .02, B, b + 1)); }
  return polygonize(p, mats, [-.56, -.54, -.86], [.56, 1.48, .46], vx);
}
function sackMesh(vx) { // Santa's sack, opening at the top
  const mats = [[168, 20, 26, 0, .86, 0, 9], [246, 240, 230, 0, .95, 0, 9], [236, 178, 70, 0, .25, 1, 0], [52, 14, 16, 0, .9, 0, 9]];
  const p = [ell([0, .42, 0], [.62, .5, .46], .1, 0, 0), ell([.24, .3, .1], [.42, .34, .4], .14, 0, 0), ell([-.28, .32, .05], [.4, .36, .42], .14, 0, 0), cap([0, .75, 0], [0, .98, .02], .4, .36, .1, 0, 0), { t: 't', a: [0, .9, .01], r: [.36, .026], k: .012, m: 2, bone: 0, pri: .012 }, { t: 't', a: [0, 1.06, .02], r: [.38, .085], k: .04, m: 1, bone: 0, pri: .01 }, ell([0, 1.12, .02], [.3, .12, .3], .03, 3, 0, { neg: true })];
  return polygonize(p, mats, [-.75, -.16, -.58], [.75, 1.24, .58], vx);
}
function buildChars(q) { return { deer: deerMesh(q ? .025 : .032), santa: santaMesh(q ? .018 : .023), sack: sackMesh(q ? .035 : .045) }; }
