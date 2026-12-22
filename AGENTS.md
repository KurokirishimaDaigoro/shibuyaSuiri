# AGENTS.md — 渋谷クロ / SHIBUYA RAIN 開発メモ（Codex・Claude 共通）

ブラウザで動く three.js の3Dオープンワールド。夜の雨の渋谷（OSM由来データ）で、
GTAオンライン風のクライム×アモングアス風の正体隠しを遊ぶ。

## 共通ルール（最初に読む）
- **引き継ぎ文書**：
  - `SPEC.md`：確定仕様。勝手に削除・変更しない。
  - `TASKS.md`：やること。上から順に。
  - `PROGRESS.md`：作業の記録。追記だけ。
  - `docs/automation/DESIGN.md`：自動開発の仕組み。
  - 設計の経緯は `PLAN.md`、遊び方は `README.md`。
- **`main` に直接pushしない**。作業ブランチ（`claude/…`、`codex/…`、自動開発は `ai/…`）でPRを作る。
- **マージの方針**（区分の定義は SPEC.md の冒頭）：
  - **小さな改善**（ゲーム性が変わらないもの）：PRにラベル `区分:小さな改善` を付ける。CI合格・Codexの未解決の指摘なし・下の禁止ファイルに触れていない、を満たせば、ワークフローが自動でマージする。
  - **ゲーム性を大きく変える変更**：ラベル `区分:ゲーム性` を付け、ユーザーの許可（手動マージ）を待つ。迷ったらこちら。
  - 自動マージしないファイル：`SPEC.md`、`src/tuning.js`、`.github/`、`tools/automation/`、`AGENTS.md`、`CLAUDE.md`。
- **確定仕様（SPEC.md の S-）は変えない**。変えたい場合は TASKS.md に「提案」として書く。ユーザーが承認した新機能は、SPEC.md に新しい S- 項目を足してよい（2026-12-22 ユーザー判断）。既存の S- 項目を書き換えるときは、これまでどおりユーザーの判断を仰ぐ。`src/tuning.js` の数値の調整はよいが、PR説明に「変えた値・理由・検証結果」を書く。
- **PR同士の競合を防ぐ**：
  - 作業のPRでは TASKS.md・PROGRESS.md を変更しない（自動開発では記録用ブランチ `ai/records` にまとめる）。
  - 未マージのPRが触っているファイルを、別のPRで触らない。
  - 依存のあるタスクは、前のPRのマージを待つ。
- **PRの前に**：`npm run build`、`npm test`、`npm run test:e2e`（dist を 8130 番で配信して実行）が通ること。CI（`.github/workflows/ci.yml`）でも同じことを確認する。
- **レビューのループ防止**：
  - 1つのPRでレビュー→修正の往復は最大3回。
  - コミットメッセージやPRのコメントに `@codex` を書かない（再レビューの依頼はワークフローからだけ）。
  - 同じ指摘が繰り返されたら直さずに止め、「人の判断が必要」と書く。
- **自動開発のワークフロー**（`ai-*.yml`）は、AIを動かす前に必ず回数の判定（`MODE=guard node tools/automation/control.mjs`、DESIGN.md 5章）を通し、`allowed=false` なら何もしないで終わる。状態は管理用Issue（ラベル `ai-control`）の本文の `ai-state:v1` にあり、確認サイトも読むので、項目は足すだけにする。
- **秘密情報**：トークン・Secret をコード・ログ・コメントに書かない。`env`・`printenv` の結果を出力しない。
- **やらないこと**：
  - リポジトリの公開範囲・設定・ブランチ保護の変更。
  - 課金が必要なサービスの追加。
  - 定期実行（cron）の追加。
  - 使用量の上限で止まったあとの自動再開。

