// ソフトテニスラケット仕様表（2026-12-16 版）
// 出典：各メーカーの公式サイト・公式オンラインショップの製品ページ（2026-12-16 確認）。値はメーカー公称値。
// mm＝全長、face＝フェイス面積（平方インチ）。ミズノの品番は色・サイズを除いた先頭8文字（例：63JTN6A3）。
// 公式ページに全長の記載がないモデル（例：ヨネックス エアライド、ミズノの2027年春夏モデル・TOURモデル）は未収録。
// 新モデル発売時に更新すること（担当・手順は運用ルールで定める）。
export const RACKET_DB_VERSION = '2026-12-16';
export const RACKET_DB = [
  { maker: 'ヨネックス', name: "ジオブレイク50S", code: "02GB50S", mm: 695, face: 90, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ5S", code: "02VR5S", mm: 690, face: 90, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ジオブレイク80S", code: "02GB80S", mm: 690, face: 85, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ7V", code: "02VR7V", mm: 685, face: 90, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ジオブレイク70V", code: "02GB70V", mm: 685, face: 90, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ7バーサス", code: "02VR7VS", mm: 690, face: 90, role: "オールラウンド", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ソア", code: "SOAR-1", mm: 690, face: 90, role: "", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ7S", code: "02VR7S", mm: 690, face: 90, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ジオブレイク70S", code: "02GB70S", mm: 690, face: 90, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ジオブレイク50V", code: "02GB50V", mm: 690, face: 90, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ8V", code: "VR8V", mm: 685, face: 85, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ8V", code: "02VR8V", mm: 685, face: 85, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ジオブレイク70Vステア", code: "02GB7V-S", mm: 685, face: 90, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ7Sステア", code: "VR7S-S", mm: 690, face: 90, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ8S", code: "02VR8S", mm: 690, face: 85, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ5バーサス", code: "02VR5VS", mm: 690, face: 90, role: "オールラウンド", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ジオブレイク80V", code: "02GB80V", mm: 680, face: 90, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "エースゲート66", code: "ACE66G", mm: 660, face: 95, role: "", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ナノフォース8Vレブ", code: "NF8VR", mm: 690, face: 90, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ジオブレイク70バーサス", code: "02GB70VS", mm: 690, face: 90, role: "オールラウンド", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ジオブレイク70Sステア", code: "02GB7S-S", mm: 690, face: 90, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "カーボネックス クラウン", code: "CABCRW", mm: 695, face: 90, role: "", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "エースゲート59", code: "ACE59G", mm: 590, face: 95, role: "", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ジオブレイク50バーサス", code: "02GB50VS", mm: 695, face: 90, role: "オールラウンド", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ7バーサス", code: "VR7VS", mm: 690, face: 90, role: "オールラウンド", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ジオブレイク80G", code: "02GB80G", mm: 695, face: 85, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ8S", code: "VR8S", mm: 690, face: 85, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ7S", code: "VR7S", mm: 690, face: 90, role: "後衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ5V", code: "02VR5V", mm: 685, face: 90, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ドクタースキル", code: "DRSKG", mm: 690, face: 50, role: "", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ7V", code: "VR7V", mm: 685, face: 90, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "ボルトレイジ7Vステア", code: "VR7V-S", mm: 685, face: 90, role: "前衛", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ヨネックス', name: "エースゲート63", code: "ACE63G", mm: 630, face: 95, role: "", src: 'official', ref: 'ヨネックス公式オンラインショップ', note: '' },
  { maker: 'ミズノ', name: "デュアルストライク V-50", code: "63JTN6C5", mm: 690, face: 90, role: "前衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2026年秋冬" },
  { maker: 'ミズノ', name: "デュアルストライク VS-50", code: "63JTN6C7", mm: 690, face: 90, role: "オールラウンド", src: 'official', ref: 'ミズノ公式オンライン', note: "2026年秋冬" },
  { maker: 'ミズノ', name: "アクロスピード VS-05", code: "63JTN6A7", mm: 690, face: 90, role: "オールラウンド", src: 'official', ref: 'ミズノ公式オンライン', note: "2026年春夏" },
  { maker: 'ミズノ', name: "アクロスピード V-01", code: "63JTN6A3", mm: 685, face: 90, role: "前衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2026年春夏" },
  { maker: 'ミズノ', name: "アクロスピード S-01", code: "63JTN6A4", mm: 690, face: 90, role: "後衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2026年春夏" },
  { maker: 'ミズノ', name: "テクニクス", code: "63JTN677", mm: 685, face: 95, role: "エントリー", src: 'official', ref: 'ミズノ公式オンライン', note: "2026年春夏" },
  { maker: 'ミズノ', name: "アクロスピード V-05", code: "63JTN6A5", mm: 690, face: 90, role: "前衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2026年春夏" },
  { maker: 'ミズノ', name: "アクロスピード S-05", code: "63JTN6A6", mm: 695, face: 90, role: "後衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2026年春夏" },
  { maker: 'ミズノ', name: "アクロスピード V-PRO", code: "63JTN5A1", mm: 685, face: 85, role: "前衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年春夏" },
  { maker: 'ミズノ', name: "アクロスピード S-PRO", code: "63JTN5A2", mm: 690, face: 85, role: "後衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年春夏" },
  { maker: 'ミズノ', name: "ディーフォース LIGHT", code: "63JTN440", mm: 700, face: 95, role: "エントリー", src: 'official', ref: 'ミズノ公式オンライン', note: "2024年秋冬" },
  { maker: 'ミズノ', name: "ネクスノヴァ 65", code: "63JTN476", mm: 650, face: 95, role: "ジュニア", src: 'official', ref: 'ミズノ公式オンライン', note: "2024年秋冬" },
  { maker: 'ミズノ', name: "ディーフォース Vツアー", code: "63JTN441", mm: 680, face: 90, role: "前衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2024年秋冬" },
  { maker: 'ミズノ', name: "ディーフォース V-10", code: "63JTN543", mm: 685, face: 90, role: "前衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年秋冬" },
  { maker: 'ミズノ', name: "ディーフォース S-10", code: "63JTN544", mm: 690, face: 90, role: "後衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年秋冬" },
  { maker: 'ミズノ', name: "ディーフォース VS-10", code: "63JTN547", mm: 690, face: 90, role: "オールラウンド", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年秋冬" },
  { maker: 'ミズノ', name: "ディーフォース V-50", code: "63JTN556", mm: 690, face: 90, role: "前衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年春夏" },
  { maker: 'ミズノ', name: "ディーフォース VS-50", code: "63JTN557", mm: 690, face: 90, role: "オールラウンド", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年春夏" },
  { maker: 'ミズノ', name: "ディーフォース S-50", code: "63JTN566", mm: 695, face: 90, role: "後衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年春夏" },
  { maker: 'ミズノ', name: "テクニクス", code: "63JTN575", mm: 685, face: 95, role: "エントリー", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年春夏" },
  { maker: 'ミズノ', name: "アクロスピード S-05", code: "63JTN5A6", mm: 695, face: 90, role: "後衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年" },
  { maker: 'ミズノ', name: "アクロスピード V-01", code: "63JTN5A3", mm: 685, face: 90, role: "前衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年春夏" },
  { maker: 'ミズノ', name: "アクロスピード S-01", code: "63JTN5A4", mm: 690, face: 90, role: "後衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2025年春夏" },
  { maker: 'ミズノ', name: "ディーフォース V-10", code: "63JTN443", mm: 685, face: 90, role: "前衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2024年秋冬" },
  { maker: 'ミズノ', name: "ディーフォース V-50", code: "63JTN356", mm: 690, face: 90, role: "前衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2023年春夏" },
  { maker: 'ミズノ', name: "アクロスピード S-PRO", code: "63JTN4A2", mm: 690, face: 85, role: "後衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2024年春夏" },
  { maker: 'ミズノ', name: "ディオス プロX", code: "63JTN360", mm: 690, face: 85, role: "後衛", src: 'official', ref: 'ミズノ公式オンライン', note: "2023年春夏" },
  { maker: 'ゴーセン', name: "AXTHIES 300 Lite", code: "SRA3L", mm: 690, face: null, role: '', src: 'official', ref: 'ゴーセン公式サイト', note: "軽量" },
  { maker: 'ゴーセン', name: "AXTHIES 100", code: "SRA1", mm: 700, face: null, role: '', src: 'official', ref: 'ゴーセン公式サイト', note: "アルミ" },
];

const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s\-・（）()]/g, '');
export function searchRackets(q, maker, custom = []) {
  const all = [...custom.map(r => ({ ...r, src: 'user' })), ...RACKET_DB];
  const n = norm(q);
  // 品番は、色・サイズまで含めた長い品番（例：63JTN6A332）で入力されても見つかるようにする
  return all.filter(r => (!maker || r.maker === maker) && (!n || norm(r.name).includes(n) || norm(r.code).includes(n) || (norm(r.code).length >= 5 && n.startsWith(norm(r.code)))));
}
