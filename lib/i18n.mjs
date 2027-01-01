// 多言語化のしくみ（原文キー方式）
// ・画面の文言は日本語の原文を $t('原文') で呼び出す。日本語ではそのまま、ほかの言語では辞書の訳を返す。
// ・差し込みは {$0} {$1} …：$t('解析完了：{$0}コマ', n)。訳文では語順に合わせて位置を入れ替えてよい。
// ・言語を足すとき：lib/i18n/<言語コード>.mjs に { '原文': '訳', … } を書き、下の LANGS に1行足す。
//   訳のない原文は日本語のまま表示される（抜けは i18n-template.json と照らして確認）。
// ・言語を切り替えるとページを読み込み直す（文言は読み込み時に決まるため）。
export const LANGS = [
  { code: 'ja', name: '日本語', load: null },
  { code: 'en', name: 'English', load: () => import('./i18n/en.mjs?v=49ea52bb') }, // 仮訳
  // { code: 'ko', name: '한국어', load: () => import('./i18n/ko.mjs?v=49ea52bb') },
  // { code: 'zh-TW', name: '繁體中文', load: () => import('./i18n/zh-TW.mjs?v=49ea52bb') },
];
const KEY = 'fh-lang';
function pick() {
  // 最初は端末の言語に関係なく日本語。画面の下で選んだ言語だけを覚える（全アプリ共通の決まり。v2.4.0）
  let want = null;
  try { want = localStorage.getItem(KEY); } catch (e) {}
  if (!want) return 'ja';
  const hit = LANGS.find(l => l.code === want) || LANGS.find(l => l.code.split('-')[0] === String(want).split('-')[0]);
  return hit ? hit.code : 'ja';
}
export let LANG = pick();
let DICT = null;
// 辞書の読み込み（モジュールの最上位で await されるので、ほかのモジュールより先に終わる）
{
  const L = LANGS.find(l => l.code === LANG);
  if (L && L.load) { try { DICT = (await L.load()).default || null; } catch (e) { console.error('辞書を読み込めませんでした', e); DICT = null; } }
  // 品質確認用の疑似言語（?lang=qa）：訳した文言を ⟦ ⟧ で囲み、訳し漏れを見つける
  try { if (new URLSearchParams(location.search).get('lang') === 'qa') { LANG = 'qa'; DICT = new Proxy({}, { get: (_, k) => typeof k === 'string' ? '⟦' + k + '⟧' : undefined }); } } catch (e) {}
}
export function $t(src, ...args) {
  let s = src;
  if (DICT) { const v = DICT[src]; if (typeof v === 'string' && v) s = v; }
  return args.length ? s.replace(/\{\$(\d+)\}/g, (m, i) => { const v = args[+i]; return v === undefined || v === null ? '' : String(v); }) : s;
}
// 文と文をつなぐ（日本語・中国語は詰めて、ほかの言語は空白をはさむ）。文の途中をつなぐのには使わない（差し込みは {$0}）
export function joinS(...parts) { const p = parts.filter(x => x != null && x !== ''); return p.join(/^(ja|zh|qa)/.test(LANG) ? '' : ' '); }
export function setLang(code) { try { localStorage.setItem(KEY, code); } catch (e) {} location.reload(); }
// 日付・数値（言語に合わせた書き方）
const LOC = () => (LANG === 'qa' ? 'ja' : LANG);
export const fmtDate = (d, opt = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) => new Intl.DateTimeFormat(LOC(), opt).format(d);
export const fmtNum = (v, dp = 0) => new Intl.NumberFormat(LOC(), { minimumFractionDigits: dp, maximumFractionDigits: dp }).format(v);
// 静的なHTML（<template> の中も含む）の文言・属性を訳す
export function translateDom(root = document) {
  if (!DICT) return;
  const JP = /[\u3040-\u30ff\u4e00-\u9fff]/;
  const walk = node => {
    if (node.nodeType === 3) { const raw = node.nodeValue, k = raw.trim(); if (k && JP.test(k)) { const v = $t(k); if (v !== k) node.nodeValue = raw.replace(k, v); } return; }
    if (node.nodeType !== 1 && node.nodeType !== 11) return;
    if (node.nodeType === 1) {
      if (/^(SCRIPT|STYLE)$/.test(node.tagName)) return;
      for (const a of ['aria-label', 'title', 'placeholder', 'alt', 'content']) { const v = node.getAttribute && node.getAttribute(a); if (v && JP.test(v)) node.setAttribute(a, $t(v)); }
      if (node.tagName === 'TEMPLATE') walk(node.content);
    }
    for (const c of node.childNodes) walk(c);
  };
  walk(root === document ? document.documentElement : root);
  if (root === document) { document.documentElement.lang = LANG === 'qa' ? 'ja' : LANG; if (document.title && JP.test(document.title)) document.title = $t(document.title); }
}