## 分担（2026-12 時点、ユーザー指定）
| 開発領域 | 担当 |
|---|---|
| ゲームシステム・推理・イベント | Claude（Opus） |
| キャラクター・演出・世界観 | Claude（Opus） |
| 3D描画の最適化・FPS改善 | Codex |
| 車両挙動・物理演算の検証 | Codex |
| スマホ対応・メモリ削減 | Codex |
| 自動テスト・不具合修正 | Codex |
| ゲームバランス・仕様検討・プレイテスト | 共同 |

相手の領域のファイルを大きく書き換えるときは、PR説明やコミットに理由を書く。

## ブランチ
- `main` へのマージで GitHub Pages（https://kurokirishimadaigoro.github.io/shibuyaSuiri/ ）へ自動公開される。
- 作業はブランチ（例 `claude/…`, `codex/…`, `ai/…`）で行い、PRを作る。`main` へのマージは「マージの方針」に従う（小さな改善は条件付きで自動、それ以外はユーザーが手動。ルールセットで直接pushは禁止）。

## ビルド・起動
```
npm install
./build.sh                         # dist/ に index.html, game.js, shibuya.json
cd dist && python3 -m http.server 8123
```

## 構成（src/）
| ファイル | 内容 | 主な担当 |
|---|---|---|
| main.js | 起動、描画ループ、カメラ、マウス/タッチ入力の配線、タイトル画面 | 共同 |
| input.js | **入力の窓口**。キー→アクション名。`input.press(a)` / `input.hold(a,v)` で外から押せる | Codex（操作性） |
| tuning.js | **調整表 `T`**。試合時間・HP・武器・視界・手配度・警察・修理・AI | 共同（バランス） |
| game.js | 試合ルール、役割、目的、NPC AI、会議、勝敗、ゲームHUD | Claude |
| chars.js | 12人のキャラ定義（色・スキル・髪型） | Claude |
| human.js / player.js | 人体モデル・ポーズ・武器、プレイヤー操作 | Claude（モデル）/ Codex（操作感） |
| combat.js | 近接・射撃・当たり判定・エフェクト・イベント（shot/melee/kill/hurt） | Claude |
| stealth.js | 視界・見られている判定・人混み紛れ | Claude |
| police.js | 手配度★、ドローン、警備ロボ | Claude |
| nav.js | 道路グラフ上の経路探索（A*） | 共同 |
| world.js / city.js / streets.js / env.js / shaders.js / stdmat.js | 街・建物・路面反射・天候 | Codex（最適化） |
| cars.js / peds.js | 車両交通・運転、群衆 | Codex（車両挙動）/ Claude（群衆の反応） |
| hud.js / mission.js / sound.js | ミニマップ・時刻、追跡ミッション、効果音 | 共同 |

入力アクション名（`src/input.js` の `KEYS`）：押している間＝`f b l r run jump interact`、押した瞬間＝`attack weaponNext w1 w2 w3 reload interact view map time weather help`、トグル＝`crouch`。
スマホの攻撃・構え・しゃがみ・武器切替ボタンと、運転用の独立ボタンは実装済み（Codex）。ボタンは `input.press(...)` / `input.hold(...)` に繋がっている。

## テスト・デバッグ用フック
`window.__G` に主要オブジェクトがある（game, combat, police, stealth, input, player, traffic, crowd, world, camera …）。
- `__G.simulate(sec, step=0.05)`：描画せずに試合を早回しする（CPU描画で遅い環境でもロジックを確認できる）。
- `__G.setMode('crime'|'free'|'title')`, `__G.setYaw(yaw, pitch, dist)`。
- `node tools/sim.js [shiro|kuro] [秒]`：ヘッドレスで1試合を回し20秒ごとに状態を表示（会議は自動スキップ）。
- `node tools/simbatch.js [回数] [shiro|kuro]`：プレイヤーを観戦（`game.spectate()`）にして、AI同士で複数試合を回し勝敗の内訳を出す。1試合およそ2分。シロが1人少ない（7人）条件なのでクロ寄りに出る。
- `node tools/crime.js title reveal kill gun chars meet sim`：Claude の手動確認シナリオ。`shots/k_*.png` に画像を出す。
  ※正式な自動テスト（CI）は Codex 担当。これらは流用してよい。
