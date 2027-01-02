// フォアハンド スイング解析ロジック（UI非依存・純粋関数）
// frames: [{t:秒, lm:[[x,y,vis]*33] | null}]  x,y は 0..1 正規化座標
// W,H: 映像のピクセル寸法
import { $t } from './i18n.mjs?v=4fb2e0c9';

export const IDX = { nose: 0, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28 };

// 指標定義：range は暫定の目安（コーチ監修前）、tol はばらつきの許容幅（1σ）
// pri：重点チェック（A〜E）に使う指標。フォーム得点で2倍の重み。cons：範囲判定なしで一定さだけを評価
const FORE_METRICS = {
  side: [
    { k: 'footToContact', pri: 'B', label: $t('前足から打点までの前後距離'), unit: $t('胴長比'), dp: 2, range: [-0.15, 0.45], tol: 0.08,
      lo: $t('打点が踏み込んだ前足より後ろです（振り遅れ）。前足の横でとらえましょう。'), hi: $t('打点が前足よりかなり前です。体から離れて手打ちになっていないか確認を。'), help: $t('踏み込んだ前足（右利きは左足）の足首から手首までの前後距離。0付近＝前足の真横、プラス＝前足より前。') },
    { k: 'contactHeight', pri: 'D', label: $t('打点の高さ（腰基準）'), unit: $t('胴長比'), dp: 2, range: [0, 0.9], tol: 0.08,
      lo: $t('打点が腰より低いです。ボールが落ちすぎる前に、腰〜胸の高さで打ちましょう。'), hi: $t('打点が肩より高い位置です。もう少しボールを待ちましょう。'), help: $t('インパクト時の手首の高さ。0＝腰の高さ、1≒肩の高さ。') },
    { k: 'ballDrop', pri: 'D', ball: true, label: $t('インパクト直前のボールの落下'), unit: $t('胴長比/秒'), dp: 1, range: [0.3, 30], tol: 1.5, nocons: true,
      lo: $t('ボールが上がっている途中か頂点で打っています。落ちてくるのを待って打ちましょう。'), hi: '', help: $t('横の映像から動いている白いボールを検出し、インパクト直前0.25秒の上下の動きを測定（参考）。プラス＝落下中。検出できない球は「—」。') },
    { k: 'carry', pri: 'H', label: $t('インパクト後の前への運び'), unit: $t('胴長比'), dp: 2, range: [0.3, 3], tol: 0.1,
      lo: $t('インパクト後すぐに手首が止まる・巻き込んでいます。ターゲット方向へラケットを長く運びましょう。'), hi: '', help: $t('インパクトから0.2秒間に手首が打球方向へ進んだ距離。') },
    { k: 'carryAngle', pri: 'H', label: $t('フォロースルーの方向（上向き角）'), unit: '°', dp: 0, range: [10, 55], tol: 7,
      lo: $t('フォロースルーが水平すぎます。ターゲットへ運んだあと、少し上へ振り抜きましょう。'), hi: $t('インパクト直後にすぐ上へ振り上げています（こすり上げ）。ターゲット方向へ運ぶ時間を長く。'), help: $t('インパクト約0.1秒後までの手首の進む向き。0°＝水平にターゲットへ、90°＝真上。') },
    { k: 'eyeSide', pri: 'C', label: $t('目線の高さの上下動'), unit: $t('胴長比'), dp: 2, range: [0, 0.25], tol: 0.05, fall: 2, ver: 2,
      lo: '', hi: $t('構えからフィニッシュまでに目線の高さが上下しています。膝の曲げを保ち、頭の高さを一定に。'), help: $t('足元（接地している足）からの目の高さが、構え（インパクトの約1.5秒前）からインパクトの0.5秒後までにどれだけ上下したか。一瞬の誤検出は除いています。0.25は胴の長さの4分の1（約12cm）。') },
    { k: 'lean', pri: 'F', label: $t('インパクト時の上体の前後の傾き'), unit: '°', dp: 0, range: [-5, 20], tol: 4,
      lo: $t('上体が後ろに反り、軸が傾いています。'), hi: $t('前かがみになり、軸が傾いています。'), help: $t('腰→肩の線と鉛直線の角度。プラスが打球方向へ前傾。') },
    { k: 'forearm', pri: 'G', label: $t('インパクト時の前腕の傾き'), unit: '°', dp: 0, range: [-20, 20], tol: 6,
      lo: $t('手首が肘より下がり、ラケットヘッドが下がりやすい形です。手首と打点を平行にそろえましょう。'), hi: $t('手首が肘より上がっています。手首と打点を平行にそろえましょう。'), help: $t('肘→手首の線と水平線の角度。0°付近＝手首と打点が平行（ラケットが水平）に近い。ラケット自体は検出していません。') },
    { k: 'ballWrist', pri: 'G', ball: true, label: $t('ボールと手首の高さの差（参考）'), unit: $t('胴長比'), dp: 2, range: [-0.25, 0.25], tol: 0.08, nocons: true,
      lo: $t('ボールが手首より低い位置で当たっています。'), hi: $t('ボールが手首より高い位置で当たっています。'), help: $t('インパクト付近で検出したボールと手首の高さの差。0付近＝平行。検出できない球は「—」。') },
    { k: 'contactFront', label: $t('打点の前後位置（腰基準）'), unit: $t('胴長比'), dp: 2, range: [0.3, 1.0], tol: 0.12,
      lo: $t('打点が体に近く、振り遅れ気味です。'), hi: $t('打点が体からかなり前です。'), help: $t('腰の中心から手首までの前後距離。') },
    { k: 'elbow', label: $t('インパクト時の肘角度'), unit: '°', dp: 0, range: [100, 165], tol: 8,
      lo: $t('インパクトで肘が曲がりすぎ。ボールとの距離が近い可能性があります。'), hi: $t('肘が伸び切っています（ストレートアーム型なら問題なし）。'), help: $t('肩-肘-手首の角度。180°で真っすぐ。') },
    { k: 'knee', label: $t('テイクバック時の膝角度'), unit: '°', dp: 0, range: [110, 155], tol: 8,
      lo: $t('膝を曲げすぎています。'), hi: $t('膝の曲げが浅く、下半身のタメが作れていません。'), help: $t('腰-膝-足首の角度の最小値。') },
    { k: 'takeback', label: $t('テイクバックの深さ'), unit: $t('胴長比'), dp: 2, range: [0.6, 1.8], tol: 0.15,
      lo: $t('テイクバックが小さめです。'), hi: $t('テイクバックが大きすぎ、振り遅れの原因になります。'), help: $t('手首が腰の中心より後ろへ最も引かれた距離。') },
    { k: 'shift', label: $t('前方への体重移動'), unit: $t('胴長比'), dp: 2, range: [0.08, 0.6], tol: 0.06,
      lo: $t('体重移動が少なく後ろ重心です。'), hi: $t('前へ突っ込み気味です。'), help: $t('テイクバック→インパクトでの腰の前進量。') },
    { k: 'finish', label: $t('フィニッシュの高さ'), unit: $t('胴長比'), dp: 2, range: [-0.1, 1.4], tol: 0.15,
      lo: $t('フィニッシュが低めです。'), hi: '', help: $t('振り抜き後の手首の最高点と肩の高さの差。') },
  ],
  front: [
    { k: 'hipAtImpact', pri: 'A', label: $t('インパクト時の腰の向き'), unit: '°', dp: 0, range: [0, 35], tol: 8,
      lo: '', hi: $t('インパクトでまだ腰が横向きです。腰を回して体の正面で打ちましょう。'), help: $t('腰幅の見かけから推定した、正面からの回転角。0°＝カメラ（打球方向）に正対。') },
    { k: 'hipRot', pri: 'A', label: $t('テイクバック→インパクトの腰の回転量'), unit: '°', dp: 0, range: [20, 90], tol: 8,
      lo: $t('腰がほとんど回らないまま打っています。下半身から回転を始めましょう。'), hi: '', help: $t('テイクバックで最も横を向いた状態からインパクトまでに腰が回った角度（推定）。') },
    { k: 'footToContactSide', pri: 'E', label: $t('前足から打点までの横距離'), unit: $t('肩幅比'), dp: 2, range: null, cons: true, tol: 0.15,
      lo: '', hi: '', help: $t('正面から見た、踏み込んだ前足の足首から手首までの左右の距離。一定さを評価。') },
    { k: 'eyeFront', pri: 'C', label: $t('目線の高さの上下動（正面）'), unit: $t('胴長比'), dp: 2, range: [0, 0.25], tol: 0.05, fall: 2, ver: 2,
      lo: '', hi: $t('正面から見ても目線の高さが上下しています。頭の高さを一定に。'), help: $t('両足の平均からの目の高さが、構え（インパクトの約1.5秒前）からインパクトの0.5秒後までにどれだけ上下したか。カメラに近づいて大きく映る分と、一瞬の誤検出は除いています。0.25は胴の長さの4分の1（約12cm）。') },
    { k: 'shTurn', label: $t('肩の回旋（テイクバック）'), unit: '°', dp: 0, range: [60, 110], tol: 8,
      lo: $t('肩の回旋が浅めです。'), hi: $t('肩を回しすぎている可能性があります。'), help: $t('肩幅の見かけの縮み方から推定した回旋角。') },
    { k: 'hipTurn', label: $t('腰の回旋（テイクバック）'), unit: '°', dp: 0, range: [25, 70], tol: 8,
      lo: $t('テイクバックで腰がほとんど回っていません。'), hi: $t('腰が肩と一緒に回りすぎています。'), help: $t('腰幅の見かけの縮み方から推定した回旋角。') },
    { k: 'xFactor', label: $t('肩と腰の捻転差'), unit: '°', dp: 0, range: [10, 50], tol: 8,
      lo: $t('肩と腰の捻転差が小さめです。'), hi: $t('捻転差が大きすぎます。'), help: $t('肩の回旋 − 腰の回旋。') },
    { k: 'head', label: $t('頭のブレ（左右）'), unit: $t('胴長比'), dp: 2, range: [0, 0.18], tol: 0.04,
      lo: '', hi: $t('頭がブレています。'), help: $t('テイクバック→インパクトで、腰から見た頭（両耳の真ん中）が左右へ動いた最大の幅。') },
    { k: 'tilt', pri: 'F', label: $t('インパクト時の体軸の左右傾き'), unit: '°', dp: 0, range: [0, 15], tol: 4,
      lo: '', hi: $t('体軸が左右に傾いています。'), help: $t('腰→肩の線の左右の傾き（絶対値）。') },
    { k: 'contactSide', label: $t('打点の横位置（腰基準）'), unit: $t('肩幅比'), dp: 2, range: [0.8, 2.4], tol: 0.2,
      lo: $t('打点が体に近く、詰まり気味です。'), hi: $t('打点が遠く、腕が伸び切っています。'), help: $t('腰の中心から利き手側への手首の距離。') },
    { k: 'stance', label: $t('スタンス幅（参考）'), unit: $t('胴長比'), dp: 2, range: null, tol: 0.15, help: $t('左右の足首の距離。参考値のため判定なし。') },
  ],
};

// 重点チェック（ユーザー指定の5項目＋軸の傾き・手首と打点の平行）
const FORE_CHECKS = [
  { id: 'A', title: $t('インパクトで腰が回っている'), items: [{ view: 'front', k: 'hipAtImpact', mode: 'range' }, { view: 'front', k: 'hipRot', mode: 'range' }] },
  { id: 'B', title: $t('踏み込んだ前足の横で打てている'), items: [{ view: 'side', k: 'footToContact', mode: 'range' }] },
  { id: 'C', title: $t('構えからフィニッシュまで目線の高さが一定'), items: [{ view: 'side', k: 'eyeSide', mode: 'range' }, { view: 'front', k: 'eyeFront', mode: 'range' }] },
  { id: 'D', title: $t('落ちてきたボールを腰以上の高さで安定して打てている'), items: [{ view: 'side', k: 'contactHeight', mode: 'range' }, { view: 'side', k: 'contactHeight', mode: 'cons' }, { view: 'side', k: 'ballDrop', mode: 'range' }] },
  { id: 'E', title: $t('踏み込んだ前足から打点までの距離が一定'), items: [{ view: 'side', k: 'footToContact', mode: 'cons' }, { view: 'front', k: 'footToContactSide', mode: 'cons' }] },
  { id: 'F', title: $t('インパクトで軸が傾いていない（左右・前後）'), items: [{ view: 'front', k: 'tilt', mode: 'range' }, { view: 'side', k: 'lean', mode: 'range' }] },
  { id: 'G', title: $t('インパクトで手首と打点が平行'), items: [{ view: 'side', k: 'forearm', mode: 'range' }, { view: 'side', k: 'ballWrist', mode: 'range' }] },
  { id: 'H', title: $t('インパクト後、ターゲットへ運ぶフォロースルー'), items: [{ view: 'side', k: 'carry', mode: 'range' }, { view: 'side', k: 'carryAngle', mode: 'range' }] },
];


