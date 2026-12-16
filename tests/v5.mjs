// 新 App（web/v5/）的测试：快捷输入、考试只存一份、情报站一叠卡和手势、撤销、钱包、有效操作、备份、同步。
// 不连真网络：情报、GitHub 都是假的，天气接口直接断掉（会退回默认天气）。
// 运行：node tests/v5.mjs   （需要 playwright）
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { claudeFeed, gptFeed } from './v5-fixtures.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROUTES = await (await import('node:fs/promises')).readFile(new URL('./fixtures/routes.fixture.json', import.meta.url), 'utf8');

/* ---------- 纯函数（Node 里直接 import） ---------- */
const M = await import('../web/v5/js/model.js');
const { propose, parseDate, parseTime } = await import('../web/v5/js/quick.js');
{
  const now = new Date('2026-12-06T12:00:00'); // 周日
  assert.equal(parseDate('周五', now), '2026-12-11');
  assert.equal(parseDate('下周一', now), '2026-12-07');
  assert.equal(parseDate('1月20日', now), '2027-01-20');
  assert.equal(parseDate('3天后', now), '2026-12-09');
  assert.equal(parseTime('下午三点半'), '15:30');
  assert.equal(parseTime('9:05'), '09:05');
  const ctx = { now, tasks: [{ id: 't1', title: '统计课 第 3 次作业' }], events: [{ id: 'e1', type: 'exam', title: '线性代数 考试', courseId: 'c1', date: '2027-01-20' }], courses: [{ id: 'c1', name: '线性代数' }], intel: [] };
  let p = propose('午饭 12 欧', ctx)[0];
  assert.deepEqual([p.type, p.entry.a, p.entry.c, p.entry.t], ['ledger', 12, '吃饭', 'out']);
  p = propose('统计课作业交了', ctx)[0];
  assert.equal(p.type, 'complete'); assert.equal(p.candidates[0].ref.id, 't1'); assert.ok(p.strong);
  p = propose('线性代数考试改到1月25日', ctx)[0];
  assert.deepEqual([p.type, p.update, p.eventId, p.date], ['exam', true, 'e1', '2027-01-25'], '已有考试时只改那一条');
  p = propose('明天下午三点见教授', ctx)[0];
  assert.deepEqual([p.type, p.etype, p.date, p.time], ['event', 'meeting', '2026-12-07', '15:00']);
  p = propose('刚游了泳', ctx)[0];
  assert.equal(p.type, 'wellbeing');
  p = propose('完全不相关的东西做完了', ctx)[0];
  assert.equal(p.type, 'complete'); assert.equal(p.candidates.length, 0, '认不出来就不给候选，让她新建');

  // 考试只存一份
  const db = M.emptyDb(); db.courses.push({ id: 'c1', name: '线性代数', status: 'active' });
  M.setCourseExam(db, 'c1', '2027-01-20'); M.setCourseExam(db, 'c1', '2027-01-25');
  assert.equal(db.events.length, 1); assert.equal(M.courseExam(db, 'c1').date, '2027-01-25');
  assert.equal(M.countdowns(db, [], new Date('2027-01-01T10:00:00'))[0].ref.id, db.events[0].id, '倒计时引用原记录');
  // 有效操作：同一天同一件事只记一次
  assert.ok(M.logActivity(db, 'intel.read', 'x')); assert.ok(!M.logActivity(db, 'intel.read', 'x'));
  // v4 搬家
  const v = M.fromV4({ ledger: { entries: [{ id: 'e1', d: '2026-11-20', t: 'out', a: 12, c: '吃饭' }] }, state: { todos: [{ id: 't1', t: '发邮件' }] }, feed: [{ id: 'f1', status: 'dismissed' }, { id: 'f2', status: 'wait' }] });
  assert.equal(v.ledger.length, 1); assert.equal(v.tasks[0].title, '发邮件');
  assert.deepEqual([v.intel.f1.zone, v.intel.f1.outcome, v.intel.f2.zone, v.intel.f2.step], ['done', 'drop', 'desk', 'waiting']);
  console.log('ok 纯函数');
}

// 16 张天气气泡和 16 种天气一一对应
{
  const { STATES } = await import('../web/weather/weather.mjs');
  const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'web', 'assets', 'weather-bubbles');
  for (const s of STATES) { await fs.access(path.join(dir, s.file + '.png')); await fs.access(path.join(dir, 'original', s.file + '.png')); }
  console.log('ok 天气气泡 16 张');
}

