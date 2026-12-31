// ソフトテニス スイング解析 Service Worker
// アプリ本体は最初に保存し、AIモデルとWASMは初回の解析時に保存する（2回目以降はオフラインで動作）
const VERSION = 'swing-v23';
const CORE = ['./', './index.html', './manifest.webmanifest', './lib/analysis.mjs', './lib/capture.mjs', './lib/motion.mjs', './lib/annotate.mjs', './lib/zip.mjs', './lib/racket.mjs', './lib/racket-db.mjs', './lib/three.mjs', './lib/three-ui.mjs', './lib/compare.mjs', './lib/peerjs.min.js', './lib/vision_bundle.mjs',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
// 同じドメイン（github.io）のほかのアプリの保存分は消さない。消すのは、このアプリの古い版だけ
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('swing-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 画面の読み込み：ネット優先（更新を反映）、つながらなければ保存版
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(VERSION).then(c => c.put('./index.html', cp)); return r; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  // 同じサイトのファイル（AIモデル・WASMなど）：保存版優先、なければ取得して保存
  if (url.origin === location.origin) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); }
      return r;
    })));
    return;
  }
  // Googleフォント：保存版を返しつつ裏で更新
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(VERSION).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(r => { c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })));
  }
});
