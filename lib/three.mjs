// 3D化 第1段階：2台のカメラの位置関係を求め、関節の3D座標を計算する
// 1) 地面に置いたラケットの5点（形と長さが分かっている）から、各カメラの焦点距離と位置・向きを求める（平面射影変換）
// 2) 2台に同時に映った選手の関節（数百コマ分）を使い、2台のカメラの値をまとめて最適化する（再投影誤差の最小化）
// 3) 2台の対応する関節から3D座標を計算する（三角測量）
// 座標系：ラケットの中心が原点、x＝グリップエンド→先端の向き、z＝上（地面に垂直）、単位はメートル

// ---------- 小さな線形代数 ----------
const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b) => a.map((v, i) => v + b[i]), mul = (a, s) => a.map(v => v * s);
const dot = (a, b) => a.reduce((t, v, i) => t + v * b[i], 0), norm = a => Math.sqrt(dot(a, a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const matVec = (M, v) => M.map(r => dot(r, v));
const T3 = M => [[M[0][0], M[1][0], M[2][0]], [M[0][1], M[1][1], M[2][1]], [M[0][2], M[1][2], M[2][2]]];
const matMul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((t, v, k) => t + v * B[k][j], 0)));
// 連立一次方程式（部分ピボット付きガウス消去）
export function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// 対称行列の最小固有値に対応する固有ベクトル（ヤコビ法）
function minEigVec(S) {
  const n = S.length, A = S.map(r => r.slice()), V = A.map((_, i) => A.map((_, j) => +(i === j)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2;
    if (off < 1e-20) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-30) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  let m = 0; for (let i = 1; i < n; i++) if (A[i][i] < A[m][m]) m = i;
  return V.map(r => r[m]);
}
// 回転ベクトル ⇔ 回転行列
export function rodrigues(w) {
  const th = norm(w); if (th < 1e-12) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const k = mul(w, 1 / th), c = Math.cos(th), s = Math.sin(th), v = 1 - c, [x, y, z] = k;
  return [[c + x * x * v, x * y * v - z * s, x * z * v + y * s], [y * x * v + z * s, c + y * y * v, y * z * v - x * s], [z * x * v - y * s, z * y * v + x * s, c + z * z * v]];
}
export function rotVec(R) {
  const c = Math.max(-1, Math.min(1, (R[0][0] + R[1][1] + R[2][2] - 1) / 2)), th = Math.acos(c);
  if (th < 1e-9) return [0, 0, 0];
  const s = 2 * Math.sin(th);
  return mul([R[2][1] - R[1][2], R[0][2] - R[2][0], R[1][0] - R[0][1]], th / s);
}
// 回転行列に近づける（極分解の反復）
function orthonormalize(R) {
  let X = R.map(r => r.slice());
  for (let i = 0; i < 30; i++) {
    const d = X[0][0] * (X[1][1] * X[2][2] - X[1][2] * X[2][1]) - X[0][1] * (X[1][0] * X[2][2] - X[1][2] * X[2][0]) + X[0][2] * (X[1][0] * X[2][1] - X[1][1] * X[2][0]);
    const inv = [[(X[1][1] * X[2][2] - X[1][2] * X[2][1]) / d, (X[0][2] * X[2][1] - X[0][1] * X[2][2]) / d, (X[0][1] * X[1][2] - X[0][2] * X[1][1]) / d],
      [(X[1][2] * X[2][0] - X[1][0] * X[2][2]) / d, (X[0][0] * X[2][2] - X[0][2] * X[2][0]) / d, (X[0][2] * X[1][0] - X[0][0] * X[1][2]) / d],
      [(X[1][0] * X[2][1] - X[1][1] * X[2][0]) / d, (X[0][1] * X[2][0] - X[0][0] * X[2][1]) / d, (X[0][0] * X[1][1] - X[0][1] * X[1][0]) / d]];
    X = X.map((r, a) => r.map((v, b) => (v + inv[b][a]) / 2));
  }
  return X;
}

// ---------- ラケットの5点の型（地面上、メートル） ----------
// 順番：先端・面の端A・面の端B・面の根元・グリップエンド（A/Bの左右は計算で自動判定）
export function racketTemplate(r) {
  const L = (r && r.length ? r.length : 69) / 100;
  if (r && r.shape && r.shape.length === 5) { // ボールで測った形（先端原点、x＝横、y＝グリップ方向、mm）
    return r.shape.map(([x, y]) => [L / 2 - y / 1000, x / 1000, 0]);
  }
  const areaCm2 = (r && r.faceArea ? r.faceArea : 90) * 6.4516, fl = Math.min(0.34, Math.max(0.27, 0.45 * L)), fw = areaCm2 / 1e4 / (Math.PI / 4 * fl);
  return [[L / 2, 0, 0], [L / 2 - fl / 2, fw / 2, 0], [L / 2 - fl / 2, -fw / 2, 0], [L / 2 - fl, 0, 0], [-L / 2, 0, 0]];
}

// ---------- カメラ ----------
// cam: { f, R, t, W, H }。画素座標は画面の中心を原点にする
export function project(cam, X) {
  const p = add(matVec(cam.R, X), cam.t);
  return [cam.f * p[0] / p[2], cam.f * p[1] / p[2], p[2]];
}
export const camCenter = cam => mul(matVec(T3(cam.R), cam.t), -1);

// 平面射影変換（正規化DLT）：地面上の点 (X,Y) → 画素 (x,y)
function homography(world, img) {
  const nrm = P => { const c = [P.reduce((t, p) => t + p[0], 0) / P.length, P.reduce((t, p) => t + p[1], 0) / P.length]; const s = Math.SQRT2 / (P.reduce((t, p) => t + Math.hypot(p[0] - c[0], p[1] - c[1]), 0) / P.length || 1); return { c, s, P: P.map(p => [(p[0] - c[0]) * s, (p[1] - c[1]) * s]) }; };
  const a = nrm(world), b = nrm(img), rows = [];
  a.P.forEach(([X, Y], i) => { const [x, y] = b.P[i]; rows.push([-X, -Y, -1, 0, 0, 0, x * X, x * Y, x]); rows.push([0, 0, 0, -X, -Y, -1, y * X, y * Y, y]); });
  const S = Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (_, j) => rows.reduce((t, r) => t + r[i] * r[j], 0)));
  const h = minEigVec(S), Hn = [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], h[8]]];
  const Ta = [[a.s, 0, -a.s * a.c[0]], [0, a.s, -a.s * a.c[1]], [0, 0, 1]], TbInv = [[1 / b.s, 0, b.c[0]], [0, 1 / b.s, b.c[1]], [0, 0, 1]];
  return matMul(matMul(TbInv, Hn), Ta);
}
// 平面射影変換から焦点距離（画素）を推定（主点＝画面中心、正方画素を仮定）
function focalFromH(H) {
  const [h1, h2] = [[H[0][0], H[1][0], H[2][0]], [H[0][1], H[1][1], H[2][1]]], est = [];
  const d1 = h1[2] * h2[2]; if (Math.abs(d1) > 1e-12) { const f2 = -(h1[0] * h2[0] + h1[1] * h2[1]) / d1; if (f2 > 0) est.push(Math.sqrt(f2)); }
  const d2 = h1[2] ** 2 - h2[2] ** 2; if (Math.abs(d2) > 1e-12) { const f2 = -(h1[0] ** 2 + h1[1] ** 2 - h2[0] ** 2 - h2[1] ** 2) / d2; if (f2 > 0) est.push(Math.sqrt(f2)); }
  return est;
}
// スマホの標準カメラ（1倍）の画角から決める焦点距離の目安（長辺の画角を約67°とする）
export const focalPrior = (W, H) => 0.5 * Math.max(W, H) / Math.tan(33.5 * Math.PI / 180);

