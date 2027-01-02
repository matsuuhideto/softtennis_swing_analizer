// ラケットを測る：写真から全長・面の幅・面の長さを求める
// 方法1（ボール）：ラケットを地面に置き、先端側とグリップ側にボールを1個ずつ置いて真上から撮影。ボールの直径（66mm）を物差しにする。
//   2個のボールで場所ごとの縮尺を求め、斜めに撮ったことによる縮尺の違いも補正する。
// 方法2（身長）：選手がラケットを体の横に立てて持ち、正面から全身を撮影。登録した身長を物差しにする。
import { $t } from './i18n.mjs?v=02d65468';
import { RACKET_DB, RACKET_DB_VERSION, searchRackets } from './racket-db.mjs?v=02d65468';
const BALL_MM = 66;
const KEY = 'fh-racket';
export const PTS = [$t('フレームの先端'), $t('面の左端'), $t('面の右端'), $t('面の根元（スロート側）'), $t('グリップエンド')];

export function loadRacket() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
function saveRacket(r) { try { localStorage.setItem(KEY, JSON.stringify(r)); } catch (e) {} }

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

// ボール2個の縮尺（mm/画素）から、場所ごとの縮尺を直線で補間
export function measureByBalls(t) {
  const [a1, a2, b1, b2, tip, fl, fr, th, ge] = t;
  const A = mid(a1, a2), B = mid(b1, b2), sA = BALL_MM / dist(a1, a2), sB = BALL_MM / dist(b1, b2);
  const ab = [B[0] - A[0], B[1] - A[1]], L2 = ab[0] ** 2 + ab[1] ** 2 || 1;
  const s = p => { const u = ((p[0] - A[0]) * ab[0] + (p[1] - A[1]) * ab[1]) / L2; return sA + (sB - sA) * Math.max(-0.3, Math.min(1.3, u)); };
  const len = (p, q) => dist(p, q) * (s(p) + 4 * s(mid(p, q)) + s(q)) / 6; // シンプソン則で縮尺の変化を積分
  const mm = {
    length: len(tip, ge), faceWidth: len(fl, fr), faceLength: len(tip, th),
  };
  // 縮尺の差が大きい＝斜めに撮っている（10%以上は注意）
  const tilt = Math.abs(sA - sB) / ((sA + sB) / 2);
  // 5点の形（先端を原点、グリップエンド方向を+y、mm）：3D化の基準に使う
  const ax = [ge[0] - tip[0], ge[1] - tip[1]], al = Math.hypot(...ax) || 1, ux = [ax[0] / al, ax[1] / al], vx = [-ux[1], ux[0]];
  const shape = [tip, fl, fr, th, ge].map(p => { const d = [p[0] - tip[0], p[1] - tip[1]], sc = s(mid(p, tip)); return [+(d[0] * vx[0] + d[1] * vx[1]) * sc, +(d[0] * ux[0] + d[1] * ux[1]) * sc].map(v => +v.toFixed(1)); });
  const err = Math.sqrt(0.015 ** 2 + (3 / Math.min(dist(a1, a2), dist(b1, b2))) ** 2 + (tilt > 0.1 ? 0.01 : 0) ** 2); // ボールの公差・タップのずれ・傾き
  return { ...Object.fromEntries(Object.entries(mm).map(([k, v]) => [k, +(v / 10).toFixed(1)])), tilt, errCm: +(mm.length * err / 10).toFixed(1), shape, method: 'ball' };
}

// 身長を物差しにする：目〜足首の高さ＝身長の約89%
export function measureByHeight(lm, W, H, heightCm, tip, ge) {
  const eye = mid([lm[2][0] * W, lm[2][1] * H], [lm[5][0] * W, lm[5][1] * H]);
  const ank = mid([lm[27][0] * W, lm[27][1] * H], [lm[28][0] * W, lm[28][1] * H]);
  const px = ank[1] - eye[1];
  if (!(px > 0)) return null;
  const cmPerPx = heightCm * 0.89 / px;
  const length = dist(tip, ge) * cmPerPx;
  return { length: +length.toFixed(1), faceWidth: null, faceLength: null, errCm: +(length * 0.035).toFixed(1), shape: null, method: 'height' };
}

