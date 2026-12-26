// Plyon Account: Kreis oben rechts mit Pop-up (Anmelden, Account erstellen, Angaben ändern). Schritt für Schritt, jede Seite schiebt sich weiter.
// Ein Operator hat darin auch den Knopf zur Verwaltung (leitung.js). Wer angemeldet ist, weiß api.js.
import { call, keepAccount, me, signIn, signOut } from './api.js';
import { area } from './areas.js';
import { popIn, popOut } from './bewegung.js';
import { openLead } from './leitung.js';
import { APPLE, KINDS, bells, choose, probe, turnOff, turnOn, wants } from './meldungen.js';
import { calm, el } from './parts.js';
import { finish as saveAll, forget, saveNow, status as saved } from './staende.js';
import { when } from './standfrage.js';

const FIGURES = 'gipfelruf lichtgaertner kernschutz farbflut ofenmaus plaetzchenwirbel bibergraben dachsbau wuergranke pilzpost porzellanmaske schollensprung werbinich funkenbrecher kadaverkante'.split(' ');
const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.500" r="4"/><path d="M4.500 20.500c.8-4 3.700-6 7.500-6s6.700 2 7.500 6"/></svg>';
const LIMIT = 28_000; // so lang darf ein Bild als Text sein, der Server nimmt 30000

// Profilbild, sonst der erste Buchstabe. a: { nick, pic }
export function face(a, className = '') {
  const n = el('span', { className: `face ${className}` });
  if (a?.pic) n.append(el('img', { src: a.pic, alt: '', draggable: false }));
  else if (a) n.textContent = [...a.nick][0].toUpperCase();
  else n.innerHTML = PERSON;
  return n;
}

