// Bestenlisten (games/bestenlisten.txt). Spiele melden am Ende { type: 'plyon:score', score, mode } an die Seite.
// Der Name steht erst in der Liste, wenn man ihn selbst eingetragen hat. Danach gehen neue Rekorde von alleine hinein.
import { LOCAL, call as ask, getName, read, setName, write } from './api.js';

const call = (method, path, body) => ask(method, path, body, 'Die Bestenliste ist gerade nicht erreichbar. Versuch es später noch mal.');
const query = (g, mode) => `scores?id=${encodeURIComponent(g.id)}&mode=${encodeURIComponent(mode)}`;
// Eigener Rekord je Liste auf diesem Gerät: { "id|modus": { score, sent } }
const mine = () => { const v = read('plyon.best'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
const keep = (g, mode, v) => write('plyon.best', { ...mine(), [`${g.id}|${mode}`]: v });
const joined = () => read('plyon.board') === true && !!getName();
const seen = new Map(); // zuletzt gespielter Modus je Spiel
export const hasBoard = g => !!g.board && !LOCAL;

function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; }
export function show(board, score) {
  if (!board.low) return score.toLocaleString('de');
  const s = Math.floor(score / 1000), two = n => String(n).padStart(2, '0');
  return `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${s >= 3600 ? two(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${two(s % 60)},${two(Math.floor(score % 1000 / 10))}`;
}
const words = (board, score) => `${show(board, score)}${board.low || score === 1 ? '' : ' ' + board.unit}`;
async function send(g, mode, score, name) {
  const r = await call('POST', 'scores', { id: g.id, mode, score, name });
  setName(name); write('plyon.board', true); keep(g, mode, { score, sent: true });
  return r;
}
const field = () => el('input', { maxLength: 20, value: getName(), autocomplete: 'nickname', placeholder: 'Spitzname', ariaLabel: 'Spitzname' });

// Punkte aus dem laufenden Spiel. stage: die Bühne, damit der Hinweis auch im Vollbild zu sehen ist.
export function report(g, data, stage) {
  if (!hasBoard(g)) return;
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
  const go = async name => {
    text.textContent = 'Wird eingetragen …';
    try {
      const { me } = await send(g, mode, score, name);
      box.replaceChildren(close, text); text.textContent = `Platz ${me.rank} in der Bestenliste: ${words(g.board, me.score)}`; later(5000);
    } catch (e) { text.textContent = e.message; if (!box.contains(input)) box.append(row); }
  };
  const input = field(), row = el('div', {}, input, el('button', { className: 'btn small gold', textContent: 'Eintragen' }));
  box.onsubmit = e => { e.preventDefault(); if (input.value.trim()) go(input.value.trim()); else input.focus(); };
  stage.append(box);
  if (joined()) return void go(getName());
  text.textContent = `Dein Rekord: ${words(g.board, score)}. In die Bestenliste? Deinen Spitznamen sehen alle.`;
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
  function paint({ top, me }) {
    list.replaceChildren(...top.map((s, i) => el('li', { className: s.mine ? 'mine' : '' }, el('b', { textContent: i + 1 }), el('span', { textContent: s.name }), el('b', { textContent: show(board, s.score) }))));
    const own = mine()[`${g.id}|${mode()}`], m = mode();
    below.replaceChildren();
    if (!top.length) below.append(el('p', { textContent: 'Hier steht noch keiner. Hol dir Platz 1!' }));
    if (me && !top.some(s => s.mine)) below.append(el('p', { textContent: `Du bist auf Platz ${me.rank}: ${words(board, me.score)}` }));
    if (me) below.append(el('button', { type: 'button', className: 'link', textContent: 'Mich austragen', onclick: () => run(async () => {
      const r = await call('DELETE', query(g, m)); write('plyon.board', false); if (own) keep(g, m, { ...own, sent: false }); return r;
    }) }));
    else if (own) {
      const input = field();
      below.append(el('form', { onsubmit: e => { e.preventDefault(); if (input.value.trim()) run(() => send(g, m, own.score, input.value.trim())); } },
        el('p', { textContent: `Dein Rekord: ${words(board, own.score)}. Deinen Spitznamen sehen alle.` }), el('div', {}, input, el('button', { className: 'btn small', textContent: 'Eintragen' }))));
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
  return root;
}
