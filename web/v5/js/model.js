// 数据模型（纯函数，不碰 DOM，Node 里也能 import 来测）。
//
// 规则：一件事只有一条记录，别的页只引用它（v3 第二节）。
//   - 考试时间只存在 events 里；今日倒计时、课程页都按 id / courseId 去读同一条。
//   - 情报内容不复制：内容来自 career-feed，本机只存「它在哪个区、处理结果」（intel[feedId]）。
//   - 课程结课后不复制到记忆：course.status 改成 'sealed'，记忆页按 memories[].ref 去读原课程。
//   - 成长按「有效操作」记 activity，不记停留时长（v3 第五节第 6 条）。

export const SCHEMA = 1;
export const ZONES = ['inbox', 'desk', 'watch', 'done'];
export const ZONE_NAME = { inbox: '信箱', desk: '办公桌', watch: '观察窗', done: '档案柜' };
export const ZONE_LABEL = { inbox: '新情报', desk: '处理处', watch: '关注', done: '已处理' };
export const OUTCOMES = { drop: '不要了', read: '读完了', applied: '申请了', finished: '办完了', expired: '过期了' };
// 机会类情报要「申请 / 跟进 / 等回复」，知识类要「阅读 / 收藏 / 深挖」（v3 情报站）
export const OPPORTUNITY_KINDS = new Set(['工作', '兼职', '学校', '联合国', '资助', '比赛']);
export const DESK_STEPS = { todo: '待办', following: '跟进中', waiting: '等回复' };
export const EVENT_TYPES = { exam: '考试', deadline: '截止', meeting: '约见' };
export const SLOTS = { calendar: '日历', note: '小纸条', file: '文件箱', sticky: '便签', book: '书和论文', homework: '作业本' };
export const OUT_CATS = ['吃饭', '房租', '交通', '学习', '田野', '娱乐', '日用', '其他'];
export const IN_CATS = ['工资', '兼职收入', '奖学金', '家里', '其他收入'];
// 联络器默认在不在（v3 第三节推荐，闻神还没拍板）。存在 prefs 里，设置页能改。
export const COMPANION_DEFAULTS = { today: false, growth: false, career: false, office: true, memory: false, wallet: false, park: true };

export const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const uid = (p = 'x') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const clone = o => JSON.parse(JSON.stringify(o));

export function emptyDb() {
  return {
    schema: SCHEMA,
    tasks: [],      // {id, title, due:'YYYY-MM-DD'|null, time:'HH:MM'|null, done, doneAt, daily, courseId?, from?:'claude'|'gpt'|'v4', feedTodo?, created}
    checks: {},     // 日常的勾选：{'YYYY-MM-DD': {taskId: true}}
    events: [],     // 有时间点的事，唯一一份：{id, type:'exam'|'deadline'|'meeting', title, date, time, courseId?, done, created}
    courses: [],    // {id, name, object, status:'active'|'sealed', sealedAt?, created}
    notes: [],      // 课程桌面物件里的内容：{id, courseId, slot, title, url?, text?, created}
    intel: {},      // feedId -> {zone, deferred?:ts, step?, outcome?, read?, at, fp?}
    feedTodos: {},  // 情报里的建议待办 id -> 'accepted' | 'dismissed'
    ledger: [],     // {id, d, t:'in'|'out', a, c, n}
    goals: [],      // 存钱目标 {id, title, target, from:'YYYY-MM-DD'}
    activity: [],   // 有效操作 {id, at, day, type, ref}
    energy: {},     // 'YYYY-MM-DD' -> 0..3，只影响形象，不影响成长
    memories: [],   // {id, date, type:'course'|'note', ref, title}
    prefs: { companions: { ...COMPANION_DEFAULTS } },
  };
}

// 旧数据 / 云端数据进来时补齐字段，不认识的字段原样保留
export function normalize(db) {
  const base = emptyDb();
  const out = db && typeof db === 'object' ? db : {};
  for (const [k, v] of Object.entries(base)) {
    if (Array.isArray(v)) { if (!Array.isArray(out[k])) out[k] = []; }
    else if (v && typeof v === 'object') { if (!out[k] || typeof out[k] !== 'object' || Array.isArray(out[k])) out[k] = clone(v); }
  }
  out.prefs.companions = { ...COMPANION_DEFAULTS, ...(out.prefs.companions || {}) };
  out.schema = SCHEMA;
  return out;
}

export const isValidDb = d => !!d && typeof d === 'object' && !Array.isArray(d) && Array.isArray(d.tasks) && Array.isArray(d.ledger);

export function hasData(db) {
  if (!db) return false;
  return (db.tasks || []).length + (db.ledger || []).length + (db.events || []).length + (db.courses || []).length + Object.keys(db.intel || {}).length > 0;
}

export function summary(db) {
  return `${db.tasks.length} 件事 · ${db.events.length} 个时间点 · ${db.courses.length} 门课 · ${db.ledger.length} 笔账 · ${Object.keys(db.intel).length} 条情报状态`;
}

