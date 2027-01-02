// 比べる・描く：動画を2つ並べて同時に再生（インパクトにそろえる）、線・矢印・丸・手書きを描き、画像として保存する
// 組み合わせ：正面と横（同じ撮影）／前回と今回（正面・横）／1画面（描くだけ）
import { $t, joinS } from './i18n.mjs?v=02d65468';
export function initCompare(ctx) {
  const { $, esc, st, VN, A, drawSkel, save, today } = ctx;
  const root = $('#v-compare');
  root.innerHTML = `
  <h2>${$t("④ 比べる・描く")}</h2>
  <div class="card cmpBar">
    <label>${$t("組み合わせ")} <select class="cmpPreset">
      <option value="fs">${$t("正面と横（同じ撮影）")}</option>
      <option value="pf">${$t("前回と今回（①）")}</option>
      <option value="ps">${$t("前回と今回（②）")}</option>
      <option value="one">${$t("1画面（線を描くだけ）")}</option>
    </select></label>
    <label class="cmpBallL">${$t("そろえる球")} <select class="cmpBall"></select></label>
    <label>${$t("並べ方")} <select class="cmpLayout"><option value="lr">${$t("左右")}</option><option value="tb">${$t("上下")}</option></select></label>
    <p class="muted cmpHint"></p>
  </div>
  <div class="cmpGrid"></div>
  <div class="card cmpCtl">
    <div class="row">
      <button data-c="back" aria-label="${$t("1コマ戻る")}">${$t("◀ 1コマ")}</button>
      <button data-c="play" class="pri">${$t("再生")}</button>
      <button data-c="fwd" aria-label="${$t("1コマ進む")}">${$t("1コマ ▶")}</button>
      <button data-c="rate">${$t("速度 0.25×")}</button>
      <button data-c="toImp">${$t("インパクトへ")}</button>
      <button data-c="skel" aria-pressed="true">${$t("骨格 表示中")}</button>
    </div>
    <div class="row cmpZoomRow"><b>${$t("ズーム")}</b>
      <button data-c="zin" aria-label="${$t("拡大")}">${$t("＋")}</button><button data-c="zout" aria-label="${$t("縮小")}">${$t("－")}</button><button data-c="zreset">${$t("元の大きさ")}</button>
      <label class="cmpLink"><input type="checkbox" class="cmpLinkZ"> ${$t("2画面を連動")}</label>
      <span class="muted cmpZhelp">${$t("2本指で広げる・縮める、1本指でずらす（「描かない」のとき）。描いている間も2本指でズームできます。")}</span>
    </div>
    <input class="cmpSeek" type="range" min="0" max="1000" value="500" aria-label="${$t("再生位置（インパクトを基準）")}">
    <div class="cmpTime muted"></div>
    <div class="row cmpTools" role="toolbar" aria-label="${$t("描く道具")}">
      <b>${$t("描く")}</b>
      <button data-t="none" aria-pressed="true">${$t("描かない")}</button>
      <button data-t="line" aria-pressed="false">${$t("線")}</button>
      <button data-t="arrow" aria-pressed="false">${$t("矢印")}</button>
      <button data-t="circle" aria-pressed="false">${$t("丸")}</button>
      <button data-t="free" aria-pressed="false">${$t("手書き")}</button>
      <span class="cmpColors">${['#ffe600', '#ff3b30', '#00d4ff', '#ffffff'].map((c, i) => `<button data-col="${c}" aria-pressed="${i === 0}" aria-label="${$t("色")}" style="--c:${c}"></button>`).join('')}</span>
      <button data-c="undo">${$t("取り消し")}</button>
      <button data-c="clear">${$t("全部消す")}</button>
    </div>
    <div class="row"><button data-c="png" class="pri">${$t("画像として保存")}</button><span class="muted cmpMsg" aria-live="polite"></span></div>
  </div>`;
  const S = [mkSlot(0), mkSlot(1)];
  let preset = 'fs', tool = 'none', color = '#ffe600', skel = true, rate = 0.25, raf = 0, playing = false, ball = 0, layout = 'lr', rel = 0; // rel：止まっているときの位置（インパクトからの秒）
  const grid = $('.cmpGrid', root), msg = t => { $('.cmpMsg', root).textContent = t; };
  const step = () => 1 / (st.mode === 'fine' || active().some(sl => slowOf(sl) > 1) ? 60 : 30), SEEK_IN = 0.002; // コマの切れ目ちょうどだと1つ前のコマが出ることがあるので、少しだけ後ろへ
  // 時刻は、どれも本当の時間（秒）。スロー動画は、動画の時間＝本当の時間 × slowOf(sl)。再生の速さも slowOf(sl) 倍にして、ふつうの速さの動画と並べても、同じ速さで動くようにする
  const slowOf = sl => (sl.V ? sl.V.video.slow : sl.fileSlow) || 1, now = sl => sl.video.currentTime / slowOf(sl), len = sl => sl.video.duration / slowOf(sl);

  function mkSlot(i) {
    const el = document.createElement('div'); el.className = 'cmpSlot';
    el.innerHTML = `<div class="cmpHead"><b class="cmpName"></b>
      <label class="cmpFile"><input type="file" accept="video/*"><span>${$t("動画を選ぶ")}</span></label>
      <label class="cmpFile cmpSp">${$t("動画の速さ")} <select class="cmpSlow">${[1, 2, 4, 5, 8, 10].map(k => `<option value="${k}">${k > 1 ? $t("スロー 1/{$0}倍", k) : $t("実際と同じ速さ")}</option>`).join('')}</select></label>
      <button class="cmpSet">${$t("今の位置をインパクトにする")}</button></div>
      <div class="cmpBox"><div class="cmpZoom"><video playsinline muted preload="auto"></video><canvas></canvas></div><div class="cmpEmpty muted">${$t("動画がありません")}</div><span class="cmpZl" aria-live="polite"></span></div>`;
    return { i, el, video: $('video', el), cv: $('canvas', el), zw: $('.cmpZoom', el), z: { s: 1, x: 0, y: 0 }, src: null, V: null, url: null, name: '', align: null, shapes: [], draft: null };
  }
  // 今回の解析結果（①②）
  const cur = k => st.v[k] && st.v[k].url ? st.v[k] : null;
  function impactsOf(sl) { return sl.V && sl.V.res ? sl.V.res.impT : []; }
  // 2台同時撮影の①②は、同じ球のインパクトを対応づける
  function alignFor(sl, b) {
    const T = impactsOf(sl); if (!T.length) return null;
    const other = S.find(x => x !== sl && x.V && x.V.res);
    if (preset === 'fs' && sl.V.view === 'side' && other && sl.V.sync && other.V.sync && sl.V.sync.syncId === other.V.sync.syncId) {
      const Tf = impactsOf(other)[b]; if (Tf == null) return T[Math.min(b, T.length - 1)];
      const abs = Tf + other.V.sync.syncT0; let best = null, d = 0.4;
      T.forEach(t => { const e = Math.abs(t + sl.V.sync.syncT0 - abs); if (e < d) { d = e; best = t; } });
      return best ?? (Tf + other.V.sync.syncT0 - sl.V.sync.syncT0);
    }
    return T[Math.min(b, T.length - 1)];
  }
  // 返り値：動画かそろえる位置が変わったら true。同じ動画のまま（ほかのタブから戻った・並べ方を変えた）なら、描いた線・ズームを残す
  function setSrc(sl, k) {
    const was = [sl.key, sl.align]; sl.src = k; sl.draft = null;
    if (k === 'front' || k === 'side') { const V = cur(k); sl.V = V; sl.url = V ? V.url : null; sl.name = $t("今回の{$0}", VN[k]); sl.align = V ? alignFor(sl, ball) : null; }
    else { sl.V = null; if (!sl.fileUrl) { sl.url = null; sl.align = null; } else { sl.url = sl.fileUrl; sl.align = sl.fileAlign ?? null; } const pre = preset === 'one' ? $t('選んだ動画') : $t('前回'); sl.name = sl.fileName ? $t("{$0}：{$1}", pre, sl.fileName) : $t("{$0}の動画", pre); }
    sl.key = `${k}|${sl.url || ''}`;
    if (sl.key !== was[0]) { sl.shapes = []; sl.z = { s: 1, x: 0, y: 0 }; }
    applyZ(sl); $('.cmpName', sl.el).textContent = sl.name;
    sl.el.querySelectorAll('.cmpFile').forEach(e => e.classList.toggle('hide', k !== 'file'));
    $('.cmpEmpty', sl.el).classList.toggle('hide', !!sl.url);
    if (sl.url) { if (sl.video.src !== sl.url) sl.video.src = sl.url; } else if (sl.video.src) { sl.video.removeAttribute('src'); sl.video.load(); }
    return sl.key !== was[0] || Math.abs((sl.align ?? -1) - (was[1] ?? -1)) > 0.001;
  }
  function applyPreset() {
    const p = { fs: ['front', 'side'], pf: ['file', 'front'], ps: ['file', 'side'], one: [cur('front') ? 'front' : cur('side') ? 'side' : 'file', null] }[preset];
    grid.innerHTML = ''; let moved = false;
    S.forEach((sl, i) => { if (p[i]) { grid.append(sl.el); if (setSrc(sl, p[i])) moved = true; } else { sl.src = null; } });
    grid.className = 'cmpGrid ' + (p[1] ? (layout === 'tb' ? 'tb' : 'lr') : 'one');
    const hint = { fs: $t('2台同時撮影の①と②を、同じ球のインパクトにそろえて並べます。1台で別々に撮った動画も、それぞれの同じ番号の球にそろえます。'),
      pf: $t('左（上）で前回の動画を選び、インパクトの瞬間で一時停止して「今の位置をインパクトにする」を押してください。今回の動画は解析したインパクトにそろいます。'),
      ps: $t('左（上）で前回の動画を選び、インパクトの瞬間で一時停止して「今の位置をインパクトにする」を押してください。今回の動画は解析したインパクトにそろいます。'),
      one: $t('動画の上に、線・矢印・丸・手書きを描けます。描いた画面は「画像として保存」で残せます。') }[preset];
    $('.cmpHint', root).textContent = joinS(hint, $t('（前回の動画は端末の写真やファイルから選びます。アプリの中には保存されません）'));
    fillBall(); seekRel(moved ? 0 : rel); draw();
  }
  function fillBall() {
    const n = Math.max(0, ...active().map(sl => impactsOf(sl).length));
    const sel = $('.cmpBall', root);
    sel.innerHTML = n ? Array.from({ length: n }, (_, i) => `<option value="${i}">${$t("{$0}球目", i + 1)}</option>`).join('') : '<option value="0">' + $t('（解析すると選べます）') + '</option>';
    sel.value = String(Math.min(ball, Math.max(0, n - 1))); ball = +sel.value;
  }
  const active = () => S.filter(sl => sl.src && grid.contains(sl.el));
  const ready = sl => sl.url && sl.video.readyState >= 1 && Number.isFinite(sl.video.duration);
  // 共通の時間軸：インパクト（そろえる位置）からの秒。そろえる位置がない動画は先頭を0とする
  const base = sl => sl.align ?? 0;
  function range() {
    const A0 = active().filter(ready); if (!A0.length) return [0, 1];
    return [Math.max(...A0.map(sl => -base(sl))), Math.min(...A0.map(sl => len(sl) - base(sl)))];
  }
  function relNow() { const m = active().find(ready); return !m ? 0 : playing ? now(m) - base(m) : rel; }
  async function seekRel(r) {
    const [lo, hi] = range(); r = rel = Math.max(lo, Math.min(hi - 0.01, r));
    await Promise.all(active().filter(ready).map(sl => new Promise(res => {
      const t = Math.max(0, Math.min(sl.video.duration - 0.005, (base(sl) + r) * slowOf(sl) + SEEK_IN));
      if (Math.abs(sl.video.currentTime - t) < 0.001) return res();
      const f = () => { sl.video.removeEventListener('seeked', f); res(); }; sl.video.addEventListener('seeked', f); sl.video.currentTime = t; setTimeout(f, 1500);
    })));
    paintTime(); draw();
  }
  function paintTime() {
    const [lo, hi] = range(), r = relNow(), sk = $('.cmpSeek', root);
    sk.value = String(Math.round((r - lo) / Math.max(1e-3, hi - lo) * 1000));
    const al = active().every(sl => sl.align != null);
    $('.cmpTime', root).textContent = al ? $t("インパクト {$0}{$1}秒", r >= 0 ? '+' : '−', Math.abs(r).toFixed(2)) : $t("{$0}秒（そろえる位置が決まっていない動画があります）", r.toFixed(2));
  }
  function play() {
    const A0 = active().filter(ready); if (!A0.length) return;
    const r = relNow(); playing = true; $('[data-c=play]', root).textContent = $t('一時停止');
    A0.forEach(sl => { sl.video.playbackRate = rate * slowOf(sl); sl.video.currentTime = Math.max(0, base(sl) + r) * slowOf(sl); sl.video.play().catch(() => {}); });
    const loop = () => {
      if (!playing) return;
      const m = A0[0], rr = now(m) - base(m);
      // 2つ目以降は、ずれが大きくなったら合わせ直す
      for (const sl of A0.slice(1)) { const want = base(sl) + rr; if (Math.abs(now(sl) - want) > 0.06 && want < len(sl)) sl.video.currentTime = want * slowOf(sl); }
      const [, hi] = range();
      if (rr >= hi - 0.02 || A0.some(sl => sl.video.ended)) { pause(); return; }
      paintTime(); draw(); raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }
  function pause() { if (playing) rel = relNow(); playing = false; cancelAnimationFrame(raf); active().forEach(sl => sl.video.pause()); $('[data-c=play]', root).textContent = $t('再生'); paintTime(); draw(); }

  // ---- 描画（図形は動画の大きさに対する割合で持つので、画面の大きさが変わってもずれない）----
  function fitCanvas(sl) {
    const box = $('.cmpBox', sl.el), r = box.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const k = dpr * Math.min(3, sl.z.s); // ズーム中は細かく描く
    const w = Math.max(1, Math.round(r.width * k)), h = Math.max(1, Math.round(r.height * k));
    if (sl.cv.width !== w || sl.cv.height !== h) { sl.cv.width = w; sl.cv.height = h; }
  }
  function paintShapes(c, shapes, W, H, sc) {
    for (const s of shapes) {
      c.strokeStyle = s.col; c.fillStyle = s.col; c.lineWidth = 4 * sc; c.lineCap = 'round'; c.lineJoin = 'round';
      const P = p => [p[0] * W, p[1] * H];
      if (s.t === 'free') { c.beginPath(); s.pts.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); continue; }
      const [x0, y0] = P(s.a), [x1, y1] = P(s.b);
      if (s.t === 'circle') { c.beginPath(); c.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2 + 1, Math.abs(y1 - y0) / 2 + 1, 0, 0, 7); c.stroke(); continue; }
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      if (s.t === 'arrow') { const an = Math.atan2(y1 - y0, x1 - x0), L = 18 * sc; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - L * Math.cos(an - 0.45), y1 - L * Math.sin(an - 0.45)); c.lineTo(x1 - L * Math.cos(an + 0.45), y1 - L * Math.sin(an + 0.45)); c.closePath(); c.fill(); }
    }
  }
  function skelFrame(sl) {
    if (!skel || !sl.V || !sl.V.res) return null;
    return A.shownFrame(sl.V.res.drawFrames, now(sl), 0.0005, slowOf(sl) > 1 ? 0.002 : 0.05);
  }
  function draw() {
    for (const sl of active()) {
      fitCanvas(sl); const c = sl.cv.getContext('2d'), W = sl.cv.width, H = sl.cv.height, sc = W / 400 / sl.z.s; // 線の太さは画面上で一定
      c.clearRect(0, 0, W, H);
      const f = skelFrame(sl); if (f) drawSkel(c, f.lm, W, H, sc * 0.6, f.ball);
      paintShapes(c, sl.draft ? [...sl.shapes, sl.draft] : sl.shapes, W, H, sc);
    }
  }
  // ---- ズーム＆パン（倍率 s、ずらし量 x, y は枠の大きさに対する割合） ----
  let linkZ = false;
  const boxSize = sl => { const r = $('.cmpBox', sl.el).getBoundingClientRect(); return [r.width || 1, r.height || 1]; };
  function clampZ(z) { z.s = Math.max(1, Math.min(6, z.s)); z.x = Math.min(0, Math.max(1 - z.s, z.x)); z.y = Math.min(0, Math.max(1 - z.s, z.y)); return z; }
  function applyZ(sl) {
    const [bw, bh] = boxSize(sl), z = clampZ(sl.z);
    sl.zw.style.transform = `translate(${z.x * bw}px, ${z.y * bh}px) scale(${z.s})`;
    $('.cmpBox', sl.el).classList.toggle('zoomed', z.s > 1.001);
    $('.cmpZl', sl.el).textContent = z.s > 1.001 ? $t("{$0}倍", z.s.toFixed(1)) : '';
  }
  function setZ(sl, z, fromLink) {
    sl.z = clampZ({ ...z }); applyZ(sl);
    if (linkZ && !fromLink) active().forEach(o => { if (o !== sl) setZ(o, sl.z, true); });
    draw();
  }
  // 枠の中の点（割合 fx, fy）を中心に倍率を変える
  function zoomAt(sl, ns, fx, fy) { const z = sl.z, px = (fx - z.x) / z.s, py = (fy - z.y) / z.s; ns = Math.max(1, Math.min(6, ns)); setZ(sl, { s: ns, x: fx - px * ns, y: fy - py * ns }); }
  let zoomTarget = null; // ボタン操作の対象（最後に触った動画）
  function bindDraw(sl) {
    const box = $('.cmpBox', sl.el);
    const pos = e => { const r = sl.cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    const boxPt = e => { const r = box.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    const ptrs = new Map(); let g = null; // ジェスチャー（2本指／1本指でずらす）
    const startGesture = () => {
      const P = [...ptrs.values()], m = P.length > 1 ? [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2] : P[0];
      const [bw, bh] = boxSize(sl), d = P.length > 1 ? Math.hypot((P[0][0] - P[1][0]) * bw, (P[0][1] - P[1][1]) * bh) : 0;
      g = { n: P.length, m0: m, d0: d, z0: { ...sl.z } };
    };
    sl.cv.addEventListener('pointerdown', e => {
      if (!sl.url) return;
      zoomTarget = sl; ptrs.set(e.pointerId, boxPt(e)); sl.cv.setPointerCapture(e.pointerId);
      if (ptrs.size >= 2) { sl.draft = null; e.preventDefault(); startGesture(); draw(); return; } // 2本指：ズーム（描きかけは取り消す）
      if (tool === 'none') { if (sl.z.s > 1.001) { e.preventDefault(); startGesture(); } return; } // 1本指：ずらす
      e.preventDefault(); if (playing) pause();
      const p = pos(e); sl.draft = tool === 'free' ? { t: 'free', col: color, pts: [p] } : { t: tool, col: color, a: p, b: p }; draw();
    });
    sl.cv.addEventListener('pointermove', e => {
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, boxPt(e));
      if (g) {
        const P = [...ptrs.values()]; if (!P.length) return;
        const m = P.length > 1 ? [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2] : P[0];
        let ns = g.z0.s;
        if (g.n > 1 && P.length > 1) { const [bw, bh] = boxSize(sl), d = Math.hypot((P[0][0] - P[1][0]) * bw, (P[0][1] - P[1][1]) * bh); ns = g.z0.s * d / Math.max(10, g.d0); }
        ns = Math.max(1, Math.min(6, ns));
        const px = (g.m0[0] - g.z0.x) / g.z0.s, py = (g.m0[1] - g.z0.y) / g.z0.s; // 指の下にあった映像の点を、指の下に保つ
        setZ(sl, { s: ns, x: m[0] - px * ns, y: m[1] - py * ns }); return;
      }
      if (!sl.draft) return; const p = pos(e);
      if (sl.draft.t === 'free') sl.draft.pts.push(p); else sl.draft.b = p; draw();
    });
    const end = e => {
      ptrs.delete(e.pointerId);
      if (g) { if (ptrs.size) startGesture(); else g = null; return; }
      if (!sl.draft) return; const d = sl.draft; sl.draft = null;
      const big = d.t === 'free' ? d.pts.length > 2 : Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) > 0.01;
      if (big) sl.shapes.push(d); draw();
    };
    sl.cv.addEventListener('pointerup', end); sl.cv.addEventListener('pointercancel', end);
    // パソコン：Ctrl＋ホイール（トラックパッドのピンチ）でズーム
    sl.cv.addEventListener('wheel', e => { if (!e.ctrlKey || !sl.url) return; e.preventDefault(); zoomTarget = sl; const [fx, fy] = boxPt(e); zoomAt(sl, sl.z.s * Math.exp(-e.deltaY / 200), fx, fy); }, { passive: false });
    // ダブルタップ（ダブルクリック）で元の大きさ
    sl.cv.addEventListener('dblclick', () => { if (tool === 'none') setZ(sl, { s: 1, x: 0, y: 0 }); });
  }
  let lastDrawn = null;
  S.forEach(sl => {
    bindDraw(sl);
    sl.cv.addEventListener('pointerdown', () => { lastDrawn = sl; }, true);
    sl.video.addEventListener('loadedmetadata', () => {
      const box = $('.cmpBox', sl.el); box.style.aspectRatio = `${sl.video.videoWidth} / ${sl.video.videoHeight}`;
      if (sl.src && sl.V) sl.align = alignFor(sl, ball);
      applyZ(sl); seekRel(0);
    });
    $('input[type=file]', sl.el).addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      if (sl.fileUrl) URL.revokeObjectURL(sl.fileUrl);
      sl.fileUrl = URL.createObjectURL(f); sl.fileName = f.name; sl.fileAlign = null; sl.fileSlow = 1; $('.cmpSlow', sl.el).value = '1'; setSrc(sl, 'file');
      msg(preset === 'one' ? $t('動画を読み込みました。') : $t('前回の動画を読み込みました。インパクトの瞬間で一時停止し、「今の位置をインパクトにする」を押してください。'));
    });
    // 速さを直しても、そろえる位置は同じコマのまま
    $('.cmpSlow', sl.el).addEventListener('change', e => {
      pause(); const was = sl.fileSlow || 1; sl.fileSlow = +e.target.value; if (sl.fileAlign != null) sl.fileAlign *= was / sl.fileSlow;
      if (sl.src === 'file') { sl.align = sl.fileAlign ?? null; if (sl.url) seekRel(0); }
    });
    $('.cmpSet', sl.el).addEventListener('click', () => {
      if (!ready(sl)) return; pause();
      sl.align = Math.max(0, now(sl) - SEEK_IN / slowOf(sl)); if (sl.src === 'file') sl.fileAlign = sl.align;
      msg($t("{$0} のそろえる位置を {$1}秒 にしました。", sl.name, sl.align.toFixed(2))); seekRel(0);
    });
  });
  // 動画が見える大きさが変わったら描き直す
  if (window.ResizeObserver) new ResizeObserver(() => { active().forEach(applyZ); draw(); }).observe(grid);

  // ---- 操作 ----
  $('.cmpPreset', root).addEventListener('change', e => { pause(); preset = e.target.value; linkZ = preset === 'pf' || preset === 'ps'; $('.cmpLinkZ', root).checked = linkZ; applyPreset(); });
  $('.cmpLinkZ', root).addEventListener('change', e => { linkZ = e.target.checked; const T = zoomTarget || active()[0]; if (linkZ && T) setZ(T, T.z); });
  $('.cmpLayout', root).addEventListener('change', e => { layout = e.target.value; applyPreset(); });
  $('.cmpBall', root).addEventListener('change', e => { pause(); ball = +e.target.value; active().forEach(sl => { if (sl.V) sl.align = alignFor(sl, ball); }); seekRel(0); });
  $('.cmpSeek', root).addEventListener('input', e => { if (playing) pause(); const [lo, hi] = range(); seekRel(lo + (hi - lo) * (+e.target.value / 1000)); });
  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
    if (b.dataset.t) { tool = b.dataset.t; root.querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === b)); root.classList.toggle('drawing', tool !== 'none'); return; }
    if (b.dataset.col) { color = b.dataset.col; root.querySelectorAll('[data-col]').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
    const c = b.dataset.c; if (!c) return;
    if (c === 'play') { playing ? pause() : play(); }
    if (c === 'back') { pause(); seekRel(relNow() - step()); }
    if (c === 'fwd') { pause(); seekRel(relNow() + step()); }
    if (c === 'toImp') { pause(); seekRel(0); }
    if (c === 'rate') { rate = { 0.25: 0.5, 0.5: 1, 1: 0.25 }[rate]; b.textContent = $t("速度 {$0}×", rate); active().forEach(sl => { sl.video.playbackRate = rate * slowOf(sl); }); }
    if (c === 'skel') { skel = !skel; b.setAttribute('aria-pressed', skel); b.textContent = skel ? $t('骨格 表示中') : $t('骨格 非表示'); draw(); }
    if (c === 'undo') { const sl = (lastDrawn && lastDrawn.shapes.length ? lastDrawn : active().slice().reverse().find(x => x.shapes.length)); if (sl) { sl.shapes.pop(); draw(); } }
    if (c === 'clear') { active().forEach(sl => { sl.shapes = []; }); draw(); }
    if (c === 'zin' || c === 'zout') { const T = zoomTarget && active().includes(zoomTarget) ? zoomTarget : active()[0]; if (T) zoomAt(T, T.z.s * (c === 'zin' ? 1.4 : 1 / 1.4), 0.5, 0.5); }
    if (c === 'zreset') active().forEach(sl => setZ(sl, { s: 1, x: 0, y: 0 }, true));
    if (c === 'png') await savePng();
  });

  // ---- 画像として保存（並べた動画の今のコマ＋骨格＋描いた線） ----
  async function savePng() {
    pause();
    const A0 = active().filter(ready); if (!A0.length) { msg($t('動画がありません。')); return; }
    const Hh = 1080, lab = 56, imgs = A0.map(sl => { const w = Math.round(Hh * sl.video.videoWidth / sl.video.videoHeight); return { sl, w }; });
    const tb = layout === 'tb' && A0.length > 1;
    const W = tb ? Math.max(...imgs.map(x => x.w)) : imgs.reduce((a, x) => a + x.w, 0) + (imgs.length - 1) * 12;
    const H = tb ? (Hh + lab) * imgs.length + (imgs.length - 1) * 12 : Hh + lab;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    c.fillStyle = '#0f1e33'; c.fillRect(0, 0, W, H);
    let x = 0, y = 0;
    for (const { sl, w } of imgs) {
      // 画面で見ているとおり（ズーム・パンした範囲）を切り出す：いったん拡大した大きさで描いてから縮める
      const z = sl.z, k = z.s, ow = Math.round(w * k), oh = Math.round(Hh * k), off = document.createElement('canvas'); off.width = ow; off.height = oh;
      const oc = off.getContext('2d'); oc.drawImage(sl.video, 0, 0, ow, oh);
      const f = skelFrame(sl), sc = w / 400;
      if (f) drawSkel(oc, f.lm, ow, oh, sc * 0.6, f.ball); paintShapes(oc, sl.shapes, ow, oh, sc);
      c.drawImage(off, -z.x * ow, -z.y * oh, w, Hh, x, y + lab, w, Hh);
      const r = now(sl) - base(sl);
      c.fillStyle = '#fff'; c.font = 'bold 30px sans-serif';
      c.fillText(`${sl.name}${k > 1.001 ? $t("（{$0}倍）", k.toFixed(1)) : ''}　${sl.align != null ? $t("インパクト {$0}{$1}秒", r >= 0 ? '+' : '−', Math.abs(r).toFixed(2)) : $t("{$0}秒", now(sl).toFixed(2))}`, x + 16, y + 40, w - 24);
      if (tb) y += Hh + lab + 12; else x += w + 12;
    }
    const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    if (!blob) { msg($t('画像を作れませんでした。')); return; }
    await save(`${A.SHOTS[st.shot].slug}-compare-${today()}.png`, blob);
    msg($t('画像を保存しました（保存先は端末の設定によります）。'));
  }

  return {
    // タブを開いたとき：今回の動画・解析結果を取り込み直す（同じ動画なら、描いた線・ズーム・位置はそのまま）
    open() { applyPreset(); },
    close() { pause(); },
  };
}
