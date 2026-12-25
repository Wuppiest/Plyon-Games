// Eigener Speicher je Spiel. Alle Spiele liegen auf derselben Adresse und teilen sich sonst den localStorage:
// Viele speichern unter "save" und würden sich gegenseitig überschreiben. Dieses Skript steht als erstes im Kopf
// jedes Spiels (trägt tools/speicher.mjs ein) und hängt vor jeden Namen das Spiel. Das Spiel merkt davon nichts.
// Namen mit "plyon." gehören der Seite und bleiben gemeinsam.
(() => {
  const spiel = decodeURIComponent(new URL(document.baseURI).pathname).replace(/^.*?\/games\//, '').replace(/(\/index)?\.html?$/i, '');
  // Direkt geöffnet statt über die Seite: Ohne Plyon Account geht es erst zur Anmeldung und danach in dieses Spiel
  try { if (top === window && location.protocol === 'https:' && !localStorage.getItem('plyon.session')) location.replace(new URL('../#spiel=' + encodeURIComponent(spiel), document.currentScript.src)); } catch { /* Speicher gesperrt */ }
  for (const art of ['localStorage', 'sessionStorage']) {
    let echt;
    try { echt = window[art]; if (!echt) continue; } catch { continue; } // Speicher gesperrt: Das Spiel sieht denselben Fehler wie sonst
    const vor = `spiel:${spiel}:`, gemeinsam = k => k.startsWith('plyon.') && !/^plyon\.(session|account|key|code)$/.test(k), // die Anmeldung geht Spiele nichts an
       name = k => gemeinsam(k) ? k : vor + k;
    const alle = () => Object.keys(echt).filter(k => k.startsWith(vor)).map(k => k.slice(vor.length));
    const api = {
      getItem(k) {
        k = String(k);
        let v = echt.getItem(name(k));
        // Stände von früher, als noch alle im selben Topf lagen: einmal umziehen. "save" war von vielen Spielen, das bleibt liegen.
        if (v === null && k !== 'save' && !/^(plyon\.|spiel:)/.test(k) && (v = echt.getItem(k)) !== null) {
          try { echt.setItem(name(k), v); echt.removeItem(k); } catch { /* voll */ }
        }
        return v;
      },
      setItem(k, v) { echt.setItem(name(String(k)), v); },
      removeItem(k) { k = String(k); echt.removeItem(name(k)); if (k !== 'save' && !/^(plyon\.|spiel:)/.test(k)) echt.removeItem(k); },
      clear() { for (const k of alle()) echt.removeItem(vor + k); },
      key(i) { return alle()[i] ?? null; },
      get length() { return alle().length; },
    };
    const eigen = new Proxy(api, {
      get: (t, k) => k in t || typeof k === 'symbol' ? t[k] : t.getItem(k) ?? undefined,
      set: (t, k, v) => { t.setItem(k, v); return true; },
      has: (t, k) => k in t || t.getItem(k) !== null,
      deleteProperty: (t, k) => { t.removeItem(k); return true; },
      ownKeys: () => alle(),
      getOwnPropertyDescriptor: (t, k) => { const v = typeof k === 'string' ? t.getItem(k) : null; return v === null ? undefined : { value: v, enumerable: true, configurable: true, writable: true }; },
    });
    if (art === 'localStorage') window.plyonSpeicher = (von, k) => echt.getItem(`spiel:${von}:${k}`); // alter Stand, wenn ein Spiel umgezogen ist
    try { Object.defineProperty(window, art, { value: eigen, configurable: true, enumerable: true }); } catch { /* dann eben gemeinsam */ }
  }
})();

// Die letzten Fehler des Spiels, damit "Problem melden" sie mitschicken kann (assets/problem.js)
(() => {
  const liste = window.plyonFehler = [], merke = t => { t = String(t).slice(0, 250); if (!liste.includes(t)) liste.push(t); if (liste.length > 5) liste.shift(); };
  addEventListener('error', e => {
    if (e.message) merke(`${e.message} (${String(e.filename).split('/').pop().split('?')[0]}:${e.lineno}:${e.colno})`);
    else if (e.target?.tagName) merke(`Nicht geladen: ${e.target.src || e.target.href || e.target.tagName}`);
  }, true);
  addEventListener('unhandledrejection', e => merke(e.reason?.message ?? e.reason));
})();

// Handy: Solange ein Finger den Stick hält, schickt der Browser für einen zweiten keinen Klick, und Knöpfe wie "Benutzen"
// wären beim Laufen tot. Darum holt das hier den Klick für kurze Tipps nach. Das Spiel merkt auch davon nichts.
(() => {
  const start = new Map(), opt = { capture: true, passive: true };
  let selbst = null; // eben nachgeholt: Kommt vom Browser doch noch ein Klick, zählt er nicht doppelt
  addEventListener('touchstart', e => { for (const t of e.changedTouches) start.set(t.identifier, { e, x: t.clientX, y: t.clientY, zeit: e.timeStamp, zweiter: e.touches.length > 1 }); }, opt);
  addEventListener('touchcancel', e => { for (const t of e.changedTouches) start.delete(t.identifier); }, opt);
  addEventListener('touchend', e => {
    for (const t of e.changedTouches) {
      const s = start.get(t.identifier); start.delete(t.identifier);
      if (!s || !(s.zweiter || e.touches.length) || e.timeStamp - s.zeit > 500 || Math.hypot(t.clientX - s.x, t.clientY - s.y) > 12 || t.target.tagName === 'CANVAS') continue;
      setTimeout(() => { // erst jetzt steht fest, ob das Spiel die Berührung selbst verarbeitet hat
        if (s.e.defaultPrevented || e.defaultPrevented || !t.target.isConnected) return;
        selbst = { ziel: t.target, bis: performance.now() + 500 };
        t.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, clientX: t.clientX, clientY: t.clientY }));
      });
    }
  }, opt);
  addEventListener('click', e => { if (e.isTrusted && selbst?.ziel === e.target && performance.now() < selbst.bis) { e.preventDefault(); e.stopImmediatePropagation(); selbst = null; } }, true);
})();

