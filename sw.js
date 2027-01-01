/* ソフトテニス スイング解析 - Service Worker
   VERSION・ASSETS の末尾とファイルの一覧は、build-pwa-swing.sh が自動で入れる（手で変えない） */
const VERSION = 'swing-app-4462427b';     // 画面と部品（版ごとに1組）
const ASSETS = 'swing-assets-149b14aa';  // AIモデル・WASM・大きいライブラリ（中身が同じなら、版が上がっても取り直さない）
const FONTS = 'swing-fonts';
const SHELL = ['./', './index.html', './manifest.webmanifest', './lib/analysis.mjs?v=4462427b', './lib/annotate.mjs?v=4462427b', './lib/capture.mjs?v=4462427b', './lib/compare.mjs?v=4462427b', './lib/enums.mjs?v=4462427b', './lib/i18n.mjs?v=4462427b', './lib/ids.mjs?v=4462427b', './lib/migrate.mjs?v=4462427b', './lib/motion.mjs?v=4462427b', './lib/pick.mjs?v=4462427b', './lib/racket-db.mjs?v=4462427b', './lib/racket.mjs?v=4462427b', './lib/roster.mjs?v=4462427b', './lib/store.mjs?v=4462427b', './lib/three-ui.mjs?v=4462427b', './lib/three.mjs?v=4462427b', './lib/zip.mjs?v=4462427b', './lib/i18n/en.mjs?v=4462427b', './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'];
const BIG = ['./lib/peerjs.min.js', './lib/vision_bundle.mjs'];
const isAsset = p => /\/(models|wasm)\//.test(p) || /\/lib\/(peerjs\.min\.js|vision_bundle\.mjs)$/.test(p);
const fresh = u => new Request(u, { cache: 'reload' });

// 足りないものだけを取る（1組のうち1つでも取れなければ、何も切りかえない）
const heal = async () => {
  const c = await caches.open(VERSION), a = await caches.open(ASSETS);
  if (!(await Promise.all(SHELL.map(u => c.match(u)))).every(Boolean)) await c.addAll(SHELL.map(fresh));
  for (const u of BIG) if (!(await a.match(u))) await a.add(fresh(u));
};
// 前の公開版（swing-v23 など）が端末に保存した AIモデル・WASM を引っ越す（数十MBを取り直さず、圏外でもそのまま解析できるように）
const moveAssets = async keys => {
  const a = await caches.open(ASSETS);
  for (const k of keys.filter(k => /^swing-v\d+$/.test(k))) {
    const old = await caches.open(k);
    for (const req of await old.keys()) if (isAsset(new URL(req.url).pathname) && !(await a.match(req))) await a.put(req, await old.match(req));
  }
};
self.addEventListener('install', e => { e.waitUntil(heal().then(() => self.skipWaiting())); });
// 同じドメイン（github.io）のほかのアプリの保存分は消さない。消すのは自分の古い版だけ
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(async keys => {
    await moveAssets(keys).catch(() => {}); // 空きが足りなくて引っ越せないときは、次の解析のときに取り直す
    await Promise.all(keys.filter(k => k.startsWith('swing-') && ![VERSION, ASSETS, FONTS].includes(k)).map(k => caches.delete(k)));
  }).then(() => self.clients.claim()));
});

const saved = req => caches.open(VERSION).then(c => c.match(req));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 画面本体：ネット優先（GitHub Pages の10分間の一時保存は使わず、最新版を確かめる）、つながらなければ保存済みの1組を使う
  if (req.mode === 'navigate') {
    const net = fetch(req, { cache: 'no-cache' });
    e.waitUntil(net.then(heal).catch(() => {}));
    e.respondWith(net.catch(() => saved('./index.html').then(r => r || Response.error())));
    return;
  }
  // Google Fonts：保存済みを先に使い、裏で更新（オフラインでも同じ文字で表示）
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit || Response.error());
      return hit || net;
    })));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // AIモデル・WASM：保存済み優先、なければ取って保存する（最初の解析のとき。保存できなくても解析は続ける）
  if (isAsset(url.pathname)) {
    e.respondWith(caches.open(ASSETS).then(c => c.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok) e.waitUntil(c.put(req, r.clone()).catch(() => {}));
      return r;
    }))));
    return;
  }
  // 同じサイトのファイル：保存済み優先。部品には版（?v=）が付くので、古いものは混ざらない
  e.respondWith(saved(req).then(hit => hit || fetch(req)));
});
