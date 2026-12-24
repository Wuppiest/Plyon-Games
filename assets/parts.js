// Bausteine für beide Bereiche: Sterne und Kommentare, Einstellungen, Angaben zum Spiel.
import { LOCAL, addComment, askLogin, getReview, me, removeComment, reportComment, setStars } from './reviews.js';
import { isFav, options } from './data.js';

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const touch = matchMedia('(hover: none) and (pointer: coarse)');
export function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids); return n;
}
export const PIXEL_STAR = '<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true"><path class="star-edge" d="M5 0h2v1h1v2h4v3h-1v1h-1v2h1v3H8v-1H4v1H1V9h1V7H1V6H0V3h4V1h1z"/><path class="star-in" d="M5 1h2v3h4v1h-1v1H9v3h1v2H8v-1H7V9H5v1H4v1H2V9h1V6H2V5H1V4h4z"/></svg>';
export const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="star-in" d="M12 2.8l2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3L2.8 9.5l6.4-.9z"/></svg>';

// Stern in der Spielleiste, im Regal und auf der Seite zum Spiel
export function paintFav(btn, g, star) {
  btn.innerHTML = star;
  btn.setAttribute('aria-pressed', isFav(g));
  btn.setAttribute('aria-label', `${g.title} als Favorit`);
}

export const players = g => g.online ? `1 ${Object.keys(g.online).length > 1 ? 'bis' : 'oder'} ${Object.keys(g.online).at(-1)} Spieler` : g.mp || g.category === 'Gegen den Bot' ? 'Du gegen Computer' : '1 Spieler';
export const stars = ([average, n]) => `${average.toLocaleString('de')} von 5 Sternen, ${n === 1 ? '1 Bewertung' : `${n} Bewertungen`}`;

