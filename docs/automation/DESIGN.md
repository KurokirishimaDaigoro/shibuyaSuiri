# 自動ブラッシュアップ環境の設計

複数のAI（Claude・Codex、将来はMuse）が、ゲームの改善点を見つけ、PRを作り、レビューと修正を繰り返す仕組みの設計です。
段階的に導入します（TASKS.md の A-1〜A-9）。**ゲーム性が変わらない小さな改善は条件付きで自動マージし、ゲーム性を大きく変える変更はユーザーが手動でマージします**（区分の定義は SPEC.md の冒頭）。

## 1. 前提と制約
| 制約 | 守り方 |
|---|---|
| Claude Pro・Codex Plus の契約内 | Claude は `claude setup-token` で作るトークン（`CLAUDE_CODE_OAUTH_TOKEN`）だけで動かし、APIキーは登録しない。Codex は ChatGPT の GitHub 連携（コードレビュー）だけを使う |
| 追加のAPI課金なし | Claude の「追加の使用量（extra usage）」はオフ。Codex のクレジットは購入しない（自動で使われる設定はオフ）。GitHub の Actions の予算は $0（超過したら止まる） |
| PCの常時起動は不要 | すべて GitHub Actions とクラウドで動く。トークン作成の1回だけ、どこかの端末で Claude Code を動かす |
| Actions は無料枠内 | 公開リポジトリの標準ランナー（`ubuntu-latest`）だけ。全ジョブに制限時間。定期実行（cron）は置かない |
| `main` への直接push禁止 | ルールセット（4章）で「PR必須・CI合格必須・強制push禁止」 |
| マージ | 小さな改善は `ai-merge.yml` が条件を確かめて自動マージ（2章の下）。ゲーム性の変更・迷うものはユーザーが手動 |
| 使用枠の回復後に自動再開しない | 定期実行なし。使用量の上限で止まったら「停止中（使用量）」になり、再開はユーザーの `/ai start` だけ |
| リポジトリの公開範囲を変えない | ワークフローに設定変更の権限を与えない（`GITHUB_TOKEN` では公開範囲を変更できない）。AIへの指示でも禁止する |

## 2. 全体の流れ
```
ユーザー（スマホのGitHubアプリ）
  └─ 管理用Issue「🤖 自動開発コントロール」にコメント：/ai start, /ai stop, /ai focus …
        │
        ▼ ai-control.yml（AIを使わない。状態を管理する）
  状態：稼働中／停止中（手動・使用量・時間切れ・改善点なし・繰り返し） … Issue本文のJSONに保存
        │ 稼働中なら
        ▼ ai-develop.yml
  ① 着手できるタスクを TASKS.md から選ぶ（優先度順、依存が完了、未マージPRとファイルが重ならない）
  ② なければ分析：ゲームを調べて改善候補を作り、TASKS.md に登録（確定仕様に触れる案は「提案」止まり）
  ③ Claude（または Codex）がタスクを実装 → ブランチにpush → PR
        │
        ▼ CI（ci.yml）＋ Codex の自動レビュー（PRを開いたとき）
        │ 指摘（P0/P1）あり
        ▼ ai-fix.yml：Claude が修正をpush（1往復）→ CI → 再レビュー依頼（最大3往復）
        │ 指摘なし・CI合格
        ▼ 「承認待ち」ラベル → 次のタスクへ（①に戻る）
  区分:小さな改善 → ai-merge.yml が条件を確かめて自動マージ → Pages に公開
  区分:ゲーム性   → ユーザーが手動でマージ → Pages に公開
```

