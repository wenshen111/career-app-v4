// 本机存储 + 撤销 + 私有仓库同步。
//
// - 新 App 的数据整份存在 localStorage 的 wsr5-db 里。v4 的 wsr4-* 一个字都不改，v4 照常能用。
// - 同步沿用 v4.2 的做法和同一个私有仓库，但写另一个文件 wsr5.json，不会碰 v4 的 wsr4.json。
//   这台设备在 v4 里连过同步的话，直接借用那份仓库名和令牌（只读 wsr4-sync，不改）。
// - 令牌只在本机（wsr5-sync / wsr4-sync），不进备份、不进同步文件。
// - 规则和 v4.2 一样：谁后改谁算数，输的那份留在本机 wsr5-sync-conflict。

import { emptyDb, normalize, clone, fromV4, hasData, isValidDb } from './model.js';

const K = { db: 'wsr5-db', sync: 'wsr5-sync', conflict: 'wsr5-sync-conflict', ui: 'wsr5-ui' };
const read = k => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

const listeners = new Set();
const undoStack = [];
let db = null, firstRun = false;

export function load() {
  const saved = read(K.db);
  if (isValidDb(saved)) db = normalize(saved);
  else {
    // 第一次打开：把 v4 的账、待办、情报状态搬过来（只读 v4，不改它）
    db = fromV4({ state: read('wsr4-state'), ledger: read('wsr4-ledger'), feed: read('wsr4-feed') });
    firstRun = true;
    write(K.db, db);
  }
  return db;
}
export const get = () => db;
export const isFirstRun = () => firstRun;
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = why => listeners.forEach(fn => { try { fn(why); } catch (e) { console.error(e); } });

// 所有改动都走这里：先存一份撤销点，再改，再存，再通知同步
export function act(label, fn) {
  const before = clone(db);
  const r = fn(db);
  if (r === false) return r;
  undoStack.push({ label, before });
  if (undoStack.length > 30) undoStack.shift();
  persist();
  emit('act');
  return r;
}
// 不进撤销栈的小改动（比如「读过」标记）
export function actQuiet(fn) { const r = fn(db); if (r === false) return r; persist(); return r; }
export const canUndo = () => undoStack.length > 0;
export const undoLabel = () => (undoStack[undoStack.length - 1] || {}).label || '';
export function undo() {
  const u = undoStack.pop(); if (!u) return null;
  db = u.before; persist(); emit('undo');
  return u.label;
}
function persist() { db.updated = Date.now(); write(K.db, db); syncDirty(); }

export function replaceAll(next, why = 'import') { db = normalize(clone(next)); undoStack.length = 0; write(K.db, db); emit(why); }
export const uiPrefs = () => Object.assign({ tab: 'today', zone: 'inbox', weather: 'auto' }, read(K.ui) || {});
export const saveUi = p => write(K.ui, p);

/* ---------- 备份 ---------- */
export function exportBackup() {
  return { app: 'wsr5', version: 'v5.0', exported: new Date().toISOString(), data: clone(db) };
}
export function parseBackup(text) {
  let j = null; try { j = JSON.parse(text); } catch (e) { return { error: '这不是一个 JSON 文件。' }; }
  if (!j || j.app !== 'wsr5') return { error: j && j.app === 'wsr4' ? '这是 v4 的备份。请在 v4 里导入它，新 App 会在第一次打开时自动读 v4 的数据。' : '这不是新 App 的备份文件。' };
  if (!isValidDb(j.data)) return { error: '备份文件里的数据不完整。' };
  return { data: normalize(j.data) };
}

/* ---------- 同步 ---------- */
const GH = 'https://api.github.com', FILE = 'wsr5.json';
export function syncCfg() {
  const c = read(K.sync);
  if (c && c.token) return c;
  if (c && c.off) return null;
  const v4 = read('wsr4-sync'); // 借用 v4 的仓库和令牌；第一次借用时不当作本机有改动，云端有就用云端的
  if (v4 && v4.token && v4.repo) { const n = { repo: v4.repo, token: v4.token, borrowed: true, base: 0, dirty: !firstRun && hasData(db), local: Date.now() }; write(K.sync, n); return n; }
  return null;
}
const syncPut = c => write(K.sync, c);
const b64enc = s => { const u = new TextEncoder().encode(s); let b = ''; for (let i = 0; i < u.length; i += 0x8000) b += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(b); };
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
const hdr = t => ({ Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json' });

async function ghFile(c) {
  const r = await fetch(`${GH}/repos/${c.repo}/contents/${FILE}`, { headers: hdr(c.token), cache: 'no-store' });
  if (r.status === 404) return { missing: true };
  if (!r.ok) throw Object.assign(new Error('gh ' + r.status), { status: r.status });
  const j = await r.json(); let body = null; try { body = JSON.parse(b64dec(j.content || '')); } catch (e) {}
  return { sha: j.sha, body: body && body.app === 'wsr5' && isValidDb(body.data) ? body : null };
}
async function ghPush(c, sha) {
  const updated = Math.max(Date.now(), (c.base || 0) + 1);
  const body = { app: 'wsr5', version: 'v5.0', updated, data: db };
  const r = await fetch(`${GH}/repos/${c.repo}/contents/${FILE}`, { method: 'PUT', headers: { ...hdr(c.token), 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ message: `sync v5 ${new Date(updated).toISOString()}`, content: b64enc(JSON.stringify(body)) }, sha ? { sha } : {})) });
  if (!r.ok) throw Object.assign(new Error('gh ' + r.status), { status: r.status });
  Object.assign(c, { sha: (await r.json()).content.sha, base: updated, dirty: false, err: null, at: Date.now() }); syncPut(c);
}

