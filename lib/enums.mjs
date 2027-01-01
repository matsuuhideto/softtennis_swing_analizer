// 値の辞書：データに入る決まった値（英字のコード）と、画面の表示名（翻訳辞書の原文）の対応
// ・データには必ずコードを入れ、画面にはコードから引いた表示名を出す（label(グループ, コード)）
// ・コードは決めたら変えない（docs/data-mapping.md 1章）。schema.md 版5.3 の12章「値の辞書」と同じ書き方
import { $t } from './i18n.mjs?v=49ea52bb';

// 種目：アプリの中の呼び名（A.SHOTS のキー）と、保存するコード
export const SHOT_CODE = { fore: 'fore', back: 'back', serveO: 'serve_over', serveC: 'serve_cut' };
export const SHOT_FROM_CODE = Object.fromEntries(Object.entries(SHOT_CODE).map(([k, v]) => [v, k]));

// 表示名（原文）。$t() で選んだ言語の言葉になる
const NAMES = {
  shot: { fore: 'フォアハンド', back: 'バックハンド（片手）', serve_over: 'サーブ（オーバーヘッド）', serve_cut: 'サーブ（カット）' },
  hand: { right: '右利き', left: '左利き' },
  view: { front: '正面', back_view: '後ろ', side: '横' },
  kind: { own: '自チーム', rival: '相手', '': '未分類' },
  pos: { back: '後衛', front: '前衛', all: 'オールラウンド' },
};
export function label(group, code) {
  const g = NAMES[group]; if (!g) return String(code ?? '');
  const s = g[code ?? '']; return s ? $t(s) : String(code ?? '');
}
// 一覧（選ぶ画面などで使う）
export const codes = group => Object.keys(NAMES[group] || {});