/* ---------- 有效操作 ---------- */
// 同一天同一件事同一种操作只记一次（反复点不刷数字）
export function logActivity(db, type, ref, now = new Date()) {
  const day = ymd(now);
  if (db.activity.some(a => a.day === day && a.type === type && a.ref === ref)) return false;
  db.activity.push({ id: uid('a'), at: now.getTime(), day, type, ref });
  if (db.activity.length > 5000) db.activity.splice(0, db.activity.length - 5000);
  return true;
}
export const ACTIVITY_NAME = {
  'task.done': '勾掉一件事', 'intel.read': '读完一条情报', 'intel.process': '处理一条情报',
  'ledger.add': '记一笔账', 'event.add': '记下一个时间点', 'course.note': '整理课程资料', 'wellbeing': '照顾自己',
};

/* ---------- 时间点（考试等） ---------- */
export function courseExam(db, courseId) {
  return db.events.find(e => e.courseId === courseId && e.type === 'exam' && !e.done) || null;
}
// 设考试时间：这门课已有考试就改那一条，没有才新建。保证只存一份。
export function setCourseExam(db, courseId, date, time = null) {
  const ex = courseExam(db, courseId);
  if (ex) { ex.date = date; ex.time = time; return ex; }
  const c = db.courses.find(x => x.id === courseId);
  const e = { id: uid('ev'), type: 'exam', title: (c ? c.name : '') + ' 考试', date, time, courseId, done: false, created: Date.now() };
  db.events.push(e);
  return e;
}

export const daysUntil = (date, now = new Date()) => {
  if (!date) return null;
  const t = new Date(date + 'T00:00:00'), n = new Date(ymd(now) + 'T00:00:00');
  return Math.round((t - n) / 864e5);
};

// 今日倒计时：最近的考试、截止日，最多三个。只引用原记录，不复制。
export function countdowns(db, feedItems = [], now = new Date(), max = 3) {
  const out = [];
  for (const e of db.events) {
    if (e.done || !e.date || (e.type !== 'exam' && e.type !== 'deadline')) continue;
    const n = daysUntil(e.date, now); if (n < 0) continue;
    out.push({ ref: { type: 'event', id: e.id }, title: e.title, date: e.date, n, kind: e.type });
  }
  for (const f of feedItems) {
    const st = db.intel[f.id];
    if (!st || st.zone !== 'desk' || !f.deadline) continue;
    const n = daysUntil(f.deadline, now); if (n < 0) continue;
    out.push({ ref: { type: 'intel', id: f.id }, title: f.title, date: f.deadline, n, kind: 'deadline' });
  }
  return out.sort((a, b) => a.n - b.n).slice(0, max);
}

/* ---------- 今天的事 ---------- */
export function todayTasks(db, now = new Date()) {
  const day = ymd(now), done = db.checks[day] || {};
  const dailies = db.tasks.filter(t => t.daily).map(t => ({ ...t, doneToday: !!done[t.id] }));
  const open = db.tasks.filter(t => !t.daily && (!t.done || t.doneAt === day) && (!t.due || t.due <= day));
  const later = db.tasks.filter(t => !t.daily && !t.done && t.due && t.due > day);
  return { dailies, open, later };
}

export function toggleTask(db, id, now = new Date()) {
  const t = db.tasks.find(x => x.id === id); if (!t) return null;
  const day = ymd(now);
  if (t.daily) {
    const m = db.checks[day] || (db.checks[day] = {});
    if (m[id]) delete m[id]; else { m[id] = true; logActivity(db, 'task.done', id, now); }
    return !!m[id];
  }
  t.done = !t.done; t.doneAt = t.done ? day : null;
  if (t.done) logActivity(db, 'task.done', id, now);
  return t.done;
}

/* ---------- 情报 ---------- */
// item.archivedByFp：情报 id 变了但指纹认出是处理过的 → 按已处理算
export const intelState = (db, id, item) => db.intel[id] || (item && item.archivedByFp ? { zone: 'done', outcome: 'finished' } : { zone: 'inbox' });

export function moveIntel(db, item, zone, extra = {}, now = new Date()) {
  const prev = db.intel[item.id] || {};
  const st = { ...prev, zone, at: now.getTime(), ...extra };
  if (zone !== 'inbox') delete st.deferred;
  if (zone !== 'done') delete st.outcome;
  if (zone === 'done') st.fp = fingerprint(item);
  else delete st.fp;
  db.intel[item.id] = st;
  if (zone !== 'inbox') logActivity(db, 'intel.process', item.id, now);
  return st;
}

export function deferIntel(db, id, now = new Date()) {
  const st = { ...(db.intel[id] || { zone: 'inbox' }) };
  st.deferred = now.getTime();
  db.intel[id] = st;
  return st;
}

export function markIntelRead(db, id, now = new Date()) {
  const st = { ...(db.intel[id] || { zone: 'inbox' }) };
  st.read = true; db.intel[id] = st;
  return logActivity(db, 'intel.read', id, now);
}

