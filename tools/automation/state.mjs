// 自動開発の状態（管理用Issueの本文に保存）と、コマンドの処理。
// GitHub への通信はしない純粋な関数だけを置く（テストしやすくするため）。
// 状態は本文の <!-- ai-state:v1 {...} --> に JSON で入る。確認サイト（shibuyaSuiri-status）も同じ形を読むので、
// 項目は「足す」だけにして、名前や意味を変えない。

export const STATE_RE = /<!--\s*ai-state:v1\s*(\{[\s\S]*?\})\s*-->/;
export const COUNT_KEYS = ['claude', 'codex', 'merge'];
export const LIMIT_KEYS = ['claude', 'codex', 'rounds', 'merge', 'hours', 'openPrs'];
const LIMIT_NAMES = { claude: 'Claude の修正（1日）', codex: 'Codex のレビュー（1日）', rounds: '1PRの往復', merge: '自動マージ（1日）', hours: '連続稼働（時間）', openPrs: '未マージのAIのPR' };
const MAX_EVENTS = 10;

export function dayOf(now, tz) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function fmt(iso, tz) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ja-JP', { timeZone: tz, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function initialState(cfg, now) {
  return {
    running: false,
    until: null,
    startedAt: null,
    stoppedAt: null,
    stopReason: 'まだ開始していません',
    stopSeq: 0,
    focus: '',
    task: null,
    today: { date: dayOf(now, cfg.timezone), claude: 0, codex: 0, merge: 0 },
    limits: { ...cfg.defaults },
    approved: [],
    events: [],
    updatedAt: now.toISOString(),
  };
}

export function parseState(body, cfg, now) {
  const base = initialState(cfg, now);
  const m = STATE_RE.exec(body || '');
  if (!m) return base;
  let s;
  try { s = JSON.parse(m[1]); } catch { return base; }
  const out = { ...base, ...s, today: { ...base.today, ...(s.today || {}) }, limits: { ...cfg.defaults, ...(s.limits || {}) } };
  for (const k of LIMIT_KEYS) out.limits[k] = clampInt(out.limits[k], 0, cfg.hard[k], cfg.defaults[k]);
  if (!Array.isArray(out.events)) out.events = [];
  if (!Array.isArray(out.approved)) out.approved = [];
  return rollDay(out, cfg, now);
}

function clampInt(v, lo, hi, dflt) {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, n));
}

// 日付（日本時間）が変わったら今日の回数を0に戻す。止まっている状態はそのまま（自動では再開しない）。
export function rollDay(s, cfg, now) {
  const d = dayOf(now, cfg.timezone);
  if (s.today.date !== d) s.today = { date: d, claude: 0, codex: 0, merge: 0 };
  return s;
}

export function addEvent(s, now, by, what) {
  s.events = [{ at: now.toISOString(), by, what }, ...s.events].slice(0, MAX_EVENTS);
}

// 稼働時間を過ぎていたら止める。止めたら理由を返す。
export function expire(s, now) {
  if (s.running && s.until && now >= new Date(s.until)) {
    s.running = false;
    s.stoppedAt = now.toISOString();
    s.stopReason = '連続稼働の上限時間に達しました';
    addEvent(s, now, 'system', '時間切れで停止');
    return s.stopReason;
  }
  return null;
}

export function stop(s, now, by, reason) {
  const was = s.running;
  s.running = false;
  s.until = null;
  s.stoppedAt = now.toISOString();
  s.stopReason = reason;
  s.stopSeq = (s.stopSeq || 0) + 1;
  addEvent(s, now, by, '停止：' + reason);
  return was;
}

