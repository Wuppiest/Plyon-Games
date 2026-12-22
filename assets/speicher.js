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
    try { Object.defineProperty(window, art, { value: eigen, configurable: true, enumerable: true }); } catch { /* dann eben gemeinsam */ }
  }
})();
