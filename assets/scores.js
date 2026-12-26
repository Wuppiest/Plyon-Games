// Bestenlisten (games/bestenlisten.txt). Spiele melden am Ende { type: 'plyon:score', score, mode } an die Seite.
// Mit Plyon Account gehen Rekorde von alleine unter dem Nutzernamen in die Liste, bis man sich austrägt. Ohne Account bleiben sie auf dem Gerät.
import { move } from './bewegung.js';
import { LOCAL, askLogin, call as ask, me, read, write } from './api.js';
import { data } from './data.js';
import { askFriend, canAsk, fair, round } from './duell.js';
import { friends, loaded } from './freunde.js';
import { daily, enter, entryOf, loadDaily, quit, rest } from './tag.js';

const call = (method, path, body) => ask(method, path, body, 'Die Bestenliste ist gerade nicht erreichbar. Versuch es später noch mal.');
const query = (g, mode) => `scores?id=${encodeURIComponent(g.id)}&mode=${encodeURIComponent(mode)}`;
// Eigener Rekord je Liste auf diesem Gerät: { "id|modus": { score, sent } }, für jeden Account getrennt. Rekorde als Gast übernimmt der Erste, der sich anmeldet.
const object = k => { const v = read(k); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
const place = () => 'plyon.best' + (me() ? '.' + me().gid : '');
const mine = () => object(place());
const keep = (g, mode, v) => write(place(), { ...mine(), [`${g.id}|${mode}`]: v });
const lows = new Set();
function adopt() {
  if (!me()) return;
  const guest = object('plyon.best'), own = mine();
  if (!Object.keys(guest).length) return;
  for (const [k, v] of Object.entries(guest)) if (!own[k] || (lows.has(k.split('|')[0]) ? v.score < own[k].score : v.score > own[k].score)) own[k] = v;
  if (write(place(), own)) localStorage.removeItem('plyon.best');
}
const joined = () => !!me() && read('plyon.board') !== false;
const onlyMates = () => !!me() && read('plyon.kreis') === true; // Bestenlisten nur mit Freunden, gilt für alle Spiele
const NONE = { count: 0, top: [], me: null };
const seen = new Map(); // zuletzt gespielter Modus je Spiel
export const hasBoard = g => !!g.board && !LOCAL;

function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; }
export function show(board, score) {
  if (!board.low) return score.toLocaleString('de');
  const s = Math.floor(score / 1000), two = n => String(n).padStart(2, '0');
  return `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${s >= 3600 ? two(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${two(s % 60)},${two(Math.floor(score % 1000 / 10))}`;
}
export const words = (board, score) => `${show(board, score)}${board.low || score === 1 ? '' : ' ' + board.unit}`;
async function send(g, mode, score) {
  const r = await call('POST', 'scores', { id: g.id, mode, score });
  write('plyon.board', true); keep(g, mode, { score, sent: true });
  return r;
}

// Beim Anmelden gehen Rekorde mit, die noch nicht in der Liste stehen
let synced = '';
addEventListener('plyon:konto', async () => {
  const gid = me()?.gid ?? '';
  if (gid === synced) return;
  synced = gid; adopt();
  if (!joined()) return;
  for (const [k, v] of Object.entries(mine())) if (!v.sent) {
    const [id, mode = ''] = k.split('|');
    try { await send({ id }, mode, v.score); } catch (e) { console.warn(e.message); if (!e.status || e.status === 429 || me()?.gid !== gid) return; }
  }
});

// Eigene Rekorde, mit denen man jemanden herausfordern kann
export const records = () => { adopt(); return Object.entries(mine()).map(([k, v]) => { const [id, mode = ''] = k.split('|'); return { game: data.byId.get(id), mode, score: v.score }; }).filter(r => fair(r.game, r.mode)); };
// Knopf in der Spielleiste: Mit der letzten Runde oder dem Rekord einen Freund herausfordern. Er kommt nach der ersten Runde.
let last = null;
const dareButton = () => document.getElementById('fordern');
export function noDare() { last = null; dareButton().hidden = true; }
function dare(g, mode, score) {
  if (!fair(g, mode) || !canAsk()) return;
  last = { g, mode, score }; const b = dareButton(), fresh = b.hidden;
  b.hidden = false; b.onclick = openDare; if (fresh) move(b, { transform: ['scale(0)', 'scale(1.15)', 'none'] }, 320);
}
function openDare() {
  if (!last) return;
  const { g, mode, score } = last, best = mine()[`${g.id}|${mode}`]?.score ?? score;
  document.querySelector('.score-note')?.remove();
  askFriend(g, best === score ? [{ mode, score, label: 'Dein Rekord' }] : [{ mode, score: best, label: 'Dein Rekord' }, { mode, score, label: 'Runde eben' }]);
}

