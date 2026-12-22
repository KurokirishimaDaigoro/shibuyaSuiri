// 小さな改善の自動マージ（A-8、ai-merge.yml から実行する）。条件は docs/automation/DESIGN.md 2章「自動マージの条件」。
//   MODE=check ：PR（PR=番号）が条件をすべて満たすか調べる。出力 ok / reason / sha
//   MODE=merge ：check の後、回数の判定（control.mjs の MODE=guard KIND=merge）が通ったらマージし、Pages の公開を呼ぶ（SHA=check で見た先頭のコミット）
// 1つでも条件から外れたら何もしない（手動のマージに回る）。トークンは出力しない。
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SMALL = '区分:小さな改善';
export const BLOCK_LABELS = ['区分:ゲーム性', '人の判断が必要'];
/* 自動マージしないファイル（AGENTS.md と同じ）。末尾が / のものはその下のすべて */
export const FORBIDDEN = ['SPEC.md', 'src/tuning.js', '.github/', 'tools/automation/', 'AGENTS.md', 'CLAUDE.md'];
export const BRANCH_RE = /^(ai|claude|codex)\//;
/* 担当領域（AGENTS.md の分担表）：Claude の作業（claude/・ai/）が Codex の担当ファイルを変えたPRは、手動に回す */
export const CODEX_FILES = ['src/input.js', 'src/world.js', 'src/city.js', 'src/streets.js', 'src/env.js', 'src/shaders.js', 'src/stdmat.js', 'src/cars.js', 'src/peds.js', 'tools/codex-qa/', 'tools/ci/'];
export const CODEX_BOT = 'chatgpt-codex-connector[bot]';
export const CHECK_NAME = 'build-and-test';
const MAX_FILES = 300; /* GitHub の files の上限。これ以上あるPRは全部を確かめられないので手動に回す */