### 自動マージの条件（ai-merge.yml、A-8）
すべて満たしたときだけマージします。1つでも外れたら手動に回します。
- ラベルが `区分:小さな改善`（`区分:ゲーム性` が付いていない）。
- PRの作者がこのリポジトリのAIの作業（ブランチ名が `ai/`・`claude/`・`codex/` で始まり、フォークではない）。
- CI（`build-and-test`）が合格。
- Codexのレビューが完了していて、未解決の指摘がない（まとめコメントの `has_unresolved_findings: false`、または👍）。
- 変更に `SPEC.md`・`src/tuning.js`・`.github/`・`tools/automation/`・`AGENTS.md`・`CLAUDE.md` が含まれない。
- 担当領域の中：Claude の作業（`claude/`・`ai/`）が Codex の担当ファイル（`src/input.js`・`world.js`・`city.js`・`streets.js`・`env.js`・`shaders.js`・`stdmat.js`・`cars.js`・`peds.js`、`tools/codex-qa/`・`tools/ci/`）を変えていない。
- 競合がない（PRの `mergeable_state` が `clean`）。
- Codex のレビューが、PRの最新のコミットに対するものである（修正を push した後は Codex の再レビューがないので、手動に回る）。
- 止められていない（`AI_KILL` が `1` でない、`/ai limit merge=0` でない）。管理用Issueが停止中でも動く（2026-12-23 ユーザー判断）。
- 1日の自動マージは最大5本（`/ai limit merge=…`）。

実装（2026-12-22）：`.github/workflows/ai-merge.yml` と `tools/automation/merge.mjs`（条件の判定は `verdict()`、テストは `merge.test.mjs`）。
- 動くきっかけ：CI の完了（`workflow_run`）、Codex のまとめコメント（作成・更新）、ラベル `区分:小さな改善` の付与（`pull_request_target`。PRのコードは取り出さない）、Actions の画面（PR番号を指定）。
- 調べる（`check`）→ 回数の判定（`control.mjs` の `MODE=guard KIND=merge`、AI_KILL・1日の上限なら止まる）→ マージの直前に条件をすべて調べ直す（待っている間のラベル・Codex のまとめ・コミットの変化を見る）→ マージ（調べたときのコミットを `sha` に渡す）→ PR にコメント → Pages の公開を呼ぶ。
- 管理用Issueが停止中（`/ai stop`・時間切れ・未開始）でもマージする。AIは動かさず、使用枠も使わないため。自動マージを止めるのは `/ai limit merge=0`（スマホから。戻すときは `merge=5`）か `AI_KILL=1`。
- 1日の上限に達しても、自動開発の稼働状態は変えない（その日の自動マージだけ止まる）。

注意：`GITHUB_TOKEN` でマージすると、`main` への push をきっかけにした Pages の公開が動きません。そのため `ai-merge.yml` はマージの後に `pages.yml` を手動実行（workflow_dispatch）で呼びます。

## 3. 停止条件
どれか1つでも満たしたら止まり、管理用Issueに理由を書きます。**自動では再開しません。**

| 条件 | 初期値 | 変更方法 |
|---|---|---|
| PRごとの往復（レビュー→修正）の上限 | 3回 | `/ai limit rounds=…` |
| Claude の実行回数（1日、開発・修正・分析の合計） | 5回 | `/ai limit claude=…` |
| Codex のレビュー回数（1日、自動レビューと再レビューの合計） | 5回 | `/ai limit codex=…` |
| 連続稼働時間 | 8時間 | `/ai start 4h` のように開始時に指定（上限8時間） |
| 未マージのAIのPR | 3本 | `/ai limit open=…` |
| 使用量の上限エラー（Claude・Codex） | 検出したら即停止 | 再開は `/ai start` だけ |
| 改善点がない | 着手できるタスクがなく、分析でも新しい候補が出ない | — |
| 同じ修正の繰り返し | 修正の差分が前の往復と同じ／Codexが同じ指摘を繰り返す／同じタスクが2回失敗 | そのPRは「人の判断が必要」ラベルで止める |
| 緊急停止 | `/ai stop` またはリポジトリ変数 `AI_KILL=1`（自動マージは `/ai stop` では止まらない。`/ai limit merge=0` か `AI_KILL=1`） | — |

回数の上限値には、変更しても超えられない上限（ハード上限：Claude 10・Codex 10・往復5・8時間・PR 5本）を `tools/automation/limits.json` に置きます（変更はPRでだけ）。