// ---- バックハンド（片手） ----
const BACK_METRICS = {
  side: [
    { k: 'footToContact', pri: 'B', label: $t('前足から打点までの前後距離'), unit: $t('胴長比'), dp: 2, range: [0.15, 0.8], tol: 0.08,
      lo: $t('打点が前足の真横か後ろです。片手バックは踏み込んだ前足よりさらに前でとらえましょう。'), hi: $t('打点が前すぎて体から離れています。'), help: $t('踏み込んだ前足（右利きは右足）の足首から手首までの前後距離。プラス＝前足より前。') },
    { k: 'swingPlane', label: $t('スイング軌道の角度（水平0°）'), unit: '°', dp: 0, range: [0, 30], tol: 6,
      lo: '', hi: $t('縦振りになっています。ボールの後ろから水平に振り出す横振りを意識しましょう。'), help: $t('インパクト前0.17秒〜後0.08秒の手首の軌道の傾き。0°＝水平（横振り）、90°＝縦振り。') },
    { k: 'forearm', pri: 'G', label: $t('インパクト時の前腕の傾き'), unit: '°', dp: 0, range: [-20, 20], tol: 6,
      lo: $t('手首が肘より下がり、ラケットヘッドが下がりやすい形です。手首と打点を平行にそろえましょう。'), hi: $t('手首が肘より上がっています。手首と打点を平行にそろえましょう。'), help: $t('肘→手首の線と水平線の角度。0°付近＝手首と打点が平行（ラケットが水平）に近い。ラケット自体は検出していません。') },
    { k: 'ballWrist', pri: 'G', ball: true, label: $t('ボールと手首の高さの差（参考）'), unit: $t('胴長比'), dp: 2, range: [-0.25, 0.25], tol: 0.08, nocons: true,
      lo: $t('ボールが手首より低い位置で当たっています。'), hi: $t('ボールが手首より高い位置で当たっています。'), help: $t('インパクト付近で検出したボールと手首の高さの差。0付近＝平行。検出できない球は「—」。') },
    { k: 'lean', pri: 'F', label: $t('インパクト時の上体の前後の傾き'), unit: '°', dp: 0, range: [-5, 20], tol: 4,
      lo: $t('上体が後ろに反り、軸が傾いています。'), hi: $t('前かがみになり、軸が傾いています。'), help: $t('腰→肩の線と鉛直線の角度。プラスが打球方向へ前傾。') },
    { k: 'elbow', label: $t('インパクト時の肘角度'), unit: '°', dp: 0, range: [145, 180], tol: 8,
      lo: $t('肘が曲がっています。片手バックは腕を伸ばしてとらえましょう。'), hi: '', help: $t('肩-肘-手首の角度。180°で真っすぐ。') },
    { k: 'contactHeight', pri: 'D', label: $t('打点の高さ（腰基準）'), unit: $t('胴長比'), dp: 2, range: [0, 0.9], tol: 0.08,
      lo: $t('打点が腰より低いです。ボールが落ちすぎる前に、腰〜胸の高さで打ちましょう。'), hi: $t('打点が肩より高い位置です。もう少しボールを待ちましょう。'), help: $t('インパクト時の手首の高さ。0＝腰の高さ、1≒肩の高さ。') },
    { k: 'ballDrop', pri: 'D', ball: true, label: $t('インパクト直前のボールの落下'), unit: $t('胴長比/秒'), dp: 1, range: [0.3, 30], tol: 1.5, nocons: true,
      lo: $t('ボールが上がっている途中か頂点で打っています。落ちてくるのを待って打ちましょう。'), hi: '', help: $t('横の映像から動いている白いボールを検出し、インパクト直前0.25秒の上下の動きを測定（参考）。プラス＝落下中。検出できない球は「—」。') },
    { k: 'knee', label: $t('テイクバック時の膝角度'), unit: '°', dp: 0, range: [110, 155], tol: 8, lo: $t('膝を曲げすぎています。'), hi: $t('膝の曲げが浅めです。'), help: $t('腰-膝-足首の角度の最小値。') },
    { k: 'takeback', label: $t('テイクバックの深さ'), unit: $t('胴長比'), dp: 2, range: [0.5, 2.0], tol: 0.15, lo: $t('テイクバックが小さめです。'), hi: $t('テイクバックが大きすぎます。'), help: $t('手首が腰の中心より後ろへ最も引かれた距離。') },
    { k: 'shift', label: $t('前方への体重移動'), unit: $t('胴長比'), dp: 2, range: [0.08, 0.6], tol: 0.06, lo: $t('体重移動が少なめです。'), hi: $t('前へ突っ込み気味です。'), help: $t('テイクバック→インパクトでの腰の前進量。') },
    { k: 'carry', label: $t('インパクト後の前への運び'), unit: $t('胴長比'), dp: 2, range: [0.3, 3], tol: 0.1, lo: $t('インパクト後すぐに振りが止まっています。'), hi: '', help: $t('インパクトから0.2秒間に手首が打球方向へ進んだ距離。') },
    { k: 'eyeSide', pri: 'C', label: $t('目線の高さの上下動'), unit: $t('胴長比'), dp: 2, range: [0, 0.25], tol: 0.05, fall: 2, ver: 2, lo: '', hi: $t('構えからフィニッシュまでに目線の高さが上下しています。膝の曲げを保ち、頭の高さを一定に。'), help: $t('足元（接地している足）からの目の高さが、構え（インパクトの約1.5秒前）からインパクトの0.5秒後までにどれだけ上下したか。一瞬の誤検出は除いています。0.25は胴の長さの4分の1（約12cm）。') },
  ],
  front: [
    { k: 'hipAtImpact', pri: 'A', label: $t('インパクト時の腰の向き'), unit: '°', dp: 0, range: [0, 45], tol: 8,
      lo: '', hi: $t('インパクトで腰が横向きのままです。腰を回してボールに体重を乗せましょう。'), help: $t('腰幅の見かけから推定した、正面からの回転角。0°＝カメラ（打球方向）に正対。') },
    { k: 'hipRot', pri: 'A', label: $t('テイクバック→インパクトの腰の回転量'), unit: '°', dp: 0, range: [15, 90], tol: 8,
      lo: $t('腰がほとんど回らず、腕だけで打っています。'), hi: '', help: $t('テイクバックで最も横を向いた状態からインパクトまでに腰が回った角度（推定）。') },
    { k: 'tilt', pri: 'F', label: $t('インパクト時の体軸の左右傾き'), unit: '°', dp: 0, range: [0, 12], tol: 4,
      lo: '', hi: $t('体の軸が左右に傾いています。頭と腰を結ぶ線をまっすぐに保ちましょう。'), help: $t('腰→肩の線の左右の傾き（絶対値）。') },
    { k: 'footToContactSide', pri: 'E', label: $t('前足から打点までの横距離'), unit: $t('肩幅比'), dp: 2, range: null, cons: true, tol: 0.15,
      help: $t('正面から見た、踏み込んだ前足の足首から手首までの左右の距離。一定さを評価。') },
    { k: 'shTurn', label: $t('肩の入れ（テイクバック）'), unit: '°', dp: 0, range: [70, 120], tol: 8, lo: $t('肩の入れが浅めです。'), hi: '', help: $t('肩幅の見かけの縮み方から推定した回旋角。') },
    { k: 'head', label: $t('頭のブレ（左右）'), unit: $t('胴長比'), dp: 2, range: [0, 0.18], tol: 0.04, lo: '', hi: $t('頭がブレています。'), help: $t('テイクバック→インパクトで、腰から見た頭（両耳の真ん中）が左右へ動いた最大の幅。') },
    { k: 'eyeFront', pri: 'C', label: $t('目線の高さの上下動（正面）'), unit: $t('胴長比'), dp: 2, range: [0, 0.25], tol: 0.05, fall: 2, ver: 2, lo: '', hi: $t('目線の高さが上下しています。'), help: $t('両足の平均からの目の高さが、構え（インパクトの約1.5秒前）からインパクトの0.5秒後までにどれだけ上下したか。カメラに近づいて大きく映る分と、一瞬の誤検出は除いています。0.25は胴の長さの4分の1（約12cm）。') },
  ],
};
const BACK_CHECKS = [
  { id: 'A', title: $t('インパクトで腰が回っている'), items: [{ view: 'front', k: 'hipAtImpact', mode: 'range' }, { view: 'front', k: 'hipRot', mode: 'range' }] },
  { id: 'B', title: $t('踏み込んだ前足よりさらに前で打てている'), items: [{ view: 'side', k: 'footToContact', mode: 'range' }] },
  { id: 'C', title: $t('構えからフィニッシュまで目線の高さが一定'), items: [{ view: 'side', k: 'eyeSide', mode: 'range' }, { view: 'front', k: 'eyeFront', mode: 'range' }] },
  { id: 'D', title: $t('落ちてきたボールを腰以上の高さで安定して打てている'), items: [{ view: 'side', k: 'contactHeight', mode: 'range' }, { view: 'side', k: 'contactHeight', mode: 'cons' }, { view: 'side', k: 'ballDrop', mode: 'range' }] },
  { id: 'E', title: $t('踏み込んだ前足から打点までの距離が一定'), items: [{ view: 'side', k: 'footToContact', mode: 'cons' }, { view: 'front', k: 'footToContactSide', mode: 'cons' }] },
  { id: 'F', title: $t('インパクトで軸が傾いていない（左右・前後）'), items: [{ view: 'front', k: 'tilt', mode: 'range' }, { view: 'side', k: 'lean', mode: 'range' }] },
  { id: 'G', title: $t('インパクトで手首と打点が平行'), items: [{ view: 'side', k: 'forearm', mode: 'range' }, { view: 'side', k: 'ballWrist', mode: 'range' }] },
];

const SERVE_O_METRICS = {
  side: [
    { k: 'tossHeight', pri: 'A', ball: true, label: $t('トスの高さ（顔基準）'), unit: $t('胴長比'), dp: 2, range: null, cons: true, tol: 0.15,
      help: $t('ボールの最高点と顔の高さの差（ボール検出）。一定さを評価。検出できない球は「—」。') },
    { k: 'tossFront', pri: 'A', ball: true, label: $t('トスの前後位置（前足基準）'), unit: $t('胴長比'), dp: 2, range: null, cons: true, tol: 0.12,
      help: $t('ボールの最高点の、前足からの前後位置。一定さを評価。') },
    { k: 'tossHand', pri: 'A', label: $t('トスを上げる手の最高点'), unit: $t('胴長比'), dp: 2, range: null, cons: true, tol: 0.1,
      help: $t('トスを上げる手（右利きは左手）が最も高く上がった位置（顔基準）。ボールが検出できないときの目安にもなる。') },
    { k: 'contactFrontOfNose', pri: 'B', label: $t('打点の前後（顔基準）'), unit: $t('胴長比'), dp: 2, range: [0.1, 0.8], tol: 0.08,
      lo: $t('打点が頭の真上か後ろです。ハイタッチのように顔の前でとらえましょう。'), hi: $t('打点が前すぎます。'), help: $t('インパクト時の手首が顔よりどれだけ前にあるか。') },
    { k: 'contactAboveNose', pri: 'B', label: $t('打点の高さ（顔基準）'), unit: $t('胴長比'), dp: 2, range: [0.3, 2.2], tol: 0.1,
      lo: $t('打点が低めです。顔より高い位置で腕を伸ばしてとらえましょう。'), hi: '', help: $t('インパクト時の手首が顔よりどれだけ高いか。') },
    { k: 'racketDrop', pri: 'C', label: $t('ラケットダウンの深さ'), unit: $t('胴長比'), dp: 2, range: [0.15, 1.6], tol: 0.1,
      lo: $t('インパクト前に手首が肘より下がっていません。ラケットヘッドが一度地面を向くよう、肘を上げたまま担ぎましょう。'), hi: '', help: $t('インパクト前0.7秒間で、手首が肘より最も下がった量。ラケットヘッドが下を向く局面の目安（ラケット自体は検出していません）。') },
    { k: 'dropElbow', pri: 'C', label: $t('ラケットダウン時の肘の高さ（肩基準）'), unit: $t('胴長比'), dp: 2, range: [-0.05, 0.8], tol: 0.08,
      lo: $t('肘が下がっています。肘を肩の高さ以上に保ち、肘からインパクトへ振り出しましょう。'), hi: '', help: $t('手首が最も下がった瞬間の、肘の肩に対する高さ。プラス＝肩より上。') },
    { k: 'headLunge', pri: 'D', label: $t('頭の突っ込み'), unit: $t('胴長比'), dp: 2, range: [-0.1, 0.25], tol: 0.05,
      lo: $t('頭が後ろに残りすぎています。'), hi: $t('頭が前に突っ込んでいます。軸を保ったまま打ちましょう。'), help: $t('ラケットダウンからインパクトまでの、腰に対する頭の前方移動量。') },
    { k: 'lean', pri: 'D', label: $t('インパクト時の上体の前後の傾き'), unit: '°', dp: 0, range: [-15, 25], tol: 5,
      lo: $t('上体が後ろに反りすぎています。'), hi: $t('上体が前に倒れ、軸が崩れています。'), help: $t('腰→肩の線と鉛直線の角度。プラスが前傾。') },
    { k: 'eyeSpeed', pri: 'E', label: $t('目線の急な動き'), unit: $t('胴長/秒'), dp: 1, range: [0, 4.0], tol: 0.7,
      lo: '', hi: $t('目線が急に大きく動く場面があります。顔を残し、ボールを見続けましょう。'), help: $t('構えからフィニッシュまでの目の移動速度の上位5%値。') },
    { k: 'eyeSide', pri: 'E', label: $t('目線の高さの変動幅'), unit: $t('胴長比'), dp: 2, range: [0, 0.8], tol: 0.08, ver: 2,
      lo: '', hi: $t('目線の高さが大きく上下しています。'), help: $t('構えからフィニッシュまでの目の高さの変動幅（サーブは膝の曲げ伸ばし分を許容）。') },
    { k: 'elbow', label: $t('インパクト時の肘角度'), unit: '°', dp: 0, range: [145, 180], tol: 8, lo: $t('肘が曲がったまま打っています。'), hi: '', help: $t('肩-肘-手首の角度。') },
    { k: 'knee', label: $t('膝の曲げ（最小角度）'), unit: '°', dp: 0, range: [100, 160], tol: 8, lo: $t('膝を曲げすぎています。'), hi: $t('膝の曲げが浅く、下半身の力を使えていません。'), help: $t('インパクト前の腰-膝-足首の角度の最小値。') },
  ],
  front: [
    { k: 'tossSide', pri: 'A', ball: true, label: $t('トスの左右位置（顔基準）'), unit: $t('胴長比'), dp: 2, range: null, cons: true, tol: 0.12,
      help: $t('後ろから見た、ボールの最高点の左右位置。プラス＝利き手側。一定さを評価。') },
    { k: 'tilt', pri: 'D', label: $t('インパクト時の体軸の左右傾き'), unit: '°', dp: 0, range: [0, 25], tol: 5,
      lo: '', hi: $t('体が左右に大きく傾き、軸がぶれています。'), help: $t('後ろから見た腰→肩の線の左右の傾き（絶対値）。') },
    { k: 'eyeSpeed', pri: 'E', label: $t('頭の急な動き（後ろ）'), unit: $t('胴長/秒'), dp: 1, range: [0, 4.0], tol: 0.7,
      lo: '', hi: $t('後ろから見ても頭（目線）が急に動く場面があります。'), help: $t('後ろからは目が見えないため、推定した頭部の位置の移動速度（上位5%値）で代用。') },
    { k: 'contactLat', label: $t('打点の左右位置（顔基準）'), unit: $t('肩幅比'), dp: 2, range: null, cons: true, tol: 0.15, help: $t('後ろから見た手首の左右位置。プラス＝利き手側。一定さを評価。') },
  ],
};
const SERVE_O_CHECKS = [
  { id: 'A', title: $t('トスが一定'), items: [{ view: 'side', k: 'tossHeight', mode: 'cons' }, { view: 'side', k: 'tossFront', mode: 'cons' }, { view: 'front', k: 'tossSide', mode: 'cons' }, { view: 'side', k: 'tossHand', mode: 'cons' }] },
  { id: 'B', title: $t('打点が顔の前・顔より高い（ハイタッチの位置）'), items: [{ view: 'side', k: 'contactFrontOfNose', mode: 'range' }, { view: 'side', k: 'contactAboveNose', mode: 'range' }] },
  { id: 'C', title: $t('ラケットヘッドが一度下を向き、肘からスイング'), items: [{ view: 'side', k: 'racketDrop', mode: 'range' }, { view: 'side', k: 'dropElbow', mode: 'range' }] },
  { id: 'D', title: $t('頭が突っ込まず軸が一定'), items: [{ view: 'side', k: 'headLunge', mode: 'range' }, { view: 'side', k: 'lean', mode: 'range' }, { view: 'front', k: 'tilt', mode: 'range' }] },
  { id: 'E', title: $t('構えからフィニッシュまで目線が大きく急にぶれない'), items: [{ view: 'side', k: 'eyeSpeed', mode: 'range' }, { view: 'front', k: 'eyeSpeed', mode: 'range' }, { view: 'side', k: 'eyeSide', mode: 'range' }] },
];

