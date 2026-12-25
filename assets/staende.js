// Spielstände im Account (Server: server/src/saves.js). Gespielt wird immer mit dem Speicher des Geräts, das hier gleicht ihn ab:
// Je Spiel gibt es ein Paket mit allem, was es gespeichert hat, dazu "seite" für Favoriten, zuletzt gespielt, Spielzeit und Einstellungen.
// Hoch geht es nach dem Spielen, zwischendurch und wenn die Seite in den Hintergrund kommt. Herunter beim Öffnen, vor dem Spielen und sobald ein anderes Gerät etwas ändert.
// Haben zwei Geräte weitergespielt, legt mischen.js zusammen, was geht. Sonst fragt before() vor dem Spiel, welcher Stand gelten soll.
// plyon.sync merkt sich { gid, device, games: { id: [Fassung auf dem Server, Prüfsumme dazu] }, at }, plyon.rest was ein anderer Account hier noch nicht hochladen konnte.
// Meldet plyon:stand, wenn sich etwas tut (detail.page: Favoriten und Spielzeit sind neu).
import { LOCAL, call, me, read, write } from './api.js';
import { API } from './config.js';
import { merge, mergePage } from './mischen.js';

const PAGE = 'seite', isPage = k => /^plyon\.(favs|recent|time|options|eigen|board)$/.test(k) || k === 'plyon.best.' + state?.gid;
const HERE = /(^|[._-])(cfg|settings|einstellungen|opt|ton|oberflaeche|videos?|__t)$/i; // Grafik und Ton passen zum Gerät und bleiben dort
const OWN_DB = { 'simulation/shovel-sand': ['shovel-sand', 'saves'] }; // speichert als einziges Spiel in einer eigenen Datenbank
const MOST = 950_000, LOAD = 300_000, FRESH = 15_000;
const page = detail => dispatchEvent(new CustomEvent('plyon:stand', { detail }));
export const idOf = path => path.replace(/^games\//, '').replace(/(\/index)?\.html?$/i, '');

/* Pakete */
const sorted = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
const sum = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909); b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); };
const EMPTY = '{"l":{}}';
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const through = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
const pack = async t => t.length < 1500 || !globalThis.CompressionStream ? 'p' + t : 'g' + b64(await through(t, new CompressionStream('gzip')));
const unpack = async t => t[0] === 'p' ? t.slice(1) : new TextDecoder().decode(await through(bytes(t.slice(1)), new DecompressionStream('gzip')));

function database([name, store], mode, job) {
  return new Promise((ok, no) => {
    const open = indexedDB.open(name, 1); open.onupgradeneeded = () => open.result.createObjectStore(store);
    open.onerror = open.onblocked = () => no(open.error ?? new Error('gesperrt'));
    open.onsuccess = () => { const db = open.result, run = db.transaction(store, mode), out = job(run.objectStore(store)); run.oncomplete = () => { db.close(); ok(out); }; run.onerror = run.onabort = () => { db.close(); no(run.error); }; };
  });
}
async function readDb(id) {
  if ((await indexedDB.databases?.().catch(() => null))?.every(d => d.name !== OWN_DB[id][0])) return null; // nie gespielt
  const out = await database(OWN_DB[id], 'readonly', s => { const o = {}; s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { o[c.key] = c.value; c.continue(); } }; return o; });
  return Object.keys(out).length ? sorted(JSON.parse(JSON.stringify(out, (_, v) => ArrayBuffer.isView(v) ? { $bytes: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) } : v))) : null;
}
const writeDb = (id, d) => database(OWN_DB[id], 'readwrite', s => { s.clear(); for (const [k, v] of Object.entries(d ?? {})) s.put(JSON.parse(JSON.stringify(v), (_, x) => x?.$bytes === undefined ? x : bytes(x.$bytes)), k); });

