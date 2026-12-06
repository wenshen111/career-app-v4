// 新 App 的功能底座：今日 / 成长 / 生涯 / 办事处 / 记忆 + 钱包、设置。
// 视觉全是占位（虚线框 = 等 GPT 定稿图），功能和数据是真的。
import * as M from './model.js';
import * as store from './store.js';
import { propose } from './quick.js';
import { loadFeeds, cachedFeeds, mergeForApp } from './feed.js';
import { initWeather, setWeatherMode, WEATHER_STATES, currentState, bubbleUrl, stateName } from './weather.js';

const $ = s => document.querySelector(s);
const V = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (typeof u === 'string' && /^https:\/\//.test(u)) ? u : null;
const eur = n => (n < 0 ? '−' : '') + '€' + (Math.round(Math.abs(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const md = d => d ? d.slice(5).replace('-', '/') : '';
const today = () => M.ymd(new Date());
const SRC_NAME = { claude: 'Claude', gpt: 'GPT' };
const TITLES = { today: '今日', growth: '成长', career: '生涯', office: '办事处', memory: '记忆', wallet: '钱包', settings: '设置' };
const SUBTITLES = { today: 'TODAY', growth: 'GROWTH', career: 'CAREER', office: 'OFFICE', memory: 'MEMORY', wallet: 'WALLET', settings: 'SETTINGS' };
const ico = (id, cls = '') => `<svg class="ico ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const ZONE_ICON = { inbox: 'inbox', desk: 'desk', watch: 'watch', done: 'archive' };
const greet = () => { const h = new Date().getHours(); return h < 5 ? '夜深了' : h < 11 ? '早安' : h < 14 ? '午安' : h < 18 ? '下午好' : '晚上好'; };

store.load();
const ui = store.uiPrefs();
const saveUi = () => store.saveUi(ui);
let FEED = { items: [], todos: [] }, feedInfo = { source: 'none', at: null };
let proposals = [], quickText = '', viewPop = null;

/* ---------- 情报 ---------- */
function remerge(feeds) {
  FEED = mergeForApp(feeds, M.processedFingerprints(store.get()));
}
async function refreshFeed() {
  const r = await loadFeeds();
  feedInfo = { source: r.source, at: r.at };
  remerge(r); render();
}
const feedItem = id => FEED.items.find(f => f.id === id);

/* ---------- 小工具 ---------- */
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 1800); }
const dueTag = n => n == null ? '' : `<span class="due ${n <= 3 ? 'hot' : ''}">${n < 0 ? '已过' : n === 0 ? '今天' : n + ' 天'}</span>`;
const srcBadges = (f, tappable) => `<span class="srcs">${(f.srcs || []).map(s => tappable ? `<button class="src ${s}" data-view="${esc(f.id)}" data-src="${s}" aria-label="${SRC_NAME[s]} 的看法">${s === 'claude' ? 'C' : 'G'}</button>` : `<span class="src ${s}" title="${SRC_NAME[s]}">${s === 'claude' ? 'C' : 'G'}</span>`).join('')}</span>`;

/* ---------- 今日 ---------- */
function vToday() {
  const db = store.get(), e = db.energy[today()] || 0;
  const { dailies, open, later } = M.todayTasks(db);
  const cds = M.countdowns(db, FEED.items);
  const sugg = FEED.todos.filter(t => !db.feedTodos[t.id]).slice(0, 3);
  return `
  <div class="glass me">
    <div><button class="avatar" id="avatar" data-e="${e}" aria-label="我的形象：点一下看状态，连点三下表示今天状态好">我的形象<br>（待设计）</button>
      <div class="energy" aria-label="精力 ${e}/3">${[1, 2, 3].map(i => `<i class="${i <= e ? 'on' : ''}"></i>`).join('')}</div></div>
    <div class="grow"><div class="greet">${greet()}，闻神</div><div class="date">${new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}</div>
      <button type="button" class="hint" id="wxline" style="border:0;background:none;padding:0;text-align:left">天气加载中…</button></div>
    <div class="corner"><button disabled title="游园排在最后做">${ico('park')}<span>游园</span></button><button data-go="wallet">${ico('wallet')}<span>钱包</span></button><button data-go="settings">${ico('settings')}<span>设置</span></button></div>
  </div>
  <form class="glass" id="quickF">
    <div class="quick"><span class="qmic">${ico('mic')}</span><input id="quickIn" autocomplete="off" placeholder="说一句：景观课作业交了 / 午饭 12 欧" aria-label="快捷输入" value="${esc(quickText)}"><button class="btn pri go" aria-label="好">${ico('send')}</button></div>
    <div id="qcards">${proposals.map(qcard).join('')}</div>
  </form>
  ${cds.length ? `<div class="glass"><h2>倒计时</h2><div class="cd">${cds.map(c => `<button class="c" data-cd="${esc(c.ref.type)}:${esc(c.ref.id)}"><div class="n num">${c.n === 0 ? '今天' : c.n}</div><small>${c.n === 0 ? '' : '天 · '}${esc(M.EVENT_TYPES[c.kind] || '')}</small><small>${esc(c.title)}</small></button>`).join('')}</div></div>` : ''}
  <div class="glass"><div class="row"><h2 class="grow" style="margin:0">今天的事</h2><button class="btn sm" data-open="addTask">+ 加一件</button></div>
    ${dailies.length || open.length ? [...dailies.map(t => taskRow(t, true)), ...open.map(t => taskRow(t))].join('') : '<div class="empty">今天没有要做的事。上面说一句就能加。</div>'}
    ${later.length ? `<p class="hint">之后还有 ${later.length} 件（有截止日的到那天才出现）</p>` : ''}
  </div>
  ${sugg.length ? `<div class="glass"><h2>情报里的建议待办</h2>${sugg.map(t => `<div class="task"><span class="t">${esc(t.t)}<small>${t.due ? '截止 ' + esc(md(t.due)) : ''}</small></span>${srcBadges(t)}<button class="btn sm" data-sugg="${esc(t.id)}" data-v="accepted">加入</button><button class="x" data-sugg="${esc(t.id)}" data-v="dismissed" aria-label="不要">×</button></div>`).join('')}</div>` : ''}`;
}
function taskRow(t, daily) {
  const done = daily ? t.doneToday : t.done;
  const n = t.due ? M.daysUntil(t.due) : null;
  return `<div class="task ${done ? 'done' : ''}"><button class="box ${done ? 'on' : ''}" data-task="${esc(t.id)}" aria-label="${done ? '取消勾选' : '勾掉'}">${done ? '✓' : ''}</button><span class="t">${esc(t.title)}<small>${daily ? '日常' : ''}${t.time ? ' ' + esc(t.time) : ''}</small></span>${daily ? '' : dueTag(n)}<button class="x" data-deltask="${esc(t.id)}" aria-label="删除">×</button></div>`;
}

/* 确认卡：永远先确认，不直接改 */
function qcard(p, i) {
  const db = store.get(), ok = `<div class="btns"><button type="button" class="btn ok" data-qok="${i}">确认</button><button type="button" class="btn" data-qno="${i}">取消</button></div>`;
  if (p.type === 'ledger') {
    const e = p.entry, cats = e.t === 'in' ? M.IN_CATS : M.OUT_CATS;
    return `<div class="qcard"><div>记一笔${e.t === 'in' ? '<b>收入</b>' : '<b>支出</b>'} <b>${eur(e.a)}</b> · ${esc(e.n || '')} · ${esc(md(e.d))}</div>
      <div class="chips">${[['out', '支出'], ['in', '收入']].map(([v, n]) => `<button type="button" data-qt="${i}" data-v="${v}" aria-pressed="${e.t === v}">${n}</button>`).join('')}</div>
      <div class="chips">${cats.map(c => `<button type="button" data-qc="${i}" data-v="${esc(c)}" aria-pressed="${e.c === c}">${esc(c)}</button>`).join('')}</div>${ok}</div>`;
  }
  if (p.type === 'complete') {
    if (!p.candidates.length) return `<div class="qcard">没找到像「${esc(p.query)}」的事。<div class="btns"><button type="button" class="btn ok" data-qnew="${i}">记成一件已完成的事</button><button type="button" class="btn" data-qno="${i}">取消</button></div></div>`;
    const sel = p.sel ?? (p.strong ? 0 : null);
    return `<div class="qcard"><div>${p.strong ? '是这一件吗？' : '是哪一件？'}</div>${p.candidates.map((c, k) => `<label class="qopt"><input type="radio" name="q${i}" data-qsel="${i}" value="${k}" ${sel === k ? 'checked' : ''}><span>把「${esc(c.title)}」标为${c.ref.type === 'intel' ? '已处理' : '完成'}<small class="hint"> ${({ task: '待办', event: '时间点', intel: '情报' })[c.ref.type]}</small></span></label>`).join('')}
      <div class="btns"><button type="button" class="btn ok" data-qok="${i}" ${sel == null ? 'disabled' : ''}>确认</button><button type="button" class="btn" data-qnew="${i}">都不是，新记一件</button><button type="button" class="btn" data-qno="${i}">取消</button></div></div>`;
  }
  if (p.type === 'exam') {
    const courses = db.courses.filter(c => c.status !== 'sealed');
    const head = p.update ? `把「${esc(p.title)}」从 <b>${esc(md(p.oldDate))}</b> 改到 <b>${esc(md(p.date))}</b>${p.time ? ' ' + esc(p.time) : ''}？<p class="hint">考试时间只存这一条，今日倒计时和课程页都会跟着变。</p>`
      : `记一场考试：<b>${esc(md(p.date))}</b>${p.time ? ' ' + esc(p.time) : ''}`;
    return `<div class="qcard"><div>${head}</div>${p.update ? '' : `<label class="hint">哪门课 <select data-qcourse="${i}"><option value="">不关联课程</option>${courses.map(c => `<option value="${esc(c.id)}" ${p.courseId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__new">新建课程「${esc(p.title.replace(/\s*考试$/, ''))}」</option></select></label>`}${ok}</div>`;
  }
  if (p.type === 'event') return `<div class="qcard">记一个${esc(M.EVENT_TYPES[p.etype])}：<b>${esc(p.title)}</b> · ${esc(md(p.date))}${p.time ? ' ' + esc(p.time) : ''}${ok}</div>`;
  if (p.type === 'task' && p.doneNow) return `<div class="qcard">记一件已经做完的事：<b>${esc(p.title)}</b>${ok}</div>`;
  if (p.type === 'task') return `<div class="qcard">新建待办：<b>${esc(p.title)}</b>${p.due ? ' · 截止 ' + esc(md(p.due)) : ''}${p.time ? ' ' + esc(p.time) : ''}<label class="qopt"><input type="checkbox" data-qdaily="${i}" ${p.daily ? 'checked' : ''}> 每天都做（日常，比如查邮件）</label>${ok}</div>`;
  if (p.type === 'wellbeing') return `<div class="qcard">记一次「${esc(p.what)}」？精力 +1。<p class="hint">精力只影响形象的样子，不算进成长，休息也不扣。</p>${ok}</div>`;
  return '';
}

function quickCtx() {
  const db = store.get();
  return { tasks: db.tasks, events: db.events, courses: db.courses, intel: FEED.items.map(f => ({ id: f.id, title: f.title, org: f.org, zone: M.intelState(db, f.id, f).zone })) };
}

function applyProposal(i) {
  const p = proposals[i]; if (!p) return;
  let msg = '';
  store.act(({ ledger: '记账', complete: '标完成', exam: '考试时间', event: '记时间点', task: '新待办', wellbeing: '精力' })[p.type] || '改动', db => {
    const now = new Date();
    if (p.type === 'ledger') { M.addLedger(db, p.entry, now); msg = '记好了'; }
    else if (p.type === 'complete') {
      const c = p.candidates[p.sel ?? (p.strong ? 0 : -1)]; if (!c) return false;
      if (c.ref.type === 'task') { const t = db.tasks.find(x => x.id === c.ref.id); if (!t) return false; if (t.daily ? !(db.checks[M.ymd(now)] || {})[t.id] : !t.done) M.toggleTask(db, t.id, now); }
      else if (c.ref.type === 'event') { const e = db.events.find(x => x.id === c.ref.id); if (!e) return false; e.done = true; M.logActivity(db, 'task.done', e.id, now); }
      else if (c.ref.type === 'intel') { const f = feedItem(c.ref.id); if (!f) return false; M.moveIntel(db, f, 'done', { outcome: /申请|投/.test(quickText) ? 'applied' : /读|看/.test(quickText) ? 'read' : 'finished' }, now); }
      msg = '标好了';
    } else if (p.type === 'exam') {
      let cid = p.courseId;
      if (cid === '__new') { const c = { id: M.uid('c'), name: p.title.replace(/\s*考试$/, '') || '新课程', object: '书本', status: 'active', created: Date.now() }; db.courses.push(c); cid = c.id; }
      if (cid) M.setCourseExam(db, cid, p.date, p.time);
      else db.events.push({ id: M.uid('ev'), type: 'exam', title: p.title, date: p.date, time: p.time, done: false, created: Date.now() });
      M.logActivity(db, 'event.add', cid || p.title, now); msg = p.update ? '改好了，只改了这一条' : '记好了';
    } else if (p.type === 'event') {
      const e = { id: M.uid('ev'), type: p.etype, title: p.title, date: p.date, time: p.time, done: false, created: Date.now() };
      db.events.push(e); M.logActivity(db, 'event.add', e.id, now);
      if (p.etype === 'meeting') db.tasks.push({ id: M.uid('t'), title: p.title, due: p.date, time: p.time, done: false, daily: false, eventId: e.id, created: Date.now() });
      msg = '记好了';
    } else if (p.type === 'task') { db.tasks.push({ id: M.uid('t'), title: p.title, due: p.due, time: p.time, done: false, daily: !!p.daily, created: Date.now() }); msg = '加好了'; }
    else if (p.type === 'wellbeing') { const d = M.ymd(now); db.energy[d] = Math.min(3, (db.energy[d] || 0) + 1); msg = '记下了，精力 +1'; }
  });
  proposals.splice(i, 1); if (!proposals.length) quickText = '';
  if (msg) toast(msg);
  render();
}

/* ---------- 办事处 ---------- */
function vOffice() {
  return `<div class="desks">${[['intel', '情报站'], ['school', '学校']].map(([v, n]) => `<button data-desk="${v}" aria-pressed="${(ui.desk || 'intel') === v}">${ico(v === 'intel' ? 'inbox' : 'school')}${n}</button>`).join('')}</div>${(ui.desk || 'intel') === 'school' ? vSchool() : vIntel()}`;
}
function vIntel() {
  const db = store.get(), z = ui.zone || 'inbox';
  const counts = Object.fromEntries(M.ZONES.map(k => [k, M.zoneList(db, FEED.items, k).length]));
  const head = `<div class="zones">${M.ZONES.map(k => `<button data-zone="${k}" aria-pressed="${z === k}"><span class="obj" title="${M.ZONE_NAME[k]}">${ico(ZONE_ICON[k])}</span><b>${M.ZONE_LABEL[k]}</b><span class="num">${counts[k]}</span></button>`).join('')}</div>`;
  const status = feedInfo.source === 'none' ? '<p class="hint">还没读到情报（没网或仓库暂时打不开）。</p>' : feedInfo.source === 'cache' ? `<p class="hint">离线，显示上次读到的（${new Date(feedInfo.at).toLocaleString('zh-CN')}）</p>` : '';
  if (z === 'inbox') {
    const stack = M.inboxStack(db, FEED.items);
    if (!stack.length) return head + status + '<div class="glass empty">信箱空了。</div>';
    return head + status + `<div class="stack" id="stack">${stack.slice(0, 3).reverse().map((f, k, a) => card(f, a.length - 1 - k)).join('')}</div>
    <p class="hint" style="text-align:center">点开看全文 · 长按放上办公桌 · 往下拉往后排 · 往左滑归档　（还有 ${stack.length} 张）</p>
    <div class="btns" style="justify-content:center"><button class="btn sm" data-ia="desk">放办公桌</button><button class="btn sm" data-ia="defer">往后排</button><button class="btn sm" data-ia="drop">归档</button></div>`;
  }
  const list = M.zoneList(db, FEED.items, z);
  if (!list.length) return head + status + '<div class="glass empty">这里还没有东西。</div>';
  if (z === 'done') {
    const groups = {}; for (const f of list) { const o = M.intelState(db, f.id, f).outcome || 'finished'; (groups[o] = groups[o] || []).push(f); }
    return head + Object.entries(groups).map(([o, fs]) => `<div class="glass"><h2>${esc(M.OUTCOMES[o] || o)} · ${fs.length}</h2>${fs.map(lrow).join('')}</div>`).join('');
  }
  return head + `<div class="glass">${list.map(lrow).join('')}</div>`;
}
function card(f, depth) {
  const st = M.intelState(store.get(), f.id, f), n = f.deadline ? M.daysUntil(f.deadline) : null;
  const v = viewPop && viewPop.id === f.id && depth === 0 ? (f.views || []).find(x => x.src === viewPop.src) : null;
  return `<article class="card ${depth ? 'under' + depth : 'front'} ${st.deferred ? 'deferred' : ''}" data-card="${esc(f.id)}" ${depth ? 'aria-hidden="true"' : 'tabindex="0"'}>
    <div class="body"><span class="tag">${esc(f.kind || '')}</span>${dueTag(n)}${st.deferred ? '<span class="tag">往后排过</span>' : ''}
    <h3>${esc(f.title)}</h3><div class="meta">${esc([f.org, f.loc].filter(Boolean).join(' · '))}</div>
    <div class="why">${esc((f.views && f.views[0] && f.views[0].why) || f.why || '')}</div></div>
    ${v ? `<div class="view-pop"><b>${SRC_NAME[v.src]} 的看法</b>（当天早上写的）<div>${esc(v.why)}</div><div class="btns"><button class="btn sm" data-dig="${esc(f.id)}" data-src="${v.src}">深挖：带着这条去问 ${SRC_NAME[v.src]}</button></div></div>` : ''}
    ${srcBadges(f, depth === 0)}<div class="gesture"></div></article>`;
}
function lrow(f) {
  const st = M.intelState(store.get(), f.id, f), n = f.deadline ? M.daysUntil(f.deadline) : null;
  return `<button class="lrow" data-intel="${esc(f.id)}"><span class="t">${esc(f.title)}<small>${esc(f.kind || '')}${st.step ? ' · ' + esc(M.DESK_STEPS[st.step]) : ''}${f.org ? ' · ' + esc(f.org) : ''}</small></span>${st.zone === 'done' ? '' : dueTag(n)}${srcBadges(f)}</button>`;
}

function intelSheet(id) {
  const f = feedItem(id); if (!f) return;
  const db = store.get(), st = M.intelState(db, f.id, f), opp = M.isOpportunity(f), z = st.zone;
  const acts = [];
  if (z === 'inbox' || z === 'watch') acts.push(['desk', '放办公桌']);
  if (z === 'desk' && opp) for (const [k, n] of Object.entries(M.DESK_STEPS)) if (k !== st.step) acts.push(['step:' + k, n]);
  if (z !== 'watch' && z !== 'done') acts.push(['watch', opp ? '移到关注' : '收藏到关注']);
  if (z !== 'done') { if (opp) acts.push(['done:applied', '申请了 → 归档']); acts.push(['done:' + (opp ? 'finished' : 'read'), opp ? '办完了 → 归档' : '读完了 → 归档'], ['done:drop', '不要了 → 归档']); }
  if (z !== 'inbox') acts.push(['inbox', '退回信箱']);
  openSheet(`<span class="tag">${esc(f.kind || '')}</span><span class="tag">${esc(M.ZONE_LABEL[z])}</span>${st.outcome ? `<span class="tag">${esc(M.OUTCOMES[st.outcome])}</span>` : ''}
    <h3>${esc(f.title)}</h3>
    <dl class="kv">${[['机构', f.org], ['地点', f.loc], ['待遇', f.pay], ['截止', f.deadline], ['发现于', f.found]].filter(x => x[1]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${(f.views || []).map(v => `<div class="viewbox ${v.src}"><b>${SRC_NAME[v.src]}：</b>${esc(v.why)}</div>`).join('')}
    <div class="btns">${safeUrl(f.link) ? `<a class="btn" href="${esc(f.link)}" target="_blank" rel="noopener">打开原页</a>` : ''}${(f.srcs || []).map(s => `<button class="btn" data-dig="${esc(f.id)}" data-src="${s}">深挖：问 ${SRC_NAME[s]}</button>`).join('')}</div>
    <div class="btns">${acts.map(([a, n]) => `<button class="btn ${a.startsWith('done:applied') || a === 'desk' ? 'pri' : ''}" data-move="${esc(f.id)}" data-v="${a}">${n}</button>`).join('')}</div>
    <div id="readEnd" style="height:1px"></div>`, () => watchRead(f.id));
}
// 读到底就算一次有效活动（不按停留时长）
let readObs = null;
function watchRead(id) {
  readObs?.disconnect();
  const end = $('#readEnd'); if (!end || !('IntersectionObserver' in window)) return;
  readObs = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting)) return;
    readObs.disconnect();
    // 「读过」不是一次要撤销的改动，不进撤销栈
    store.actQuiet(db => { if ((db.intel[id] || {}).read) return false; M.markIntelRead(db, id); });
  }, { root: $('#sheet'), threshold: 1 });
  setTimeout(() => readObs && readObs.observe(end), 600);
}

