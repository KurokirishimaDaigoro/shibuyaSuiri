// 小さな改善の自動マージ（A-8）の条件のテスト。GitHub には接続しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { verdict, codexState, CODEX_BOT } from './merge.mjs';

const REPO = 'owner/game', SHA = 'abc123';
const codex = (sha, unresolved = false, extra = {}) => ({ user: { login: CODEX_BOT }, updated_at: '2026-12-22T10:00:00Z', body: '<!-- codex-pull-request-review-summary -->\n<!-- codex-review-state:v1 ' + JSON.stringify({ code_review: { commit_sha: sha, has_any_findings: unresolved, has_unresolved_findings: unresolved, status: 'completed' }, security_review: { commit_sha: null, has_any_findings: null, has_unresolved_findings: null, status: null }, ...extra }) + ' -->\n本文' });
function base() {
  return {
    repo: REPO,
    pr: { state: 'open', merged: false, draft: false, base: { ref: 'main' }, labels: [{ name: '区分:小さな改善' }], head: { sha: SHA, ref: 'claude/x', repo: { full_name: REPO } }, user: { login: 'owner' }, mergeable_state: 'clean' },
    files: [{ filename: 'src/items.js' }, { filename: 'docs/design/a.md' }],
    checks: [{ name: 'build-and-test', head_sha: SHA, status: 'completed', conclusion: 'success', started_at: '2026-12-22T09:00:00Z' }],
    comments: [{ user: { login: 'owner' }, body: 'hi' }, codex(SHA)],
  };
}

test('条件をすべて満たすとマージしてよい', () => { assert.deepEqual(verdict(base()), { ok: true, reason: '' }); });

test('ラベル：小さな改善がない・ゲーム性や人の判断が必要が付いている', () => {
  let x = base(); x.pr.labels = []; assert.match(verdict(x).reason, /ラベル「区分:小さな改善」がない/);
  x = base(); x.pr.labels.push({ name: '区分:ゲーム性' }); assert.equal(verdict(x).ok, false);
  x = base(); x.pr.labels.push({ name: '人の判断が必要' }); assert.equal(verdict(x).ok, false);
});

test('第三者のPR（フォーク・別の作者・ブランチ名）はマージしない', () => {
  let x = base(); x.pr.head.repo.full_name = 'evil/game'; assert.match(verdict(x).reason, /フォーク/);
  x = base(); x.pr.user.login = 'someone'; assert.match(verdict(x).reason, /作者/);
  x = base(); x.pr.head.ref = 'feature/x'; assert.match(verdict(x).reason, /ブランチ名/);
  x = base(); x.pr.base.ref = 'dev'; assert.equal(verdict(x).ok, false);
  x = base(); x.pr.draft = true; assert.equal(verdict(x).ok, false);
});

test('自動マージしないファイルを含むとマージしない', () => {
  for (const f of ['SPEC.md', 'src/tuning.js', '.github/workflows/ci.yml', 'tools/automation/merge.mjs', 'AGENTS.md', 'CLAUDE.md']) {
    const x = base(); x.files.push({ filename: f }); assert.match(verdict(x).reason, /自動マージしないファイル/, f);
  }
  const r = base(); r.files.push({ filename: 'docs/agent-notes.md', previous_filename: 'AGENTS.md', status: 'renamed' }); assert.match(verdict(r).reason, /AGENTS\.md/, '名前を変えた元のファイルも確かめる');
  const x = base(); x.files = [{ filename: 'docs/SPEC.md.bak' }, { filename: 'src/tuning.json' }]; assert.equal(verdict(x).ok, true);
  const y = base(); y.files = Array.from({ length: 300 }, (_, i) => ({ filename: 'a' + i })); assert.equal(verdict(y).ok, false);
});

test('担当外：Claude の作業が Codex の担当ファイルを変えたら手動に回す', () => {
  let x = base(); x.files.push({ filename: 'src/input.js' }); assert.match(verdict(x).reason, /担当外/);
  x = base(); x.files.push({ filename: 'tools/codex-qa/a.test.mjs' }); assert.equal(verdict(x).ok, false);
  x = base(); x.pr.head.ref = 'codex/fix'; x.files.push({ filename: 'src/input.js' }); assert.equal(verdict(x).ok, true);
});

test('CI：終わっていない・不合格・別のコミットの結果はマージしない', () => {
  let x = base(); x.checks[0].status = 'in_progress'; assert.match(verdict(x).reason, /終わっていない/);
  x = base(); x.checks[0].conclusion = 'failure'; assert.match(verdict(x).reason, /合格していない/);
  x = base(); x.checks[0].head_sha = 'old'; assert.equal(verdict(x).ok, false);
  x = base(); x.checks.push({ ...x.checks[0], conclusion: 'failure', started_at: '2026-12-22T09:30:00Z' }); assert.equal(verdict(x).ok, false, '再実行した最新の結果を見る');
});

test('Codex：レビューがない・未解決の指摘・古いコミット・セキュリティレビューの指摘はマージしない', () => {
  let x = base(); x.comments = []; assert.match(verdict(x).reason, /Codex のレビューが終わっていない/);
  x = base(); x.comments = [codex(SHA, true)]; assert.match(verdict(x).reason, /未解決の指摘/);
  x = base(); x.comments = [codex('old')]; assert.match(verdict(x).reason, /最新のコミット/);
  x = base(); x.comments = [codex(SHA, false, { security_review: { status: 'completed', has_unresolved_findings: true } })]; assert.equal(verdict(x).ok, false);
  x = base(); x.comments = [{ ...codex(SHA), user: { login: 'owner' } }]; assert.equal(verdict(x).ok, false, '持ち主が書いた偽のまとめは読まない');
});

test('競合などでマージできない状態ならマージしない', () => {
  for (const st of ['dirty', 'blocked', 'behind', 'unstable', null]) { const x = base(); x.pr.mergeable_state = st; assert.equal(verdict(x).ok, false, String(st)); }
});

test('Codex のまとめは、いちばん新しく更新されたものを読む', () => {
  const a = codex('old', true); a.updated_at = '2026-12-22T09:00:00Z';
  const b = codex(SHA); b.updated_at = '2026-12-22T11:00:00Z';
  assert.equal(codexState([b, a]).code_review.commit_sha, SHA);
  assert.equal(codexState([{ user: { login: CODEX_BOT }, body: '<!-- codex-review-state:v1 {壊れた -->' }]), null);
});
