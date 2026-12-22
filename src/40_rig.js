// ===== Santa, the sleigh and the nine reindeer: posing and drawing =====
const about = (p, m) => { const o = new Float32Array(m); o[12] = p[0] - (m[0] * p[0] + m[4] * p[1] + m[8] * p[2]); o[13] = p[1] - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2]); o[14] = p[2] - (m[2] * p[0] + m[6] * p[1] + m[10] * p[2]); return o; };
const rotX = (p, a) => about(p, M.rx(a)), euler = (p, x, y, z) => about(p, M.mul(M.ry(y), M.mul(M.rx(x), M.rz(z))));
const frame2 = (d, pole) => { const y = V.norm(d), x = V.norm(V.cross(y, pole)), z = V.cross(x, y); return [x, y, z]; };
const boneMap = (s0, d0, p0, s1, d1, p1) => { const A = frame2(d0, p0), B = frame2(d1, p1), m = new Float32Array(16); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] = B[0][r] * A[0][c] + B[1][r] * A[1][c] + B[2][r] * A[2][c]; m[15] = 1; const q = M.dir(m, s0); m[12] = s1[0] - q[0]; m[13] = s1[1] - q[1]; m[14] = s1[2] - q[2]; return m; };
const PIV = .85; // roll axis height
const Rig = {
  deer: [], hist: [], roll: 0, kx: 0, ky: 0, t: 0, reach: 0, look: 0, startle: 0, flinch: 0, M: M.id(), base: M.id(), hatA: 0, hatV: 0, breathT: 0, sway: 0,
  init() { const r = rngOf(31); this.deer = []; for (let i = 0; i < 9; i++) { const pair = i < 8 ? i >> 1 : 4, side = i < 8 ? (i & 1 ? 1 : -1) : 0; this.deer.push({ pair, x: side * .66, z: -(3.35 + pair * 2.35), ph: r() * TAU, sp: .94 + r() * .12, bob: r() * TAU, tone: r(), bones: new Float32Array(15 * 16), m: M.id(), ear: r() * 9, s: i === 8 ? 1 : .97 + r() * .06 }); } this.sb = new Float32Array(10 * 16); this.hist = []; },
  rollAt(d) { const h = this.hist; if (!h.length) return 0; const t = this.t - d; for (let i = h.length - 1; i > 0; i--) if (h[i - 1][0] <= t) { const a = h[i - 1], b = h[i], k = sat((t - a[0]) / (b[0] - a[0] || 1)); return lerp(a[1], b[1], k); } return h[0][1]; },
  update(dt, S) { // S: pos, yaw, pitch, roll (unwrapped), speed, yawRate, pitchRate, boost, steer, throttle
    this.t += dt; this.ft = Math.floor(this.t * 14) / 14; this.hist.push([this.t, S.roll]); while (this.hist.length > 2 && this.hist[1][0] < this.t - .6) this.hist.shift();
    const v = Math.max(S.speed, 24), f = 1 - Math.exp(-dt * 7); this.kx = lerp(this.kx, clamp(S.yawRate / v, -.035, .035), f); this.ky = lerp(this.ky, clamp(S.pitchRate / v, -.05, .05), f);
    this.base = M.chain(M.t(...S.pos), M.ry(-S.yaw), M.rx(S.pitch)); const gait = (1.5 + S.speed * .013) * (1 + S.boost * .25);
    this.srl = Math.round(this.rollAt(.16) / (TAU / 48)) * TAU / 48; this.M = M.chain(this.base, M.t(0, PIV, 0), M.rz(-this.srl), M.t(0, -PIV + Math.sin(this.t * 2.1) * .025, 0), M.rx(Math.sin(this.t * 1.7) * .008 + this.ky * 1.5));
    this.startle = Math.max(0, this.startle - dt * .9); this.flinch = Math.max(0, this.flinch - dt * 1.4);
    for (const d of this.deer) {
      const s = -d.z, a = this.kx * s, b = this.ky * s, x = this.kx * s * s * .5, y = this.ky * s * s * .5, rl = Math.round(this.rollAt((4 - d.pair) * .032 + .02) / (TAU / 48)) * TAU / 48; d.ph += dt * gait * TAU * d.sp * (1 + this.startle * .25); const bob = Math.sin(d.ph) * .055 + Math.sin(this.t * .9 + d.bob) * .03;
      d.m = M.chain(this.base, M.t(x, y, -s), M.ry(-a), M.rx(b), M.t(0, PIV, 0), M.rz(-rl), M.t(d.x, -PIV - .12 + bob, 0), M.rx(Math.cos(d.ph) * .045), M.s(d.s)); d.up = Math.max(0, surfaceAt(d.m[12], d.m[14]) + .02 - d.m[13]); this.pose(d, S);
    }
    { const D = this.deer, n = D.length; for (let i = n - 2; i >= 0; i--) for (const k of [i + 1, i + 2]) if (k < n) D[i].up = Math.max(D[i].up, D[k].up - (k - i > 1 || k === n - 1 ? 1 : .5)); for (let i = 1; i < n; i++) for (const k of [i - 1, i - 2]) if (k >= 0) D[i].up = Math.max(D[i].up, D[k].up - 1); for (const d of D) d.m[13] += d.up; this.M[13] += Math.max(0, D[0].up - 1.2); } // the whole team rides up together over a cliff edge
    this.poseSanta(dt, S);
  },
  ft: 0,
  pose(d, S) { // 16 drawings per gallop
    const p = Math.floor(d.ph / TAU * 16) * TAU / 16, st = this.startle, B = d.bones, set = (i, m) => B.set(m, i * 16), turn = clamp(this.kx * 26, -.5, .5), rear = rotX([0, 1, .2], Math.sin(p + .6) * .09); set(0, M.id()); set(1, rear);
    const neck = euler([0, 1.05, -.52], .10 * Math.sin(p + 2.2) + .16 * st - .04, -turn * .5, 0), head = M.mul(neck, euler([0, 1.45, -.86], -.10 * Math.sin(p + 2.6) - .05 + .10 * st + .04 * Math.sin(this.ft * 1.3 + d.bob), -turn * .5, .05 * Math.sin(this.ft * .8 + d.bob))); set(2, neck); set(3, head); d.head = head;
    set(4, M.mul(rear, euler([0, 1.09, .7], .35 + .25 * Math.sin(p * 1.0), .3 * Math.sin(this.ft * 5 + d.bob), 0)));
    [[.125, 0, 5], [-.125, .42, 7]].forEach(([x, o, b]) => { const q = p + o + d.x * .2, up = rotX([x, .86, -.42], .12 + .72 * Math.sin(q)), lo = M.mul(up, rotX([x, .48, -.43], -.12 - 1.35 * Math.pow(sat(Math.cos(q + .25)), 1.2))); set(b, up); set(b + 1, lo); });
    [[.13, 0, 9], [-.13, .38, 11]].forEach(([x, o, b]) => { const q = p + PI * .92 + o, up = M.mul(rear, rotX([x, .87, .47], .02 + .66 * Math.sin(q))), lo = M.mul(up, rotX([x, .52, .54], -.10 + .55 * sat(-Math.sin(q)) - .85 * Math.pow(sat(Math.cos(q)), 1.3))); set(b, up); set(b + 1, lo); });
    const fl = Math.max(0, Math.sin(this.t * 1.1 + d.ear) - .93) * 6; for (const [s, i] of [[1, 13], [-1, 14]]) set(i, M.mul(head, euler([s * .09, 1.565, -.84], -.5 * st - .15 * S.boost, s * (.2 * st + fl), s * (.12 * Math.sin(p + s) - .35 * st))));
  },
  throwT: -1, throwSide: 1,
  startThrow() { this.throwT = 0; },
  poseSanta(dt, S) {
    const B = this.sb, set = (i, m) => B.set(m, i * 16), t = this.ft; let lean = clamp(S.steer, -1, 1) * .22, fwdLean = -.05 - S.boost * .12 + clamp(this.ky * 7, -.3, .42) + clamp(S.throttle, -1, 1) * -.06, fl = this.flinch; if (this.throwT >= 0) { this.throwT += dt; if (this.throwT > .62) this.throwT = -1; }
    const tt = this.throwT, back = tt >= 0 ? sstep(0, .2, tt) * (1 - sstep(.26, .4, tt)) : 0, fling = tt >= 0 ? sstep(.24, .36, tt) * (1 - sstep(.46, .62, tt)) : 0;
    const torso = euler([0, .25, 0], fwdLean + fl * .28 + fling * -.16, -back * .55 + fling * .2, -lean - back * .1), head = M.mul(torso, euler([0, .84, 0], -.02 + fl * .25 + Math.sin(t * 1.9) * .02 - fwdLean * .6, -this.look * .8 - lean * .8 - back * .5, lean * .6 + Math.sin(t * 1.2) * .02));
    const wind = sat(S.speed / 90), tgt = .25 + wind * .75, acc = (tgt - this.hatA) * 60 - this.hatV * 5 + Math.sin(t * 13) * wind * 7 + Math.sin(t * 7.3) * wind * 5; this.hatV += acc * dt; this.hatA = clamp(this.hatA + this.hatV * dt, -.6, 1.5); const hm = M.mul(head, euler([0, 1.24, .04], this.hatA * .22, S.steer * .22, S.steer * .3 + Math.sin(t * 9) * .05 * wind)), tip = M.mul(hm, euler([.02, 1.35, .14], -this.hatA * .45 + Math.sin(t * 11) * .12 * wind, Math.sin(t * 8) * .22 * wind, 0)), beard = M.mul(head, euler([0, .86, -.16], .06 + wind * .10 + Math.sin(t * 10.5) * .07 * wind, S.steer * -.18 + Math.sin(t * 7.7) * .09 * wind, Math.sin(t * 6.1) * .06 * wind));
    set(0, M.id()); set(1, torso); const hide = S.hideHead ? M.chain(M.t(0, .4, .1), M.s(.001)) : null; set(2, hide || head); set(3, hide || hm); set(4, hide || tip); set(5, hide || beard);
    this.hands = []; const pull = S.pitchIn || 0, sway = Math.sin(t * 5.2) * .012;
    for (const [s, b] of [[1, 6], [-1, 8]]) { let T = [s * .29, .72 + pull * .07 + sway * s + fl * .12, -.50 + pull * .07 + s * S.steer * .07]; if (s > 0) { if (back > 0) T = V.lerp(T, [.3, .72, .62], back); if (fling > 0) T = V.lerp(T, [.62, .92, -.34], fling); } const S0 = [s * .27, .69, .02], E0 = [s * .4, .44, -.08], H0 = [s * .33, .365, -.4], L1 = V.dist(S0, E0), L2 = V.dist(E0, H0), Sh = M.pt(torso, S0); let D = V.sub(T, Sh), L = V.len(D); if (L > (L1 + L2) * .985) { D = V.mul(D, (L1 + L2) * .985 / L); L = (L1 + L2) * .985; } const ca = clamp((L1 * L1 + L * L - L2 * L2) / (2 * L1 * L), -1, 1), pole = V.norm([s * .8, -1, .25]), dn = V.norm(D), pp = V.norm(V.sub(pole, V.mul(dn, V.dot(pole, dn)))), E = V.add(Sh, V.add(V.mul(dn, L1 * ca), V.mul(pp, L1 * Math.sqrt(1 - ca * ca)))), H = V.add(Sh, D), p0 = V.norm([s * .8, -1, .25]); set(b, boneMap(S0, V.sub(E0, S0), p0, Sh, V.sub(E, Sh), pole)); set(b + 1, boneMap(E0, V.sub(H0, E0), p0, E, V.sub(H, E), pole)); this.hands.push(M.pt(this.sM(), H)); }
    this.headM = head;
  },
  sM() { return M.mul(this.M, M.t(0, .87, .12)); },
  drawDeer(d, i, bo, fill) { const O = R.rig; O.push(['c_deer', d.m, { fill, bones: d.bones }]); const h = M.mul(d.m, d.head); O.push(['antlers', h, { fill: fill + .05 }]); O.push(['harness', d.m, { fill: fill + bo * 1.6, noSh: true }]); return h; },
  drawSleigh(S, part) { const O = R.rig, hp = S.hp, bo = S.boost, fl = hp < 55 ? (Math.sin(this.ft * 31) + Math.sin(this.ft * 17.3) > (hp - 30) / 25 ? 1 : .12) : 1, fill = .13 + bo * .10 + (S.fill || 0), soot = sat((70 - hp) / 70) * .7, pc = S.paint || [.42, .006, .012], paint = [pc[0] * (1 - soot * .8), pc[1] * (1 - soot) + .01 * soot, pc[2] * (1 - soot) + .01 * soot, 1], sM = this.sM(), sack = M.chain(this.M, M.t(0, .50, 1.0), M.rx(.10), M.s(.98)); this.fl = fl;
    if (part !== 'santa') { O.push(['sleigh', this.M, { fill, paint }]); O.push(['sleighlights', this.M, { fill, em: fl * (Math.floor(this.ft * 3) & 1 ? 1.15 : .8) * (1 + bo), noSh: true }]); O.push(['c_sack', sack, { fill, bones: IDB }]); if (S.presents > 0) O.push(['sackgifts', sack, { fill }]); }
    if (part !== 'sleigh') { O.push(['c_santa', sM, { fill: fill + .07, bones: this.sb, paint: [...(S.outfit || [1, 1, 1]), 1] }]); if (!S.hideHead) O.push(['santaeyes', M.mul(sM, this.headM), { fill, noSh: true }]); } },
  draw(S, cam) { // queue every part, using replacement sheets where they exist
    const bo = S.boost, fill = .11 + bo * .10 + (S.fill || 0), c = cam && !S.plain ? SPR.sheets : {}, first = S.cockpit; if (c.rig && !first) { SPR.put('rig', this.base, cam, S, this.deer[8].ph); this.nose = M.pt(M.mul(this.deer[8].m, this.deer[8].head), [0, 1.39, -1.3]); this.fl = 1; return this.lights(S, bo); }
    if (!first) { if (c.sleigh) { SPR.put('sleigh', this.M, cam, S, this.deer[8].ph); this.fl = 1; } else this.drawSleigh(S, c.santa ? 'sleigh' : 'all'); if (c.santa && !c.sleigh && !S.hideHead) SPR.put('santa', this.sM(), cam, S, this.deer[8].ph); }
    let h = null; this.deer.forEach((d, i) => { if (c.deer) { SPR.put('deer', d.m, cam, S, d.ph); h = M.mul(d.m, d.head); } else h = this.drawDeer(d, i, bo, fill); if (i === 8) O9(h, S); }); this.reins(bo, first); this.nose = M.pt(h, [0, 1.39, -1.3]); this.lights(S, bo);
  },
  lights(S, bo) { const fl = this.fl === undefined ? 1 : this.fl; R.light(this.nose, 1.5 + (S.guide || 0) * 5, .10, .06, 7 + (S.guide || 0) * 20, .35); R.part(...this.nose, .30 + (S.guide || 0) * .5, 2.6, .20, .10, .9, 1); R.light(M.pt(this.M, [0, 1.6, -.2]), .55 * fl + bo * 1.6, .30 * fl + bo * 1.0, .12 * fl + bo * .35, 5 + bo * 9, .3); if (bo > .02) for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const p = M.pt(this.M, [s * .52, .03, 1.6 - k * .7]); R.part(...p, .40, 2.4, 1.5, .4, bo * .7, 1); } },
  reins(bo, first) {
    const L = [70, 30, 20], G = [236, 180, 74], sg = (a, b, n, sag) => { const o = []; for (let i = 0; i < n; i++) { const t = i / n; o.push([lerp(a[0], b[0], t) , lerp(a[1], b[1], t) - 4 * t * (1 - t) * sag, lerp(a[2], b[2], t)]); } return o; }, dp = (d, p) => M.pt(d.m, p); this.links = [];
    for (const s of [1, -1]) { const hand = this.hands[s > 0 ? 0 : 1], over = M.pt(this.M, [s * .3, 1.62, -1.45]); let pts = first ? [] : [hand, ...sg(over, dp(this.deer[s > 0 ? 1 : 0], [0, 1.31, -.12]), 4, .1)]; for (let k = 0; k < 4; k++) { const a = this.deer[k * 2 + (s > 0 ? 1 : 0)], n = k < 3 ? dp(this.deer[(k + 1) * 2 + (s > 0 ? 1 : 0)], [0, 1.31, -.12]) : dp(this.deer[8], [s * .1, 1.29, -.12]); pts = pts.concat(sg(dp(a, [0, 1.31, -.12]), n, 4, .07 + .03 * Math.sin(this.t * 6 + k))); } pts.push(dp(this.deer[8], [s * .1, 1.29, -.12])); R.tube(pts, .0115, L); this.links.push(pts); }
    this.deer.forEach(d => { const h = M.mul(d.m, d.head); for (const s of [1, -1]) R.tube([dp(d, [s * .02, 1.31, -.12]), dp(d, [s * .13, 1.24, -.5]), M.pt(h, [s * .065, 1.40, -1.04])], .009, L); });
    const pole = [M.pt(this.M, [0, .5, -1.2])]; for (let k = 0; k < 4; k++) { const a = this.deer[k * 2].m, b = this.deer[k * 2 + 1].m; for (const z of [.95, -.5]) pole.push(V.lerp(M.pt(a, [0, .74, z]), M.pt(b, [0, .74, z]), .5)); } pole.push(M.pt(this.deer[8].m, [0, .78, .85])); R.tube(pole, .024, [92, 50, 28]); this.pole = pole;
    this.deer.forEach((d, i) => { const j = i < 8 ? pole[1 + (i >> 1) * 2] : pole[9]; for (const s of [1, -1]) R.tube([dp(d, [s * .235, .98, -.42]), dp(d, [s * .25, .95, .3]), V.lerp(dp(d, [s * .22, .82, .98]), j, .15), j], .011, L); });
    for (let k = 0; k < 4; k++) { const a = this.deer[k * 2].m, b = this.deer[k * 2 + 1].m; R.tube([M.pt(a, [0, .84, -.62]), V.lerp(M.pt(a, [0, .72, -.75]), M.pt(b, [0, .72, -.75]), .5), M.pt(b, [0, .84, -.62])], .012, G, 1); }
    if (!first) for (const s of [1, -1]) R.tube([M.pt(this.M, [s * .42, .62, -1.1]), V.lerp(M.pt(this.M, [s * .3, .55, -1.8]), pole[1], .3), pole[1]], .014, L);
  }
};
const IDB = (() => { const b = new Float32Array(15 * 16); for (let i = 0; i < 15; i++) b.set(M.id(), i * 16); return b; })();

const O9 = (h, S) => R.rig.push(['rednose', h, { em: 1.3 + (Math.floor(Rig.ft * 3) & 1) * .5 + (S.guide || 0) * 2, noSh: true }]);
