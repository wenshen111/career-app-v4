// 快捷输入：一句大概的话 → 一张或几张「确认卡」提案。
// 纯函数，不改任何数据；改数据只在她点了「确认」之后由 app 去做。
//
// 【限制】这是本机的关键词 + 模糊匹配 + 一个动词表，不是 AI 理解（v3 今日页）。
// 说法越接近事项名字越准；认不出来时会让她选或新建，绝不直接改。

import { ymd, pad } from './model.js';

/* ---------- 文本相似度：中文按双字、英文按词 ---------- */
export function grams(s) {
  s = String(s || '').toLowerCase();
  const out = new Set();
  for (const w of s.match(/[a-z0-9]+(?:[/.-][a-z0-9]+)*/g) || []) if (w.length > 1 || /\d/.test(w)) out.add(w);
  for (const seg of s.replace(/[^一-鿿]/g, ' ').split(/\s+/)) {
    if (seg.length === 1) out.add(seg);
    for (let i = 0; i < seg.length - 1; i++) out.add(seg.slice(i, i + 2));
  }
  return out;
}
// 0..1：她这句话里的词，有多少出现在事项名字里（用较短的一边做分母，这样「景观课作业」能对上很长的标题）
export function score(query, title) {
  const q = grams(query), t = grams(title);
  if (!q.size || !t.size) return 0;
  let hit = 0; q.forEach(g => { if (t.has(g)) hit++; });
  return hit / Math.min(q.size, t.size);
}

/* ---------- 动词表 ---------- */
const DONE_RE = /(完成了?|做完了?|弄完了?|弄好了?|搞定了?|写完了?|交了|提交了|交上了?|考完了?|考过了?|结束了|发了|申请了|投了|读完了?|看完了?|done|finished)/i;
const EXAM_RE = /(考试|期末|期中|笔试|口试|exam)/i;
const MEET_RE = /(见|约了?|会面|面谈|开会|meeting|office hour|面试)/i;
const WELL = [
  [/(游泳|游了泳|跑步|跑了|健身|运动|骑车|羽毛球|散步|瑜伽)/, '运动'],
  [/(睡了?个?好觉|睡够|睡得好|早睡|午睡)/, '睡好'],
  [/(吃得好|好好吃了?饭|做了?饭|吃了?顿好)/, '吃好'],
  [/(休息了?|放空|躺了)/, '休息'],
];
const IN_RE = /(工资|收入|进账|赚了?|收到|报酬|奖学金|退款|报销|入账)/;
const MONEY_RE = /(\d+(?:[.,]\d{1,2})?)\s*(?:€|欧元?|eur|euro|块钱?|元)|€\s*(\d+(?:[.,]\d{1,2})?)/i;
const CAT_WORDS = [
  [/(早饭|午饭|晚饭|早餐|午餐|晚餐|咖啡|奶茶|超市|买菜|外卖|餐厅|吃|零食|面包)/, '吃饭'],
  [/(房租|租金|水电|网费|宿舍)/, '房租'],
  [/(车票|火车|公交|地铁|机票|打车|油费|单车|交通|trenitalia|italo)/i, '交通'],
  [/(书|课|学费|教材|打印|文具|考试费|报名费)/, '学习'],
  [/(田野|发掘|工地|装备)/, '田野'],
  [/(电影|游戏|演出|展览|门票|酒吧|娱乐)/, '娱乐'],
  [/(洗发|牙膏|日用|药|衣服|鞋)/, '日用'],
];
const IN_CAT_WORDS = [[/(工资|薪)/, '工资'], [/(兼职|零工|mercor|翻译)/i, '兼职收入'], [/(奖学金|资助)/, '奖学金'], [/(家里|爸|妈)/, '家里']];

/* ---------- 日期和时间 ---------- */
const CN = { 零: 0, 〇: 0, 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function cnNum(s) {
  if (/^\d+$/.test(s)) return +s;
  if (s === '十') return 10;
  if (s.startsWith('十')) return 10 + (CN[s[1]] || 0);
  if (s.includes('十')) { const [a, b] = s.split('十'); return (CN[a] || 1) * 10 + (CN[b] || 0); }
  return CN[s] ?? NaN;
}
const WEEK = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };

