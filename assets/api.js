// Verbindung zum Plyon-Server (Adresse in config.js). Wer angemeldet ist, schickt seine Anmeldung mit,
// sonst macht ein zufälliger Schlüssel im Browser die eigenen Einträge wieder auffindbar. Räume laufen immer über diesen Schlüssel.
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
export async function call(method, path, body, offline = 'Der Server ist gerade nicht erreichbar. Versuch es später noch mal.', wait = 10_000) {
  const signed = !path.startsWith('rooms') && session();
  // Beim reinen Ansehen wird kein Schlüssel angelegt
  const auth = signed ? { authorization: 'Bearer ' + signed } : method === 'GET' && !key && !read('plyon.key') ? {} : { authorization: 'Bearer ' + token() };
  let res, data;
  try {
    res = await fetch(`${API}/api/${path}`, { method, headers: { ...auth, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout?.(wait) });
    data = await res.json();
  } catch { throw new Error(offline); }
  if (signed && res.status === 401 && signed === session()) signOut(); // abgelaufen, gesperrt oder woanders abgemeldet
  if (!res.ok) throw Object.assign(new Error(data.error || 'Das hat nicht geklappt.'), { status: res.status });
  return data;
}
export const socket = path => new WebSocket(`${API.replace(/^http/, 'ws')}/api/${path}`);

/* Plyon Account (Oberfläche in konto.js). Jede Änderung meldet das Ereignis plyon:konto. */
const session = () => { const s = read('plyon.session'); return typeof s === 'string' ? s : ''; };
export const me = () => session() ? read('plyon.account') : null; // { gid, nick, email, first, last, pic, op }
const changed = () => dispatchEvent(new Event('plyon:konto'));
addEventListener('storage', e => { if (e.key === 'plyon.session' || e.key === 'plyon.account') changed(); }); // in einem anderen Tab
export function keepAccount(account) { write('plyon.account', account); changed(); }
export function signIn({ token: t, account }) {
  if (!write('plyon.session', t)) throw new Error('Dein Browser merkt sich die Anmeldung nicht. Im privaten Modus geht das oft nicht.');
  keepAccount(account);
}
export function signOut() { localStorage.removeItem('plyon.session'); localStorage.removeItem('plyon.account'); changed(); }
export const askLogin = () => dispatchEvent(new Event('plyon:anmelden'));

// Angemeldet immer der Nutzername, sonst der zuletzt eingetippte Spitzname (nur noch für Räume)
export const getName = () => { const n = me()?.nick ?? read('plyon.name'); return typeof n === 'string' ? n : ''; };
export const setName = n => me() || write('plyon.name', n);
