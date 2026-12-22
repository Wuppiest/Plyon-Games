// Verbindung zum Plyon-Server (Adresse in config.js). Ein zufälliger Schlüssel im Browser macht die eigenen Einträge und Plätze wieder auffindbar.
import { API } from './config.js';

export const LOCAL = !API;
export const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
export const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const newId = () => [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join('');

let key = null;
export function token() {
  key ??= read('plyon.key');
  if (!/^[0-9a-f]{40}$/.test(key)) { key = newId(); write('plyon.key', key); }
  return key;
}
export async function call(method, path, body, offline = 'Der Server ist gerade nicht erreichbar. Versuch es später noch mal.') {
  // Beim reinen Ansehen wird kein Schlüssel angelegt
  const auth = method === 'GET' && !key && !read('plyon.key') ? {} : { authorization: 'Bearer ' + token() };
  let res, data;
  try {
    res = await fetch(`${API}/api/${path}`, { method, headers: { ...auth, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout?.(10000) });
    data = await res.json();
  } catch { throw new Error(offline); }
  if (!res.ok) throw new Error(data.error || 'Das hat nicht geklappt.');
  return data;
}
export const socket = path => new WebSocket(`${API.replace(/^http/, 'ws')}/api/${path}`);
export const getName = () => { const n = read('plyon.name'); return typeof n === 'string' ? n : ''; };
export const setName = n => write('plyon.name', n);
