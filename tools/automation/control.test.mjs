// 自動開発の司令塔（A-3）のテスト。GitHub には接続せず、偽の API サーバーで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseState, renderBody, applyCommand, parseCommand, guard, initialState, reconcile, STATE_RE } from './state.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(here, 'limits.json'), 'utf8'));
const T0 = new Date('2026-12-15T03:00:00Z'); // 日本時間 12:00

test('コマンドの解釈は先頭行だけ・/ai で始まるものだけ', () => {
  assert.deepEqual(parseCommand('/ai start 4h\n念のため'), { name: 'start', arg: '4h' });
  assert.deepEqual(parseCommand('/AI Stop'), { name: 'stop', arg: '' });
  assert.deepEqual(parseCommand('/ai'), { name: 'help', arg: '' });
  assert.equal(parseCommand('お願い /ai start'), null);
  assert.equal(parseCommand('/aiz start'), null);
});

test('開始は最大8時間・AI_KILL=1 なら開始できない', () => {
  const s = initialState(cfg, T0);
  let r = applyCommand(s, cfg, T0, { name: 'start', arg: '' }, 'u', true);
  assert.equal(s.running, false);
  assert.match(r.reply, /AI_KILL/);
  r = applyCommand(s, cfg, T0, { name: 'start', arg: '20h' }, 'u', false);
  assert.equal(s.running, true);
  assert.equal(new Date(s.until) - T0, 8 * 3600e3);
  applyCommand(s, cfg, T0, { name: 'start', arg: '4h' }, 'u', false);
  assert.equal(new Date(s.until) - T0, 4 * 3600e3);
  r = applyCommand(s, cfg, T0, { name: 'start', arg: 'すぐ' }, 'u', false);
  assert.match(r.reply, /書き方/);
});

test('停止は理由を残し、実行中の処理の取り消しを求める', () => {
  const s = initialState(cfg, T0);
  applyCommand(s, cfg, T0, { name: 'start', arg: '' }, 'u', false);
  const r = applyCommand(s, cfg, T0, { name: 'stop', arg: '' }, 'u', false);
  assert.equal(s.running, false);
  assert.equal(r.cancel, true);
  assert.equal(s.stopReason, 'ユーザーの緊急停止');
});

test('上限の変更はハード上限を超えない・不明な項目は無視', () => {
  const s = initialState(cfg, T0);
  const r = applyCommand(s, cfg, T0, { name: 'limit', arg: 'claude=99 codex=3 foo=1' }, 'u', false);
  assert.equal(s.limits.claude, cfg.hard.claude);
  assert.equal(s.limits.codex, 3);
  assert.match(r.reply, /foo=1/);
});

test('回数の判定：上限に達したら止まり、自動では再開しない', () => {
  const s = initialState(cfg, T0);
  assert.equal(guard(s, cfg, T0, 'claude', false).ok, false); // 停止中は動かない
  applyCommand(s, cfg, T0, { name: 'start', arg: '' }, 'u', false);
  applyCommand(s, cfg, T0, { name: 'limit', arg: 'claude=2' }, 'u', false);
  assert.equal(guard(s, cfg, T0, 'claude', false).ok, true);
  assert.equal(guard(s, cfg, T0, 'claude', false).ok, true);
  const g = guard(s, cfg, T0, 'claude', false);
  assert.equal(g.ok, false);
  assert.equal(s.running, false);
  assert.match(s.stopReason, /上限/);
  // 翌日（日本時間0時を過ぎる）に回数は戻るが、止まったまま
  const next = new Date('2026-12-15T15:30:00Z');
  const s2 = parseState(renderBody(s, cfg, next), cfg, next);
  assert.equal(s2.today.claude, 0);
  assert.equal(s2.running, false);
  assert.equal(guard(s2, cfg, next, 'claude', false).ok, false);
});

test('自動マージ：停止中でも動く。AI_KILL・merge=0・1日の上限では動かない', () => {
  const s = initialState(cfg, T0);
  assert.equal(guard(s, cfg, T0, 'merge', true).ok, false); // AI_KILL
  assert.equal(guard(s, cfg, T0, 'merge', false).ok, true); // まだ開始していない
  applyCommand(s, cfg, T0, { name: 'start', arg: '' }, 'u', false);
  const r = applyCommand(s, cfg, T0, { name: 'stop', arg: '' }, 'u', false);
  assert.match(r.reply, /merge=0/); // 止め方を知らせる
  assert.equal(guard(s, cfg, T0, 'merge', false).ok, true); // /ai stop の後
  assert.equal(guard(s, cfg, T0, 'claude', false).ok, false); // AIの実行は止まったまま
  assert.equal(s.today.merge, 2);
  applyCommand(s, cfg, T0, { name: 'limit', arg: 'merge=0' }, 'u', false);
  assert.match(guard(s, cfg, T0, 'merge', false).reason, /merge=0/);
  applyCommand(s, cfg, T0, { name: 'limit', arg: 'merge=2' }, 'u', false);
  applyCommand(s, cfg, T0, { name: 'start', arg: '' }, 'u', false);
  assert.equal(guard(s, cfg, T0, 'merge', false).ok, false); // 今日の2回を使い切った
  assert.equal(s.running, true); // マージの上限では自動開発を止めない
});