// 自動開発のワークフローが動く前に呼ぶ。動いてよければ回数を1つ使う。
// kind: claude / codex / merge
export function guard(s, cfg, now, kind, killed) {
  if (killed) return { ok: false, reason: '緊急停止の変数 AI_KILL が 1 です' };
  /* 自動マージはAIを動かさないので、停止中・時間切れでも動く（2026-12-23 ユーザー判断）。止めるのは AI_KILL=1 か /ai limit merge=0。
     上限に達しても、自動開発の稼働状態は変えない */
  if (kind === 'merge') {
    if (s.today.merge >= s.limits.merge) return { ok: false, reason: s.limits.merge === 0 ? '自動マージは止められています（/ai limit merge=0）' : LIMIT_NAMES.merge + 'の上限（' + s.limits.merge + '回）に達しています' };
    s.today.merge += 1;
    return { ok: true, changed: true };
  }
  const exp = expire(s, now);
  if (exp) return { ok: false, reason: exp, changed: true };
  if (!s.running) return { ok: false, reason: '停止中です（' + (s.stopReason || '理由なし') + '）' };
  if (!COUNT_KEYS.includes(kind)) return { ok: false, reason: '不明な種類：' + kind };
  if (s.today[kind] >= s.limits[kind]) {
    stop(s, now, 'system', LIMIT_NAMES[kind] + 'の上限（' + s.limits[kind] + '回）に達しました');
    return { ok: false, reason: s.stopReason, changed: true };
  }
  s.today[kind] += 1;
  return { ok: true, changed: true };
}

// コマンドの解釈。1つのコメントの先頭行だけを見る。
export function parseCommand(text) {
  const line = String(text || '').trim().split(/\r?\n/)[0].trim();
  const m = /^\/ai(?:\s+(\S+))?(?:\s+([\s\S]*))?$/i.exec(line);
  if (!m) return null;
  return { name: (m[1] || 'help').toLowerCase(), arg: (m[2] || '').trim() };
}

// 時間の指定。省略時も、書いた値も、/ai limit hours=… の上限（とその上の変えられない上限）を超えない
function parseHours(arg, cfg, max) {
  const cap = Math.min(cfg.hard.hours, max ?? cfg.hard.hours); /* 0 も「0時間」として扱う（未設定と区別する） */
  if (!arg) return cap;
  const m = /^(\d+(?:\.\d+)?)\s*(h|時間)?$/i.exec(arg);
  if (!m) return null;
  return Math.min(cap, Math.max(0.25, Number(m[1])));
}

// 書き込む直前の最新の状態（fresh）と、自分が読んでから変えた状態（ours）を合わせる。
// - 自分が知らない停止（stopSeq が新しい）が入っていたら、停止を優先する（開始や状態確認で停止を消さない）
// - 今日の回数は大きいほうを取る（同時に動いた判定の回数を消さない）
export function reconcile(ours, fresh) {
  if ((fresh.stopSeq || 0) > (ours.stopSeq || 0)) {
    for (const k of ['running', 'until', 'stoppedAt', 'stopReason', 'stopSeq']) ours[k] = fresh[k];
  }
  if (fresh.today && ours.today && fresh.today.date === ours.today.date) {
    for (const k of COUNT_KEYS) ours.today[k] = Math.max(ours.today[k] || 0, fresh.today[k] || 0);
  }
  return ours;
}

export function help() {
  return [
    '使えるコマンド（このIssueに、先頭行にだけ書いてください）：',
    '',
    '| コメント | 動作 |',
    '|---|---|',
    '| `/ai start` / `/ai start 4h` | 自動開発を始める（最大8時間） |',
    '| `/ai stop` | 緊急停止（実行中の自動処理も取り消す） |',
    '| `/ai focus スマホの操作性を優先` | 改善の方針を指定（`/ai focus clear` で消す） |',
    '| `/ai limit claude=3 codex=3 rounds=2 merge=3` | 回数の上限を変える |',
    '| `/ai status` | 今の状態 |',
    '| `/ai report` | 開始してからの結果 |',
    '| `/ai approve T-123` | 「提案」のタスクを「着手可」にする |',
  ].join('\n');
}