### 使用量90%の扱い
- **Claude**：使用率（5時間枠・週の枠）は、手元の Claude Code のステータスライン（`rate_limits.*.used_percentage`）にしか出ず、GitHub Actions の中からは読めません。
- **Codex**：使用量は設定画面（chatgpt.com/codex/settings/usage）か CLI の `/status` で見るだけで、公式のAPIはありません。非公式の読み取りツールは使いません。
- **代わりに**：実行回数で保守的に制限します（上の表）。導入後の最初の1週間、ユーザーが実行の前後で使用量の画面を見て1回あたりの消費を `PROGRESS.md` に記録し、「90% ÷ 1回の消費」から上限を決め直します。1回あたりの消費を一定にするため、Claude には最大ターン数と制限時間を指定します。

## 4. ユーザーに設定してもらうこと（A-2）
1. **main のルールセット**（Settings → Rules → Rulesets → New branch ruleset、対象 `main`）
   - Restrict deletions、Block force pushes
   - Require a pull request before merging（承認者数は 0。自分のPRは自分で承認できないため）
   - Require status checks to pass：`build-and-test`
   - バイパスの一覧は空のまま
2. **Actions の設定**（Settings → Actions → General）
   - Workflow permissions：Read repository contents and packages permissions
   - 「Allow GitHub Actions to create and approve pull requests」：オフ
   - Fork pull request workflows：外部の人のPRは承認制（Require approval for all external contributors）
3. **課金の上限**：GitHub の Billing で Actions の予算を $0 にし、超えたら止める設定にする
4. **Claude**：端末で `claude setup-token` を実行し、出たトークンをリポジトリの Secret `CLAUDE_CODE_OAUTH_TOKEN` に登録。Claude の設定で「追加の使用量」をオフ。Claude GitHub App にこのリポジトリの Contents・Issues・Pull requests の読み書きを許可
5. **Codex**：Codex cloud でこのリポジトリをつなぎ、Code review をオン、Automatic reviews をオン（レビューのタイミングは「PRが開かれたとき」。pushごとの設定があればオフ）。クレジットは購入しない
6. **緊急停止の変数**：Settings → Secrets and variables → Actions → Variables に `AI_KILL` = `0` を作る（`1` にすると全AIジョブが止まる。ワークフローからは変えられないので、最後の安全装置になる）

## 5. スマホからの操作（A-3）
管理用Issue（ラベル `ai-control`）へのコメントで操作します。**リポジトリの所有者のコメントだけを受け付けます**（`author_association == OWNER`）。

| コメント | 動作 |
|---|---|
| `/ai start` / `/ai start 4h` | 自動開発を開始（最大8時間） |
| `/ai stop` | 緊急停止。状態を停止にし、実行中のAIジョブを取り消す（`gh run cancel`） |
| `/ai focus スマホの操作性を優先` | 改善方針を指定（分析とタスク選びで優先する） |
| `/ai limit claude=3 codex=3 rounds=2` | 回数の上限を変更（ハード上限まで） |
| `/ai status` | 状態・今日の回数・作業中のタスク・未マージのPR・最後の停止理由を返信 |
| `/ai report` | 開始以降に作ったPR・完了したタスク・停止理由の一覧を返信 |
| `/ai approve T-123` | 「提案」のタスクを「着手可」にする |

予備の手段：Actions の画面から手動実行できる「🛑 AI緊急停止」ワークフロー（`ai-stop.yml`）、リポジトリ変数 `AI_KILL`（スマホのブラウザから変更できる）。

### 実装（A-3）
| ファイル | 役割 |
|---|---|
| `.github/workflows/ai-control.yml` | 管理用Issueへのコメント（`issue_comment`）と Actions の画面（`workflow_dispatch`：status / start / stop / report / setup）で動く。AIは動かさない |
| `.github/workflows/ai-stop.yml` | 「🛑 AI緊急停止」。押すだけで停止し、実行中・待機中の自動処理を取り消す |
| `tools/automation/control.mjs` | 処理の本体。`MODE=comment / dispatch / guard` |
| `tools/automation/state.mjs` | 状態の読み書きとコマンドの処理（通信なしの関数。テストは `control.test.mjs`） |
| `tools/automation/limits.json` | 回数の初期値（`defaults`）・ハード上限（`hard`）・取り消し対象のワークフロー（`aiWorkflows`） |