function poseFromH(H, f) {
  const Ki = [[1 / f, 0, 0], [0, 1 / f, 0], [0, 0, 1]], B = matMul(Ki, H);
  const b1 = [B[0][0], B[1][0], B[2][0]], b2 = [B[0][1], B[1][1], B[2][1]], b3 = [B[0][2], B[1][2], B[2][2]];
  let lam = 2 / (norm(b1) + norm(b2));
  if (b3[2] * lam < 0) lam = -lam; // 点がカメラの前にあるように
  const r1 = mul(b1, lam), r2 = mul(b2, lam), r3 = cross(r1, r2);
  const R = orthonormalize(T3([r1, r2, r3]));
  return { R, t: mul(b3, lam) };
}
// 1台分の初期値：A/Bの割り当ては「カメラが地面より上にある」方を採用
export function initCamera(tapsPx, tpl, W, H) {
  const img = tapsPx.map(p => [p[0] - W / 2, p[1] - H / 2]);
  let best = null;
  for (const swap of [false, true]) {
    const w = swap ? [tpl[0], tpl[2], tpl[1], tpl[3], tpl[4]] : tpl;
    const Hm = homography(w.map(p => [p[0], p[1]]), img);
    const fs = focalFromH(Hm), f0 = focalPrior(W, H);
    const fH = fs.length ? fs.reduce((a, b) => a + b) / fs.length : NaN;
    const f = Number.isFinite(fH) && fH > 0.4 * f0 && fH < 2.5 * f0 ? fH : f0;
    const { R, t } = poseFromH(Hm, f);
    const cam = { f, R, t, W, H }, C = camCenter(cam);
    const err = w.reduce((s, X, i) => { const p = project(cam, X); return s + Math.hypot(p[0] - img[i][0], p[1] - img[i][1]); }, 0) / 5;
    const cand = { cam, swap, err, above: C[2] > 0, fFromH: fH };
    if (!best || (cand.above && !best.above) || (cand.above === best.above && cand.err < best.err)) best = cand;
  }
  return best;
}

// 三角測量（2台以上）：各カメラの画素座標から3D座標
export function triangulate(cams, pts) {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
  cams.forEach((cam, k) => {
    const [x, y] = pts[k], P = [[cam.f * cam.R[0][0], cam.f * cam.R[0][1], cam.f * cam.R[0][2], cam.f * cam.t[0]], [cam.f * cam.R[1][0], cam.f * cam.R[1][1], cam.f * cam.R[1][2], cam.f * cam.t[1]], [cam.R[2][0], cam.R[2][1], cam.R[2][2], cam.t[2]]];
    for (const [r, v] of [[0, x], [1, y]]) {
      const row = [v * P[2][0] - P[r][0], v * P[2][1] - P[r][1], v * P[2][2] - P[r][2]], rhs = -(v * P[2][3] - P[r][3]);
      for (let i = 0; i < 3; i++) { b[i] += row[i] * rhs; for (let j = 0; j < 3; j++) A[i][j] += row[i] * row[j]; }
    }
  });
  return solve(A, b);
}

