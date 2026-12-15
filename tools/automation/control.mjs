// 自動開発の司令塔（GitHub Actions から実行する）。
//   MODE=comment  ：管理用Issueへのコメント（/ai ...）を処理する
//   MODE=dispatch ：Actions の画面からの操作（CMD=setup|start|stop|status, ARG）
//   MODE=guard    ：自動開発のワークフローが動いてよいか判定し、回数を1つ使う（KIND=claude|codex|merge）
// 使う環境変数：GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, AI_KILL ほか。トークンは出力しない。
import { readFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseState, renderBody, applyCommand, parseCommand, guard, addEvent, initialState, fmt } from './state.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(here, 'limits.json'), 'utf8'));
const env = process.env;
const REPO = env.GITHUB_REPOSITORY;
const OWNER = (REPO || '').split('/')[0];
const killed = String(env.AI_KILL || '').trim() === '1';
const CONTROL_LABEL = 'ai-control';
const LABELS = [
  [CONTROL_LABEL, '5319e7', '自動開発の管理用Issue'],
  ['区分:小さな改善', '0e8a16', 'ゲーム性が変わらない改善（条件を満たせば自動マージ）'],
  ['区分:ゲーム性', 'd93f0b', 'ゲーム性を変える変更（ユーザーが手動でマージ）'],
  ['人の判断が必要', 'b60205', 'AIだけでは決められない。ユーザーの判断待ち'],
];

