// Sterne und Kommentare: über den Plyon-Server, ohne Adresse in config.js nur in diesem Browser.
// Antwort immer: { stars, average, count, comments: [{ id, name, text, at, mine }], more }
import { API } from './config.js';

export const LOCAL = !API;
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

/* Nur im Browser */
const KEY = 'plyon.reviews';
const all = () => { const v = read(KEY); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
const shape = r => ({ stars: 0, average: 0, count: 0, more: false, ...r, comments: (r?.comments ?? []).map(c => ({ name: '', ...c, mine: true })) });
function change(game, fn) {
  const data = all(), r = { stars: 0, comments: [], ...data[game] };
  fn(r); data[game] = r;
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { throw new Error('Das konnte dein Browser nicht speichern. Im privaten Modus geht das oft nicht.'); }
  return shape(r);
}
const newId = () => [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join('');

/* Server: Ein zufälliger Schlüssel im Browser macht die eigenen Sterne und Kommentare wieder auffindbar */
let key = null;
function token() {
  key ??= read('plyon.key');
  if (!/^[0-9a-f]{40}$/.test(key)) { key = newId(); try { localStorage.setItem('plyon.key', JSON.stringify(key)); } catch { /* gilt dann bis zum Neuladen */ } }
  return key;
}
async function call(method, path, body) {
  // Beim reinen Ansehen wird kein Schlüssel angelegt
  const auth = method === 'GET' && !key && !read('plyon.key') ? {} : { authorization: 'Bearer ' + token() };
  let res, data;
  try {
    res = await fetch(`${API}/api/${path}`, { method, headers: { ...auth, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout?.(10000) });
    data = await res.json();
  } catch { throw new Error('Bewertungen sind gerade nicht erreichbar. Versuch es später noch mal.'); }
  if (!res.ok) throw new Error(data.error || 'Das hat nicht geklappt.');
  return data;
}

export const getName = () => { const n = read('plyon.name'); return typeof n === 'string' ? n : ''; };
export async function getReview(game, before = 0) { return LOCAL ? shape(all()[game]) : call('GET', `game?id=${encodeURIComponent(game)}&before=${before}`); }
export async function setStars(game, stars) { return LOCAL ? change(game, r => { r.stars = stars; }) : call('PUT', 'rating', { id: game, stars }); }
export async function addComment(game, text, name) {
  if (LOCAL) return change(game, r => { r.comments = [{ id: newId(), text, at: Date.now() }, ...r.comments]; });
  const r = await call('POST', 'comments', { id: game, text, name });
  try { localStorage.setItem('plyon.name', JSON.stringify(name)); } catch { /* nur zum Vorausfüllen */ }
  return r;
}
export async function removeComment(game, id) { return LOCAL ? change(game, r => { r.comments = r.comments.filter(c => c.id !== id); }) : call('DELETE', `comments/${id}`); }
export async function reportComment(id) { return call('POST', `comments/${id}/report`, {}); }