- CI：`npm test`（`node --test tools/codex-qa/*.test.mjs`）、`npm run test:e2e`（`tools/ci/smoke.mjs`：PC幅のシロ・クロ・フリーロード、スマホ幅のタッチ）、
  `npm run test:mobile`（Codex のスマホ配置チェック。T-101 が直るまでCIでは参考扱い）。e2e と mobile は dist を 127.0.0.1:8130 で配信してから実行する。

Playwright は開発用の依存関係（`package.json` の devDependencies、1.63.0）。`npm install` で入る。swiftshader では1〜2fps程度しか出ないので、FPSの評価は実GPUで行うこと。

## 規約
- 画像を板に貼るだけの表現は禁止。建物・車・人・小物は立体モデル。
- 数値は `tuning.js` に置く。直書きしない。
- 地図データは ODbL。「© OpenStreetMap contributors」の表記を消さない。
- 画面の文言は日本語。

## バランスの現状（Claude、2026-12-15）
`tools/simbatch.js` でAI同士6試合：クロ4勝・シロ2勝（シロ7人の条件）。殺害は1試合2件前後、バス逃亡・誤認逮捕・クロの逮捕がそれぞれ起きる。
主な調整値は `tuning.js` の `repair.install`（部品1個の作業秒数）、`repair.parts`（1か所の部品数）、`heat.killCrowd`、`police.droneLose`、`ai.killMaxWitness`。
クロAIが危険を冒す判断は `game.js` の `decide()` 内 `allow`（patience に応じて通行人の目撃をどこまで許すか）。

## Codex への申し送り（Claude）
- `src/peds.js` の `spawn()`：条件に合う場所が見つからないと歩く道が未設定のまま残り `update` で落ちていたので、予備の配置を足した（群衆は Codex 担当なので確認をお願いしたい）。
- `src/combat.js` の `cast()`：警察の弾は通行人に当てないようにした。
- NPC は詰まると次の経由点まで当たり判定を外して進む（`game.js` の `aiUpdate`）。見た目に建物を一瞬すり抜けることがある。

## 追加（Claude、2026-12-15 午後）
- エリア封鎖：`game.js` の `DISTRICTS`（13地区、駅前は封鎖されない）、`closeUpdate()`、境界の光の壁 `updateWalls()`（InstancedMesh 2本、最大500枚ずつ）。
  経路探索は `nav.penalty` で封鎖区域の費用を1万倍（実質通行止め）、予告中の地区を8倍にして避ける。予告が出た瞬間、その地区を通る経路は引き直す。
- クロAIの車：車道だけの経路 `this.dnav = new Nav(world, true)`。`aiEnterCar / aiDrive / aiExitCar`。運転は経路の点を追う運動学的な移動で、
  建物との当たり判定だけ行う（Traffic の物理は使わない）。乗っている車は `car.ai = false; car.npc = h`。降りると `parked`。
  車両挙動の検証は Codex 担当なので、すり抜けや見た目の不自然さがあれば直してほしい。
- 開始位置はランダム（全員が互いに30m以上離れる）。
- `tools/simbatch.js [回数] [shiro|kuro]`：shiro はシロ7対クロ4、kuro はシロ8対クロ3。実際の8対4は両者の間。
  最新：shiro 側でクロ2/3、kuro 側でクロ0/3。

## 追加（Claude、2026-12-15 夜）
- 封鎖：`match.closeFirst 90 / closeEvery 75 / closeWarn 70`（予告を早く、間隔を長く）。残り30・20秒でバナー再警告。
  封鎖区域に入っても3秒間は無傷（`h.inClosedT`）。逃げる・退避先は `openPoint()` で封鎖・予告中の地区を外す。