// star: Zeichnung für die Sterne, hop: Bewegung beim Antippen, onRated(game, [Sterne, Anzahl])
export function reviews(g, { star, hop, onRated }) {
  const row = el('div', { className: 'rate', role: 'group', ariaLabel: 'Deine Bewertung' });
  const verdict = el('span', { className: 'verdict' }), average = el('p', { className: 'average' }), status = el('p', { className: 'status', role: 'status' });
  const list = el('ul', { className: 'comments' }), more = el('button', { type: 'button', className: 'btn small', textContent: 'Ältere zeigen', hidden: true });
  const text = el('textarea', { id: 'comment', maxLength: 300, rows: 2, placeholder: 'Wie findest du das Spiel?' });
  const send = el('button', { className: 'btn small', textContent: LOCAL ? 'Speichern' : 'Abschicken', type: 'submit', disabled: true });
  let busy = false;
  const run = async (job, done) => {
    if (busy) return;
    busy = true; check(); status.textContent = '';
    try { const r = await job(); if (r) paint(r); done?.(); } catch (e) { console.error(e); status.textContent = e.message; }
    busy = false; check();
  };
  const check = () => { send.disabled = busy || !text.value.trim(); };
  const btns = [1, 2, 3, 4, 5].map(n => {
    const b = el('button', { type: 'button', innerHTML: star, ariaLabel: n === 1 ? '1 Stern' : `${n} Sterne` });
    b.onclick = () => {
      light(n); // sofort zeigen, der Server braucht einen Moment
      run(() => setStars(g.id, n)).then(() => light(mine));
      if (!calm.matches) btns.slice(0, n).forEach((x, i) => x.animate(hop[0], { ...hop[1], delay: i * 40 }));
    };
    return b;
  });
  row.append(...btns);
  let mine = 0;
  function light(n) {
    btns.forEach((b, i) => { b.classList.toggle('on', i < n); b.setAttribute('aria-pressed', i + 1 === n); });
    verdict.textContent = n ? `${n} von 5` : 'Noch nicht bewertet';
  }
  const entry = c => el('li', {},
    ...(c.name ? [el('strong', { textContent: c.name })] : []),
    el('p', { textContent: c.text }),
    el('time', { textContent: new Date(c.at).toLocaleDateString('de', { day: 'numeric', month: 'long', year: 'numeric' }) }),
    c.mine ? el('button', { type: 'button', className: 'link', textContent: 'Löschen', onclick: () => run(() => removeComment(g.id, c.id), () => text.focus({ preventScroll: true })) })
      : el('button', { type: 'button', className: 'link', textContent: 'Melden', onclick: e => { const b = e.currentTarget; run(() => reportComment(c.id).then(() => null), () => { b.textContent = 'Gemeldet'; b.disabled = true; }); } }));
  function paint(r, add) {
    mine = r.stars; light(mine);
    average.textContent = r.count ? stars([r.average, r.count]) : 'Noch keine Bewertungen. Mach du den Anfang!';
    if (!add) { list.replaceChildren(); onRated(g, r.count ? [r.average, r.count] : null); }
    list.append(...r.comments.map(entry));
    more.hidden = !r.more; more.onclick = () => run(async () => { paint(await getReview(g.id, r.comments.at(-1).id), true); });
  }
  text.oninput = check;
  const form = el('form', { onsubmit: e => {
    e.preventDefault();
    if (!send.disabled) run(() => addComment(g.id, text.value.trim()), () => { text.value = ''; });
  } }, el('label', { htmlFor: 'comment', textContent: 'Kommentar' }), text, send), as = el('p', { className: 'local' });
  // Kommentieren geht mit Plyon Account, der Nutzername steht dann von alleine dabei
  const guest = el('div', { className: 'guest' }, el('p', { textContent: 'Zum Kommentieren brauchst du einen Plyon Account.' }), el('button', { type: 'button', className: 'btn small', textContent: 'Anmelden oder Account erstellen', onclick: askLogin }));
  const who = () => { const a = me(); form.hidden = !LOCAL && !a; guest.hidden = LOCAL || !!a; as.hidden = !a; as.textContent = a ? `Du schreibst als ${a.nick}.` : ''; };
  form.prepend(as); who(); light(0); run(() => getReview(g.id));
  const onAccount = () => { if (!root.isConnected) return removeEventListener('plyon:konto', onAccount); who(); run(() => getReview(g.id)); };
  addEventListener('plyon:konto', onAccount);
  const note = el('p', { className: 'local' }, LOCAL ? 'Sterne und Kommentare siehst bisher nur du, auf diesem Gerät.' : 'Kommentare sehen alle. Schreib nichts Privates rein. ');
  if (!LOCAL) note.append(el('a', { href: 'datenschutz.html', textContent: 'Datenschutz' }));
  const root = el('section', { className: 'reviews' }, ...(LOCAL ? [] : [el('h3', { textContent: 'Bewertungen' }), average]),
    el('h3', { textContent: 'Deine Bewertung' }), el('div', { className: 'rate-row' }, row, verdict), form, guest, status, note, list, more);
  return root;
}

// Einstellungen für das Spiel alleine (games/optionen.txt), merkt sich dieses Gerät
export function settings(g) {
  const now = options.get(g), words = v => typeof v === 'boolean' ? (v ? 'Ja' : 'Nein') : String(v).replace(/^./, c => c.toUpperCase());
  return el('section', { className: 'sheet-set' }, el('h3', { textContent: g.online ? 'Einstellungen, wenn du alleine spielst' : 'Einstellungen' }), ...g.options.map(o => {
    const id = `opt-${o.key}`, f = el('select', { id, onchange: () => options.set(g, o.key, o.values[f.selectedIndex]) }, ...o.values.map(v => el('option', { textContent: words(v) })));
    f.selectedIndex = o.values.indexOf(now[o.key]);
    return el('div', { className: 'lobby-opt' }, el('label', { htmlFor: id, textContent: o.name }), f);
  }));
}
