// Benachrichtigungen, wenn Plyon Games zu ist: ein- und ausschalten und was man bekommt. Zeigen tut sie sw.js, verschicken server/src/push.js.
// Gilt immer für dieses Gerät. plyon.push merkt sich { gid, off: [Arten, die man nicht will] }. Oberfläche in konto.js, Hinweis in soziales.js. Jede Änderung meldet das Ereignis plyon:meldungen.
import { LOCAL, call, me, read, write } from './api.js';
import { friends, loaded } from './freunde.js';

export const KINDS = [['msg', 'Nachrichten'], ['duel', 'Herausforderungen'], ['room', 'Einladungen zum Spielen'], ['ask', 'Freundschaftsanfragen']];
export const APPLE = /iP(hone|ad|od)/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const APP = navigator.standalone === true, CAN = !LOCAL && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const saved = () => { const p = read('plyon.push'); return p && me() && p.gid === me().gid ? p : null; };
const changed = () => dispatchEvent(new Event('plyon:meldungen'));
// 'an', 'aus', 'gesperrt' (im Browser verboten), 'app' (iPhone und iPad: geht erst vom Home-Bildschirm), 'nie' (kann der Browser nicht)
export function bells() {
  if (!CAN) return APPLE && !APP && !LOCAL ? 'app' : 'nie';
  if (Notification.permission === 'denied') return 'gesperrt';
  return saved() && Notification.permission === 'granted' ? 'an' : 'aus';
}
export const wants = kind => !saved()?.off.includes(kind);

const worker = async () => { await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); return navigator.serviceWorker.ready; };
const text = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// Meldet dieses Gerät beim Server an. key: Schlüssel vom Server, hat er einen neuen, gilt die alte Adresse nicht mehr
async function enrol(key, off) {
  const reg = await worker(); let sub = await reg.pushManager.getSubscription();
  if (sub?.options?.applicationServerKey && text(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
  try { sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)) }); }
  catch (e) { console.warn(e.message); throw new Error('Dein Browser konnte die Benachrichtigungen nicht einschalten. Versuch es später noch mal.'); }
  const gid = me()?.gid; if (!gid) throw new Error('Du bist nicht mehr angemeldet');
  await call('PUT', 'friends/push', { endpoint: sub.endpoint, p256dh: text(sub.getKey('p256dh')), auth: text(sub.getKey('auth')), off });
  write('plyon.push', { gid, off });
}
// Nur nach einem Tippen aufrufen, sonst fragt der Browser nicht
export async function turnOn() {
  const said = await Notification.requestPermission();
  if (said !== 'granted') { changed(); throw new Error(said === 'denied' ? 'Du hast Benachrichtigungen im Browser verboten.' : 'Ohne deine Erlaubnis geht es nicht.'); }
  await enrol((await call('GET', 'friends/push')).key, []); changed();
}
export async function turnOff() {
  await call('DELETE', 'friends/push'); localStorage.removeItem('plyon.push'); changed();
  const reg = await navigator.serviceWorker.getRegistration(); await (await reg?.pushManager.getSubscription())?.unsubscribe();
}
export async function choose(kind, on) {
  const { off } = saved(); await enrol((await call('GET', 'friends/push')).key, on ? off.filter(k => k !== kind) : [...new Set([...off, kind])]);
}
export const probe = () => call('POST', 'friends/push/test', {}, undefined, 15_000);

// Nach dem Anmelden oder wenn der Browser die Adresse gewechselt hat: still wieder anmelden
let checked = '';
async function renew() {
  const gid = me()?.gid ?? '';
  if (!gid) { checked = ''; return; }
  if (checked === gid || bells() !== 'an') return;
  checked = gid;
  try {
    const [{ key, endpoint }, sub] = await Promise.all([call('GET', 'friends/push'), worker().then(r => r.pushManager.getSubscription())]);
    if (!sub || sub.endpoint !== endpoint || sub.options?.applicationServerKey && text(sub.options.applicationServerKey) !== key) await enrol(key, saved()?.off ?? []);
  } catch (e) { console.warn(e.message); }
}
// Was man auf der Seite schon gesehen hat, muss nicht mehr auf dem Sperrbildschirm stehen
async function tidy() {
  if (document.hidden || !loaded() || bells() !== 'an') return;
  const reg = await navigator.serviceWorker.getRegistration(), s = friends();
  const open = new Set([...s.friends.filter(f => f.unread).map(f => `chat-${f.gid}`), ...s.invites.map(i => `raum-${i.gid}`), ...s.asks.map(a => `anfrage-${a.gid}`)]);
  for (const n of await reg?.getNotifications() ?? []) if (n.tag !== 'probe' && !open.has(n.tag)) n.close();
}
// Angetippte Meldung, während die Seite schon offen ist. go(hash): an die Stelle gehen
export function onTap(go) { if (CAN) navigator.serviceWorker.addEventListener('message', e => { if (e.data?.type === 'plyon:hin' && me()) go(e.data.hash); }); }
if (CAN) {
  addEventListener('plyon:konto', renew); renew();
  addEventListener('plyon:freunde', () => tidy().catch(() => {}));
}
