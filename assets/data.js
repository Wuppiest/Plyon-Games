// Was beide Bereiche wissen: die Spieleliste und was sich dieses Gerät merkt (Favoriten, zuletzt gespielt, Spielzeit, Einstellungen).
import { read, write } from './api.js';

const list = k => { const v = read('plyon.' + k); return Array.isArray(v) ? v : []; };
export const map = k => { const v = read('plyon.' + k); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };

export const data = { games: [], byId: new Map(), favs: list('favs'), recent: list('recent') };
export const areaOf = g => g.arcade ? 'arcade' : 'modern';
export const inArea = area => data.games.filter(g => areaOf(g) === area);

export function setGames(games) {
  data.games = games;
  data.byId = new Map(games.flatMap(g => [g.id, ...(g.also ?? [])].map(id => [id, g]))); // zusammengelegte Fassungen bleiben unter ihrer alten Adresse erreichbar
  data.favs = [...new Set(data.favs.map(i => data.byId.get(i)?.id ?? i))]; // Favoriten auf alte Fassungen mitnehmen
}

// Von einem anderen Gerät kam etwas Neues (staende.js). true: Favoriten oder "Weiterspielen" sehen jetzt anders aus
export function reload() {
  const was = JSON.stringify([data.favs, data.recent]);
  data.favs = list('favs'); data.recent = list('recent'); if (data.games.length) setGames(data.games);
  return JSON.stringify([data.favs, data.recent]) !== was;
}

/* Favoriten */
export const isFav = g => data.favs.includes(g.id);
export function toggleFav(g) {
  data.favs = isFav(g) ? data.favs.filter(i => i !== g.id) : [g.id, ...data.favs];
  write('plyon.favs', data.favs);
}

/* Zuletzt gespielt und Spielzeit: { id: [Sekunden, wann zuletzt] } */
export function played(g) {
  data.recent = [g.id, ...data.recent.filter(i => i !== g.id)].slice(0, 16);
  write('plyon.recent', data.recent);
  addTime(g, 0);
}
export function addTime(g, seconds) { const all = map('time'); write('plyon.time', { ...all, [g.id]: [Math.round((all[g.id]?.[0] ?? 0) + seconds), Date.now()] }); }
export const timeOf = g => map('time')[g.id] ?? null;
export function lastPlayed([, at]) {
  const day = t => new Date(t).setHours(0, 0, 0, 0), days = Math.round((day(Date.now()) - day(at)) / 864e5);
  return days < 1 ? 'Heute' : days === 1 ? 'Gestern' : days < 7 ? `Vor ${days} Tagen` : new Date(at).toLocaleDateString('de', { day: 'numeric', month: 'long' });
}
export function duration([s]) { const m = Math.round(s / 60), h = Math.floor(m / 60); return m < 1 ? 'Unter 1 Min.' : h ? `${h} Std.${m % 60 ? ` ${m % 60} Min.` : ''}` : `${m} Min.`; }

/* Einstellungen, wenn man alleine spielt, je Spiel: { id: { schluessel: wert } } */
export const options = {
  get(g) { const own = map('options')[g.id] ?? {}; return Object.fromEntries((g.options ?? []).map(o => [o.key, o.values.includes(own[o.key]) ? own[o.key] : o.std])); },
  set(g, key, v) { const all = map('options'); write('plyon.options', { ...all, [g.id]: { ...all[g.id], [key]: v } }); },
};

/* Suchen und Reihen */
export const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
export const matches = (g, q) => fold(`${g.title} ${g.category} ${g.studio ?? ''} ${g.online ? 'Multiplayer' : ''}`).includes(q);
// Neu: was in den letzten zwei Monaten dazukam. Der Grundstock vom ersten Tag zählt nicht.
export function fresh(games) {
  const first = data.games.reduce((a, g) => g.added < a ? g.added : a, '9'), since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  return games.filter(g => g.added > first && g.added >= since).sort((a, b) => b.added.localeCompare(a.added)).slice(0, 12);
}
// Beliebt: ab drei Bewertungen und vier Sternen. Wenige Stimmen zählen vorsichtiger, als kämen fünf mit drei Sternen dazu.
export const score = g => g.rated ? (g.rated[0] * g.rated[1] + 15) / (g.rated[1] + 5) : 0;
export const loved = games => games.filter(g => g.rated?.[1] >= 3 && g.rated[0] >= 4).sort((a, b) => score(b) - score(a)).slice(0, 12);
export const count = n => n === 1 ? '1 Spiel' : `${n} Spiele`;
