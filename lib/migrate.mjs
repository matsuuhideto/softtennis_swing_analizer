// 古い形の記録を、いまの形（版2：schema.md 版5.3 の swing_results に合わせた形）に変換する
// ・何度実行しても同じ結果（古い ID からは決まった UUID を作る）
// ・変換前のデータは store.mjs が端末の fh-swing-v1-before-v2 に残す
// ・このファイルは、古い記録の日付の書き方（「2026/11/20 9:05」）を読むためだけに数字の並びを扱う（日本語の直書きはない）
import { detUUID, isUUID, ymd } from './ids.mjs?v=4fb2e0c9';
import { SHOT_CODE, SHOT_FROM_CODE } from './enums.mjs?v=4fb2e0c9';

export const DATA_V = 2; // 端末の記録の形の版（docs/data-mapping.md 6章）

// 重点チェックの点数の平均（四捨五入。点数のない項目は除く。1つもなければ null）＝ swing_results.score
export function overallScore(checks) {
  const v = Object.values(checks || {}).filter(x => typeof x === 'number' && Number.isFinite(x));
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

// 版1の日付の文字（「2026/11/20 9:05」「2026/11/20 09:05」）を時刻（ミリ秒）に
function parseLegacyDate(s) {
  const m = String(s || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})(?:\D+(\d{1,2})\D+(\d{1,2}))?/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  return Number.isFinite(d.getTime()) ? d.getTime() : null;
}

// 指標の定義の版が無い記録（v2.2.0 より前）：重点チェックの印に「@2」（目線の測り直し後）があれば2、無ければ1
export function inferMetricsV(r) {
  const sig = r && r.metrics && r.metrics.check_sigs;
  return sig && Object.values(sig).some(v => /@2\b/.test(String(v))) ? 2 : 1;
}

// 版1（sessions の1件）→ 版2（results の1件）
export function sessionToResult(s, selfId) {
  const legacy = String(s.id ?? '');
  // 版1の ID は保存した瞬間の Date.now()。そのまま解析した時刻として使う（無ければ日付の文字から）
  const t = /^\d{12,14}$/.test(legacy) ? +legacy : parseLegacyDate(s.date) ?? Date.now();
  const checks = s.checks && typeof s.checks === 'object' ? { ...s.checks } : {};
  const metrics = {};
  for (const k of ['front', 'side']) if (s.views && s.views[k]) metrics[k] = JSON.parse(JSON.stringify(s.views[k]));
  if (s.ckT) metrics.check_sigs = { ...s.ckT };
  return {
    id: isUUID(legacy) ? legacy : detUUID('swing-result｜' + legacy),
    sv: DATA_V,
    legacy_id: isUUID(legacy) ? undefined : legacy,
    player_id: s.player_id || selfId || null,
    analyzed_on: ymd(t),
    analyzed_at: t,
    shot: SHOT_CODE[s.shot || 'fore'] || s.shot || 'fore',
    hand: s.hand === 'left' ? 'left' : 'right',
    score: overallScore(checks),
    checks,
    metrics,
    metrics_v: inferMetricsV({ metrics }),
    goal: s.goal || '', next: s.next || '', memo: s.memo || '',
    created: t, updated: t, deleted_at: null,
  };
}

// どの版の記録でも、いまの版にする（版2はそのまま。足りない項目だけ補う）
export function migrateResult(r, selfId) {
  if (!r || typeof r !== 'object') return null;
  if ((r.sv || 1) < 2) return sessionToResult(r, selfId);
  const y = { ...r };
  if (!y.player_id) y.player_id = selfId || null;
  if (!y.analyzed_on && y.analyzed_at) y.analyzed_on = ymd(y.analyzed_at);
  if (SHOT_FROM_CODE[y.shot] === undefined && SHOT_CODE[y.shot]) y.shot = SHOT_CODE[y.shot];
  if (y.score === undefined) y.score = overallScore(y.checks);
  if (y.deleted_at === undefined) y.deleted_at = null;
  if (!Number.isInteger(y.metrics_v)) y.metrics_v = inferMetricsV(y);
  return y;
}

// 端末の記録全体（fh-swing-v1 の中身）を、いまの形にする。返り値：{ data, changed, converted }
export function migrateStore(raw, selfId) {
  const data = raw && typeof raw === 'object' ? JSON.parse(JSON.stringify(raw)) : {};
  for (const k of ['qlog', 'labels', 'impactLog', 'runs']) if (!Array.isArray(data[k])) data[k] = []; // runs：動画ごとの解析の記録（再発注意の数え方に使う。v2.5.0）
  if (!data.overrides || typeof data.overrides !== 'object') data.overrides = {};
  const res = new Map((Array.isArray(data.results) ? data.results : []).map(r => migrateResult(r, selfId)).filter(Boolean).map(r => [r.id, r]));
  let converted = 0;
  for (const s of Array.isArray(data.sessions) ? data.sessions : []) {
    const r = sessionToResult(s, selfId);
    if (!res.has(r.id)) { res.set(r.id, r); converted++; }
  }
  const changed = (data.sv || 1) < DATA_V || Array.isArray(data.sessions) || (Array.isArray(raw && raw.results) && raw.results.some(r => r && !Number.isInteger(r.metrics_v)));
  delete data.sessions;
  data.results = [...res.values()].sort((a, b) => (a.analyzed_at || 0) - (b.analyzed_at || 0));
  data.sv = DATA_V;
  return { data, changed, converted };
}