// ---- カットサーブ ----
const SERVE_C_METRICS = {
  side: [
    { k: 'footToContact', pri: 'A', label: $t('打点の前後位置（前足基準）'), unit: $t('胴長比'), dp: 2, range: null, cons: true, tol: 0.08, help: $t('前足の足首から手首までの前後距離。一定さを評価。') },
    { k: 'contactHeight', pri: 'A', label: $t('打点の高さ（腰基準）'), unit: $t('胴長比'), dp: 2, range: null, cons: true, tol: 0.08, help: $t('インパクト時の手首の高さ。一定さを評価。') },
    { k: 'heelWeight', pri: 'B', label: $t('かかと重心（腰の位置・両足の中央基準）'), unit: $t('胴長比'), dp: 2, range: [-0.4, 0.05], tol: 0.06,
      lo: $t('重心が後ろに残りすぎています。'), hi: $t('つま先重心になっています。かかと寄りに重心を置き、腕が振り抜ける空間を作りましょう。'), help: $t('インパクト時の腰の中心が両足の中央よりどれだけ後ろか。マイナス＝後ろ（かかと寄り）。') },
    { k: 'shift', pri: 'C', label: $t('前方への体重移動'), unit: $t('胴長比'), dp: 2, range: [0.05, 0.6], tol: 0.06,
      lo: $t('体重移動が少なく、腕だけで打っています。'), hi: $t('前へ突っ込み気味です。'), help: $t('テイクバック→インパクトでの腰の前進量。') },
    { k: 'shiftSmooth', pri: 'C', label: $t('体重移動のなめらかさ'), unit: '0〜1', dp: 2, range: [0.7, 1.0], tol: 0.08,
      lo: $t('体重が前後に行ったり来たりしています。後ろから前へ一方向にスムーズに移しましょう。'), hi: '', help: $t('テイクバックからフィニッシュまでの腰の動きが一方向か（1＝なめらか）。') },
    { k: 'lean', label: $t('インパクト時の上体の前後の傾き'), unit: '°', dp: 0, range: [-25, 10], tol: 5, lo: $t('上体が反りすぎています。'), hi: $t('上体が前に倒れています。'), help: $t('腰→肩の線と鉛直線の角度。') },
    { k: 'knee', label: $t('膝の曲げ（最小角度）'), unit: '°', dp: 0, range: [100, 160], tol: 8, lo: $t('膝を曲げすぎています。'), hi: $t('膝の曲げが浅めです。'), help: $t('腰-膝-足首の角度の最小値。') },
    { k: 'eyeSpeed', label: $t('目線の急な動き'), unit: $t('胴長/秒'), dp: 1, range: [0, 3.0], tol: 0.5, lo: '', hi: $t('目線が急に動く場面があります。'), help: $t('目の移動速度の上位5%値。') },
  ],
  front: [
    { k: 'armSpace', pri: 'B', label: $t('腕が抜けるスペース（体から打点まで）'), unit: $t('肩幅比'), dp: 2, range: [0.6, 2.2], tol: 0.15,
      lo: $t('打点が体に近く、腕が振り抜けるスペースがありません。'), hi: $t('打点が体から遠すぎます。'), help: $t('後ろから見た、腰の中心から手首までの左右の距離。') },
    { k: 'contactLat', pri: 'A', label: $t('打点の左右位置（顔基準）'), unit: $t('肩幅比'), dp: 2, range: null, cons: true, tol: 0.15, help: $t('後ろから見た手首の左右位置。一定さを評価。') },
    { k: 'tilt', label: $t('インパクト時の体軸の左右傾き'), unit: '°', dp: 0, range: [0, 20], tol: 5, lo: '', hi: $t('体軸が左右に傾いています。'), help: $t('腰→肩の線の左右の傾き。') },
  ],
};
const SERVE_C_CHECKS = [
  { id: 'A', title: $t('打点が一定'), items: [{ view: 'side', k: 'footToContact', mode: 'cons' }, { view: 'side', k: 'contactHeight', mode: 'cons' }, { view: 'front', k: 'contactLat', mode: 'cons' }] },
  { id: 'B', title: $t('かかと重心で腕が抜けるスペースがある'), items: [{ view: 'side', k: 'heelWeight', mode: 'range' }, { view: 'front', k: 'armSpace', mode: 'range' }] },
  { id: 'C', title: $t('体重移動がスムーズ'), items: [{ view: 'side', k: 'shift', mode: 'range' }, { view: 'side', k: 'shiftSmooth', mode: 'range' }] },
];

// 指標の定義の版（swing_results.metrics_v。docs/data-mapping.md 2-2）
// 既にある指標（metrics.front / side の中のキー）の測り方・単位・意味を変えたら1つ上げる。指標を足すだけなら上げない。
// 1：v1.5 まで  2：v1.6（2026-12-28）目線の上下動（eyeSide・eyeFront）を測り直し
// 3：v2.5（2027-01-01）打球の瞬間の決め方を変えた（打球の瞬間で測る指標）、正面の目線の上下動（eyeFront）と頭のブレ（head）を測り直し
export const METRICS_V = 3;
// 版3で測り方が変わらなかった指標（打球の瞬間ではなく、打球の前後の範囲から測るもの）。ほかの指標は、下で版3にする
const SAME_V3 = new Set(['eyeSide', 'eyeSpeed', 'knee', 'takeback', 'finish', 'shTurn', 'hipTurn', 'xFactor', 'tossHand', 'tossHeight', 'tossFront', 'tossSide']);
// 種目定義。front は「正面」または「後ろ」から撮った映像（内部キーは front）
export const SHOTS = {
  fore: { paused: ['H'], name: $t('フォアハンド'), slug: 'forehand', views: { front: $t('正面'), side: $t('横') }, foot: 'non', dirByFoot: false, pre: 1.2, metrics: FORE_METRICS, checks: FORE_CHECKS },
  back: { name: $t('バックハンド（片手）'), slug: 'backhand', views: { front: $t('正面'), side: $t('横') }, foot: 'dom', dirByFoot: false, pre: 1.2, metrics: BACK_METRICS, checks: BACK_CHECKS },
  serveO: { name: $t('サーブ（オーバーヘッド）'), slug: 'serve-overhead', views: { front: $t('後ろ'), side: $t('横') }, foot: 'non', dirByFoot: true, pre: 1.8, metrics: SERVE_O_METRICS, checks: SERVE_O_CHECKS },
  serveC: { name: $t('サーブ（カット）'), slug: 'serve-cut', views: { front: $t('後ろ'), side: $t('横') }, foot: 'non', dirByFoot: true, pre: 1.5, metrics: SERVE_C_METRICS, checks: SERVE_C_CHECKS },
};
// 利用者が検証データから調整した目安の範囲（種目→向き→指標→[下限, 上限, 指標の版]。版が無いものは2）
// 測り方が変わる前に調整した目安は、新しい測り方の値には使わない（oldOverrides で数えて、画面で知らせる）
let OVR = {};
export function setOverrides(o) { OVR = o || {}; }
const ovrOf = (shot, view, d) => { const r = d.range && OVR?.[shot]?.[view]?.[d.k]; return Array.isArray(r) ? { r, ok: (r[2] || 2) >= (d.ver || 1) } : null; };
export function defsFor(shot, view) {
  return SHOTS[shot].metrics[view].map(d => { const o = ovrOf(shot, view, d); return o && o.ok ? { ...d, range: o.r.slice(0, 2), base: d.range, custom: true } : d; });
}
export const oldOverrides = shot => ['front', 'side'].flatMap(v => SHOTS[shot].metrics[v].filter(d => { const o = ovrOf(shot, v, d); return o && !o.ok; })).length;
// 互換用（フォアの定義）
// 一時停止中の重点チェックを外し、その指標は「参考」（重点の印なし）として表示する
for (const S of Object.values(SHOTS)) {
  for (const d of [...S.metrics.front, ...S.metrics.side]) if (!SAME_V3.has(d.k)) d.ver = 3;
  const off = S.paused || [];
  if (!off.length) continue;
  S.pausedChecks = S.checks.filter(c => off.includes(c.id)).map(c => ({ id: c.id, title: c.title }));
  S.checks = S.checks.filter(c => !off.includes(c.id));
  S.metrics = Object.fromEntries(Object.entries(S.metrics).map(([v, list]) => [v, list.map(m => off.includes(m.pri) ? { ...m, pri: '', paused: true } : m)]));
}
export const METRICS = SHOTS.fore.metrics, CHECKS = SHOTS.fore.checks;

const P = (f, i, W, H) => f.lm ? [f.lm[i][0] * W, f.lm[i][1] * H] : null;
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ang = (a, b, c) => { // b を頂点とする角度
  const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
  const d = Math.hypot(...v1) * Math.hypot(...v2) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180 / Math.PI;
};
const median = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const pct = (a, p) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; };
export const mean = a => { const s = a.filter(Number.isFinite); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : NaN; };
export const sd = a => { const s = a.filter(Number.isFinite); if (s.length < 2) return 0; const m = mean(s); return Math.sqrt(s.reduce((x, y) => x + (y - m) ** 2, 0) / (s.length - 1)); };