const names = id => Object.keys(localStorage).filter(k => id === PAGE ? isPage(k) : k.startsWith(`spiel:${id}:`) && !HERE.test(k.slice(id.length + 7)));
const short = (id, k) => id === PAGE ? k : k.slice(id.length + 7), long = (id, k) => id === PAGE ? k : `spiel:${id}:${k}`;
const text = (l, d) => JSON.stringify(d ? { l: sorted(l), d } : { l: sorted(l) });
const quick = id => text(Object.fromEntries(names(id).map(k => [short(id, k), localStorage.getItem(k)]))); // ohne eigene Datenbank
const local = async id => { const t = quick(id); if (!OWN_DB[id]) return t; const d = await readDb(id).catch(() => undefined); return d === undefined ? undefined : d ? text(JSON.parse(t).l, d) : t; }; // undefined: gerade nicht lesbar
function ids() {
  const all = new Set([PAGE, ...Object.keys(OWN_DB)]);
  for (const k of Object.keys(localStorage)) { const m = k.match(/^spiel:([^:]+):/); if (m) all.add(m[1]); }
  return all;
}
async function replace(id, t) {
  const { l, d } = JSON.parse(t), old = names(id).map(k => [k, localStorage.getItem(k)]);
  try {
    if (OWN_DB[id]) await writeDb(id, d);
    for (const [k] of old) localStorage.removeItem(k);
    for (const [k, v] of Object.entries(l)) if (id === PAGE ? isPage(k) : !HERE.test(k)) localStorage.setItem(long(id, k), v);
  } catch (e) { for (const k of names(id)) localStorage.removeItem(k); for (const [k, v] of old) localStorage.setItem(k, v); throw e; } // voll: alles wie vorher
  if (id === PAGE) page({ page: true });
}

/* Was dieses Gerät vom Account weiß */
let state = null, running = '', freeRunning = null;
const clash = new Map(); // id -> { rev, device, text }: Beide Geräte haben weitergespielt, der Spieler muss entscheiden
const keep = () => write('plyon.sync', state);
const known = (id, rev, t) => { state.games[id] = [rev, sum(t)]; clash.delete(id); };
const newDevice = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

// Ein anderer Account auf diesem Gerät: Was der vorige noch nicht hochgeladen hat, wird für ihn aufgehoben, dann ist Platz für die eigenen Stände
async function owner() {
  const gid = me()?.gid; if (!gid) return false;
  const now = read('plyon.sync'); // auch andere Fenster schreiben hier
  state = now?.gid && now.games ? now : null;
  if (state?.gid === gid) return true;
  if (!state) { state = { gid, device: newDevice(), games: {}, at: 0 }; keep(); return true; } // zum ersten Mal: Was schon da ist, gehört dem, der sich anmeldet
  const rest = read('plyon.rest') ?? {}, open = {}, gone = [];
  for (const id of ids()) {
    const t = await local(id); if (t === undefined) continue;
    if (t !== EMPTY && state.games[id]?.[1] !== sum(t)) open[id] = await pack(t);
    if (OWN_DB[id] && JSON.parse(t).d) await writeDb(id, null);
    gone.push(...names(id));
  }
  rest[state.gid] = { device: state.device, games: Object.fromEntries(Object.keys(open).filter(id => state.games[id]).map(id => [id, state.games[id]])), open };
  if (!Object.keys(open).length) delete rest[state.gid];
  const mine = rest[gid], safe = write('plyon.rest', rest); clash.clear();
  for (const k of gone) localStorage.removeItem(k);
  if (!safe) write('plyon.rest', rest); // jetzt ist Platz
  state = { gid, device: mine?.device ?? newDevice(), games: mine?.games ?? {}, at: 0 }; keep();
  for (const [id, p] of Object.entries(mine?.open ?? {})) await replace(id, await unpack(p));
  if (mine) { delete rest[gid]; write('plyon.rest', rest); }
  page({ page: true });
  return true;
}

/* Abgleich. Immer nur einer zur Zeit, auch über mehrere Fenster */
let chain = Promise.resolve(), busy = 0, error = '', checked = 0;
const lock = job => navigator.locks ? navigator.locks.request('plyon-stand', job) : job();
function queue(job) {
  busy++; page({});
  const run = chain.then(() => lock(async () => { if (!LOCAL && await owner()) return job(); }));
  chain = run.then(() => { error = ''; }, e => { error = e.message; console.warn('Spielstände:', e); }).then(() => { busy--; page({}); });
  return run;
}
// Läuft das Spiel gerade, auch in einem anderen Fenster? Dann darf niemand seinen Speicher austauschen
const free = async (id, job) => id === running ? false : navigator.locks ? navigator.locks.request('plyon-spiel-' + id, { ifAvailable: true }, async l => l ? (await job(), true) : false) : (await job(), true);
const ask = (method, path, body) => call(method, 'saves' + path, body, 'Der Server ist gerade nicht erreichbar.', 25_000);