test('稼働時間を過ぎたら止まる・AI_KILL=1 なら必ず止まる', () => {
  const s = initialState(cfg, T0);
  applyCommand(s, cfg, T0, { name: 'start', arg: '1h' }, 'u', false);
  assert.equal(guard(s, cfg, T0, 'codex', true).ok, false);
  const later = new Date(T0.getTime() + 2 * 3600e3);
  const g = guard(s, cfg, later, 'codex', false);
  assert.equal(g.ok, false);
  assert.match(g.reason, /時間/);
  assert.equal(s.running, false);
});

test('本文の状態は確認サイトが読める形（ai-state:v1）で、壊れた本文でも初期状態に戻る', () => {
  const s = initialState(cfg, T0);
  applyCommand(s, cfg, T0, { name: 'focus', arg: 'スマホ | の操作性 <!-- x -->' }, 'u', false);
  const body = renderBody(s, cfg, T0);
  const j = JSON.parse(STATE_RE.exec(body)[1]);
  for (const k of ['running', 'until', 'stopReason', 'focus', 'task', 'today', 'limits', 'updatedAt']) assert.ok(k in j, k);
  assert.equal(body.match(/<!--/g).length, 1); // 利用者の入力でコメントが増えない
  assert.equal(parseState(body, cfg, T0).focus, 'スマホ | の操作性 <!-- x -->'); // 内容はそのまま戻る
  assert.equal(parseState('<!-- ai-state:v1 {壊れた -->', cfg, T0).running, false);
});

test('開始の時間は /ai limit hours の上限を守る', () => {
  const s = initialState(cfg, T0);
  applyCommand(s, cfg, T0, { name: 'limit', arg: 'hours=1' }, 'u', false);
  applyCommand(s, cfg, T0, { name: 'start', arg: '' }, 'u', false);
  assert.equal(new Date(s.until) - T0, 1 * 3600e3);
  applyCommand(s, cfg, T0, { name: 'start', arg: '8h' }, 'u', false);
  assert.equal(new Date(s.until) - T0, 1 * 3600e3);
  /* 0時間は「未設定」ではなく、開始できない */
  const z = initialState(cfg, T0);
  applyCommand(z, cfg, T0, { name: 'limit', arg: 'hours=0' }, 'u', false);
  const r = applyCommand(z, cfg, T0, { name: 'start', arg: '' }, 'u', false);
  assert.equal(z.limits.hours, 0);
  assert.equal(z.running, false);
  assert.match(r.reply, /0時間/);
});

test('同時に動いた処理を合わせる：知らない停止は消さない・回数は大きいほう', () => {
  const base = initialState(cfg, T0);
  applyCommand(base, cfg, T0, { name: 'start', arg: '' }, 'u', false);
  const ours = structuredClone(base);   /* 状態確認が読んだ時点 */
  const fresh = structuredClone(base);  /* その後に緊急停止が書いた */
  applyCommand(fresh, cfg, T0, { name: 'stop', arg: '' }, 'u', false);
  guard(ours, cfg, T0, 'claude', false); /* こちらは回数を1つ使った */
  reconcile(ours, fresh);
  assert.equal(ours.running, false);
  assert.equal(ours.stopSeq, fresh.stopSeq);
  assert.equal(ours.today.claude, 1);
  /* 開始も、読んだ後に入った停止を消さない */
  const st = structuredClone(fresh); const f2 = structuredClone(fresh);
  applyCommand(st, cfg, T0, { name: 'start', arg: '' }, 'u', false);
  applyCommand(f2, cfg, T0, { name: 'stop', arg: '' }, 'u', false);
  reconcile(st, f2);
  assert.equal(st.running, false);
});

/* ---------- 偽の GitHub API で control.mjs を動かす ---------- */
function fakeGitHub() {
  const db = { issues: [], comments: [], labels: new Set(), cancelled: [], runs: { 'ai-fix.yml': [{ id: 11, status: 'in_progress' }] } };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const u = new URL(req.url, 'http://x');
      const p = u.pathname;
      const send = (code, v) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(v === undefined ? '' : JSON.stringify(v)); };
      const j = body ? JSON.parse(body) : {};
      if (req.headers.authorization !== 'Bearer test-token') return send(401, {});
      let m;
      if (req.method === 'GET' && p === '/repos/own/game/issues') return send(200, db.issues.filter((i) => i.labels.some((l) => l.name === u.searchParams.get('labels'))));
      if (req.method === 'POST' && p === '/repos/own/game/issues') { const i = { number: db.issues.length + 1, title: j.title, body: j.body, labels: j.labels.map((name) => ({ name })), user: { login: 'github-actions[bot]' } }; db.issues.push(i); return send(201, i); }
      if ((m = /^\/repos\/own\/game\/issues\/(\d+)$/.exec(p))) { const i = db.issues[m[1] - 1]; if (req.method === 'PATCH') i.body = j.body; return send(200, i); }
      if ((m = /^\/repos\/own\/game\/issues\/(\d+)\/comments$/.exec(p))) { db.comments.push(j.body); return send(201, {}); }
      if (req.method === 'POST' && p === '/repos/own/game/labels') { if (db.labels.has(j.name)) return send(422, {}); db.labels.add(j.name); return send(201, {}); }
      if ((m = /^\/repos\/own\/game\/actions\/workflows\/([^/]+)\/runs$/.exec(p))) {
        if (!db.runs[m[1]]) return send(404, {});
        return send(200, { workflow_runs: db.runs[m[1]].filter((r) => r.status === u.searchParams.get('status')) });
      }
      if ((m = /^\/repos\/own\/game\/actions\/runs\/(\d+)\/cancel$/.exec(p))) { db.cancelled.push(+m[1]); db.runs['ai-fix.yml'] = []; return send(202, {}); }
      if (p === '/repos/own/game/pulls') return send(200, []);
      send(404, {});
    });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ db, server, url: 'http://127.0.0.1:' + server.address().port })));
}