// 欠損補間：前後 0.21 秒以内にコマがあれば、直線で補う（30コマ/秒で5コマまで）
export function fillGaps(frames) {
  const n = frames.length, out = frames.map(f => ({ ...f, lm: f.lm ? f.lm.map(p => p.slice()) : null }));
  for (let i = 0; i < n;) {
    if (out[i].lm) { i++; continue; }
    let j = i; while (j < n && !out[j].lm) j++;
    if (i > 0 && j < n && out[j].t - out[i - 1].t <= 0.21) {
      const a = out[i - 1], b = out[j];
      for (let k = i; k < j; k++) { const r = (out[k].t - a.t) / ((b.t - a.t) || 1); out[k].lm = a.lm.map((p, q) => [p[0] + (b.lm[q][0] - p[0]) * r, p[1] + (b.lm[q][1] - p[1]) * r, Math.min(p[2], b.lm[q][2])]); out[k].interp = true; if (a.s && b.s) out[k].s = a.s + (b.s - a.s) * r; }
    }
    i = j;
  }
  return out;
}
// ならし：前後 約0.033秒の平均（30コマ/秒で±1コマ、60コマ/秒で±2コマ）。コマの間があいている所（粗く見た区間）はそのまま
function smooth(F) {
  return F.map((f, i) => {
    if (!f.lm) return f;
    const use = [f]; for (const d of [-1, 1]) for (let k = i + d; k >= 0 && k < F.length; k += d) { const e = Math.abs(F[k].t - f.t); if (e > 0.035 && !(k === i + d && e <= 0.06)) break; if (F[k].lm) use.push(F[k]); }
    const c = use.length, ss = use.map(g => g.s).filter(Number.isFinite);
    return { ...f, lm: f.lm.map((p, q) => { let x = 0, y = 0; for (const g of use) { x += g.lm[q][0]; y += g.lm[q][1]; } return [x / c, y / c, p[2]]; }), s: ss.length ? ss.reduce((a, b) => a + b, 0) / ss.length : undefined };
  });
}
export const preprocess = frames => smooth(fillGaps(frames));

// 1コマの大きさ（画素/m）：骨格AIの立体の位置（world）を拡大して、画面の位置にいちばんよく重なる倍率。
// 胴の長さは前かがみ・反りで縮んで見えるが、この倍率は変わりにくい（固定カメラのサーブで、胴の長さの幅 ±13〜21% に対し ±4〜5%）
const SC_K = [0, 7, 8, 11, 12, 13, 14, 23, 24, 25, 26, 27, 28];
export function scaleOf(lm, world, W, H) {
  if (!lm || !world) return undefined;
  const m = [0, 0, 0, 0]; let sw = 0;
  for (const k of SC_K) { const v = lm[k][2] || 0.01; sw += v; m[0] += v * lm[k][0] * W; m[1] += v * lm[k][1] * H; m[2] += v * world[k][0]; m[3] += v * world[k][1]; }
  let a = 0, b = 0;
  for (const k of SC_K) { const v = lm[k][2] || 0.01, x = world[k][0] - m[2] / sw, y = world[k][1] - m[3] / sw; a += v * ((lm[k][0] * W - m[0] / sw) * x + (lm[k][1] * H - m[1] / sw) * y); b += v * (x * x + y * y); }
  return b > 0 && a > 0 ? +(a / b).toFixed(2) : undefined;
}

// ---------- 曲線の当てはめ（コマの間の値を求める） ----------
// 時刻 t0 の前後 half 秒の、骨格のあるコマ（min 個に満たなければ近い順に足す。0.25秒より離れたコマは使わない）
function nearF(F, t0, half, min) {
  let lo = 0, hi = F.length; while (lo < hi) { const m = (lo + hi) >> 1; F[m].t < t0 ? lo = m + 1 : hi = m; }
  const out = []; let a = lo - 1, b = lo;
  while (a >= 0 || b < F.length) {
    const da = a >= 0 ? t0 - F[a].t : Infinity, db = b < F.length ? F[b].t - t0 : Infinity, d = Math.min(da, db);
    if (d > 0.25 || (d > half + 1e-6 && out.length >= min)) break;
    const f = da <= db ? F[a--] : F[b++]; if (f.lm) out.push(f);
  }
  return out;
}
// 次数 deg の曲線を最小二乗で当てはめたとき、時刻 t0 の値（v）と傾き（s、1秒あたり）を出すための、コマごとの重み
function fitWeights(ts, t0, deg) {
  const n = Math.min(deg, ts.length - 1) + 1, U = ts.map(t => { const u = (t - t0) * 30, p = [1]; for (let i = 1; i < n; i++) p.push(p[i - 1] * u); return p; });
  const Q = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => U.reduce((s, p) => s + p[i] * p[j], 0)), +(i === 0), +(i === 1)]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(Q[r][c]) > Math.abs(Q[p][c])) p = r;
    [Q[c], Q[p]] = [Q[p], Q[c]]; if (Math.abs(Q[c][c]) < 1e-12) continue;
    for (let r = 0; r < n; r++) if (r !== c) { const k = Q[r][c] / Q[c][c]; for (let j = c; j < n + 2; j++) Q[r][j] -= k * Q[c][j]; }
  }
  const c0 = Q.map((r, i) => r[n] / r[i]), c1 = Q.map((r, i) => r[n + 1] / r[i]), sum = (p, c) => p.reduce((s, x, i) => s + x * c[i], 0);
  return { v: U.map(p => sum(p, c0)), s: U.map(p => n > 1 ? 30 * sum(p, c1) : 0) };
}
// 時刻 t の姿勢（コマの間でもよい）：ならす前のコマに、前後 0.075 秒（5コマ以上）の2次曲線を当てはめる。平均でならすより、速い手首の位置がなまらない
// 粗く見た区間（コマの間が0.1秒）と動画の端では、近い2コマの間を直線で結ぶ
export function poseAt(F, t) {
  let N = nearF(F, t, 0.075, 5), deg = 2; if (!N.length || Math.abs(N[0].t - t) > 0.12) return null;
  if (N.some(f => Math.abs(f.t - t) > 0.13)) { N = nearF(F, t, 0.001, 2); deg = 1; }
  const w = fitWeights(N.map(f => f.t), t, deg).v, ss = N.map(f => f.s).filter(Number.isFinite);
  return { t, lm: N[0].lm.map((_, j) => { let x = 0, y = 0, v = 1; N.forEach((f, i) => { x += w[i] * f.lm[j][0]; y += w[i] * f.lm[j][1]; v = Math.min(v, f.lm[j][2]); }); return [x, y, v]; }), s: ss.length ? ss.reduce((a, b) => a + b, 0) / ss.length : undefined, ball: [] };
}
// 画面に出ているコマの番号：1コマは、次のコマが来るまで映り続ける（「いちばん近いコマ」だと、先のコマの骨格を重ねてしまう）
// e：時刻の誤差の見込み。t がコマの時刻のときは0.004秒、動画の位置（currentTime）のときは0.0005秒（切れ目の直前を、次のコマとみなさない）
export function shownIdx(frames, t, e = 0.004) { let lo = 0, hi = frames.length; while (lo < hi) { const m = (lo + hi) >> 1; frames[m].t <= t + e ? lo = m + 1 : hi = m; } return Math.max(0, lo - 1); }
// 画面に重ねる骨格。粗く見た区間（コマの間が gap 秒より長い）は、前後のコマから補ってなめらかに動かす。スロー動画は、調べたコマの間にも動画のコマがあるので、gap を小さくして、いつも補う
export function shownFrame(frames, t, e, gap = 0.05) {
  const i = shownIdx(frames, t, e), a = frames[i], b = frames[i + 1];
  if (!a || !b || !a.lm || !b.lm || b.t - a.t <= gap || b.t - a.t > 0.25 || t <= a.t) return a;
  const u = (t - a.t) / (b.t - a.t); return { t, lm: a.lm.map((p, j) => [p[0] + (b.lm[j][0] - p[0]) * u, p[1] + (b.lm[j][1] - p[1]) * u, Math.min(p[2], b.lm[j][2])]), ball: [] };
}

function sideIdx(hand, foot) {
  const R = hand === 'right';
  const dAn = R ? IDX.rAn : IDX.lAn, nAn = R ? IDX.lAn : IDX.rAn;
  return { sh: R ? IDX.rSh : IDX.lSh, shO: R ? IDX.lSh : IDX.rSh, el: R ? IDX.rEl : IDX.lEl, wr: R ? IDX.rWr : IDX.lWr, wrO: R ? IDX.lWr : IDX.rWr,
    anF: foot === 'dom' ? dAn : nAn, anB: foot === 'dom' ? nAn : dAn };
}

// 1コマ → 計算に使う点（ピクセル）
function toG(f, W, H, hand, foot, opt) {
  if (!f || !f.lm) return null;
  const s = sideIdx(hand, foot), p = i => P(f, i, W, H), shM = mid(p(IDX.lSh), p(IDX.rSh)), hipM = mid(p(IDX.lHip), p(IDX.rHip)), ear = mid(p(7), p(8));
  return { t: f.t, shM, hipM, L: dist(shM, hipM), wr: p(s.wr), wrO: p(s.wrO), el: p(s.el), sh: p(s.sh), shO: p(s.shO), nose: p(IDX.nose), ear,
    lSh: p(IDX.lSh), rSh: p(IDX.rSh), lHip: p(IDX.lHip), rHip: p(IDX.rHip), lKn: p(IDX.lKn), rKn: p(IDX.rKn), lAn: p(IDX.lAn), rAn: p(IDX.rAn),
    an: p(s.anF), anB: p(s.anB), eye: opt.headEye ? ear : mid(p(2), p(5)), wrVis: f.lm[s.wr][2], s: f.s,
    balls: (f.ball || []).map(b => [b[0] * W, b[1] * H]) };
}
// 基本系列（ピクセル）。foot：踏み込む前足（'non'＝利き手と逆、'dom'＝利き手側）
export function series(frames, W, H, hand, foot = 'non', opt = {}) {
  const sm = median(frames.map(f => f.lm && f.s));
  // sc：コマごとの大きさの比（カメラに近づくと1より大きい）。立体の位置が無いときは1
  const to = f => { const x = toG(f, W, H, hand, foot, opt); if (x) x.sc = Number.isFinite(sm) && Number.isFinite(x.s) ? x.s / sm : 1; return x; };
  const g = frames.map(to), Lref = median(g.map(x => x && x.L));
  // 手首速度（胴長/秒）
  const speed = g.map((x, i) => {
    const a = g[i - 1], b = g[i + 1];
    if (!x || !a || !b) return 0;
    return dist(a.wr, b.wr) / (b.t - a.t || 1e-3) / (Lref || 1);
  });
  return { g, Lref, speed, to };
}

// ---------- 打球の瞬間（版3。2027-01） ----------
// 手首がいちばん速い瞬間は、当たった瞬間ではない。しかも画面に映る速さの山は、撮る角度でずれる（真横なら打球の前、正面なら打球のあと）
// ・フォア・バック・カット：画面の左右の速さの山の中心から、撮る角度に応じた分だけずらす。ずらす量は、立体のモデルで角度・振りの速さ・体の回り方を変えて求めた
//   （モデルは、手首の最高速から打球まで 0.038秒。上級者13人の実測 0.037〜0.040秒 と同じ。Landlinger ほか 2010）
// ・サーブ（オーバーヘッド）：手が（肩から見て）いちばん高く上がった瞬間。いちばん速いのは、打ったあとに振り下ろす所

// 撮る角度の見積もり：打球の前後の、肩・腰・顔の向きの移り変わりを、ふつうの打ち方の形に重ねる。角度は 0＝正面、90＝打つ側の真横、-90＝反対側の真横
// 向きは 0＝打球方向に正対、マイナス＝打つ側へ閉じている。時刻は打球＝0。フォアは上級者13人の実測（肩は0.23秒前に-106°・腰は-80°まで閉じ、体幹は0.06秒前にいちばん速く回る。Landlinger ほか 2010）にそろえた。バックは形からの見積もり
const TURN = { t: [-0.35, -0.25, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.2, 0.3],
  fore: [[-100, -102, -82, -60, -35, -10, 12, 28, 42, 48], [-74, -74, -57, -43, -26, -10, 0, 5, 8, 10], [-45, -45, -45, -45, -45, -45, -45, -45, -32, -20]],
  back: [[-115, -110, -93, -85, -75, -65, -55, -45, -35, -25], [-85, -80, -68, -62, -56, -50, -44, -38, -31, -25], [-40, -40, -40, -40, -40, -40, -40, -40, -30, -20]] };
