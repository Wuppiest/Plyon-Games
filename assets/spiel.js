// Oberfläche und Ablauf für die 3D-Spiele: Startbild, Anzeige, Pause, Einstellungen, Tabellen, Steuerung, Schleife. Aussehen: spiel.css.
//   const S = Spiel({ titel, farbe: '#3f86c8', satz: '…', tipps: [['ziehen', 'Lenken', 'Finger ziehen', 'A und D']], klang: K, welt: W, start() {…} });
//   S.schleife({ schritt(dt) {…}, bild(dt) {…} })   schritt läuft 60-mal je Sekunde und steht in der Pause, bild zeichnet
//   S.leute([{ name, farbe, ich }]), S.punkte(i, n), S.dran(i), S.aus(i), S.uhr(sekunden), S.unter('Runde 2 von 5')
//   S.ruf('Tanne platt!'), S.gross('3'), S.hinweis('…'), S.tafel({…}), S.frage({…}), S.mess(0 bis 1)
//   Alleine statt S.leute: S.werte({ herz: { bild: 'herz', wert: 3, von: 5 }, fliegen: { bild: 'stern', wert: '0/8' } }), dann S.wert('fliegen', '1/8')
//   S.karten({ titel, text, karten: [{ bild, name, text, rechts, aus, wert }], knoepfe }) zum Aussuchen und Einkaufen, gibt wert zurück
//   raster: true macht daraus kleine Felder für die Levelwahl: [{ titel: 'Welt 1' }, { name: '1', sterne: 2, wert: 0 }, { name: '2', aus: true }]
//   S.sterne(2) gibt drei große Sterne für extra in S.frage
//   S.startbild({ knopf, stand: '12 Münzen', mehr: [['Werkstatt', fn], ['Neuer Lauf', fn, true]] })   true: startet auch das Spiel
//   pausenwahl: [['Zum Menü', fn]] ersetzt „Neu starten“ in der Pause, livewahl kommt online vor „Aufgeben“. Spiel.bild('fliege', '<path …>') legt ein Bildchen an
//   const E = S.eingabe({ stick: true, ziehen: true, wisch(r) {…}, tasten: { a: { name: 'Sprung', code: ['Space'], gross: true } } })
//   wischWeiter: 90 heißt, beim selben Wisch kommt dieselbe Richtung erst nach 90 px noch mal (sonst 26)
//   ganz: 'a' macht den ganzen Bildschirm zur Taste a (Finger oder Maus halten), versteckt: true lässt den Knopf dafür weg
//   Knöpfe sieht man nur beim Spielen mit dem Finger. immer: true lässt sie auch bei der Maus da (zum Anklicken), mit lade oder
//   stand: true werden sie dort zum kleinen Schild mit Taste
//   E.x, E.y (Stick, Pfeile, WASD), E.unten('a'), E.tipp('a') (einmal je Druck), E.zug (Finger: x, y, dx, dy oder null)
// Der Schriftzug kommt aus <name>-schrift.webp neben der Spieldatei.
(() => {
  const el = (tag, props = {}, ...kinder) => { const { stil, ...p } = props, n = Object.assign(document.createElement(tag), p); for (const [k, v] of Object.entries(stil ?? {})) n.style.setProperty(k, v); n.append(...kinder); return n; };
  const BILD = {
    pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
    ziehen: '<path d="M9 11V5.6a1.6 1.6 0 0 1 3.2 0V10l4.6 1a2.4 2.4 0 0 1 1.9 2.7l-.7 4.3a3 3 0 0 1-3 2.5h-2.6a3 3 0 0 1-2.4-1.2L6.300 14.500a1.500 1.500 0 0 1 2.200-2z"/><path d="M4.500 5.500 2.500 7.500l2 2M16.500 5.500l2 2-2 2"/>',
    tippen: '<path d="M9 12V6.600a1.600 1.600 0 0 1 3.200 0V11l4.600 1a2.400 2.400 0 0 1 1.900 2.700l-.5 3.300a3 3 0 0 1-3 2.500h-2.600a3 3 0 0 1-2.400-1.200L6.300 15.500a1.500 1.500 0 0 1 2.200-2z"/><path d="M6.200 8.500a4.700 4.700 0 1 1 8.800 0"/>',
    halten: '<path d="M9 12V6.600a1.600 1.600 0 0 1 3.200 0V11l4.600 1a2.400 2.400 0 0 1 1.900 2.700l-.5 3.300a3 3 0 0 1-3 2.500h-2.600a3 3 0 0 1-2.400-1.200L6.300 15.500a1.500 1.500 0 0 1 2.200-2z"/><path d="M14.500 7.500h6M17.500 4.500v6"/>',
    wischen: '<path d="M4 12h15M14 6.500l5.500 5.500-5.500 5.500"/>',
    stick: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="3.200"/>',
    sprung: '<path d="M5 19c2-9 5-13 7-13s5 4 7 13"/><path d="M15.500 15.500 19 19l3-4"/>',
    turbo: '<path d="M4 6l7 6-7 6zM12.500 6l7 6-7 6z"/>',
    ziel: '<circle cx="12" cy="12" r="8"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
    stern: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1.100 5.900L12 16.900l-5.300 2.800 1.100-5.900L3.500 9.700l5.900-.8z"/>',
    achtung: '<path d="M12 4 2.800 19.500h18.400zM12 10v4.500M12 17v.1"/>',
    drehen: '<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400"/><path d="M19.800 3v4.200h-4.200"/>',
    pokal: '<path d="M7.500 4h9v6a4.500 4.500 0 0 1-9 0zM7.500 5.500H4c0 3.500 1.200 5 3.800 5.300M16.500 5.500H20c0 3.500-1.200 5-3.800 5.300M12 14.500V18M8 20h8"/>',
    hand: '<path d="M7 11.500V6.700a1.400 1.400 0 0 1 2.800 0V11M9.800 10V4.900a1.400 1.400 0 0 1 2.800 0V11M12.600 10V6.100a1.400 1.400 0 0 1 2.800 0v5.400M15.400 11V8.500a1.400 1.400 0 0 1 2.800 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-5-2.700l-2.900-4.700a1.500 1.500 0 0 1 2.400-1.700z"/>',
    bogen: '<path d="M4 17C6 8 18 8 20 17"/><path d="M16 15.500l4 2 1.500-4"/>',
    herz: '<path d="M12 20S3.500 14.800 3.500 9.200A4.600 4.600 0 0 1 12 6.800a4.600 4.600 0 0 1 8.500 2.400C20.500 14.800 12 20 12 20z"/>',
    muenze: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500v9M9.500 9.500h3.700a1.700 1.700 0 0 1 0 3.400H9.500"/>',
    uhr: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
    schild: '<path d="M12 3.500 5 6v5.500c0 4.500 3 7.500 7 9 4-1.500 7-4.500 7-9V6z"/>',
    welle: '<path d="M3 9c2-2.500 4-2.500 6 0s4 2.500 6 0 4-2.500 6 0M3 15.500c2-2.500 4-2.500 6 0s4 2.500 6 0 4-2.500 6 0"/>',
    blitz: '<path d="M13 3 5.500 13.500H12L11 21l7.500-10.500H12z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    lupe: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5"/>',
    schloss: '<rect x="5.500" y="10.500" width="13" height="9.500" rx="2"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>',
    haken: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  };
  const svg = n => { const s = el('span'); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${BILD[n] ?? BILD.stern}</svg>`; return s.firstChild; };
  const lies = () => { try { return JSON.parse(localStorage.getItem('oberflaeche')) ?? {}; } catch { return {}; } };

  window.Spiel = o => {
    const K = o.klang, W = o.welt, wurzel = document.documentElement;
    let finger = plyonFinger(); addEventListener('plyon:finger', e => { finger = e.detail; });
    const wahl = { ton: true, musik: true, grafik: 'auto', ...lies() }, sichern = () => { try { localStorage.setItem('oberflaeche', JSON.stringify(wahl)); } catch { /* gesperrt */ } };
    const anwenden = () => { K?.setz({ ton: wahl.ton, musik: wahl.musik }); W?.wahl(wahl.grafik); }; anwenden();
    if (o.farbe) wurzel.style.setProperty('--c', o.farbe); if (o.auf) wurzel.style.setProperty('--on', o.auf);
    const box = el('div', { className: 'sp' }); document.body.append(box);

    /* Anzeige */
    const uhr = el('div', { className: 'sp-uhr' }), uhrB = el('b'), uhrS = el('small'), leuteBox = el('div', { className: 'sp-leute' }), pauseKn = el('button', { className: 'sp-rund', ariaLabel: 'Pause', onclick: () => S.pause(true) }, svg('pause'));
    const wertN = {}; uhr.append(uhrB, uhrS); const oben = el('div', { className: 'sp-oben weg' }, uhr, leuteBox, pauseKn), rufe = el('div', { className: 'sp-rufe', role: 'status' }), gross = el('div', { className: 'sp-gross', ariaHidden: 'true' });
    box.append(oben, rufe, gross); let L = [], hinweis = null, mess = null;
    let pausiert = false, laeuft = false, fenster = null, start = null;

    const S = {
      el, svg, box, wahl, live: false, get finger() { return finger; },
      get pausiert() { return pausiert; }, get laeuft() { return laeuft; },
      anzeige(an) { oben.classList.toggle('weg', !an); },
      leute(liste) {
        L = liste.map((p, i) => { const b = el('b', { textContent: p.punkte ?? 0 }), balken = el('i'); return { ...p, wert: p.punkte ?? 0, b, balken, n: el('div', { className: 'sp-mensch' + (p.ich ? ' ich' : ''), stil: { '--f': p.farbe } }, el('span', { textContent: p.name }), b, balken) }; });
        leuteBox.replaceChildren(...L.map(p => p.n)); balken();
      },
      werte(w) { for (const k in wertN) delete wertN[k]; leuteBox.replaceChildren(...Object.entries(w).map(([k, v]) => { const n = el('div', { className: 'sp-wert', title: v.name ?? '' }); wertN[k] = { n, v, alt: null }; S.wert(k, v.wert, v.von); return n; })); },
      wert(k, wert, von) { const q = wertN[k]; if (!q) return; von ??= q.v.von; const neu = wert + '/' + von; if (q.alt === neu) return; if (q.alt !== null) { q.n.classList.remove('hopp'); void q.n.offsetWidth; q.n.classList.add('hopp'); } q.alt = neu; q.n.replaceChildren(...(von ? Array.from({ length: von }, (_, i) => { const s = svg(q.v.bild); s.setAttribute('class', i < wert ? 'voll' : 'leer'); return s; }) : [svg(q.v.bild), el('b', { textContent: wert })])); if (q.v.farbe) q.n.style.setProperty('--f', q.v.farbe); },
      punkte(i, n, text) { const p = L[i]; if (!p || p.wert === n && !text) return; if (n > p.wert) { p.n.classList.remove('hopp'); void p.n.offsetWidth; p.n.classList.add('hopp'); } p.wert = n; p.b.textContent = text ?? n; balken(); },
      dran(i) { L.forEach((p, k) => p.n.classList.toggle('dran', k === i)); }, aus(i, v = true) { L[i]?.n.classList.toggle('aus', v); },
      uhr(s, knapp = 5) { if (s === null || s === undefined) { uhrB.textContent = ''; return; } const n = Math.max(0, Math.ceil(s)), t = n > 99 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : String(n); if (uhrB.textContent !== t) { uhrB.textContent = t; const k = n <= knapp && n > 0; uhr.classList.toggle('knapp', k); if (k && laeuft && !pausiert) K?.fx('zaehl', { laut: .5, hoch: n === 1 ? 1.5 : 1 }); } },
      gross_uhr(t) { uhrB.textContent = t; }, unter(t) { uhrS.textContent = t; },
      ruf(text, sek = 1.5) { const p = el('p', { textContent: text }); rufe.append(p); while (rufe.children.length > 2) rufe.firstChild.remove(); setTimeout(() => { p.classList.add('fort'); setTimeout(() => p.remove(), 320); }, sek * 1000); },
      gross(t) { gross.className = 'sp-gross' + (String(t).length > 2 ? ' wort' : ''); gross.replaceChildren(el('span', { textContent: t })); },
      hinweis(t) { if (!t) { hinweis?.remove(); hinweis = null; return; } if (!hinweis) box.append(hinweis = el('div', { className: 'sp-hinweis' })); if (hinweis.textContent !== t) hinweis.textContent = t; const st = hinweis.style; st.left = st.width = st.maxWidth = st.bottom = ''; // nicht über die Knöpfe legen
        const n = [...box.querySelectorAll('.sp-taste:not([hidden])')].map(b => b.getBoundingClientRect()).filter(b => b.width), h = hinweis.getBoundingClientRect(), k = { left: Math.min(...n.map(b => b.left)), top: Math.min(...n.map(b => b.top)) }; if (n.length && h.right > k.left - 8 && h.bottom > k.top - 8) { if (k.left > 230 && !box.querySelector('.sp-stick')) { st.left = k.left / 2 + 'px'; st.maxWidth = k.left - 24 + 'px'; } else st.bottom = innerHeight - k.top + 12 + 'px'; }
        const m = hinweis.getBoundingClientRect(), s = box.querySelector('.sp-stick.ruhig:not([hidden])')?.getBoundingClientRect(); if (!(s?.width && m.left < s.right + 8 && m.bottom > s.top - 8)) return; // und nicht auf den ruhenden Stick
        if (!n.length && innerWidth - s.right > 190) { st.left = (s.right + innerWidth) / 2 + 'px'; st.width = 'max-content'; st.maxWidth = innerWidth - s.right - 24 + 'px'; } else st.bottom = innerHeight - (m.right > k.left - 8 ? Math.min(s.top, k.top) : s.top) + 12 + 'px'; },
      mess(v, farbe) { if (v === null) { mess?.remove(); mess = null; return; } if (!mess) box.append(mess = el('div', { className: 'sp-mess' }, el('i'))); mess.firstChild.style.setProperty('--v', Math.max(0, Math.min(1, v))); if (farbe) mess.firstChild.style.setProperty('--f', farbe); },

      /* Fenster. knoepfe: [['Text', wert, 'haupt'], …], gibt ein Versprechen mit dem Wert zurück */
      zu() { fenster?.remove(); fenster = null; },
      fenster(inhalt, unten) { S.zu(); fenster = el('div', { className: 'sp-ueber' + (unten ? ' unten' : ''), role: 'dialog', ariaModal: 'true' }, el('div', { className: 'sp-blatt' }, ...inhalt)); box.append(fenster); return fenster; },
      frage({ titel, text, knoepfe = [['Weiter', true, 'haupt']], extra = [], unten }) {
        return new Promise(ok => { const f = S.fenster([el('h2', { textContent: titel }), ...(text ? [el('p', { textContent: text })] : []), ...extra, el('div', { className: 'sp-knoepfe' + (knoepfe.length > 2 ? ' lang' : '') }, ...knoepfe.map(([t, w, k]) => el('button', { className: 'sp-btn ' + (k ?? ''), textContent: t, onclick: () => { K?.fx('klick'); if (fenster === f) S.zu(); ok(w); } })))], unten); if (!finger) f.querySelector('.haupt')?.focus({ preventScroll: true }); });
      },
      sterne(n, von = 3, klein) { return el('div', { className: 'sp-sterne' + (klein ? ' klein' : '') }, ...Array.from({ length: von }, (_, i) => { const s = svg('stern'); s.setAttribute('class', i < n ? 'voll' : 'leer'); return s; })); },
      karten({ titel, text, karten, knoepfe = [], unten, raster }) {
        return new Promise(ok => { const fertig = w => { K?.fx('klick'); if (fenster === f) S.zu(); ok(w); }, f = S.fenster([el('h2', { textContent: titel }), ...(text ? [el('p', { textContent: text })] : []),
          el('div', { className: 'sp-karten' + (raster ? ' raster' : '') }, ...karten.map(k => { if (k.titel) return el('h3', { textContent: k.titel }); const b = el('button', { className: 'sp-karte' + (k.boss ? ' boss' : ''), disabled: !!k.aus, onclick: () => fertig(k.wert) }, ...(raster ? [k.aus ? svg('schloss') : el('b', { textContent: k.name }), ...(k.aus || k.sterne === undefined ? [] : [S.sterne(k.sterne, 3, true)])] : [svg(k.bild), el('span', {}, el('b', { textContent: k.name }), el('small', { textContent: k.text ?? '' })), ...(k.rechts === undefined ? [] : [el('i', { textContent: k.rechts })])])); if (k.farbe) b.style.setProperty('--f', k.farbe); return b; })),
          ...(knoepfe.length ? [el('div', { className: 'sp-knoepfe' }, ...knoepfe.map(([t, w, k]) => el('button', { className: 'sp-btn ' + (k ?? ''), textContent: t, onclick: () => fertig(w) })))] : [])], unten); if (!finger) f.querySelector('button:not(:disabled)')?.focus({ preventScroll: true }); });
      },
      // Tabelle: zeilen [{ name, farbe, ich, plus, wert, aus }] in der alten Reihenfolge, sie zählt hoch und sortiert sich
      tafel({ titel, zeilen, knopf, knoepfe, text, unten, neuSortieren = true }) {
        const z = zeilen.map(p => { const w = el('span', { className: 'wert', textContent: p.plus ? p.wert - p.plus : p.wert }), pl = el('span', { className: 'platz' }); return { p, w, pl, li: el('li', { className: (p.ich ? 'ich' : '') + (p.aus ? ' aus' : ''), stil: { '--f': p.farbe } }, pl, el('span', { className: 'farbe' }), el('span', { className: 'name', textContent: p.name }), el('span', { className: 'plus', textContent: p.plus === undefined ? '' : (p.plus < 0 ? '' : '+') + p.plus }), w) }; });
        const vorher = p => p.wert - (p.plus ?? 0), rang = f => [...z].sort((a, b) => (a.p.aus ?? 0) - (b.p.aus ?? 0) || f(b.p) - f(a.p)), alt = rang(vorher), neu = rang(p => p.wert), H = 46;
        const ordne = l => l.forEach((x, i) => { x.li.style.transform = `translateY(${(i - alt.indexOf(x)) * H}px)`; const gleich = i && l[i - 1].p.wert === x.p.wert && l === neu; x.pl.textContent = gleich ? l[i - 1].pl.textContent : i + 1; });
        const ol = el('ol', { className: 'sp-tafel' }, ...alt.map(x => x.li)), ok = S.frage({ titel, text, extra: [ol], knoepfe: knoepfe ?? (knopf ? [[knopf, true, 'haupt']] : []), unten }); ordne(neuSortieren ? alt : neu);
        const t0 = performance.now(); (function zaehl() { if (!ol.isConnected) return; const k = Math.min(1, Math.max(0, (performance.now() - t0 - 450) / 800)); for (const x of z) if (x.p.plus) x.w.textContent = Math.round(vorher(x.p) + x.p.plus * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(zaehl); else ordne(neu); })();
        return ok;
      },

      pause(an) {
        if (an === pausiert || an && !laeuft) return; pausiert = an; if (!an) { S.zu(); return; }
        const schalter = (name, schluessel, werte) => el('div', { className: 'sp-zeile' }, el('span', { textContent: name }), el('div', { className: 'sp-wahl', role: 'group', ariaLabel: name }, ...werte.map(([t, w]) => { const b = el('button', { textContent: t, onclick: () => { wahl[schluessel] = w; sichern(); anwenden(); K?.fx('klick'); for (const x of b.parentNode.children) x.setAttribute('aria-pressed', x === b); } }); b.setAttribute('aria-pressed', wahl[schluessel] === w); return b; })));
        const knoepfe = [['Weiter', 'weiter', 'haupt'], ...(S.live ? [...o.livewahl ?? [], ['Aufgeben', 'aufgeben']] : o.pausenwahl ?? [['Neu starten', 'neu']])];
        S.frage({ titel: 'Pause', text: S.live ? 'Die anderen spielen weiter.' : '', extra: [el('div', {}, ...(K ? [schalter('Töne', 'ton', [['An', true], ['Aus', false]]), schalter('Musik', 'musik', [['An', true], ['Aus', false]])] : []), ...(W ? [schalter('Grafik', 'grafik', [['Auto', 'auto'], ['Niedrig', 'niedrig'], ['Mittel', 'mittel'], ['Hoch', 'hoch']])] : []))], knoepfe })
          .then(async w => { pausiert = false; if (typeof w === 'function') w(); if (w === 'neu') o.neu?.(); if (w === 'aufgeben' && await S.frage({ titel: 'Wirklich aufgeben?', text: 'Die Runde läuft dann ohne dich weiter.', knoepfe: [['Aufgeben', true], ['Weiterspielen', false, 'haupt']] })) o.aufgeben?.(); });
      },

      /* Startbild */
      startbild({ knopf = 'Los geht’s', stand = '', mehr = [] } = {}) {
        laeuft = false; S.anzeige(false); start?.remove();
        const name = decodeURIComponent(new URL(document.baseURI).pathname).replace(/(\/index)?\.html?$/i, '').split('/').pop(), schrift = el('img', { className: 'sp-schrift', src: `${name}-schrift.webp`, alt: o.titel });
        schrift.onerror = () => schrift.replaceWith(el('h1', { textContent: o.titel }));
        // Dunkle Schriftzüge sind für helle Bilder gemacht, auf dem dunklen Startbild werden sie weiß
        schrift.onload = () => { try { const c = el('canvas', { width: 48, height: 24 }), g = c.getContext('2d'); g.drawImage(schrift, 0, 0, 48, 24); const d = g.getImageData(0, 0, 48, 24).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 160) { s += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; n++; } if (n && s / n < 120) schrift.style.filter = 'brightness(0) invert(1) drop-shadow(0 3px 12px rgb(6 18 24/.45))'; } catch { /* dann eben so */ } };
        const auf = fn => { K?.wach(); K?.fx('klick'); start.classList.add('weg'); const s = start; start = null; setTimeout(() => s.remove(), 320); S.anzeige(true); laeuft = true; fn?.(); }, los = el('button', { className: 'sp-btn haupt', textContent: knopf, onclick: () => auf(o.start) });
        start = el('section', { className: 'sp-start' }, schrift, el('p', { className: 'sp-satz', textContent: o.satz ?? '' }), el('ul', { className: 'sp-tipps' }, ...(o.tipps ?? []).map(([bild, titel, f, t]) => el('li', {}, svg(bild), el('span', {}, el('b', { textContent: titel + ': ' }), finger ? f : t ?? f)))), ...(stand ? [el('p', { className: 'sp-stand', textContent: stand })] : []), el('div', { className: 'sp-reihe' }, los, ...mehr.map(([t, fn, startet]) => el('button', { className: 'sp-btn', textContent: t, onclick: () => { if (startet) auf(fn); else { K?.wach(); K?.fx('klick'); fn(); } } }))));
        box.append(start); if (!finger) los.focus({ preventScroll: true });
      },
      ohneStartbild() { start?.remove(); start = null; laeuft = true; S.anzeige(true); },
      weg() { laeuft = false; }, da() { laeuft = true; },

      /* Schleife: schritt mit festen 60 je Sekunde, bild so oft der Bildschirm mag */
      tempo: 1,
      schleife({ schritt, bild }) {
        let vorher = performance.now(), rest = 0; const D = 1 / 60;
        (function runde(jetzt) {
          requestAnimationFrame(runde); const roh = Math.min(.1, Math.max(0, (jetzt - vorher) / 1000)); vorher = jetzt; const steht = pausiert && !S.live;
          if (!steht) { rest = Math.min(rest + roh * S.tempo, .1); while (rest >= D) { rest -= D; for (let k = S.eile ?? 1; k > 0; k--) schritt?.(D); } } bild?.(steht ? 0 : roh * S.tempo, roh);
        })(vorher);
      },

      /* Eingabe */
      eingabe(e = {}) {
        const taste = new Set(), neu = new Set(), T = Object.entries(e.tasten ?? {}), feld = el('div', { className: 'sp-feld' }), lage = el('div', { className: 'sp-steuer' }, feld), E = { x: 0, y: 0, zug: null, lage, tasten: {} }; const ganz = new Set(); let stick = null, sx = 0, sy = 0, sid = null, zid = null, wx = 0, wy = 0, gewischt = false, zuletzt = ''; const halt = new Map();
        const ruhe = () => { taste.clear(); neu.clear(); halt.clear(); ganz.clear(); sid = zid = null; sx = sy = 0; E.zug = null; if (stick) { stick.classList.add('ruhig'); stick.firstChild.style.transform = ''; if (!e.stickFest) stick.hidden = false; heim(); } for (const k in E.tasten) E.tasten[k].classList.remove('an'); };
        const heim = () => { if (stick) { stick.style.left = 'calc(var(--l) + 84px)'; stick.style.top = 'auto'; stick.style.bottom = 'calc(var(--u) + 84px)'; stick.style.margin = '0 0 -64px -64px'; } };
        if (e.stick) { stick = el('div', { className: 'sp-stick ruhig', hidden: false }, el('i')); lage.append(stick); heim(); }
        feld.addEventListener('pointerdown', ev => {
          if (!laeuft || pausiert) return; ev.preventDefault(); try { feld.setPointerCapture(ev.pointerId); } catch { /* weg */ }
          if (e.stick && ev.pointerType !== 'mouse' && sid === null && ev.clientX < innerWidth * (e.stickBreit ?? .62)) { sid = ev.pointerId; sx = sy = 0; Object.assign(stick.style, { left: ev.clientX + 'px', top: ev.clientY + 'px', bottom: 'auto', margin: '' }); stick.dataset.x = ev.clientX; stick.dataset.y = ev.clientY; stick.hidden = false; stick.classList.remove('ruhig'); return; }
          if (zid === null) { zid = ev.pointerId; E.zug = { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, dx: 0, dy: 0, zeit: performance.now() }; wx = ev.clientX; wy = ev.clientY; gewischt = false; e.runter?.(E.zug, ev); }
          if (e.ganz) { ganz.add(ev.pointerId); taste.add('@' + e.ganz); neu.add(e.ganz); }
        });
        feld.addEventListener('pointermove', ev => {
          if (ev.pointerId === sid) { const dx = ev.clientX - stick.dataset.x, dy = ev.clientY - stick.dataset.y, l = Math.hypot(dx, dy) || 1, m = Math.min(1, l / 50); sx = dx / l * m; sy = dy / l * m; if (m < .16) sx = sy = 0; stick.firstChild.style.transform = `translate(${dx / l * m * 40}px,${dy / l * m * 40}px)`; }
          else if (ev.pointerId === zid && E.zug) { E.zug.dx += ev.clientX - E.zug.x; E.zug.dy += ev.clientY - E.zug.y; E.zug.x = ev.clientX; E.zug.y = ev.clientY; const dx = ev.clientX - wx, dy = ev.clientY - wy; const wr = Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'rechts' : 'links' : dy > 0 ? 'runter' : 'hoch'; if (e.wisch && Math.hypot(dx, dy) > (gewischt && wr === zuletzt ? e.wischWeiter ?? 26 : 26) && !(gewischt && performance.now() - gewischt < 110)) { gewischt = performance.now(); wx = ev.clientX; wy = ev.clientY; e.wisch(zuletzt = wr); } e.beweg?.(E.zug, ev); }
          else if (ev.pointerType === 'mouse') { E.maus = { x: ev.clientX, y: ev.clientY }; }
        });
        const los = ev => { if (ganz.delete(ev.pointerId) && !ganz.size) taste.delete('@' + e.ganz); if (ev.pointerId === sid) { sid = null; sx = sy = 0; stick.classList.add('ruhig'); stick.firstChild.style.transform = ''; heim(); } if (ev.pointerId === zid) { const z = E.zug; zid = null; E.zug = null; if (z && !gewischt && Math.hypot(z.x - z.x0, z.y - z.y0) < 14 && performance.now() - z.zeit < 400) e.tippen?.(z, ev); e.hoch?.(z, ev); } };
        feld.addEventListener('pointerup', los); feld.addEventListener('pointercancel', los);
        const reihe = el('div', { className: 'sp-tasten' }); lage.append(reihe);
        for (const [k, t] of T) {
          const b = el('button', { className: 'sp-taste' + (t.gross ? ' gross' : ''), type: 'button', ariaLabel: t.name }, ...(t.lade ? [el('span', { className: 'lade' })] : []), ...(t.bild ? [svg(t.bild)] : []), ...(t.bild && !t.text ? [] : [el('span', { textContent: t.name })])); E.tasten[k] = b; b.hidden = !!t.versteckt; if (t.immer) b.classList.add(t.lade || t.stand ? 'stand' : 'immer'); if (t.stand || t.lade) b.append(el('kbd', { textContent: t.taste ?? ({ Space: 'Leertaste', ShiftLeft: 'Umschalt' }[t.code?.[0]] ?? '') })); reihe.append(b);
          b.addEventListener('pointerdown', ev => { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch { /* weg */ } if (!laeuft || pausiert || b.disabled) return; halt.set(ev.pointerId, k); b.classList.add('an'); taste.add('@' + k); neu.add(k); t.tu?.(true); });
          const auf = ev => { if (halt.delete(ev.pointerId)) { b.classList.remove('an'); taste.delete('@' + k); t.tu?.(false); } }; b.addEventListener('pointerup', auf); b.addEventListener('pointercancel', auf); b.addEventListener('contextmenu', ev => ev.preventDefault());
        }
        addEventListener('keydown', ev => {
          if (ev.code === 'Escape' || ev.code === 'KeyP') { if (pausiert) S.pause(false); else S.pause(true); return; }
          if (!laeuft || pausiert || ev.target.tagName === 'INPUT') return; const wer = T.find(([, t]) => t.code?.includes(ev.code)); if (/^(Arrow|Space)/.test(ev.code) || wer) ev.preventDefault(); if (ev.repeat) return; taste.add(ev.code); if (wer) { neu.add(wer[0]); wer[1].tu?.(true); } e.taste?.(ev.code);
        });
        addEventListener('keyup', ev => { taste.delete(ev.code); T.find(([, t]) => t.code?.includes(ev.code))?.[1].tu?.(false); }); addEventListener('blur', ruhe);
        const an = (...c) => c.some(x => taste.has(x)) ? 1 : 0;
        E.lies = () => { const kx = an('ArrowRight', 'KeyD') - an('ArrowLeft', 'KeyA'), ky = an('ArrowDown', 'KeyS') - an('ArrowUp', 'KeyW'), l = Math.hypot(kx, ky) || 1; E.x = kx ? kx / (e.stick ? l : 1) : sx; E.y = ky ? ky / (e.stick ? l : 1) : sy; return E; };
        E.unten = k => taste.has('@' + k) || !!e.tasten[k]?.code?.some(c => taste.has(c)); E.tipp = k => neu.delete(k); E.code = c => taste.has(c); E.ruhe = ruhe; E.zeig = v => { lage.hidden = !v; if (!v) ruhe(); }; E.voll = (k, v) => E.tasten[k].style.setProperty('--voll', v * 100 + '%');
        box.prepend(lage); return E;
      },
    };
    function balken() { const m = Math.max(1, ...L.map(p => p.wert)); for (const p of L) p.balken.style.setProperty('--anteil', Math.max(0, p.wert) / m); }
    document.addEventListener('visibilitychange', () => { if (document.hidden && laeuft && !S.live && o.selbstPause !== false) S.pause(true); });
    Spiel.da = S; return S;
  };
  Spiel.fehler = text => { document.body.append(el('div', { className: 'sp-ueber' }, el('div', { className: 'sp-blatt' }, el('h2', { textContent: 'Das klappt gerade nicht' }), el('p', { textContent: text }), el('button', { className: 'sp-btn haupt', textContent: 'Neu laden', onclick: () => location.reload() })))); };
  Spiel.svg = svg; Spiel.el = el; Spiel.bild = (name, pfade) => { BILD[name] = pfade; };
})();