- **受け付ける条件**（ワークフローと本体の二重で確認）：Issueでラベル `ai-control`、Issueを作ったのが持ち主か `github-actions[bot]`（`setup` は `GITHUB_TOKEN` で作るため）、書いた人がリポジトリの持ち主（`author_association == OWNER`）でbotではない、先頭行が `/ai`。公開リポジトリでもラベルを付けられるのは書き込み権限のある人だけなので、第三者が偽の管理用Issueを作ることはできない。PRのコメント・他人のコメントは無視する。
  コメントの本文は環境変数で渡し、`run:` に直接埋め込まない（スクリプトの注入を防ぐ）。
- **権限**：`GITHUB_TOKEN` の `issues: write`（本文と返信）、`actions: write`（取り消し）、`contents: read`。Claude・Codex のトークンは使わない。
  `GITHUB_TOKEN` で書いたコメントは、ほかのワークフローを起動しない（返信でループしない）。
- **状態の保存**：管理用Issueの本文の末尾に `<!-- ai-state:v1 {...} -->`。書き込む直前に読み直してから変更を当てる。
  確認サイト（shibuyaSuiri-status）も同じものを読むので、項目は**足すだけ**にして、名前・意味を変えない（変えるときは `v2` にする）。
  項目：`running`, `until`, `startedAt`, `stoppedAt`, `stopReason`, `focus`, `task`, `today{date,claude,codex,merge}`, `limits{claude,codex,rounds,merge,hours,openPrs}`, `approved[]`, `events[{at,by,what}]`（最新10件）, `updatedAt`。
- **日付**：今日の回数は日本時間0時に0へ戻る。止まっている状態は戻らない（自動で再開しない）。
- **回数の判定**（A-4以降のワークフローが最初に呼ぶ）：`MODE=guard KIND=claude|codex|merge node tools/automation/control.mjs`。
  `AI_KILL=1`・停止中・稼働時間切れ・今日の上限なら `allowed=false`（時間切れと上限のときは停止にして理由を書く）。動いてよければ回数を1つ使って `allowed=true`。結果は `GITHUB_OUTPUT` に出る。
  例外は `KIND=merge`：停止中・時間切れでも動き、`AI_KILL=1` と今日の上限（`merge=0` を含む）だけで `allowed=false` になる。
  判定を呼ぶジョブは `concurrency: { group: ai-state, cancel-in-progress: false }` にする（回数の取り合いを防ぐ。待機中に押し出された判定は動かない＝安全側）。
- **状態の同時書き込み**：`ai-control.yml` は `ai-state` の枠で1つずつ動く。停止（`/ai stop`・緊急停止）だけは、待機中に後のコメントで押し出されて消えないよう毎回別の枠で動く。
  重なったときは `control.mjs` の `update()` が、書く直前と書いた後に読み直して合わせる（`state.mjs` の `reconcile`）：自分が知らない停止（`stopSeq` が新しい）は消さない、今日の回数は大きいほうを残す、自分の停止や回数が上書きされていたら書き直す。
- **開始の時間**：`/ai start` の省略時も、書いた時間も、`/ai limit hours=…` の値（とその上の `limits.json` の hard）を超えない。
- **取り消し**：`/ai stop` と緊急停止では、`limits.json` の `aiWorkflows` の実行中・待機中の実行を `POST /actions/runs/{id}/cancel` で取り消す。
  Codex のレビューと Claude Code の画面の作業はGitHubの外で動くので、ここからは止められない（それぞれの画面で止める）。
- **最初の準備**：マージ後に Actions →「AI control（自動開発の操作）」→ Run workflow で `setup` を選ぶと、管理用Issueとラベルができる。