const TURN_W = [0.67, 0.42, 0.155]; // 肩の幅・腰の幅・耳から鼻までの、胴の長さに対する比（骨格AIの出す位置。実際の映像6本から）
function camAngle(S, t0s, shot, m, prior) {
  const A = TURN[shot], rows = [], D = Math.PI / 180;
  for (const t0 of t0s) for (const x of S.g) {
    const t = x ? x.t - t0 : 9; if (t < -0.35 || t > 0.3) continue;
    let i = 0; while (i < TURN.t.length - 2 && t > TURN.t[i + 1]) i++; const u = (t - TURN.t[i]) / (TURN.t[i + 1] - TURN.t[i]);
    rows.push([[x.lSh[0] - x.rSh[0], x.lHip[0] - x.rHip[0], m * (x.nose[0] - x.ear[0])].map((v, q) => v / S.Lref / TURN_W[q]), A.map(k => k[i] + (k[i + 1] - k[i]) * u)]);
  }
  let best = prior, bc = Infinity;
  for (let a = prior - 60; a <= prior + 60; a += 5) { let c = 0; for (const [v, th] of rows) c += Math.abs(v[0] - Math.cos((a + th[0]) * D)) + Math.abs(v[1] - Math.cos((a + th[1]) * D)) + Math.abs(v[2] - Math.sin((a + th[2]) * D)); if (c < bc) { bc = c; best = a; } }
  return best;
}
// 山の中心から打球までの時間（秒）。a：撮る角度、rise：振り出し（山の2割の速さ）から山までの時間、w：山の幅（7割以上の速さの時間）
// フォアは角度60°で0。正面に近いほど打球は山の前、真横に近いほど山のあと。片手バックは打点が前で、体の回り方もゆるやかなので、30°で0（形からの見積もり）
function shiftOf(a, shot, rise, w) { if (shot === 'back') return 0.0108 * (a - 30) * w; const x = 60 - a; return x > 0 ? -(0.0105 * x + 0.000082 * x * x) * rise : -0.0111 * x * w; }
// 球数の自動判定：打球の候補 C＝[{i:コマ, s:強さ, u:振る向きの速さ, w:腕が動いた幅（サーブは手の高さ）, o:肩の開き（正面のストロークだけ）}] から、打球だけを選ぶ（数値の根拠は docs/impact-timing.md）
// （向きを変える動きとテイクバックは、先に外してある）① 遅い動きを外す ② 強さが、打球どうしの真ん中の5割以上 ③ 幅（高さ）が、打球どうしの真ん中の5割（サーブは7.5割）以上 ④ 正面のストロークは、テイクバックから肩が開く（手を顔や頭へ上げる動きは、肩が開かない）
export function autoBalls(C, { floor = 4, width = 0.5 } = {}) {
  const top = (c, k) => Math.max(0, ...c.map(x => x[k])), wOf = x => Number.isFinite(x.w) ? x.w : 0, lo = Math.min(floor, top(C, 'u') * 0.5), Q = C.filter(x => x.u >= lo);
  // 1コマだけの読みちがいは、速くても腕は動いていない。基準が引っぱられないように、幅のあるものだけで基準を作る
  const wide = Math.max(0, ...Q.map(wOf)) * 0.35, big = Q.filter(x => wOf(x) >= wide), r = median(big.filter(x => x.s >= top(big, 's') * 0.5).map(x => x.s)) || 0, d = median(big.filter(x => x.s >= r * 0.5).map(wOf)) || 0;
  const e = median(big.filter(x => x.s >= r * 0.5).map(x => x.o)), opens = x => !(e >= 0.4) || !(x.o < e * 0.3); // 肩をあまり使わない打ち方の人（e が小さい）は、肩の開きでは分けない
  const A = x => x.s / r, B = x => d ? wOf(x) / d : 1, hit = Q.filter(x => r && A(x) >= 0.5 && B(x) >= width && opens(x));
  return { hit, d, lo, unsure: C.filter(x => r && opens(x) && (hit.includes(x) ? A(x) < 0.625 || B(x) < width * 1.15 : x.u >= lo * 0.8 && A(x) >= 0.4 && B(x) >= width * 0.85)).length };
}
// F：ならす前のコマ、S：ならした列。返り値：list＝[{k:コマ, t:打球の時刻, dir:前（横）・振る向き（正面）}]、extra＝球数の設定を超えた、打球らしい動きの数（extraT＝その時刻）、weakT＝弱い動きの時刻、ang＝撮る角度
// o.expected が 0 のときは、球数も自動で決める（autoBalls）。unsure＝打球かどうか、はっきりしない動きの数
export function findImpacts(F, S, W, H, o) {
  const { g, Lref: L } = S, T = F.map(f => f.t), R = o.hand === 'right', wr = R ? IDX.rWr : IDX.lWr, over = o.shot === 'serveO', front = o.view === 'front', stroke = !!TURN[o.shot];
  if (!(L > 0)) return { list: [], extra: 0, extraT: [], weakT: [], unsure: 0, ang: null, flip: false, dirAt: () => 0 };
  // 腰に対する手首の速さ（カメラを振る・歩く動きの影響を除く）。前腕の長さが急に変わるコマは、腕の取り違えとみて外す
  const rel = x => [(x.wr[0] - x.hipM[0]) / L, (x.wr[1] - x.hipM[1]) / L], arm = x => dist(x.el, x.wr) / L;
  const V = g.map((x, i) => { const a = g[i - 1], b = g[i + 1]; if (!x || !a || !b) return null; const dt = b.t - a.t; if (!(dt > 0) || dt > 0.3 || (dt < 0.12 && Math.abs(arm(b) - arm(a)) > 0.45)) return null; const p = rel(a), q = rel(b); return [(q[0] - p[0]) / dt, (q[1] - p[1]) / dt]; });
  // 前の向き（横）：鼻が耳より前にあることから。まわり±0.6秒の中央値。はっきりしないときは0（向きを使わない）
  const face = g.map(x => x ? (x.nose[0] - x.ear[0]) / L : NaN), memo = new Map();
  const fdAt = t => { const q = Math.round(t * 10); if (!memo.has(q)) { const m = median(face.filter((_, i) => Math.abs(T[i] - q / 10) <= 0.6)); memo.set(q, Math.abs(m) >= 0.04 ? Math.sign(m) : 0); } return memo.get(q); };
  const sig = s => V.map((v, i) => { if (!v) return 0; if (over) return Math.hypot(v[0], v[1]); if (front) return Math.max(0, v[0] * s); const d = fdAt(T[i]); return d ? Math.max(0, v[0] * d) : Math.hypot(v[0], v[1]); });
  const peaks = u => u.map((_, i) => i).filter(i => i > 0 && i < u.length - 1 && u[i] > 0 && u[i] >= u[i - 1] && u[i] > u[i + 1]);
  // 正面の候補は、左右の速さに、前後（0.35秒前〜0.1秒後）のいちばん速い動きを足して選ぶ（テイクバックで手を引く動きを、打球と間違えないように）
  const spd = V.map(v => v ? Math.hypot(v[0], v[1]) : 0), around = i => { let m = 0; for (let j = i; j >= 0 && T[i] - T[j] <= 0.35; j--) m = Math.max(m, spd[j]); for (let j = i; j < T.length && T[j] - T[i] <= 0.1; j++) m = Math.max(m, spd[j]); return m; };
  // 時刻 t の a〜b 秒後のコマだけで、q の中央値をとる（長い動画でも速いように、はじめのコマを二分探索で求める）
  const midOf = (t, a, b, q) => { let i = 0, n = T.length; while (i < n) { const m = (i + n) >> 1; if (T[m] < t + a - 1e-6) i = m + 1; else n = m; } const r = []; for (; i < T.length && T[i] - t <= b; i++) if (g[i] && T[i] - t >= a) r.push(q(g[i], i)); return median(r); };
  const sepAt = (t, a, b) => midOf(t, a, b, x => (x.lSh[0] - x.rSh[0]) / L / TURN_W[0]);
  // 振り始めから振り終わりへ肩が開く動きなら重く、テイクバックで閉じる動きなら軽くする
  const open = i => { const d = (sepAt(T[i], 0.06, 0.14) - sepAt(T[i], -0.19, -0.11)) * (flip ? -1 : 1); return stroke && Number.isFinite(d) ? Math.max(0.8, Math.min(1.2, 1 + d)) : 1; };
  const pick = (c, sc, use = () => true, gap = o.minGap) => { const r = []; for (const [i] of c.map(i => [i, sc(i)]).sort((a, b) => b[1] - a[1])) if (r.every(j => Math.abs(T[j] - T[i]) >= gap) && use(i)) r.push(i); return r; };
  // 振る向き（正面）：フォアは利き手側から反対側へ、バックは逆。後ろから撮るサーブは左右が逆に映る
  // 撮影位置（正面・後ろ）の設定が逆のときは、左右の肩の並びが逆に映る。打つ前の構えの肩で見分け、逆なら向きも逆にする
  const topOf = c => o.expected ? c.slice(0, o.expected) : c.filter(i => score(i) >= score(c[0]) * 0.5); // 強いほうから、打球とみてよさそうなもの
  let s = (R ? 1 : -1) * (o.shot === 'fore' ? 1 : -1), u = sig(s), flip = false, score = front ? i => (u[i] + around(i)) * open(i) : i => u[i], cand;
  const turn = () => { flip = !flip; s = -s; u = sig(s); cand = pick(peaks(u), score); };
  if (over) {
    const h = g.map(x => x ? (x.nose[1] - x.wr[1]) / L : -9), top = h.map((_, i) => i).filter(i => i > 0 && i < h.length - 1 && h[i] >= 0.2 && h[i] >= h[i - 1] && h[i] > h[i + 1]);
    // 近く（-0.25〜+0.3秒）の手の速さで、本物の打球を選ぶ（担ぐとき・汗をふくときに手が上がるのを除く）
    const sc = new Map(top.map(i => { let m = 0; for (let j = i; j >= 0 && T[i] - T[j] <= 0.25; j--) m = Math.max(m, u[j]); for (let j = i; j < T.length && T[j] - T[i] <= 0.3; j++) m = Math.max(m, u[j]); return [i, m * (0.5 + Math.min(1, h[i]))]; }));
    score = i => sc.get(i); cand = pick(top, score);
  } else {
    cand = pick(peaks(u), score);
    if (front && stroke && median(topOf(cand).map(i => sepAt(T[i], -1.6, -0.6))) < -0.2) turn();
  }
  const X = g.map(x => x && rel(x)), swap = (a, b) => a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > 0.05;
  // 向きを変える動き：横は、動きの前後で顔の向きが逆になる。正面は、両肩の並びが逆になっている（打つ人は、打つ前もあとも打球の向きを向いている）
  const turned = t => over ? false : !front ? swap(midOf(t, -0.7, -0.25, (x, i) => face[i]), midOf(t, 0.25, 0.7, (x, i) => face[i])) : stroke && ((flip ? -1 : 1) * sepAt(t, 0.25, 0.5) < -0.3 || (flip ? -1 : 1) * sepAt(t, -1, -0.4) < -0.4);
  const width = t => over ? midOf(t, -0.06, 0.06, x => (x.nose[1] - x.wr[1]) / L) : Math.abs(midOf(t, 0.09, 0.17, (x, i) => X[i][0]) - midOf(t, -0.17, -0.09, (x, i) => X[i][0]));
  // 正面のストロークの肩の開き：テイクバックは負（閉じる）、打球は正（開く）、手だけの動きは0に近い
  const opening = t => front && stroke ? (flip ? -1 : 1) * (sepAt(t, 0.06, 0.4) - sepAt(t, -0.5, -0.2)) : NaN;
  // 打球がすぐ近くの動きの陰に隠れないように、向きを変える動きとテイクバックを外してから選び直す
  // 2回目は、1コマだけの読みちがい（速いのに、腕が動いた幅がとても小さい）も外して選び直す
  const again = d => { const big = cand.length ? score(cand[0]) * 0.1 : 0; if (!over) cand = pick(peaks(u).filter(i => score(i) >= big), score, i => !turned(T[i]) && !(opening(T[i]) < -0.3) && !(width(T[i]) < d * 0.35)); return autoBalls(cand.filter(i => score(i) >= big).slice(0, 200).map(i => ({ i, s: score(i), u: over ? score(i) : u[i], w: width(T[i]), o: opening(T[i]) })), { floor: o.shot === 'serveC' ? 2.4 : 4, width: over ? 0.75 : front ? 0.35 : 0.5 }); }, count = () => over ? again(0) : again(again(0).d), sum = a => a.hit.reduce((m, x) => m + x.s, 0);
  // 前後が逆に見えたときは、打つたびに後ろを向いて歩く動画かもしれないので、両方の向きで数えて、打球らしい動きの多いほうをとる
  let a = count(); if (flip) { const b = a; turn(); a = count(); if (sum(b) > sum(a)) { turn(); a = count(); } }
  // hits：打球とみた動き（強い順）。球数を選んだときは、その強いほうから選び、足りない分だけ、ほかの動き（向きを変える動きなどは最後）から足す
  const hits = a.hit.map(x => x.i), all = hits.slice(), add = c => { for (const i of c) if (all.every(j => Math.abs(T[j] - T[i]) >= o.minGap)) all.push(i); };
  if (o.expected) { add(cand); if (!over) add(pick(peaks(u), score)); }
  // 基準は上位の中央値（1コマだけの誤検出の速さに引っぱられないように）
  const ref = median(all.slice(0, o.expected || hits.length).map(score)) || 0, ks = o.expected ? all.filter(i => score(i) >= ref * 0.4).slice(0, o.expected) : hits.slice();
  // maybe：打球かもしれない動き（画面側が、細かく調べ直す所）。読みちがいのすぐ近くに打球が隠れていることがあるので、球の間隔（minGap）では間引かない
  const maybe = pick((over ? cand : peaks(u)).filter(i => !ks.includes(i) && score(i) >= ref * 0.35 && (over || u[i] >= a.lo * 0.5)), score, i => !turned(T[i]), 0.35);
  // extra：球数の設定を超えた、打球らしい動きの数。weak：弱い動き（球が足りないときに、画面側がその前後を細かく調べ直す）
  const extra = { extra: o.expected ? hits.filter(i => !ks.includes(i) && score(i) >= ref * 0.6).length : 0, extraT: maybe.slice(0, o.expected ? 3 : maybe.length).map(i => T[i]), weakT: all.filter(i => score(i) < ref * 0.4 && score(i) >= ref * 0.15).slice(0, o.expected).map(i => T[i]), unsure: o.expected ? 0 : a.unsure };
  ks.sort((a, b) => a - b);
  // ---- 時刻をコマの間まで求める（前後 0.1 秒の3次曲線を 2ms ごとに） ----
  const at = t => { const N = nearF(F, t, 0.1, 5), w = fitWeights(N.map(f => f.t), t, 3), r = { t, y: 0, vx: 0 }; N.forEach((f, i) => { r.y += w.v[i] * (f.lm[wr][1] - (f.lm[11][1] + f.lm[12][1]) / 2) * H / L; r.vx += w.s[i] * (f.lm[wr][0] - (f.lm[23][0] + f.lm[24][0]) / 2) * W / L; }); return r; };
  const curve = (a, b) => { const r = []; for (let t = a; t <= b; t += 0.002) r.push(at(t)); return r; };
  const range = (c, v, p, r) => { let a = p, b = p; while (a > 0 && v(c[a - 1]) >= v(c[p]) * r) a--; while (b < c.length - 1 && v(c[b + 1]) >= v(c[p]) * r) b++; return [c[a].t, c[b].t]; };
  const clip = t => Math.max(T[0], Math.min(T[T.length - 1], t));
  // サーブ：手がいちばん高い時刻。後ろから撮ると、手が前（カメラから遠く）へ動くぶん早く下がって見えるので、0.025秒足す（モデルで確かめた差）
  if (over) return { list: ks.map(k => { const c = curve(T[k] - 0.08, T[k] + 0.08); let p = 0; c.forEach((q, i) => { if (q.y < c[p].y) p = i; }); return { k, t: clip(c[p].t + (front ? 0.025 : 0)), dir: fdAt(T[k]) }; }), ...extra, ang: null, flip, dirAt: fdAt };
  // 山の中心（てっぺんは平らなので、95%以上の範囲の真ん中）・幅（70%以上の範囲）・振り出し（20%）
  const B = ks.map(k => {
    const d = front ? s : fdAt(T[k]) || Math.sign((V[k] || [1])[0]) || 1, c = curve(T[k] - 0.3, T[k] + 0.16), v = q => q.vx * d;
    let p = -1; c.forEach((q, i) => { if (Math.abs(q.t - T[k]) <= 0.08 && (p < 0 || v(q) > v(c[p]))) p = i; });
    const [a, b] = range(c, v, p, 0.95), [a7, b7] = range(c, v, p, 0.7), mid = (a + b) / 2;
    return { k, d, c: mid, w: b7 - a7, rise: mid - range(c, v, p, 0.2)[0] };
  });
  // ずらす量は、同じ動画の同じ向きの球でそろえる（1球ごとの測り違いを小さくする）。m：打つ側が、正面から見て画面の左なら 1
  const m = (R ? 1 : -1) * (o.shot === 'back' ? -1 : 1), off = [];
  for (const d of [1, -1]) {
    const Q = B.filter(b => b.d === d); if (!Q.length) continue;
    const w = Math.max(0.05, Math.min(0.16, median(Q.map(b => b.w)))), rise = Math.max(0.05, Math.min(0.2, median(Q.map(b => b.rise))));
    const rev = m * d < 0, prior = front ? (rev ? 180 : 0) : rev ? -90 : 90, face1 = a => rev ? (a + 360) % 360 - 180 : a; // 反対側から撮ると、左右の動きが逆になるだけで同じ形になる
    // 角度は、見積もりの誤差（±15°ほど）を小さくするため、設定（正面・横）のほうへ少し寄せてから使う。カットサーブは角度を見積もれないので決まった量
    let ang = prior; const shift = () => stroke ? shiftOf(face1(prior + 0.75 * (ang - prior)), o.shot, rise, w) : w * (front ? -0.3 : 0.34);
    if (stroke) for (let i = 0; i < 2; i++) { const sh = shift(); ang = camAngle(S, Q.map(b => b.c + sh), o.shot, m, prior); }
    const sh = shift(); for (const b of Q) { b.t = b.c + sh; off.push([ang, Math.abs(ang - prior)]); }
  }
  off.sort((x, y) => x[1] - y[1]); const mo = off[off.length >> 1] || [null, 0];
  return { list: B.map(b => ({ k: b.k, t: clip(b.t), dir: front ? s : fdAt(T[b.k]), c: b.c })), ...extra, ang: mo[0], off: mo[1], flip, dirAt: front ? () => s : fdAt };
}