// Punkte aus dem laufenden Spiel. stage: die Bühne, damit der Hinweis auch im Vollbild zu sehen ist.
export function report(g, data, stage) {
  if (!hasBoard(g)) return;
  if (g.board.low) lows.add(g.id);
  adopt();
  const { board } = g, has = m => board.modes.some(x => x[0] === m), sent = String(data.mode ?? ''), mode = board.modes ? has(sent) || !has('') ? sent : '' : '', score = Math.round(data.score);
  if (!(score >= 1 && score <= 1e9) || board.modes && !board.modes.some(m => m[0] === mode)) return;
  seen.set(g.id, mode);
  const old = mine()[`${g.id}|${mode}`], beats = o => !o || (board.low ? score < o.score : score > o.score), today = entryOf(g);
  const record = beats(old), heute = !!today && today.mode === mode && beats(today.me);
  if (record) keep(g, mode, { score, sent: false });
  dare(g, mode, score);
  const hits = round(g, mode, score);
  if (record || heute || hits.length) note(g, mode, score, stage, record, heute, hits);
}
// record: neuer eigener Rekord, heute: bestes Ergebnis beim Spiel des Tages, hits: damit geschlagene Herausforderungen
function note(g, mode, score, stage, record, heute, hits) {
  stage.querySelector('.score-note')?.remove();
  let timer = 0;
  const text = el('p', { role: 'status' }), close = el('button', { type: 'button', className: 'note-close', textContent: '×', ariaLabel: 'Schließen' }), box = el('form', { className: 'score-note' }, close, text);
  const back = () => { box.remove(); stage.querySelector('iframe')?.focus(); }, later = ms => { clearTimeout(timer); timer = setTimeout(() => { if (box.contains(document.activeElement)) back(); else box.remove(); }, ms); };
  close.onclick = back;
  let won = [];
  const beaten = async () => { for (const h of hits.splice(0)) { const ok = await h.done; won.push(`${h.nick} geschlagen!`, ok === false ? 'Kommt an, sobald du wieder online bist' : `${show(g.board, score)} zu ${show(g.board, h.d.score)}`); } };
  const fill = lines => text.replaceChildren(...[...won, ...lines].map((t, i) => el(i ? 'small' : 'span', { textContent: t })));
  const more = () => { if (record && fair(g, mode) && canAsk()) box.append(el('div', {}, el('button', { type: 'button', className: 'btn small', textContent: 'Freund herausfordern', onclick: openDare }))); };
  const go = async () => {
    text.textContent = 'Wird eingetragen …';
    try {
      await beaten();
      const day = heute ? await enter(g, score) : null, r = record ? await send(g, mode, score) : null, place = r?.me, mates = (r ?? day)?.friends;
      if (!day && !place && !won.length) return back();
      const lines = [...(day ? [`Platz ${day.me.rank} beim Spiel des Tages: ${words(g.board, day.me.score)}`] : []), ...(place ? [day ? `Auch dein Rekord, Platz ${place.rank} in der Bestenliste` : `Platz ${place.rank} in der Bestenliste: ${words(g.board, place.score)}`] : []), ...(mates?.me && mates.count > 1 ? [`Bei deinen Freunden Platz ${mates.me.rank} von ${mates.count}`] : [])];
      box.replaceChildren(close, text); fill(lines); more(); later(day || won.length || record ? 6500 : 5000);
    } catch (e) { fill([e.message]); if (!box.contains(row)) box.append(row); }
  };
  const btn = el('button', { className: 'btn small gold', textContent: me() ? 'Eintragen' : 'Anmelden' }), row = el('div', {}, btn);
  box.onsubmit = e => {
    e.preventDefault();
    if (me()) return go();
    if (document.fullscreenElement) document.exitFullscreen();
    askLogin();
  };
  const onAccount = () => { if (!box.isConnected) return removeEventListener('plyon:konto', onAccount); btn.textContent = me() ? 'Eintragen' : 'Anmelden'; if (me() && row.isConnected) { adopt(); go(); } };
  addEventListener('plyon:konto', onAccount);
  stage.append(box);
  if (joined() || !record && !heute) return void go();
  const ask = `${record ? 'Dein Rekord' : 'Beim Spiel des Tages'}: ${words(g.board, score)}. ${me() ? 'In die Bestenliste? Deinen Nutzernamen sehen alle.' : 'Mit Plyon Account kommst du damit in die Bestenliste.'}`;
  fill([ask]); beaten().then(() => box.contains(row) && fill([ask]));
  box.append(row);
}

