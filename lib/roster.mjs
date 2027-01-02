// 選手名簿：選手ノートの「スコアノート用の名簿」（JSON）を読み込む（選手ノート docs/data-mapping.md 6章の形）
// ・選手ID（名簿の id）をそのまま swing_results.player_id に使う
// ・区分が own（自チーム）の選手だけを残す（rival・未分類は読み込まない＝端末にも残さない）
// ・名簿は端末の中だけに置く（players 表は読むだけ。将来クラウドから読むときも同じ形にそろえる）
// ・このファイルだけは、版2の名簿に入っていた日本語の区分（「自分」「チームメイト」「ライバル」）を読むために日本語を書いている
//   （tools/check-i18n.mjs の直書きチェックの対象外）
import { isUUID } from './ids.mjs?v=02d65468';

const LEGACY_KIND = { '自分': 'own', 'チームメイト': 'own', 'ライバル': 'rival' };
const HAND = { right: 'right', left: 'left', R: 'right', L: 'left', '右': 'right', '左': 'left' };

// 名簿の JSON（文字でもオブジェクトでも）→ { players: [...], skipped } 。形が違えば例外
export function parseRoster(input) {
  const j = typeof input === 'string' ? JSON.parse(input) : input;
  if (!j || j.kind !== 'roster' || !Array.isArray(j.players)) throw new Error('not a roster');
  const players = []; let skipped = 0;
  for (const p of j.players) {
    if (!p || !isUUID(p.id)) { skipped++; continue; }
    const kind = LEGACY_KIND[p.kind] || p.kind || null;
    if (kind !== 'own') { skipped++; continue; }
    players.push({ id: p.id, name: String(p.name || ''), team: String(p.team || ''), grade: p.grade == null ? '' : String(p.grade),
      hand: HAND[p.hand] || null, pos: p.pos || null, is_self: !!p.is_self });
  }
  return { app: j.app || '', v: j.v || 1, players, skipped };
}