// 打球の時刻 t0 から見て from〜to 秒のコマ
const winIdx = (g, t0, from, to) => { const r = []; for (let i = 0; i < g.length; i++) if (g[i] && g[i].t >= t0 + from && g[i].t <= t0 + to) r.push(i); return r; };
const argmax = (idx, fn) => { let b = -1, bv = -Infinity; for (const i of idx) { const v = fn(i); if (Number.isFinite(v) && v > bv) { bv = v; b = i; } } return [b, bv]; };

// 目線の高さの上下動（胴長比）：
// ・足元からの目の高さで測る。カメラの揺れの影響を受けにくい。5コマの中央値でならしてから、上下10%を除いた幅（p90−p10）を取る（一瞬の誤検出で大きくならないように）
// ・範囲は構え（インパクトの約1.5秒前）〜インパクトの0.5秒後。フィニッシュ後に体を起こす動きは含めない
// ・横：接地している側の足首（画面で低い方）から。正面（版3）：踏み込むと足だけ先にカメラへ近づいて低く映り、体も大きく映るので、両足の平均から測り、コマごとの大きさ（sc）で割る
function eyeRange(S, t0, from, front) {
  const h = winIdx(S.g, t0, from, 0.5).map(i => { const g = S.g[i]; return ((front ? (g.lAn[1] + g.rAn[1]) / 2 : Math.max(g.lAn[1], g.rAn[1])) - g.eye[1]) / (S.Lref * (front ? g.sc : 1)); });
  const sm = h.map((_, i) => median(h.slice(Math.max(0, i - 2), i + 3))).filter(Number.isFinite);
  return sm.length > 5 ? pct(sm, 0.9) - pct(sm, 0.1) : NaN;
}
// 目の移動速度の上位5%値（胴長/秒）：急なブレの指標
function eyeSpeed(S, t0, from = -2.0) {
  const idx = winIdx(S.g, t0, from, 0.8), v = [];
  for (let n = 1; n < idx.length; n++) { const a = S.g[idx[n - 1]], b = S.g[idx[n]]; v.push(dist(a.eye, b.eye) / ((b.t - a.t) || 1e-3) / S.Lref); }
  return v.length > 3 ? pct(v, 0.95) : NaN;
}
const nearestBall = (gi, c, r) => { let best = null, bd = r; for (const b of gi.balls) { const d = dist(b, c); if (d < bd) { bd = d; best = b; } } return best; };
// インパクト直前のボールの上下速度（胴長/秒、プラス＝落下）。検出できなければ NaN
function ballDrop(S, x) {
  const { g, Lref } = S, c = x.wr, pts = [];
  for (const i of winIdx(g, x.t, -0.27, -0.02)) { const b = nearestBall(g[i], c, 2.5 * Lref); if (b) pts.push([g[i].t, b[1]]); }
  if (pts.length < 3) return NaN;
  const mt = mean(pts.map(p => p[0])), my = mean(pts.map(p => p[1]));
  let num = 0, den = 0; for (const [t, y] of pts) { num += (t - mt) * (y - my); den += (t - mt) ** 2; }
  return den ? num / den / Lref : NaN;
}
// インパクト付近のボールと手首の高さの差（プラス＝ボールが上）
function ballWrist(S, x) {
  const { g, Lref } = S, c = x.wr, d = [];
  for (const i of winIdx(g, x.t, -0.05, 0.02)) { const b = nearestBall(g[i], c, 2.5 * Lref); if (b) d.push((g[i].wr[1] - b[1]) / Lref); }
  return d.length ? mean(d) : NaN;
}
// サーブのトス：インパクト前に頭より上へ上がったボールの最高点
function tossApex(S, t0) {
  const { g, Lref } = S; let apex = null;
  for (const i of winIdx(g, t0, -1.8, -0.12)) for (const b of g[i].balls)
    if (b[1] < g[i].shM[1] - 0.3 * Lref && Math.abs(b[0] - g[i].nose[0]) < 2.2 * Lref && (!apex || b[1] < apex[1])) apex = b;
  return apex;
}

// x：打球の瞬間の姿勢（poseAt → S.to）。opt.dir：打球の瞬間を決めたときの前の向き（分かっているとき）
export function metricsSide(S, x, opt = {}) {
  const { g, Lref } = S;
  if (!x) return null;
  const t0 = x.t, k = g.reduce((b, y, i) => y && (b < 0 || Math.abs(y.t - t0) < Math.abs(g[b].t - t0)) ? i : b, -1);
  let dir;
  if (opt.dirByFoot) {
    const fd = mean(winIdx(g, t0, -1.5, 0).map(i => g[i].an[0] - g[i].anB[0]));
    dir = fd >= 0 ? 1 : -1;
  } else if (opt.dir) dir = opt.dir;
  else {
    const nb = [k - 2, k - 1, k + 1, k + 2].map(i => g[i]).filter(y => y && y.t !== t0);
    const vx = nb.length ? nb.reduce((a, b) => a + (b.wr[0] - x.wr[0]) * Math.sign(b.t - x.t), 0) : 1;
    dir = vx >= 0 ? 1 : -1;
  }
  const pw = opt.pre || 1.2;
  const pre = winIdx(g, t0, -pw, 0), post = winIdx(g, t0, 0, 0.8);
  const [tb, tbv] = argmax(pre, i => (g[i].hipM[0] - g[i].wr[0]) * dir);
  const knee = Math.min(...pre.map(i => Math.min(ang(g[i].lHip, g[i].lKn, g[i].lAn), ang(g[i].rHip, g[i].rKn, g[i].rAn))));
  const [, fin] = argmax(post, i => g[i].shM[1] - g[i].wr[1]);
  const [, carry] = argmax(winIdx(g, t0, 0, 0.2), i => (g[i].wr[0] - x.wr[0]) * dir);
  const j = winIdx(g, t0, 0.08, 0.2)[0];
  const carryAngle = j != null ? Math.atan2(x.wr[1] - g[j].wr[1], (g[j].wr[0] - x.wr[0]) * dir) * 180 / Math.PI : NaN;
  // スイング軌道（インパクト前後の手首の進む向き）
  const w0 = winIdx(g, t0, -0.17, 0)[0], wl = winIdx(g, t0, 0, 0.08), w1 = wl[wl.length - 1];
  const swingPlane = w0 != null && w1 != null ? Math.atan2(Math.abs(g[w1].wr[1] - g[w0].wr[1]), Math.abs(g[w1].wr[0] - g[w0].wr[0]) || 1e-6) * 180 / Math.PI : NaN;
  // ラケットダウン（手首が肘より下がった最大量）
  const [di, drop] = argmax(winIdx(g, t0, -0.7, -0.03), i => g[i].wr[1] - g[i].el[1]);
  const ref = di >= 0 ? di : k;
  // トス
  const apex = tossApex(S, t0);
  const [, tossHand] = argmax(winIdx(g, t0, -1.8, -0.2), i => g[i].nose[1] - g[i].wrO[1]);
  // 体重移動のなめらかさ
  const sm = tb >= 0 ? winIdx(g, t0, g[tb].t - t0, 0.3) : [];
  let path = 0; for (let n = 1; n < sm.length; n++) path += Math.abs(g[sm[n]].hipM[0] - g[sm[n - 1]].hipM[0]);
  const net = sm.length > 1 ? Math.abs(g[sm[sm.length - 1]].hipM[0] - g[sm[0]].hipM[0]) : NaN;
  const ftMid = mid(x.an, x.anB);
  return {
    dir, tb,
    v: {
      footToContact: (x.wr[0] - x.an[0]) * dir / Lref,
      contactHeight: (x.hipM[1] - x.wr[1]) / Lref,
      ballDrop: ballDrop(S, x),
      ballWrist: ballWrist(S, x),
      carry: Number.isFinite(carry) ? carry / Lref : NaN,
      carryAngle,
      swingPlane,
      forearm: Math.atan2(x.el[1] - x.wr[1], Math.abs(x.wr[0] - x.el[0]) || 1e-6) * 180 / Math.PI,
      eyeSide: eyeRange(S, t0, -pw - 0.3),
      eyeSpeed: eyeSpeed(S, t0, -pw - 0.3),
      contactFront: (x.wr[0] - x.hipM[0]) * dir / Lref,
      contactFrontOfNose: (x.wr[0] - x.nose[0]) * dir / Lref,
      contactAboveNose: (x.nose[1] - x.wr[1]) / Lref,
      racketDrop: di >= 0 ? drop / Lref : NaN,
      dropElbow: di >= 0 ? (g[di].sh[1] - g[di].el[1]) / Lref : NaN,
      headLunge: ((x.nose[0] - x.hipM[0]) - (g[ref].nose[0] - g[ref].hipM[0])) * dir / Lref,
      tossHeight: apex ? (x.nose[1] - apex[1]) / Lref : NaN,
      tossFront: apex ? (apex[0] - x.an[0]) * dir / Lref : NaN,
      tossHand: Number.isFinite(tossHand) ? tossHand / Lref : NaN,
      heelWeight: (x.hipM[0] - ftMid[0]) * dir / Lref,
      shiftSmooth: path > 0 ? net / path : NaN,
      elbow: ang(x.sh, x.el, x.wr),
      knee: Number.isFinite(knee) ? knee : NaN,
      takeback: tb >= 0 ? tbv / Lref : NaN,
      shift: tb >= 0 ? (x.hipM[0] - g[tb].hipM[0]) * dir / Lref : NaN,
      lean: Math.atan2((x.shM[0] - x.hipM[0]) * dir, x.hipM[1] - x.shM[1]) * 180 / Math.PI,
      finish: Number.isFinite(fin) ? fin / Lref : NaN,
    },
  };
}