let lows = () => false; export const lowBoards = f => { lows = f; };
// Vom Server kam eine fremde Fassung. mine: was hier liegt. Ergebnis: was hochgeladen werden soll, oder null
async function meet(id, { rev, device, data }) {
  const theirs = await unpack(data), mine = await local(id); if (mine === undefined) return null;
  const old = state.games[id], clean = old ? old[1] === sum(mine) : mine === EMPTY;
  if (theirs === mine) { known(id, rev, mine); return null; }
  if (clean) { if (await free(id, () => replace(id, theirs))) known(id, rev, await local(id) ?? theirs); return null; }
  if (theirs === EMPTY) { state.games[id] = [rev, '']; return id; }
  const a = JSON.parse(mine), b = JSON.parse(theirs), later = id !== PAGE && lastPlayed(id) < rev, [x, y] = later ? [b, a] : [a, b];
  const m = mine === EMPTY ? null : id === PAGE ? mergePage(a, b, lows) : merge(x, y);
  if (!m) { clash.set(id, { rev, device, text: theirs }); return null; }
  const t = text(m.l); if (!await free(id, () => replace(id, t))) return null;
  known(id, rev, theirs); return (await local(id)) === theirs ? null : id;
}
const lastPlayed = id => { const t = read('plyon.time') ?? {}; return t[id]?.[1] ?? Math.max(0, ...Object.entries(t).filter(([k]) => k.split('/').pop() === id.split('/').pop()).map(([, v]) => v[1])); };

// Ein kaputtes oder zu großes Paket hält die anderen nicht auf
async function met(id, o) { try { const up = await meet(id, o); if (up) again.add(up); } catch (e) { console.warn('Spielstand', id, e); } }
async function pull(want) {
  while (want.length) {
    const { list } = await ask('POST', '/load', { ids: want.slice(0, 200) }), got = Object.keys(list); if (!got.length) return [];
    for (const id of got) await met(id, list[id]);
    keep(); want = want.filter(id => !got.includes(id));
  }
}
const again = new Set(), tooBig = new Set();
async function push(list) {
  let part = [], size = 0;
  const go = async () => {
    if (!part.length) return;
    const sent = part; part = []; size = 0;
    const { saved, other } = await ask('PUT', '', { device: state.device, list: sent.map(p => ({ id: p.id, base: p.base, data: p.data })) });
    for (const p of sent) if (saved[p.id]) state.games[p.id] = [saved[p.id], p.sum];
    keep();
    for (const [id, o] of Object.entries(other)) await met(id, o);
    keep();
  };
  for (const id of list) {
    if (clash.has(id)) continue;
    const t = await local(id); if (t === undefined) continue;
    const s = sum(t), old = state.games[id]; if (old ? old[1] === s : t === EMPTY) continue;
    const data = await pack(t); if (data.length > MOST) { if (!tooBig.has(id)) console.warn('Spielstand zu groß:', id, data.length); tooBig.add(id); continue; }
    if (size + data.length > LOAD) await go();
    part.push({ id, base: old?.[0] ?? 0, data, sum: s }); size += data.length;
  }
  await go();
}
async function rest() { for (let i = 0; i < 3 && again.size; i++) { const l = [...again]; again.clear(); await push(l); } again.clear(); }
// Alles, oder nur ein paar Spiele
const compare = only => queue(async () => {
  const one = only?.length === 1, { list } = await ask('GET', one ? '?id=' + encodeURIComponent(only[0]) : ''), all = only ?? [...new Set([...ids(), ...Object.keys(list)])], down = [];
  for (const id of all) { const [rev, device] = list[id] ?? []; if (!rev || rev === state.games[id]?.[0]) continue; if (device === state.device) state.games[id] = [rev, state.games[id]?.[1] ?? '']; else down.push(id); }
  await pull(down); await push(all.filter(id => id !== running || !only)); await rest();
  if (!only) checked = Date.now();
  state.at = Date.now(); keep();
});
const up = list => queue(async () => { await push(list); await rest(); state.at = Date.now(); keep(); });