export function initRacket(ctx) {
  const { $, esc, st, detectImage, onSaved } = ctx;
  const el = document.createElement('div');
  el.className = 'cap hide'; el.id = 'rk'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', $t('ラケットを測る'));
  el.innerHTML = `
  <div class="capTop"><b>${$t("ラケットを測る")}</b><button class="rkX">${$t("閉じる")}</button></div>
  <div class="capRole rkTabs" role="group" aria-label="${$t("測り方")}"><button data-m="catalog" aria-pressed="true">${$t("品番から選ぶ")}</button><button data-m="ball" aria-pressed="false">${$t("ボールで測る")}</button><button data-m="height" aria-pressed="false">${$t("身長で測る")}</button><button data-m="manual" aria-pressed="false">${$t("数字を入力")}</button></div>
  <div class="rkCat hide">
    <div class="anRow"><select class="rkMaker" aria-label="${$t("メーカー")}"><option value="">${$t("すべてのメーカー")}</option><option value="${$t("ヨネックス")}">${$t("ヨネックス")}</option><option value="${$t("ミズノ")}">${$t("ミズノ")}</option><option value="${$t("ゴーセン")}">${$t("ゴーセン")}</option><option value="${$t("その他")}">${$t("その他")}</option></select><input class="rkQ" type="search" placeholder="${$t("シリーズ名・品番（例：ジオブレイク、VR7S）")}" aria-label="${$t("シリーズ名・品番で検索")}"></div>
    <div class="rkList" role="list"></div>
    <details class="rkAdd"><summary>${$t("一覧にないラケットを登録する")}</summary>
      <div class="anRow"><select class="rkAMaker" aria-label="${$t("メーカー")}"><option value="${$t("ヨネックス")}">${$t("ヨネックス")}</option><option value="${$t("ミズノ")}">${$t("ミズノ")}</option><option value="${$t("ゴーセン")}">${$t("ゴーセン")}</option><option value="${$t("その他")}">${$t("その他")}</option></select><input class="rkAName" placeholder="${$t("シリーズ名（例：ジオブレイク50S）")}" aria-label="${$t("シリーズ名")}"><input class="rkACode" placeholder="${$t("品番（任意）")}" aria-label="${$t("品番")}"><input class="rkAmm" type="number" inputmode="numeric" placeholder="${$t("全長 mm")}" aria-label="${$t("全長（mm）")}"></div>
      <button class="rkAOk">${$t("この内容で登録")}</button><p class="anHelp">${$t("全長は、メーカーのカタログや公式サイトの値、または「ボールで測る」で測った値を入れてください。この端末にだけ保存されます。")}</p>
    </details>
    <p class="anHelp rkDbNote"></p>
  </div>
  <div class="rkGuide"></div>
  <label class="pick rkPick"><input type="file" accept="image/*" capture="environment"><span>${$t("写真を撮る / 選ぶ")}</span></label>
  <div class="anStage rkStage hide"><canvas class="anC"></canvas><canvas class="anLoupe" width="150" height="150"></canvas></div>
  <div class="anHelp rkStep" aria-live="polite"></div>
  <div class="anRow rkTools hide"><button class="rkUndo">${$t("1つ戻る")}</button><button class="rkReset">${$t("最初から")}</button></div>
  <div class="rkManual hide"><label>${$t("全長")} <input class="capIn rkLen" type="number" step="0.1" min="40" max="90" inputmode="decimal"> cm</label><p class="anHelp">${$t("メジャーやiPhoneの「計測」アプリで測った値を入力してください。")}</p></div>
  <div class="rkOut"></div>
  <button class="pri anSave rkSave" disabled>${$t("この値を保存")}</button>
  <div class="anProg rkMsg" aria-live="polite"></div>`;
  document.body.append(el);
  const q = s => el.querySelector(s), cv = q('.anC'), cx = cv.getContext('2d'), lp = q('.anLoupe'), lx = lp.getContext('2d');
  const img = document.createElement('canvas'), ix = img.getContext('2d');
  let mode = 'catalog', taps = [], result = null, lm = null, busy = false;
  const CKEY = 'fh-racket-custom';
  const loadCustom = () => { try { return JSON.parse(localStorage.getItem(CKEY) || '[]'); } catch (e) { return []; } };
  const SRC = { official: $t('公式資料'), retail: $t('販売店の掲載情報（公式で未確認）'), user: $t('自分で登録') };

  const GUIDE = {
    ball: [$t('ラケットを地面に平らに置き、フレームの先端の横とグリップエンドの横に、ボールを1個ずつ置きます（ラケットに触れる位置）。'),
      $t('スマホを地面と平行に構え、ラケット全体とボール2個が入るように真上から撮影します（立ったまま、胸の高さくらいから）。'),
      $t('影が濃いとボールの縁が見えにくいので、明るい場所で撮ってください。空気を入れたボールを使ってください。')],
    height: [$t('画面上部の「身長」を入力してから使います。'),
      $t('選手がまっすぐ立ち、ラケットを体の真横に立てて持ちます（グリップエンドを地面につけ、先端を上に）。'),
      $t('3〜4m離れて、正面から全身とラケット全体が入るように撮影します。')],
  };
  const SEQ = {
    ball: [$t('先端側のボールの左右どちらかの縁'), $t('先端側のボールの反対側の縁'), $t('グリップ側のボールの左右どちらかの縁'), $t('グリップ側のボールの反対側の縁'), ...PTS],
    height: [$t('ラケットのフレームの先端'), $t('ラケットのグリップエンド')],
  };
  function setMode(m) {
    mode = m; taps = []; result = null;
    el.querySelectorAll('.capRole button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
    const photo = m === 'ball' || m === 'height';
    q('.rkGuide').innerHTML = photo ? `<ol>${GUIDE[m].map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : '';
    q('.rkPick').classList.toggle('hide', !photo);
    q('.rkStage').classList.toggle('hide', !photo || !img.width);
    q('.rkTools').classList.toggle('hide', !photo || !img.width);
    q('.rkCat').classList.toggle('hide', m !== 'catalog');
    if (m === 'catalog') renderList();
    q('.rkManual').classList.toggle('hide', m !== 'manual');
    if (m === 'height' && !st.height) q('.rkMsg').textContent = $t('先に画面上部の「身長」を入力してください。'); else q('.rkMsg').textContent = '';
    if (m === 'height' && img.width) findPose();
    update();
  }
  async function findPose() {
    lm = null;
    try { lm = await detectImage(img); } catch (e) {}
    if (!lm) q('.rkMsg').textContent = $t('写真から人物を見つけられませんでした。全身が入るように撮り直してください。');
    update();
  }
  function update() {
    const seq = SEQ[mode];
    result = null;
    if (mode === 'catalog') { result = picked; }
    else if (mode === 'manual') {
      const v = +q('.rkLen').value;
      if (v >= 40 && v <= 90) result = { length: +v.toFixed(1), faceWidth: null, faceLength: null, errCm: null, shape: null, method: 'manual' };
    } else if (seq && taps.length >= seq.length) {
      const P = taps.map(p => [p[0] * img.width, p[1] * img.height]);
      if (mode === 'ball') result = measureByBalls(P);
      else if (lm && st.height) result = measureByHeight(lm, img.width, img.height, st.height, P[0], P[1]);
    }
    q('.rkStep').textContent = mode === 'manual' || mode === 'catalog' || !img.width ? '' : taps.length < seq.length ? $t("{$0}/{$1}：「{$2}」をタップしてください（押している間は左上に拡大表示）。", taps.length + 1, seq.length, seq[taps.length]) : $t('すべてタップしました。');
    q('.rkOut').innerHTML = result ? `<div class="rkRes"><b>${result.length.toFixed(1)}<small>cm</small></b><span>${$t("全長{$0}{$1}", result.errCm ? $t("（誤差の目安 ±{$0}cm）", result.errCm) : '', result.model ? $t("　{$0} {$1}{$2}・{$3}", esc($t(result.maker)), esc(result.model), result.code ? $t("（{$0}）", esc(result.code)) : '', esc(SRC[result.src] || '')) : '')}</span>
      ${result.src === 'retail' ? '<span class="warn">' + $t('この値は販売店の掲載情報です。メーカーのカタログ等で確認してください。') + '</span>' : ''}
      ${result.faceWidth ? `<span>${$t("面の幅 {$0}cm ・ 面の長さ {$1}cm", result.faceWidth.toFixed(1), result.faceLength.toFixed(1))}</span>` : ''}
      ${result.tilt > 0.1 ? '<span class="warn">' + $t('斜めから撮った写真です（補正済み）。もう少し真上から撮ると精度が上がります。') + '</span>' : ''}</div>` : '';
    q('.rkSave').disabled = !result;
    draw();
  }
  let picked = null;
  function renderList() {
    const custom = loadCustom(), maker = q('.rkMaker').value, list = searchRackets(q('.rkQ').value, maker, custom);
    q('.rkList').innerHTML = list.length ? list.slice(0, 60).map((r, i) => `<button class="rkItem${picked && picked.model === r.name && picked.code === r.code ? ' on' : ''}" role="listitem" data-i="${i}"><b>${esc(r.name)}</b><span>${[$t(r.maker), r.code, r.role ? $t(r.role) : '', r.note].filter(Boolean).map(esc).join($t('・'))}</span><span class="rkMm">${(r.mm / 10).toFixed(1)}cm</span><span class="rkSrc ${r.src}">${esc(SRC[r.src])}</span></button>`).join('')
      : `<p class="anHelp">${$t("見つかりませんでした。{$0}「一覧にないラケットを登録する」か、「ボールで測る」をお使いください。", maker === 'ゴーセン' || maker === 'その他' || maker === 'ミズノ' ? $t('このメーカーはまだ収録が少ないため、') : '')}</p>`;
    q('.rkList').__list = list;
    const cnt = m => RACKET_DB.filter(r => r.maker === m).length;
    q('.rkDbNote').textContent = $t("収録：ヨネックス{$0}本・ミズノ{$1}本・ゴーセン{$2}本（仕様表 {$3} 版）。値はメーカー公称値で、グリップテープ等で数mm変わることがあります。", cnt('ヨネックス'), cnt('ミズノ'), cnt('ゴーセン'), RACKET_DB_VERSION);
  }
  q('.rkMaker').addEventListener('change', renderList);
  q('.rkQ').addEventListener('input', renderList);
  q('.rkList').addEventListener('click', e => {
    const b = e.target.closest('.rkItem'); if (!b) return;
    const r = q('.rkList').__list[+b.dataset.i];
    picked = { length: r.mm / 10, faceWidth: null, faceLength: null, errCm: null, shape: null, method: 'catalog', model: r.name, code: r.code, maker: r.maker, faceArea: r.face, src: r.src };
    renderList(); update();
  });
  q('.rkAOk').addEventListener('click', () => {
    const name = q('.rkAName').value.trim(), mm = Math.round(+q('.rkAmm').value);
    if (!name || !(mm >= 500 && mm <= 800)) { q('.rkMsg').textContent = $t('シリーズ名と全長（500〜800mm）を入力してください。'); return; }
    const c = loadCustom(); c.unshift({ maker: q('.rkAMaker').value, name, code: q('.rkACode').value.trim(), mm, face: null, role: '' });
    try { localStorage.setItem(CKEY, JSON.stringify(c.slice(0, 50))); } catch (e) {}
    q('.rkAName').value = q('.rkACode').value = q('.rkAmm').value = ''; q('.rkMsg').textContent = $t("「{$0}」を登録しました。", name); renderList();
  });
  function draw() {
    if (!img.width) return;
    cx.drawImage(img, 0, 0);
    const r = Math.max(6, cv.width / 140);
    taps.forEach((p, i) => {
      const x = p[0] * cv.width, y = p[1] * cv.height, isBall = mode === 'ball' && i < 4;
      cx.fillStyle = isBall ? '#ff7a1a' : '#3dd5ff'; cx.strokeStyle = '#fff'; cx.lineWidth = r / 3;
      cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill(); cx.stroke();
      cx.fillStyle = '#000'; cx.font = `bold ${r * 1.2}px sans-serif`; cx.textAlign = 'center'; cx.fillText(isBall ? '' : String(mode === 'ball' ? i - 3 : i + 1), x, y + r * 0.4);
    });
    if (mode === 'ball') for (const [a, b] of [[0, 1], [2, 3]]) if (taps[b]) { cx.strokeStyle = '#ff7a1a'; cx.lineWidth = r / 3; cx.beginPath(); cx.moveTo(taps[a][0] * cv.width, taps[a][1] * cv.height); cx.lineTo(taps[b][0] * cv.width, taps[b][1] * cv.height); cx.stroke(); }
    const P = taps.map(p => [p[0] * cv.width, p[1] * cv.height]), o = mode === 'ball' ? 4 : 0;
    if (P.length >= o + 2) { cx.strokeStyle = 'rgba(61,213,255,.9)'; cx.lineWidth = r / 3; cx.beginPath(); cx.moveTo(...P[o]); for (let i = o + 1; i < P.length; i++) cx.lineTo(...P[i]); cx.stroke(); }
  }
  const ptOf = e => { const r = cv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  function loupe(p) {
    const Z = 5, S = 150, sx = p[0] * cv.width - S / Z / 2, sy = p[1] * cv.height - S / Z / 2;
    lx.imageSmoothingEnabled = false; lx.fillStyle = '#000'; lx.fillRect(0, 0, S, S);
    lx.drawImage(cv, sx, sy, S / Z, S / Z, 0, 0, S, S);
    lx.strokeStyle = '#ff7a1a'; lx.lineWidth = 2; lx.beginPath(); lx.moveTo(S / 2, 0); lx.lineTo(S / 2, S); lx.moveTo(0, S / 2); lx.lineTo(S, S / 2); lx.stroke();
    lp.style.display = 'block';
  }
  cv.addEventListener('pointerdown', e => { if (busy) return; cv.setPointerCapture(e.pointerId); loupe(ptOf(e)); e.preventDefault(); });
  cv.addEventListener('pointermove', e => { if (e.buttons || e.pressure) loupe(ptOf(e)); });
  cv.addEventListener('pointerup', e => { lp.style.display = 'none'; const seq = SEQ[mode]; if (busy || !seq || taps.length >= seq.length) return; taps.push(ptOf(e).map(v => +v.toFixed(5))); update(); });
  q('.rkUndo').addEventListener('click', () => { taps.pop(); update(); });
  q('.rkReset').addEventListener('click', () => { taps = []; update(); });
  q('.rkLen').addEventListener('input', update);
  q('input[type=file]', el).addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    busy = true; q('.rkMsg').textContent = $t('写真を読み込み中…');
    const url = URL.createObjectURL(f), im = new Image(); im.src = url;
    try { await im.decode(); } catch (x) { q('.rkMsg').textContent = $t('写真を読み込めませんでした。'); busy = false; return; }
    const s = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight));
    img.width = cv.width = Math.round(im.naturalWidth * s); img.height = cv.height = Math.round(im.naturalHeight * s);
    ix.drawImage(im, 0, 0, img.width, img.height); URL.revokeObjectURL(url);
    taps = []; busy = false; q('.rkMsg').textContent = '';
    q('.rkStage').classList.remove('hide'); q('.rkTools').classList.remove('hide');
    if (mode === 'height') await findPose();
    update();
  });
  q('.rkSave').addEventListener('click', () => {
    if (!result) return;
    const d = new Date(), r = { ...result, date: `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` };
    saveRacket(r); q('.rkMsg').textContent = $t("保存しました（全長 {$0}cm）。", r.length.toFixed(1)); onSaved && onSaved(r);
  });
  el.querySelectorAll('.capRole button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.m)));
  q('.rkX').addEventListener('click', () => { el.classList.add('hide'); document.body.style.overflow = ''; });
  return { open() { el.classList.remove('hide'); document.body.style.overflow = 'hidden'; setMode(mode); } };
}