// ---------- 全体の最適化（レーベンバーグ・マーカート法） ----------
// racket：{ tpl, taps:[px5(cam1), px5(cam2)] }（taps は画面中心原点の画素）。body：[{ a:[x,y], b:[x,y] }]（同じ瞬間・同じ関節）
export function refine(cams, racket, body, opts = {}) {
  const f0 = cams.map(c => focalPrior(c.W, c.H));
  const pack = cs => cs.flatMap(c => [Math.log(c.f), ...rotVec(c.R), ...c.t]);
  const unpack = p => cams.map((c, k) => ({ ...c, f: Math.exp(p[k * 7]), R: rodrigues(p.slice(k * 7 + 1, k * 7 + 4)), t: p.slice(k * 7 + 4, k * 7 + 7) }));
  const wR = opts.wRacket ?? 3, hub = opts.huber ?? 6, wF = opts.wFocal ?? 0.5;
  const resid = p => {
    const cs = unpack(p), r = [];
    cs.forEach((c, k) => racket.tpl.forEach((X, i) => { const q = project(c, X), t = racket.taps[k][i]; r.push(wR * (q[0] - t[0]), wR * (q[1] - t[1])); }));
    for (const o of body) {
      const X = triangulate(cs, [o.a, o.b]);
      if (!X) { r.push(0, 0, 0, 0); continue; }
      [[cs[0], o.a], [cs[1], o.b]].forEach(([c, t]) => { const q = project(c, X); for (const e of [q[0] - t[0], q[1] - t[1]]) { const a = Math.abs(e); r.push(a <= hub ? e : Math.sign(e) * Math.sqrt(hub * (2 * a - hub))); } });
    }
    cs.forEach((c, k) => r.push(wF * 20 * (Math.log(c.f) - Math.log(f0[k])))); // 焦点距離が極端な値にならないよう弱く拘束
    return r;
  };
  let p = pack(cams), r = resid(p), cost = dot(r, r), lam = 1e-3;
  const n = p.length;
  for (let it = 0; it < (opts.iters ?? 25); it++) {
    const J = [];
    for (let j = 0; j < n; j++) { const h = j % 7 === 0 ? 1e-5 : j % 7 < 4 ? 1e-6 : 1e-5, q = p.slice(); q[j] += h; const rj = resid(q); J.push(rj.map((v, i) => (v - r[i]) / h)); }
    const JTJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => dot(J[a], J[b]))), JTr = J.map(c => dot(c, r));
    let improved = false;
    for (let tries = 0; tries < 8; tries++) {
      const Aa = JTJ.map((row, i) => row.map((v, j) => v + (i === j ? lam * (JTJ[i][i] + 1e-9) : 0)));
      const d = solve(Aa, JTr.map(v => -v)); if (!d) { lam *= 10; continue; }
      const pn = add(p, d), rn = resid(pn), cn = dot(rn, rn);
      if (cn < cost) { p = pn; r = rn; const rel = (cost - cn) / cost; cost = cn; lam = Math.max(lam / 5, 1e-9); improved = true; if (rel < 1e-7) it = 1e9; break; }
      lam *= 8;
    }
    if (!improved) break;
  }
  return unpack(p);
}

