// Bestenlisten (games/bestenlisten.txt). Spiele melden am Ende { type: 'plyon:score', score, mode } an die Seite.
// Mit Plyon Account gehen Rekorde von alleine unter dem Nutzernamen in die Liste, bis man sich austrägt. Ohne Account bleiben sie auf dem Gerät.
import { LOCAL, askLogin, call as ask, me, read, write } from './api.js';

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
const seen = new Map(); // zuletzt gespielter Modus je Spiel
export const hasBoard = g => !!g.board && !LOCAL;

function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; }
export function show(board, score) {
  if (!board.low) return score.toLocaleString('de');
  const s = Math.floor(score / 1000), two = n => String(n).padStart(2, '0');
  return `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${s >= 3600 ? two(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${two(s % 60)},${two(Math.floor(score % 1000 / 10))}`;
}
const words = (board, score) => `${show(board, score)}${board.low || score === 1 ? '' : ' ' + board.unit}`;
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

// Punkte aus dem laufenden Spiel. stage: die Bühne, damit der Hinweis auch im Vollbild zu sehen ist.
export function report(g, data, stage) {
  if (!hasBoard(g)) return;
  if (g.board.low) lows.add(g.id);
  adopt();
  const { board } = g, mode = board.modes ? String(data.mode ?? '') : '', score = Math.round(data.score);
  if (!(score >= 1 && score <= 1e9) || board.modes && !board.modes.some(m => m[0] === mode)) return;
  seen.set(g.id, mode);
  const old = mine()[`${g.id}|${mode}`];
  if (old && (board.low ? score >= old.score : score <= old.score)) return;
  keep(g, mode, { score, sent: false });
  note(g, mode, score, stage);
}
function note(g, mode, score, stage) {
  stage.querySelector('.score-note')?.remove();
  let timer = 0;
  const text = el('p', { role: 'status' }), close = el('button', { type: 'button', className: 'note-close', textContent: '×', ariaLabel: 'Schließen' }), box = el('form', { className: 'score-note' }, close, text);
  const back = () => { box.remove(); stage.querySelector('iframe')?.focus(); }, later = ms => { clearTimeout(timer); timer = setTimeout(() => { if (box.contains(document.activeElement)) back(); else box.remove(); }, ms); };
  close.onclick = back;
  const go = async () => {
    text.textContent = 'Wird eingetragen …';
    try {
      const { me: place } = await send(g, mode, score);
      box.replaceChildren(close, text); text.textContent = `Platz ${place.rank} in der Bestenliste: ${words(g.board, place.score)}`; later(5000);
    } catch (e) { text.textContent = e.message; if (!box.contains(row)) box.append(row); }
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
  if (joined()) return void go();
  text.textContent = `Dein Rekord: ${words(g.board, score)}. ${me() ? 'In die Bestenliste? Deinen Nutzernamen sehen alle.' : 'Mit Plyon Account kommst du damit in die Bestenliste.'}`;
  box.append(row);
}

// Abschnitt in der Spielebox. refresh() lädt neu, zum Beispiel nach einer Runde.
export function section(g) {
  const { board } = g, list = el('ol'), below = el('div', { className: 'board-me' }), status = el('p', { className: 'status', role: 'status' });
  const pick = board.modes && el('select', { id: 'board-mode', onchange: () => refresh() }, ...board.modes.map(([value, textContent]) => el('option', { value, textContent })));
  const mode = () => pick ? pick.value : '';
  let turn = 0;
  async function run(job) {
    const now = ++turn; status.textContent = '';
    try { const r = await job(); if (now === turn) paint(r); } catch (e) { if (now === turn) status.textContent = e.message; }
  }
  function paint({ top, me: place }) {
    list.replaceChildren(...top.map((s, i) => el('li', { className: s.mine ? 'mine' : '' }, el('b', { textContent: i + 1 }), el('span', { textContent: s.name }), el('b', { textContent: show(board, s.score) }))));
    if (board.low) lows.add(g.id);
    adopt();
    const own = mine()[`${g.id}|${mode()}`], m = mode();
    below.replaceChildren();
    if (!top.length) below.append(el('p', { textContent: 'Hier steht noch keiner. Hol dir Platz 1!' }));
    if (place && !top.some(s => s.mine)) below.append(el('p', { textContent: `Du bist auf Platz ${place.rank}: ${words(board, place.score)}` }));
    if (place) below.append(el('button', { type: 'button', className: 'link', textContent: 'Mich austragen', onclick: () => run(async () => {
      const r = await call('DELETE', query(g, m)); write('plyon.board', false); if (own) keep(g, m, { ...own, sent: false }); return r;
    }) }));
    else if (own) {
      const a = me();
      below.append(el('form', { onsubmit: e => { e.preventDefault(); if (me()) run(() => send(g, m, own.score)); else askLogin(); } },
        el('p', { textContent: `Dein Rekord: ${words(board, own.score)}. ${a ? 'Deinen Nutzernamen sehen alle.' : 'Zum Eintragen brauchst du einen Plyon Account.'}` }), el('div', {}, el('button', { className: 'btn small', textContent: a ? 'Eintragen' : 'Anmelden' }))));
    }
  }
  function refresh() {
    list.replaceChildren(); below.replaceChildren();
    return run(() => call('GET', query(g, mode())));
  }
  const root = el('section', { className: 'board' }, el('h3', { textContent: 'Bestenliste' }), ...(pick ? [el('div', { className: 'lobby-opt' }, el('label', { htmlFor: 'board-mode', textContent: 'Modus' }), pick)] : []),
    list, below, status);
  root.refresh = () => { if (pick && seen.has(g.id)) pick.value = seen.get(g.id); return refresh(); };
  root.refresh();
  const onAccount = () => { if (!root.isConnected) return removeEventListener('plyon:konto', onAccount); refresh(); };
  addEventListener('plyon:konto', onAccount);
  return root;
}
