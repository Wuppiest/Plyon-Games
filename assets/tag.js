// Spiel des Tages: Stand vom Server (server/src/daily.js), Ereignis plyon:tag, sobald sich etwas ändert. Die Liste dazu zeigt scores.js.
import { LOCAL, call, me, read, write } from './api.js';

const cached = read('plyon.tag');
let state = cached?.until > Date.now() && cached.areas && cached.gid === me()?.gid ? cached : null, timer = 0, running = null;
const changed = () => { write('plyon.tag', state); dispatchEvent(new Event('plyon:tag')); };
const live = () => state && state.until > Date.now() ? state : null;

export const daily = area => live()?.areas[area] ?? null; // { id, mode, count, top, me, last }
export const entryOf = g => Object.values(live()?.areas ?? {}).find(d => d.id === g.id) ?? null;
export function rest() { // "Noch 5 Std. 12 Min."
  const m = Math.ceil(((state?.until ?? 0) - Date.now()) / 60_000), h = Math.floor(m / 60);
  return m <= 0 ? '' : `Noch ${h ? `${h} Std. ` : ''}${h && !(m % 60) ? '' : `${m % 60} Min.`}`.trim();
}
export function loadDaily() {
  if (LOCAL || !me()) return Promise.resolve();
  return running ??= call('GET', 'daily').then(d => {
    state = { day: d.day, until: Date.now() + d.left, gid: me()?.gid, areas: d.areas };
    clearTimeout(timer); timer = setTimeout(loadDaily, Math.min(d.left + 1500, 2 ** 31 - 1)); changed();
  }, e => console.warn(e.message)).finally(() => { running = null; });
}
const put = (g, d) => { const old = entryOf(g); if (old) { Object.assign(old, d); changed(); } return d; };
export async function enter(g, score) {
  const d = entryOf(g); if (!d) return null;
  try { return put(g, await call('POST', 'daily', { id: g.id, mode: d.mode, day: state.day, score })); }
  catch (e) { if (e.status !== 409) throw e; loadDaily(); return null; } // seit Mitternacht gilt ein anderes Spiel
}
export const quit = async g => put(g, await call('DELETE', 'daily?id=' + encodeURIComponent(g.id)));
// Der Timer steht, während das Gerät schläft
document.addEventListener('visibilitychange', () => { if (!document.hidden && state && !live()) loadDaily(); });
addEventListener('plyon:konto', () => { if (me() && state?.gid !== me().gid) loadDaily(); });