async function gh(method, path, body) {
  const res = await fetch((env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '') + '/' + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + env.GITHUB_TOKEN,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'ai-control',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const text = await res.text();
  if (!res.ok) {
    const err = new Error('GitHub API ' + method + ' ' + path.split('?')[0] + ' → ' + res.status);
    err.status = res.status;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}

async function findControlIssue() {
  const list = await gh('GET', 'repos/' + REPO + '/issues?labels=' + encodeURIComponent(CONTROL_LABEL) + '&state=open&creator=' + OWNER + '&sort=created&direction=asc&per_page=5');
  return (list || []).find((i) => !i.pull_request) || null;
}

async function ensureLabels() {
  for (const [name, color, description] of LABELS) {
    try { await gh('POST', 'repos/' + REPO + '/labels', { name, color, description }); }
    catch (e) { if (e.status !== 422) throw e; }
  }
}

async function createControlIssue(now) {
  await ensureLabels();
  const s = initialState(cfg, now);
  addEvent(s, now, 'system', '管理用Issueを作成');
  return gh('POST', 'repos/' + REPO + '/issues', { title: '🤖 自動開発コントロール', body: renderBody(s, cfg, now), labels: [CONTROL_LABEL] });
}

// 書き込む直前に読み直して変更を当てる（別の処理と重なっても、直前の状態を消さない）
async function update(issueNumber, mutate) {
  const now = new Date();
  const issue = await gh('GET', 'repos/' + REPO + '/issues/' + issueNumber);
  const s = parseState(issue.body, cfg, now);
  const result = await mutate(s, now);
  s.updatedAt = now.toISOString();
  await gh('PATCH', 'repos/' + REPO + '/issues/' + issueNumber, { body: renderBody(s, cfg, now) });
  return { s, result };
}

async function reply(issueNumber, text) {
  await gh('POST', 'repos/' + REPO + '/issues/' + issueNumber + '/comments', { body: text });
}

// 自動開発のワークフローの実行中・待機中のものを取り消す
async function cancelRuns() {
  let n = 0;
  for (const wf of cfg.aiWorkflows) {
    for (const status of ['in_progress', 'queued', 'waiting', 'pending', 'requested']) {
      let runs;
      try { runs = await gh('GET', 'repos/' + REPO + '/actions/workflows/' + wf + '/runs?status=' + status + '&per_page=50'); }
      catch (e) { if (e.status === 404) break; throw e; }
      for (const r of runs?.workflow_runs || []) {
        if (String(r.id) === String(env.GITHUB_RUN_ID)) continue;
        try { await gh('POST', 'repos/' + REPO + '/actions/runs/' + r.id + '/cancel'); n++; }
        catch (e) { if (e.status !== 409) throw e; }
      }
    }
  }
  return n;
}

async function report(s, now) {
  const since = s.startedAt ? new Date(s.startedAt) : new Date(now.getTime() - 24 * 3600e3);
  const prs = (await gh('GET', 'repos/' + REPO + '/pulls?state=all&sort=created&direction=desc&per_page=50')) || [];
  const mine = prs.filter((p) => new Date(p.created_at) >= since && /^(ai|claude|codex)\//.test(p.head.ref));
  const line = (p) => '- #' + p.number + ' ' + p.title.replace(/[\r\n]+/g, ' ') + '：' + (p.merged_at ? '✅ マージ済み' : p.state === 'open' ? (p.draft ? '📝 下書き' : '⏳ 未マージ') : '✖ 閉じた');
  return [
    '### 📋 レポート（' + fmt(since.toISOString(), cfg.timezone) + ' 以降）',
    '',
    mine.length ? mine.map(line).join('\n') : '- この期間に作られたPRはありません',
    '',
    '- 状態：' + (s.running ? '🟢 稼働中（' + fmt(s.until, cfg.timezone) + ' まで）' : '⏹ 停止中（' + (s.stopReason || '—') + '）'),
    '- 今日の回数：Claude ' + s.today.claude + '/' + s.limits.claude + '、Codex ' + s.today.codex + '/' + s.limits.codex + '、自動マージ ' + s.today.merge + '/' + s.limits.merge,
    '',
    '確認サイト：https://kurokirishimadaigoro.github.io/shibuyaSuiri-status/',
  ].join('\n');
}

function output(k, v) {
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, k + '=' + String(v).replace(/[\r\n]+/g, ' ') + '\n');
  console.log(k + '=' + v);
}

async function runCommand(issueNumber, cmd, by, quote) {
  const { s, result } = await update(issueNumber, async (st, now) => applyCommand(st, cfg, now, cmd, by, killed));
  let text = result.reply;
  if (result.cancel) {
    const n = await cancelRuns();
    text += '\n\n実行中・待機中の自動処理を ' + n + ' 件取り消しました。' + (n ? '' : '（動いているものはありませんでした）') +
      '\n※ Codex のレビューや Claude Code の画面で動いている作業は、ここからは止められません。必要ならそれぞれの画面で止めてください。';
  }
  if (result.report) text = await report(s, new Date());
  if (cmd.name === 'start') text += '\n\n※ 自動でタスクに取り組む仕組み（A-4〜A-8）ができるまでは、開始しても状態が「稼働中」になるだけです。';
  await reply(issueNumber, (quote ? '> ' + quote + '\n\n' : '') + text);
  console.log('command=' + cmd.name + ' running=' + s.running);
}

async function main() {
  if (!env.GITHUB_TOKEN || !REPO) throw new Error('GITHUB_TOKEN と GITHUB_REPOSITORY が必要です');
  const mode = env.MODE;

  if (mode === 'comment') {
    // 二重の確認：ワークフローの条件に加えて、ここでも持ち主のコメントか確かめる
    if (env.AUTHOR_ASSOCIATION !== 'OWNER' || env.COMMENT_USER !== OWNER || env.ISSUE_AUTHOR !== OWNER) {
      console.log('持ち主以外のコメントなので無視します');
      return;
    }
    const cmd = parseCommand(env.COMMENT_BODY);
    if (!cmd) return console.log('コマンドではありません');
    const control = await findControlIssue();
    if (!control || String(control.number) !== String(env.ISSUE_NUMBER)) return console.log('管理用Issueではありません');
    await runCommand(control.number, cmd, env.COMMENT_USER, String(env.COMMENT_BODY).trim().split(/\r?\n/)[0].slice(0, 200));
    return;
  }

  if (mode === 'dispatch') {
    const name = (env.CMD || 'status').toLowerCase();
    let control = await findControlIssue();
    if (!control) {
      control = await createControlIssue(new Date());
      console.log('管理用Issueを作成しました: #' + control.number);
      if (name === 'setup') return output('issue', control.number);
    }
    if (name === 'setup') {
      await ensureLabels();
      return output('issue', control.number);
    }
    await runCommand(control.number, { name, arg: (env.ARG || '').trim() }, (env.ACTOR || 'actions') + '（Actionsの画面）', '/ai ' + name + (env.ARG ? ' ' + env.ARG : '') + '（Actions の画面から）');
    return output('issue', control.number);
  }

  if (mode === 'guard') {
    const control = await findControlIssue();
    if (!control) { output('allowed', false); output('reason', '管理用Issueがありません'); return; }
    const kind = env.KIND;
    let verdict;
    if (killed) verdict = { ok: false, reason: '緊急停止の変数 AI_KILL が 1 です' };
    else {
      const r = await update(control.number, async (s, now) => guard(s, cfg, now, kind, false));
      verdict = r.result;
      if (!verdict.ok && verdict.changed) await reply(control.number, '⏹ 自動開発を停止しました：' + verdict.reason + '\n\n使用枠が回復しても自動では再開しません。続けるときは `/ai start`。');
    }
    output('allowed', verdict.ok);
    output('reason', verdict.ok ? '' : verdict.reason);
    return;
  }

  throw new Error('MODE が不明です: ' + mode);
}

main().catch((e) => {
  console.error('::error::' + e.message);
  process.exit(1);
});

