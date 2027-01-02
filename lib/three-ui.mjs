// 3D化 第1段階の画面：ラケット5点のタップ → 計算 → 品質・3D指標・3D表示・書き出し
import { $t } from './i18n.mjs?v=02d65468';
import * as T3 from './three.mjs?v=02d65468';

const JNAME = ['nose', 'left_eye_inner', 'left_eye', 'left_eye_outer', 'right_eye_inner', 'right_eye', 'right_eye_outer', 'left_ear', 'right_ear', 'mouth_left', 'mouth_right', 'left_shoulder', 'right_shoulder', 'left_elbow', 'right_elbow', 'left_wrist', 'right_wrist', 'left_pinky', 'right_pinky', 'left_index', 'right_index', 'left_thumb', 'right_thumb', 'left_hip', 'right_hip', 'left_knee', 'right_knee', 'left_ankle', 'right_ankle', 'left_heel', 'right_heel', 'left_foot_index', 'right_foot_index'];
const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [0, 2], [0, 5]];
const PTS = [$t('フレームの先端'), $t('面の端（どちらか一方）'), $t('面の端（もう一方）'), $t('面の根元（スロート側）'), $t('グリップエンド')];

export function initThree(ctx) {
  const { $, esc, st, A, save, today, VN, seek, loadRacket, openRacket } = ctx;
  let RES = null, SW = [], cur = 0, yaw = -0.6, pitch = 0.25, zoom = 1, playing = false;
  const keepRacket = () => { try { return localStorage.getItem('fh-keep-racket') === '1'; } catch (e) { return false; } };

  // ---------- タップ画面 ----------
  const el = document.createElement('div');
  el.className = 'cap hide'; el.id = 'r3tap'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', $t('地面に置いたラケットの5点をタップ'));
  el.innerHTML = `
  <div class="capTop"><b class="t3Title">${$t("ラケットの5点をタップ")}</b><button class="t3X">${$t("閉じる")}</button></div>
  <p class="anHelp">${$t("地面に置いたラケットがはっきり見えるコマ（選手が拾う前）を選び、5点を順にタップしてください。押している間は左上に拡大表示されます。")}</p>
  <div class="anRow"><button class="t3m">${$t("◀ 0.5秒")}</button><button class="t3mf">${$t("◀ 1コマ")}</button><button class="t3pf">${$t("1コマ ▶")}</button><button class="t3p">${$t("0.5秒 ▶")}</button></div>
  <div class="anStage"><canvas class="anC"></canvas><canvas class="anLoupe" width="150" height="150"></canvas></div>
  <div class="anHelp t3Step" aria-live="polite"></div>
  <div class="anRow"><button class="t3Undo">${$t("1つ戻る")}</button><button class="t3Reset">${$t("最初から")}</button></div>
  <button class="pri anSave t3Ok" disabled>${$t("この5点で決定")}</button>`;
  document.body.append(el);
  const q = s => el.querySelector(s), cv = q('.anC'), cx = cv.getContext('2d'), lp = q('.anLoupe'), lx = lp.getContext('2d');
  const fr = document.createElement('canvas'), fx = fr.getContext('2d');
  let TV = null, tapT = 0, taps = [];
  async function showFrame() {
    const V = TV; tapT = Math.max(0, Math.min(V.video.duration - 0.01, tapT));
    await seek(V.video, tapT);
    const s = Math.min(1, 1600 / Math.max(V.W, V.H));
    fr.width = cv.width = Math.round(V.W * s); fr.height = cv.height = Math.round(V.H * s);
    fx.drawImage(V.video, 0, 0, fr.width, fr.height); draw();
  }
  function draw() {
    cx.drawImage(fr, 0, 0);
    const r = Math.max(6, cv.width / 120);
    taps.forEach((p, i) => { cx.fillStyle = ['#ff3b6b', '#3dd5ff', '#3dd5ff', '#ffd23d', '#c58cff'][i]; cx.strokeStyle = '#fff'; cx.lineWidth = r / 3; cx.beginPath(); cx.arc(p[0] * cv.width, p[1] * cv.height, r, 0, 7); cx.fill(); cx.stroke(); cx.fillStyle = '#000'; cx.font = `bold ${r * 1.2}px sans-serif`; cx.textAlign = 'center'; cx.fillText(i + 1, p[0] * cv.width, p[1] * cv.height + r * 0.4); });
    q('.t3Step').textContent = taps.length < 5 ? $t("{$0}/5：「{$1}」をタップ（{$2}秒のコマ）", taps.length + 1, PTS[taps.length], tapT.toFixed(2)) : $t('5点をタップしました。');
    q('.t3Ok').disabled = taps.length < 5;
  }
  const ptOf = e => { const r = cv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  const loupe = p => { const Z = 5, S = 150; lx.imageSmoothingEnabled = false; lx.fillStyle = '#000'; lx.fillRect(0, 0, S, S); lx.drawImage(cv, p[0] * cv.width - S / Z / 2, p[1] * cv.height - S / Z / 2, S / Z, S / Z, 0, 0, S, S); lx.strokeStyle = '#ff7a1a'; lx.lineWidth = 2; lx.beginPath(); lx.moveTo(S / 2, 0); lx.lineTo(S / 2, S); lx.moveTo(0, S / 2); lx.lineTo(S, S / 2); lx.stroke(); lp.style.display = 'block'; };
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); loupe(ptOf(e)); e.preventDefault(); });
  cv.addEventListener('pointermove', e => { if (e.buttons || e.pressure) loupe(ptOf(e)); });
  cv.addEventListener('pointerup', e => { lp.style.display = 'none'; if (taps.length < 5) { taps.push(ptOf(e)); draw(); } });
  const dt = () => { const T = TV.res ? TV.res.times : [], d = T.slice(1).map((t, i) => t - T[i]).filter(x => x < 0.06).sort((a, b) => a - b); return d.length ? d[d.length >> 1] : 1 / 30; };
  q('.t3m').addEventListener('click', () => { tapT -= 0.5; showFrame(); });
  q('.t3p').addEventListener('click', () => { tapT += 0.5; showFrame(); });
  q('.t3mf').addEventListener('click', () => { tapT -= dt(); showFrame(); });
  q('.t3pf').addEventListener('click', () => { tapT += dt(); showFrame(); });
  q('.t3Undo').addEventListener('click', () => { taps.pop(); draw(); });
  q('.t3Reset').addEventListener('click', () => { taps = []; draw(); });
  q('.t3X').addEventListener('click', () => { el.classList.add('hide'); document.body.style.overflow = ''; });
  q('.t3Ok').addEventListener('click', () => {
    const V = TV, R = V.res;
    // 手持ちの揺れを補正して解析している場合は、そのコマの揺れ分を差し引いて解析の座標にそろえる
    let cam = [0, 0];
    if (R && R.shake && R.shake.applied) { const raw = V.raw, k = raw.reduce((b, f, i) => Math.abs(f.t - tapT) < Math.abs(raw[b].t - tapT) ? i : b, 0); cam = raw[k].cam || [0, 0]; }
    V.rk3 = { t: tapT, px: taps.map(p => [(p[0] - cam[0]) * V.W, (p[1] - cam[1]) * V.H]), raw: taps.map(p => [p[0] * V.W, p[1] * V.H]) };
    RES = null; el.classList.add('hide'); document.body.style.overflow = ''; render();
  });
  function openTap(V) { TV = V; tapT = V.rk3 ? V.rk3.t : 0; taps = []; el.classList.remove('hide'); document.body.style.overflow = 'hidden'; q('.t3Title').textContent = $t("ラケットの5点をタップ（{$0}）", VN[V.view]); showFrame(); }

  // ---------- 対象のスイング（2台で対応づけたもの） ----------
  function pairs() {
    const F = st.v.front, S = st.v.side;
    const tf = F.res.impT.map((t, i) => ({ i, T: t + F.sync.syncT0, ex: F.res.excl[i] })), ts = S.res.impT.map((t, j) => ({ j, T: t + S.sync.syncT0, ex: S.res.excl[j] }));
    return tf.map(a => { let b = null; for (const x of ts) if (!b || Math.abs(x.T - a.T) < Math.abs(b.T - a.T)) b = x; return b && Math.abs(b.T - a.T) < 0.4 ? { i: a.i, j: b.j, T: (a.T + b.T) / 2, ex: a.ex || b.ex } : null; }).filter(Boolean);
  }
  const ready = () => { const F = st.v.front, S = st.v.side; return F && S && F.res && S.res && F.sync && S.sync && F.sync.syncId === S.sync.syncId; };

  // ---------- 計算 ----------
  // ---------- 地面のラケットの自動追跡（置いたままの場合） ----------
  const tc = document.createElement('canvas'), tx = tc.getContext('2d', { willReadFrequently: true });
  async function trackRacket(V, onProg) {
    const R = V.res, times = R.times, sc = Math.min(1, 960 / Math.max(V.W, V.H)), w = Math.round(V.W * sc), h = Math.round(V.H * sc);
    tc.width = w; tc.height = h;
    const grab = async t => { await seek(V.video, t); tx.drawImage(V.video, 0, 0, w, h); const d = tx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h); for (let q = 0, i = 0; q < w * h; q++, i += 4) g[q] = (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10; return g; };
    const HP = 10, SZ = 2 * HP + 1, SR = 24;
    const patch = (g, cx, cy) => { const out = new Float32Array(SZ * SZ); let k = 0; for (let y = -HP; y <= HP; y++) for (let x = -HP; x <= HP; x++) { const xx = Math.min(w - 1, Math.max(0, Math.round(cx) + x)), yy = Math.min(h - 1, Math.max(0, Math.round(cy) + y)); out[k++] = g[yy * w + xx]; } return out; };
    const cost = (g, cx, cy, T) => { let s = 0, k = 0; for (let y = -HP; y <= HP; y++) { const yy = cy + y; if (yy < 0 || yy >= h) return 1e9; for (let x = -HP; x <= HP; x++) { const xx = cx + x; if (xx < 0 || xx >= w) return 1e9; s += Math.abs(g[yy * w + xx] - T[k++]); } } return s / (SZ * SZ); };
    const ref = V.rk3.raw.map(p => [p[0] * sc, p[1] * sc]);
    const i0 = times.reduce((b, t, i) => Math.abs(t - V.rk3.t) < Math.abs(times[b] - V.rk3.t) ? i : b, 0);
    const g0 = await grab(times[i0]), T0 = ref.map(p => patch(g0, p[0], p[1]));
    const out = new Array(times.length).fill(null);
    out[i0] = V.rk3.raw.map(p => p.slice());
    let done = 1;
    for (const dir of [1, -1]) {
      let last = ref.map(p => p.slice()), lastT = T0.map(t => t.slice());
      for (let i = i0 + dir; i >= 0 && i < times.length; i += dir) {
        const g = await grab(times[i]), pts = [];
        for (let j = 0; j < 5; j++) {
          const Tm = T0[j].map((v, k) => v * 0.6 + lastT[j][k] * 0.4), cx = Math.round(last[j][0]), cy = Math.round(last[j][1]);
          let best = 1e9, bx = cx, by = cy;
          for (let dy = -SR; dy <= SR; dy += 2) for (let dx = -SR; dx <= SR; dx += 2) { const c = cost(g, cx + dx, cy + dy, Tm); if (c < best) { best = c; bx = cx + dx; by = cy + dy; } }
          { const ox = bx, oy = by; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const c = cost(g, ox + dx, oy + dy, Tm); if (c < best) { best = c; bx = ox + dx; by = oy + dy; } } }
          // 小数点以下（放物線）
          let fx = bx, fy = by; const c0 = cost(g, bx, by, Tm), cl = cost(g, bx - 1, by, Tm), cr = cost(g, bx + 1, by, Tm), cu = cost(g, bx, by - 1, Tm), cd = cost(g, bx, by + 1, Tm);
          if (cl + cr - 2 * c0 > 0) fx += (cl - cr) / (2 * (cl + cr - 2 * c0)); if (cu + cd - 2 * c0 > 0) fy += (cu - cd) / (2 * (cu + cd - 2 * c0));
          if (c0 < 18) { last[j] = [fx, fy]; lastT[j] = patch(g, fx, fy); pts.push([fx / sc, fy / sc]); } else pts.push(null); // 隠れている・見失った
        }
        out[i] = pts; done++;
        if (done % 10 === 0) onProg && onProg(done / times.length);
      }
    }
    return { pts: out, i0 };
  }

  async function compute(prog) {
    const rk = loadRacket() || { length: 69 };
    const views = [st.v.front, st.v.side].map(V => ({ W: V.W, H: V.H, syncT0: V.sync.syncT0, frames: V.res.frames, taps: V.rk3.px }));
    RES = T3.solve3DBody(T3.alignFrames(views), rk, { heightCm: st.height });
    RES.motion = null;
    // 画面の背景から求めたカメラの向きの変化（揺れ補正で使ったもの）
    const bgMotion = [st.v.front, st.v.side].map(V => {
      const cams = (V.raw || []).map(f => f.cam).filter(Boolean);
      const angs = cams.filter(c => c.length >= 12).map(c => Math.acos(Math.max(-1, Math.min(1, (c[3] + c[7] + c[11] - 1) / 2))) * 180 / Math.PI);
      return { view: V.view, maxDeg: angs.length ? Math.max(...angs) : 0, okRate: cams.length > 1 ? (angs.length + 1) / cams.length : 1, applied: !!(V.res.shake && V.res.shake.applied) };
    });
    if (keepRacket()) {
      // 1回目の計算の焦点距離を使い、コマごとのカメラの向きを求めて関節を補正してから、もう一度計算する
      const Vs = [st.v.front, st.v.side], motion = [], views2 = [];
      for (let k = 0; k < 2; k++) {
        const V = Vs[k], f = RES.cams[k].f;
        const tr = await trackRacket(V, r => prog && prog($t("ラケットを追跡中（{$0} {$1}%）", VN[V.view], Math.round(r * 100))));
        const ref = tr.pts[tr.i0];
        const rots = tr.pts.map(p => { if (!p) return null; const r = T3.rotFromPoints(ref, p, f, V.W, V.H); return r && r.errDeg < 0.6 ? r : null; });
        const ok = rots.filter(Boolean).length, sm = T3.smoothRotations(rots), angs = sm.filter(Boolean).map(T3.rotAngleDeg).sort((a, b) => a - b);
        const p90 = angs.length ? angs[Math.floor(angs.length * 0.9)] : NaN;
        // 追跡できたコマが半分未満、または動きが小さい（0.3°未満＝固定とみなす）場合は、これまでの揺れ補正（画面の平行移動）のまま
        const rkPx = Math.hypot(V.rk3.raw[0][0] - V.rk3.raw[4][0], V.rk3.raw[0][1] - V.rk3.raw[4][1]);
        const use = rkPx >= 120 && ok / rots.length >= 0.5 && p90 >= 0.3; // ラケットが小さいと追跡の誤差で逆に悪化するため使わない
        motion.push({ view: V.view, tracked: ok / rots.length, maxDeg: angs.length ? angs[angs.length - 1] : NaN, p90Deg: p90, used: use });
        views2.push({ W: V.W, H: V.H, syncT0: V.sync.syncT0, frames: use ? T3.compensateFrames(V.res.drawFrames, sm, f, V.W, V.H) : V.res.frames, taps: use ? V.rk3.raw : V.rk3.px });
      }
      prog && prog($t('3Dを計算中…'));
      RES = T3.solve3DBody(T3.alignFrames(views2), rk, { heightCm: st.height });
      RES.motion = motion;
    }
    RES.bgMotion = bgMotion;
    RES.racket = rk;
    const SH = A.SHOTS[st.shot];
    SW = pairs().filter(p => !p.ex).map((p, n) => ({ no: n + 1, front: p.i + 1, side: p.j + 1, T: p.T, m: T3.swingMetrics3D(RES.frames3d, p.T, st.hand, SH.foot, SH.pre) }));
    RES.stature = T3.estimateStature(RES.frames3d);
    cur = Math.max(0, RES.frames3d.findIndex(f => SW[0] && f.T >= SW[0].T));
  }

  // ---------- 表示 ----------
  const fmt = (v, d = 0) => Number.isFinite(v) ? v.toFixed(d) : '—';
  function quality() {
    const qy = RES.quality, out = [];
    const b = qy.bodyReprojPx, rk = Math.max(...qy.racketReprojPx);
    out.push([$t("関節の再投影誤差 {$0}画素", fmt(b, 1)), b < 6 ? 'ok' : b < 12 ? 'warn' : 'ng', b < 6 ? $t('2台の位置関係がよく合っています。') : $t('2台の位置関係の推定がずれている可能性があります。2台の時刻合わせや、関節の検出を確認してください。')]);
    { // 2台の角度（水平方向の、カメラの向きの差）。真横の判定には直角に近いほど良い
      const az = c => Math.atan2(c.R[2][1], c.R[2][0]) * 180 / Math.PI;
      let d = Math.abs(((az(RES.cams[0]) - az(RES.cams[1])) % 360 + 540) % 360 - 180);
      RES.camAngleDeg = d;
      out.push([$t("2台の角度 約{$0}°", fmt(d)), d >= 70 && d <= 110 ? 'ok' : d >= 55 && d <= 125 ? 'warn' : 'ng', d >= 70 && d <= 110 ? $t('ほぼ直角に置かれていて、2Dの判定（横）にも3Dにも良い置き方です。') : $t("直角から{$0}°ずれています。3Dは計算できますが、{$1}の2Dの判定（打点の前後など）がずれる可能性があります。次回は子機を親機とほぼ直角に置いてください。", fmt(Math.abs(d - 90)), VN.side)]);
    }
    out.push([$t("ラケットの再投影誤差 {$0}画素", fmt(rk, 1)), rk < 8 ? 'ok' : rk < 15 ? 'warn' : 'ng', rk < 8 ? $t('タップした5点と計算結果が合っています。') : $t('タップした点がずれているか、ラケットの長さが違う可能性があります。')]);
    if (st.height && Number.isFinite(RES.stature)) { const e = (RES.stature * 100 - st.height) / st.height; out.push([$t("推定身長 {$0}cm（入力 {$1}cm）", fmt(RES.stature * 100), st.height), Math.abs(e) < 0.05 ? 'ok' : Math.abs(e) < 0.1 ? 'warn' : 'ng', Math.abs(e) < 0.05 ? $t('実寸の換算が身長と合っています。') : $t('実寸がずれています。ラケットの長さの登録と、5点のタップを確認してください。')]); }
    if (Number.isFinite(qy.racketFitCm)) out.push([$t("ラケットの形との一致 {$0}cm", fmt(qy.racketFitCm, 1)), qy.racketFitCm < 2 ? 'ok' : qy.racketFitCm < 5 ? 'warn' : 'ng', qy.racketFitCm < 2 ? $t('2台のタップから求めたラケットの形が、登録した形とよく合っています（実寸の基準として信頼できます）。') : $t('2台のタップから求めたラケットの形がずれています。5点のタップと、登録したラケットの長さを確認してください。')]);
    if (qy.scaleFrom === 'height') out.push([$t('実寸の基準：入力した身長'), 'warn', $t("ラケットが画面上で小さい（{$0}画素）か、身長との差が大きかったため、入力した身長を実寸の基準にしました。", (qy.racketPx || []).map(v => Math.round(v)).join($t('・')))]);
    if (qy.groundFrom === 'ankles') out.push([$t("地面の向きを足の位置で補正（{$0}°）", fmt(qy.groundTiltDeg, 1)), 'warn', $t('ラケットから求めた地面の傾きと、足の位置から求めた地面の傾きに差があったため、足の位置を優先しました。')]);
    if (RES.bgMotion) RES.bgMotion.forEach(m => out.push(!m.applied
      ? [$t("カメラの動き（{$0}）なし", VN[m.view]), 'ok', $t('カメラは固定されていました。')]
      : [$t("カメラの動き（{$0}）最大{$1}°・背景で合わせられたコマ{$2}%", VN[m.view], fmt(m.maxDeg, 1), fmt(m.okRate * 100)), m.okRate >= 0.9 && m.maxDeg < 8 ? 'ok' : m.okRate >= 0.7 ? 'warn' : 'ng',
        m.okRate >= 0.9 ? (m.maxDeg < 8 ? $t('手持ちの揺れを、画面の背景（コートの線や地面の模様）からカメラの向き（傾き・回転を含む）としてコマごとに求め、補正しました。') : $t('揺れが大きいため、補正しきれない誤差が残る可能性があります。できるだけ脇を締めて持つか、三脚・スタンドを使ってください。'))
          : $t('背景の模様が少ない（または人やボールで隠れた）コマが多く、揺れを十分に補正できていない可能性があります。コートの線や地面が多く映るように構えてください。')]));
    if (RES.motion) RES.motion.filter(m => m.used).forEach(m => out.push([$t("地面のラケットによる追加補正（{$0}）最大{$1}°・追跡できたコマ{$2}%", VN[m.view], fmt(m.maxDeg, 1), fmt(m.tracked * 100)), m.tracked >= 0.5 ? 'ok' : m.tracked > 0.3 ? 'warn' : 'ng', m.tracked > 0.6 ? (m.used ? $t('カメラの向きの揺れを、コマごとに補正して計算しました。') : $t('カメラはほとんど動いていません（固定とみなして計算しました）。')) : $t('地面のラケットを追跡できないコマが多く、これまでの揺れ補正（画面全体の動き）で計算しました。ラケットを選手の体で隠れない位置に置き、画面上で大きく（長さ120画素以上）映るようにしてください。')]));
    if (!qy.aboveGround.every(Boolean)) out.push([$t('カメラの向きの判定'), 'ng', $t('ラケットの5点の向きを正しく判定できませんでした。タップをやり直してください。')]);
    return out;
  }
  function render() {
    const box = $('#r3d'); if (!box) return;
    if (!ready()) { box.innerHTML = `<h3>${$t("3D解析（2台同時撮影）")}</h3><p class="muted">${$t("「2台同時撮影」で撮った{$0}と横の動画を、両方とも解析すると使えます。撮影を始める前に、選手が立つ位置の足元にラケットを1本、地面に平らに置き、2台の両方に映るようにしてください（2台のどちらからも斜めに見える向きがおすすめです）。", esc(VN.front))}</p>`; return; }
    const rk = loadRacket(), F = st.v.front, S = st.v.side;
    const tapBtn = V => `<button class="t3Open" data-v="${V.view}">${$t("{$0}でラケットの5点をタップ{$1}", esc(VN[V.view]), V.rk3 ? $t('（済）') : '')}</button>`;
    box.innerHTML = `<h3>${$t("3D解析（2台同時撮影）")}</h3>
      <ol class="t3Steps">
        <li>${$t("ラケットの長さ：")}<b>${rk ? `${rk.length.toFixed(1)}cm${rk.model ? $t("（{$0}）", esc(rk.model)) : ''}` : $t('未登録（69cmとして計算）')}</b> <button class="t3Rk">${rk ? $t('変更') : $t('登録する')}</button></li>
        <li>${$t("撮影の最初に映した、地面のラケットの5点をタップ：")}<div class="addrow">${tapBtn(F)}${tapBtn(S)}</div></li>
        <li><label class="t3Keep"><input type="checkbox" ${keepRacket() ? 'checked' : ''}> ${$t("撮影中ずっとラケットを地面に置いたままにした（背景による揺れ補正に加えて、ラケットを追跡して補正します。ラケットが画面上で大きく映っているときに効きます。計算に少し時間がかかります）")}</label></li>
        <li><button class="pri t3Go" ${F.rk3 && S.rk3 ? '' : 'disabled'}>${$t("3Dを計算する")}</button> <span class="muted t3Msg" aria-live="polite"></span></li>
      </ol>
      <div class="t3Res"></div>`;
    box.querySelectorAll('.t3Open').forEach(b => b.addEventListener('click', () => openTap(st.v[b.dataset.v])));
    box.querySelector('.t3Rk').addEventListener('click', () => openRacket && openRacket());
    box.querySelector('.t3Keep input').addEventListener('change', e => { try { localStorage.setItem('fh-keep-racket', e.target.checked ? '1' : ''); } catch (x) {} });
    box.querySelector('.t3Go').addEventListener('click', async e => {
      const msg = box.querySelector('.t3Msg'), b = e.target; b.disabled = true; msg.textContent = $t('計算中…');
      await new Promise(r => setTimeout(r, 30));
      try { await compute(t => { msg.textContent = t; }); renderRes(); msg.textContent = ''; } catch (x) { console.error(x); msg.textContent = $t('計算できませんでした：{$0}', x && x.message || x); }
      b.disabled = false;
    });
    if (RES) renderRes();
  }
  function axisTable() {
    const cols = [['axisFwdAddr', $t('前傾：構え'), '°'], ['axisFwdImp', $t('前傾：インパクト'), '°'], ['axisFwdFin', $t('前傾：フィニッシュ'), '°'], ['axisSideImp', $t('左右の傾き：インパクト'), '°'], ['axisChange', $t('軸の変化（構え→インパクト）'), '°'],
      ['carryCm', $t('運びの距離'), 'cm']/* ターゲットへの運び（一時停止中）: , ['carryFwdCm', 'ターゲット方向へ', 'cm'], ['carryDirDeg', '方向のずれ（左＋／右－）', '°'] */, ['carryUpDeg', $t('上向きの角度'), '°']];
    const ok = SW.filter(s => s.m);
    const stat = k => { const v = ok.map(s => s.m[k]).filter(Number.isFinite); if (!v.length) return null; const m = v.reduce((a, b) => a + b, 0) / v.length; return { m, sd: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length), n: v.length }; };
    const cell = (v, u) => Number.isFinite(v) ? `${fmt(v)}${u}` : $t('－');
    return `<div class="scroll"><table><thead><tr><th>${$t("スイング")}</th>${cols.map(c => `<th>${esc(c[1])}</th>`).join('')}</tr></thead><tbody>
      ${SW.map(s => `<tr><td>${$t("{$0}球目", s.no)}</td>${s.m ? cols.map(([k, , u]) => `<td>${cell(s.m[k], u)}</td>`).join('') : `<td colspan="${cols.length}">${$t("計算できませんでした")}</td>`}</tr>`).join('')}
      <tr><th>${$t("平均")}</th>${cols.map(([k, , u]) => { const t = stat(k); return `<td>${t ? cell(t.m, u) : $t('－')}</td>`; }).join('')}</tr>
      <tr><th>${$t("ばらつき（±）")}</th>${cols.map(([k, , u]) => { const t = stat(k); return `<td>${t && t.n > 1 ? cell(t.sd, u) : $t('－')}</td>`; }).join('')}</tr>
      </tbody></table></div>`;
  }
  function renderRes() {
    const box = $('#r3d .t3Res'); if (!box || !RES) return;
    const Q = quality(), cams = RES.cams;
    box.innerHTML = `
      <h3>${$t("計算の品質")}</h3><ul class="fb">${Q.map(([t, s, m]) => `<li class="t3q ${s}"><b>${esc(t)}</b>　${esc(m)}</li>`).join('')}</ul>
      <p class="muted">${$t("推定したカメラの位置（ラケットの中心から）：{$0}。2台の向きの差 {$1}°。", cams.map((c, k) => $t("{$0} 距離{$1}m・高さ{$2}m", esc(VN[k ? 'side' : 'front']), fmt(Math.hypot(c.C[0], c.C[1]), 1), fmt(c.C[2], 2))).join('、'), fmt(Math.abs(((Math.atan2(cams[0].C[1], cams[0].C[0]) - Math.atan2(cams[1].C[1], cams[1].C[0])) * 180 / Math.PI + 540) % 360 - 180)))}</p>
      <h3>${$t("3Dの指標（スイングごと）")}</h3>
      <div class="scroll"><table><thead><tr><th>${$t("スイング")}</th><th>${$t("肩の回転")}</th><th>${$t("腰の回転")}</th><th>${$t("捻転差（テイクバック）")}</th><th>${$t("打点：前足から前後")}</th><th>${$t("打点：前足から左右")}</th><th>${$t("打点の高さ")}</th></tr></thead><tbody>
      ${SW.map(s => `<tr><td>${$t("{$0}球目", s.no)}<br><span class="muted">${$t("{$0}{$1}・横{$2}", esc(VN.front), s.front, s.side)}</span></td>${s.m ? `<td>${fmt(s.m.shoulderRot)}°</td><td>${fmt(s.m.hipRot)}°</td><td>${fmt(s.m.xFactor)}°</td><td>${fmt(s.m.contactFwdCm)}cm</td><td>${fmt(s.m.contactSideCm)}cm</td><td>${fmt(s.m.contactHeightCm)}cm</td>` : '<td colspan="6">' + $t('計算できませんでした') + '</td>'}</tr>`).join('')}
      </tbody></table></div>
      <h3>${$t("軸の傾きと運び（スイングごと）")}</h3>
      ${axisTable()}
      <p class="muted">${$t("軸＝腰の中心から肩の中心への線。前傾はプラスが胸の方向へ倒れる、左右はプラスが利き手側へ傾く（カメラの向きに左右されない体を基準にした角度）。軸の変化は、構え（インパクトの{$0}秒前）からインパクトまでに軸の向きが変わった角度で、小さいほど軸が一定です。運びは、インパクトから0.2秒間に手首が進んだ距離と、その上向きの角度（参考値）。", fmt(A.SHOTS[st.shot].pre, 1))}</p>
      <p class="muted">${$t("回転は、テイクバックからインパクトまでに肩・腰の線が地面の上で回った角度（3Dの実測）。打点は利き手の手首の位置で、前後はプラスが打球方向、左右はプラスが利き手側、高さは地面から。1方向の映像からの推定値（2D）より信頼できますが、今は第1段階のため目安としてご覧ください。")}</p>
      <h3>${$t("3D表示")}</h3>
      <div class="t3View"><canvas></canvas></div>
      <div class="addrow t3Ctl"><button class="t3Play">${$t("再生")}</button><button class="t3Zi" aria-label="${$t("拡大")}">${$t("＋")}</button><button class="t3Zo" aria-label="${$t("縮小")}">${$t("－")}</button>${SW.map(s => `<button data-sw="${s.no}">${$t("{$0}球目", s.no)}</button>`).join('')}</div>
      <input class="t3Seek" type="range" min="0" max="${RES.frames3d.length - 1}" value="${cur}" aria-label="${$t("時刻")}">
      <p class="muted">${$t("ドラッグで回転、＋－で拡大縮小。オレンジは利き腕、地面の線は50cm間隔、緑の線は地面に置いたラケット。")}</p>
      <div class="addrow"><button class="t3Json dl">${$t("3Dデータを保存（JSON）")}</button><button class="t3Csv dl">${$t("3D骨格を保存（CSV）")}</button></div>`;
    const cvs = box.querySelector('.t3View canvas'), seekEl = box.querySelector('.t3Seek');
    const draw3 = () => drawView(cvs);
    new ResizeObserver(draw3).observe(cvs);
    seekEl.addEventListener('input', () => { cur = +seekEl.value; draw3(); });
    box.querySelectorAll('[data-sw]').forEach(b => b.addEventListener('click', () => { const s = SW[+b.dataset.sw - 1]; cur = Math.max(0, RES.frames3d.findIndex(f => f.T >= s.T)); seekEl.value = cur; draw3(); }));
    box.querySelector('.t3Play').addEventListener('click', e => { playing = !playing; e.target.textContent = playing ? $t('停止') : $t('再生'); const loop = () => { if (!playing) return; cur = (cur + 1) % RES.frames3d.length; seekEl.value = cur; draw3(); setTimeout(loop, 66); }; loop(); });
    let drag = null;
    cvs.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY, yaw, pitch]; cvs.setPointerCapture(e.pointerId); });
    cvs.addEventListener('pointermove', e => { if (!drag) return; yaw = drag[2] + (e.clientX - drag[0]) / 150; pitch = Math.max(-1.4, Math.min(1.4, drag[3] + (e.clientY - drag[1]) / 150)); draw3(); });
    cvs.addEventListener('pointerup', () => { drag = null; });
    cvs.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(0.4, Math.min(4, zoom * (e.deltaY < 0 ? 1.1 : 0.9))); draw3(); }, { passive: false });
    box.querySelector('.t3Zi').addEventListener('click', () => { zoom = Math.min(4, zoom * 1.25); draw3(); });
    box.querySelector('.t3Zo').addEventListener('click', () => { zoom = Math.max(0.4, zoom / 1.25); draw3(); });
    box.querySelector('.t3Json').addEventListener('click', () => save(`${A.SHOTS[st.shot].slug}-3d-${today()}.json`, JSON.stringify(exportJson())));
    box.querySelector('.t3Csv').addEventListener('click', () => save(`${A.SHOTS[st.shot].slug}-3d-${today()}.csv`, exportCsv()));
    draw3();
  }
  function drawView(cvs) {
    const W = cvs.clientWidth, H = cvs.clientHeight; if (!W || !RES) return;
    const dpr = devicePixelRatio || 1; cvs.width = W * dpr; cvs.height = H * dpr;
    const x = cvs.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = '#0b1626'; x.fillRect(0, 0, W, H);
    const f = RES.frames3d[cur]; const J = f && f.j;
    // 回転の中心：腰の中心（なければ原点）
    const c = J && J[23] && J[24] ? [(J[23][0] + J[24][0]) / 2, (J[23][1] + J[24][1]) / 2, 0.9] : [0, 0, 0.9];
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), S = Math.min(W, H) / 2.6 * zoom;
    const P = X => { let v = [X[0] - c[0], X[1] - c[1], X[2] - c[2]]; v = [v[0] * cy - v[1] * sy, v[0] * sy + v[1] * cy, v[2]]; v = [v[0], v[1] * cp - v[2] * sp, v[1] * sp + v[2] * cp]; const k = 4 / (4 + v[1]); return [W / 2 + v[0] * S * k, H / 2 - v[2] * S * k]; };
    const line = (a, b, col, w) => { const p = P(a), q = P(b); x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(...p); x.lineTo(...q); x.stroke(); };
    for (let g = -2; g <= 2; g += 0.5) { line([c[0] + g, c[1] - 2, 0], [c[0] + g, c[1] + 2, 0], 'rgba(255,255,255,.12)', 1); line([c[0] - 2, c[1] + g, 0], [c[0] + 2, c[1] + g, 0], 'rgba(255,255,255,.12)', 1); }
    const t = RES.tpl; [[0, 1], [1, 3], [3, 2], [2, 0], [3, 4]].forEach(([a, b]) => line(t[a], t[b], '#3ddc84', 2));
    if (J) {
      const dom = st.hand === 'right' ? [12, 14, 16] : [11, 13, 15];
      BONES.forEach(([a, b]) => { if (J[a] && J[b]) line(J[a], J[b], dom.includes(a) && dom.includes(b) ? '#ff9a3c' : '#e9f0fa', 3); });
      // 影（地面への投影）
      BONES.forEach(([a, b]) => { if (J[a] && J[b]) line([J[a][0], J[a][1], 0], [J[b][0], J[b][1], 0], 'rgba(0,0,0,.35)', 3); });
    }
    x.fillStyle = '#cfe0f5'; x.font = '13px sans-serif';
    const sw = SW.find(s => Math.abs(s.T - f.T) < 0.02);
    x.fillText($t("{$0}秒{$1}", f ? f.T.toFixed(2) : '', sw ? $t("　{$0}球目のインパクト", sw.no) : ''), 10, 18);
  }
  function exportJson() {
    return {
      format: 'soft-tennis-swing-3d', version: 1, created: today(), shot: st.shot, shotName: A.SHOTS[st.shot].name, hand: st.hand,
      coord: $t('ラケットの中心が原点。x＝グリップエンド→先端、z＝上（地面に垂直）、単位メートル。T＝親機の録画開始からの秒'),
      racket: { lengthCm: RES.racket.length, model: RES.racket.model || null, template: RES.tpl },
      cameras: Object.fromEntries(['front', 'side'].map((k, i) => { const c = RES.cams[i]; return [k, { label: VN[k], width: c.W, height: c.H, focalPx: +c.f.toFixed(1), R: c.R.map(r => r.map(v => +v.toFixed(6))), t: c.t.map(v => +v.toFixed(4)), center: c.C.map(v => +v.toFixed(4)), syncT0: st.v[k].sync.syncT0 }]; })),
      cameraMotion: RES.motion,
      quality: { bodyReprojPx: RES.quality.bodyReprojPx, racketReprojPx: RES.quality.racketReprojPx, statureEstimateM: RES.stature, statureInputCm: st.height || null, bodySamples: RES.nBody },
      joints: JNAME,
      frames: RES.frames3d.map(f => ({ T: f.T, j: f.j })),
      swings: SW.map(s => ({ no: s.no, frontSwing: s.front, sideSwing: s.side, impactT: +s.T.toFixed(3), metrics: s.m })),
    };
  }
  function exportCsv() {
    const L = ['T,joint_id,joint,x_m,y_m,z_m,confidence'];
    RES.frames3d.forEach(f => { if (!f.j) return; f.j.forEach((p, k) => { if (p) L.push([f.T, k, JNAME[k], p[0], p[1], p[2], p[3]].join(',')); }); });
    return L.join('\r\n');
  }
  return { render, reset: () => { RES = null; SW = []; }, get: () => RES };
}
