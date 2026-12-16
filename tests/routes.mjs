// 路线数据从私有仓库读：没有缓存也没有令牌时显示填令牌的表；填了就从（假的）私有仓库取 routes.json 并打开 App。
// 公开仓库会被拒绝；令牌和数据只存在本机，不碰 v4.2 的同步设置。
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROUTES = await fs.readFile(new URL('./fixtures/routes.fixture.json', import.meta.url), 'utf8');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'web');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }).end(await fs.readFile(p)); } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const TOKEN = 'github_pat_TEST_TOKEN_0123456789';
let fetched = 0;
async function fakeGitHub(route) {
  const req = route.request(), u = new URL(req.url());
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  if (req.headers()['authorization'] !== 'Bearer ' + TOKEN) return json(401, { message: 'Bad credentials' });
  if (u.pathname === '/repos/me/data') return json(200, { private: true });
  if (u.pathname === '/repos/me/pub') return json(200, { private: false });
  if (u.pathname === '/repos/me/data/contents/routes.json') { fetched++; return json(200, ROUTES); }
  return json(404, { message: 'Not Found' });
}

// 公开的 web/ 里不能再有个人路线数据
await assert.rejects(fs.access(path.join(root, 'data.js')), 'web/data.js 不该在公开仓库里');
assert.ok(!('cities' in JSON.parse(await fs.readFile(path.join(root, 'map.json'), 'utf8'))), 'map.json 不该带城市坐标');

const appUp = page => page.waitForFunction(() => window.DATA && !document.getElementById('rdF') && document.getElementById('view').innerHTML.length > 200);
const browser = await chromium.launch();
const errors = [];
let failed = false;
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route('https://api.github.com/**', fakeGitHub);
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForSelector('#rdF');
  // 公开仓库：拒绝
  await page.fill('#rdRepo', 'me/pub'); await page.fill('#rdTok', TOKEN); await page.click('#rdF button');
  await page.waitForSelector('#rdOut >> text=公开仓库');
  // 私有仓库：取到数据，打开 App
  await page.fill('#rdRepo', 'me/data'); await page.click('#rdF button');
  await appUp(page);
  assert.equal(fetched, 1);
  const ls = k => page.evaluate(k => localStorage.getItem(k), k);
  assert.equal(JSON.parse(await ls('wsr4-routes')).routes.length, JSON.parse(ROUTES).routes.length);
  assert.equal(await ls('wsr4-sync'), null, '不碰同步设置');
  // 再打开：用缓存马上打开，后台再取一次
  await page.reload(); await appUp(page);
  await page.waitForFunction(() => true);
  await page.waitForTimeout(300);
  assert.equal(fetched, 2, '缓存打开后后台再取一次');
  assert.deepEqual(errors, []);
  console.log('routes ok');
} catch (e) { failed = true; console.error(e); if (errors.length) console.error(errors); }
finally { await browser.close(); server.close(); }
if (failed) process.exit(1);