// Finger oder Maus? Knöpfe auf dem Bildschirm sollen erst kommen, wenn wirklich ein Finger drückt, und am PC nicht stören.
// Es zählt, womit zuletzt gespielt wurde: Berührung schaltet auf Finger, Maus und Tastatur schalten zurück, auch mitten im Spiel.
// Die Seite merkt sich das schon beim Druck auf "Spielen" (plyon.finger, assets/app.js), damit es ab dem ersten Bild stimmt.
// (pointer:coarse), (pointer:fine) und (hover) in matchMedia und CSS, maxTouchPoints und ontouchstart richten sich danach.
// Fürs Spiel: plyonFinger() sagt den Stand, das Ereignis "plyon:finger" meldet jeden Wechsel (detail = true bei Finger),
// am html steht die Klasse mit-finger oder mit-maus.
(() => {
  const frag = window.matchMedia.bind(window), wurzel = document.documentElement, ZEIGER = /\((any-)?(pointer|hover)\s*:\s*(\w+)\)/g, hoerer = new Set();
  let finger = frag('(pointer:coarse)').matches, letzter = -1e4, weg = 0;
  try { const v = sessionStorage.getItem('plyon.finger'); if (v !== null) finger = v === '1'; } catch { /* gesperrt */ }
  const um = q => q.replace(ZEIGER, (_, any, art, wert) => (finger ? ['coarse', 'none'] : ['fine', 'hover']).includes(wert) ? '(min-width:0px)' : '(max-width:0px)');

  window.matchMedia = q => {
    q = String(q); if (q.search(ZEIGER) < 0) return frag(q);
    const m = new EventTarget(), alt = new Map(), stand = () => frag(um(q)).matches; let war = stand();
    Object.defineProperties(m, { matches: { get: stand }, media: { value: q } }); m.onchange = null;
    const melde = () => { const jetzt = stand(); if (jetzt === war) return; war = jetzt; const e = Object.assign(new Event('change'), { matches: jetzt, media: q }); m.dispatchEvent(e); m.onchange?.(e); };
    m.addListener = f => m.addEventListener('change', f); m.removeListener = f => m.removeEventListener('change', f);
    // Nur wer zuhört, wird gemerkt: Manche Spiele fragen in jedem Bild neu
    const an = m.addEventListener.bind(m); m.addEventListener = (...a) => { if (!alt.size) { alt.set(melde); hoerer.add(melde); addEventListener('resize', melde); } an(...a); };
    return m;
  };

  // CSS: dieselben Abfragen in den Regeln der Seite umschreiben, das Original bleibt gemerkt
  const original = new WeakMap(), regeln = liste => { for (const r of liste) { if (r.media) { const o = original.get(r) ?? r.media.mediaText; if (o.search(ZEIGER) >= 0) { original.set(r, o); const n = um(o); if (r.media.mediaText !== n) r.media.mediaText = n; } } if (r.cssRules) regeln(r.cssRules); } };
  const css = () => { for (const b of document.styleSheets) try { regeln(b.cssRules); } catch { /* fremde Datei */ } };
  new MutationObserver(l => { if (l.some(m => [...m.addedNodes].some(n => n.nodeName === 'STYLE' || n.nodeName === 'LINK' || n.parentNode?.nodeName === 'STYLE'))) css(); }).observe(wurzel, { childList: true, subtree: true });
  addEventListener('load', css, true); addEventListener('DOMContentLoaded', css);

  // Viele Spiele fragen beim Start auch so nach Touch
  const punkte = navigator.maxTouchPoints, start = Object.getOwnPropertyDescriptor(window, 'ontouchstart');
  try { Object.defineProperty(navigator, 'maxTouchPoints', { get: () => finger ? Math.max(1, punkte) : 0, configurable: true }); } catch { /* dann eben nicht */ }
  const stelle = () => {
    wurzel.classList.toggle('mit-finger', finger); wurzel.classList.toggle('mit-maus', !finger);
    if (start?.configurable) { if (finger) Object.defineProperty(window, 'ontouchstart', start); else delete window.ontouchstart; }
  };
  const setz = v => {
    if (v) letzter = performance.now(); weg = 0; if (v === finger) return;
    finger = v; try { sessionStorage.setItem('plyon.finger', v ? '1' : '0'); } catch { /* gesperrt */ }
    stelle(); css(); for (const f of [...hoerer]) f(); dispatchEvent(new CustomEvent('plyon:finger', { detail: v }));
  };
  window.plyonFinger = () => finger; stelle();
  addEventListener('pointerdown', e => { if (e.isTrusted) setz(e.pointerType !== 'mouse'); }, true);
  addEventListener('pointermove', e => { // erst eine echte Bewegung zählt, kein Zittern neben dem Finger
    if (!finger || !e.isTrusted || e.pointerType !== 'mouse' || performance.now() - letzter < 800) return;
    weg += Math.abs(e.movementX) + Math.abs(e.movementY); if (weg > 40) setz(false);
  }, true);
  addEventListener('keydown', e => { if (e.isTrusted && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '')) setz(false); }, true);
})();

// Hat ein Freund herausgefordert, zeigt die Seite im Spiel, was noch fehlt (assets/duell.js). plyonDuell(stand, waehle):
// stand() gibt { score, mode } der laufenden Runde oder null, waehle(modus) stellt den Modus ein, um den es geht. Gefragt wird nur, wenn gerade eine Herausforderung läuft.
(() => {
  const seite = window.parent; let stand = null, waehle = null, an = null, war = '';
  window.plyonDuell = (s, w) => { stand = s; waehle = w; if (an?.los) { an.los = false; w?.(an.mode); } };
  if (!seite || seite === window) return;
  addEventListener('message', e => {
    if (e.source !== seite || e.data?.type !== 'plyon:duell') return;
    if (!an) setInterval(() => { let n = null; try { n = stand?.(); } catch { /* Spiel noch nicht so weit */ } if (!n || !(n.score >= 0) || war === n.mode + '|' + n.score) return; war = n.mode + '|' + n.score; seite.postMessage({ type: 'plyon:punkte', score: n.score, mode: n.mode ?? '' }, '*'); }, 200);
    an = e.data; war = ''; if (an.los && waehle) { an.los = false; waehle(an.mode); }
  });
})();