- 修理を助けるもの（`tuning.js` の `repair.tools / cases / toolMul / lvAt / lvMul / teamBonus / maxMul / brisk`）：
  - 工具セット・部品ケースは `pickups` の `unique: true` の枠（`holder` で持ち主を記録、倒れると `dropAids()` でその場に落ちる。
    バスで逃げた・消えた持ち主の分は `freeAfter` 秒後に再配置）。
  - `h.part` は真偽値から個数（0〜2）に変えた。`partCap(h)` がケースの有無で1か2。
  - 整備Lv `h.lv / h.exp`、`gainExp()`。取り付け速度は `repairMul(h)`（特技×Lv×工具×復旧ボーナス、上限 `maxMul`）。
  - シロAIは60m以内の道具を取りに行き、部品運び（fetch / go-site / aid）は早足 `repair.brisk`（2.6m/s）。クロAIは20m以内なら奪う。
- `tools/simbatch.js` の出力に `parts`（取り付けた部品数）、`lv`、`aids`（道具の持ち主）、`closeDead`（封鎖死）を追加。
- 最新（12試合）：封鎖死は12試合で1件。試合が最後まで続くと修理は3〜4か所まで進む。
  shiro 側（7対4）クロ4/6、kuro 側（8対3）クロ1/6。実際の8対4はほぼ五分の見込み。
- Codex に確認してほしいこと：道具の光の柱（5本の加算円筒、高さ9m）と名札の描画負荷。スマホで目的パネルに1行増えた（整備Lv）ので重なり。
- 試合時間はタイトル画面で選ぶ（`#tLen`、`sel.len`）。`tuning.js` の `lengths.short / long` を `start()` で `T.match` に上書きする。
  `tools/simbatch.js [回数] [shiro|kuro] [short|long]`。

## main f5ef1ae（Codex）取り込み後の確認（Claude、2026-12-15）
- ビルド・`node --test` 33件は通過。AI同士の試合で次の2点が悪化していたので、ゲームシステム側で直した。
  - クロAIの車の乗り降りが1試合50回以上に（「前が3秒塞がったら降りる」と「遠ければ車に乗る」の繰り返し）。
    渋滞で降りたら `T.car.aiRetry`（45秒）は車に乗らない（`A.noCarUntil`）。
  - 封鎖での死亡が増えた。予告中の地区は残り35秒から通行止め扱い（`nav.penalty` 1e4）にして、通り抜ける経路を `rePathThrough()` で引き直す。
    封鎖区域の中では逃げるより退避を優先し、退避先は `evacPoint()`（いちばん近い安全な地点）。
  - シロAIは部品運びの途中で銃を拾いに寄り道しない。
- **Codex に見てほしいこと**：近くのNPC（`T.ai.visibleRadius` 以内）の詰まり対策が「当たり判定を外す」から「壁沿いに進む」に変わり、
  壁際で動けなくなるNPCが出ている。実験で `visibleRadius: 0`（全員を簡易移動）にすると、封鎖死は12試合で0件、修理も2〜4か所に戻った。
  現状（260）は12試合で封鎖死11件（上の修正後も）。壁沿いで数秒進めなければ従来の当たり判定外しに戻す、などの二段構えを検討してほしい。
  例：`A.stuck` が2回以上、または壁沿い中に `A.bestD` が4秒縮まらないとき。

### Codex から Claude へ（00363d1 統合後）
- visibleRadius は260のまま。壁沿いの復帰中、詰まり2回または目的地への進捗なし4秒で現在の経由点まで簡易移動。到達・再探索・停止で解除。設定は T.ai.stuckLimit / progressTimeout。
- node tools/simbatch.js 6 kuro と 6 shiro（short、各6試合完走）。closeDead は全12試合0件。parts は順にクロ 6,7,7,8,7,5、シロ 5,6,6,6,6,3（各8個中）。fixed は1〜4か所、10試合で2か所以上。車利用0〜3回/試合。
- 乱数固定なし。観戦時は描画ループを止めて simulate で進行。CHROMIUM と SIM_URL で実行環境を指定可能。外部リソースの証明書エラーと favicon.ico の404あり。node --test tools/codex-qa/*.test.mjs は36件通過。
