// 当たったコマを選ぶ画面（v2.6.0）
// 打球の前後のコマを並べ、ボールとラケットがいちばん近いコマを1回押すだけで、打球の位置を決める。続けて次の球へ進むので、5球なら5回押せば終わる
// 画像は、動画の位置を借りて1コマずつ作る。選んだ結果は、閉じるときにまとめて渡す（1球ごとに判定し直さない）
import { $t } from './i18n.mjs?v=4fb2e0c9';

const SIDE = 4;   // いまの位置の前後に並べるコマの数（合わせて9コマ）
const STEP = 6;   // 「もっと前・後のコマ」で動かす数（3コマは重ねて、つながりが分かるようにする）
const PX = 320;   // 画像1枚の大きさ（画素）
const KEEP = 40;  // ためておくコマの数（多いと、スマホのメモリが足りなくなる）
const NEAR = 0.3; // となりの球から、これより近いコマは選べない（秒。手で足すときと同じ決まり）

// ctx.show(video, t, live)：時刻 t のコマを、確かに画面に映す（時間切れなら true を返す。live()：まだ続けてよいか）。ctx.begin(V)：動画の位置を借りる。ctx.end(V, P, all, i)：返す。P：押して確かめた球 [{ i：何球目か, from：開いたときのコマの番号, k：選んだコマの番号 }]、all：順に見たか、i：はじめの球
export function initPick({ st, show, begin, end }) {
  const el = document.createElement('div');
  el.className = 'cap hide'; el.id = 'pick'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', $t('当たったコマを選ぶ'));
  el.innerHTML = `
  <div class="capTop"><b>${$t("当たったコマを選ぶ")}</b><button class="pkX">${$t("閉じる")}</button></div>
  <div class="pkHead"><div aria-live="polite"><b class="pkNo"></b> <span class="pkOf"></span></div><div class="capRole pkZoom" role="group" aria-label="${$t("映す範囲")}"><button data-z="hand" aria-pressed="true">${$t("手もとを拡大")}</button><button data-z="body" aria-pressed="false">${$t("全身")}</button></div></div>
  <div class="anHelp">${$t("ボールとラケットがいちばん近いコマを、1回押してください。黄色の枠が、いまの位置です。合っているときは、黄色の枠のコマを押します。")}</div>
  <div class="pkGrid"></div>
  <div class="anRow"><button class="pkB">${$t("◀ もっと前のコマ")}</button><button class="pkF">${$t("もっと後のコマ ▶")}</button></div>
  <div class="anRow pkNav"><button class="pkP">${$t("前の球")}</button><button class="pkN"></button></div>
  <div class="anProg" aria-live="polite"></div>`;
  document.body.append(el);
  const q = s => el.querySelector(s), grid = q('.pkGrid'), pics = new Map(); // pics：コマの番号 → { hand, body }（手もと・全身の画像）
  // V：いまの向き（閉じているときは null）、L：順に見る球 [{ i：何球目か, from：開いたときのコマ, k：いま選んでいるコマ, ok：押して確かめたか }]、pos：その何番目か、mid：並べるコマのまん中、quiet：この時刻まで押しても無視する（2度押しで、次の球まで決まらないように）
  // lent：動画の位置を借りられたら終わる約束、job：画像を作っている間の約束（作っていなければ null）、bad：続けて時間切れになった回数
  let V = null, R = null, L = [], pos = 0, mid = 0, all = false, busy = false, lent = null, job = null, tm = 0, quiet = 0, bad = 0;

  // 球 x の、まん中 m のあたりに並べるコマ。動画の端・となりの球の近くでは、片側に寄せる。a・b：選べる範囲の端
  function row(x, m) {
    const T = R.times, of = i => (L.find(y => y.i === i) || { k: R.impacts[i] }).k; let a = 0, b = T.length - 1;
    if (x.i > 0) while (a < x.k && T[a] - T[of(x.i - 1)] < NEAR) a++;
    if (x.i + 1 < R.impacts.length) while (b > x.k && T[of(x.i + 1)] - T[b] < NEAR) b--;
    const s = Math.max(a, Math.min(m - SIDE, b - 2 * SIDE)); return { a, b, K: Array.from({ length: Math.min(2 * SIDE, b - s) + 1 }, (_, n) => s + n) };
  }

  // ---------- 切りぬく範囲（動画の画素で、左上の x・y と一辺の長さ） ----------
  const fit = (x, y, h) => { const c = (p, n) => 2 * h >= n ? n / 2 - h : Math.max(0, Math.min(n - 2 * h, p - h)); return [c(x, V.W), c(y, V.H), 2 * h]; };
  const pose = k => { for (let d = 0; d < 6; d++) for (const f of [R.drawFrames[k - d], R.drawFrames[k + d]]) if (f && f.lm) return f; return null; };
  // 球ごとの大きさ（m：1メートルが何画素か）と、全身の範囲。m が分からない動画は、胴の長さを0.5メートルとみなす
  function size(x) {
    if (x.m) return x; const S = []; let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (let k = x.from - 2 * SIDE; k <= x.from + 2 * SIDE; k++) {
      const f = R.drawFrames[k], p = f && f.lm; if (!p) continue;
      S.push(Number.isFinite(f.s) ? f.s : 2 * Math.hypot((p[11][0] + p[12][0] - p[23][0] - p[24][0]) / 2 * V.W, (p[11][1] + p[12][1] - p[23][1] - p[24][1]) / 2 * V.H));
      for (const [a, b] of p) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
    }
    S.sort((a, b) => a - b); x.m = S[S.length >> 1] || V.H / 3.5;
    x.body = S.length ? fit((x0 + x1) / 2 * V.W, (y0 + y1) / 2 * V.H - 0.15 * x.m, Math.max((x1 - x0) * V.W, (y1 - y0) * V.H) / 2 + 0.55 * x.m) : fit(V.W / 2, V.H / 2, Math.max(V.W, V.H) / 2);
    return x;
  }
  // 手もと：打つ手の手首から、ラケットのあるほう（ひじ → 手首の向き）へ少し寄せた所をまん中にする
  function hand(x, k) {
    const f = pose(k), w = st.hand === 'right' ? 16 : 15; if (!f) return x.body;
    const a = f.lm[w][0] * V.W, b = f.lm[w][1] * V.H, u = a - f.lm[w - 2][0] * V.W, v = b - f.lm[w - 2][1] * V.H, d = Math.hypot(u, v) || 1; return fit(a + u / d * 0.2 * x.m, b + v / d * 0.2 * x.m, 0.85 * x.m);
  }
  function cut([x, y, w]) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), s = PX / w, x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(V.W, x + w), y1 = Math.min(V.H, y + w); c.width = c.height = PX;
    g.drawImage(V.video, x0, y0, x1 - x0, y1 - y0, (x0 - x) * s, (y0 - y) * s, (x1 - x0) * s, (y1 - y0) * s); return c;
  }

  // ---------- 画像を作る ----------
  // まだ無いコマ：いま見ている所が先。そろったら、次の球の分を先に作っておく（次へ進んだときに待たせない）
  function want() {
    for (const [x, m] of [[L[pos], mid], L[pos + 1] ? [L[pos + 1], L[pos + 1].k] : []]) { const k = x && row(x, m).K.find(n => !pics.has(n)); if (k != null) return [size(x), k]; }
    return null;
  }
  async function work() {
    try {
      await lent; // 動画の位置を借りられるまで待つ
      for (let w; V && (w = want());) {
        if (document.hidden) { await new Promise(r => document.addEventListener('visibilitychange', r, { once: true })); continue; } // ほかのアプリを見ている間は、動画が動かないことがある
        const [x, k] = w, late = await show(V.video, R.times[k], () => !!V); if (!V) return;
        if (late) { if (document.hidden || ++bad < 2) continue; note($t('この動画はコマを1つずつ出せないため、この画面では選べません。')); return; } bad = 0; // 時間切れのときは、違うコマが映っているかもしれないので使わない
        pics.set(k, { hand: cut(hand(x, k)), body: cut(x.body) });
        if (pics.size > KEEP) { const use = new Set(row(L[pos], mid).K), old = [...pics.keys()].find(n => !use.has(n) && n !== k); free(old); }
        put(k);
      }
    } catch (e) { console.error(e); } finally { job = null; } // そろったと分かったその場で空ける（少しでも遅れると、その間に頼まれた分を取りこぼし、「読み込み中」のまま止まる）
  }
  const fill = () => { job = job || work(); };
  const free = k => { const p = pics.get(k); if (p) { p.hand.width = p.body.width = 0; pics.delete(k); } }; // 画像の置き場をすぐに空ける（Safari は、片づけが遅れると新しい画像を作れなくなる）

  // ---------- 表示 ----------
  const note = t => { q('.anProg').textContent = t; };
  // できた画像を、そのコマの場所に入れる
  function put(k) {
    const b = grid.querySelector(`[data-k="${k}"]`), p = pics.get(k); if (b && p && !b.querySelector('canvas')) { p.hand.className = 'hand'; p.body.className = 'body'; b.prepend(p.hand, p.body); b.classList.remove('wait'); }
    note(grid.querySelector('.wait') ? $t('コマを読み込み中…') : '');
  }
  // いま選んでいるコマに印を付ける
  function mark() {
    const x = L[pos], t0 = R.times[x.k]; grid.classList.toggle('done', x.ok);
    for (const b of grid.children) { const k = +b.dataset.k, d = R.times[k] - t0, on = k === x.k; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.querySelector('span').textContent = on ? $t('いま') : $t("{$0}秒", (d > 0 ? '+' : '−') + Math.abs(d).toFixed(2)); }
  }
  function paint(focus) {
    const x = L[pos], { a, b, K } = row(x, mid), last = pos + 1 >= L.length;
    q('.pkNo').textContent = $t("{$0}球目", x.i + 1); q('.pkOf').textContent = L.length > 1 ? `${pos + 1} / ${L.length}` : '';
    grid.replaceChildren(...K.map(k => { const c = document.createElement('button'); c.dataset.k = k; c.className = 'wait'; c.setAttribute('aria-label', $t("{$0}秒のコマ", R.times[k].toFixed(2))); c.append(document.createElement('span')); return c; }));
    mark(); K.forEach(put); q('.pkB').disabled = K[0] <= a; q('.pkF').disabled = K[K.length - 1] >= b;
    q('.pkNav').classList.toggle('hide', L.length < 2); q('.pkP').disabled = pos === 0; q('.pkN').textContent = x.ok ? last ? $t('終わる') : $t('次の球') : last ? $t('とばして終わる') : $t('とばして次の球へ');
    if (focus) (grid.querySelector('.on') || grid.firstChild).focus({ preventScroll: true });
    fill();
  }
  function turn(n) { pos = n; mid = L[n].k; quiet = Infinity; paint(true); requestAnimationFrame(() => { quiet = performance.now() + 250; }); } // 画面に出てから0.25秒は、押しても無視する
  const next = () => pos + 1 < L.length ? turn(pos + 1) : close();

  // ---------- 操作 ----------
  grid.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.classList.contains('wait') || performance.now() < quiet) return;
    const x = L[pos]; x.k = +b.dataset.k; x.ok = true; mark(); quiet = Infinity; tm = setTimeout(next, 280); // 選んだコマに枠が付いたのを見せてから進む
  });
  for (const [c, d] of [['.pkB', -STEP], ['.pkF', STEP]]) q(c).addEventListener('click', () => { const { a, b } = row(L[pos], mid); mid = Math.max(a + SIDE, Math.min(b - SIDE, mid + d)); paint(); });
  q('.pkP').addEventListener('click', () => { if (pos) { clearTimeout(tm); turn(pos - 1); } });
  q('.pkN').addEventListener('click', () => { clearTimeout(tm); next(); });
  q('.pkX').addEventListener('click', () => close());
  q('.pkZoom').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; grid.classList.toggle('zBody', b.dataset.z === 'body'); q('.pkZoom').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  document.addEventListener('keydown', e => { // 画面全体で受ける（押したボタンが使えなくなると、どのボタンも選ばれていない状態になるため）
    if (!V) return; if (e.key === 'Escape') { close(); return; }
    const C = [...grid.children], n = C.indexOf(document.activeElement), w = C.filter(c => c.offsetTop === C[0].offsetTop).length, c = n >= 0 && C[n + ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -w, ArrowDown: w }[e.key] || NaN)];
    if (c) { e.preventDefault(); c.focus(); }
  });
  async function close() {
    if (!V) return; const v = V, P = L.filter(x => x.ok).map(x => ({ i: x.i, from: x.from, k: x.k })); V = null; clearTimeout(tm);
    el.inert = true; if (job) await job; // 動かしている途中の1コマが終わるまで待つ。その間は何も押せない（先に閉じると、後ろの一覧で球を消されて、番号がずれる）
    el.classList.add('hide'); document.body.style.overflow = ''; for (const k of [...pics.keys()]) free(k); grid.replaceChildren(); busy = false; end(v, P, all, L[0].i);
  }

  return {
    // I：見る球の番号（0から。この順に見る）。seq：一覧の上のボタンから順に見るとき
    open(view, I, seq) {
      if (busy || !view.res || view.run || view.rec) return;
      busy = true; V = view; R = V.res; L = I.map(i => ({ i, from: R.impacts[i], k: R.impacts[i], ok: false })); all = !!seq; bad = 0; lent = begin(V);
      el.inert = false; el.classList.remove('hide'); document.body.style.overflow = 'hidden'; el.scrollTop = 0; turn(0);
    },
  };
}