const rows = (board, list) => list.map((s, i) => el('li', { className: s.mine ? 'mine' : '' }, el('b', { textContent: i + 1 }), el('span', { textContent: s.name }), el('b', { textContent: show(board, s.score) })));
const modeOf = (g, m) => g.board.modes?.find(x => x[0] === m)?.[1] ?? '';
// Restzeit und was zählt, läuft mit
function clock(g, d) {
  const p = el('p', { className: 'day-rest' }), name = modeOf(g, d.mode), paint = () => { p.textContent = [rest(), name && `es zählt „${name}“`].filter(Boolean).join(', '); };
  const t = setInterval(() => { if (p.isConnected) paint(); else clearInterval(t); }, 20_000);
  paint(); return p;
}
// Spiel des Tages auf der Startseite: Restzeit, die ersten Plätze und der Sieger von gestern. find(id) gibt das Spiel, onGame(game) öffnet es.
export function dayBoard(area, find, onGame, most = 3) {
  const d = daily(area), g = d && find(d.id); if (!g || !g.board) return null;
  const { board } = g, y = d.last, old = y && find(y.id), free = [...Array(Math.max(0, most - d.top.length))].map((_, i) => el('li', { className: 'free' }, el('b', { textContent: d.top.length + i + 1 }), el('span', { textContent: i || d.top.length ? 'Noch frei' : 'Hol dir Platz 1' }), el('b')));
  return el('div', { className: 'day-board board' }, clock(g, d), el('ol', {}, ...rows(board, d.top.slice(0, most)), ...free),
    ...(d.me && d.me.rank > most ? [el('p', { className: 'day-me', textContent: `Du bist auf Platz ${d.me.rank} von ${d.count}: ${words(board, d.me.score)}` })] : []),
    ...(old?.board ? [el('p', { className: 'day-last' }, 'Gestern: ', el('button', { type: 'button', className: 'link', textContent: old.title, onclick: () => onGame(old) }), y.mine ? `. Du hast gewonnen, mit ${words(old.board, y.score)}.` : `. Gewonnen hat ${y.name} mit ${words(old.board, y.score)}.`)] : []));
}

