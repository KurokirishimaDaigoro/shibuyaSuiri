# PROGRESS.md — 進捗の記録

AIとユーザーの共通の作業記録です。

- **追記だけ**にします（過去の行は書き換えない）。複数のPRが同時に書いても競合しにくいよう、1つのPRで追記するのは1ブロックだけにします。
- 自動開発が動き始めたら、日ごとの実行回数（Claudeの修正・Codexのレビュー）と停止の理由もここに残します。回数の正式な集計は管理用Issue（`docs/automation/DESIGN.md`）で行い、ここは人が読む用の記録です。

## 現在の状態（2026-12-15）
- 公開版：`main` fa0c198（PR #4 Claude の磨き込み17項目、PR #3 Codex の小画面の操作改善・NPC復帰処理・HUD軽量化）
- 自動開発：未稼働（段階A-3の作業中）。`main` はルールセットで保護（PR必須・`build-and-test` 必須）
- 確認サイト：https://kurokirishimadaigoro.github.io/shibuyaSuiri-status/
- 既知の問題：TASKS.md の T-101〜T-103

## 記録
### 2026-12-15 Claude — A-1 CIと引き継ぎ文書
- CI（`.github/workflows/ci.yml`）：ビルド、単体テスト36件、Playwrightの動作確認（PC幅：シロ短め・クロ長め・フリーロード、スマホ幅：タッチ）。Codexのスマホ配置チェックは参考ジョブ（既知の不具合 T-101 があるため合否に含めない）。
- 文書：SPEC.md（確定仕様）・TASKS.md・PROGRESS.md を新設。AGENTS.md に共通ルール、CLAUDE.md にClaude向けの注意を追加。自動開発の設計を `docs/automation/DESIGN.md` に記載。
- 検証：手元で `npm test`（36件合格）と `npm run test:e2e`（4場面合格、約40秒）。
- 方針の変更（ユーザー指定）：ゲーム性が変わらない小さな改善は、条件を満たせば自動マージ。ゲーム性を大きく変える変更だけユーザーの許可を求める（区分の定義は SPEC.md の冒頭）。確認サイトはゲームとは別のリポジトリに作る（A-9）。
- Codex のレビューを確認：bot名 `chatgpt-codex-connector[bot]`。レビューのきっかけは「PRを開く／下書きを公開／`@codex review`」で、pushのたびには動かない。指摘1件（Secret検査の出力）を bf35cd1 で修正。

### 2026-12-15 Claude — A-3 管理用Issueとスマホからの操作
- PR #1 をユーザーが手動でマージ（Codex の再レビューは指摘なし、`build-and-test` 合格）。マージ直後の Pages の公開は一時的なエラー（成果物が見つからない）で失敗し、再実行で成功。
- ルールセット `main-protect`：PR必須（承認0）、`build-and-test` 必須、強制push・削除の禁止、例外なし。
- A-3：`ai-control.yml`（`/ai start|stop|focus|limit|status|report|approve|help`、Actions の画面からも操作）、`ai-stop.yml`（緊急停止ボタン）、`tools/automation/`（状態・回数の判定・取り消し）。AIはまだ動かない。
- 検証：`tools/automation/control.test.mjs`（偽の GitHub API で、作成→開始→他人のコメントを無視→回数の判定→停止で実行中の処理を取り消す→AI_KILL で開始できない、を確認）。`npm test` 44件合格。
- 確認サイト（A-9）を別リポジトリ `shibuyaSuiri-status` に公開。管理用Issueの状態（`ai-state:v1`）を読んで表示する。

### 2026-12-18 Claude — 磨き込み（PR #4）と PR #3 の統合、A-3 のレビュー対応
- PR #4（磨き込み17項目、`docs/polish-log.md`）：Codex の自動レビュー（PR を開いたときに動いた）の指摘2件（武器の配置の数値を `T.pickups.clearR / placeTries` へ、退くドローンの捕捉表示）を直してユーザーがマージ。
- PR #3（Codex）：PR #4 との `src/game.js` の競合（見られている人数の表示）を、差分更新に「警察に捕捉」の状態を加えて解消し、マージ。T-101・T-104・T-105 は完了。
- PR #2（A-3）：Codex のレビュー（1往復目）の4件に対応。管理用Issueの作成者が `github-actions[bot]` でも使える、状態の同時書き込み（concurrency と reconcile）、`/ai limit hours` を開始時間に反映、TASKS.md・PROGRESS.md をこの記録PRへ分離。