let syncT = null, busy = false, ready = false, early = false;
const syncListeners = new Set();
export const onSync = fn => syncListeners.add(fn);
const syncEmit = (state, msg) => syncListeners.forEach(fn => fn(state, msg));

function syncDirty() {
  const c = syncCfg(); if (!c) return;
  if (!ready) { early = true; return; }
  if (!c.dirty) c.dirty = true; c.local = Date.now();
  syncPut(c); clearTimeout(syncT); syncT = setTimeout(() => syncNow(), 2500);
}

export async function syncNow(force) {
  const c = syncCfg(); if (!c || busy) return;
  busy = true; clearTimeout(syncT);
  try {
    const rf = await ghFile(c), ru = rf.body ? +rf.body.updated || 0 : 0;
    if (rf.missing || !ru) await ghPush(c, rf.sha);
    else if (ru <= (c.base || 0)) { if (c.dirty || force === 'push') await ghPush(c, rf.sha); else { c.at = Date.now(); c.err = null; syncPut(c); } }
    else if (!c.dirty) { db = normalize(rf.body.data); write(K.db, db); Object.assign(c, { sha: rf.sha, base: ru, err: null, at: Date.now() }); syncPut(c); emit('sync'); }
    else {
      const mine = (c.local || 0) > ru;
      write(K.conflict, { saved: Date.now(), kept: mine ? 'local' : 'remote', data: mine ? rf.body.data : db });
      if (mine) { c.base = ru; await ghPush(c, rf.sha); }
      else { db = normalize(rf.body.data); write(K.db, db); Object.assign(c, { sha: rf.sha, base: ru, dirty: false, err: null, at: Date.now() }); syncPut(c); emit('sync'); }
      syncEmit('conflict', mine ? '两台设备都改过，留了这台的' : '两台设备都改过，用了较新的那份');
    }
    syncEmit('ok');
  } catch (e) {
    const cc = syncCfg() || c; cc.err = e.status === 401 || e.status === 403 ? 'token' : e.status === 404 ? 'repo' : 'net'; syncPut(cc);
    syncEmit('error', cc.err);
  } finally {
    busy = false;
    if (!ready) { ready = true; if (early) { early = false; syncDirty(); } }
  }
}

export async function connect(repo, token) {
  repo = String(repo).trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$|\/$/g, ''); token = String(token).trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || token.length < 20) return { error: '仓库写成「用户名/仓库名」，令牌整段粘贴进来。' };
  try {
    const rr = await fetch(`${GH}/repos/${repo}`, { headers: hdr(token) });
    if (rr.status === 401) return { error: '令牌不对或已过期。' };
    if (!rr.ok) return { error: `找不到 ${repo}，或令牌没有它的权限。` };
    if (!(await rr.json()).private) return { error: `${repo} 是公开仓库。数据要放私有仓库，请先在 GitHub 把它改成 Private。` };
    const c = { repo, token, base: 0 };
    const rf = await ghFile(c);
    if (rf.body && hasData(rf.body.data) && hasData(db)) return { choose: true, remote: rf.body, c, rf };
    syncPut(Object.assign(c, { dirty: !rf.body || !hasData(rf.body.data), local: Date.now() }));
    ready = true; await syncNow(); return { ok: true };
  } catch (e) { return { error: '没连上 GitHub，检查一下网络再试。' }; }
}
export async function resolveFirst(p, useRemote) {
  write(K.conflict, { saved: Date.now(), kept: useRemote ? 'remote' : 'local', data: useRemote ? db : p.remote.data });
  if (useRemote) { db = normalize(p.remote.data); write(K.db, db); syncPut(Object.assign(p.c, { sha: p.rf.sha, base: +p.remote.updated, dirty: false, at: Date.now() })); emit('sync'); }
  else syncPut(Object.assign(p.c, { base: +p.remote.updated, dirty: true, local: Date.now() }));
  ready = true; await syncNow(useRemote ? undefined : 'push');
}
export function disconnect() { write(K.sync, { off: true }); }

export function startSync() {
  if (syncCfg()) setTimeout(() => syncNow(), 300); else ready = true;
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' || (syncCfg() || {}).dirty) syncNow(); });
}

export { emptyDb };
