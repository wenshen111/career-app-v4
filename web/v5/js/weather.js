// 天气背景：直接用现有的两个模块，不改它们。
//   ../../weather/weather.mjs        定位 + Open-Meteo → 16 种状态（缓存键 wsr4-weather，和 demo 共用）
//   ../../assets/weather/engine.mjs  GPT 重做的分层动效
// 模式：'auto' 按位置；'still' 按位置但不动；或者某个状态 id（手动固定）。
import { STATES, stateName, resolveWeather, cachedWeather, defaultState } from '../../weather/weather.mjs';
import { applyWeather } from '../../assets/weather/engine.mjs';

export const WEATHER_STATES = STATES;
let sky = null, handle = null;

let current = null;
export const currentState = () => current;
// 右上角天气气泡：web/assets/weather-bubbles/（GPT 的 16 张，统一裁边缩到 512px；原图在 original/）
export const bubbleUrl = id => { const s = STATES.find(x => x.id === id) || STATES[0]; return `../assets/weather-bubbles/${s.file}.png`; };
export { stateName };
function show(state, still) {
  current = state;
  dispatchEvent(new CustomEvent('wx-state', { detail: state }));
  try { handle = applyWeather(sky, state, { motion: still ? 'off' : 'auto' }); handle.ready?.catch(() => {}); } catch (e) { console.warn('天气画不出来', e); }
}
const line = (state, d, src) => `${stateName(state)}${d && d.temp != null ? ' · ' + Math.round(d.temp) + '°C' : ''}${src ? ' · ' + src : ''}`;

export async function setWeatherMode(mode = 'auto', { ask = false } = {}) {
  if (!sky) return '';
  if (STATES.some(s => s.id === mode)) { show(mode, false); return line(mode, null, '手动固定'); }
  const still = mode === 'still';
  const c = cachedWeather();
  const first = c && c.state ? ((c.state === 'sunny' || c.state === 'night') ? defaultState() : c.state) : defaultState();
  show(first, still);
  let granted = false;
  try { granted = (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted'; } catch (e) {}
  // 没授权过定位就先不弹窗：用上次结果或默认，设置页里选「按位置」时才去问
  if (!granted && !ask && !localStorage.getItem('wsr5-wx-asked')) return line(first, c, c ? '上次结果' : '默认 · 点这里用我的位置');
  try { localStorage.setItem('wsr5-wx-asked', '1'); } catch (e) {}
  const r = await resolveWeather();
  if (r.state !== first) show(r.state, still);
  return line(r.state, r.data, r.source === 'live' ? '实时' : r.reason);
}

export function initWeather(el, mode) { sky = el; return setWeatherMode(mode); }
