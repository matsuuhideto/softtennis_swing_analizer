// 保存の窓口：記録の読み書きは、すべてここを通す（選手ノートの js/store.js と同じ考え方）
// ・保存先は「端末（いつも）」＋「クラウド（使えるときだけ）」。クラウドに送るのは解析の結果（swing_results）だけ
// ・電波がないときは「送信待ち」にためて、つながったら送る（端末を閉じても待ちは残る）
// ・古い形の記録は読みこむときに版2へ変換し、変換前のデータは端末に残す（migrate.mjs）
// ・動画・AIの学習用データ（labels・impactLog・qlog・runs・コマ画像）・身長・ラケット・撮影の設定は端末の中だけ（docs/data-mapping.md 5章）
import { newId } from './ids.mjs?v=02d65468';
import { DATA_V, migrateStore, migrateResult } from './migrate.mjs?v=02d65468';

// 端末の保存場所。キー名は変えない（変えると今までの記録が読めなくなる）
export const LSK = 'fh-swing-v1', LSQ = LSK + '-queue', LS_BEFORE = LSK + '-before-v' + DATA_V;
export const LS_BROKEN = LSK + '-broken'; // 読めなかった記録の控え（キーの後ろに日時）
export const STORAGE_LIMIT = 5000000;

/* ---- クラウドの保存先（アダプター） ----
   init() → 使えれば true / put(結果) / del(結果ID)
   Supabase（公開版で将来使う）。いまは未接続。
   つなぐときは SUPABASE に URL と「公開用キー（anon key）」とチームIDを入れ、ログイン（auth）を用意する。
   ※ service_role キーは絶対にここに書かない。表は schema.md 版5.3 の swing_results（toRow で行を作る） */