/* Codex のまとめコメント（<!-- codex-review-state:v1 {...} -->）を読む。いちばん新しく更新されたものを使う */
export function codexState(comments) {
  const list = (comments || []).filter((c) => c.user?.login === CODEX_BOT && /codex-review-state:v1/.test(c.body || ''));
  list.sort((a, b) => String(a.updated_at || a.created_at).localeCompare(String(b.updated_at || b.created_at)));
  const last = list[list.length - 1];
  if (!last) return null;
  const m = /codex-review-state:v1 (\{.*?\}) -->/s.exec(last.body);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

/* 条件の判定（GitHub に接続しない純粋な関数。テストはここを確かめる）。返り値 { ok, reason } */
export function verdict({ repo, pr, files, checks, comments }) {
  const owner = String(repo).split('/')[0];
  const no = (reason) => ({ ok: false, reason });
  if (!pr) return no('PRが見つからない');
  if (pr.state !== 'open' || pr.merged) return no('開いているPRではない');
  if (pr.draft) return no('下書きのPR');
  if (pr.base?.ref !== 'main') return no('main 向けのPRではない');
  const labels = (pr.labels || []).map((l) => l.name);
  if (!labels.includes(SMALL)) return no('ラベル「' + SMALL + '」がない');
  const bad = labels.find((l) => BLOCK_LABELS.includes(l));
  if (bad) return no('ラベル「' + bad + '」が付いている');
  if (pr.head?.repo?.full_name !== repo) return no('フォークからのPR');
  if (!BRANCH_RE.test(pr.head?.ref || '')) return no('ブランチ名が ai/・claude/・codex/ で始まらない');
  if (pr.user?.login !== owner) return no('PRの作者がリポジトリの持ち主ではない');
  if (!Array.isArray(files) || files.length >= MAX_FILES) return no('変更ファイルを確かめられない');
  const names = files.flatMap((f) => [f.filename, f.previous_filename].filter(Boolean)); /* 名前を変えたファイルは、元の名前も確かめる */
  const hit = names.find((n) => FORBIDDEN.some((p) => (p.endsWith('/') ? n.startsWith(p) : n === p)));
  if (hit) return no('自動マージしないファイルを含む：' + hit);
  if (/^(ai|claude)\//.test(pr.head.ref)) { const other = names.find((n) => CODEX_FILES.some((p) => (p.endsWith('/') ? n.startsWith(p) : n === p))); if (other) return no('担当外（Codex）のファイルを含む：' + other); }
  const runs = (checks || []).filter((c) => c.name === CHECK_NAME && c.head_sha === pr.head.sha);
  runs.sort((a, b) => String(a.started_at).localeCompare(String(b.started_at)));
  const run = runs[runs.length - 1];
  if (!run || run.status !== 'completed') return no('CI（' + CHECK_NAME + '）が終わっていない');
  if (run.conclusion !== 'success') return no('CI（' + CHECK_NAME + '）が合格していない');
  const cx = codexState(comments);
  const cr = cx?.code_review;
  if (!cr || cr.status !== 'completed') return no('Codex のレビューが終わっていない');
  if (cr.commit_sha !== pr.head.sha) return no('Codex のレビューが最新のコミットに対するものではない');
  if (cr.has_unresolved_findings !== false) return no('Codex の未解決の指摘がある');
  const sr = cx.security_review;
  if (sr && sr.status != null && (sr.status !== 'completed' || sr.has_unresolved_findings !== false)) return no('Codex のセキュリティレビューが済んでいないか、指摘がある');
  if (pr.mergeable_state !== 'clean') return no('マージできる状態ではない（' + (pr.mergeable_state || '不明') + '：競合・必須チェックなど）');
  return { ok: true, reason: '' };
}

// ---- ここから下は GitHub に接続する部分 ----
const env = process.env;
async function gh(method, path, body) {
  const res = await fetch((env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '') + '/' + path, {
    method,
    headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'ai-merge' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const text = await res.text();
  if (!res.ok) { const e = new Error('GitHub API ' + method + ' ' + path.split('?')[0] + ' → ' + res.status); e.status = res.status; throw e; }
  return text ? JSON.parse(text) : null;
}
async function all(path, key) { /* ページ送り（最大10ページ） */
  const out = [];
  for (let p = 1; p <= 10; p++) {
    const r = await gh('GET', path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + p);
    const items = key ? r[key] : r;
    out.push(...items);
    if (items.length < 100) break;
  }
  return out;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function output(k, v) { if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, k + '=' + String(v).replace(/\r?\n/g, ' ') + '\n'); console.log(k + '=' + v); }

async function readPr(repo, n) {
  let pr = await gh('GET', 'repos/' + repo + '/pulls/' + n);
  for (let i = 0; i < 5 && pr.state === 'open' && (pr.mergeable_state == null || pr.mergeable_state === 'unknown'); i++) { await sleep(Number(env.WAIT_MS ?? 3000)); pr = await gh('GET', 'repos/' + repo + '/pulls/' + n); }
  return pr;
}

async function main() {
  const repo = env.GITHUB_REPOSITORY, n = Number(env.PR);
  if (!env.GITHUB_TOKEN || !repo) throw new Error('GITHUB_TOKEN と GITHUB_REPOSITORY が必要です');
  if (!Number.isInteger(n) || n <= 0) { output('ok', false); output('reason', 'PR番号がない'); return; }
  const check = async () => {
    const pr = await readPr(repo, n);
    const [files, checks, comments] = pr.state === 'open'
      ? await Promise.all([all('repos/' + repo + '/pulls/' + n + '/files'), all('repos/' + repo + '/commits/' + pr.head.sha + '/check-runs', 'check_runs'), all('repos/' + repo + '/issues/' + n + '/comments')])
      : [[], [], []];
    return { pr, v: verdict({ repo, pr, files, checks, comments }) };
  };
  if (env.MODE === 'check') {
    const { pr, v } = await check();
    output('ok', v.ok); output('reason', v.reason); output('sha', pr.head?.sha || '');
    return;
  }
  if (env.MODE === 'merge') {
    /* 待っている間にラベル・Codex のまとめ・コミットが変わっているかもしれないので、マージの直前に条件をすべて調べ直す */
    const { pr, v } = await check();
    if (!v.ok || pr.head?.sha !== env.SHA) { output('merged', false); console.log('マージの直前に調べ直したら条件から外れたので、マージしません：' + (v.reason || 'コミットが変わった')); return; }
    await gh('PUT', 'repos/' + repo + '/pulls/' + n + '/merge', { merge_method: 'merge', sha: env.SHA }); /* sha を渡すので、調べた後に push されていたら失敗する */
    output('merged', true);
    await gh('POST', 'repos/' + repo + '/issues/' + n + '/comments', { body: '🤖 自動マージしました（区分:小さな改善。CI合格・Codex の未解決の指摘なし・競合なし・自動マージしないファイルなし）。\n\nGitHub Pages の公開を呼びました。' });
    /* GITHUB_TOKEN のマージでは push をきっかけにした Pages の公開が動かないので、手動実行で呼ぶ */
    await gh('POST', 'repos/' + repo + '/actions/workflows/pages.yml/dispatches', { ref: 'main' });
    return;
  }
  throw new Error('MODE が不明です: ' + env.MODE);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