export function frontRefs(S) {
  const rs = S.g.map(x => x ? dist(x.lSh, x.rSh) / x.L : NaN), rh = S.g.map(x => x ? dist(x.lHip, x.rHip) / x.L : NaN);
  return { rs, rh, rsRef: pct(rs, 0.95), rhRef: pct(rh, 0.95) };
}

export function metricsFront(S, x, R, opt = {}) {
  const { g, Lref } = S;
  if (!x) return null;
  const t0 = x.t;
  const turn = (r, ref) => Math.acos(Math.max(0, Math.min(1, r / ref))) * 180 / Math.PI;
  const pw = opt.pre || 1.2;
  const pre = winIdx(g, t0, -pw, 0);
  const [tb] = argmax(pre, i => turn(R.rs[i], R.rsRef));
  const shTurn = tb >= 0 ? turn(R.rs[tb], R.rsRef) : NaN;
  const [, hipTurn] = argmax(pre, i => turn(R.rh[i], R.rhRef));
  // 頭のブレ（版3）：腰に対する頭（両耳の中点）の左右の動き。鼻は顔の回転でも動き、画面上の位置は踏み込みでも動くので使わない
  const sway = y => (y.ear[0] - y.hipM[0]) / (Lref * y.sc);
  let head = tb >= 0 ? 0 : NaN; if (tb >= 0) for (const i of winIdx(g, t0, g[tb].t - t0, 0)) head = Math.max(head, Math.abs(sway(g[i]) - sway(g[tb])));
  // 利き手側の符号：インパクト付近で肩幅が最大のフレームで判定
  const near = winIdx(g, t0, -0.15, 0.3);
  const [wf] = argmax(near, i => dist(g[i].lSh, g[i].rSh));
  const ref = wf >= 0 ? g[wf] : x;
  const sideSign = Math.sign(ref.sh[0] - ref.shO[0]) || 1;
  const shW = dist(ref.lSh, ref.rSh) || 1;
  const hipAtImpact = turn(dist(x.lHip, x.rHip) / x.L, R.rhRef);
  const apex = tossApex(S, t0);
  return {
    tb,
    v: {
      hipAtImpact,
      hipRot: Number.isFinite(hipTurn) ? hipTurn - hipAtImpact : NaN,
      footToContactSide: Math.abs(x.wr[0] - x.an[0]) / shW,
      eyeFront: eyeRange(S, t0, -pw - 0.3, true),
      eyeSpeed: eyeSpeed(S, t0, -pw - 0.3),
      tossSide: apex ? (apex[0] - x.nose[0]) * sideSign / Lref : NaN,
      contactLat: (x.wr[0] - x.nose[0]) * sideSign / shW,
      armSpace: Math.abs(x.wr[0] - x.hipM[0]) / shW,
      shTurn, hipTurn,
      xFactor: shTurn - hipTurn,
      head,
      tilt: Math.abs(Math.atan2(x.shM[0] - x.hipM[0], x.hipM[1] - x.shM[1]) * 180 / Math.PI),
      contactSide: (x.wr[0] - x.hipM[0]) * sideSign / shW,
      stance: dist(x.lAn, x.rAn) / Lref,
    },
  };
}

// 評価：フォーム得点（目安範囲からの距離）と再現性得点（ばらつき）
export function formScore(m, def) {
  if (!def.range || !Number.isFinite(m)) return null;
  const [a, b] = def.range, w = (b - a) * (def.fall || 1); // fall：範囲から外れたときの点数の下がり方（大きいほどゆるやか）
  if (m >= a && m <= b) return 100;
  const d = m < a ? a - m : m - b;
  return Math.max(0, Math.round(100 - d / w * 100));
}
export const consScore = (s, def) => Math.max(0, Math.min(100, Math.round(100 - s / def.tol * 35)));

// 再現性（ばらつき）は、集計に使う球がこの数以上のときだけ出す（v2.3.0。1球だと必ず100点になっていたため）
export const MIN_CONS = 3;
export function summarize(view, swings, inc, defs) {
  inc = inc || swings.map(() => true);
  defs = defs || METRICS[view];
  const rows = defs.map(def => {
    const vals = swings.map(s => s && s.v ? s.v[def.k] : NaN);
    const use = vals.filter((_, i) => inc[i]);
    const m = mean(use), s = sd(use), nOk = use.filter(Number.isFinite).length;
    const fs = formScore(m, def), cs = nOk >= MIN_CONS ? consScore(s, def) : null;
    let judge = 'ok', msg = '';
    if (def.range && Number.isFinite(m)) {
      if (m < def.range[0]) { judge = 'lo'; msg = def.lo; } else if (m > def.range[1]) { judge = 'hi'; msg = def.hi; }
    }
    return { def, vals, mean: m, sd: s, fs, cs, judge, msg };
  });
  let ws = 0, wv = 0; for (const r of rows) if (r.fs != null) { const w = r.def.pri ? 2 : 1; ws += w; wv += w * r.fs; }
  const csRows = rows.filter(r => (r.def.range || r.def.cons) && !r.def.nocons && Number.isFinite(r.mean) && r.cs != null);
  let cw = 0, cv = 0; for (const r of csRows) { const w = r.def.pri ? 2 : 1; cw += w; cv += w * r.cs; }
  const form = ws ? Math.round(wv / ws) : NaN, cons = cw ? Math.round(cv / cw) : NaN;
  const issues = [];
  for (const r of rows) {
    if (!Number.isFinite(r.mean)) continue;
    const pri = r.def.pri || '';
    if (r.def.range && r.judge !== 'ok' && r.msg) issues.push({ key: r.def.k, pri, label: r.def.label, score: r.fs, text: r.msg, kind: 'form' });
    if ((r.def.range || r.def.cons) && !r.def.nocons && r.cs != null && r.cs < 60) issues.push({ key: r.def.k, pri, label: r.def.label, score: r.cs, text: $t("{$0}のばらつきが大きく、毎球の再現性が低めです。", r.def.label), kind: 'cons' });
  }
  issues.sort((a, b) => (a.pri ? a.score - 100 : a.score) - (b.pri ? b.score - 100 : b.score));
  return { view, rows, form: Number.isFinite(form) ? form : null, cons: Number.isFinite(cons) ? cons : null, issues };
}

// 1球ごとの○×（範囲内か／一定さ指標は中央値からのずれ）
export function swingMark(row, i, inc) {
  const v = row.vals[i], d = row.def;
  if (!Number.isFinite(v)) return '';
  if (d.range) return v >= d.range[0] && v <= d.range[1] ? 'o' : 'x';
  if (d.cons) { const med = median(row.vals.filter((_, j) => !inc || inc[j])); return Math.abs(v - med) <= 1.5 * d.tol ? 'o' : 'x'; }
  return '';
}

// 重点チェックの評価（正面・横の結果をまとめる）
export function evalChecks(res, shot = 'fore') {
  const SH = SHOTS[shot];
  return SH.checks.map(c => {
    const items = c.items.map(it => {
      const r = res[it.view] && res[it.view].shot === shot && res[it.view].sum.rows.find(x => x.def.k === it.k);
      if (!r || !Number.isFinite(r.mean)) return { ...it, label: (SH.metrics[it.view].find(d => d.k === it.k) || {}).label, score: null };
      const score = it.mode === 'cons' ? r.cs : r.fs;
      const text = it.mode === 'cons' ? (r.cs != null && r.cs < 65 ? $t("{$0}が球ごとにばらついています（±{$1}{$2}）。", r.def.label, r.sd.toFixed(r.def.dp), r.def.unit === '°' ? '°' : '') : '')
        : (r.judge !== 'ok' ? r.msg : '');
      return { ...it, label: r.def.label, unit: r.def.unit, dp: r.def.dp, mean: r.mean, sd: r.sd, score, text };
    });
    const sc = items.map(i => i.score).filter(v => v != null);
    const score = sc.length ? Math.round(Math.min(mean(sc), Math.min(...sc) + 25)) : null;
    const status = score == null ? 'na' : score >= 80 ? 'ok' : score >= 60 ? 'warn' : 'ng';
    return { ...c, items, score, status, msgs: items.filter(i => i.text).sort((a, b) => a.score - b.score).map(i => i.text) };
  });
}

// 解析品質チェック（ヒヤリハット）
export function qualityChecks(view, frames, S, impacts, expected, H, swingsMetrics, inc, shot = 'fore', auto = {}) {
  const defs = defsFor(shot, view), ballKeys = defs.filter(d => d.ball).map(d => d.k);
  const out = [];
  const nInc = inc ? inc.filter(Boolean).length : impacts.length;
  if (impacts.length && nInc < 3) out.push({ sev: '中', type: '有効スイング不足', text: $t("集計に使うスイングが{$0}球です。ばらつき（再現性）の判定には3球以上をおすすめします。", nInc) });
  swingsMetrics = swingsMetrics.filter((_, i) => !inc || inc[i]);
  const det = frames.filter(f => f.lm).length / (frames.length || 1);
  if (det < 0.9) out.push({ sev: det < 0.6 ? '高' : '中', type: '検出率低下', text: $t("骨格の検出率が{$0}%です。全身が画面に収まるよう撮影すると精度が上がります。", Math.round(det * 100)) });
  // 球数が自動（expected＝0）のときは、見つからなかったとき・はっきりしない動きがあるときだけ知らせる
  if (!expected) {
    if (!impacts.length) out.push({ sev: '中', type: 'スイング数不一致', text: $t("打球らしい動きが見つかりませんでした。種目と撮影する位置が合っているか、選手の全身が画面に映っているかを確認してください。") });
    else if (auto.unsure) out.push({ sev: '低', type: '球数があいまい', text: $t("自動で{$0}球と数えましたが、打球かどうか、はっきりしない動きが{$1}か所あります。球の一覧を確かめ、違うときは、画面の上の「球数」で撮った球の数を選んでください。", impacts.length, auto.unsure) });
  } else if (impacts.length !== expected) out.push({ sev: '中', type: 'スイング数不一致', text: $t("検出したスイングは{$0}球（想定{$1}球）。下の操作で追加・削除してください。", impacts.length, expected) });
  else if (auto.extra) out.push({ sev: '低', type: '球数の設定より多い動き', text: $t("球数の設定（{$0}球）のほかに、打球らしい動きが{$1}か所あります。その球も集計するときは、画面の上の「球数」を増やしてください。", expected, auto.extra) });
  if (auto.flip) out.push({ sev: '中', type: '撮影位置の疑い', text: $t('体の向きが、設定と前後逆に映っています。「撮影する位置」（正面・後ろ）の設定を確認してください。') });
  // 撮る角度の見積もりは±15°ほどの誤差があるので、大きくずれているときだけ知らせる
  if (auto.off >= 40) out.push({ sev: '中', type: '撮る角度のずれ', text: view === 'side' ? $t("真横から約{$0}°ずれた向きで撮れているようです。前足から打点までの距離・体重移動・テイクバックの深さが、実際より短く出ます。選手の真横から撮ると正確になります。", Math.round(auto.off / 10) * 10) : $t("正面（または真後ろ）から約{$0}°ずれた向きで撮れているようです。腰と肩の向き・打点の横の距離がずれて出ます。打球方向の正面か真後ろから撮ると正確になります。", Math.round(auto.off / 10) * 10) });
  // 動画の速さ（スローの指定）の疑い：打球のころの手首の速さ（胴の長さ/秒）が、人の振りの速さから大きく外れている。1/2倍のスローは、ゆっくりした振りと見分けられない（docs/impact-timing.md）
  const slow = auto.slow || 1, top = (auto.peaks || []).filter((v, i) => v > 0 && (!inc || inc[i])), mid = median(top), [lo, hi] = view === 'side' ? [6, 28] : [4, 18];
  const odd = !top.length ? '' : mid < lo * (shot === 'serveC' ? 0.6 : 1) ? slow > 1 ? $t("手首の動きがとても遅く測れています。動画が、選んだ速さ（1/{$0}倍）よりもさらにゆっくりなら、「動画の速さ」を選び直してください。", slow) : $t('手首の動きがとても遅く測れています。スロー動画のときは、「この動画を解析する」の上の「動画の速さ」を選んでください（選ぶと、解析し直します）。')
    : slow > 1 && mid > hi ? $t("手首の動きが速すぎます。「動画の速さ」（1/{$0}倍）の選びまちがいかもしれません。実際と同じ速さで再生される動画は、「実際と同じ速さ」を選んでください。", slow)
    : slow > 1 && Math.max(...top) > hi ? $t('手首の動きが、ほかの球よりずっと速い球があります。動画の途中で速さが変わっている（一部だけスロー）ときは、正しく測れません。「スロー動画のとき」の説明を確かめてください。') : '';
  out.slow = odd; if (odd) out.push({ sev: '中', type: '動画の速さの疑い', text: odd });
  const vis = mean(S.g.map(x => x && x.wrVis));
  if (Number.isFinite(vis) && vis < 0.5) out.push({ sev: '中', type: '手首の視認性', text: $t('利き手の手首が見えにくい場面が多いです。体で手が隠れない位置から撮影を。') });
  if (Number.isFinite(S.Lref) && S.Lref < H * 0.1) out.push({ sev: '低', type: '被写体が小さい', text: $t('人物が小さく映っています。全身が入る範囲でもう少し近づくと精度が上がります。') });
  if (ballKeys.length && swingsMetrics.length) {
    const bd = swingsMetrics.filter(s => s && ballKeys.some(k => Number.isFinite(s.v[k]))).length;
    if (bd < swingsMetrics.filter(Boolean).length) out.push({ sev: '低', type: 'ボール検出不足', text: $t("ボールの位置を測れたのは{$0}球です。背景に動く白い物（白いウェアの人など）が入らず、三脚で固定し、明るい場所・60コマ/秒以上で撮ると検出しやすくなります。", bd) });
  }
  if (view === 'side' && swingsMetrics.length > 1) {
    const dirs = new Set(swingsMetrics.filter(Boolean).map(s => s.dir));
    if (dirs.size > 1) out.push({ sev: '中', type: '方向の不一致', text: $t('打球方向がスイングごとに逆に判定されました。真横から撮れているか確認してください。') });
  }
  if (view === 'front' && (shot === 'fore' || shot === 'back') && swingsMetrics.length) {
    const t = mean(swingsMetrics.filter(Boolean).map(s => s.v.shTurn));
    if (Number.isFinite(t) && t < 30) out.push({ sev: '中', type: '撮影方向の疑い', text: $t('肩の回旋がほとんど検出されません。正面から撮影されているか確認してください。') });
  }
  return out;
}