// ---------- 全体の流れ ----------
// views: [{ W,H, frames:[{t, lm}] , syncT0, taps:[[x,y]...5]（元画像の画素） }, 同じ形で2台目]
const JOINTS = [0, 2, 5, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
// 2台のコマを、共通の時刻（同じ間隔）にそろえる。2台のコマは写した瞬間が少しずつ違い、長い動画ではコマの間も一定でないので、前後のコマから直線で補う
// （いちばん近いコマどうしを組にすると、速い手首の位置が2台で食い違う）
export function alignFrames(views) {
  const d = views.flatMap(v => v.frames.slice(1).map((f, i) => f.t - v.frames[i].t)).filter(x => x > 0.001 && x < 0.06).sort((a, b) => a - b), step = Math.max(1 / 60, Math.min(1 / 30, d.length ? d[d.length >> 1] : 1 / 30));
  const at = (F, t) => { let lo = 0, hi = F.length; while (lo < hi) { const m = (lo + hi) >> 1; F[m].t <= t + 1e-6 ? lo = m + 1 : hi = m; } const a = F[lo - 1], b = F[lo] || a; if (!a || !a.lm || !b.lm || b.t - a.t > 0.25) return null; const u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0; return a.lm.map((p, k) => [p[0] + (b.lm[k][0] - p[0]) * u, p[1] + (b.lm[k][1] - p[1]) * u, Math.min(p[2], b.lm[k][2])]); };
  const T0 = Math.max(...views.map(v => v.frames[0].t + v.syncT0)), T1 = Math.min(...views.map(v => v.frames[v.frames.length - 1].t + v.syncT0)), T = []; for (let k = 0; T0 + k * step <= T1 + 1e-6; k++) T.push(T0 + k * step);
  return views.map(v => ({ ...v, frames: T.map(x => ({ t: x - v.syncT0, lm: at(v.frames, x - v.syncT0) })) }));
}
export function matchFrames(A, B) {
  // 共通の時刻 T = t + syncT0 で、1台目の各コマに最も近い2台目のコマを対応させる
  const out = [], tb = B.frames.map(f => f.t + B.syncT0), dt = A.frames.length > 1 ? (A.frames[1].t - A.frames[0].t) : 1 / 30;
  let j = 0;
  A.frames.forEach((fa, i) => {
    const T = fa.t + A.syncT0;
    while (j < tb.length - 1 && Math.abs(tb[j + 1] - T) <= Math.abs(tb[j] - T)) j++;
    if (Math.abs(tb[j] - T) <= dt * 0.6) out.push({ i, j, T });
  });
  return out;
}
export function solve3D(views, racketSpec, opts = {}) {
  const tpl = racketTemplate(racketSpec);
  const inits = views.map(v => initCamera(v.taps, tpl, v.W, v.H));
  // 割り当て（A/B）をそろえた型と、画面中心原点のタップ
  const tapsC = views.map((v, k) => { const t = v.taps.map(p => [p[0] - v.W / 2, p[1] - v.H / 2]); return inits[k].swap ? [t[0], t[2], t[1], t[3], t[4]] : t; });
  const pairs = matchFrames(views[0], views[1]);
  const body = [];
  for (const { i, j } of pairs) {
    const a = views[0].frames[i].lm, b = views[1].frames[j].lm;
    if (!a || !b) continue;
    for (const k of JOINTS) if (a[k][2] > 0.6 && b[k][2] > 0.6) body.push({ a: [a[k][0] * views[0].W - views[0].W / 2, a[k][1] * views[0].H - views[0].H / 2], b: [b[k][0] * views[1].W - views[1].W / 2, b[k][1] * views[1].H - views[1].H / 2] });
  }
  const step = Math.max(1, Math.ceil(body.length / (opts.maxBody ?? 1200)));
  const bodyS = body.filter((_, i) => i % step === 0);
  let cams = inits.map(x => x.cam);
  cams = refine(cams, { tpl, taps: tapsC }, bodyS, opts);
  // 3D骨格
  const frames3d = pairs.map(({ i, j, T }) => {
    const a = views[0].frames[i].lm, b = views[1].frames[j].lm;
    if (!a || !b) return { T, j: null };
    const J = a.map((pa, k) => {
      const pb = b[k], X = triangulate(cams, [[pa[0] * views[0].W - views[0].W / 2, pa[1] * views[0].H - views[0].H / 2], [pb[0] * views[1].W - views[1].W / 2, pb[1] * views[1].H - views[1].H / 2]]);
      return X ? [...X.map(v => +v.toFixed(4)), +Math.min(pa[2], pb[2]).toFixed(2)] : null;
    });
    return { T: +T.toFixed(4), j: J };
  });
  // 品質：再投影誤差（画素）
  const reproj = [];
  for (const o of bodyS) { const X = triangulate(cams, [o.a, o.b]); if (!X) continue; const qa = project(cams[0], X), qb = project(cams[1], X); reproj.push(Math.hypot(qa[0] - o.a[0], qa[1] - o.a[1]), Math.hypot(qb[0] - o.b[0], qb[1] - o.b[1])); }
  const rk = cams.map((c, k) => tpl.reduce((s, X, i) => { const q = project(c, X); return s + Math.hypot(q[0] - tapsC[k][i][0], q[1] - tapsC[k][i][1]); }, 0) / 5);
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
  return {
    cams: cams.map(c => ({ ...c, C: camCenter(c) })), tpl, frames3d, nBody: bodyS.length,
    quality: { bodyReprojPx: med(reproj), racketReprojPx: rk, fFromRacket: inits.map(x => x.fFromH), aboveGround: inits.map(x => x.above) },
  };
}

// ---------- 3Dの指標 ----------
const ang2 = v => Math.atan2(v[1], v[0]) * 180 / Math.PI;
const wrap = a => { while (a > 180) a -= 360; while (a < -180) a += 360; return a; };
// 身長の推定（直立コマの「目〜足首」の3D距離 ÷ 0.897）
export function estimateStature(frames3d) {
  const v = [];
  for (const f of frames3d) {
    const J = f.j; if (!J) continue;
    const ok = [2, 5, 23, 24, 25, 26, 27, 28].every(k => J[k]);
    if (!ok) continue;
    const knee = (h, k, a) => { const u = sub(J[h], J[k]).slice(0, 3), w = sub(J[a], J[k]).slice(0, 3); return Math.acos(Math.max(-1, Math.min(1, dot(u, w) / (norm(u) * norm(w))))) * 180 / Math.PI; };
    if (knee(23, 25, 27) < 165 || knee(24, 26, 28) < 165) continue;
    const eye = mul(add(J[2].slice(0, 3), J[5].slice(0, 3)), 0.5), ank = mul(add(J[27].slice(0, 3), J[28].slice(0, 3)), 0.5);
    v.push(norm(sub(eye, ank)) / 0.897);
  }
  v.sort((a, b) => a - b);
  return v.length >= 5 ? v[v.length >> 1] : NaN;
}
// 1スイング分：impactT（共通時刻）、hand、frontFoot（'dom'|'non'）
export function swingMetrics3D(frames3d, impactT, hand, frontFoot, preSec = 1.2) {
  const idx = frames3d.findIndex(f => f.T >= impactT - 1e-6);
  if (idx < 0) return null;
  const k = [idx, idx - 1].filter(i => i >= 0 && frames3d[i].j).sort((a, b) => Math.abs(frames3d[a].T - impactT) - Math.abs(frames3d[b].T - impactT))[0];
  if (k == null) return null;
  const R = hand === 'right', wr = R ? 16 : 15, shD = R ? 12 : 11, shO = R ? 11 : 12, hpD = R ? 24 : 23, hpO = R ? 23 : 24;
  const anF = frontFoot === 'dom' ? (R ? 28 : 27) : (R ? 27 : 28);
  const J = frames3d[k].j;
  if (![wr, shD, shO, hpD, hpO, anF].every(i => J[i])) return null;
  // 打球方向：インパクト前後の手首の水平方向の動き
  const a = frames3d[Math.max(0, k - 2)].j, b = frames3d[Math.min(frames3d.length - 1, k + 2)].j;
  let d = a && b && a[wr] && b[wr] ? [b[wr][0] - a[wr][0], b[wr][1] - a[wr][1]] : [1, 0]; const dl = Math.hypot(...d) || 1; d = [d[0] / dl, d[1] / dl];
  const lineAng = (F, p, q) => ang2([F[p][0] - F[q][0], F[p][1] - F[q][1]]);
  // テイクバック：インパクト前で肩の向きがインパクト時から最も離れたコマ
  const shImp = lineAng(J, shD, shO), hpImp = lineAng(J, hpD, hpO);
  let tb = -1, best = -1;
  for (let i = k; i >= 0 && frames3d[i].T >= impactT - preSec; i--) { const F = frames3d[i].j; if (!F || !F[shD] || !F[shO]) continue; const v = Math.abs(wrap(lineAng(F, shD, shO) - shImp)); if (v > best) { best = v; tb = i; } }
  const F = tb >= 0 ? frames3d[tb].j : null;
  const shRot = F ? Math.abs(wrap(lineAng(F, shD, shO) - shImp)) : NaN, hpRot = F && F[hpD] && F[hpO] ? Math.abs(wrap(lineAng(F, hpD, hpO) - hpImp)) : NaN;
  const xf = F && F[hpD] && F[hpO] ? Math.abs(wrap(lineAng(F, shD, shO) - lineAng(F, hpD, hpO))) : NaN;
  // 打点：前足の足首から手首までを、打球方向（前後）とそれに垂直（左右）に分ける
  const v = [J[wr][0] - J[anF][0], J[wr][1] - J[anF][1]], side = [-d[1], d[0]];
  const hipMid = mul(add(J[hpD].slice(0, 3), J[hpO].slice(0, 3)), 0.5);
  const domSide = Math.sign(dot([J[shD][0] - J[shO][0], J[shD][1] - J[shO][1]], side)) || 1;
  // 体軸の傾き（体を基準に）：腰の中心→肩の中心の線が、鉛直からどちらへ傾いているか
  // 前後＝胸の向き（プラス＝前傾）、左右＝腰の線の向き（プラス＝利き手側へ傾く）
  const axisAt = Fr => {
    if (!Fr || ![shD, shO, hpD, hpO].every(i => Fr[i])) return null;
    const hm = mul(add(Fr[hpD].slice(0, 3), Fr[hpO].slice(0, 3)), 0.5), sm = mul(add(Fr[shD].slice(0, 3), Fr[shO].slice(0, 3)), 0.5), a = sub(sm, hm);
    let l = [Fr[hpD][0] - Fr[hpO][0], Fr[hpD][1] - Fr[hpO][1]]; const ll = Math.hypot(...l); if (ll < 1e-6) return null; l = [l[0] / ll, l[1] / ll];
    let n = [-l[1], l[0]], fw = [0, 0];
    if (Fr[0]) fw = [Fr[0][0] - sm[0], Fr[0][1] - sm[1]];
    for (const [t, h] of [[31, 29], [32, 30]]) if (Fr[t] && Fr[h]) fw = [fw[0] + Fr[t][0] - Fr[h][0], fw[1] + Fr[t][1] - Fr[h][1]];
    if (fw[0] * n[0] + fw[1] * n[1] < 0) n = [-n[0], -n[1]];
    return { v: a, fwd: Math.atan2(a[0] * n[0] + a[1] * n[1], a[2]) * 180 / Math.PI, side: Math.atan2(a[0] * l[0] + a[1] * l[1], a[2]) * 180 / Math.PI };
  };
  const at = t => { let bi = -1, bd = 1e9; frames3d.forEach((f, i) => { if (f.j && Math.abs(f.T - t) < bd) { bd = Math.abs(f.T - t); bi = i; } }); return bd < 0.08 ? frames3d[bi].j : null; };
  const axA = axisAt(at(impactT - preSec)), axI = axisAt(J), axF = axisAt(at(impactT + 0.5));
  const angBetween = (p, q) => Math.acos(Math.max(-1, Math.min(1, dot(p, q) / (norm(p) * norm(q))))) * 180 / Math.PI;
  // 運び：インパクトから0.2秒間の手首の動き。ターゲットの方向＝地面のラケットのグリップエンド側（世界座標の −x）
  const W2 = at(impactT + 0.2);
  let carry = null;
  if (W2 && W2[wr]) {
    const c = sub(W2[wr].slice(0, 3), J[wr].slice(0, 3)), h = Math.hypot(c[0], c[1]);
    const fwd = -c[0], left = -c[1]; // ターゲットへ向いて左がプラス
    carry = { distCm: norm(c) * 100, fwdCm: fwd * 100, dirDeg: Math.atan2(left, fwd) * 180 / Math.PI, upDeg: Math.atan2(c[2], h) * 180 / Math.PI };
  }
  return {
    axisFwdAddr: axA ? axA.fwd : NaN, axisFwdImp: axI ? axI.fwd : NaN, axisSideImp: axI ? axI.side : NaN, axisFwdFin: axF ? axF.fwd : NaN,
    axisChange: axA && axI ? angBetween(axA.v, axI.v) : NaN,
    carryCm: carry ? carry.distCm : NaN, carryFwdCm: carry ? carry.fwdCm : NaN, carryDirDeg: carry ? carry.dirDeg : NaN, carryUpDeg: carry ? carry.upDeg : NaN,
    impactT: frames3d[k].T, takebackT: tb >= 0 ? frames3d[tb].T : null,
    shoulderRot: shRot, hipRot: hpRot, xFactor: xf,
    contactFwdCm: dot(v, d) * 100, contactSideCm: dot(v, side) * domSide * 100,
    contactHeightCm: J[wr][2] * 100, contactAboveHipCm: (J[wr][2] - hipMid[2]) * 100,
  };
}

// ---------- 「置いたまま」対応：コマごとのカメラの向き ----------
// 手持ちの揺れは主に回転。地面のラケットの点（基準コマと今のコマ）の視線方向から回転を求める（Hornの四元数法）
const ray = (p, f, W, H) => { const v = [p[0] - W / 2, p[1] - H / 2, f], n = norm(v); return mul(v, 1 / n); };
function maxEigVec4(N) { const S = N.map(r => r.map(v => -v)); return minEigVec(S); }
// ref, cur：[[x,y]|null]×5（元画像の画素）。返り値：R（基準カメラ→今のカメラ）、残差（度）、使った点の数
export function rotFromPoints(ref, cur, f, W, H) {
  const P = [], Q = [];
  ref.forEach((r, i) => { if (r && cur[i]) { P.push(ray(r, f, W, H)); Q.push(ray(cur[i], f, W, H)); } });
  if (P.length < 3) return null;
  const Sm = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  P.forEach((p, k) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Sm[i][j] += p[i] * Q[k][j]; });
  const [[Sxx, Sxy, Sxz], [Syx, Syy, Syz], [Szx, Szy, Szz]] = Sm;
  const N = [[Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx], [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz], [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy], [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz]];
  const [w, x, y, z] = maxEigVec4(N);
  const R = [[w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z]];
  const res = P.map((p, k) => Math.acos(Math.max(-1, Math.min(1, dot(matVec(R, p), Q[k])))) * 180 / Math.PI);
  return { R, errDeg: Math.max(...res), n: P.length };
}
// 回転の列をなめらかにし、欠けたコマを前後から補う（回転ベクトルで線形補間）
export function smoothRotations(list) {
  const n = list.length, w = list.map(r => r ? rotVec(r.R) : null), out = new Array(n).fill(null);
  const known = w.map((v, i) => v ? i : -1).filter(i => i >= 0);
  if (!known.length) return out;
  for (let i = 0; i < n; i++) {
    let v = w[i];
    if (!v) {
      const a = known.filter(k => k < i).pop(), b = known.find(k => k > i);
      if (a == null) v = w[b]; else if (b == null) v = w[a]; else { const s = (i - a) / (b - a); v = add(mul(w[a], 1 - s), mul(w[b], s)); }
    }
    out[i] = v;
  }
  const sm = out.map((v, i) => { const nb = [out[i - 1], v, out[i + 1]].filter(Boolean); return nb.reduce((s, q) => add(s, q), [0, 0, 0]).map(c => c / nb.length); });
  return sm.map(v => rodrigues(v));
}
// 関節の座標（0..1）を、基準コマのカメラの向きから見た座標に直す
export function compensateFrames(frames, rots, f, W, H) {
  return frames.map((fr, i) => {
    const R = rots[i]; if (!fr.lm || !R) return fr;
    const RT = T3(R);
    const lm = fr.lm.map(p => { const r = ray([p[0] * W, p[1] * H], f, W, H), q = matVec(RT, r); return [(q[0] / q[2] * f + W / 2) / W, (q[1] / q[2] * f + H / 2) / H, p[2]]; });
    return { ...fr, lm };
  });
}
export const rotAngleDeg = R => norm(rotVec(R)) * 180 / Math.PI;

