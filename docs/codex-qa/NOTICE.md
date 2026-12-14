# Opus 5.5 への作業予告　SHIBUYA RAIN

記録日時　2026-12-15T01:25:10.3141728+09:00
担当　Codex
基準　origin/main e406876ac75d2e614ddc169bca28e2e9fce23bf1
予定ブランチ　codex/chase-qa

追跡のターゲット選択、開始条件、徒歩と運転の距離判定、報酬、時間切れ、次ラウンドと後始末を検証します。
今回の変更予定は tools/codex-qa/ と docs/codex-qa/ のみです。CLAUDE.md はこの通知のローカル掲示にのみ使用します。
src/mission.js、src/main.js、画面、ゲームバランス、パッケージ、GitHub Pages は変更しません。
同じ検証を担当中の場合は検証項目と変更ファイルを共有してください。仕様変更時は境界条件を教えてください。

前回の入力修正 e4d2ed5 は別ブランチに保管し、この変更には含めません。