// Die Seite geht vielleicht gleich zu: kleine Pakete sofort abschicken, ohne auf irgendwas zu warten. Auch neben einem laufenden Abgleich:
// Überholt eins das andere, stimmt die Prüfsumme nicht mehr, und es geht beim nächsten Mal noch mal hoch.
function hurry() {
  if (!me() || state?.gid !== me().gid) return;
  const list = []; let size = 0;
  for (const id of new Set([running, PAGE])) {
    if (!id || OWN_DB[id] || clash.has(id)) continue;
    const t = quick(id), old = state.games[id]; if (old ? old[1] === sum(t) : t === EMPTY) continue;
    const n = new Blob([t]).size; if (size + n > 55_000) continue;
    size += n; list.push({ id, base: old?.[0] ?? 0, data: 'p' + t, sum: sum(t) });
  }
  if (!list.length) return;
  const { gid } = state;
  fetch(`${API}/api/saves/schnell`, { method: 'POST', keepalive: true, body: JSON.stringify({ token: read('plyon.session'), device: state.device, list: list.map(({ sum: _, ...p }) => p) }) })
    .then(r => r.ok ? r.json() : null).then(r => { if (!r || state?.gid !== gid) return; for (const p of list) if (r.saved[p.id]) state.games[p.id] = [r.saved[p.id], p.sum]; keep(); }).catch(() => { /* beim nächsten Mal */ });
}

/* Für die Seite */
export const status = () => ({ busy: busy > 0, error, at: state?.at ?? 0, open: clash.size });
export const saveNow = () => compare();
// Vor dem Abmelden: noch schnell alles hochladen, aber nicht ewig
export const finish = () => !me() ? null : Promise.race([up([...ids()]).catch(() => {}), new Promise(ok => setTimeout(ok, 5000))]);
// Vor dem Spielen: den neuesten Stand holen. choose({ here, there }) fragt nach, wenn es zwei gibt, und liefert 'here' oder 'there'
export async function before(id, choose) {
  if (LOCAL || !me()) return;
  if (Date.now() - checked > FRESH || busy) await Promise.race([compare([id]).catch(() => {}), new Promise(ok => setTimeout(ok, 3000))]);
  const two = clash.get(id); if (!two) return;
  const pick = await choose({ here: lastPlayed(id), there: two.rev }); if (!pick) return;
  await queue(async () => {
    if (pick === 'there') { await replace(id, two.text); known(id, two.rev, await local(id) ?? two.text); keep(); return; }
    state.games[id] = [two.rev, '']; clash.delete(id); await push([id]); await rest(); keep();
  }).catch(() => {});
}
export const forget = () => { localStorage.removeItem('plyon.sync'); state = null; }; // Account gelöscht: Was hier liegt, gehört wieder nur diesem Gerät
let ticker = 0;
export function begin(id) {
  end(); running = id;
  navigator.locks?.request('plyon-spiel-' + id, { mode: 'shared' }, () => new Promise(ok => { if (running === id) freeRunning = ok; else ok(); }));
  ticker = setInterval(() => { if (!document.hidden) up([id, PAGE]).catch(() => {}); }, 120_000);
}
export function end() {
  if (!running) return;
  const id = running; running = ''; freeRunning?.(); freeRunning = null; clearInterval(ticker);
  setTimeout(() => { if (me()) compare([id, PAGE]).catch(() => {}); }, 400); // was das Spiel beim Schließen noch schreibt, soll mit
}

if (!LOCAL) {
  let who = '';
  const start = () => { const is = me()?.gid ?? ''; if (is === who) return; who = is; checked = 0; if (is) compare().catch(() => {}); };
  addEventListener('plyon:konto', start);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hurry(); else if (me() && Date.now() - checked > 30_000) compare().catch(() => {}); });
  addEventListener('pagehide', hurry);
  addEventListener('online', () => { if (me()) compare().catch(() => {}); });
  addEventListener('plyon:save', e => { if (me() && state && e.detail.device !== state.device) compare(e.detail.ids.filter(id => typeof id === 'string')).catch(() => {}); }); // ein anderes Gerät hat gespeichert (freunde.js)
  start();
}
