// ID と日付の小さな道具（選手ノートの js/core.js と同じ作り方。どのアプリで作っても同じ結果になる）
// 新しい記録に使う、ランダムな UUID
export function newId() {
  try { if (crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  const r = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return r() + r() + '-' + r() + '-4' + r().slice(1) + '-' + ((8 + Math.floor(Math.random() * 4)).toString(16)) + r().slice(1) + '-' + r() + r() + r();
}
// 文字から、いつも同じ UUID を作る（古い ID の変換に使う。どの端末で変換しても同じ結果）
export function detUUID(str) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) { const k = str.charCodeAt(i); h1 = h2 ^ Math.imul(h1 ^ k, 597399067); h2 = h3 ^ Math.imul(h2 ^ k, 2869860233); h3 = h4 ^ Math.imul(h3 ^ k, 951274213); h4 = h1 ^ Math.imul(h4 ^ k, 2716044179); }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067); h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233); h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213); h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  const x = [h1 ^ h2 ^ h3 ^ h4, h2 ^ h1, h3 ^ h1, h4 ^ h1].map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
  return x.slice(0, 8) + '-' + x.slice(8, 12) + '-8' + x.slice(13, 16) + '-' + ((parseInt(x[16], 16) & 3) | 8).toString(16) + x.slice(17, 20) + '-' + x.slice(20, 32);
}
export const isUUID = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(s || ''));
const pad = n => String(n).padStart(2, '0');
// 端末の暦で「YYYY-MM-DD」
export const ymd = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