## 6. 記録と競合の防止
- **作業のPRは TASKS.md と PROGRESS.md を変更しない**（同じ表の隣の行を複数のPRが変えると競合するため）。
- タスクの状態の変更・分析で出た候補・進捗の記録は、記録用ブランチ `ai/records` にワークフローがまとめて書き、1本の「記録PR」に集めます。ユーザーは好きなときにマージします。自動開発は `ai/records` の TASKS.md を読みます。
- 新しいタスクに着手する前に、未マージのAIのPRが変更しているファイル（`gh pr diff --name-only`）と、TASKS.md の「触るファイル」が重ならないことを確認します。「依存」のタスクがマージされるまで、そのタスクには着手しません。

## 7. 安全対策
- **不正起動の防止**：
  - 操作コメントは所有者だけ。
  - Claude の修正が動くのは、Codex の bot（A-5 で名前を確認して固定）のレビューに対してだけ。
  - フォークからのPRでは、Secret を使うジョブを動かさない。`pull_request_target` で PR のコードを実行しない。
- **Secret を出さない**：
  - `CLAUDE_CODE_OAUTH_TOKEN` は claude-code-action の入力にだけ渡す。`echo` しない。
  - Claude に許可するコマンドを絞る（`env`・`printenv`・外部への通信は禁止）。
  - push 前と CI で、トークンらしき文字列（`sk-ant-` など）が差分に入っていないか検査する。
  - GitHub はログ上の Secret を自動で伏せる。
- **緊急停止**：`/ai stop` で実行中のジョブも取り消す。すべてのAIジョブは開始時と各段階の前に `AI_KILL` と状態を確認する。
- **ループ防止**：
  - Claude の返信・コミットメッセージに `@codex` を書かせない。再レビューの依頼はワークフローからだけ。
  - PRごとに同時に1つしか動かさない（`concurrency`）。往復の回数はラベル（`ai-round-1〜3`）で数える。
- **課金の防止**：1章のとおり（Actions の予算 $0、Claude の追加の使用量オフ、Codex のクレジットなし）。

## 8. 未確認のこと（A-5 で検証する）
- GitHub Actions の bot が書いた `@codex review` で、Codex が再レビューするか。しなければ、再レビューはユーザーが手動で依頼するか、往復を「Claudeの修正 → CI合格」で終える。
- Codex の bot のアカウント名と、レビューが「PRのレビュー」「コメント」のどちらで届くか。
- Codex の担当タスク（描画・車両・スマホ・テスト）を、Issue や PR の `@codex` で依頼できるか。できれば Codex にも開発を割り振る。できなければ、Codex はレビュー役に専念する。
- Claude・Codex の1回あたりの使用量の消費、トークンの有効期限。

## 9. Muse（Meta）との連携（A-7、未確定）
- 二次情報では、Muse には GitHub のコネクタがある（2026年9月発表とされる）。Meta の公式資料は確認できていません。無料版で使えるかも未確認です。
- 案：Issue テンプレート「改善提案」（ラベル `proposal`）を用意します。
  - Muse（またはユーザー）がそこへ書いた案を、ワークフローが TASKS.md に**「提案」として**登録します。着手可にするのはユーザーの `/ai approve` だけです。
  - Muse が GitHub のアカウントを通して書くと、所有者と見分けられないので、操作コメント（`/ai start` など）は Muse には使わせない運用にします。
- 進捗の確認：Muse が管理用Issue と PROGRESS.md を読めば、ディレクターとして状況をまとめられます。
- Muse の GitHub 連携が確認できるまで、実装はしません。

## 10. 日本語の確認サイト（A-9）
- ゲームとは別のリポジトリに置く静的なページ（GitHub Pages）。スマホで見やすい日本語の一覧にする。
- 表示するもの：未マージのPR（区分・CI・Codexのレビューの状態・自動マージ待ちか許可待ちか）、最近マージされたPR、TASKS.md、管理用Issueの状態（稼働中／停止中と理由、今日の回数）。
- しくみ：ページを開いたときに、ブラウザが GitHub の公開API（認証なし）からゲームのリポジトリの情報を読む。Secret は使わず、Actions も使わない（料金・使用枠に影響しない）。
- 認証なしのAPIは1時間あたり60回まで（IPアドレスごと）。1回の表示で10回前後なので、個人で見る分には足りる。
