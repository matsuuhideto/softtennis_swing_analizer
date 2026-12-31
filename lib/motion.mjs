import { $t } from './i18n.mjs?v=8a51539a';
import { rotFromPoints, focalPrior } from './three.mjs?v=8a51539a';
// カメラの揺れ（画面全体の平行移動）の推定
// 人物の周りを除いた背景の小さな領域を、前のコマと今のコマで照合し、ずれの中央値をとる。
// gray：幅w×高さhの輝度（Uint8Array）。mask：除外する矩形 {x0,y0,x1,y1}（ピクセル）

export function toGray(data, w, h) {
  const g = new Uint8Array(w * h);
  for (let q = 0, i = 0; q < w * h; q++, i += 4) g[q] = (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10;
  return g;
}

// 骨格の位置から、人物（とラケット）の周りの除外矩形を作る
export function personMask(lm, w, h) {
  if (!lm) return null;
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const p of lm) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  const ph = y1 - y0, pad = ph * 0.45; // ラケットが届く範囲まで広げる
  return { x0: (x0 - pad) * w, x1: (x1 + pad) * w, y0: (y0 - pad * 0.8) * h, y1: (y1 + 0.05) * h };
}

export function estimateShift(prev, cur, w, h, mask, R = 10) {
  const P = 12, STEP = Math.max(16, Math.round(w / 18)), dxs = [], dys = [], pxs = [], pys = [];
  for (let py = R + 1; py + P + R + 1 < h; py += STEP) for (let px = R + 1; px + P + R + 1 < w; px += STEP) {
    if (mask && px + P > mask.x0 && px < mask.x1 && py + P > mask.y0 && py < mask.y1) continue;
    // 模様が少ない領域（空・壁など）は照合できないので使わない
    let s = 0, s2 = 0;
    for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) { const v = prev[(py + y) * w + px + x]; s += v; s2 += v * v; }
    const n = P * P, vari = s2 / n - (s / n) ** 2;
    if (vari < 80) continue;
    const sad = (dx, dy) => { let t = 0; for (let y = 0; y < P; y++) { const a = (py + y) * w + px, b = (py + y + dy) * w + px + dx; for (let x = 0; x < P; x++) t += Math.abs(prev[a + x] - cur[b + x]); } return t; };
    let best = 1e18, bx = 0, by = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const v = sad(dx, dy); if (v < best) { best = v; bx = dx; by = dy; } }
    if (best / n >= 22) continue;
    // 小数点以下のずれ（放物線の当てはめ）
    let fx = bx, fy = by;
    if (Math.abs(bx) < R) { const a = sad(bx - 1, by), c = sad(bx + 1, by), den = a - 2 * best + c; if (den > 0) fx += (a - c) / (2 * den); }
    if (Math.abs(by) < R) { const a = sad(bx, by - 1), c = sad(bx, by + 1), den = a - 2 * best + c; if (den > 0) fy += (a - c) / (2 * den); }
    dxs.push(fx); dys.push(fy); pxs.push(px + P / 2); pys.push(py + P / 2);
  }
  if (dxs.length < 5) return { dx: 0, dy: 0, rot: 0, n: dxs.length };
  const med = a => { const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; };
  const mdx = med(dxs), mdy = med(dys);
  // 画面の回転（ロール）：各領域のずれから、画面中心まわりの小さな回転を最小二乗で求める（外れ値は除く）
  const cx = w / 2, cy = h / 2; let num = 0, den = 0;
  for (let i = 0; i < dxs.length; i++) {
    const rx = pxs[i] - cx, ry = pys[i] - cy, ex = dxs[i] - mdx, ey = dys[i] - mdy;
    const pred = Math.hypot(rx, ry); if (pred < w * 0.1) continue;
    const vx = -ry, vy = rx; // 回転θに対するずれの向き
    if (Math.hypot(ex, ey) > 4) continue;
    num += ex * vx + ey * vy; den += vx * vx + vy * vy;
  }
  const rot = den > 0 ? num / den : 0;
  return { dx: mdx, dy: mdy, rot, n: dxs.length };
}

// 揺れの大きさ（1コマあたりの移動量／画面幅）から段階を返す
export function shakeLevel(stepNorm) {
  return stepNorm < 0.002 ? 'none' : stepNorm < 0.006 ? 'small' : stepNorm < 0.015 ? 'mid' : 'large';
}
export const SHAKE_LABEL = { none: $t('なし（固定）'), small: $t('小'), mid: $t('中'), large: $t('大') };