// 进档案柜时留一个指纹：情报 id 以后变了（两边合并换了先后），也能认出来是处理过的
function fingerprint(item) {
  return { type: 'item', ids: [item.id, ...(item.ids || [])].filter((x, i, a) => x && a.indexOf(x) === i), keys: item.key ? [String(item.key).toLowerCase()] : [], titles: item.title ? [item.title] : [], links: [] };
}
export const processedFingerprints = db => Object.values(db.intel).filter(s => s.zone === 'done' && s.fp).map(s => s.fp);

// 信箱：一叠卡。没往后排的在前（重要的先），往后排的沉到下面
export function inboxStack(db, items) {
  return items.filter(f => intelState(db, f.id, f).zone === 'inbox').sort((a, b) => {
    const da = intelState(db, a.id).deferred || 0, dbb = intelState(db, b.id).deferred || 0;
    if (!!da !== !!dbb) return da ? 1 : -1;
    if (da && dbb) return da - dbb;
    return (b.imp || 0) - (a.imp || 0) || String(b.found || '').localeCompare(String(a.found || ''));
  });
}
export const zoneList = (db, items, zone) => items.filter(f => intelState(db, f.id, f).zone === zone);
export const isOpportunity = f => OPPORTUNITY_KINDS.has(f.kind);

/* ---------- 钱包 ---------- */
export function sumRange(ledger, from, to) {
  let i = 0, o = 0;
  for (const e of ledger) if (e.d >= from && e.d <= to) { if (e.t === 'in') i += +e.a; else o += +e.a; }
  return { in: Math.round(i * 100) / 100, out: Math.round(o * 100) / 100, net: Math.round((i - o) * 100) / 100 };
}
export function periods(now = new Date()) {
  const mon = new Date(now); mon.setDate(now.getDate() - (now.getDay() + 6) % 7);
  const t = ymd(now);
  return [['本周', ymd(mon), t], ['本月', t.slice(0, 8) + '01', t], ['今年', t.slice(0, 5) + '01-01', t]];
}
export function monthly(ledger, now = new Date(), n = 6) {
  const out = [];
  for (let k = n - 1; k >= 0; k--) {
    const m = ymd(new Date(now.getFullYear(), now.getMonth() - k, 1)).slice(0, 7);
    let i = 0, o = 0; for (const e of ledger) if (e.d.slice(0, 7) === m) { if (e.t === 'in') i += +e.a; else o += +e.a; }
    out.push({ m, in: i, out: o });
  }
  return out;
}
export function byCategory(ledger, from, to) {
  const m = {}; for (const e of ledger) if (e.t === 'out' && e.d >= from && e.d <= to) m[e.c] = (m[e.c] || 0) + +e.a;
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}
export function goalProgress(ledger, goal, now = new Date()) {
  const s = sumRange(ledger, goal.from, ymd(now));
  return { saved: Math.max(0, s.net), pct: goal.target > 0 ? Math.max(0, Math.min(100, Math.round(s.net / goal.target * 100))) : 0 };
}
export function addLedger(db, e, now = new Date()) {
  const entry = { id: uid('e'), d: e.d || ymd(now), t: e.t === 'in' ? 'in' : 'out', a: Math.round(+e.a * 100) / 100, c: e.c || (e.t === 'in' ? '其他收入' : '其他'), n: String(e.n || '').slice(0, 60) };
  db.ledger.push(entry); logActivity(db, 'ledger.add', entry.id, now);
  return entry;
}

/* ---------- 从 v4 搬数据（只读 v4 的本机数据，不改它） ---------- */
export function fromV4({ state, ledger, feed } = {}, now = new Date()) {
  const db = emptyDb();
  for (const e of (ledger && ledger.entries) || []) {
    if (!e || !(+e.a > 0) || !e.d) continue;
    db.ledger.push({ id: String(e.id || uid('e')), d: e.d, t: e.t === 'in' ? 'in' : 'out', a: +e.a, c: e.c || '其他', n: e.n || '' });
  }
  for (const t of (state && state.todos) || []) {
    if (!t || !t.t) continue;
    db.tasks.push({ id: 'v4-' + (t.id || uid('t')), title: t.t, due: t.due || null, time: null, done: !!t.done, doneAt: t.done ? (t.d || ymd(now)) : null, daily: false, from: 'v4', created: now.getTime() });
  }
  const ST = { done: ['done', 'finished'], dismissed: ['done', 'drop'], wait: ['desk', null, 'waiting'], later: ['inbox'] };
  for (const f of Array.isArray(feed) ? feed : []) {
    const m = f && f.id && ST[f.status]; if (!m) continue;
    const st = { zone: m[0], at: now.getTime() };
    if (m[1]) st.outcome = m[1];
    if (m[2]) st.step = m[2];
    if (f.status === 'later') st.deferred = now.getTime();
    db.intel[String(f.id)] = st;
  }
  return db;
}
// 已经有 v5 数据时再搬一次：账按 id 补进来，不重复
export function mergeV4Ledger(db, v4db) {
  const have = new Set(db.ledger.map(e => e.id)); let n = 0;
  for (const e of v4db.ledger) if (!have.has(e.id)) { db.ledger.push(e); n++; }
  return n;
}