function run(api, extra) {
  return new Promise((ok) => {
    execFile(process.execPath, [join(here, 'control.mjs')], {
      env: { PATH: process.env.PATH, GITHUB_API_URL: api, GITHUB_TOKEN: 'test-token', GITHUB_REPOSITORY: 'own/game', GITHUB_RUN_ID: '999', VERIFY_MS: '0', ...extra },
    }, (err, stdout, stderr) => ok({ code: err ? err.code : 0, out: stdout + stderr }));
  });
}

/* setup で作る管理用Issueの作成者は、実際と同じく github-actions[bot] */
const comment = (body, who = 'own', assoc = 'OWNER', num = '1', author = 'github-actions[bot]') => ({ MODE: 'comment', COMMENT_BODY: body, COMMENT_USER: who, AUTHOR_ASSOCIATION: assoc, ISSUE_NUMBER: num, ISSUE_AUTHOR: author });

test('通し：作成→開始→持ち主以外は無視→停止で実行中の処理を取り消す→回数の判定', async () => {
  const { db, server, url } = await fakeGitHub();
  try {
    let r = await run(url, { MODE: 'dispatch', CMD: 'setup' });
    assert.equal(r.code, 0, r.out);
    assert.equal(db.issues.length, 1);
    assert.ok(db.labels.has('ai-control') && db.labels.has('区分:小さな改善') && db.labels.has('区分:ゲーム性'));

    r = await run(url, comment('/ai start 2h'));
    assert.equal(r.code, 0, r.out);
    assert.equal(parseState(db.issues[0].body, cfg, new Date()).running, true);

    const before = db.comments.length;
    r = await run(url, comment('/ai stop', 'someone', 'CONTRIBUTOR'));
    assert.equal(db.comments.length, before); // 他人のコメントには反応しない
    assert.equal(parseState(db.issues[0].body, cfg, new Date()).running, true);

    r = await run(url, { MODE: 'guard', KIND: 'claude' });
    assert.match(r.out, /allowed=true/);
    assert.equal(parseState(db.issues[0].body, cfg, new Date()).today.claude, 1);

    r = await run(url, comment('/ai stop'));
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(db.cancelled, [11]);
    assert.equal(parseState(db.issues[0].body, cfg, new Date()).running, false);
    assert.match(db.comments.at(-1), /1 件取り消しました/);

    r = await run(url, { MODE: 'guard', KIND: 'claude' });
    assert.match(r.out, /allowed=false/);

    r = await run(url, { ...comment('/ai start'), AI_KILL: '1' });
    assert.match(db.comments.at(-1), /AI_KILL/);
    assert.equal(parseState(db.issues[0].body, cfg, new Date()).running, false);

    assert.ok(!r.out.includes('test-token')); // トークンを出力しない
  } finally {
    server.close();
  }
});

test('管理用Issueは持ち主か github-actions[bot] が作ったものだけ（第三者のIssueは使わない）', async () => {
  const { db, server, url } = await fakeGitHub();
  try {
    db.issues.push({ number: 1, title: '偽物', body: '', labels: [{ name: 'ai-control' }], user: { login: 'evil' } });
    let r = await run(url, { MODE: 'dispatch', CMD: 'setup' });
    assert.equal(r.code, 0, r.out);
    assert.equal(db.issues.length, 2); /* 偽物は使わず、新しく作る */
    r = await run(url, comment('/ai start 1h', 'own', 'OWNER', '1', 'evil'));
    assert.equal(db.comments.length, 0);
    r = await run(url, comment('/ai start 1h', 'own', 'OWNER', '2'));
    assert.equal(r.code, 0, r.out);
    assert.equal(parseState(db.issues[1].body, cfg, new Date()).running, true);
    r = await run(url, { MODE: 'dispatch', CMD: 'status' });
    assert.equal(db.issues.length, 2); /* 2回目以降は同じIssueを使う */
  } finally {
    server.close();
  }
});