export function parseDate(text, now = new Date()) {
  const t = String(text);
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const add = n => { const d = new Date(base); d.setDate(d.getDate() + n); return ymd(d); };
  let m;
  if ((m = t.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/))) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  if ((m = t.match(/([0-9一二三四五六七八九十]{1,3})月([0-9一二三四五六七八九十]{1,3})[日号]?/))) {
    const mo = cnNum(m[1]), da = cnNum(m[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      let y = now.getFullYear(); const cand = `${y}-${pad(mo)}-${pad(da)}`;
      if (cand < ymd(base)) y++;
      return `${y}-${pad(mo)}-${pad(da)}`;
    }
  }
  if ((m = t.match(/(?:^|[^\d.])(\d{1,2})[/.](\d{1,2})(?![\d.]|\s*(?:€|欧|eur|块|元))/i))) { // 12/20 或 12.20（日/月 在意大利常见，这里按 月/日；先这么定）
    const mo = +m[1], da = +m[2];
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) { let y = now.getFullYear(); if (`${y}-${pad(mo)}-${pad(da)}` < ymd(base)) y++; return `${y}-${pad(mo)}-${pad(da)}`; }
  }
  if (/今天|今晚|今早/.test(t)) return add(0);
  if (/明天|明早|明晚/.test(t)) return add(1);
  if (/后天/.test(t)) return add(2);
  if ((m = t.match(/([0-9一二三四五六七八九十两]+)\s*天(?:后|以后|之后)/))) { const n = cnNum(m[1]); if (n >= 0) return add(n); }
  if ((m = t.match(/(下下|下个?|这个?|本)?(?:周|星期|礼拜)([一二三四五六日天])/))) {
    const want = WEEK[m[2]], cur = base.getDay();
    const monOff = (cur + 6) % 7; // 距离本周一
    const wantOff = (want + 6) % 7;
    let n = wantOff - monOff;
    if (m[1] && m[1].startsWith('下下')) n += 14;
    else if (m[1] && m[1].startsWith('下')) n += 7;
    else if (!m[1] && n < 0) n += 7;
    return add(n);
  }
  return null;
}

export function parseTime(text) {
  const t = String(text); let m;
  if ((m = t.match(/(\d{1,2})[:：](\d{2})/))) { const h = +m[1], mi = +m[2]; if (h < 24 && mi < 60) return `${pad(h)}:${pad(mi)}`; }
  if ((m = t.match(/(上午|早上|中午|下午|晚上|傍晚)?\s*([0-9一二三四五六七八九十两]{1,3})\s*点\s*(半|一刻|([0-9一二三四五六七八九十]{1,3})分?)?/))) {
    let h = cnNum(m[2]); if (!(h >= 0 && h <= 24)) return null;
    if (m[1] && /下午|晚上|傍晚/.test(m[1]) && h < 12) h += 12;
    if (m[1] === '中午' && h < 5) h += 12;
    const mi = m[3] === '半' ? 30 : m[3] === '一刻' ? 15 : m[4] ? cnNum(m[4]) : 0;
    return `${pad(h % 24)}:${pad(mi || 0)}`;
  }
  return null;
}

// 去掉日期、时间、金额、动词，剩下的是「哪件事」
export function core(text) {
  return String(text)
    .replace(MONEY_RE, ' ')
    .replace(/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}[日号]?/g, ' ')
    .replace(/[0-9一二三四五六七八九十]{1,3}月[0-9一二三四五六七八九十]{1,3}[日号]?/g, ' ')
    .replace(/(今天|今晚|今早|明天|明早|明晚|后天|(下下|下个?|这个?|本)?(周|星期|礼拜)[一二三四五六日天])/g, ' ')
    .replace(/(上午|早上|中午|下午|晚上|傍晚)?\s*[0-9一二三四五六七八九十两]{1,3}\s*点(半|一刻)?/g, ' ')
    .replace(/\d{1,2}[:：]\d{2}/g, ' ')
    .replace(DONE_RE, ' ')
    .replace(/(的|了|那个|这个|一下|已经|终于|我)/g, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/^(之前|以前|前|改到|改成)\s*/, '').replace(/\s*(改到|改成)$/, '').trim();
}

