# ゲーム制作のスキル（Claude Code / Codex）

three.js のブラウザ3Dゲーム向けに公開されているスキルを調べ、このプロジェクトに合うものを `.claude/skills/` に入れた（2026-12-18、Claude）。
出どころは X のポスト（@joye_ll「Three.js でブラウザ3Dゲームを作るスキル8選」）のツリー。

## 入れたスキル（`.claude/skills/`、どれも MIT。各フォルダに LICENSE と SOURCE.md）
Claude Code はこのリポジトリで作業するとき、説明文に合う場面で自動で読み込む。

| スキル | 出どころ | 使う場面 |
|---|---|---|
| `threejs-game-ui-designer` | majidmanzarpour/threejs-game-skills | HUD・メニュー・結果画面・タッチUI・安全領域・文字のはみ出し |
| `threejs-qa-release` | 同上 | プレイテスト・スマホ確認・スクリーンショット・canvas の画素の検査・公開前の確認 |
| `threejs-debug-profiler` | 同上 | 画面が真っ黒・ブルームのNaN・描画/実行エラー・描画回数・メモリの調査 |
| `threejs-aaa-graphics-builder` | 同上 | 見た目の底上げ。10項目の採点表（`references/visual-scorecard.md`）で見た目を厳しく採点する |
| `diagnosing-visual-defects` | HuberyLL/ponlai | 帯・継ぎ目・ちらつき・黒い斑点などの原因を、部品を1つずつ消して二分探索で突き止める（コードを変える前に） |
| `verifying-rendering-changes` | 同上 | 「画面が変わっていないこと／意図どおり変わったこと」を同じ視点の前後比較で証明する |
| `measuring-performance-changes` | 同上 | 速くなったかを信じられる数字で測る（A/A で揺れを測ってから A/B） |
| `writing-tools-and-checks` | 同上 | 何度も書く使い捨てスクリプトを道具に、繰り返す間違いをチェック（テスト）にする |

### このプロジェクトでの注意
- **外部の生成サービスは使わない**。上のスキルには Tripo・Gemini・ElevenLabs で素材を作る手順への言及があるが、このプロジェクトは課金サービス禁止（AGENTS.md）で、建物・車・人は手続き的に作る立体モデル。素材生成の段は飛ばす。
- **three.js の版**：このプロジェクトは 0.170。スキルの例は新しい版（r186 前後）を前提にしていることがある。API 名が違うときは `node_modules/three` の実物に合わせる。
- **性能の数字**：この開発環境（SwiftShader）では 1〜2fps しか出ないので、`measuring-performance-changes` の計測は実機GPUで行う（AGENTS.md）。ロジックの重さは `__G.simulate` で測れる。
- ponlai のスキルは、プロジェクト固有の事実を `docs/bindings/<スキル名>.md` に書く前提。まだ無いので、スキルが自分で探す（静止画の出し方は `tools/crime.js` と `__G.setYaw`、デバッグの窓口は `window.__G`、スマホ配置は `tools/codex-qa/mobile.cjs`）。使って分かった事実は binding として足してよい。

## 入れなかったもの（理由）
| リポジトリ | 内容 | 入れない理由 |
|---|---|---|
| majidmanzarpour/threejs-game-skills の `threejs-3d-generator` / `image-generator` / `audio-generator` | Tripo・Gemini・ElevenLabs で素材を作る | 外部APIの課金が必要（禁止） |
| 同 `threejs-game-director` | 10個のスキルを束ねる総指揮 | 外部生成の鍵の確認スクリプトを含み、Vite/TS の新規作成前提。必要な部分は上の4つで足りる |
| 同 `threejs-gameplay-systems` / `threejs-aaa-vfx-builder` | 新規ゲームの雛形・必殺技系の特効 | 新規の Vite/TS 雛形が中心。打撃感（ヒットストップ・揺れ）の考え方は参考になる |
| CloudAI-X/threejs-skills | three.js r186 の正しい書き方・よくある古い書き方 | このプロジェクトは 0.170 なので、r186 の書き方に寄せると逆に壊れる。three.js を上げるときに入れる |
| op7418/guizang-game-skill | AI素材＋three.js で3Dアクションを作り1つのHTMLに | AGPL-3.0（取り込むと公開義務が広がる）、外部の生成素材が前提 |
| gokayfem/reference-to-game | 参考画像・動画の雰囲気を保ってゲーム化 | 今は参考画像から作る段階ではない。199MB と大きい |
| qianyiai/zero-asset-3d-game | 外部素材なし・1MB未満の単一HTMLの3Dゲーム | 考え方はこのプロジェクトと同じ（手続き的な形・WebAudio合成）。ただし地図データ（1.2MB）を使うので「1MB未満」は守れない |
| HuberyLL/ponlai の残り（WebGPU/TSL、物理ベースの見た目合わせ等） | WebGPU の描画パイプライン向け | このプロジェクトは WebGL |
| amirmushichge/anime-game-builder | アニメ調の街の Codex スキル | 画風が違う。ライセンス表記なし |
| gamedev-skills/awesome-gamedev-agent-skills | 82個のスキルの一覧（Apache-2.0） | 一覧なので、必要になったら探す先として覚えておく |

## ほかのプロジェクトで使うとき
- Claude Code：上のフォルダを、そのプロジェクトの `.claude/skills/` か、PCの `~/.claude/skills/` にコピーする。
- Codex：`~/.agents/skills/`（Codex のスキルの置き場所）にコピーする。
- 元のリポジトリから入れ直す場合：`https://github.com/majidmanzarpour/threejs-game-skills` の `skills/`、`https://github.com/HuberyLL/ponlai` の `skills/`。