export function statusText(s, cfg, now) {
  const tz = cfg.timezone;
  const L = s.limits;
  const t = s.today;
  const pct = (k) => (L[k] ? Math.round((t[k] / L[k]) * 100) : 0);
  const rows = [
    '| 項目 | 内容 |',
    '|---|---|',
    '| 状態 | ' + (s.running ? '🟢 稼働中（' + fmt(s.until, tz) + ' まで）' : '⏹ 停止中') + ' |',
    s.running ? null : '| 止まった理由 | ' + esc(s.stopReason || '—') + ' |',
    '| 改善の方針 | ' + (s.focus ? esc(s.focus) : '指定なし') + ' |',
    '| 今のタスク | ' + (s.task ? esc(s.task) : '—') + ' |',
    '| Claude の修正（今日） | ' + t.claude + ' / ' + L.claude + ' 回（' + pct('claude') + '%） |',
    '| Codex のレビュー（今日） | ' + t.codex + ' / ' + L.codex + ' 回（' + pct('codex') + '%） |',
    '| 自動マージ（今日） | ' + t.merge + ' / ' + L.merge + ' 回（' + pct('merge') + '%） |',
    '| 1PRの往復 | 最大 ' + L.rounds + ' 回 |',
    '| 連続稼働 | 最大 ' + L.hours + ' 時間 |',
    '| 未マージのAIのPR | 最大 ' + L.openPrs + ' 本 |',
    s.approved.length ? '| 承認済みの提案 | ' + s.approved.join('、') + ' |' : null,
    '| 状態の更新 | ' + fmt(s.updatedAt || now.toISOString(), tz) + ' |',
  ];
  return rows.filter(Boolean).join('\n');
}

// Markdown の表を壊す文字だけ無害にする（内容はユーザー本人の入力）
function esc(x) {
  return String(x).replace(/\|/g, '｜').replace(/[\r\n]+/g, ' ').replace(/<!--|-->/g, '');
}

export function renderBody(s, cfg, now) {
  const events = s.events.length
    ? s.events.map((e) => '- ' + fmt(e.at, cfg.timezone) + ' ' + esc(e.what) + (e.by && e.by !== 'system' ? '（' + esc(e.by) + '）' : '')).join('\n')
    : '- まだありません';
  return [
    '## 🤖 自動開発コントロール',
    '',
    'このIssueにコメントして、自動開発を操作します。**受け付けるのはリポジトリの持ち主のコメントだけ**です。',
    'この本文はワークフローが書き換えます。手で編集しないでください。',
    '',
    statusText(s, cfg, now),
    '',
    '### 最近の操作',
    events,
    '',
    help(),
    '',
    '**小さな改善の自動マージは、停止中でも動きます。**止めるときは `/ai limit merge=0`（戻すときは `/ai limit merge=5`）。',
    '止まったあと、使用枠が回復しても**自動では再開しません**。続けるときは `/ai start` とコメントしてください。',
    'すぐ止めたいときの予備：Actions の「🛑 AI緊急停止」を実行する、またはリポジトリ変数 `AI_KILL` を `1` にする。',
    '',
    /* < と > はエスケープして、利用者の入力で HTML コメントが閉じないようにする */
    '<!-- ai-state:v1 ' + JSON.stringify(s).replace(/</g, '\\u003c').replace(/>/g, '\\u003e') + ' -->',
  ].join('\n');
}

