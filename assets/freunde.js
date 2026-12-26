// Freunde: hält die Verbindung zum Server, kennt den Stand und schickt Anfragen und Einladungen. Oberfläche in soziales.js und im Warteraum (online.js).
// Dazu Chat, Profile und was man gerade spielt (Oberfläche in treff.js). Solange die Seite offen ist, steht man bei seinen Freunden als online da.
// Herausforderungen (Oberfläche in duell.js) kommen auch hier an.
// Jede Änderung meldet das Ereignis plyon:freunde, eine neue oder gelöschte Nachricht vorher plyon:nachricht ({ gid, m }, { gone } oder { gid, d } für eine Herausforderung).
import { LOCAL, call, me, read, socket, token } from './api.js';
import { API } from './config.js';

const NONE = { friends: [], asks: [], asked: [], invites: [], invited: [], duels: [] };
let state = NONE, known = false, ws = null, who = '', tries = 0, timer = 0, beat = 0, pong = true, game = '';
export const friends = () => state; // { friends: [{ gid, nick, pic, on, play: Spiel oder '', was: [zuletzt gespielt, wann], chat: letzte Nachricht { id, mine, text, at, duel, res }, unread }], asks: an mich, asked: von mir, invites: [{ gid, nick, pic, code, game, at }], invited: [{ gid, code }], duels: laufende Herausforderungen [{ gid, id, game, mode, mine: von mir, score, got: bester Versuch, until, won: null }] }
export const loaded = () => known;
export const picOf = f => f.pic ? `${API}/api/pic/${f.gid}?v=${encodeURIComponent(f.pic)}` : '';

function keep(s) { state = { ...NONE, ...s }; known = true; dispatchEvent(new Event('plyon:freunde')); }
const run = async (method, path = '', body) => { const mine = who, s = await call(method, `friends${path}`, body); if (mine === who) keep(s); return s; };
export const ask = gid => run('POST', '', { gid });
export const accept = gid => run('POST', '/accept', { gid });
export const drop = gid => run('DELETE', `/${gid}`); // Freund entfernen, Anfrage ablehnen oder zurückziehen
export const invite = (gid, code) => run('POST', '/invite', { gid, code, key: token() }); // Räume laufen über den Schlüssel des Browsers
const told = detail => dispatchEvent(new CustomEvent('plyon:nachricht', { detail })), changed = () => dispatchEvent(new Event('plyon:freunde'));
const say = m => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
export const friendOf = gid => state.friends.find(f => f.gid === gid);
// Was gerade läuft, sehen die Freunde. '' = nichts
export function play(id) { if (game === id) return; game = id; stirred = Date.now(); look(); say({ t: 'play', game }); }
export const messages = (gid, before = '') => call('GET', `friends/chat?gid=${gid}&before=${before}`);
export const write = async (gid, text) => { const m = await call('POST', 'friends/chat', { gid, text }); heard(gid, m); };
export const unsend = id => call('DELETE', `friends/chat/${id}`);
export const reportMessage = id => call('POST', `friends/chat/${id}/report`, {});
export const profile = (gid = '') => call('GET', `friends/profile?gid=${gid}`);
export const saveProfile = p => call('PUT', 'friends/profile', p);
export function seen(gid) { const f = friendOf(gid); if (!f?.unread || !f.chat) return; f.unread = 0; say({ t: 'read', gid, id: f.chat.id }); changed(); }
// Kommt die eigene Nachricht über die Verbindung und als Antwort, zählt sie nur einmal
function heard(gid, m) {
  const f = friendOf(gid); if (!f || f.chat?.id >= m.id) return;
  f.chat = m; if (!m.mine) f.unread++;
  told({ gid, m }); changed();
}
// Eine Herausforderung hat sich geändert: neu, besserer Versuch oder entschieden
function duel(gid, d) {
  state.duels = [...(d.won === null ? [{ gid, ...d }] : []), ...state.duels.filter(x => x.id !== d.id)].sort((x, y) => y.id - x.id);
  const f = friendOf(gid); if (f?.chat?.duel?.id === d.id) f.chat = { ...f.chat, duel: d };
  told({ gid, d }); changed(); return d;
}
export const challenge = async (gid, game, mode, score) => duel(gid, await call('POST', 'friends/duel', { gid, game, mode, score }));
export const attempt = async (gid, id, score) => duel(gid, await call('POST', `friends/duel/${id}`, { score }));
export const giveUp = async (gid, id) => duel(gid, await call('POST', `friends/duel/${id}/stop`, {}));
export const rematch = async (gid, id) => duel(gid, await call('POST', `friends/duel/${id}/again`, {}));
export const uninvite = code => run('POST', '/uninvite', { code });