// 基準のコマ（ref）から今のコマ（cur）への動きを、平行移動＋画面中心まわりの回転で求める。
// コマごとのずれを足し合わせる方法は誤差がたまるので、毎回、基準のコマと直接比べる。
// pred：前のコマで求めた動き（探す範囲の中心に使う）。戻り値の dx, dy は画素、rot はラジアン。
export function estimateToRef(ref, cur, w, h, mask, pred = { dx: 0, dy: 0, rot: 0 }, R = 6) {
  const P = 14, STEP = Math.max(12, Math.round(w / 26)), cx = w / 2, cy = h / 2;
  const cs = Math.cos(pred.rot), sn = Math.sin(pred.rot), A = [], B = [];
  for (let py = 1; py + P + 1 < h; py += STEP) for (let px = 1; px + P + 1 < w; px += STEP) {
    if (mask && px + P > mask.x0 && px < mask.x1 && py + P > mask.y0 && py < mask.y1) continue;
    // 縦横どちらの向きにも模様がある領域だけ使う（線の上だけだと、線に沿ったずれが決まらない）
    let gxx = 0, gyy = 0, gxy = 0;
    for (let y = 1; y < P - 1; y++) for (let x = 1; x < P - 1; x++) {
      const i = (py + y) * w + px + x, gx = ref[i + 1] - ref[i - 1], gy = ref[i + w] - ref[i - w];
      gxx += gx * gx; gyy += gy * gy; gxy += gx * gy;
    }
    const n = (P - 2) * (P - 2), tr = (gxx + gyy) / n, det = (gxx * gyy - gxy * gxy) / n / n;
    const lmin = tr / 2 - Math.sqrt(Math.max(0, tr * tr / 4 - det));
    if (lmin < 40) continue;
    const pcx = px + P / 2 - cx, pcy = py + P / 2 - cy;
    const ex = Math.round(cx + cs * pcx - sn * pcy + pred.dx - (px + P / 2)), ey = Math.round(cy + sn * pcx + cs * pcy + pred.dy - (py + P / 2));
    if (px + ex - R < 1 || py + ey - R < 1 || px + ex + P + R + 1 >= w || py + ey + P + R + 1 >= h) continue;
    const sad = (dx, dy) => { let t = 0; for (let y = 0; y < P; y++) { const a = (py + y) * w + px, b = (py + y + dy) * w + px + dx; for (let x = 0; x < P; x++) t += Math.abs(ref[a + x] - cur[b + x]); } return t; };
    let best = 1e18, bx = 0, by = 0;
    for (let dy = ey - R; dy <= ey + R; dy++) for (let dx = ex - R; dx <= ex + R; dx++) { const v = sad(dx, dy); if (v < best) { best = v; bx = dx; by = dy; } }
    if (best / (P * P) >= 25) continue;
    let fx = bx, fy = by;
    if (Math.abs(bx - ex) < R) { const a = sad(bx - 1, by), c = sad(bx + 1, by), d = a - 2 * best + c; if (d > 0) fx += (a - c) / (2 * d); }
    if (Math.abs(by - ey) < R) { const a = sad(bx, by - 1), c = sad(bx, by + 1), d = a - 2 * best + c; if (d > 0) fy += (a - c) / (2 * d); }
    A.push([px + P / 2, py + P / 2]); B.push([px + P / 2 + fx, py + P / 2 + fy]);
  }
  if (A.length < 6) return { ...pred, n: A.length, ok: false };
  // 回転＋平行移動の当てはめ（外れた領域を除きながら3回）
  let use = A.map(() => true), res = pred;
  for (let it = 0; it < 3; it++) {
    let ax = 0, ay = 0, bx = 0, by = 0, m = 0;
    A.forEach((a, i) => { if (use[i]) { ax += a[0]; ay += a[1]; bx += B[i][0]; by += B[i][1]; m++; } });
    if (m < 5) break;
    ax /= m; ay /= m; bx /= m; by /= m;
    let sc = 0, ss = 0;
    A.forEach((a, i) => { if (!use[i]) return; const u = a[0] - ax, v = a[1] - ay, p = B[i][0] - bx, q = B[i][1] - by; sc += u * p + v * q; ss += u * q - v * p; });
    const th = Math.atan2(ss, sc), c = Math.cos(th), s = Math.sin(th);
    const dx = bx - (cx + c * (ax - cx) - s * (ay - cy)), dy = by - (cy + s * (ax - cx) + c * (ay - cy));
    res = { dx, dy, rot: th };
    const r = A.map((a, i) => Math.hypot(cx + c * (a[0] - cx) - s * (a[1] - cy) + dx - B[i][0], cy + s * (a[0] - cx) + c * (a[1] - cy) + dy - B[i][1]));
    const sorted = r.filter((_, i) => use[i]).sort((p, q) => p - q), lim = Math.max(1, 2.5 * sorted[sorted.length >> 1]);
    use = r.map(v => v <= lim);
  }
  // 手持ちの揺れは主にカメラの回転なので、残った点の視線方向から3次元の回転も求める（画面の端まで正しく戻せる）
  const f = focalPrior(w, h), RA = [], RB = [];
  A.forEach((a, i) => { if (use[i]) { RA.push(a); RB.push(B[i]); } });
  const rr = RA.length >= 6 ? rotFromPoints(RA, RB, f, w, h) : null;
  return { ...res, R: rr ? rr.R : null, n: use.filter(Boolean).length, ok: true };
}
