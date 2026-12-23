// Eigener Speicher je Spiel. Alle Spiele liegen auf derselben Adresse und teilen sich sonst den localStorage:
// Viele speichern unter "save" und würden sich gegenseitig überschreiben. Dieses Skript steht als erstes im Kopf
// jedes Spiels (trägt tools/speicher.mjs ein) und hängt vor jeden Namen das Spiel. Das Spiel merkt davon nichts.
// Namen mit "plyon." gehören der Seite und bleiben gemeinsam.
(() => {
  const spiel = decodeURIComponent(new URL(document.baseURI).pathname).replace(/^.*?\/games\//, '').replace(/(\/index)?\.html?$/i, '');
  for (const art of ['localStorage', 'sessionStorage']) {
    let echt;
    try { echt = window[art]; if (!echt) continue; } catch { continue; } // Speicher gesperrt: Das Spiel sieht denselben Fehler wie sonst
    const vor = `spiel:${spiel}:`, gemeinsam = k => k.startsWith('plyon.'), name = k => gemeinsam(k) ? k : vor + k;
    const alle = () => Object.keys(echt).filter(k => k.startsWith(vor)).map(k => k.slice(vor.length));
    const api = {
      getItem(k) {
        k = String(k);
        let v = echt.getItem(name(k));
        // Stände von früher, als noch alle im selben Topf lagen: einmal umziehen. "save" war von vielen Spielen, das bleibt liegen.
        if (v === null && k !== 'save' && !gemeinsam(k) && !k.startsWith('spiel:') && (v = echt.getItem(k)) !== null) {
          try { echt.setItem(name(k), v); echt.removeItem(k); } catch { /* voll */ }
        }
        return v;
      },
      setItem(k, v) { echt.setItem(name(String(k)), v); },
      removeItem(k) { k = String(k); echt.removeItem(name(k)); if (k !== 'save' && !k.startsWith('spiel:')) echt.removeItem(k); },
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