// shut(): Ohne Account geht hier nichts. Dann steht das Pop-up fest auf der Seite, bis man angemeldet ist (app.js, Klasse "zu").
export function createAccount({ corner, shut }) {
  let panel = null, asked = false, page = null;

  function paint() {
    const a = me();
    corner.hidden = false; corner.replaceChildren(face(a));
    corner.setAttribute('aria-label', a ? `Dein Account: ${a.nick}` : 'Anmelden oder Account erstellen'); corner.title = a ? a.nick : 'Anmelden';
  }
  // Der Stand vom Server gilt: Name oder Rechte können sich woanders geändert haben
  async function renew() {
    if (!me()) return;
    try { const a = await call('GET', 'account'); if (JSON.stringify(a) !== JSON.stringify(me())) keepAccount(a); } catch (e) { console.warn(e.message); }
  }

  /* Pop-up */
  function open() {
    if (panel?.isConnected && !panel.hidden) return;
    if (!panel) {
      const stage = el('div', { className: 'konto-stage' });
      panel = el('div', { className: 'konto', role: 'dialog', ariaLabel: 'Plyon Account', tabIndex: -1 }, el('button', { type: 'button', className: 'konto-x', ariaLabel: 'Schließen', textContent: '×', onclick: () => close() }), stage);
      panel.stage = stage;
      panel.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') close(); };
      document.body.append(panel);
      const w = !me() && kept(); if (w) draft = w;
      show(me() ? overview : w ? code : start);
    }
    panel.hidden = false; corner.setAttribute('aria-expanded', 'true');
    if (page === overview) { show(overview); renew(); }
    popIn(panel);
    (panel.querySelector('.konto-page:not([inert]) input:not([disabled])') ?? panel.querySelector('.konto-x')).focus({ preventScroll: true });
  }
  // Angefangenes bleibt stehen, falls man nur daneben getippt hat
  function close() {
    if (!panel || panel.hidden || shut()) return;
    const inside = panel.contains(document.activeElement);
    popOut(panel); panel.hidden = true; asked = false; corner.setAttribute('aria-expanded', 'false');
    if (inside) corner.focus({ preventScroll: true });
  }
  addEventListener('pointerdown', e => { if (panel && !panel.hidden && !panel.contains(e.target) && !corner.contains(e.target)) close(); }, true);
  corner.onclick = () => panel && !panel.hidden ? close() : open();

  // Nächste Seite: build() liefert den Inhalt, dir 1 schiebt weiter, -1 zurück
  function show(build, dir = 0) {
    page = build;
    const { stage } = panel, old = stage.querySelector('.konto-page:not([inert])'), next = el('div', { className: 'konto-page' }, ...build());
    const from = stage.offsetHeight;
    for (const n of stage.querySelectorAll('.konto-page[inert]')) n.remove();
    stage.append(next); panel.scrollTop = 0;
    if (!old) return;
    if (!dir || calm.matches || panel.hidden || !next.animate) old.remove();
    else {
      old.inert = true;
      const how = { duration: 300, easing: area() === 'arcade' ? 'steps(8)' : 'cubic-bezier(.4,0,.15,1)', fill: 'both' };
      stage.classList.add('moving');
      stage.animate({ height: [from + 'px', next.offsetHeight + 'px'] }, { ...how, fill: 'none' });
      old.animate({ transform: ['none', `translateX(${-100 * dir}%)`] }, how);
      const run = next.animate({ transform: [`translateX(${100 * dir}%)`, 'none'] }, { ...how, fill: 'none' });
      run.onfinish = run.oncancel = () => { old.remove(); if (!stage.querySelector('.konto-page[inert]')) stage.classList.remove('moving'); };
    }
    if (dir) (next.querySelector('input:not([disabled],[type=file],.sr)') ?? next.querySelector('h2') ?? panel).focus({ preventScroll: true });
  }

  const head = (text, back) => el('div', { className: 'konto-head' }, ...(back ? [el('button', { type: 'button', className: 'konto-back', ariaLabel: 'Zurück', onclick: back }, '')] : []), el('h2', { tabIndex: -1, textContent: text }));
  const note = text => el('p', { className: 'konto-note', textContent: text });
  function field(label, props) {
    const input = el('input', { required: true, ...props }), kids = [input];
    if (props.type === 'password') {
      const eye = el('button', { type: 'button', className: 'konto-eye', textContent: 'Zeigen', onclick: () => { const on = input.type === 'password'; input.type = on ? 'text' : 'password'; eye.textContent = on ? 'Verbergen' : 'Zeigen'; input.focus(); } });
      kids.push(eye);
    }
    const box = el('label', {}, el('span', { textContent: label }), el('span', { className: 'konto-in' }, ...kids));
    box.input = input; return box;
  }
  // Seite mit Formular: job() darf warten und bei einem Fehler werfen, der steht dann unter den Feldern
  function form(fields, label, job, below = []) {
    const status = el('p', { className: 'status', role: 'alert' }), btn = el('button', { className: 'btn gold', type: 'submit', textContent: label });
    return el('form', { noValidate: true, onsubmit: async e => {
      e.preventDefault();
      if (btn.disabled) return;
      const empty = fields.find(f => f.input && !f.input.value.trim());
      if (empty) { status.textContent = `Bitte ausfüllen: ${empty.firstChild.textContent}`; return empty.input.focus(); }
      btn.disabled = true; status.textContent = '';
      try { await job(); } catch (x) { status.textContent = x.message; }
      btn.disabled = false;
    } }, ...fields, status, ...below, btn);
  }
  const steps = (n, of) => el('div', { className: 'konto-steps', role: 'img', ariaLabel: `Schritt ${n} von ${of}` }, ...Array.from({ length: of }, (_, i) => el('i', { className: i < n ? 'on' : '' })));

  /* Anmelden und erstellen */
  let draft = {};
  const start = () => [head(shut() ? 'Willkommen bei Plyon Games' : 'Plyon Account'), note(location.hash.startsWith('#raum=') ? 'Du bist in einen Raum eingeladen. Melde dich an, dann geht es direkt hinein.' : 'Über 100 Spiele, alleine oder mit Freunden. Zum Spielen brauchst du einen Account, er kostet nichts.'),
    el('div', { className: 'konto-pick' }, el('button', { type: 'button', className: 'btn gold', textContent: 'Bei Plyon anmelden', onclick: () => show(login, 1) }), el('button', { type: 'button', className: 'btn', textContent: 'Plyon Account erstellen', onclick: () => show(name, 1) })), ...(shut() ? [el('p', { className: 'konto-note low' }, el('a', { href: 'datenschutz.html', textContent: 'Datenschutz' }))] : [])];
  const device = () => { try { return JSON.parse(localStorage.getItem('plyon.key')) ?? ''; } catch { return ''; } }; // damit die alten Einträge aus diesem Browser mitkommen

  function login() {
    const email = field('E-Mail', { type: 'email', name: 'email', autocomplete: 'username', inputMode: 'email', maxLength: 120, value: draft.email ?? '' }), pass = field('Passwort', { type: 'password', name: 'password', autocomplete: 'current-password', maxLength: 200 });
    return [head('Anmelden', () => show(start, -1)), form([email, pass], 'Anmelden', async () => {
      const who = email.input.value.trim(), password = pass.input.value;
      sent(await call('POST', 'account/login', { email: who, password, device: device() }, undefined, 25_000), 'login', { login: who, password });
    }), note('Passwort vergessen? Dann kann dir der Betreiber ein neues geben.')];
  }
  function name() {
    const first = field('Vorname', { name: 'given-name', autocomplete: 'given-name', maxLength: 40, value: draft.first ?? '' }), last = field('Nachname', { name: 'family-name', autocomplete: 'family-name', maxLength: 40, value: draft.last ?? '' });
    return [steps(1, 4), head('Wie heißt du?', () => show(start, -1)), note('Dein echter Name. Den sieht nur der Betreiber von Plyon, für alle anderen zählt dein Nutzername.'), form([first, last], 'Weiter', () => {
      draft = { ...draft, first: first.input.value.trim(), last: last.input.value.trim() }; show(mail, 1);
    })];
  }
  function mail() {
    const email = field('E-Mail', { type: 'email', name: 'email', autocomplete: 'email', inputMode: 'email', maxLength: 120, value: draft.email ?? '' });
    return [steps(2, 4), head('Deine E-Mail', () => show(name, -1)), note('Damit meldest du dich später an.'), form([email], 'Weiter', async () => {
      await call('POST', 'account/check', { email: email.input.value }); draft.email = email.input.value.trim(); show(secret, 1);
    })];
  }
  const twice = (a, b) => { if ([...a.input.value].length < 8) { a.input.focus(); throw new Error('Das Passwort braucht mindestens 8 Zeichen'); } if (a.input.value !== b.input.value) { b.input.focus(); throw new Error('Die beiden Passwörter sind nicht gleich'); } };
  const owner = () => el('input', { className: 'sr', type: 'email', name: 'email', autocomplete: 'username', value: draft.email ?? me()?.email ?? '', tabIndex: -1, ariaHidden: 'true', readOnly: true }); // für Passwort-Manager
  function secret() {
    const a = field('Passwort', { type: 'password', name: 'new-password', autocomplete: 'new-password', maxLength: 200 }), b = field('Passwort wiederholen', { type: 'password', name: 'repeat', autocomplete: 'new-password', maxLength: 200 });
    return [steps(3, 4), head('Such dir ein Passwort aus', () => show(mail, -1)), note('Mindestens 8 Zeichen. Nimm keins, das du woanders benutzt.'), form([owner(), a, b], 'Weiter', () => { twice(a, b); draft.password = a.input.value; show(nick, 1); })];
  }
  function nick() {
    const n = field('Nutzername', { name: 'nickname', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, maxLength: 20, value: draft.nick ?? '' });
    const more = el('p', { className: 'konto-note' }, 'Wir speichern deine Angaben, damit dein Account funktioniert. Mehr dazu unter ', el('a', { href: 'datenschutz.html', target: '_blank', textContent: 'Datenschutz' }), '.');
    return [steps(4, 4), head('Dein Nutzername', () => show(secret, -1)), note('So sehen dich alle bei Kommentaren, in Bestenlisten und in Räumen.'), form([n], 'Account erstellen', async () => {
      draft.nick = n.input.value.trim();
      sent(await call('POST', 'account/register', { first: draft.first, last: draft.last, email: draft.email, password: draft.password, nick: draft.nick, device: device() }, undefined, 25_000), 'new');
    }, [more])];
  }
  /* Bestätigungscode. Die Seite kommt nur, wenn die Codes unter /admin eingeschaltet sind. Sonst schickt der Server statt des Zettels (ticket) gleich die Anmeldung. */
  const WAIT = 'plyon.code'; // Wer am Handy zur Mail-App wechselt, soll danach nicht von vorne anfangen müssen, falls der Browser die Seite neu lädt
  const keep = v => { try { if (v) sessionStorage.setItem(WAIT, JSON.stringify(v)); else sessionStorage.removeItem(WAIT); } catch { /* gesperrt */ } };
  const kept = () => { try { const v = JSON.parse(sessionStorage.getItem(WAIT)); return v?.until > Date.now() ? v : null; } catch { return null; } };
  function sent(r, kind, more = {}) {
    draft = { ...draft, ...more, kind, email: r.email, ticket: r.ticket, fix: r.fix };
    if (r.token) return finish(r);
    if (kind !== 'mail') keep({ kind, email: r.email, ticket: r.ticket, until: Date.now() + 600_000 });
    show(code, 1);
  }
  function finish(done) {
    const { kind } = draft, away = shut() || (asked && kind === 'login'); draft = {}; keep(null);
    signIn(done); show(overview, away ? 0 : 1);
    if (away) close();
  }
  function code() {
    const { kind, email } = draft, before = { new: () => show(draft.nick ? mail : start, -1), login: () => show(login, -1), mail: () => show(newMail, -1) }[kind], cells = Array.from({ length: 6 }, () => el('i', { ariaHidden: 'true' }));
    const top = [...(kind === 'new' ? [steps(4, 4)] : []), head('Bestätigungscode', () => { keep(null); before(); })];
    const input = el('input', { name: 'code', inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 12, required: true }), box = el('label', { className: 'konto-code' }, el('span', { className: 'sr', textContent: 'Code' }), ...cells, input);
    box.input = input;
    const draw = () => { const v = input.value; cells.forEach((c, i) => { c.textContent = v[i] ?? ''; c.className = document.activeElement === input && i === Math.min(v.length, 5) ? 'on' : ''; }); };
    input.oninput = () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); draw(); if (input.value.length === 6) f.requestSubmit(); };
    input.onfocus = input.onblur = draw;
    const f = form([box], 'Bestätigen', async () => {
      const mine = draft;
      if (input.value.length < 6) { input.focus(); throw new Error('Der Code hat 6 Ziffern'); }
      try {
        const r = await call('POST', 'account/code', { ticket: mine.ticket, code: input.value, device: device() });
        if (draft !== mine) return;
        if (kind === 'mail') { draft = {}; keepAccount(r.account); show(overview, 1); } else finish(r);
      } catch (e) { input.value = ''; draw(); input.focus({ preventScroll: true }); throw e; }
    });
    const again = el('button', { type: 'button', className: 'link', textContent: 'Neuen Code schicken', onclick: async () => {
      const status = f.querySelector('.status'); again.disabled = true; status.textContent = '';
      try { await call('POST', 'account/again', { ticket: draft.ticket }, undefined, 25_000); status.textContent = 'Ein neuer Code ist unterwegs.'; if (kind !== 'mail') keep({ kind, email, ticket: draft.ticket, until: Date.now() + 600_000 }); } catch (e) { status.textContent = e.message; }
      again.disabled = false; input.focus({ preventScroll: true });
    } });
    return [...top, note(`Wir haben einen Code an ${email} geschickt. Er gilt 10 Minuten. Nichts da? Schau auch im Spam-Ordner nach.`), f,
      el('div', { className: 'konto-foot' }, again, ...(draft.fix && draft.password ? [el('button', { type: 'button', className: 'link', textContent: 'Adresse falsch?', onclick: () => show(address, 1) })] : []))];
  }
  // Tippfehler in einer Adresse, die noch nie bestätigt wurde
  function address() {
    const m = field('Richtige E-Mail', { type: 'email', autocomplete: 'email', inputMode: 'email', maxLength: 120 });
    return [head('E-Mail berichtigen', () => show(code, -1)), note('Der Code geht dann an diese Adresse, und du meldest dich ab jetzt damit an.'), form([m], 'Code schicken', async () => {
      sent(await call('POST', 'account/login', { email: draft.login, password: draft.password, to: m.input.value, device: device() }, undefined, 25_000), 'login');
    })];
  }

  /* Mein Account */
  function overview() {
    const a = me();
    if (!a) return start();
    const row = (label, value, btn, go) => el('div', { className: 'konto-row' }, el('div', {}, el('span', { textContent: label }), el('strong', { textContent: value })), el('button', { type: 'button', className: 'btn small', textContent: btn, onclick: go }));
    const copy = async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(a.gid); b.textContent = 'Kopiert'; } catch { b.textContent = 'Geht nicht'; } setTimeout(() => { b.textContent = 'ID kopieren'; }, 1600); };
    return [el('div', { className: 'konto-me' }, el('button', { type: 'button', className: 'konto-pic', ariaLabel: 'Profilbild ändern', onclick: () => show(picture, 1) }, face(a, 'big')), el('button', { type: 'button', className: 'link', textContent: 'Profilbild ändern', onclick: () => show(picture, 1) })),
      row('Nutzername', a.nick, 'Nutzername ändern', () => show(newNick, 1)), row('E-Mail', a.email, 'E-Mail ändern', () => show(newMail, 1)), row('Passwort', '••••••••', 'Passwort ändern', () => show(newPass, 1)), row('Plyon ID', a.gid, 'ID kopieren', copy), stand(row), row('Benachrichtigungen', bells() === 'an' ? 'An' : 'Aus', 'Einstellen', () => show(alerts, 1)),
      ...(a.op ? [el('button', { type: 'button', className: 'btn konto-lead', textContent: 'Verwaltung öffnen', onclick: () => { close(); openLead(corner); } })] : []),
      el('div', { className: 'konto-foot' }, el('button', { type: 'button', className: 'link', textContent: 'Abmelden', onclick: async e => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Wird gesichert …'; await saveAll(); try { await call('POST', 'account/logout', {}); } catch (e) { console.warn(e.message); } signOut(); } }),
        ...(a.op ? [] : [el('button', { type: 'button', className: 'link', textContent: 'Account löschen', onclick: () => show(remove, 1) })]))];
  }
  // Spielstände im Account: Wann zuletzt abgeglichen? Bleibt aktuell, solange die Zeile zu sehen ist
  function stand(row) {
    const n = row('Spielstände', '', 'Jetzt sichern', () => saveNow().catch(() => {})), text = n.querySelector('strong'), btn = n.querySelector('button');
    const draw = () => {
      if (!n.isConnected && text.textContent) return removeEventListener('plyon:stand', draw);
      const s = saved(); btn.disabled = s.busy;
      text.textContent = s.busy ? 'Wird gesichert …' : s.error ? 'Gerade nicht gesichert' : s.at ? `Gesichert ${when(s.at)}` : 'Noch nicht gesichert';
    };
    draw(); addEventListener('plyon:stand', draw); return n;
  }
  // Benachrichtigungen auf diesem Gerät, wenn Plyon Games zu ist (meldungen.js)
  function alerts() {
    const said = el('p', { className: 'status', role: 'status' }), state = bells(), top = head('Benachrichtigungen', back);
    const say = (text, good) => { said.textContent = text; said.classList.toggle('good', !!good); };
    // stay: Die Seite bleibt, sonst zeigt sie danach den neuen Stand
    const act = (label, className, job, stay) => { const b = el('button', { type: 'button', className, textContent: label, onclick: async () => {
      b.disabled = true; say('');
      try { await job(); if (!stay && page === alerts) return show(alerts); } catch (e) { if (page === alerts && bells() !== state) return show(alerts); say(e.message); }
      b.disabled = false;
    } }); return b; };
    if (state === 'app') return [top, note('Auf iPhone und iPad geht das nur, wenn Plyon Games auf deinem Home-Bildschirm liegt. Das dauert keine Minute:'), el('ol', { className: 'konto-how' }, ...['Tipp in Safari auf Teilen, das Quadrat mit dem Pfeil nach oben. Siehst du es nicht, steckt es hinter den drei Punkten.', 'Wähl „Zum Home-Bildschirm“ und dann „Hinzufügen“.', 'Öffne Plyon Games vom Home-Bildschirm und melde dich dort einmal an. Deine Spielstände kommen mit.', 'Tipp wieder oben rechts auf dein Bild und schalte die Benachrichtigungen ein.'].map(t => el('li', { textContent: t })))];
    if (state === 'nie') return [top, note(APPLE ? 'Die Software auf deinem iPhone oder iPad ist dafür zu alt. Ab Version 16.4 klappt es, das Update findest du in den Einstellungen unter Allgemein, Softwareupdate.' : 'Dieser Browser kann das leider nicht, oder du bist im privaten Modus. Nimm eine neue Version von Chrome, Edge, Firefox oder Safari.')];
    if (state === 'gesperrt') return [top, note(APPLE ? 'Benachrichtigungen von Plyon Games sind auf diesem Gerät verboten. Erlaube sie in den Einstellungen unter Mitteilungen, Plyon Games. Danach schaltest du sie hier ein.' : 'Dein Browser blockiert Benachrichtigungen von Plyon Games. Tipp oben neben der Adresse auf das Symbol für die Website-Einstellungen, erlaube sie dort und lad die Seite neu.')];
    if (state === 'aus') return [top, note('Du bekommst Bescheid, wenn dir jemand schreibt, dich herausfordert oder zum Spielen einlädt, auch wenn Plyon Games zu ist.'), said, act('Einschalten', 'btn gold konto-wide', turnOn)];
    return [top, note('Auf diesem Gerät an. Solange du Plyon Games vor dir hast, kommt keine.'), ...KINDS.map(([kind, label]) => {
      const box = el('input', { type: 'checkbox', checked: wants(kind), onchange: async () => { box.disabled = true; say(''); try { await choose(kind, box.checked); say('Gespeichert.', true); } catch (e) { box.checked = !box.checked; say(e.message); } box.disabled = false; } });
      return el('label', { className: 'konto-check' }, el('span', { textContent: label }), box);
    }), said, act('Probe schicken', 'btn konto-wide', async () => { await probe(); say('Ist unterwegs. Kommt nichts an, schau nach, ob dein Gerät auf „Nicht stören“ steht.', true); }, true), el('div', { className: 'konto-foot mid' }, act('Ausschalten', 'link', turnOff))];
  }
  const back = () => show(overview, -1), save = async body => { keepAccount(await call('PUT', 'account', body)); back(); };
  function newNick() {
    const n = field('Neuer Nutzername', { autocomplete: 'off', autocapitalize: 'none', spellcheck: false, maxLength: 20, value: me().nick });
    return [head('Nutzername ändern', back), note('Bei deinen alten Kommentaren und Rekorden steht dann auch der neue.'), form([n], 'Speichern', () => save({ nick: n.input.value.trim() }))];
  }
  const now = () => field('Dein Passwort', { type: 'password', autocomplete: 'current-password', maxLength: 200 });
  function newMail() {
    const m = field('Neue E-Mail', { type: 'email', autocomplete: 'email', inputMode: 'email', maxLength: 120 }), p = now();
    return [head('E-Mail ändern', back), form([m, p], 'Weiter', async () => {
      const r = await call('PUT', 'account', { email: m.input.value, password: p.input.value }, undefined, 25_000);
      if (r.ticket) sent(r, 'mail'); else { keepAccount(r); back(); }
    })];
  }
  function newPass() {
    const p = now(), a = field('Neues Passwort', { type: 'password', autocomplete: 'new-password', maxLength: 200 }), b = field('Neues Passwort wiederholen', { type: 'password', autocomplete: 'new-password', maxLength: 200 });
    return [head('Passwort ändern', back), note('Mindestens 8 Zeichen. Auf anderen Geräten musst du dich danach neu anmelden.'), form([owner(), p, a, b], 'Speichern', () => { twice(a, b); return save({ password: p.input.value, pass: a.input.value }); })];
  }
  function remove() {
    const p = now();
    return [head('Account löschen', back), note('Damit verschwinden auch deine Kommentare, Sterne, Rekorde und die Spielstände im Account. Das lässt sich nicht zurückholen.'), form([p], 'Endgültig löschen', async () => { await call('POST', 'account/delete', { password: p.input.value }); forget(); signOut(); })];
  }

  /* Profilbild: eine Figur aus den Spielen oder ein eigenes Bild, quadratisch und klein gerechnet */
  function picture() {
    const status = el('p', { className: 'status', role: 'alert' }), file = el('input', { type: 'file', accept: 'image/*', className: 'sr', tabIndex: -1 });
    const take = async src => {
      if (grid.inert) return;
      grid.inert = true; status.textContent = '';
      try { await save({ pic: await shrink(src) }); } catch (e) { status.textContent = e.message; }
      grid.inert = false;
    };
    file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) { const url = URL.createObjectURL(f); take(url).finally(() => URL.revokeObjectURL(url)); } };
    const grid = el('div', { className: 'konto-grid' }, el('button', { type: 'button', className: 'own', onclick: () => file.click() }, el('span', { textContent: 'Eigenes Bild' })),
      ...FIGURES.map((f, i) => el('button', { type: 'button', ariaLabel: `Figur ${i + 1}`, onclick: () => take(`assets/profil/${f}.webp`) }, el('img', { src: `assets/profil/${f}.webp`, alt: '', draggable: false }))));
    return [head('Profilbild ändern', back), grid, file, status, ...(me().pic ? [el('button', { type: 'button', className: 'link', textContent: 'Bild entfernen', onclick: async () => { try { await save({ pic: '' }); } catch (e) { status.textContent = e.message; } } })] : [])];
  }
  async function shrink(src) {
    const img = new Image(); img.src = src;
    try { await img.decode(); } catch { throw new Error('Dieses Bild lässt sich nicht öffnen. Nimm ein anderes.'); }
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) throw new Error('Dieses Bild lässt sich nicht öffnen. Nimm ein anderes.');
    for (const size of [224, 176, 128]) {
      const cv = el('canvas', { width: size, height: size }), g = cv.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.imageSmoothingQuality = 'high';
      g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      for (const q of [.86, .74, .6]) { const out = cv.toDataURL('image/jpeg', q); if (out.length < LIMIT) return out; }
    }
    throw new Error('Dieses Bild ist zu groß. Nimm ein anderes.');
  }

  let was = me()?.gid;
  addEventListener('plyon:konto', () => {
    paint();
    const is = me()?.gid;
    if (panel && is !== was && !is) { draft = {}; show(start, panel.hidden ? 0 : -1); } // abgemeldet, auch von woanders
    else if (panel && (is !== was || page === overview) && !panel.stage.classList.contains('moving')) show(overview);
    was = is;
  });
  addEventListener('plyon:bescheid', () => { if (!me()) return; open(); show(alerts); });
  addEventListener('plyon:anmelden', () => { open(); asked = true; });
  paint(); renew();
}