// Schaut gerade jemand auf die Seite? Im Hintergrund oder wenn fünf Minuten nichts passiert (außer im Spiel), schickt der Server Benachrichtigungen aufs Handy (meldungen.js)
let stirred = Date.now(), away = false;
const gone = () => document.hidden || !game && Date.now() - stirred > 300_000;
function look() { const is = gone(); if (is !== away) { away = is; say({ t: 'away', on: away }); } }
for (const t of ['pointerdown', 'pointermove', 'keydown', 'scroll']) addEventListener(t, () => { stirred = Date.now(); if (away) look(); }, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { stirred = Date.now(); look(); });

function connect() {
  clearTimeout(timer);
  const mine = ws = socket('friends/ws');
  pong = true;
  mine.onopen = () => { away = gone(); mine.send(JSON.stringify({ t: 'hi', token: read('plyon.session'), play: game, away })); };
  mine.onmessage = e => {
    if (mine !== ws) return;
    pong = true;
    if (e.data === 'pong') return;
    const m = JSON.parse(e.data);
    if (m.t === 'state') { tries = 0; if (m.gone) told({ gone: m.gone }); keep(m); }
    else if (m.t === 'msg') heard(m.gid, m.m);
    else if (m.t === 'duel') duel(m.gid, m.d);
    else if (m.t === 'play' || m.t === 'read') { const { t, gid, ...news } = m, f = friendOf(gid); if (f) { Object.assign(f, news); changed(); } }
    else if (m.t === 'save') dispatchEvent(new CustomEvent('plyon:save', { detail: m })); // ein anderes Gerät hat gespeichert (staende.js)
    else if (m.t === 'out') call('GET', 'account').catch(() => {}); // abgemeldet oder gesperrt: Dann räumt api.js auf
  };
  mine.onclose = () => { if (mine === ws) again(); };
  clearInterval(beat); beat = setInterval(() => { look(); ping(); }, 40_000);
}
function again() { stop(); timer = setTimeout(connect, Math.min(60_000, 1000 * 2 ** tries++) * (.8 + Math.random() * .4)); }
function stop() { const old = ws; ws = null; clearInterval(beat); clearTimeout(timer); old?.close(); }
// Handys kappen die Verbindung im Hintergrund, ohne es zu melden
function ping(wait = 8000) {
  if (ws?.readyState !== 1) return;
  const mine = ws; pong = false; mine.send('ping');
  setTimeout(() => { if (mine === ws && !pong) { tries = 0; again(); } }, wait);
}
// Wer ohne Abschied weg ist, fällt erst beim Nachfragen auf
export const refresh = () => { if (ws?.readyState === 1) ws.send('{"t":"state"}'); };
function wake() { if (document.hidden || !who) return; if (ws?.readyState === 1) { ping(3000); refresh(); } else if (!ws) { tries = 0; connect(); } }
function check() {
  const is = LOCAL ? '' : me()?.gid ?? '';
  if (is === who) return;
  who = is; stop(); tries = 0; state = NONE; known = false; dispatchEvent(new Event('plyon:freunde'));
  if (who) connect();
}
document.addEventListener('visibilitychange', wake);
addEventListener('online', wake);
addEventListener('pageshow', e => { if (e.persisted) wake(); });
addEventListener('plyon:konto', check);
check();