// Abschnitt in der Spielebox. refresh() lädt neu, zum Beispiel nach einer Runde.
export function section(g) {
  const { board } = g, list = el('ol'), below = el('div', { className: 'board-me' }), status = el('p', { className: 'status', role: 'status' });
  const pick = board.modes && el('select', { id: 'board-mode', onchange: () => refresh() }, ...board.modes.map(([value, textContent]) => el('option', { value, textContent })));
  const mode = () => pick ? pick.value : '';
  let turn = 0, heute = !!entryOf(g), last = null; // last: Antwort vom Server, darin stehen alle und die Freunde
  const two = (ariaLabel, names, set) => el('div', { className: 'day-tabs', role: 'group', ariaLabel }, ...names.map(([textContent, on]) => el('button', { type: 'button', textContent, onclick: () => set(on) })));
  const tabs = heute && two('Zeitraum', [['Heute', true], ['Insgesamt', false]], on => { heute = on; refresh(); }), who = two('Wer', [['Alle', false], ['Freunde', true]], on => { write('plyon.kreis', on); mark(); if (heute) paintDay(); else if (last) paint(last); else refresh(); });
  // Was in einer leeren Liste steht
  const lone = () => loaded() && !friends().friends.length;
  const empty = (top, text) => !onlyMates() ? top.length ? [] : [el('p', { textContent: text })]
    : lone() ? [el('p', { textContent: 'Hier vergleichst du dich nur mit deinen Freunden. Füg jemanden über die Plyon ID hinzu.' }), el('div', { className: 'board-dare' }, el('button', { type: 'button', className: 'btn small', textContent: 'Freund hinzufügen', onclick: () => dispatchEvent(new CustomEvent('plyon:soziales', { detail: 'asks' })) }))]
      : top.some(s => !s.mine) ? [] : [el('p', { textContent: top.length ? 'Von deinen Freunden steht hier noch keiner.' : 'Von euch steht hier noch keiner. Hol dir Platz 1!' })];
  async function run(job, done = paint) {
    const now = ++turn; status.textContent = '';
    try { const r = await job(); if (now === turn) done(r); } catch (e) { if (now === turn) status.textContent = e.message; }
  }
  function paintDay() {
    const d = entryOf(g); if (!d) { heute = false; tabs.remove(); return void refresh(); }
    const { top, me: place } = onlyMates() ? d.friends ?? NONE : d;
    list.replaceChildren(...rows(board, top));
    below.replaceChildren(clock(g, d), ...empty(top, 'Heute steht hier noch keiner. Hol dir Platz 1!'),
      ...(place && !top.some(s => s.mine) ? [el('p', { textContent: `Du bist auf Platz ${place.rank}: ${words(board, place.score)}` })] : []),
      ...(d.me ? [el('button', { type: 'button', className: 'link', textContent: 'Mich austragen', onclick: () => run(() => quit(g), paintDay) })] : []));
  }
  const challenge = (m, score) => { if (score && fair(g, m) && canAsk()) below.append(el('div', { className: 'board-dare' }, el('button', { type: 'button', className: 'btn small', textContent: 'Freund herausfordern', onclick: () => askFriend(g, [{ mode: m, score, label: 'Dein Rekord' }]) }))); };
  function paint(r) {
    last = r;
    const { top, me: place } = onlyMates() ? r.friends ?? NONE : r;
    list.replaceChildren(...rows(board, top));
    if (board.low) lows.add(g.id);
    adopt();
    const own = mine()[`${g.id}|${mode()}`], m = mode();
    below.replaceChildren(...empty(top, 'Hier steht noch keiner. Hol dir Platz 1!'));
    if (place && !top.some(s => s.mine)) below.append(el('p', { textContent: `Du bist auf Platz ${place.rank}: ${words(board, place.score)}` }));
    challenge(m, place?.score ?? own?.score);
    if (place) below.append(el('button', { type: 'button', className: 'link', textContent: 'Mich austragen', onclick: () => run(async () => {
      const r = await call('DELETE', query(g, m)); write('plyon.board', false); if (own) keep(g, m, { ...own, sent: false }); return r;
    }) }));
    else if (own) {
      const a = me();
      below.append(el('form', { onsubmit: e => { e.preventDefault(); if (me()) run(() => send(g, m, own.score)); else askLogin(); } },
        el('p', { textContent: `Dein Rekord: ${words(board, own.score)}. ${a ? 'Deinen Nutzernamen sehen alle.' : 'Zum Eintragen brauchst du einen Plyon Account.'}` }), el('div', {}, el('button', { className: 'btn small', textContent: a ? 'Eintragen' : 'Anmelden' }))));
    }
  }
  function mark() {
    if (tabs) for (const [i, b] of [...tabs.children].entries()) b.setAttribute('aria-pressed', !i === heute);
    who.hidden = !me();
    for (const [i, b] of [...who.children].entries()) b.setAttribute('aria-pressed', !!i === onlyMates());
  }
  function refresh() {
    list.replaceChildren(); below.replaceChildren();
    last = null; mark();
    if (pick) pick.parentNode.hidden = heute;
    if (heute) { paintDay(); return run(loadDaily, paintDay); }
    return run(() => call('GET', query(g, mode())));
  }
  const root = el('section', { className: 'board' }, el('h3', { textContent: 'Bestenliste' }), who, ...(tabs ? [tabs] : []), ...(pick ? [el('div', { className: 'lobby-opt' }, el('label', { htmlFor: 'board-mode', textContent: 'Modus' }), pick)] : []),
    list, below, status);
  root.refresh = () => { if (pick && seen.has(g.id)) pick.value = seen.get(g.id); return refresh(); };
  root.refresh();
  const onAccount = () => { if (!root.isConnected) return removeEventListener('plyon:konto', onAccount); refresh(); };
  addEventListener('plyon:konto', onAccount);
  let many = friends().friends.length; // neuer Freund: steht gleich mit drin
  const onFriends = () => { if (!root.isConnected) return removeEventListener('plyon:freunde', onFriends); const n = friends().friends.length; if (n !== many) { many = n; if (onlyMates()) refresh(); } };
  addEventListener('plyon:freunde', onFriends);
  return root;
}
