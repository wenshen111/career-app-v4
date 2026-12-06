// 情报来源：career-feed 仓库里 Claude 和 GPT 各写的一份，用那边的合并去重库合成一个列表。
// vendor/feed/ 是 wenshen111/career-feed 的 lib/merge.mjs + scripts/lib/dedupe.mjs 原样复制（见 vendor/feed/SOURCE.md）。
// 情报是公开内容，缓存在本机 wsr5-feedcache，不进同步、不进备份。

import { mergeFeeds } from '../vendor/feed/lib/merge.mjs';

export const FEED_URLS = {
  claude: 'https://raw.githubusercontent.com/wenshen111/career-feed/main/feed-claude.json',
  gpt: 'https://raw.githubusercontent.com/wenshen111/career-feed/main/feed-gpt.json',
};
const CACHE = 'wsr5-feedcache';

async function getJson(url, ms = 8000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { signal: ac.signal, cache: 'no-cache' }); if (!r.ok) throw new Error('http ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}

export function cachedFeeds() { try { return JSON.parse(localStorage.getItem(CACHE)) || null; } catch (e) { return null; } }

// 返回 {claude, gpt, at, source:'live'|'cache'|'none'}
export async function loadFeeds() {
  const [c, g] = await Promise.allSettled([getJson(FEED_URLS.claude), getJson(FEED_URLS.gpt)]);
  const old = cachedFeeds() || {};
  const claude = c.status === 'fulfilled' ? c.value : old.claude || null;
  const gpt = g.status === 'fulfilled' ? g.value : old.gpt || null;
  const live = c.status === 'fulfilled' || g.status === 'fulfilled';
  const out = { claude, gpt, at: live ? Date.now() : old.at || null };
  if (live) try { localStorage.setItem(CACHE, JSON.stringify(out)); } catch (e) {}
  return { ...out, source: live ? 'live' : claude || gpt ? 'cache' : 'none' };
}

// 合并成 App 用的列表。archived（命中已处理指纹的）也放进 items，状态由本机 intel 决定
export function mergeForApp(feeds, processed = []) {
  if (!feeds || (!feeds.claude && !feeds.gpt)) return { items: [], todos: [] };
  const m = mergeFeeds(feeds.claude, feeds.gpt, processed);
  const items = [...m.items, ...m.archived.filter(x => x.type === 'item').map(({ type, ...x }) => ({ ...x, archivedByFp: true }))];
  const todos = [...m.todos, ...m.archived.filter(x => x.type === 'todo').map(({ type, ...x }) => x)];
  return { items, todos, notes: m.notes || [] };
}
