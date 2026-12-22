// Sterne und Kommentare: über den Plyon-Server, ohne Adresse in config.js nur in diesem Browser.
// Antwort immer: { stars, average, count, comments: [{ id, name, text, at, mine }], more }
import { LOCAL, call as ask, getName, newId, read, setName, write } from './api.js';

export { LOCAL, getName };
const call = (method, path, body) => ask(method, path, body, 'Bewertungen sind gerade nicht erreichbar. Versuch es später noch mal.');

/* Nur im Browser */
const KEY = 'plyon.reviews';
const all = () => { const v = read(KEY); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
const shape = r => ({ stars: 0, average: 0, count: 0, more: false, ...r, comments: (r?.comments ?? []).map(c => ({ name: '', ...c, mine: true })) });
function change(game, fn) {
  const data = all(), r = { stars: 0, comments: [], ...data[game] };
  fn(r); data[game] = r;
  if (!write(KEY, data)) throw new Error('Das konnte dein Browser nicht speichern. Im privaten Modus geht das oft nicht.');
  return shape(r);
}

/* Über den Server */
export async function getReview(game, before = 0) { return LOCAL ? shape(all()[game]) : call('GET', `game?id=${encodeURIComponent(game)}&before=${before}`); }
export async function setStars(game, stars) { return LOCAL ? change(game, r => { r.stars = stars; }) : call('PUT', 'rating', { id: game, stars }); }
export async function addComment(game, text, name) {
  if (LOCAL) return change(game, r => { r.comments = [{ id: newId(), text, at: Date.now() }, ...r.comments]; });
  const r = await call('POST', 'comments', { id: game, text, name });
  setName(name);
  return r;
}
export async function removeComment(game, id) { return LOCAL ? change(game, r => { r.comments = r.comments.filter(c => c.id !== id); }) : call('DELETE', `comments/${id}`); }
export async function reportComment(id) { return call('POST', `comments/${id}/report`, {}); }