// ---------- 関節の対応からの位置関係（基本行列）と、ラケットによる実寸・向きの決定 ----------
// 対称行列の固有値分解（ヤコビ法）：{ vals, vecs（列ベクトル） }
function eigSym(S) {
  const n = S.length, A = S.map(r => r.slice()), V = A.map((_, i) => A.map((_, j) => +(i === j)));
  for (let sweep = 0; sweep < 80; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  return { vals: A.map((r, i) => r[i]), vecs: V };
}
// 3×3の特異値分解（AᵀAの固有値分解から）
function svd3(M) {
  const { vals, vecs } = eigSym(matMul(T3(M), M));
  const ord = [0, 1, 2].sort((a, b) => vals[b] - vals[a]);
  const V = [0, 1, 2].map(r => ord.map(c => vecs[r][c])), s = ord.map(i => Math.sqrt(Math.max(0, vals[i])));
  const U = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let c = 0; c < 3; c++) {
    const v = [V[0][c], V[1][c], V[2][c]];
    let u = s[c] > 1e-6 * (s[0] || 1) ? mul(matVec(M, v), 1 / s[c]) : null;
    if (!u) { const u0 = [U[0][0], U[1][0], U[2][0]], u1 = [U[0][1], U[1][1], U[2][1]]; u = cross(u0, u1); }
    u = mul(u, 1 / (norm(u) || 1));
    for (let r = 0; r < 3; r++) U[r][c] = u[r];
  }
  return { U, s, V };
}
const det3 = M => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);

