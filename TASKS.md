# TASKS.md — 改善タスク一覧

AIとユーザーの共通のやることリストです。自動開発（`docs/automation/DESIGN.md`）は、この表の上から順に1つずつ取り組みます。

## 書き方
- **優先**：P1（不具合・すぐやる）＞ P2（体験の改善）＞ P3（あれば良い）。同じ優先度なら上の行が先。
- **分類**：バグ／UI／操作性／演出／バランス／性能／テスト／文書／基盤
- **担当**：Claude／Codex／共同／ユーザー（AGENTS.md の分担表に従う）
- **状態**：
  - `提案`：AIや外部（Museなど）が出した案。ユーザーが `着手可` にするまで手を付けない。確定仕様（SPEC.md）に触れる案は必ずここに置く。
  - `着手可`：取り組んでよい。
  - `作業中 #PR番号`：PRを作って作業している。
  - `承認待ち #PR番号`：レビューと修正が終わり、マージを待っている（小さな改善は自動マージ、ゲーム性の変更はユーザーのマージ）。
  - `完了`／`保留`／`中止`
- **依存**：先に終わっている必要があるタスクのID。依存先が `完了`（マージ済み）になるまで着手しない。
- **触るファイル**：主に変更するファイル。`作業中`・`承認待ち` のタスクと同じファイルを触るタスクには着手しない（PR同士の競合を防ぐ）。

## 基盤（自動ブラッシュアップ環境）
| ID | 優先 | 分類 | 内容 | 担当 | 状態 | 依存 | 触るファイル |
|---|---|---|---|---|---|---|---|
| A-1 | P1 | 基盤 | CI（ビルド・単体テスト・Playwright動作確認）と引き継ぎ文書（SPEC/TASKS/PROGRESS/AGENTS/CLAUDE） | Claude | 完了 #1 | — | `.github/workflows/ci.yml`, `tools/ci/`, `*.md`, `package.json` |
| A-2 | P1 | 基盤 | ユーザー設定：mainのルールセット（済）、Actionsの権限・予算・変数 `AI_KILL`・Secret（手順は DESIGN.md 4章。ラベルは A-3 の setup で作る） | ユーザー | 作業中 | A-1 | （GitHubの設定） |
| A-3 | P1 | 基盤 | 管理用Issue（司令塔）と停止フラグ・緊急停止・回数の記録のワークフロー | Claude | 作業中 #2 | A-1, A-2 | `.github/workflows/ai-control.yml`, `tools/automation/` |
| A-4 | P1 | 基盤 | Claudeの修正（claude-code-action）：Codexの指摘に1PRあたり最大3往復で対応 | Claude | 着手可 | A-3 | `.github/workflows/ai-fix.yml` |
| A-5 | P1 | テスト | 検証：Actionsのbotが書いた `@codex review` でCodexが再レビューするか／Codexのbot名と届き方 | Claude | 着手可 | A-4 | （検証用のPR） |
| A-6 | P2 | 基盤 | 自律ブラッシュアップ：ゲームを分析して改善候補を TASKS.md に登録し、上から順にPRを作る | Claude | 着手可 | A-5 | `.github/workflows/ai-develop.yml` |
| A-7 | P3 | 基盤 | 外部（Museなど）からのタスク追加：Issueテンプレート「改善提案」→ `提案` として登録 | Claude | 提案 | A-6 | `.github/ISSUE_TEMPLATE/` |
| A-8 | P2 | 基盤 | 小さな改善の自動マージ（`ai-merge.yml`）：区分ラベル・CI合格・Codexの未解決の指摘なし・禁止ファイルなしで自動マージし、Pagesを更新 | Claude | 着手可 | A-3 | `.github/workflows/ai-merge.yml` |
| A-9 | P2 | 基盤 | 日本語の確認サイト（別リポジトリ）：PR・区分・CI・Codexのレビュー・タスク・停止状態をスマホで見られるページ。https://kurokirishimadaigoro.github.io/shibuyaSuiri-status/ | Claude | 完了 | — | （別リポジトリ） |

## ゲーム
| ID | 優先 | 分類 | 内容 | 担当 | 状態 | 依存 | 触るファイル |
|---|---|---|---|---|---|---|---|
| T-101 | P1 | UI | 幅320pxで目的パネルが「しゃがむ」「武器切替」ボタンに重なる（`npm run test:mobile` が失敗） | Codex | 完了 #3 #4 | — | `index.html`, `src/main.js` |
| T-102 | P2 | 性能 | 封鎖の光の壁（最大1000枚）の描画負荷が大きい（SwiftShaderで60〜70ms）。実機GPU・スマホで計測し、必要なら軽くする | Codex | 着手可 | — | `src/districtEffects.js` |
| T-103 | P2 | バランス | AI同士の試合で、封鎖死・修理数・勝率のばらつきが大きい。試合数を増やして評価し、目標（勝率5割前後・修理2〜3か所）に調整 | 共同 | 着手可 | — | `src/tuning.js`, `src/game.js` |
| T-104 | P2 | 文書 | README の「スマホ用の攻撃・構え・しゃがみボタンは未実装」が古い（Codexが実装済み）。スマホの操作表を更新 | Claude | 完了 #4 | — | `README.md` |
| T-105 | P3 | 演出 | 道具の光の柱が、部品ケースだけ少し明るすぎる。工具セットと揃える | Claude | 完了 #4 | — | `src/districtEffects.js` |
| T-106 | P3 | バランス | 試合をまたぐランク（経験値で服の色や称号を解放、見た目だけ） | Claude | 提案 | — | `src/game.js`, `src/main.js` |
| T-107 | P3 | バランス | クロ側の成長要素（殺害・妨害で妨害が速くなる等） | Claude | 提案 | — | `src/game.js`, `src/tuning.js` |
