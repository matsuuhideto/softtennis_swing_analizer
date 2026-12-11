ソフトテニス スイング解析（PWA版）
==================================

スマートフォンのホーム画面に追加して、アプリとして使えるWeb版です。
動画の解析はすべて端末内で行われ、動画が外部に送信されることはありません。
一度オンラインで解析すると、AIモデルが端末に保存され、2回目以降はオフライン（電波のないコート）でも解析できます。

■ 公開方法（どれか1つ）
PWAとして動かすには、HTTPSのWebサイトに置く必要があります。このフォルダ（swing-pwa）の中身をそのままアップロードしてください。

 1) Netlify Drop（いちばん簡単・無料）
    https://app.netlify.com/drop を開き、swing-pwa フォルダをドラッグ＆ドロップ
    → 表示された https://〜.netlify.app のURLが、アプリのURLになります
    ※ そのままでは一時公開です。無料アカウントを作ると、URLを残せます。

 2) GitHub Pages
    新しいリポジトリに swing-pwa の中身を置き、Settings → Pages で公開

 3) 自社のWebサーバー
    HTTPSで配信できる場所に置くだけで動きます（サーバー側の処理は不要）。
    .wasm は application/wasm、.webmanifest は application/manifest+json で配信されるように設定してください。

■ スマホへのインストール
 ・iPhone（Safari）：URLを開く → 共有ボタン（□↑）→「ホーム画面に追加」
 ・Android（Chrome）：URLを開く → 画面上部の「インストール」ボタン、またはメニュー →「アプリをインストール」
 インストール後、オンラインの状態で一度解析を実行してください（AIモデル約10〜20MBが保存されます）。

■ 更新するとき
 ファイルを差し替えたら、sw.js 1行目付近の VERSION（例：'swing-v1'）を 'swing-v2' のように変更してからアップロードしてください。
 利用者の端末で、古い保存版が新しい版に入れ替わります。

■ 保存について
 ・レポート・CSV・骨格つき動画は、スマホでは共有シート（写真に保存・ファイルに保存・LINE等）から保存できます。
 ・練習記録はそのスマホのブラウザ内に保存されます。アプリを削除すると記録も消えます。

■ ファイル構成
 index.html              アプリ本体
 manifest.webmanifest    PWAの設定（名前・アイコン・色）
 sw.js                   オフライン用のService Worker
 icons/                  アプリアイコン
 lib/                    解析ロジック（analysis.mjs）とMediaPipe
 wasm/                   MediaPipeの実行ファイル
 models/                 姿勢推定AIモデル（標準：full、高速：lite）
 THIRD_PARTY_NOTICES.txt / LICENSE-Apache-2.0.txt   利用ソフトウェアのライセンス表記
