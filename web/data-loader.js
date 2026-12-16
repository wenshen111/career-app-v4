// 路线、项目、加成数字、地区备注这些是个人规划，不放在这个公开仓库里。
// 它们在私有仓库（默认 wenshen111/career-app-data）的 routes.json。这里用 GitHub 令牌去读：
//   1. 先用这台设备上缓存的那份（wsr4-routes）马上打开 App，后台再取新的，下次打开生效；
//   2. 没有缓存就先取，取到再打开；
//   3. 令牌优先用 v4.2 自动同步填过的（wsr4-sync），没有就在这里填一次（存在 wsr4-routes-access，不碰同步设置）。
// 令牌只存在这台设备的浏览器里。
(function () {
  const CACHE = 'wsr4-routes', ACCESS = 'wsr4-routes-access', FILE = 'routes.json';
  const read = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const ok = d => d && Array.isArray(d.routes) && Array.isArray(d.items) && Array.isArray(d.regions);
  const access = () => { const s = read('wsr4-sync'); if (s && s.token && s.repo) return { repo: s.repo, token: s.token }; const a = read(ACCESS); return a && a.token && a.repo ? a : null; };
  const view = () => document.getElementById('view');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function fetchData(c) {
    const r = await fetch(`https://api.github.com/repos/${c.repo}/contents/${FILE}`, { headers: { Authorization: 'Bearer ' + c.token, Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' });
    if (r.status === 401 || r.status === 403) throw new Error('令牌不能用了（过期或没有这个仓库的权限）。');
    if (r.status === 404) throw new Error(`在 ${c.repo} 里找不到 ${FILE}，或者令牌没有这个仓库的权限。`);
    if (!r.ok) throw new Error('没连上 GitHub，检查一下网络再试。');
    const d = await r.json();
    if (!ok(d)) throw new Error(`${FILE} 的格式不对。`);
    return d;
  }
  let booted = false;
  function boot(d) {
    if (booted) return; booted = true;
    window.DATA = d;
    const s = document.createElement('script'); s.src = 'app.js'; document.body.append(s);
  }
  function form(msg) {
    const a = access() || {};
    view().innerHTML = `<div class="card" style="margin-top:16px"><h2>连接你的私有数据</h2>
      <p class="hint" style="margin-top:6px">路线和个人数据放在你的私有仓库里，这台设备第一次打开要填一次。用 v4.2 自动同步的同一个令牌就行（只给 career-app-data 读写权限的那个）。</p>
      <form id="rdF" style="display:grid;gap:8px;margin-top:10px"><input id="rdRepo" value="${esc(a.repo || 'wenshen111/career-app-data')}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="私有仓库（用户名/仓库名）"><input id="rdTok" type="password" autocomplete="off" placeholder="粘贴令牌 github_pat_…" aria-label="令牌"><button class="btn pri" style="justify-content:center">打开</button></form>
      <p class="hint" id="rdOut">${esc(msg || '令牌只存在这台设备上。')}</p></div>`;
    document.getElementById('rdF').addEventListener('submit', async e => {
      e.preventDefault();
      const c = { repo: document.getElementById('rdRepo').value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$|\/$/g, ''), token: document.getElementById('rdTok').value.trim() };
      const out = document.getElementById('rdOut');
      if (!/^[\w.-]+\/[\w.-]+$/.test(c.repo) || c.token.length < 20) { out.textContent = '仓库写成「用户名/仓库名」，令牌整段粘贴进来。'; return; }
      out.textContent = '读取中…';
      try {
        const rr = await fetch(`https://api.github.com/repos/${c.repo}`, { headers: { Authorization: 'Bearer ' + c.token, Accept: 'application/vnd.github+json' } });
        if (rr.ok && !(await rr.json()).private) { out.textContent = `${c.repo} 是公开仓库，个人数据不能放在那里。`; return; }
        const d = await fetchData(c);
        write(ACCESS, c); write(CACHE, d); view().innerHTML = ''; boot(d);
      } catch (err) { out.textContent = err.message; }
    });
  }

  const cached = read(CACHE), c = access();
  if (ok(cached)) {
    boot(cached);
    if (c) fetchData(c).then(d => write(CACHE, d)).catch(() => {}); // 后台更新，下次打开生效
  } else if (c) {
    view().innerHTML = '<p class="hint" style="text-align:center;margin-top:40px">正在从私有仓库读取路线…</p>';
    fetchData(c).then(d => { write(CACHE, d); view().innerHTML = ''; boot(d); }).catch(err => form(err.message));
  } else form();
})();
