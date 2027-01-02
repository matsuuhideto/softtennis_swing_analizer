// ボール・ラケットの位置の記録（AIの学習用データ作り）
// インパクト前後のコマで、ボールの中心とラケットの5点をタップして記録する。コマの画像と位置は端末内（IndexedDB）に保存し、ZIPで書き出す。
import { $t } from './i18n.mjs?v=4fb2e0c9';
import { makeZip } from './zip.mjs?v=4fb2e0c9';

export const RACKET_PTS = [$t('フレームの先端'), $t('面の左端'), $t('面の右端'), $t('面の根元（スロート側）'), $t('グリップエンド')];
const RCOL = ['#ff3b6b', '#3dd5ff', '#7dff6b', '#ffd23d', '#c58cff'];

// ---------- IndexedDB ----------
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open('swing-annot', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('items', mode), s = t.objectStore('items'); const out = fn(s); t.oncomplete = () => res(out instanceof IDBRequest ? out.result : undefined); t.onerror = t.onabort = () => rej(t.error || new Error('abort')); }); };
export const putItem = it => tx('readwrite', s => s.put(it));
export const getItem = id => tx('readonly', s => s.get(id));
export const allItems = () => tx('readonly', s => s.getAll());
export const clearItems = () => tx('readwrite', s => s.clear());
// 保存したコマを、スイングごと（同じ動画で、時刻が0.6秒以内に続くコマ）に分ける。球の番号で分けると、球を消す・足すたびに番号がずれて、別の球が混ざる（v2.5.0）
// 同じコマが2つあれば新しいほうだけ。n：スイングの中のコマ番号（コマの間隔から求める。とばしたコマの分は番号があく）
export function sequences(items) {
  const by = new Map(); for (const it of items) { const k = `${it.vid || it.video}|${it.view}`; (by.get(k) || by.set(k, []).get(k)).push(it); }
  const out = [];
  for (const L of by.values()) {
    L.sort((a, b) => a.t - b.t || (a.at || 0) - (b.at || 0)); let cur = null;
    for (const it of L) { const p = cur && cur[cur.length - 1]; if (p && it.t - p.t < 0.004) cur[cur.length - 1] = it; else if (p && it.t - p.t <= 0.6) cur.push(it); else out.push(cur = [it]); }
  }
  return out.map(L => { const d = L.slice(1).map((x, i) => x.t - L[i].t).sort((a, b) => a - b), dt = d[d.length >> 1] || 1 / 30; let n = -1; return L.map(it => ({ it, n: n = Math.max(n + 1, Math.round((it.t - L[0].t) / dt)) })); });
}