// コマンドを状態に当てはめる。返り値：{ reply, cancel, report }
// cancel: 実行中の自動処理を取り消す必要があるか。report: レポートを作る必要があるか。
export function applyCommand(s, cfg, now, cmd, by, killed) {
  const tz = cfg.timezone;
  switch (cmd.name) {
    case 'start': {
      if (killed) return { reply: '⛔ 開始できません。リポジトリ変数 `AI_KILL` が `1` です。Settings → Secrets and variables → Actions → Variables で `0` にしてから、もう一度 `/ai start` としてください。' };
      if (Number(s.limits.hours) <= 0) return { reply: '⛔ 連続稼働の上限が0時間なので開始できません。`/ai limit hours=4` のように1以上にしてから、もう一度 `/ai start` としてください。' };
      const hours = parseHours(cmd.arg, cfg, s.limits.hours);
      if (hours == null) return { reply: '⚠️ 時間の書き方が分かりません。例：`/ai start` または `/ai start 4h`（最大' + Math.min(cfg.hard.hours, s.limits.hours) + '時間）' };
      const full = COUNT_KEYS.filter((k) => s.today[k] >= s.limits[k] && k !== 'merge');
      if (full.length) return { reply: '⛔ 今日の回数の上限に達しているので開始できません（' + full.map((k) => LIMIT_NAMES[k]).join('、') + '）。明日（日本時間0時に回数が戻ります）にもう一度 `/ai start` とするか、`/ai limit` で上限を変えてください。' };
      s.running = true;
      s.startedAt = now.toISOString();
      s.until = new Date(now.getTime() + hours * 3600e3).toISOString();
      s.stopReason = null;
      s.stoppedAt = null;
      addEvent(s, now, by, '開始（' + hours + '時間）');
      return { reply: '🟢 自動開発を開始しました。' + fmt(s.until, tz) + ' まで動きます（' + hours + '時間）。止めるときは `/ai stop`。\n\n' + statusText(s, cfg, now) };
    }
    case 'stop': {
      const reason = cmd.arg ? 'ユーザーの停止：' + cmd.arg.slice(0, 100) : 'ユーザーの緊急停止';
      const was = stop(s, now, by, reason);
      return { reply: '⏹ ' + (was ? '自動開発を停止しました。' : 'もともと停止中です。念のため、実行中の自動処理を確認しました。') + (s.limits.merge > 0 ? '\n\n小さな改善の自動マージは停止中も動きます。これも止めるときは `/ai limit merge=0`。' : ''), cancel: true };
    }
    case 'focus': {
      if (!cmd.arg) return { reply: '今の方針：' + (s.focus ? esc(s.focus) : '指定なし') + '\n\n変えるときは `/ai focus スマホの操作性を優先` のように書いてください。消すときは `/ai focus clear`。' };
      s.focus = /^(clear|なし|消す)$/i.test(cmd.arg) ? '' : cmd.arg.slice(0, 200);
      addEvent(s, now, by, s.focus ? '方針：' + s.focus : '方針を消した');
      return { reply: s.focus ? '🎯 改善の方針を「' + esc(s.focus) + '」にしました。次のタスク選びから使います。' : '🎯 改善の方針を消しました。' };
    }
    case 'limit': {
      if (!cmd.arg) return { reply: '今の上限です。変えるときは `/ai limit claude=3 codex=3` のように書いてください（変えられない上限：' + LIMIT_KEYS.map((k) => k + '≤' + cfg.hard[k]).join('、') + '）。\n\n' + statusText(s, cfg, now) };
      const changes = [];
      const errors = [];
      for (const part of cmd.arg.split(/[\s,、]+/).filter(Boolean)) {
        const m = /^([a-zA-Z]+)\s*[=＝:]\s*(\d+)$/.exec(part);
        if (!m || !LIMIT_KEYS.includes(m[1])) { errors.push(part); continue; }
        const v = Math.min(cfg.hard[m[1]], Number(m[2]));
        changes.push(LIMIT_NAMES[m[1]] + ' ' + s.limits[m[1]] + '→' + v + (v < Number(m[2]) ? '（上限 ' + cfg.hard[m[1]] + ' に丸めた）' : ''));
        s.limits[m[1]] = v;
      }
      if (!changes.length) return { reply: '⚠️ 変更できませんでした。書ける項目：' + LIMIT_KEYS.join(', ') + '。例：`/ai limit claude=3 codex=3`' };
      addEvent(s, now, by, '上限の変更：' + changes.join('、'));
      return { reply: '🔧 上限を変えました：\n- ' + changes.join('\n- ') + (errors.length ? '\n\n読めなかった部分：' + errors.map(esc).join(' ') : '') };
    }
    case 'status':
      return { reply: statusText(s, cfg, now) };
    case 'report':
      return { reply: '', report: true };
    case 'approve': {
      const ids = (cmd.arg.match(/[A-Z]-\d+/gi) || []).map((x) => x.toUpperCase());
      if (!ids.length) return { reply: '⚠️ タスクのIDを書いてください。例：`/ai approve T-106`' };
      s.approved = [...new Set([...s.approved, ...ids])].slice(-30);
      addEvent(s, now, by, '承認：' + ids.join('、'));
      return { reply: '✅ ' + ids.join('、') + ' を承認として記録しました。自動開発が TASKS.md の状態を「着手可」にしてから取り組みます。' };
    }
    case 'help':
      return { reply: help() };
    default:
      return { reply: '⚠️ 「/ai ' + esc(cmd.name) + '」は分かりません。\n\n' + help() };
  }
}
