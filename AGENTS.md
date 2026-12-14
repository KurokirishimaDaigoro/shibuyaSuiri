# AGENTS.md — 渋谷クロ / SHIBUYA RAIN 開発メモ（Codex・Claude 共通）

ブラウザで動く three.js の3Dオープンワールド。夜の雨の渋谷（OSM由来データ）で、
GTAオンライン風のクライム×アモングアス風の正体隠しを遊ぶ。仕様は `PLAN.md` 第2部。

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
- `main` に push すると GitHub Pages（https://kurokirishimadaigoro.github.io/shibuyaSuiri/ ）へ自動公開される。
- 作業はブランチ（例 `claude/kuro-mode`, `codex/...`）で行い、`main` への合流はユーザーに確認してから。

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
スマホの攻撃・構え・しゃがみ・武器切替ボタンは未実装。`input.press('attack')`、`input.press('crouch')`（トグル）、`input.hold('aim', true/false)`、`input.press('weaponNext')` に繋げばよい。

## テスト・デバッグ用フック
`window.__G` に主要オブジェクトがある（game, combat, police, stealth, input, player, traffic, crowd, world, camera …）。
- `__G.simulate(sec, step=0.05)`：描画せずに試合を早回しする（CPU描画で遅い環境でもロジックを確認できる）。
- `__G.setMode('crime'|'free'|'title')`, `__G.setYaw(yaw, pitch, dist)`。
- `node tools/sim.js [shiro|kuro] [秒]`：ヘッドレスで1試合を回し20秒ごとに状態を表示（会議は自動スキップ）。
- `node tools/crime.js title reveal kill gun chars meet sim`：Claude の手動確認シナリオ。`shots/k_*.png` に画像を出す。
  ※正式な自動テスト（CI）は Codex 担当。これらは流用してよい。

Playwright は `NODE_PATH=$(npm root -g)` で読み込む。swiftshader では1〜2fps程度しか出ないので、FPSの評価は実GPUで行うこと。

## 規約
- 画像を板に貼るだけの表現は禁止。建物・車・人・小物は立体モデル。
- 数値は `tuning.js` に置く。直書きしない。
- 地図データは ODbL。「© OpenStreetMap contributors」の表記を消さない。
- 画面の文言は日本語。