// 身長から実寸換算：膝が伸びて上体がまっすぐなコマで「目〜足首」の高さを測り、身長の約89%として換算
export function cmScale(S, heightCm) {
  if (!(heightCm > 80 && heightCm < 230)) return null;
  const per = [];
  for (const x of S.g) {
    if (!x) continue;
    const kn = Math.min(ang(x.lHip, x.lKn, x.lAn), ang(x.rHip, x.rKn, x.rAn));
    const tilt = Math.abs(Math.atan2(x.shM[0] - x.hipM[0], x.hipM[1] - x.shM[1]) * 180 / Math.PI);
    const px = (x.lAn[1] + x.rAn[1]) / 2 - x.eye[1];
    if (kn > 165 && tilt < 15 && px > 0) per.push(heightCm * 0.89 * x.L / px);
  }
  if (per.length < 5) return { perTorso: NaN, n: per.length, ok: false };
  const perTorso = median(per);
  return { perTorso, n: per.length, ok: perTorso / heightCm > 0.2 && perTorso / heightCm < 0.4 };
}

// 手持ち撮影の補正：コマごとのカメラの揺れ（累積）を骨格とボールの座標から差し引く
export function stabilize(rawFrames, W = 1, H = 1) {
  const steps = [];
  for (let i = 1; i < rawFrames.length; i++) { const a = rawFrames[i - 1].cam, b = rawFrames[i].cam, dt = rawFrames[i].t - rawFrames[i - 1].t; if (a && b) steps.push(Math.hypot(b[0] - a[0], b[1] - a[1]) * (dt > 0.05 ? 1 / 30 / dt : 1)); }
  if (!steps.length) return { frames: rawFrames, shake: null };
  const p95 = pct(steps, 0.95), level = p95 < 0.002 ? 'none' : p95 < 0.006 ? 'small' : p95 < 0.015 ? 'mid' : 'large';
  if (level === 'none') return { frames: rawFrames, shake: { level, p95, applied: false } };
  // 平行移動を戻したあと、画面中心まわりの回転（ロール）も戻す（画素で計算）
  const fp = 0.5 * Math.max(W, H) / Math.tan(33.5 * Math.PI / 180);
  const fix = (x, y, c) => {
    if (c.length >= 12) { // カメラの回転（3次元）で戻す：視線 = Rᵀ × 今の視線
      const R = c.slice(3), vx = x * W - W / 2, vy = y * H - H / 2, vz = fp;
      const qx = R[0] * vx + R[3] * vy + R[6] * vz, qy = R[1] * vx + R[4] * vy + R[7] * vz, qz = R[2] * vx + R[5] * vy + R[8] * vz;
      return [(qx / qz * fp + W / 2) / W, (qy / qz * fp + H / 2) / H];
    }
    let X = (x - c[0]) * W, Y = (y - c[1]) * H; const th = -(c[2] || 0), cx = W / 2, cy = H / 2, dx = X - cx, dy = Y - cy; X = cx + dx * Math.cos(th) - dy * Math.sin(th); Y = cy + dx * Math.sin(th) + dy * Math.cos(th); return [X / W, Y / H];
  };
  const frames = rawFrames.map(f => {
    const c = f.cam || [0, 0, 0];
    return { ...f, lm: f.lm ? f.lm.map(p => [...fix(p[0], p[1], c), p[2]]) : null, ball: (f.ball || []).map(b => [...fix(b[0], b[1], c), b[2]]) };
  });
  return { frames, shake: { level, p95, applied: true } };
}

// 左右反転（後ろから撮った映像を、正面から見た向きにそろえる。関節の左右の名前はそのまま）
function mirrorFrames(frames) {
  return frames.map(f => ({ ...f, lm: f.lm ? f.lm.map(p => [1 - p[0], p[1], p[2]]) : f.lm, ball: (f.ball || []).map(b => [1 - b[0], b[1], b[2]]) }));
}
// vopt.fromBack：ストロークの「正面」タブを、選手の後ろから撮った場合（左右を反転して正面と同じ基準で判定。目は見えないので耳の中点で目線を代用）
// rawFrames の時刻は、本当の時間（秒）。スロー動画は、画面側で直してから渡す。vopt.slow：何分の1のスローとして直したか（注意の文にだけ使う）
// expected：球数の設定（0＝自動で数える）
// vopt.seen：動画全体を粗く見たときに見つけた、打球らしい動きの数（細かく見ていない所の球は、速さが小さく測れて数えもれることがあるため）
export function analyzeView(view, rawFrames, W, H, hand, expected, impactsOverride, exclOverride, shot = 'fore', heightCm = 0, vopt = {}) {
  const SH = SHOTS[shot], opt = { dirByFoot: SH.dirByFoot, pre: SH.pre }, back = !!vopt.fromBack && view === 'front' && !shot.startsWith('serve');
  // 姿勢の下ごしらえと自動検出は、同じ動画・同じ設定なら使い回す（◀▶や除外のたびに計算し直さない）。vopt.cache：動画ごとの入れ物
  const key = [view, W, H, hand, shot, back, expected, rawFrames.length].join('|'), C = vopt.cache || {};
  if (C.key !== key) {
    const stab = stabilize(rawFrames, W, H), filled = fillGaps(stab.frames), frames = smooth(filled), F = back ? mirrorFrames(filled) : filled;
    const S = series(back ? mirrorFrames(frames) : frames, W, H, hand, SH.foot, { headEye: back }), times = frames.map(f => f.t);
    const auto = findImpacts(F, S, W, H, { view, shot, hand, expected, minGap: shot.startsWith('serve') ? 2.0 : 0.9 });
    for (const b of auto.list) { let k = shownIdx(frames, b.t); if (k + 1 < times.length && times[k + 1] - b.t < b.t - times[k]) k++; b.k = k; }
    Object.assign(C, { key, stab, frames, F, S, times, auto, drawFrames: stab.shake && stab.shake.applied ? preprocess(rawFrames) : frames });
  }
  const { stab, frames, F, S, times, auto, drawFrames } = C, autoImpacts = auto.list.map(b => b.k), impacts = impactsOverride || autoImpacts;
  // 自動で見つけた球は、コマの間まで求めた時刻で測る。◀▶で動かした球・手で足した球は、選んだコマの時刻で測る
  const balls = impacts.map(k => auto.list.find(b => b.k === k) || { k, t: times[k], dir: auto.dirAt(times[k]) });
  const R = view === 'front' ? frontRefs(S) : null;
  const swings = balls.map(b => { const x = S.to(poseAt(F, b.t)); return view === 'side' ? metricsSide(S, x, { ...opt, dir: b.dir }) : metricsFront(S, x, R, opt); });
  const excl = impacts.map((_, i) => !!(exclOverride && exclOverride[i]));
  const inc = excl.map(e => !e);
  const sum = summarize(view, swings, inc, defsFor(shot, view));
  const extra = expected ? Math.max(auto.extra, (vopt.seen || 0) - expected) : 0, quality = qualityChecks(view, rawFrames, S, impacts, expected, H, swings, inc, shot, { extra: impactsOverride ? 0 : extra, unsure: impactsOverride ? 0 : auto.unsure, flip: auto.flip, off: auto.off, slow: vopt.slow, peaks: balls.map(b => { let m = 0; for (let i = shownIdx(frames, b.t - 0.15); i < times.length && times[i] <= b.t + 0.15; i++) m = Math.max(m, S.speed[i]); return m; }) });
  const cm = cmScale(S, heightCm);
  // info：知らせるだけのもの（品質ログには入れない）
  if (stab.shake && stab.shake.applied) quality.push({ sev: stab.shake.level === 'large' ? '中' : '低', type: '手持ち撮影（揺れ補正）', info: stab.shake.level !== 'large', text: stab.shake.level === 'large' ? $t('揺れが大きい映像です。補正していますが、体重移動・目線・トス位置など時間をまたぐ項目の精度が下がっています。固定具の利用をおすすめします。') : $t('カメラの揺れを検出し、補正して計算しました。') });
  if (vopt.slow > 1) quality.push({ sev: '低', type: 'スロー動画', info: true, text: $t("1/{$0}倍のスロー動画として、本当の時間に直して計算しました（秒の表示も、本当の時間です）。", vopt.slow) });
  if (back) quality.push({ sev: '低', type: '後ろからの撮影', info: true, text: $t('後ろから撮った映像を左右反転し、正面と同じ基準で判定しました。目は映らないため、目線は耳の位置（頭の高さ）で代用しています。') });
  if (cm && !cm.ok) quality.push({ sev: '低', type: '実寸換算不可', text: cm.n < 5 ? $t('まっすぐ立っている場面が少なく、身長からの実寸換算ができませんでした。打つ前に1秒ほど直立した姿勢を映すと換算できます。') : $t('身長からの換算結果が不自然です（体の一部が映っていない可能性）。実寸表示を省略しました。') });
  // slowNote：動画の速さの指定がちがうかもしれないときの知らせ。impT：球ごとの打球の時刻（秒）。impacts はそれにいちばん近いコマの番号（画像・◀▶用）
  return { shot, view, fromBack: back, frames, drawFrames, S, times, impacts, impT: balls.map(b => b.t), autoImpacts, autoT: auto.list.map(b => b.t), extra, extraT: auto.extraT, weakT: auto.weakT, unsure: auto.unsure, excl, swings, sum, quality, slowNote: quality.slow, cm: cm && cm.ok ? cm : null, shake: stab.shake };
}

// ---- 検証（正解データ）----
// labels: [{shot, view, k, value, app:'o'|'x', user:'o'|'x', mv:指標の版}]
// 測り方を変える前の判定（mv が指標の版より古いもの）は、値の意味が違うので使わない
export const isCurrent = l => { const d = SHOTS[l.shot]?.metrics[l.view]?.find(x => x.k === l.k); return !!d && (l.mv || 2) >= (d.ver || 1); };
export function agreement(labels) {
  const by = {};
  for (const l of labels.filter(isCurrent)) { const key = `${l.shot}|${l.view}|${l.k}`; (by[key] = by[key] || []).push(l); }
  return Object.entries(by).map(([key, L]) => {
    const [shot, view, k] = key.split('|');
    const def = defsFor(shot, view).find(d => d.k === k) || {};
    // 範囲で判定する指標は、今の目安（調整後を含む）で判定し直して一致率を出す
    const appNow = l => def.range && Number.isFinite(l.value) ? (l.value >= def.range[0] && l.value <= def.range[1] ? 'o' : 'x') : l.app;
    const n = L.length, agree = L.filter(l => appNow(l) === l.user).length;
    return { shot, view, k, label: def.label, def, n, agree, rate: n ? agree / n : NaN, suggest: def.range ? suggestRange(L, def) : null };
  });
}
// 利用者の○×に最もよく一致する目安の範囲を探す（下限・上限の総当たり）
export function suggestRange(L, def) {
  const vals = L.map(l => l.value).filter(Number.isFinite).sort((a, b) => a - b);
  if (L.length < 6 || new Set(L.map(l => l.user)).size < 2) return null;
  const cuts = [-Infinity, ...vals.slice(0, -1).map((v, i) => (v + vals[i + 1]) / 2), Infinity];
  const score = (lo, hi) => L.filter(l => Number.isFinite(l.value) && ((l.value >= lo && l.value <= hi) ? 'o' : 'x') === l.user).length;
  let best = null;
  for (let i = 0; i < cuts.length; i++) for (let j = i; j < cuts.length; j++) {
    const sc = score(cuts[i], cuts[j]);
    // 同点なら今の範囲に近いものを優先
    const pen = Math.abs((Number.isFinite(cuts[i]) ? cuts[i] : def.range[0]) - def.range[0]) + Math.abs((Number.isFinite(cuts[j]) ? cuts[j] : def.range[1]) - def.range[1]);
    if (!best || sc > best.sc || (sc === best.sc && pen < best.pen)) best = { sc, pen, lo: cuts[i], hi: cuts[j] };
  }
  const span = def.range[1] - def.range[0] || 1;
  const lo = Number.isFinite(best.lo) ? best.lo : Math.min(def.range[0], vals[0]) - span;
  const hi = Number.isFinite(best.hi) ? best.hi : Math.max(def.range[1], vals[vals.length - 1]) + span;
  const cur = score(def.range[0], def.range[1]);
  return { lo: +lo.toFixed(3), hi: +hi.toFixed(3), rate: best.sc / L.length, curRate: cur / L.length };
}