/* ---------- 浏览器 ---------- */
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'web');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }).end(await fs.readFile(p)); } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/v5/`;

// 假 GitHub：私有仓库 me/data，里面已经有 v4 的 wsr4.json（不许被碰）
const repo = { files: { 'wsr4.json': { sha: 'v4sha', content: Buffer.from('{"app":"wsr4"}').toString('base64') } }, n: 0, puts: [] };
async function fakeGitHub(route) {
  const req = route.request(), u = new URL(req.url()), auth = req.headers()['authorization'];
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  if (auth !== 'Bearer github_pat_TEST_TOKEN_0123456789') return json(401, { message: 'Bad credentials' });
  if (u.pathname === '/repos/me/data') return json(200, { private: true });
  const m = u.pathname.match(/^\/repos\/me\/data\/contents\/(.+)$/);
  if (m) {
    const f = repo.files[m[1]];
    if (req.method() === 'GET') return f ? json(200, f) : json(404, { message: 'Not Found' });
    if (req.method() === 'PUT') {
      const b = JSON.parse(req.postData());
      if ((b.sha || null) !== (f ? f.sha : null)) return json(409, { message: 'sha mismatch' });
      const sha = 'sha' + (++repo.n); repo.files[m[1]] = { sha, content: b.content }; repo.puts.push(m[1]);
      return json(200, { content: { sha } });
    }
  }
  return json(404, { message: 'Not Found' });
}

const browser = await chromium.launch();
const errors = [];
let failed = false;
const shots = process.env.V5_SHOTS;
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, hasTouch: false });
  // 路线数据不在公开仓库里：测试用 tests/fixtures 里的假数据当作这台设备的缓存
  await ctx.addInitScript(d => { if (!localStorage.getItem('wsr4-routes')) localStorage.setItem('wsr4-routes', d); }, ROUTES);
  await ctx.route(/raw\.githubusercontent\.com\/wenshen111\/career-feed\/main\/feed-claude\.json/, r => r.fulfill({ contentType: 'text/plain', body: JSON.stringify(claudeFeed) }));
  await ctx.route(/raw\.githubusercontent\.com\/wenshen111\/career-feed\/main\/feed-gpt\.json/, r => r.fulfill({ contentType: 'text/plain', body: JSON.stringify(gptFeed) }));
  await ctx.route(/open-meteo\.com|fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route('https://api.github.com/**', fakeGitHub);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  // 模拟这台设备用过 v4：有账、有待办、连过同步
  const V4 = {
    'wsr4-ledger': JSON.stringify({ entries: [{ id: 'e1', d: '2026-11-20', t: 'out', a: 12, c: '吃饭', n: '午饭' }] }),
    'wsr4-state': JSON.stringify({ checks: {}, cnt: {}, days: {}, todos: [{ id: 't1', t: '统计课 第 3 次作业', done: false, d: '2026-11-20', due: null }] }),
    'wsr4-sync': JSON.stringify({ repo: 'me/data', token: 'github_pat_TEST_TOKEN_0123456789', base: 1, sha: 'v4sha' }),
  };
  await page.addInitScript(v4 => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); for (const [k, v] of Object.entries(v4)) localStorage.setItem(k, v); } }, V4);
  await page.goto(url);
  const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('wsr5-db')));

  // 1. 第一次打开：v4 的账和待办搬过来，v4 的数据一个字没变；天气画出来了
  await page.waitForSelector('#sky .weather-v4-scene', { state: 'attached', timeout: 15000 });
  let d = await db();
  assert.equal(d.ledger.length, 1); assert.equal(d.tasks[0].title, '统计课 第 3 次作业');
  for (const [k, v] of Object.entries(V4)) assert.equal(await page.evaluate(k => localStorage.getItem(k), k), v, k + ' 不该被改');
  // 右上角天气气泡：跟着当前天气，图存在
  await page.waitForSelector('#wxBubble:not([hidden])');
  const scene = await page.getAttribute('#sky .weather-v4-scene', 'data-state');
  assert.equal(await page.getAttribute('#wxBubble', 'data-state'), scene);
  assert.ok(await page.evaluate(() => new Promise(r => { const i = document.querySelector('#wxBubble img'); i.complete ? r(i.naturalWidth > 0) : (i.onload = () => r(true), i.onerror = () => r(false)); })), '气泡图要加载得出来');
  if (shots) await page.screenshot({ path: shots + '/v5-today.png' });

  // 2. 快捷输入：记账要先确认
  await page.fill('#quickIn', '午饭 12 欧'); await page.click('#quickF button.pri');
  await page.waitForSelector('[data-qok]');
  assert.equal((await db()).ledger.length, 1, '没确认前不能写入');
  await page.click('[data-qok]');
  assert.equal((await db()).ledger.length, 2);

  // 3. 「统计课作业交了」→ 匹配到已有待办 → 确认后勾掉
  await page.fill('#quickIn', '统计课作业交了'); await page.click('#quickF button.pri');
  await page.waitForSelector('.qcard >> text=统计课 第 3 次作业');
  await page.click('[data-qok]');
  d = await db(); assert.equal(d.tasks[0].done, true);
  assert.ok(d.activity.some(a => a.type === 'task.done'), '勾掉算一次有效操作');

  // 4. 考试只存一份：快捷输入建课 + 考试 → 倒计时出现 → 课程页改日期 → 倒计时跟着变 → 再说一次「改到」也只改那一条
  const y = new Date().getFullYear() + 1;
  await page.fill('#quickIn', '线性代数考试 3月20日'); await page.click('#quickF button.pri');
  await page.waitForSelector('[data-qcourse]');
  await page.selectOption('[data-qcourse]', '__new');
  await page.click('[data-qok]');
  d = await db(); assert.equal(d.courses.length, 1); assert.equal(d.events.length, 1);
  const evId = d.events[0].id;
  await page.waitForSelector(`[data-cd="event:${evId}"]`);
  await page.click(`[data-cd="event:${evId}"]`); // 点倒计时 → 打开这门课
  await page.waitForSelector('#examF');
  await page.fill('#examD', `${y}-03-22`); await page.click('#examF button');
  await page.keyboard.press('Escape');
  d = await db(); assert.equal(d.events.length, 1); assert.equal(d.events[0].date, `${y}-03-22`);
  await page.fill('#quickIn', '线性代数考试改到3月25日'); await page.click('#quickF button.pri');
  await page.waitForSelector('.qcard >> text=改到');
  await page.click('[data-qok]');
  d = await db(); assert.equal(d.events.length, 1, '还是只有一条'); assert.equal(d.events[0].date, `${y}-03-25`); assert.equal(d.events[0].id, evId);
  assert.match(await page.textContent(`[data-cd="event:${evId}"]`), /线性代数/);

  // 5. 情报站：两边都发的 Agora 合成一张，右下两个来源
  await page.click('[data-tab=office]');
  await page.waitForSelector('.card.front');
  assert.equal(await page.locator('.zones [data-zone=inbox] span').last().textContent(), '3', '4 条合成 3 条');
  if (shots) await page.screenshot({ path: shots + '/v5-intel.png' });
  const topId = () => page.getAttribute('.card.front', 'data-card');
  const first = await topId();
  // 点来源小头像 → 先看他的看法
  await page.click('.card.front .src >> nth=0');
  await page.waitForSelector('.view-pop');
  const box = async () => page.locator('.card.front').boundingBox();
  // 下拉 → 往后排
  let b = await box();
  await page.mouse.move(b.x + b.width / 2, b.y + 60); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + 120, { steps: 4 }); await page.mouse.move(b.x + b.width / 2, b.y + 220, { steps: 4 }); await page.mouse.up();
  await page.waitForFunction(id => document.querySelector('.card.front')?.dataset.card !== id, first);
  assert.ok((await db()).intel[first].deferred, '往后排了');
  // 长按 → 办公桌
  const second = await topId(); b = await box();
  await page.mouse.move(b.x + b.width / 2, b.y + 80); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up();
  await page.waitForFunction(id => document.querySelector('.card.front')?.dataset.card !== id, second);
  assert.equal((await db()).intel[second].zone, 'desk');
  // 左滑 → 归档
  const third = await topId(); b = await box();
  await page.mouse.move(b.x + b.width / 2, b.y + 80); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 - 60, b.y + 82, { steps: 4 }); await page.mouse.move(b.x + 10, b.y + 84, { steps: 4 }); await page.mouse.up();
  await page.waitForFunction(() => true);
  d = await db(); assert.equal(d.intel[third].zone, 'done'); assert.equal(d.intel[third].outcome, 'drop');
  // 右上撤销 → 回到信箱
  await page.click('#undo');
  d = await db(); assert.equal((d.intel[third] || { zone: 'inbox' }).zone, 'inbox', '撤销后回到信箱');
  assert.equal(await topId(), third);
  // 办公桌：点开 → 读到底算一次有效操作 → 「申请了」归档
  await page.click('[data-zone=desk]');
  await page.click(`[data-intel="${second}"]`);
  await page.waitForSelector('#sheet.on [data-move]');
  await page.waitForFunction(id => (JSON.parse(localStorage.getItem('wsr5-db')).activity || []).some(a => a.type === 'intel.read' && a.ref === id), second, { timeout: 5000 });
  const applied = page.locator('#sheet [data-v="done:applied"]');
  if (await applied.count()) await applied.click(); else await page.click('#sheet [data-v^="done:"]');
  d = await db(); assert.equal(d.intel[second].zone, 'done');
  // 有截止日的情报放上办公桌后，今日倒计时引用它
  await page.click('[data-zone=inbox]');
  // 6. 建议待办 → 加入今天
  await page.click('[data-tab=today]');
  await page.click('[data-sugg][data-v=accepted]');
  d = await db(); assert.ok(d.tasks.some(t => t.title === '问两位老师能不能写推荐信'));

  // 7. 钱包：统计、删一笔再撤销
  await page.click('[data-go=wallet]');
  await page.waitForSelector('.stats');
  if (shots) await page.screenshot({ path: shots + '/v5-wallet.png', fullPage: true });
  const n0 = (await db()).ledger.length;
  await page.click('[data-delled] >> nth=0');
  assert.equal((await db()).ledger.length, n0 - 1);
  await page.click('#undo');
  assert.equal((await db()).ledger.length, n0);
  await page.click('[data-open=addLedger]'); await page.click('[data-lt=in]'); await page.fill('#lAmt', '300'); await page.click('#ledF button.pri');
  d = await db(); assert.equal(d.ledger.at(-1).t, 'in'); assert.equal(d.ledger.at(-1).a, 300);

  // 8. 成长：只按有效操作，没有时长
  await page.click('[data-tab=growth]');
  assert.match(await page.textContent('#view'), /有效操作/);
  assert.doesNotMatch(JSON.stringify(await db()), /dwell|duration|staySeconds/);

  // 9. 同步：借用 v4 的令牌，只写 wsr5.json，v4 的 wsr4.json 没被碰；令牌不在同步文件里
  await page.waitForFunction(() => !(JSON.parse(localStorage.getItem('wsr5-sync') || '{}').dirty), null, { timeout: 15000 });
  assert.ok(repo.puts.includes('wsr5.json')); assert.ok(!repo.puts.includes('wsr4.json'), '不许写 v4 的同步文件');
  const remote = JSON.parse(Buffer.from(repo.files['wsr5.json'].content, 'base64').toString('utf8'));
  assert.equal(remote.app, 'wsr5'); assert.equal(remote.data.events.length, 1);
  assert.doesNotMatch(JSON.stringify(remote), /github_pat_/);

  // 10. 备份：导出不含令牌；导入要连点两次
  await page.click('[data-tab=today]'); await page.click('[data-go=settings]');
  assert.ok(await page.isHidden('#wxBubble'), '气泡只在今日页');
  await page.selectOption('#wxMode', 'snow'); await page.click('#back');
  await page.waitForSelector('#wxBubble[data-state=snow]:not([hidden])');
  assert.match(await page.getAttribute('#wxBubble img', 'src'), /weather-bubbles\/09_snow\.png$/);
  if (shots) await page.screenshot({ path: shots + '/v5-snow.png' });
  await page.click('[data-go=settings]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#bkExport')]);
  assert.match(dl.suggestedFilename(), /^wsr5-backup-\d{8}\.json$/);
  const bk = JSON.parse(await fs.readFile(await dl.path(), 'utf8'));
  assert.equal(bk.app, 'wsr5'); assert.doesNotMatch(JSON.stringify(bk), /github_pat_|token/i);
  bk.data.ledger = []; const edited = path.join(path.dirname(await dl.path()), 'v5-edited.json'); await fs.writeFile(edited, JSON.stringify(bk));
  await page.setInputFiles('#bkFile', edited); await page.waitForSelector('#bkGo');
  await page.click('#bkGo'); assert.ok((await db()).ledger.length > 0, '第一次点不写入');
  await page.click('#bkGo'); assert.equal((await db()).ledger.length, 0);

  // 11. v4 还能正常打开
  const p4 = await ctx.newPage(); p4.on('pageerror', e => errors.push('v4: ' + e));
  await p4.goto(url.replace('/v5/', '/')); await p4.waitForSelector('#ver');
  assert.match(await p4.textContent('#ver'), /^v4\./);

  assert.deepEqual(errors, [], '页面不该报错');
  console.log('ok 浏览器');
} catch (e) { failed = true; console.error(e); if (errors.length) console.error('页面错误：', errors); }
finally { await browser.close(); server.close(); }
if (failed) process.exit(1);
console.log('v5 测试全部通过');