function moveIntel(id, v) {
  const f = feedItem(id); if (!f) return;
  const [kind, arg] = v.split(':');
  const label = kind === 'step' ? M.DESK_STEPS[arg] : kind === 'done' ? M.OUTCOMES[arg] : kind === 'defer' ? '往后排' : '移到' + M.ZONE_LABEL[kind];
  store.act(label, db => {
    if (kind === 'step') { M.moveIntel(db, f, 'desk', { step: arg }); }
    else if (kind === 'done') M.moveIntel(db, f, 'done', { outcome: arg });
    else if (kind === 'defer') M.deferIntel(db, f.id);
    else M.moveIntel(db, f, kind, kind === 'desk' ? { step: (M.intelState(db, f.id, f).step) || 'todo' } : {});
  });
  remerge(cachedFeeds());
  viewPop = null;
  toast(label + (kind === 'defer' ? '' : ' ✓') + '　可点右上撤销');
}

function digUrl(f, src) {
  const q = `关于这条情报，帮我深挖一下：\n${f.title}\n${[f.org, f.loc, f.deadline && '截止 ' + f.deadline].filter(Boolean).join(' · ')}\n${f.link || ''}\n你当时的看法：${((f.views || []).find(v => v.src === src) || {}).why || ''}\n我想知道：`;
  return { q, url: src === 'claude' ? 'https://claude.ai/new?q=' + encodeURIComponent(q) : 'https://chatgpt.com/?q=' + encodeURIComponent(q) };
}
async function dig(id, src) {
  const f = feedItem(id); if (!f) return;
  const { q, url } = digUrl(f, src);
  // 【限制】最后一下要她自己按发送。安卓上优先用系统分享（v3 推荐，需实测），没有就开带预填的链接
  if (navigator.share && /Android/i.test(navigator.userAgent)) { try { await navigator.share({ text: q }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  window.open(url, '_blank', 'noopener');
}

/* 一叠卡的手势：长按 → 办公桌；下拉 → 往后排；左滑 → 归档（不要了） */
function bindStack() {
  const top = V.querySelector('.card.front'); if (!top) return;
  let sx = 0, sy = 0, dx = 0, dy = 0, down = false, moved = false, lp = null, pid = null;
  const g = top.querySelector('.gesture');
  const reset = () => { top.classList.remove('dragging'); top.style.transform = ''; g.style.opacity = 0; };
  top.addEventListener('pointerdown', e => {
    if (e.target.closest('button,a')) return;
    down = true; moved = false; sx = e.clientX; sy = e.clientY; dx = dy = 0; pid = e.pointerId;
    top.setPointerCapture(pid); top.classList.add('dragging');
    lp = setTimeout(() => { if (down && !moved) { down = false; reset(); navigator.vibrate?.(20); moveIntel(top.dataset.card, 'desk'); render(); } }, 550);
  });
  top.addEventListener('pointermove', e => {
    if (!down) return; dx = e.clientX - sx; dy = e.clientY - sy;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) { moved = true; clearTimeout(lp); }
    const left = dx < 0 && Math.abs(dx) > Math.abs(dy), downw = dy > 0 && dy > Math.abs(dx);
    top.style.transform = left ? `translateX(${dx}px) rotate(${dx / 30}deg)` : downw ? `translateY(${dy}px)` : '';
    g.textContent = left ? '归档' : downw ? '往后排' : ''; g.style.background = left ? 'rgba(194,96,62,.75)' : 'rgba(31,42,68,.6)';
    g.style.opacity = Math.min(1, Math.max(Math.abs(dx), dy) / 110);
  });
  const end = () => {
    if (!down) return; down = false; clearTimeout(lp);
    const id = top.dataset.card;
    if (!moved) { reset(); intelSheet(id); return; }
    if (dx < -100 && Math.abs(dx) > Math.abs(dy)) { moveIntel(id, 'done:drop'); render(); return; }
    if (dy > 100 && dy > Math.abs(dx)) { moveIntel(id, 'defer'); render(); return; }
    reset();
  };
  top.addEventListener('pointerup', end);
  top.addEventListener('pointercancel', () => { down = false; clearTimeout(lp); reset(); });
  top.addEventListener('keydown', e => { const id = top.dataset.card; if (e.key === 'Enter') intelSheet(id); if (e.key === 'ArrowLeft') { moveIntel(id, 'done:drop'); render(); } if (e.key === 'ArrowDown') { moveIntel(id, 'defer'); render(); } });
}

/* ---------- 学校（第二批的地基：课程容器 + 考试只存一份） ---------- */
const OBJECTS = ['地形图', 'biface', '陶片', '书本', '其他'];
function vSchool() {
  const db = store.get(), cs = db.courses.filter(c => c.status !== 'sealed');
  return `<div class="glass"><div class="row"><h2 class="grow" style="margin:0">我的课</h2><button class="btn sm" data-open="addCourse">+ 新课程</button></div>
  ${cs.length ? cs.map(c => { const ex = M.courseExam(db, c.id); return `<button class="lrow" data-course="${esc(c.id)}"><span class="placeholder" style="width:44px;height:44px">${esc(c.object)}</span><span class="t">${esc(c.name)}<small>${ex ? '考试 ' + esc(md(ex.date)) + (ex.time ? ' ' + esc(ex.time) : '') : '还没有考试时间'} · ${db.notes.filter(n => n.courseId === c.id).length} 样资料</small></span>${ex ? dueTag(M.daysUntil(ex.date)) : ''}</button>`; }).join('') : '<div class="empty">还没有课。学校工位的桌面物件等 GPT 出图后做，这里先把数据存起来。</div>'}</div>`;
}
function courseSheet(id) {
  const db = store.get(), c = db.courses.find(x => x.id === id); if (!c) return;
  const ex = M.courseExam(db, c.id), evs = db.events.filter(e => e.courseId === c.id && e !== ex && !e.done);
  openSheet(`<h3>${esc(c.name)}</h3><p class="hint">主题物件：${esc(c.object)}（占位）</p>
  <div class="glass"><h2>日历 · 考试</h2><form id="examF" class="row" data-course="${esc(c.id)}"><input type="date" id="examD" value="${esc(ex ? ex.date : '')}" aria-label="考试日期"><input type="time" id="examT" value="${esc(ex && ex.time || '')}" aria-label="时间" style="max-width:8em"><button class="btn pri">存</button></form>
  <p class="hint">这里和今日页的倒计时是同一条记录，改一处两边都变。</p>${evs.map(e => `<div class="task"><span class="t">${esc(e.title)}<small>${esc(M.EVENT_TYPES[e.type])} · ${esc(md(e.date))}</small></span></div>`).join('')}</div>
  <div class="glass"><h2>桌面上的东西</h2>${Object.entries(M.SLOTS).filter(([k]) => k !== 'calendar').map(([k, n]) => { const ns = db.notes.filter(x => x.courseId === c.id && x.slot === k); return `<div class="task"><span class="t"><b>${n}</b> · ${ns.length}${ns.length ? `<small>${ns.slice(-3).map(x => esc(x.title)).join(' / ')}</small>` : ''}</span></div>`; }).join('')}
  <form id="noteF" class="form" data-course="${esc(c.id)}" style="margin-top:8px"><select id="noteS">${Object.entries(M.SLOTS).filter(([k]) => k !== 'calendar').map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><input id="noteT" placeholder="标题，比如：教授邮箱 / 第 3 讲讲义" required><input id="noteU" placeholder="链接（可选，https://…）"><button class="btn">放上桌面</button></form>
  <p class="hint">文件第一版只存标题和链接（v3 推荐）。</p></div>
  <div class="btns"><button class="btn" data-seal="${esc(c.id)}">结课，整体搬进记忆</button></div>`);
}

/* ---------- 钱包 ---------- */
function vWallet() {
  const db = store.get(), L = db.ledger, P = M.periods(), mt = M.monthly(L), mx = Math.max(1, ...mt.flatMap(x => [x.in, x.out]));
  const cats = M.byCategory(L, P[1][1], P[1][2]), cmax = Math.max(1, ...cats.map(c => c[1]));
  const list = [...L].sort((a, b) => b.d.localeCompare(a.d) || String(b.id).localeCompare(String(a.id))).slice(0, 60);
  return `<div class="stats">${P.map(([n, a, b]) => { const s = M.sumRange(L, a, b); return `<div class="stat"><span>${n}结余</span><div class="n num ${s.net < 0 ? 'neg' : ''}">${eur(s.net)}</div><span style="font-weight:500">+${eur(s.in)} / −${eur(s.out)}</span></div>`; }).join('')}</div>
  <div class="glass" style="margin-top:12px"><div class="row"><h2 class="grow" style="margin:0">近六个月</h2><button class="btn pri sm" data-open="addLedger">记一笔</button></div>
    <div class="bars">${mt.map(x => `<div class="b"><span>${x.m.slice(5)}月</span><div><i style="width:${x.in / mx * 100}%;background:var(--ok)"></i><i style="width:${x.out / mx * 100}%;background:var(--warn)"></i></div></div>`).join('')}</div><p class="hint"><span class="pos">■ 收入</span>　<span class="neg">■ 支出</span>　也可以在今日页直接说「午饭 12 欧」</p></div>
  <div class="glass"><h2>本月花在哪</h2>${cats.length ? `<div class="bars">${cats.map(([c, a]) => `<div class="b" style="grid-template-columns:4em 1fr 4.5em"><span>${esc(c)}</span><div><i style="width:${a / cmax * 100}%;background:var(--accent)"></i></div><span>${eur(a)}</span></div>`).join('')}</div>` : '<div class="empty">本月还没有支出。</div>'}</div>
  <div class="glass"><div class="row"><h2 class="grow" style="margin:0">存钱目标</h2><button class="btn sm" data-open="addGoal">+ 目标</button></div>${db.goals.length ? db.goals.map(g => { const p = M.goalProgress(L, g); return `<div class="ent"><span class="t">${esc(g.title)}<small>从 ${esc(md(g.from))} 起结余 ${eur(p.saved)} / ${eur(g.target)}</small><div class="meter"><i style="width:${p.pct}%"></i></div></span><b class="num">${p.pct}%</b><button class="x" data-delgoal="${esc(g.id)}" aria-label="删除目标">×</button></div>`; }).join('') : '<div class="empty">还没有目标。按「从哪天起的结余」算进度。</div>'}</div>
  <div class="glass"><h2>最近记录</h2>${list.length ? list.map(e => `<div class="ent"><span class="t">${esc(e.c)}${e.n ? ' · ' + esc(e.n) : ''}<small>${esc(md(e.d))}</small></span><b class="${e.t === 'in' ? 'pos' : ''}">${e.t === 'in' ? '+' : '−'}${eur(e.a)}</b><button class="x" data-delled="${esc(e.id)}" aria-label="删除">×</button></div>`).join('') : '<div class="empty">记下第一笔。</div>'}</div>`;
}
function ledgerSheet(t = 'out') {
  const cats = t === 'in' ? M.IN_CATS : M.OUT_CATS;
  openSheet(`<h3>记一笔</h3><form id="ledF" class="form" data-t="${t}"><div class="chips">${[['out', '支出'], ['in', '收入']].map(([v, n]) => `<button type="button" data-lt="${v}" aria-pressed="${t === v}">${n}</button>`).join('')}</div>
  <input id="lAmt" type="number" inputmode="decimal" step="0.01" min="0" placeholder="金额 €" required><div class="chips" id="lCats">${cats.map((c, i) => `<button type="button" data-lc="${esc(c)}" aria-pressed="${i === 0}">${esc(c)}</button>`).join('')}</div>
  <input id="lNote" placeholder="备注（可选）" maxlength="60"><input id="lDate" type="date" value="${today()}"><button class="btn pri">记下</button></form>`);
}

/* ---------- 成长 / 生涯 / 记忆（第二、三批，这里先放地基） ---------- */
function vGrowth() {
  const db = store.get(), P = M.periods(), wk = db.activity.filter(a => a.day >= P[0][1]);
  const by = {}; for (const a of wk) by[a.type] = (by[a.type] || 0) + 1;
  const days = new Set(db.activity.map(a => a.day)).size;
  return `<div class="glass"><h2>本周的有效操作 · ${wk.length}</h2>${Object.keys(by).length ? Object.entries(by).map(([k, n]) => `<div class="task"><span class="t">${esc(M.ACTIVITY_NAME[k] || k)}</span><b>${n}</b></div>`).join('') : '<div class="empty">这周还没有。读完一条情报、勾掉一件事、记一笔账，都会记在这里。</div>'}
  <p class="hint">按做了什么来记，不按在 App 里待了多久（v3 推荐，你还没拍板）。一共有 ${days} 天有记录。</p></div>
  <div class="glass placeholder" style="min-height:140px">语言 · 技能 · 资质 · 实践经历<br>第二批做（v4 的修炼数据到时候搬过来）</div>`;
}
function vCareer() {
  return `<div class="glass placeholder" style="min-height:160px">生涯 · 11 条路线、成功率、星图<br>第三批做</div><div class="glass"><p style="margin:0">现在要看成功率和地图，先用 v4：</p><div class="btns"><a class="btn" href="../index.html">打开 v4</a></div><p class="hint">成功率只放在这一页，不上今日页（v3）。</p></div>`;
}
function vMemory() {
  const db = store.get(), ms = [...db.memories].sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="glass"><h2>时间线</h2>${ms.length ? ms.map(m => { const c = m.type === 'course' ? db.courses.find(x => x.id === m.ref) : null; return `<button class="lrow" ${c ? `data-course="${esc(c.id)}"` : ''}><span class="placeholder" style="width:44px;height:44px">${esc(c ? c.object : '照片')}</span><span class="t">${esc(c ? c.name : m.title)}<small>${esc(m.date.slice(0, 7))} · ${m.type === 'course' ? '封存的课程（原样，还能打开）' : ''}</small></span></button>`; }).join('') : '<div class="empty">结课的课会整体搬到这里。照片第三批做。</div>'}</div>`;
}

/* ---------- 设置 ---------- */
function vSettings() {
  const c = store.syncCfg(), db = store.get();
  const st = !c ? '' : c.err === 'token' ? '令牌不能用了，请重新连接。' : c.err === 'repo' ? `找不到仓库 ${c.repo}。` : c.err === 'net' ? '上次没连上网络，有网时会自动补上。' : c.at ? '已同步 · ' + new Date(c.at).toLocaleString('zh-CN') : '连接中…';
  return `<div class="glass"><h2>天气背景</h2><select id="wxMode"><option value="auto">按我所在的位置</option><option value="still">按位置，但不要动效</option>${WEATHER_STATES.map(s => `<option value="${s.id}">固定：${esc(s.name)}</option>`).join('')}</select></div>
  <div class="glass"><h2>自动同步</h2>${c ? `<p class="hint" style="margin-top:0">${esc(c.repo)} · 文件 wsr5.json${c.borrowed ? '（借用 v4 里填过的令牌）' : ''}<br>${esc(st)}${c.dirty ? ' 有改动还没传上去。' : ''}</p><div class="btns"><button class="btn ok" id="syGo">现在同步</button><button class="btn" id="syOff">断开这台设备</button></div>`
    : `<p class="hint" style="margin-top:0">和 v4 用同一个私有仓库，新 App 写 wsr5.json，不碰 v4 的 wsr4.json。</p><form id="syF" class="form"><input id="syRepo" value="wenshen111/career-app-data" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="私有仓库"><input id="syTok" type="password" autocomplete="off" placeholder="粘贴令牌 github_pat_…" aria-label="令牌"><button class="btn pri">连接</button></form>`}<div id="syOut"></div></div>
  <div class="glass"><h2>备份</h2><div class="btns"><button class="btn" id="bkExport">导出备份</button><label class="btn">导入备份<input type="file" id="bkFile" accept="application/json,.json" hidden></label></div><div id="bkOut"></div><p class="hint">文件名 wsr5-backup-日期.json，不含令牌。现在本机有：${esc(M.summary(db))}</p></div>
  <div class="glass"><h2>联络器（小人）默认在不在</h2>${Object.entries({ today: '今日', growth: '成长', career: '生涯', office: '办事处', memory: '记忆', wallet: '钱包', park: '游园' }).map(([k, n]) => `<label class="qopt"><input type="checkbox" data-comp="${k}" ${db.prefs.companions[k] ? 'checked' : ''}> ${n}</label>`).join('')}<p class="hint">按 v3 推荐预设（办事处、游园在，其他不在）。小人本身等出图后做。</p></div>
  <div class="glass"><h2>v4 的数据</h2><p class="hint" style="margin-top:0">第一次打开时已经把 v4 的账、待办、情报状态搬过来了；v4 本身没改，还能用。</p><div class="btns"><button class="btn" id="v4Again">把 v4 里新记的账再补过来</button><a class="btn" href="../index.html">打开 v4</a></div></div>
  <p class="hint" style="text-align:center">新 App v5.0 · 功能底座 · 视觉是占位</p>`;
}

/* ---------- 渲染 ---------- */
function updateUndo() { const b = $('#undo'); b.disabled = !store.canUndo(); b.title = store.canUndo() ? '撤销：' + store.undoLabel() : ''; }
function render() {
  const t = ui.tab;
  document.body.dataset.tab = t;
  $('#title').textContent = TITLES[t] || ''; $('#subtitle').textContent = SUBTITLES[t] || '';
  $('#back').hidden = !(t === 'wallet' || t === 'settings');
  document.querySelectorAll('#tabs button').forEach(b => { if (b.dataset.tab === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const n = M.inboxStack(store.get(), FEED.items).length, c = $('#cnt'); c.hidden = !n; c.textContent = n;
  const keepFocus = document.activeElement && document.activeElement.id === 'quickIn';
  V.innerHTML = ({ today: vToday, growth: vGrowth, career: vCareer, office: vOffice, memory: vMemory, wallet: vWallet, settings: vSettings })[t]();
  if (t === 'office') bindStack();
  if (t === 'settings') { const s = $('#wxMode'); if (s) s.value = ui.weather || 'auto'; }
  if (t === 'today') drawWxLine(); else drawBubble();
  if (keepFocus) { const i = $('#quickIn'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }
  updateUndo();
}
let wxLine = '';
function drawWxLine() { const el = $('#wxline'); if (el) el.textContent = wxLine || '天气加载中…'; drawBubble(); }
// 右上角的天气气泡：只在今日页，跟着当前天气换图
function drawBubble() {
  const b = $('#wxBubble'), st = currentState();
  b.hidden = ui.tab !== 'today' || !st;
  if (!st) return;
  const src = bubbleUrl(st);
  if (b.dataset.state !== st) { b.dataset.state = st; b.querySelector('img').src = src; }
  b.setAttribute('aria-label', `现在是${stateName(st)}。点一下用我的位置更新`);
  b.title = wxLine || stateName(st);
}
addEventListener('wx-state', drawBubble);

let sheetOn = false;
function openSheet(html, after) { $('#sheetBody').innerHTML = html; $('#sheet').classList.add('on'); $('#scrim').classList.add('on'); $('#sheet').scrollTop = 0; sheetOn = true; if (after) requestAnimationFrame(after); }
function closeSheet() { $('#sheet').classList.remove('on'); $('#scrim').classList.remove('on'); sheetOn = false; readObs?.disconnect(); render(); }

/* ---------- 事件 ---------- */
let taps = [];
function onClick(e) {
  const t = e.target;
  const go = t.closest('[data-go]'); if (go) { ui.tab = go.dataset.go; saveUi(); closeIfSheet(); render(); scrollTo({ top: 0 }); return; }
  if (t.closest('#wxline')) { wxLine = '定位中…'; drawWxLine(); setWeatherMode(ui.weather || 'auto', { ask: true }).then(l => { wxLine = l; drawWxLine(); }); return; }
  if (t.closest('#avatar')) { // 连点三下 = 今天状态好（v3 推荐：点的是她自己的形象，不是小人）
    const now = Date.now(); taps = taps.filter(x => now - x < 1200); taps.push(now);
    if (taps.length >= 3) { taps = []; let lv = 0; store.act('精力', db => { const d = today(); db.energy[d] = lv = Math.min(3, (db.energy[d] || 0) + 1); }); toast(`收到，今天状态好（精力 ${lv}/3）`); render(); }
    else if (taps.length === 1) setTimeout(() => { if (taps.length === 1) { taps = []; toast(`今天的精力 ${store.get().energy[today()] || 0}/3。连点三下 = 状态好`); } }, 1250);
    return;
  }
  const tk = t.closest('[data-task]'); if (tk) { let on; store.act('勾选', db => { on = M.toggleTask(db, tk.dataset.task); }); if (on) toast('勾掉了'); render(); return; }
  const dt = t.closest('[data-deltask]'); if (dt) { store.act('删除待办', db => { db.tasks = db.tasks.filter(x => x.id !== dt.dataset.deltask); }); toast('删了。点右上撤销能找回'); render(); return; }
  const sg = t.closest('[data-sugg]'); if (sg) {
    const td = FEED.todos.find(x => x.id === sg.dataset.sugg);
    store.act(sg.dataset.v === 'accepted' ? '加入建议待办' : '不要建议待办', db => { db.feedTodos[sg.dataset.sugg] = sg.dataset.v; if (sg.dataset.v === 'accepted' && td) db.tasks.push({ id: M.uid('t'), title: td.t, due: td.due || null, time: null, done: false, daily: false, from: (td.srcs || [])[0], feedTodo: td.id, created: Date.now() }); });
    render(); return;
  }
  const cd = t.closest('[data-cd]'); if (cd) { const [k, id] = cd.dataset.cd.split(':'); if (k === 'intel') intelSheet(id); else { const ev = store.get().events.find(x => x.id === id); if (ev && ev.courseId) courseSheet(ev.courseId); else toast(ev ? `${ev.title} · ${ev.date}` : ''); } return; }
  // 确认卡
  const qo = t.closest('[data-qok]'); if (qo) { applyProposal(+qo.dataset.qok); return; }
  const qn = t.closest('[data-qno]'); if (qn) { proposals.splice(+qn.dataset.qno, 1); if (!proposals.length) quickText = ''; render(); return; }
  const qw = t.closest('[data-qnew]'); if (qw) { const p = proposals[+qw.dataset.qnew]; proposals[+qw.dataset.qnew] = { type: 'task', title: p.query || quickText, due: null, time: null, doneNow: true }; render(); return; }
  const qt = t.closest('[data-qt]'); if (qt) { const e = proposals[+qt.dataset.qt].entry; e.t = qt.dataset.v; e.c = e.t === 'in' ? M.IN_CATS[0] : M.OUT_CATS[0]; render(); return; }
  const qc = t.closest('[data-qc]'); if (qc) { proposals[+qc.dataset.qc].entry.c = qc.dataset.v; render(); return; }
  // 办事处
  const dk = t.closest('[data-desk]'); if (dk) { ui.desk = dk.dataset.desk; saveUi(); render(); return; }
  const zn = t.closest('[data-zone]'); if (zn) { ui.zone = zn.dataset.zone; saveUi(); viewPop = null; render(); return; }
  const vw = t.closest('[data-view]'); if (vw) { viewPop = viewPop && viewPop.id === vw.dataset.view && viewPop.src === vw.dataset.src ? null : { id: vw.dataset.view, src: vw.dataset.src }; render(); return; }
  const dg = t.closest('[data-dig]'); if (dg) { dig(dg.dataset.dig, dg.dataset.src); return; }
  const ia = t.closest('[data-ia]'); if (ia) { const top = V.querySelector('.card.front'); if (top) { moveIntel(top.dataset.card, ia.dataset.ia === 'drop' ? 'done:drop' : ia.dataset.ia); render(); } return; }
  const il = t.closest('[data-intel]'); if (il) { intelSheet(il.dataset.intel); return; }
  const mv = t.closest('[data-move]'); if (mv) { moveIntel(mv.dataset.move, mv.dataset.v); closeSheet(); return; }
  const co = t.closest('[data-course]'); if (co && !co.matches('form')) { courseSheet(co.dataset.course); return; }
  const se = t.closest('[data-seal]'); if (se) {
    if (!se.dataset.armed) { se.dataset.armed = 1; se.textContent = '再点一次：结课封存'; return; }
    store.act('结课封存', db => { const c = db.courses.find(x => x.id === se.dataset.seal); if (!c) return false; c.status = 'sealed'; c.sealedAt = today(); db.memories.push({ id: M.uid('m'), date: today(), type: 'course', ref: c.id, title: c.name }); });
    toast('搬进记忆了'); closeSheet(); return;
  }
  // 钱包
  const op = t.closest('[data-open]'); if (op) { ({ addLedger: () => ledgerSheet(), addTask: taskSheet, addCourse: addCourseSheet, addGoal: goalSheet })[op.dataset.open]?.(); return; }
  const lt = t.closest('[data-lt]'); if (lt) { const a = $('#lAmt').value, n = $('#lNote').value, d = $('#lDate').value; ledgerSheet(lt.dataset.lt); $('#lAmt').value = a; $('#lNote').value = n; $('#lDate').value = d; return; }
  const lc = t.closest('[data-lc]'); if (lc) { lc.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === lc)); return; }
  const dl = t.closest('[data-delled]'); if (dl) { store.act('删一笔账', db => { db.ledger = db.ledger.filter(x => x.id !== dl.dataset.delled); }); toast('删了。点右上撤销能找回'); render(); return; }
  const dgl = t.closest('[data-delgoal]'); if (dgl) { store.act('删目标', db => { db.goals = db.goals.filter(x => x.id !== dgl.dataset.delgoal); }); render(); return; }
  // 设置
  if (t.closest('#syGo')) { store.syncNow(); toast('同步中…'); return; }
  const off = t.closest('#syOff'); if (off) { if (!off.dataset.armed) { off.dataset.armed = 1; off.textContent = '再点一次断开'; return; } store.disconnect(); setSyncDot(); render(); toast('这台设备不再同步，数据还在本机'); return; }
  if (t.closest('#syUseRemote') || t.closest('#syUseLocal')) { const r = !!t.closest('#syUseRemote'); store.resolveFirst(pendingSync, r).then(() => { pendingSync = null; render(); toast(r ? '用了云端的' : '用了本机的'); }); return; }
  if (t.closest('#bkExport')) { exportBackup(); return; }
  const bg = t.closest('#bkGo'); if (bg) { if (!bg.dataset.armed) { bg.dataset.armed = 1; bg.textContent = '再点一次，覆盖本机'; return; } store.replaceAll(incoming); incoming = null; remerge(cachedFeeds()); render(); toast('导入好了'); return; }
  if (t.closest('#v4Again')) { let n = 0; store.act('补 v4 的账', db => { n = M.mergeV4Ledger(db, M.fromV4({ ledger: JSON.parse(localStorage.getItem('wsr4-ledger') || 'null') })); if (!n) return false; }); toast(n ? `补了 ${n} 笔` : '没有新的'); render(); return; }
}
const closeIfSheet = () => { if (sheetOn) { $('#sheet').classList.remove('on'); $('#scrim').classList.remove('on'); sheetOn = false; } };

function taskSheet() { openSheet(`<h3>加一件事</h3><form id="taskF" class="form"><input id="tT" placeholder="比如：查邮件" required><input id="tD" type="date" aria-label="截止日（可选）"><label class="qopt"><input type="checkbox" id="tDaily"> 每天都做（日常）</label><button class="btn pri">加上</button></form>`); }
function addCourseSheet() { openSheet(`<h3>新课程</h3><form id="courseF" class="form"><input id="cN" placeholder="课名，比如：景观考古" required><select id="cO">${OBJECTS.map(o => `<option>${o}</option>`).join('')}</select><p class="hint">物件代表课程主题，图等 GPT 出。</p><button class="btn pri">加上</button></form>`); }
function goalSheet() { openSheet(`<h3>存钱目标</h3><form id="goalF" class="form"><input id="gT" placeholder="比如：夏天田野的路费" required><input id="gA" type="number" min="1" step="1" placeholder="目标金额 €" required><label class="hint">从哪天开始算 <input id="gF" type="date" value="${today()}"></label><button class="btn pri">加上</button></form>`); }

function onSubmit(e) {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'quickF') {
    const v = $('#quickIn').value.trim(); if (!v) return;
    quickText = v; proposals = propose(v, quickCtx());
    render(); return;
  }
  if (f.id === 'ledF') {
    const a = parseFloat($('#lAmt').value); if (!(a > 0)) { toast('先填金额'); return; }
    const c = (f.querySelector('[data-lc][aria-pressed=true]') || {}).dataset?.lc;
    store.act('记账', db => { M.addLedger(db, { t: f.dataset.t, a, c, n: $('#lNote').value.trim(), d: $('#lDate').value || today() }); });
    toast('记好了'); closeSheet(); return;
  }
  if (f.id === 'taskF') { store.act('新待办', db => { db.tasks.push({ id: M.uid('t'), title: $('#tT').value.trim(), due: $('#tD').value || null, time: null, done: false, daily: $('#tDaily').checked, created: Date.now() }); }); toast('加好了'); closeSheet(); return; }
  if (f.id === 'courseF') { store.act('新课程', db => { db.courses.push({ id: M.uid('c'), name: $('#cN').value.trim(), object: $('#cO').value, status: 'active', created: Date.now() }); }); closeSheet(); return; }
  if (f.id === 'goalF') { store.act('新目标', db => { db.goals.push({ id: M.uid('g'), title: $('#gT').value.trim(), target: +$('#gA').value, from: $('#gF').value || today() }); }); closeSheet(); return; }
  if (f.id === 'examF') { const d = $('#examD').value; if (!d) { toast('先选日期'); return; } store.act('考试时间', db => { M.setCourseExam(db, f.dataset.course, d, $('#examT').value || null); M.logActivity(db, 'event.add', f.dataset.course); }); toast('存好了，今日倒计时也跟着变'); courseSheet(f.dataset.course); return; }
  if (f.id === 'noteF') {
    const url = $('#noteU').value.trim();
    store.act('放上桌面', db => { db.notes.push({ id: M.uid('n'), courseId: f.dataset.course, slot: $('#noteS').value, title: $('#noteT').value.trim(), url: safeUrl(url) || '', created: Date.now() }); M.logActivity(db, 'course.note', f.dataset.course); });
    courseSheet(f.dataset.course); return;
  }
  if (f.id === 'syF') {
    const out = $('#syOut'); out.innerHTML = '<p class="hint">连接中…</p>';
    store.connect($('#syRepo').value, $('#syTok').value).then(r => {
      if (r.error) { out.innerHTML = `<p class="hint">${esc(r.error)}</p>`; return; }
      if (r.choose) { pendingSync = r; out.innerHTML = `<div class="qcard"><b>两边都有数据，用哪一份？</b><p class="hint">本机：${esc(M.summary(store.get()))}<br>云端：${esc(M.summary(M.normalize(r.remote.data)))}<br>另一份会留在本机 wsr5-sync-conflict。</p><div class="btns"><button class="btn pri" id="syUseRemote">用云端的</button><button class="btn" id="syUseLocal">用本机的</button></div></div>`; return; }
      render(); toast('自动同步连上了');
    });
  }
}
let incoming = null, pendingSync = null;
function exportBackup() {
  const d = new Date(), name = `wsr5-backup-${d.getFullYear()}${M.pad(d.getMonth() + 1)}${M.pad(d.getDate())}.json`;
  const blob = new Blob([JSON.stringify(store.exportBackup(), null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function onChangeEv(e) {
  const t = e.target;
  if (t.id === 'bkFile' && t.files[0]) {
    t.files[0].text().then(txt => {
      const r = store.parseBackup(txt), out = $('#bkOut');
      if (r.error) { out.innerHTML = `<p class="hint">${esc(r.error)}</p>`; incoming = null; return; }
      incoming = r.data;
      out.innerHTML = `<div class="qcard">现在：${esc(M.summary(store.get()))}<br>→ 备份里：${esc(M.summary(r.data))}<div class="btns"><button class="btn pri" id="bkGo">用备份覆盖本机</button></div></div>`;
    });
  }
  if (t.id === 'wxMode') { ui.weather = t.value; saveUi(); setWeatherMode(ui.weather).then(l => { wxLine = l; drawWxLine(); }); }
  if (t.dataset.comp) { store.act('联络器默认', db => { db.prefs.companions[t.dataset.comp] = t.checked; }); }
  if (t.dataset.qsel) { proposals[+t.dataset.qsel].sel = +t.value; render(); }
  if (t.dataset.qcourse) { proposals[+t.dataset.qcourse].courseId = t.value || null; }
  if (t.dataset.qdaily) { proposals[+t.dataset.qdaily].daily = t.checked; }
}
function onInput(e) { if (e.target.id === 'quickIn') quickText = e.target.value; }

V.addEventListener('click', onClick);
$('#sheet').addEventListener('click', onClick);
V.addEventListener('submit', onSubmit); $('#sheet').addEventListener('submit', onSubmit);
V.addEventListener('change', onChangeEv); $('#sheet').addEventListener('change', onChangeEv);
V.addEventListener('input', onInput);
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; ui.tab = b.dataset.tab; saveUi(); render(); scrollTo({ top: 0 }); });
$('#wxBubble').addEventListener('click', () => { wxLine = '定位中…'; drawWxLine(); setWeatherMode(ui.weather || 'auto', { ask: true }).then(l => { wxLine = l; drawWxLine(); }); });
$('#back').addEventListener('click', () => { ui.tab = 'today'; saveUi(); render(); });
$('#undo').addEventListener('click', () => { const l = store.undo(); if (l) { remerge(cachedFeeds()); toast('撤销了：' + l); viewPop = null; if (sheetOn) closeSheet(); else render(); } });
$('#scrim').addEventListener('click', closeSheet);
addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOn) closeSheet(); });

function setSyncDot(state) { const s = $('#sync'), c = store.syncCfg(); s.className = 'sync' + (c ? (c.err && c.err !== 'net' ? ' err' : state === 'ok' || c.at ? ' on' : '') : ''); s.title = c ? '同步到 ' + c.repo : '本机'; }
store.onSync((state, msg) => { setSyncDot(state); if (state === 'conflict') toast(msg); if (state === 'error' && msg !== 'net') toast(msg === 'token' ? '同步令牌不能用了，去设置里重新填' : '找不到同步仓库，去设置里看看'); if (ui.tab === 'settings' && !sheetOn) render(); });
store.onChange(why => { if (why === 'sync') { remerge(cachedFeeds()); if (!sheetOn) render(); } });

// 启动
remerge(cachedFeeds());
render();
setSyncDot();
store.startSync();
refreshFeed();
initWeather(document.getElementById('sky'), ui.weather || 'auto').then(l => { wxLine = l; drawWxLine(); });
if (store.isFirstRun()) setTimeout(() => toast('第一次打开：已把 v4 的账和待办搬过来（v4 没动）'), 600);

// 给测试用的小把手（不影响使用）
window.__v5 = { store, M, propose, refreshFeed, render };