export function initAnnotate(ctx) {
  const { $, esc, st, A, save, today, nowLabel, seek, onChange } = ctx;
  const el = document.createElement('div');
  el.className = 'cap hide'; el.id = 'ann'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', $t('ボール・ラケットの位置を記録'));
  el.innerHTML = `
  <div class="capTop"><b>${$t("ボール・ラケットの位置を記録")}</b><button class="anX">${$t("閉じる")}</button></div>
  <div class="capRole" role="group" aria-label="${$t("記録するもの")}"><button data-m="ball" aria-pressed="true">${$t("ボール")}</button><button data-m="racket" aria-pressed="false">${$t("ラケット（5点）")}</button></div>
  <div class="anHelp"></div>
  <div class="anStage"><canvas class="anC"></canvas><canvas class="anLoupe" width="150" height="150"></canvas></div>
  <div class="anRow"><button class="anPrev">${$t("◀ 前のコマ")}</button><button class="anHide"></button><button class="anUndo">${$t("やり直し")}</button><button class="anNext">${$t("次のコマ ▶")}</button></div>
  <button class="pri anSave">${$t("保存して次のコマへ")}</button>
  <div class="anProg" aria-live="polite"></div>`;
  document.body.append(el);
  const q = s => el.querySelector(s), cv = q('.anC'), cx = cv.getContext('2d'), lp = q('.anLoupe'), lx = lp.getContext('2d');
  const frameCv = document.createElement('canvas'), fx = frameCv.getContext('2d');
  let V = null, list = [], pos = 0, mode = 'ball', ball = undefined, racket = [], racketHidden = false, busy = false;

  function help() {
    q('.anHelp').textContent = mode === 'ball'
      ? $t('ボールの中心をタップ（指を離した位置で決まります。押している間は左上に拡大表示）。見えない場合は「ボールが見えない」。')
      : $t("ラケットの「{$0}」をタップ（{$1}/5）。見えない場合は「ラケットが見えない」。", RACKET_PTS[Math.min(racket.length, 4)], Math.min(racket.length + 1, 5));
    q('.anHide').textContent = mode === 'ball' ? $t('ボールが見えない') : $t('ラケットが見えない');
    el.querySelectorAll('.capRole button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === mode));
  }
  function draw() {
    cx.drawImage(frameCv, 0, 0);
    const W = cv.width, H = cv.height, r = Math.max(6, W / 120);
    if (ball && ball !== 'hidden') { cx.lineWidth = r / 3; cx.strokeStyle = '#fff'; cx.fillStyle = 'rgba(255,122,26,.5)'; cx.beginPath(); cx.arc(ball[0] * W, ball[1] * H, r, 0, 7); cx.fill(); cx.stroke(); }
    if (racket.length) {
      cx.strokeStyle = 'rgba(255,255,255,.8)'; cx.lineWidth = r / 3; cx.beginPath();
      const P = racket.map(p => [p[0] * W, p[1] * H]);
      if (P.length >= 4) { cx.moveTo(...P[0]); cx.lineTo(...P[1]); cx.lineTo(...P[3]); cx.lineTo(...P[2]); cx.closePath(); }
      if (P.length >= 5) { cx.moveTo(...P[3]); cx.lineTo(...P[4]); }
      cx.stroke();
      P.forEach((p, i) => { cx.fillStyle = RCOL[i]; cx.beginPath(); cx.arc(p[0], p[1], r * 0.8, 0, 7); cx.fill(); cx.fillStyle = '#000'; cx.font = `bold ${r * 1.1}px sans-serif`; cx.textAlign = 'center'; cx.fillText(i + 1, p[0], p[1] + r * 0.4); });
    }
    const it = list[pos];
    q('.anProg').textContent = it ? $t("{$0}球目・インパクト{$1}{$2}コマ（{$3}/{$4}）　{$5}", it.swing + 1, it.rel > 0 ? '+' : '', it.rel, pos + 1, list.length, it.saved ? $t('保存済み') : '') : '';
  }
  async function loadFrame() {
    const it = list[pos]; if (!it) return;
    busy = true;
    await seek(V.video, it.t);
    const s = Math.min(1, 1280 / Math.max(V.W, V.H));
    frameCv.width = cv.width = Math.round(V.W * s); frameCv.height = cv.height = Math.round(V.H * s);
    fx.drawImage(V.video, 0, 0, frameCv.width, frameCv.height);
    ball = undefined; racket = []; racketHidden = false; mode = 'ball';
    const ex = await getItem(it.id).catch(() => null);
    if (ex) { ball = ex.ball === null ? 'hidden' : ex.ball; racket = ex.racket || []; racketHidden = ex.racket === null && ex.racketState === 'hidden'; it.saved = true; mode = ball === undefined ? 'ball' : 'racket'; }
    busy = false; help(); draw();
  }
  // タップと拡大鏡
  const ptOf = e => { const r = cv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  function loupe(p) {
    const Z = 4, S = 150, sx = p[0] * frameCv.width - S / Z / 2, sy = p[1] * frameCv.height - S / Z / 2;
    lx.imageSmoothingEnabled = false; lx.fillStyle = '#000'; lx.fillRect(0, 0, S, S);
    lx.drawImage(cv, sx, sy, S / Z, S / Z, 0, 0, S, S);
    lx.strokeStyle = '#ff7a1a'; lx.lineWidth = 2; lx.beginPath(); lx.moveTo(S / 2, 0); lx.lineTo(S / 2, S); lx.moveTo(0, S / 2); lx.lineTo(S, S / 2); lx.stroke();
    lp.style.display = 'block';
  }
  cv.addEventListener('pointerdown', e => { if (busy) return; cv.setPointerCapture(e.pointerId); loupe(ptOf(e)); e.preventDefault(); });
  cv.addEventListener('pointermove', e => { if (e.buttons || e.pressure) loupe(ptOf(e)); });
  cv.addEventListener('pointerup', e => {
    lp.style.display = 'none'; if (busy) return;
    const p = ptOf(e).map(v => +v.toFixed(4));
    if (mode === 'ball') { ball = p; mode = 'racket'; }
    else if (racket.length < 5) { racket.push(p); racketHidden = false; }
    help(); draw();
  });
  q('.anHide').addEventListener('click', () => { if (mode === 'ball') { ball = 'hidden'; mode = 'racket'; } else { racket = []; racketHidden = true; } help(); draw(); });
  q('.anUndo').addEventListener('click', () => { if (mode === 'racket' && racket.length) racket.pop(); else if (mode === 'racket' && !racket.length) { mode = 'ball'; ball = undefined; } else ball = undefined; help(); draw(); });
  el.querySelectorAll('.capRole button').forEach(b => b.addEventListener('click', () => { mode = b.dataset.m; help(); }));
  q('.anPrev').addEventListener('click', () => { if (pos > 0) { pos--; loadFrame(); } });
  q('.anNext').addEventListener('click', () => { if (pos < list.length - 1) { pos++; loadFrame(); } });
  q('.anSave').addEventListener('click', async () => {
    const it = list[pos]; if (!it || busy) return;
    if (ball === undefined) { q('.anProg').textContent = $t('ボールの位置をタップするか「ボールが見えない」を押してください。'); return; }
    if (racket.length && racket.length < 5) { q('.anProg').textContent = $t('ラケットは5点すべてタップしてください（または「やり直し」）。'); return; }
    const img = await new Promise(r => frameCv.toBlob(r, 'image/jpeg', 0.9)); // 保存するときはバイト列にする（Safari のプライベートブラウズは、Blob のままでは保存できない。v2.5.0）
    const saved = await putItem({ id: it.id, seq: it.seq, video: V.name, vid: V.vid, shot: st.shot, view: V.view, swing: it.swing, idx: it.idx, rel: it.rel, t: it.t, at: Date.now(),
      W: frameCv.width, H: frameCv.height, ball: ball === 'hidden' ? null : ball, racket: racket.length === 5 ? racket : null, racketState: racket.length === 5 ? 'ok' : racketHidden ? 'hidden' : 'none',
      date: nowLabel(), img: await img.arrayBuffer() }).then(() => true, e => { console.error(e); return false; });
    if (!saved) { q('.anProg').textContent = $t('保存できませんでした。端末の空きを増やすか、学習用データを書き出してから消去してください。'); return; }
    it.saved = true; onChange && onChange();
    if (pos < list.length - 1) { pos++; await loadFrame(); } else { draw(); q('.anProg').textContent = $t('この動画のコマはすべて保存しました。閉じて別の動画でも記録できます。'); }
  });
  q('.anX').addEventListener('click', () => { el.classList.add('hide'); document.body.style.overflow = ''; });

  return {
    // インパクトの5コマ前〜2コマ後（集計に使っている球のみ）
    async open(view) {
      V = view; const R = V.res; if (!R) return;
      list = [];
      // コマの印（id）は時刻（ミリ秒）で付ける。番号だと、解析し直す・球を足すたびに別のコマを指してしまう
      R.impacts.forEach((k, i) => { if (R.excl[i]) return; for (let d = -5; d <= 2; d++) { const idx = k + d; if (idx < 0 || idx >= R.times.length) continue;
        list.push({ id: `${V.vid}|${V.view}|${Math.round(R.times[idx] * 1000)}ms`, seq: `${V.vid}|${V.view}|${Math.round(R.times[k] * 1000)}ms`, swing: i, idx, rel: d, t: R.times[idx] }); } });
      pos = 0; el.classList.remove('hide'); document.body.style.overflow = 'hidden';
      await loadFrame();
    },
    async count() { const a = await allItems().catch(() => []); return { frames: a.length, seqs: sequences(a).length, balls: a.filter(x => x.ball).length, rackets: a.filter(x => x.racket).length }; },
    async clear() { await clearItems(); onChange && onChange(); },
    async exportZip() {
      const SQ = sequences(await allItems());
      if (!SQ.length) return 'none';
      const files = [], images = [], anns = [];
      let aid = 1, id = 0;
      SQ.forEach((L, q) => L.forEach(({ it, n }) => {
        const sn = String(q + 1).padStart(3, '0'), fn = `images/seq${sn}/${String(n).padStart(5, '0')}.jpg`;
        files.push({ name: fn, data: it.img instanceof Blob ? it.img : new Uint8Array(it.img) }); id++; // v2.4.0 までの記録は Blob
        images.push({ id, file_name: fn, width: it.W, height: it.H, sequence: `seq${sn}`, video: it.video, time_sec: +it.t.toFixed(3), shot: it.shot, view: it.view, swing: it.swing + 1, frame_from_impact: it.rel });
        if (it.ball) { const x = it.ball[0] * it.W, y = it.ball[1] * it.H; anns.push({ id: aid++, image_id: id, category_id: 1, keypoints: [x, y, 2], num_keypoints: 1, bbox: [x - 8, y - 8, 16, 16], area: 256, iscrowd: 0 }); }
        if (it.racket) {
          const P = it.racket.map(p => [p[0] * it.W, p[1] * it.H]), xs = P.map(p => p[0]), ys = P.map(p => p[1]);
          const bx = Math.min(...xs), by = Math.min(...ys), bw = Math.max(...xs) - bx, bh = Math.max(...ys) - by;
          anns.push({ id: aid++, image_id: id, category_id: 2, keypoints: P.flatMap(p => [p[0], p[1], 2]), num_keypoints: 5, bbox: [bx, by, bw, bh], area: bw * bh, iscrowd: 0 });
        }
      }));
      files.push({ name: 'annotations_coco.json', data: JSON.stringify({
        info: { description: $t('ソフトテニス ボール・ラケット位置データ'), date_created: today() },
        images, annotations: anns,
        categories: [{ id: 1, name: 'ball', keypoints: ['center'], skeleton: [] }, { id: 2, name: 'racket', keypoints: ['tip', 'face_left', 'face_right', 'face_throat', 'grip_end'], skeleton: [[1, 2], [1, 3], [2, 4], [3, 4], [4, 5]] }],
      }, null, 1) });
      // TrackNet形式（連続コマ・シーケンスごと）：Frame,Visibility,X,Y
      SQ.forEach((L, q) => {
        const sn = String(q + 1).padStart(3, '0');
        const rows = L.map(({ it: x, n }) => `${String(n).padStart(5, '0')},${x.ball ? 1 : 0},${x.ball ? (x.ball[0] * x.W).toFixed(1) : 0},${x.ball ? (x.ball[1] * x.H).toFixed(1) : 0}`);
        files.push({ name: `tracknet/seq${sn}.csv`, data: 'Frame,Visibility,X,Y\n' + rows.join('\n') + '\n' });
      });
      files.push({ name: 'README.txt', data: $t("ソフトテニス ボール・ラケット位置データ（{$0}）\nimages/seqNNN/        インパクト前後の連続コマ（JPEG）。seq は1本のスイング\nannotations_coco.json COCO形式。ball（中心1点）、racket（5点：先端・面の左端・面の右端・面の根元・グリップエンド）\ntracknet/seqNNN.csv   TrackNet形式（Frame,Visibility,X,Y）。座標はピクセル、Visibility=0はボールが見えないコマ\n注意：映像には人物が写っています。外部に渡す場合は、本人（未成年の場合は保護者）の同意を得てください。\n", today()) });
      const blob = await makeZip(files);
      return save(`swing-annotations-${today()}.zip`, blob);
    },
  };
}
