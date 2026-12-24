// Freunde: hält die Verbindung zum Server, kennt den Stand und schickt Anfragen und Einladungen. Oberfläche in soziales.js und im Warteraum (online.js).
// Solange die Seite offen ist, steht man bei seinen Freunden als online da. Jede Änderung meldet das Ereignis plyon:freunde.
import { LOCAL, call, me, read, socket, token } from './api.js';
import { API } from './config.js';

const NONE = { friends: [], asks: [], asked: [], invites: [], invited: [] };
let state = NONE, known = false, ws = null, who = '', tries = 0, timer = 0, beat = 0, pong = true;
export const friends = () => state; // { friends: [{ gid, nick, pic, on }], asks: an mich, asked: von mir, invites: [{ gid, nick, pic, code, game, at }], invited: [{ gid, code }] }
export const loaded = () => known;
export const picOf = f => f.pic ? `${API}/api/pic/${f.gid}?v=${encodeURIComponent(f.pic)}` : '';

function keep(s) { state = { ...NONE, ...s }; known = true; dispatchEvent(new Event('plyon:freunde')); }
const run = async (method, path = '', body) => { const mine = who, s = await call(method, `friends${path}`, body); if (mine === who) keep(s); return s; };
export const ask = gid => run('POST', '', { gid });
export const accept = gid => run('POST', '/accept', { gid });
export const drop = gid => run('DELETE', `/${gid}`); // Freund entfernen, Anfrage ablehnen oder zurückziehen
export const invite = (gid, code) => run('POST', '/invite', { gid, code, key: token() }); // Räume laufen über den Schlüssel des Browsers
export const uninvite = code => run('POST', '/uninvite', { code });

function connect() {
  clearTimeout(timer);
  const mine = ws = socket('friends/ws');
  pong = true;
  mine.onopen = () => mine.send(JSON.stringify({ t: 'hi', token: read('plyon.session') }));
  mine.onmessage = e => {
    if (mine !== ws) return;
    pong = true;
    if (e.data === 'pong') return;
    const m = JSON.parse(e.data);
    if (m.t === 'state') { tries = 0; keep(m); }
    else if (m.t === 'out') call('GET', 'account').catch(() => {}); // abgemeldet oder gesperrt: Dann räumt api.js auf
  };
  mine.onclose = () => { if (mine === ws) again(); };
  clearInterval(beat); beat = setInterval(ping, 40_000);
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