/* ---------- 主入口 ---------- */
// ctx: {tasks, events, courses, intel: [{id,title,org,zone}], now}
// 返回提案数组，每个 {type, ...}。type:
//   ledger   记一笔账         {entry:{t,a,c,n,d}}
//   complete 把某件事标完成   {candidates:[{ref:{type,id}, title, score}], query}
//   exam     设考试时间       {courseId?, eventId?, title, date, time, update:boolean}
//   event    记一个时间点     {etype, title, date, time}
//   task     新建待办         {title, due, time}
//   wellbeing 照顾自己（精力） {what}
export const STRONG = 0.6, WEAK = 0.25;

export function propose(text, ctx = {}) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const now = ctx.now || new Date();
  const out = [];

  // 1. 钱
  const mm = raw.match(MONEY_RE);
  if (mm) {
    const a = parseFloat((mm[1] || mm[2]).replace(',', '.'));
    const isIn = IN_RE.test(raw);
    let c = isIn ? '其他收入' : '其他';
    for (const [re, name] of isIn ? IN_CAT_WORDS : CAT_WORDS) if (re.test(raw)) { c = name; break; }
    const n = raw.replace(MONEY_RE, '').replace(/[，,。\s]+/g, ' ').trim().slice(0, 40);
    out.push({ type: 'ledger', entry: { t: isIn ? 'in' : 'out', a, c, n, d: parseDate(raw, now) || ymd(now) } });
    return out; // 一句话里有金额就只当记账，免得「午饭 12 欧」又被当成待办
  }

  // 2. 照顾自己（只加精力，不算成长）
  for (const [re, what] of WELL) if (re.test(raw) && !DONE_RE.test(raw.replace(re, ''))) { out.push({ type: 'wellbeing', what }); return out; }

  const date = parseDate(raw, now), time = parseTime(raw), q = core(raw);

  // 3. 考试：先找是哪门课；这门课已有考试就改那一条
  if (EXAM_RE.test(raw) && !DONE_RE.test(raw)) {
    const courses = (ctx.courses || []).filter(c => c.status !== 'sealed');
    const ranked = courses.map(c => ({ c, s: score(q.replace(EXAM_RE, ''), c.name) })).filter(x => x.s >= WEAK).sort((a, b) => b.s - a.s);
    const c = ranked[0] && ranked[0].c;
    const ex = c ? (ctx.events || []).find(e => e.courseId === c.id && e.type === 'exam' && !e.done) : null;
    if (date) {
      out.push({ type: 'exam', courseId: c ? c.id : null, courseName: c ? c.name : null, eventId: ex ? ex.id : null, update: !!ex, oldDate: ex ? ex.date : null, title: c ? c.name + ' 考试' : (q || '考试'), date, time, alts: ranked.slice(1, 4).map(x => ({ id: x.c.id, name: x.c.name })) });
      return out;
    }
  }

  // 4. 「做完了 / 交了 / 申请了」：在已有事项里找最像的
  if (DONE_RE.test(raw)) {
    const pool = [];
    for (const t of ctx.tasks || []) if (!t.done || t.daily) pool.push({ ref: { type: 'task', id: t.id }, title: t.title });
    for (const e of ctx.events || []) if (!e.done) pool.push({ ref: { type: 'event', id: e.id }, title: e.title });
    for (const f of ctx.intel || []) if (f.zone !== 'done') pool.push({ ref: { type: 'intel', id: f.id }, title: f.title + (f.org ? ' ' + f.org : '') });
    const cands = pool.map(p => ({ ...p, score: Math.round(score(q || raw, p.title) * 100) / 100 }))
      .filter(p => p.score >= WEAK).sort((a, b) => b.score - a.score).slice(0, 4);
    out.push({ type: 'complete', query: q || raw, candidates: cands, strong: !!(cands[0] && cands[0].score >= STRONG && (!cands[1] || cands[1].score < cands[0].score)) });
    return out;
  }

  // 5. 有日期：约见 / 截止 → 时间点；其他 → 带截止日的待办
  if (date && MEET_RE.test(raw)) { out.push({ type: 'event', etype: 'meeting', title: q || raw, date, time }); return out; }
  if (date && /(截止|ddl|deadline|之前|前交|以前)/i.test(raw)) { out.push({ type: 'event', etype: 'deadline', title: q.replace(/(截止|之前|前交|以前|ddl|deadline)/ig, ' ').trim() || raw, date, time }); return out; }

  // 6. 其他：当成新待办
  out.push({ type: 'task', title: q || raw, due: date, time });
  return out;
}