const SUPABASE = null; // 例：{ url: 'https://xxxx.supabase.co', anonKey: '…', teamId: '…' }（teamId は名簿のチーム。個人で使う人は空でよい）
const iso = t => (t ? new Date(t).toISOString() : null);
// 「1人チーム」（schema.md 版5 の決定：個人で使う人は teams.kind = solo のチームの顧客管理者）
// 名簿が無いときの「自分」の記録は、端末ごとに自動で作る1人チームの選手（ID＝self.id）の記録にする。
// クラウドにつながったら、サーバーの関数 create_solo_team（schema.md 版5.4）で1人チームを作り、戻ってきたIDを使う。
// すでにその人の1人チームがあれば、そのIDが返るので、端末のチーム・選手のIDをそちらに合わせてから記録を送る。
export function makeSolo(selfId) { return { team_id: newId(), kind: 'solo', player_id: selfId, created: Date.now(), remote: false }; }
export function soloRpcBody(d, name, hand) {
  return { p_team_id: d.solo.team_id, p_player_id: d.self.id, p_name: (d.self.name || name || '').trim(), p_hand: hand === 'left' ? 'left' : 'right' };
}
// 記録を送るチーム：1人チームの選手なら1人チーム、それ以外は名簿のチーム（無ければ送らない）
export function teamOf(r, d, rosterTeamId) { return r.player_id === d.self.id ? d.solo.team_id : (rosterTeamId || null); }
// create_solo_team の戻り値から、チームと選手のIDを取り出す（{team_id, player_id}・その配列・チームIDの文字に対応）
export function soloIds(ret) {
  let o = Array.isArray(ret) ? ret[0] : ret;
  if (o && typeof o === 'object' && !o.team_id && o.create_solo_team) o = o.create_solo_team;
  if (typeof o === 'string') o = { team_id: o };
  o = o && typeof o === 'object' ? o : {};
  const ok = v => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  return { team_id: ok(o.team_id) ? o.team_id : null, player_id: ok(o.player_id) ? o.player_id : null };
}
const txt = v => (typeof v === 'string' && v.trim() ? v : null);
// swing_results の1行（docs/data-mapping.md 2章。schema.md 版5.4）
export function toRow(r, teamId) {
  return {
    id: r.id, team_id: teamId, player_id: r.player_id || null,
    analyzed_on: r.analyzed_on || null, shot: r.shot, hand: r.hand, score: r.score ?? null,
    checks: r.checks || {}, metrics: r.metrics || {}, metrics_v: Number.isInteger(r.metrics_v) ? r.metrics_v : null, clip_id: null,
    goal: txt(r.goal), next: txt(r.next), memo: txt(r.memo),
    legacy_id: r.legacy_id || null, updated_at: iso(r.updated || Date.now()), deleted_at: iso(r.deleted_at),
  };
}
const SupabaseDb = {
  token: null, // ログイン後に入れる
  async init() { return !!(SUPABASE && this.token); },
  h() { return { apikey: SUPABASE.anonKey, Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' }; },
  async ensureSolo(d, name, hand) { const x = await fetch(SUPABASE.url + '/rest/v1/rpc/create_solo_team', { method: 'POST', headers: this.h(), body: JSON.stringify(soloRpcBody(d, name, hand)) }); if (!x.ok) throw new Error(x.status); const t = await x.text(); try { return JSON.parse(t); } catch (e) { return t.trim(); } },
  async put(r, d) { const t = teamOf(r, d, SUPABASE.teamId); if (!t) throw new Error('no-team'); const x = await fetch(SUPABASE.url + '/rest/v1/swing_results', { method: 'POST', headers: this.h(), body: JSON.stringify([toRow(r, t)]) }); if (!x.ok) throw new Error(x.status); },
  async del(id) { const x = await fetch(SUPABASE.url + '/rest/v1/swing_results?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: this.h(), body: JSON.stringify({ deleted_at: new Date().toISOString() }) }); if (!x.ok) throw new Error(x.status); },
};

export const Store = {
  defaultName: '', // 1人チームの選手名が空のときの名前（画面の言語で index.html が入れる）
  data: null, mode: 'loading', remote: null, queue: new Map(), busy: false, timer: null, lastMigration: null,
  // 端末から読み、古い形なら変換する（変換前は LS_BEFORE に残す）
  broken: null,   // 読めなかった記録の控え { key, chars, saved }
  noWrite: false, // 控えを作れなかったときは、元のデータを上書きしない
  load() {
    let raw = {}, txt = null;
    try { txt = localStorage.getItem(LSK); } catch (e) {}
    this.last = txt;
    try { raw = JSON.parse(txt || '{}') || {}; if (typeof raw !== 'object' || Array.isArray(raw) || ['results', 'sessions'].some(k => raw[k] != null && !Array.isArray(raw[k]))) throw new Error('shape'); }
    catch (e) {
      // 記録が壊れていて読めない：上書きする前に、元の文字をそのまま別のキーに残す（v2.3.0）
      raw = {};
      const key = LS_BROKEN + '-' + new Date().toISOString().replace(/[:.]/g, '-');
      let saved = false; try { localStorage.setItem(key, txt); saved = true; } catch (e2) {}
      this.broken = { key, chars: (txt || '').length, saved };
      if (!saved) this.noWrite = true;
    }
    // 「自分」の控え（名簿が無いときの記録の持ち主）。端末ごとに1つ作り、変えない
    if (!raw.self || !raw.self.id) raw.self = { id: newId(), name: '' };
    // 1人チーム（端末ごとに1つ自動で作り、変えない。選手のIDは「自分」の控えのID）
    const noSolo = !raw.solo || !raw.solo.team_id;
    if (noSolo) raw.solo = makeSolo(raw.self.id);
    raw.solo.player_id = raw.self.id;
    const m = migrateStore(raw, raw.self.id);
    if (m.changed && Array.isArray(raw.sessions) && raw.sessions.length) {
      try {
        const prev = JSON.parse(localStorage.getItem(LS_BEFORE) || 'null');
        if (!prev) localStorage.setItem(LS_BEFORE, JSON.stringify(raw));
        else { const ids = new Set((prev.sessions || []).map(s => String(s.id))); for (const s of raw.sessions) if (!ids.has(String(s.id))) (prev.sessions = prev.sessions || []).push(s); localStorage.setItem(LS_BEFORE, JSON.stringify(prev)); }
      } catch (e) {}
    }
    this.data = m.data; this.lastMigration = m;
    try { JSON.parse(localStorage.getItem(LSQ) || '[]').forEach(([id, op]) => this.queue.set(id, op)); } catch (e) {}
    if (noSolo && !m.changed) this.saveLocal();
    if (m.changed) { this.saveLocal(); for (const r of this.data.results) this.enqueue(r.id, 'put'); }
    return this.data;
  },
  last: null,     // 最後に端末から読んだ・書いた文字（ほかの画面が書いたかどうかを見分ける）
  onChange: null, // ほかの画面（タブ）の変更を取り込んだときに呼ぶ
  saveLocal() {
    if (this.noWrite) return false;
    try { this.merge(); const s = JSON.stringify(this.data); localStorage.setItem(LSK, s); this.last = s; this.lastSaveFailed = false; return true; }
    catch (e) { this.lastSaveFailed = true; return false; }
  },
  // 2つの画面（タブ）で開いたとき：もう片方が書いた分を足し合わせる（前は後から保存した側が、相手の記録を消していた。v2.4.0）
  // 記録は同じIDなら新しいほう。ログや設定は「前に読んだときから変わった側」を採る。選んでいる選手（curPlayer）は画面ごと（作業中に選手が入れかわらないように）。返り値：取り込んだら true
  merge() {
    let txt = null; try { txt = localStorage.getItem(LSK); } catch (e) {}
    if (!txt || txt === this.last) return false;
    let his, base;
    try { his = JSON.parse(txt); if (!his || typeof his !== 'object' || Array.isArray(his)) return false; his = migrateStore(his, this.data.self.id).data; } catch (e) { return false; }
    try { base = migrateStore(JSON.parse(this.last || '{}') || {}, this.data.self.id).data; } catch (e) { base = {}; }
    const d = this.data, J = v => JSON.stringify(v), at = new Map(d.results.map((r, i) => [r.id, i]));
    for (const r of his.results) { const i = at.get(r.id); if (i === undefined) d.results.push(r); else { const a = r.updated || 0, b = d.results[i].updated || 0; if (a > b || (a === b && r.deleted_at && !d.results[i].deleted_at)) d.results[i] = r; } }
    d.results.sort((a, b) => (a.analyzed_at || 0) - (b.analyzed_at || 0));
    for (const k of ['qlog', 'labels', 'impactLog', 'runs']) {
      const B = new Set((base[k] || []).map(J)), H = new Set(his[k].map(J)), M = new Set(d[k].map(J));
      d[k] = d[k].filter(x => !B.has(J(x)) || H.has(J(x))).concat(his[k].filter(x => !B.has(J(x)) && !M.has(J(x))));
    }
    for (const k of new Set([...Object.keys(his), ...Object.keys(base)])) if (!['results', 'qlog', 'labels', 'impactLog', 'runs', 'sv', 'curPlayer'].includes(k) && J(d[k]) === J(base[k]) && J(his[k]) !== J(base[k])) { if (his[k] === undefined) delete d[k]; else d[k] = his[k]; }
    this.last = txt; return true;
  },
  // 端末の保存の使い方（目安）。localStorage はおよそ500万文字まで（ブラウザで違う）
  usage() {
    let chars = 0; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); chars += k.length + (localStorage.getItem(k) || '').length; } } catch (e) {}
    return { chars, limit: STORAGE_LIMIT, ratio: chars / STORAGE_LIMIT, records: this.data ? this.data.results.filter(r => !r.deleted_at).length : 0 };
  },
  saveQueue() { try { localStorage.setItem(LSQ, JSON.stringify([...this.queue])); } catch (e) {} },
  // 記録（論理削除したものを除く）。shot＝保存のコード、player＝選手ID で絞りこむ
  results({ shot, player } = {}) {
    return this.data.results.filter(r => !r.deleted_at && (!shot || r.shot === shot) && (!player || r.player_id === player));
  },
  add(r) {
    const y = migrateResult({ ...r, sv: DATA_V }, this.data.self.id);
    y.updated = Date.now(); this.data.results.push(y);
    // 件数の上限は設けない（v2.3.0。黙って古い記録を消さない）。容量が足りなくなる前に画面で知らせる（usage()）
    // 保存できなかった記録は画面の中にも残さない（残すと、押し直したときに同じ記録が2件になる。v2.4.0）
    if (!this.saveLocal()) { this.data.results = this.data.results.filter(x => x.id !== y.id); return false; }
    this.enqueue(y.id, 'put'); return true;
  },
  // 消すときは「消した日時」を入れる（完全には消さない。schema.md 2章）
  // 中身（数値・メモ）は消して「消した印」だけを残す。中身ごと残すと、消しても端末の空きが増えない（v2.4.0）
  remove(id) {
    const r = this.data.results.find(x => x.id === id); if (!r) return false;
    const y = { id, sv: DATA_V, legacy_id: r.legacy_id, player_id: r.player_id, analyzed_on: r.analyzed_on, analyzed_at: r.analyzed_at, shot: r.shot, hand: r.hand, score: null, checks: {}, metrics: {}, metrics_v: r.metrics_v, updated: Date.now(), deleted_at: Date.now() };
    return this.replace(id, y, 'del');
  },
  update(id, patch) { const r = this.data.results.find(x => x.id === id); return !!r && this.replace(id, { ...r, ...patch, updated: Date.now() }, 'put'); },
  // 1件を入れかえて保存する。保存できなければ元に戻して false
  replace(id, y, op) {
    const put = v => { this.data.results = this.data.results.map(x => (x.id === id ? v : x)); }, old = this.data.results.find(x => x.id === id);
    put(y); if (!this.saveLocal()) { put(old); return false; }
    this.enqueue(id, op); return true;
  },
  // バックアップの取り込み：どの版のファイルでも変換して足し合わせる（同じIDは増やさない）
  // 同じIDは新しいほうの内容にする。この端末で消した記録がファイルに残っていれば戻す（まちがえて消したときのため。v2.4.0）
  // 返り値：{ ok, added, updated, restored }。端末に保存できなかったら ok=false で、取り込む前に戻す
  // 別の端末のバックアップ（機種変更など）：この端末の「自分」にまだ記録が無ければ、あちらの「自分」と1人チームを引き継ぐ。
  // この端末にも「自分」の記録があるときは、あちらの「自分」の記録をこの端末の「自分」に付け替える（1人チームは1つにまとめる）
  importBackup(src) {
    src = src && typeof src === 'object' ? src : {};
    const d = this.data, os = src.self && src.self.id, keep = JSON.stringify(d), n = { ok: true, added: 0, updated: 0, restored: 0 }, ops = [];
    if (os && os !== d.self.id) {
      const mine = d.results.some(r => r.player_id === d.self.id);
      if (!mine && !d.solo.remote) {
        const old = d.self.id; d.self = { ...src.self }; d.solo = src.solo && src.solo.team_id ? { ...src.solo, player_id: d.self.id } : makeSolo(d.self.id);
        if (d.curPlayer === old) d.curPlayer = d.self.id;
      } else {
        src = JSON.parse(JSON.stringify(src));
        for (const r of Array.isArray(src.results) ? src.results : []) if (r.player_id === os) r.player_id = d.self.id;
        if (!d.self.name && src.self.name) d.self.name = src.self.name;
      }
    }
    const m = migrateStore(src, this.data.self.id), at = new Map(this.data.results.map((r, i) => [r.id, i]));
    for (const r of m.data.results) {
      const i = at.get(r.id), my = this.data.results[i];
      if (i === undefined) { at.set(r.id, this.data.results.push(r) - 1); if (!r.deleted_at) n.added++; }
      else if (my.deleted_at && !r.deleted_at) { this.data.results[i] = { ...r, updated: Date.now() }; n.restored++; }
      else if (!r.deleted_at && (r.updated || 0) > (my.updated || 0)) { this.data.results[i] = r; n.updated++; }
      else continue;
      ops.push([r.id, r.deleted_at ? 'del' : 'put']);
    }
    this.data.results.sort((a, b) => (a.analyzed_at || 0) - (b.analyzed_at || 0));
    for (const k of ['qlog', 'labels', 'impactLog', 'runs']) { const h = new Set(this.data[k].map(x => JSON.stringify(x))); for (const x of m.data[k]) if (!h.has(JSON.stringify(x))) { this.data[k].push(x); h.add(JSON.stringify(x)); } }
    for (const [sh, o] of Object.entries(m.data.overrides || {})) { const d = (this.data.overrides[sh] = this.data.overrides[sh] || {}); for (const [v, mm] of Object.entries(o || {})) { d[v] = d[v] || {}; for (const [k, r] of Object.entries(mm || {})) if (!d[v][k]) d[v][k] = r; } }
    if (src.roster && !this.data.roster) this.data.roster = src.roster;
    if (!this.saveLocal()) { for (const k of Object.keys(this.data)) delete this.data[k]; Object.assign(this.data, JSON.parse(keep)); return { ok: false, added: 0, updated: 0, restored: 0 }; }
    for (const [id, op] of ops) this.enqueue(id, op);
    return n;
  },
  // create_solo_team の戻りのIDに合わせる（チームID・選手IDが端末と違えば付け替える）
  adoptSolo(ret) {
    const d = this.data, { team_id, player_id } = soloIds(ret), old = d.self.id;
    if (team_id) d.solo.team_id = team_id;
    if (player_id && player_id !== old) {
      for (const r of d.results) if (r.player_id === old) { r.player_id = player_id; r.updated = Date.now(); if (this.mode !== 'local') this.queue.set(r.id, r.deleted_at ? 'del' : 'put'); }
      d.self.id = player_id; if (d.curPlayer === old) d.curPlayer = player_id; this.saveQueue();
    }
    d.solo.player_id = d.self.id; d.solo.remote = true; this.saveLocal();
    return { team_id: d.solo.team_id, player_id: d.self.id, changed: !!(player_id && player_id !== old) };
  },
  enqueue(id, op) { if (this.mode === 'local') return; this.queue.set(id, op); this.saveQueue(); clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 600); },
  async flush() {
    if (this.mode !== 'cloud' || !this.remote || this.busy) return; this.busy = true;
    try { while (this.queue.size) { const [id, op] = this.queue.entries().next().value; const r = this.data.results.find(x => x.id === id);
      if (r && r.player_id === this.data.self.id && !this.data.solo.remote) { this.adoptSolo(await this.remote.ensureSolo(this.data, this.defaultName, this.data.self.hand)); }
      if (op === 'del') await this.remote.del(id); else if (r) await this.remote.put(r, this.data);
      if (this.queue.get(id) === op) this.queue.delete(id); this.saveQueue(); } }
    catch (e) { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), navigator.onLine === false ? 30000 : 3000); }
    this.busy = false;
  },
  async start() {
    try { if (await SupabaseDb.init()) this.remote = SupabaseDb; } catch (e) {}
    if (!this.remote) { this.mode = 'local'; this.queue.clear(); this.saveQueue(); return; }
    this.mode = 'cloud'; this.flush();
  },
};
addEventListener('online', () => Store.flush());
addEventListener('storage', e => { if (e.key === LSK && Store.data && Store.merge() && Store.onChange) Store.onChange(); });
