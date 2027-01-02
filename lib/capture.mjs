// 撮影モード：人物サイズのガイド付きカメラと、2台同時撮影（親機・子機）
// 2台の接続は PeerJS（WebRTC）。6桁のコードでペアリングし、時刻を合わせて同時に録画、子機の動画を親機へ送る。
import { $t, joinS } from './i18n.mjs?v=4fb2e0c9';
import * as M from './motion.mjs?v=4fb2e0c9';
const PFX = 'zation-swing-v1-';
const KEY = 'fh-capture';

export function initCapture(ctx) {
  const { $, esc, st, VN, detect, loadInto } = ctx;
  const S = Object.assign({ code: '', joinCode: '' }, load());
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  const el = document.createElement('div');
  el.id = 'cap'; el.className = 'cap hide'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', $t('撮影'));
  el.innerHTML = `
  <div class="capTop"><b class="capTitle">${$t("撮影")}</b><button class="capX">${$t("閉じる")}</button></div>
  <div class="capRole" role="group" aria-label="${$t("撮影のしかた")}">
    <button data-r="single" aria-pressed="true">${$t("1台で撮影")}</button><button data-r="parent" aria-pressed="false">${$t("2台：親機")}</button><button data-r="child" aria-pressed="false">${$t("2台：子機")}</button>
  </div>
  <div class="capPair"></div>
  <div class="capStage"><video playsinline muted autoplay></video><canvas></canvas><div class="capShake"></div><div class="capBadge"></div></div>
  <div class="capAngle hide" aria-live="polite"></div>
  <div class="capInfo"></div>
  <div class="capCtl"><button class="pri capRec" disabled>${$t("録画開始")}</button></div>
  <div class="capMsg" aria-live="polite"></div>`;
  document.body.append(el);
  const q = s => el.querySelector(s);
  const video = q('video'), cv = q('canvas'), cx = cv.getContext('2d');

  let view = 'front', role = 'single', stream = null, rec = null, chunks = [], recT0 = 0, recDur = NaN, recording = false;
  let peer = null, conn = null, offset = 0, synced = false, wake = null, guideTimer = 0, closed = true;
  let rx = null; // 親機：子機から受信中のファイル
  let childView = 'side', parentBlob = null, parentT0 = 0, childFile = null;

  const msg = t => { q('.capMsg').textContent = t; };

  // ---------- 2台の角度（体の向きから推定） ----------
  // 姿勢推定の3次元の関節（体の中心が原点、各カメラから見た向き）で、肩と腰の左右方向が水平面でどちらを向いているかを求める。
  // 同じ瞬間に2台が見た体の向きの差＝2台のカメラの向きの差。左右の取り違えに強いよう、0〜90°に折り返して「直角にどれだけ近いか」を見る。
  const yawOf = lm => {
    const w = lm && lm.world; if (!w) return null;
    const vx = (w[11][0] - w[12][0]) + (w[23][0] - w[24][0]), vz = (w[11][2] - w[12][2]) + (w[23][2] - w[24][2]);
    if (Math.hypot(vx, vz) < 0.2) return null;
    return Math.atan2(vz, vx) * 180 / Math.PI;
  };
  let myYaw = [], angDiffs = [], angleNow = NaN, angleAtRec = NaN;
  function resetAngle() { myYaw = []; angDiffs = []; angleNow = NaN; showAngle(NaN); }
  function angleLevel(a) { return a >= 70 ? 'ok' : a >= 55 ? 'mid' : 'ng'; }
  function showAngle(a, n) {
    const e = q('.capAngle'); if (!e) return;
    if (!Number.isFinite(a)) { e.className = 'capAngle' + (role === 'single' ? ' hide' : ''); e.textContent = role === 'single' ? '' : $t('2台の角度：測定中…（選手が構えて、2台とも全身が映ると表示されます）'); return; }
    const lv = angleLevel(a), cv = (role === "child" ? VN[view] : VN[childView]) || $t("横");
    e.className = 'capAngle ' + lv;
    e.textContent = joinS($t("2台の角度（推定）約{$0}°：", Math.round(a)), (lv === 'ok' ? $t('ほぼ直角で、ちょうど良い位置です。')
      : lv === 'mid' ? $t("直角より少し小さめです。子機をもう少し選手の{$0}へ回り込ませてください。", cv)
      : $t("子機の向きが親機に近すぎます。子機を、親機とほぼ直角になる選手の{$0}へ移動してください。", cv)));
  }
  function onPeerYaw(ts, yaw) {
    let best = null;
    for (const m of myYaw) if (!best || Math.abs(m.ts - ts) < Math.abs(best.ts - ts)) best = m;
    if (!best || Math.abs(best.ts - ts) > 300) return;
    let d = Math.abs(((best.yaw - yaw) % 360 + 540) % 360 - 180); // 0..180
    d = Math.min(d, 180 - d); // 0..90
    angDiffs.push(d); if (angDiffs.length > 15) angDiffs.shift();
    if (angDiffs.length < 5) return;
    const sd = angDiffs.slice().sort((a, b) => a - b); angleNow = sd[sd.length >> 1];
    showAngle(angleNow);
    try { conn && conn.open && conn.send({ t: 'angle', deg: angleNow }); } catch (e) {}
  }
  const peerCfg = () => {
    const o = { debug: 1, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] } };
    let custom = ''; try { custom = localStorage.getItem('fh-peer') || ''; } catch (e) {}
    if (custom) { try { const u = new URL(custom); o.host = u.hostname; o.secure = u.protocol === 'https:'; o.port = +u.port || (o.secure ? 443 : 80); o.path = u.pathname || '/'; } catch (e) {} }
    return o;
  };
  const newCode = () => String(Math.floor(100000 + Math.random() * 900000));
  const fmtCode = c => c ? c.slice(0, 3) + ' ' + c.slice(3) : '';
  const loadPeerLib = () => window.Peer ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = './lib/peerjs.min.js'; s.onload = res; s.onerror = rej; document.head.append(s); });

  // ---------- カメラ ----------
  let camNo = 0; // 許可を待つ間に閉じたら、あとから届いたカメラを止める（つけっぱなしになるため）
  async function startCamera() {
    stopCamera(); const no = ++camNo; let s;
    const v = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } };
    try { s = await navigator.mediaDevices.getUserMedia({ video: v, audio: true }); }
    catch (e) { if (no !== camNo) return; s = await navigator.mediaDevices.getUserMedia({ video: v, audio: false }); }
    if (closed || no !== camNo) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s;
    video.srcObject = stream; await video.play().catch(() => {});
    const tr = stream.getVideoTracks()[0], set = tr.getSettings ? tr.getSettings() : {};
    let caps = {}; try { caps = tr.getCapabilities ? tr.getCapabilities() : {}; } catch (e) {}
    const exp = caps.exposureTime && (caps.exposureMode || []).includes('manual');
    // exposureTime は 100マイクロ秒単位：1/1000秒 = 10
    const opts = [[250, 40], [500, 20], [1000, 10], [2000, 5]].filter(([, u]) => !exp || (u >= caps.exposureTime.min && u <= caps.exposureTime.max));
    q('.capInfo').innerHTML = `<span>${$t("{$0}×{$1}・{$2}コマ/秒", set.width || '?', set.height || '?', Math.round(set.frameRate || 0) || '?')}</span>
      ${exp ? `<label>${$t("シャッター")} <select class="capShut"><option value="">${$t("自動")}</option>${opts.map(([d, u]) => `<option value="${u}">${$t("1/{$0}秒", d)}</option>`).join('')}</select></label>`
        : '<span class="muted">' + $t('この端末ではシャッタースピードを変更できません（iPhone・iPadのブラウザは非対応）。明るい場所で撮るとブレが減ります。') + '</span>'}`;
    q('.capShut')?.addEventListener('change', async e => {
      const u = +e.target.value;
      try { await tr.applyConstraints({ advanced: [u ? { exposureMode: 'manual', exposureTime: u } : { exposureMode: 'continuous' }] }); msg(u ? $t("シャッタースピードを1/{$0}秒にしました。暗い場合は明るい場所で。", 10000 / u) : $t('シャッタースピードを自動にしました。')); }
      catch (x) { msg($t('シャッタースピードを変更できませんでした。')); }
    });
    lockScreen();
    guideLoop();
    updateButtons();
  }
  // 画面が消えないようにする。ほかのアプリから戻ったときは取り直す（一度離れると外れるため）
  async function lockScreen() { if (closed || !stream || document.hidden) return; try { wake = await navigator.wakeLock?.request('screen'); } catch (e) {} }
  document.addEventListener('visibilitychange', lockScreen);
  function stopCamera() {
    camNo++; clearTimeout(guideTimer);
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null; video.srcObject = null;
    try { wake && wake.release(); } catch (e) {} wake = null;
  }

  // ---------- 揺れメーター（手持ち撮影の確認） ----------
  const sc2 = document.createElement('canvas'), sx2 = sc2.getContext('2d', { willReadFrequently: true });
  let pGray = null, pT = 0, ema = 0;
  function shakeTick(lm, W, H) {
    const w = 160, h = Math.round(160 * H / W);
    if (sc2.width !== w || sc2.height !== h) { sc2.width = w; sc2.height = h; pGray = null; }
    sx2.drawImage(video, 0, 0, w, h);
    const g = M.toGray(sx2.getImageData(0, 0, w, h).data, w, h), now = performance.now();
    if (pGray && now - pT < 1000) {
      const sh = M.estimateShift(pGray, g, w, h, M.personMask(lm, w, h), 10);
      const per = Math.hypot(sh.dx, sh.dy) / w / Math.max(1, (now - pT) / 33.3); // 1/30秒あたりの移動量（画面幅比）
      ema = ema * 0.6 + per * 0.4;
      const lv = M.shakeLevel(ema), e = q('.capShake');
      e.textContent = $t("揺れ：{$0}{$1}", M.SHAKE_LABEL[lv], lv === 'large' ? $t('　両手でしっかり持つか、固定してください') : lv === 'mid' ? $t('　脇をしめて構えてください') : '');
      e.className = 'capShake ' + (lv === 'none' || lv === 'small' ? 'ok' : lv === 'mid' ? 'mid' : 'ng');
    }
    pGray = g; pT = now;
  }

  // ---------- 人物サイズのガイド（画面の高さの約5割。トスやフォロースルーがはみ出さないよう頭の上に余白をとる） ----------
  async function guideLoop() {
    if (closed || !stream) return;
    const W = video.videoWidth, H = video.videoHeight;
    if (W && H) {
      if (cv.width !== W) { cv.width = W; cv.height = H; }
      cx.clearRect(0, 0, W, H);
      // 目安の線：頭（35%）と足元（85%）＝人物の高さ約5割。上の35%はトス・ラケットの余白
      cx.setLineDash([12, 10]); cx.lineWidth = Math.max(2, H / 300); cx.strokeStyle = 'rgba(255,255,255,.7)';
      for (const f of [0.35, 0.85]) { cx.beginPath(); cx.moveTo(0, H * f); cx.lineTo(W, H * f); cx.stroke(); }
      cx.setLineDash([]); cx.fillStyle = 'rgba(255,255,255,.75)'; cx.font = `${Math.round(H / 40)}px sans-serif`;
      cx.fillText($t('頭'), W * 0.02, H * 0.35 - H / 90); cx.fillText($t('足元'), W * 0.02, H * 0.85 - H / 90); cx.fillText($t('トス・ラケットの余白'), W * 0.02, H * 0.06);
      cx.setLineDash([]);
      let lm = null; try { lm = await detect(video); } catch (e) {}
      shakeTick(lm, W, H);
      if (role !== 'single' && !recording) {
        const yw = yawOf(lm), now = performance.now();
        if (yw != null && role === 'parent') { myYaw.push({ ts: now, yaw: yw }); if (myYaw.length > 40) myYaw.shift(); }
        if (yw != null && role === 'child' && synced && conn && conn.open) try { conn.send({ t: 'yaw', ts: now + offset, yaw: yw }); } catch (e) {}
      }
      const badge = q('.capBadge');
      if (lm) {
        const y = i => lm[i][1] * H, x = i => lm[i][0] * W;
        const shY = (y(11) + y(12)) / 2, top = y(0) - (shY - y(0)) * 0.9, bot = Math.max(y(27), y(28)) + H * 0.02;
        const xs = [0, 11, 12, 15, 16, 23, 24, 27, 28].map(x), l = Math.min(...xs) - W * 0.03, r = Math.max(...xs) + W * 0.03;
        const ratio = (bot - top) / H, feet = Math.min(lm[27][2], lm[28][2]) > 0.5 && bot < H * 0.995 && top > 0;
        const room = top >= H * 0.15; // 頭の上の余白
        const ok = feet && ratio >= 0.42 && ratio <= 0.6 && room;
        cx.lineWidth = Math.max(3, H / 200); cx.strokeStyle = ok ? '#3ddc84' : '#ff9a3c'; cx.strokeRect(l, top, r - l, bot - top);
        badge.className = 'capBadge ' + (ok ? 'ok' : 'ng');
        badge.textContent = !feet ? $t('全身（頭から足先まで）が入るようにしてください') : ratio < 0.42 ? $t("人物 {$0}%：もう少し近づいてください（目安5割）", Math.round(ratio * 100)) : ratio > 0.6 ? $t("人物 {$0}%：もう少し離れてください（目安5割）", Math.round(ratio * 100)) : !room ? $t("人物 {$0}%：頭の上の余白が足りません。カメラを少し上に向けてください", Math.round(ratio * 100)) : $t("人物 {$0}%：ちょうど良い大きさです", Math.round(ratio * 100));
      } else { q('.capBadge').className = 'capBadge ng'; q('.capBadge').textContent = $t('人物が見つかりません'); }
    }
    guideTimer = setTimeout(guideLoop, recording ? 600 : 220);
  }

  // ---------- 録画 ----------
  const pickMime = () => ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
  function startRec() {
    if (!stream || recording) return;
    const mime = pickMime();
    rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 12e6 } : undefined); chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstart = () => { recT0 = performance.now(); recording = true; sure = false; updateButtons(); };
    // 区切らずに録画する（区切ると Safari の MP4 が「長さ不明・コマ移動できない」形式になり、解析が進まないことがあるため）
    rec.start();
  }
  function stopRec() {
    return new Promise(res => {
      if (!rec || rec.state === 'inactive') return res(null);
      rec.onstop = () => { recording = false; recDur = (performance.now() - recT0) / 1000; updateButtons(); res(new Blob(chunks, { type: rec.mimeType || 'video/mp4' })); };
      rec.stop();
    });
  }
  const extOf = b => /mp4/.test(b.type) ? 'mp4' : 'webm';
  const stamp = () => { const d = new Date(); return `${d.getHours()}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`; };

  q('.capRec').addEventListener('click', async () => {
    if (role === 'child') return;
    if (!recording) {
      if (role === 'parent') {
        if (!synced) { msg($t('子機がまだつながっていません。')); return; }
        const at = performance.now() + 1200;
        conn.send({ t: 'start', at }); angleAtRec = angleNow;
        msg($t('2台同時に録画を開始します…'));
        setTimeout(startRec, at - performance.now());
      } else startRec();
      return;
    }
    const linked = !!(conn && conn.open); if (role === 'parent' && linked) conn.send({ t: 'stop' });
    const blob = await stopRec();
    if (!blob) return;
    if (role === 'parent') {
      parentBlob = blob; parentT0 = recT0;
      loadInto(view, blob, `${VN[view]}_${stamp()}.${extOf(blob)}`, { syncT0: 0, syncId: parentT0, angle: angleAtRec, dur: recDur });
      msg(linked ? $t('親機の録画を読み込みました。子機の動画を受信中です…') : $t('親機の録画を読み込みました。子機との接続が切れているため、子機の動画は届きません。'));
    } else {
      loadInto(view, blob, `${VN[view]}_${stamp()}.${extOf(blob)}`, { dur: recDur });
      close();
    }
  });
  function updateButtons() {
    const b = q('.capRec');
    b.disabled = !stream || role === 'child' || (role === 'parent' && !synced && !recording);
    b.textContent = recording ? $t('録画停止') : role === 'parent' ? $t('2台同時に録画開始') : $t('録画開始');
    b.classList.toggle('recording', recording);
    b.classList.toggle('hide', role === 'child');
  }

  // ---------- 2台接続 ----------
  function closePeer() { try { conn && conn.close(); } catch (e) {} try { peer && peer.destroy(); } catch (e) {} peer = conn = null; synced = false; rx = null; }
  async function setRole(r) {
    role = r; closePeer(); resetAngle();
    el.querySelectorAll('.capRole button').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === r));
    const pair = q('.capPair');
    if (r === 'single') { pair.innerHTML = `<p>${$t("この端末だけで「{$0}」を撮影します。", esc(VN[view]))}</p>`; }
    if (r === 'parent') {
      childView = view === 'front' ? 'side' : 'front';
      if (!S.code) { S.code = newCode(); save(); }
      pair.innerHTML = `<p>${$t("この端末で「{$0}」、もう1台（子機）で「{$1}」を撮影します。子機で「2台：子機」を選び、このコードを入力してください。", esc(VN[view]), esc(VN[childView]))}</p><ul class="capTips"><li>${$t("1回の撮影で「{$0}」と「{$1}」の両方がそろいます。{$2}の撮影を別に行う必要はありません。", esc(VN[view]), esc(VN[childView]), esc(VN[childView]))}</li><li>${$t("{$0}打球やラケットが当たらない距離をとってください。", childView === 'side' ? $t("子機は、親機とほぼ直角になる真横に置いてください（斜めだと{$0}の判定がずれます）。", esc(VN[childView])) : $t("子機は「{$0}」の位置（撮影ガイドの図）に、親機とほぼ直角になるように置いてください。", esc(VN[childView])))}</li><li>${$t("子機は手持ちでも撮れます。脇を締め、コートの線や地面が多く映るように構えてください。")}</li><li>${$t("3Dも見る場合は、選手の足元にラケットを1本、地面に平らに置き（2台のどちらからも斜めに見える向き）、録画開始から2秒ほど映してから拾ってください。")}</li></ul><div class="capCode">${fmtCode(S.code)}</div><p class="capSt">${$t("接続を待っています…（最初の接続にはインターネットが必要です）")}</p><button class="capNew">${$t("コードを変える")}</button>`;
      pair.querySelector('.capNew').onclick = () => { S.code = newCode(); save(); setRole('parent'); };
      await openParent();
    }
    if (r === 'child') {
      pair.innerHTML = `<p>${$t("親機に表示されている6桁のコードを入力してください。")}</p><div class="addrow"><input class="capIn" inputmode="numeric" maxlength="7" placeholder="000 000" value="${esc(fmtCode(S.joinCode))}" aria-label="${$t("親機のコード")}"><button class="pri capJoin">${$t("接続")}</button></div><p class="capSt"></p>`;
      pair.querySelector('.capJoin').onclick = () => { const c = pair.querySelector('.capIn').value.replace(/\D/g, ''); if (c.length !== 6) { msg($t('6桁のコードを入力してください。')); return; } S.joinCode = c; save(); openChild(c); };
    }
    updateButtons();
  }
  const pst = t => { const e = q('.capPair .capSt'); if (e) e.textContent = t; };

  async function openParent() {
    try { await loadPeerLib(); } catch (e) { pst($t('接続用のライブラリを読み込めませんでした。')); return; }
    const p = peer = new window.Peer(PFX + S.code, peerCfg());
    p.on('error', e => { if (e.type === 'unavailable-id') { S.code = newCode(); save(); setRole('parent'); } else pst($t('接続エラー：{$0}', e.type || e.message)); });
    p.on('connection', c => {
      if (conn) try { conn.close(); } catch (e) {}
      conn = c;
      c.on('open', () => { c.send({ t: 'hello', view: childView, label: VN[childView], shot: st.shot }); pst($t('子機と接続しました。時刻を合わせています…')); });
      c.on('data', onParentData);
      c.on('close', () => { if (c !== conn) return; if (rx) { rx = null; msg($t('子機の動画の受信が途中で切れました。動画は子機の画面に残っています。')); } synced = false; pst($t('子機との接続が切れました。')); updateButtons(); });
    });
  }
  function onParentData(d) {
    if (d.t === 'ping') conn.send({ t: 'pong', c: d.c, s: performance.now() });
    if (d.t === 'synced') { synced = true; pst($t("子機と接続・時刻合わせ済み（通信の往復 {$0}ms）。2台とも人物のガイドが緑になったら録画を開始してください。", Math.round(d.rtt))); updateButtons(); }
    if (d.t === 'guide') { /* 子機のガイド状態（将来の表示用） */ }
    if (d.t === 'yaw') onPeerYaw(d.ts, d.yaw);
    if (d.t === 'file') { rx = { meta: d, parts: [], got: 0 }; msg($t("子機の動画を受信中… 0%")); }
    if (d.t === 'chunk' && rx) { rx.parts.push(d.d); rx.got += d.d.byteLength; msg($t("子機の動画を受信中… {$0}%", Math.round(rx.got / rx.meta.size * 100))); }
    if (d.t === 'end' && rx) {
      const blob = new Blob(rx.parts, { type: rx.meta.mime }), m = rx.meta; rx = null;
      const syncT0 = (m.startP - parentT0) / 1000; // 子機の動画の0秒が、親機の動画の何秒にあたるか
      loadInto(childView, blob, `${VN[childView]}_${stamp()}.${extOf(blob)}`, { syncT0, syncId: parentT0, angle: angleAtRec, dur: m.dur });
      msg($t("子機の動画を受信しました（開始時刻の差 {$0}秒を補正済み）。「{$1}」と「{$2}」の両方がそろったので、{$3}の撮影を別に行う必要はありません。それぞれのタブで解析してください。", syncT0.toFixed(2), VN[view], VN[childView], VN[childView]));
      conn.send({ t: 'received' });
      closeT = setTimeout(close, 3500);
    }
  }

  async function openChild(code) {
    closePeer();
    try { await loadPeerLib(); } catch (e) { pst($t('接続用のライブラリを読み込めませんでした。')); return; }
    pst($t('接続しています…'));
    const p = peer = new window.Peer(peerCfg());
    p.on('error', e => pst(e.type === 'peer-unavailable' ? $t('コードが見つかりません。親機の画面のコードを確認してください。') : $t('接続エラー：{$0}', e.type || e.message)));
    p.on('open', () => {
      const c = conn = p.connect(PFX + code, { reliable: true });
      c.on('open', () => syncClock());
      c.on('data', onChildData);
      c.on('close', async () => {
        if (closed || c !== conn) return;
        pst($t('親機との接続が切れました。'));
        // 録画中に切れたら、そこまでの動画をこの端末に残す
        if (recording) { const blob = await stopRec(); if (blob) { keepHere(blob); msg(LOST); } }
      });
    });
  }
  async function syncClock() {
    const samples = [];
    const once = () => new Promise(res => {
      const c0 = performance.now();
      const h = d => { if (d.t === 'pong' && d.c === c0) { conn.off('data', h); const r = performance.now(); samples.push({ rtt: r - c0, off: d.s - (c0 + r) / 2 }); res(); } };
      conn.on('data', h); conn.send({ t: 'ping', c: c0 }); setTimeout(res, 1000);
    });
    for (let i = 0; i < 15; i++) { await once(); await new Promise(r => setTimeout(r, 60)); }
    if (!samples.length) { pst($t('時刻合わせに失敗しました。もう一度接続してください。')); return; }
    samples.sort((a, b) => a.rtt - b.rtt);
    offset = samples[0].off; // 親機の時計 − 子機の時計
    synced = true;
    conn.send({ t: 'synced', rtt: samples[0].rtt });
    pst($t("親機と接続・時刻合わせ済み（往復 {$0}ms）。録画は親機の操作で始まります。", Math.round(samples[0].rtt)));
  }
  async function onChildData(d) {
    if (d.t === 'hello') { view = d.view; q('.capTitle').textContent = $t("撮影（子機：{$0}）", d.label); msg($t("この端末は「{$0}」を撮影します。三脚に固定し、人物のガイドが緑になる位置に置いてください。", d.label)); }
    if (d.t === 'start') { const at = d.at - offset; setTimeout(startRec, Math.max(0, at - performance.now())); msg($t('録画中（親機の操作で止まります）')); }
    if (d.t === 'stop') {
      const blob = await stopRec(); if (!blob) return;
      childFile = blob;
      await sendFile(blob, recT0 + offset);
    }
    if (d.t === 'angle') { angleNow = d.deg; showAngle(d.deg); }
    if (d.t === 'received') msg($t('親機への送信が完了しました。この端末の動画は残っているので、ここで解析することもできます。'));
  }
  const LOST = $t('親機との接続が切れたため、動画を送れませんでした。動画はこの端末に残しています。「閉じる」を押すと、ここで解析できます。');
  const keepHere = blob => loadInto(view, blob, `${VN[view]}_${stamp()}.${extOf(blob)}`, { dur: recDur });
  async function sendFile(blob, startP) {
    keepHere(blob); // 送る前に、この端末にも残す（途中で切れても動画を失わないように）
    msg($t('親機へ動画を送信中… 0%'));
    conn.send({ t: 'file', size: blob.size, mime: blob.type, startP, dur: recDur });
    const CH = 256 * 1024, buf = await blob.arrayBuffer();
    for (let o = 0; o < buf.byteLength; o += CH) {
      if (!conn || !conn.open) { msg(LOST); return; }
      while (conn && conn.open && conn.dataChannel && conn.dataChannel.bufferedAmount > 4 * 1024 * 1024) await new Promise(r => setTimeout(r, 40));
      if (!conn || !conn.open) continue;
      conn.send({ t: 'chunk', d: buf.slice(o, o + CH) });
      if ((o / CH) % 8 === 0) msg($t("親機へ動画を送信中… {$0}%", Math.round(o / buf.byteLength * 100)));
    }
    if (!conn || !conn.open) { msg(LOST); return; }
    conn.send({ t: 'end' });
    msg($t('親機へ送信しました。受信の確認を待っています…'));
  }

  // ---------- 開く・閉じる ----------
  let closeT = 0, sure = false;
  function close() {
    closed = true; clearTimeout(closeT); if (recording) stopRec(); stopCamera(); closePeer();
    el.classList.add('hide'); document.body.style.overflow = '';
  }
  // 録画中に「閉じる」を押したら、1回目は知らせるだけ（録画が消えるため）
  q('.capX').addEventListener('click', () => { if (recording && !sure) { sure = true; msg($t('録画中です。残すときは「録画停止」を押してください。もう一度「閉じる」を押すと、この録画は消えます。')); return; } close(); });
  el.querySelectorAll('.capRole button').forEach(b => b.addEventListener('click', () => { if (recording) { msg($t('録画中は切り替えられません。先に録画を止めてください。')); return; } setRole(b.dataset.r); }));

  return {
    supported: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder),
    async open(v) {
      clearTimeout(closeT); view = v; closed = false; el.classList.remove('hide'); document.body.style.overflow = 'hidden';
      q('.capTitle').textContent = $t("撮影（{$0}）", VN[v]); msg('');
      try { await startCamera(); } catch (e) { msg($t('カメラを使えませんでした：{$0}。ブラウザの設定でカメラを許可してください。', e && e.message || e)); }
      if (closed) return;
      setRole(role === 'child' ? 'single' : role);
    },
    close,
  };
}