// 基本行列（8点法）から2台目の向きと位置（1台目基準・長さ1）
function relativePose(body, f1, f2) {
  const P = body.map(o => [o.a[0] / f1, o.a[1] / f1]), Q = body.map(o => [o.b[0] / f2, o.b[1] / f2]);
  const nz = X => { const c = [X.reduce((t, p) => t + p[0], 0) / X.length, X.reduce((t, p) => t + p[1], 0) / X.length]; const s = Math.SQRT2 / (X.reduce((t, p) => t + Math.hypot(p[0] - c[0], p[1] - c[1]), 0) / X.length || 1); return { T: [[s, 0, -s * c[0]], [0, s, -s * c[1]], [0, 0, 1]], X: X.map(p => [(p[0] - c[0]) * s, (p[1] - c[1]) * s]) }; };
  const a = nz(P), b = nz(Q);
  const S = Array.from({ length: 9 }, () => new Array(9).fill(0));
  a.X.forEach(([x1, y1], i) => { const [x2, y2] = b.X[i], r = [x2 * x1, x2 * y1, x2, y2 * x1, y2 * y1, y2, x1, y1, 1]; for (let p = 0; p < 9; p++) for (let q = 0; q < 9; q++) S[p][q] += r[p] * r[q]; });
  const e = minEigVec(S);
  let E = matMul(matMul(T3(b.T), [[e[0], e[1], e[2]], [e[3], e[4], e[5]], [e[6], e[7], e[8]]]), a.T);
  const { U, V } = svd3(E);
  const Wm = [[0, -1, 0], [1, 0, 0], [0, 0, 1]];
  const fix = R => det3(R) < 0 ? R.map(r => r.map(v => -v)) : R;
  const cands = [];
  for (const Wx of [Wm, T3(Wm)]) for (const sg of [1, -1]) {
    const R = fix(matMul(matMul(U, Wx), T3(V))), t = mul([U[0][2], U[1][2], U[2][2]], sg);
    const c1 = { f: f1, R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }, c2 = { f: f2, R, t };
    let front = 0; const step = Math.max(1, Math.floor(body.length / 200));
    for (let i = 0; i < body.length; i += step) { const X = triangulate([c1, c2], [body[i].a, body[i].b]); if (X && X[2] > 0 && dot(R[2], X) + t[2] > 0) front++; }
    cands.push({ R, t, front });
  }
  cands.sort((x, y) => y.front - x.front);
  return cands[0];
}
// 関節だけで位置関係を最適化（1台目は向き・位置を固定、2台目の位置は長さ1に固定）
function refineRelative(c1, c2, body, f0) {
  const cf = (v, k) => Math.exp(Math.log(f0[k]) + Math.max(-0.7, Math.min(0.7, v - Math.log(f0[k])))); // 焦点距離は目安の0.5〜2倍に制限
  const unpack = p => [{ ...c1, f: cf(p[0], 0) }, { ...c2, f: cf(p[1], 1), R: rodrigues(p.slice(2, 5)), t: mul(p.slice(5, 8), 1 / (norm(p.slice(5, 8)) || 1)) }];
  const hub = 6;
  const resid = p => {
    const cs = unpack(p), r = [];
    for (const o of body) {
      const X = triangulate(cs, [o.a, o.b]); if (!X) { r.push(0, 0, 0, 0); continue; }
      [[cs[0], o.a], [cs[1], o.b]].forEach(([c, t]) => { const q = project(c, X); for (const e of [q[0] - t[0], q[1] - t[1]]) { const a = Math.abs(e); r.push(a <= hub ? e : Math.sign(e) * Math.sqrt(hub * (2 * a - hub))); } });
    }
    cs.forEach((c, k) => r.push(30 * (Math.log(c.f) - Math.log(f0[k]))));
    return r;
  };
  let p = [Math.log(c1.f), Math.log(c2.f), ...rotVec(c2.R), ...c2.t], r = resid(p), cost = dot(r, r), lam = 1e-3;
  for (let it = 0; it < 30; it++) {
    const J = p.map((_, j) => { const h = j < 2 ? 1e-5 : 1e-6, q = p.slice(); q[j] += h; const rj = resid(q); return rj.map((v, i) => (v - r[i]) / h); });
    const n = p.length, JTJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => dot(J[a], J[b]))), JTr = J.map(c => dot(c, r));
    let ok = false;
    for (let k = 0; k < 8; k++) {
      const d = solve(JTJ.map((row, i) => row.map((v, j) => v + (i === j ? lam * (JTJ[i][i] + 1e-9) : 0))), JTr.map(v => -v)); if (!d) { lam *= 10; continue; }
      const pn = add(p, d), rn = resid(pn), cn = dot(rn, rn);
      if (cn < cost) { const rel = (cost - cn) / cost; p = pn; r = rn; cost = cn; lam = Math.max(lam / 5, 1e-9); ok = true; if (rel < 1e-7) it = 99; break; }
      lam *= 8;
    }
    if (!ok) break;
  }
  return unpack(p);
}
// 相似変換（ウメヤマ法）：src の点を dst に重ねる s・R・t
function umeyama(src, dst) {
  const n = src.length, ms = mul(src.reduce(add), 1 / n), md = mul(dst.reduce(add), 1 / n);
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let vs = 0;
  for (let i = 0; i < n; i++) { const a = sub(src[i], ms), b = sub(dst[i], md); vs += dot(a, a) / n; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += b[r] * a[c] / n; }
  const { U, s, V } = svd3(S), D = [1, 1, det3(U) * det3(V) < 0 ? -1 : 1];
  const R = matMul(matMul(U, D.map((d, i) => [0, 1, 2].map(j => i === j ? d : 0))), T3(V));
  const sc = (s[0] * D[0] + s[1] * D[1] + s[2] * D[2]) / (vs || 1);
  return { s: sc, R, t: sub(md, mul(matVec(R, ms), sc)) };
}
// 平面の当てはめ（法線）
function planeNormal(P) {
  const c = mul(P.reduce(add), 1 / P.length), S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  P.forEach(p => { const d = sub(p, c); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i][j] += d[i] * d[j]; });
  const { vals, vecs } = eigSym(S); const k = vals.indexOf(Math.min(...vals));
  const sv = vals.slice().sort((x, y) => y - x);
  return { n: [vecs[0][k], vecs[1][k], vecs[2][k]], c, spread: Math.sqrt(Math.max(0, sv[1]) / P.length) }; // 2番目に大きい広がり（点が線状に並ぶだけなら平面は決まらない）
}
// 回転：ベクトル a を b に向ける最小回転
function rotAtoB(a, b) { const v = cross(a, b), c = dot(a, b), s = norm(v); if (s < 1e-9) return c > 0 ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : rodrigues([Math.PI, 0, 0]); return rodrigues(mul(v, Math.atan2(s, c) / s)); }

// 新しい流れ：関節から位置関係 → ラケットで実寸と向き → 足首の軌跡で地面の向きを確認
export function solve3DBody(views, racketSpec, opts = {}) {
  const tpl = racketTemplate(racketSpec);
  const pairs = matchFrames(views[0], views[1]);
  const body = [];
  for (const { i, j } of pairs) {
    const a = views[0].frames[i].lm, b = views[1].frames[j].lm; if (!a || !b) continue;
    for (const k of JOINTS) if (a[k][2] > 0.6 && b[k][2] > 0.6) body.push({ a: [a[k][0] * views[0].W - views[0].W / 2, a[k][1] * views[0].H - views[0].H / 2], b: [b[k][0] * views[1].W - views[1].W / 2, b[k][1] * views[1].H - views[1].H / 2] });
  }
  if (body.length < 60) return solve3D(views, racketSpec, opts); // 関節が少なすぎる場合は従来の方法
  const step = Math.max(1, Math.ceil(body.length / (opts.maxBody ?? 800))), bodyS = body.filter((_, i) => i % step === 0);
  const f0 = views.map(v => focalPrior(v.W, v.H));
  const rel = relativePose(bodyS, f0[0], f0[1]);
  let [c1, c2] = refineRelative({ f: f0[0], R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0], W: views[0].W, H: views[0].H }, { f: f0[1], R: rel.R, t: rel.t, W: views[1].W, H: views[1].H }, bodyS, f0);
  // ラケット：2台のタップを三角測量し、型に重ねる（面の両端の対応は2通り試す）
  const tc = views.map(v => v.taps.map(p => [p[0] - v.W / 2, p[1] - v.H / 2]));
  let best = null;
  for (const sw of [false, true]) {
    const tb = sw ? [tc[1][0], tc[1][2], tc[1][1], tc[1][3], tc[1][4]] : tc[1];
    const X = tc[0].map((p, i) => triangulate([c1, c2], [p, tb[i]]));
    if (X.some(x => !x)) continue;
    for (const tpS of [tpl, tpl.map(p => [p[0], -p[1], p[2]])]) {
      const u = umeyama(X, tpS), err = Math.sqrt(X.reduce((s, x, i) => s + norm(sub(add(mul(matVec(u.R, x), u.s), u.t), tpS[i])) ** 2, 0) / 5);
      if (!best || err < best.err) best = { u, err, X, sw, tpS };
    }
  }
  if (!best) return solve3D(views, racketSpec, opts);
  // 世界座標への変換：X_w = s・Rw・X + tw
  const toWorld = X => add(mul(matVec(best.u.R, X), best.u.s), best.u.t);
  // 地面の向きの確認：踏み込みなどで止まった足首の位置の平面（十分に広がっている場合）
  const ank = [];
  for (const { i, j } of pairs) { const a = views[0].frames[i].lm, b = views[1].frames[j].lm; if (!a || !b) continue; for (const k of [27, 28]) if (a[k][2] > 0.6 && b[k][2] > 0.6) { const X = triangulate([c1, c2], [[a[k][0] * views[0].W - views[0].W / 2, a[k][1] * views[0].H - views[0].H / 2], [b[k][0] * views[1].W - views[1].W / 2, b[k][1] * views[1].H - views[1].H / 2]]); if (X) ank.push(toWorld(X)); } }
  let Rfix = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], groundFrom = 'racket', tiltDeg = 0;
  if (ank.length > 30) {
    const pl = planeNormal(ank); let n = pl.n; if (n[2] < 0) n = mul(n, -1);
    tiltDeg = Math.acos(Math.min(1, n[2])) * 180 / Math.PI;
    if (pl.spread > 0.15 && tiltDeg > 4) { Rfix = rotAtoB(n, [0, 0, 1]); groundFrom = 'ankles'; }
  }
  // 頭が上になるように（逆さまなら180°回す）
  const head = [];
  for (const { i, j } of pairs.slice(0, 200)) { const a = views[0].frames[i].lm, b = views[1].frames[j].lm; if (!a || !b) continue; const X0 = triangulate([c1, c2], [[a[0][0] * views[0].W - views[0].W / 2, a[0][1] * views[0].H - views[0].H / 2], [b[0][0] * views[1].W - views[1].W / 2, b[0][1] * views[1].H - views[1].H / 2]]); if (X0) head.push(matVec(Rfix, toWorld(X0))[2]); }
  if (head.length && head.reduce((s, v) => s + v, 0) / head.length < 0) Rfix = matMul(rodrigues([Math.PI, 0, 0]), Rfix);
  const Wfull = matMul(Rfix, best.u.R), s = best.u.s, tw = matVec(Rfix, best.u.t);
  const camsW = [c1, c2].map(c => { const R = matMul(c.R, T3(Wfull)); return { ...c, R, t: sub(mul(c.t, s), matVec(R, tw)) }; });
  let cams = camsW;
  const tri3d = cs => pairs.map(({ i, j, T }) => {
    const a = views[0].frames[i].lm, b = views[1].frames[j].lm;
    if (!a || !b) return { T, j: null };
    const J = a.map((pa, k) => { const pb = b[k], X = triangulate(cs, [[pa[0] * views[0].W - views[0].W / 2, pa[1] * views[0].H - views[0].H / 2], [pb[0] * views[1].W - views[1].W / 2, pb[1] * views[1].H - views[1].H / 2]]); return X ? [...X.map(v => +v.toFixed(4)), +Math.min(pa[2], pb[2]).toFixed(2)] : null; });
    return { T: +T.toFixed(4), j: J };
  });
  let frames3d = tri3d(cams);
  // 実寸の基準：ラケットが画面上で小さい（どちらかで120画素未満）か、身長と8%以上ずれる場合は、入力された身長を優先
  const rkPx = tc.map(t => Math.hypot(t[0][0] - t[4][0], t[0][1] - t[4][1])), stat = estimateStature(frames3d);
  let scaleFrom = 'racket';
  if (opts.heightCm > 100 && Number.isFinite(stat)) {
    const k = opts.heightCm / 100 / stat;
    if (Math.min(...rkPx) < 120 || Math.abs(k - 1) > 0.08) { cams = cams.map(c => ({ ...c, t: mul(c.t, k) })); frames3d = tri3d(cams); scaleFrom = 'height'; }
  }
  const reproj = [];
  for (const o of bodyS) { const X = triangulate(cams, [o.a, o.b]); if (!X) continue; const qa = project(cams[0], X), qb = project(cams[1], X); reproj.push(Math.hypot(qa[0] - o.a[0], qa[1] - o.a[1]), Math.hypot(qb[0] - o.b[0], qb[1] - o.b[1])); }
  const tb = best.sw ? [tc[1][0], tc[1][2], tc[1][1], tc[1][3], tc[1][4]] : tc[1];
  const rk = [tc[0], tb].map((taps, k) => best.tpS.reduce((sm, X, i) => { const Xw = matVec(Rfix, X); const q = project(cams[k], Xw); return sm + Math.hypot(q[0] - taps[i][0], q[1] - taps[i][1]); }, 0) / 5);
  const med = a => { const q = a.slice().sort((x, y) => x - y); return q.length ? q[q.length >> 1] : NaN; };
  return {
    cams: cams.map(c => ({ ...c, C: camCenter(c) })), tpl: best.tpS.map(X => matVec(Rfix, X)), frames3d, nBody: bodyS.length, method: 'body',
    quality: { bodyReprojPx: med(reproj), racketReprojPx: rk, racketFitCm: best.err * 100, racketPx: rkPx, scaleFrom, groundFrom, groundTiltDeg: tiltDeg, fFromRacket: [NaN, NaN], aboveGround: cams.map(c => camCenter(c)[2] > 0) },
  };
}
