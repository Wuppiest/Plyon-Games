// Töne und Musik für die Spiele, alles im Browser erzeugt (keine Dateien).
//   const K = Klang({ tempo: 108, ton: 'D', art: 'dur', akkorde: [1, 5, 6, 4], stimme: 'zupf', schlag: 'leicht', keim: 3 });
//   K.fx('muenze', { hoch: 1.2, laut: .8, links: -.3 })   K.ton(440, .2, { form: 'sine', laut: .2, nach: 880, warte: .1 })
//   K.musik(true / false)  K.lied({…}) wechselt das Stück  K.stimmung(0 bis 1) mehr oder weniger Schlagzeug
//   K.an = { ton: true, musik: true } setzt assets/spiel.js aus den Einstellungen. Ohne spiel.js: K.wach() beim ersten Tippen.
// art: dur, moll, dorisch, mixo, harmonisch   stimme: zupf, glocke, floete, kalimba, orgel, streicher, akkordeon, harfe, bass (begleitung genauso)
// schlag: aus, leicht, tanz, marsch, trommeln, puls   takt: 4 oder 3   ruhe: 0 bis 1 (weniger Töne)
window.Klang = (lied = {}) => {
  let AC = null, haupt, mG, fG, hall, rausch, saite, uhr = 0, schritt = 0, naechst = 0, stueck = null, neuesStueck = null, spielt = false, panik = false, kraft = .5;
  const an = { ton: true, musik: true }, NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, B: 10, H: 11 };
  const LEITER = { dur: [0, 2, 4, 5, 7, 9, 11], moll: [0, 2, 3, 5, 7, 8, 10], dorisch: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10], harmonisch: [0, 2, 3, 5, 7, 8, 11] };
  const zufall = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const hz = m => 440 * 2 ** ((m - 69) / 12);

  function wach() {
    if (AC) { if (AC.state !== 'running' && !panik && !document.hidden) AC.resume?.(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try { AC = new A({ latencyHint: 'interactive' }); } catch { return; }
    haupt = AC.createDynamicsCompressor(); haupt.threshold.value = -16; haupt.ratio.value = 5; haupt.connect(AC.destination);
    mG = AC.createGain(); fG = AC.createGain(); mG.connect(haupt); fG.connect(haupt); pegel(0);
    const r = AC.sampleRate, L = r * 1.5 | 0, b = AC.createBuffer(2, L, r); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let v = 0; for (let i = 0; i < L; i++) { v += (Math.random() * 2 - 1 - v) * .45; d[i] = v * (1 - i / L) ** 3.2; } }
    hall = AC.createConvolver(); hall.buffer = b; const hg = AC.createGain(); hg.gain.value = .5; hall.connect(hg); hg.connect(haupt);
    rausch = AC.createBuffer(1, r * 2, r); const n = rausch.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    // Gezupfte Saite (Karplus-Strong), einmal gerechnet und dann in jeder Höhe abgespielt
    const f = 220, p = Math.round(r / f), S = AC.createBuffer(1, r * 1.8 | 0, r), s = S.getChannelData(0); let q = 0; for (let i = 0; i < p; i++) { q += (Math.random() * 2 - 1 - q) * .55; s[i] = q; }
    for (let i = p; i < s.length; i++) s[i] = (s[i - p] * .5 + s[Math.max(0, i - p - 1)] * .5) * .9965; let m = 0; for (const v of s) m = Math.max(m, Math.abs(v)); for (let i = 0; i < s.length; i++) s[i] = s[i] / m * Math.min(1, (s.length - i) / 4000); saite = S; saite.f = r / (p + .5);
  }
  function pegel(t = .15) { if (!AC) return; mG.gain.setTargetAtTime(an.musik && !panik ? .5 : 0, AC.currentTime, t || .001); fG.gain.setTargetAtTime(an.ton && !panik ? .9 : 0, AC.currentTime, t || .001); }
  const stumm = () => { if (!AC) return; if (panik || document.hidden) AC.suspend?.(); else AC.resume?.(); };
  document.addEventListener('visibilitychange', stumm);
  addEventListener('message', e => { if (e.data?.type === 'plyon:panic') { panik = !!e.data.on; pegel(); stumm(); } });
  for (const t of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) addEventListener(t, wach, { capture: true, passive: true });

  /* Bausteine */
  function ziel(wohin, links = 0, hallen = 0) {
    let z = wohin; if (links && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, links)); p.connect(wohin); z = p; }
    const g = AC.createGain(); g.connect(z); if (hallen) { const h = AC.createGain(); h.gain.value = hallen * (wohin === mG ? .5 : .9); g.connect(h); h.connect(hall); } return g;
  }
  function huelle(g, t, laut, an1, dauer) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(laut, t + an1); g.gain.exponentialRampToValueAtTime(.0004, t + an1 + dauer); }
  // wo: Zeitpunkt; form: sine, triangle, square, sawtooth; nach: Zielhöhe
  function o(t, f, dauer, { form = 'sine', laut = .2, nach, anstieg = .004, links = 0, hallen = 0, tief = 0, wohin = fG, zitter = 0 } = {}) {
    const w = AC.createOscillator(), g = ziel(wohin, links, hallen); w.type = form; w.frequency.setValueAtTime(Math.max(20, f), t); if (nach) w.frequency.exponentialRampToValueAtTime(Math.max(20, nach), t + dauer);
    if (zitter) { const v = AC.createOscillator(), vg = AC.createGain(); v.frequency.value = 5.4; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * zitter, t + Math.min(.3, dauer * .5)); v.connect(vg); vg.connect(w.frequency); v.start(t); v.stop(t + dauer + .1); }
    huelle(g, t, laut, anstieg, dauer); if (tief) { const q = AC.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = tief; w.connect(q); q.connect(g); } else w.connect(g); w.start(t); w.stop(t + anstieg + dauer + .05);
  }
  function r(t, dauer, { von = 1000, bis, art = 'bandpass', q = 1, laut = .2, anstieg = .003, links = 0, hallen = 0, wohin = fG } = {}) {
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = ziel(wohin, links, hallen); s.buffer = rausch; s.loop = true; f.type = art; f.Q.value = q; f.frequency.setValueAtTime(von, t); if (bis) f.frequency.exponentialRampToValueAtTime(bis, t + anstieg + dauer);
    huelle(g, t, laut, anstieg, dauer); s.connect(f); f.connect(g); s.start(t, Math.random()); s.stop(t + anstieg + dauer + .05);
  }
  function z(t, f, dauer, { laut = .3, links = 0, hallen = .2, wohin = fG, tief = 0 } = {}) { const s = AC.createBufferSource(), g = ziel(wohin, links, hallen); s.buffer = saite; s.playbackRate.value = f / saite.f; huelle(g, t, laut, .002, dauer); if (tief) { const q = AC.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = tief; s.connect(q); q.connect(g); } else s.connect(g); s.start(t); s.stop(t + dauer + .1); }

  /* Geräusche: (Zeit, h = Tonhöhe, l = Lautstärke, links) */
  const FX = {
    klick: (t, h, l, p) => { o(t, 620 * h, .05, { form: 'triangle', laut: .14 * l, nach: 420 * h, links: p }); r(t, .02, { von: 3200, laut: .06 * l, links: p }); },
    muenze: (t, h, l, p) => { o(t, 988 * h, .09, { form: 'triangle', laut: .16 * l, links: p }); o(t + .065, 1319 * h, .28, { form: 'triangle', laut: .16 * l, links: p, hallen: .25 }); },
    gold: (t, h, l, p) => [0, 4, 7, 12, 16].forEach((n, i) => o(t + i * .05, 784 * h * 2 ** (n / 12), .3, { form: 'triangle', laut: .12 * l, links: p, hallen: .4 })),
    sprung: (t, h, l, p) => { o(t, 280 * h, .2, { form: 'triangle', laut: .2 * l, nach: 640 * h, links: p }); r(t, .1, { von: 700, bis: 1800, laut: .06 * l, links: p }); },
    landen: (t, h, l, p) => { o(t, 150 * h, .14, { laut: .3 * l, nach: 55, links: p }); r(t, .09, { von: 500, art: 'lowpass', laut: .22 * l, links: p }); },
    wusch: (t, h, l, p) => r(t, .28, { von: 380 * h, bis: 1900 * h, q: .9, anstieg: .06, laut: .2 * l, links: p }),
    treffer: (t, h, l, p) => { o(t, 190 * h, .22, { form: 'triangle', laut: .34 * l, nach: 48, links: p }); r(t, .16, { von: 1400 * h, bis: 240, art: 'lowpass', laut: .34 * l, links: p }); },
    knack: (t, h, l, p) => { for (let i = 0; i < 4; i++) r(t + i * .022 + Math.random() * .012, .035, { von: (900 + Math.random() * 1600) * h, q: 3, laut: .3 * l, links: p }); o(t, 220 * h, .1, { form: 'triangle', laut: .2 * l, nach: 90, links: p }); },
    platsch: (t, h, l, p) => { r(t, .42, { von: 2600 * h, bis: 320, art: 'lowpass', laut: .34 * l, anstieg: .012, links: p }); for (let i = 0; i < 5; i++) o(t + .1 + i * .06 + Math.random() * .03, (420 + Math.random() * 500) * h, .07, { laut: .07 * l, nach: (900 + Math.random() * 500) * h, links: p }); },
    plopp: (t, h, l, p) => o(t, 260 * h, .11, { laut: .3 * l, nach: 720 * h, links: p }),
    schnee: (t, h, l, p) => { for (let i = 0; i < 3; i++) r(t + i * .03, .07, { von: (1700 + i * 500) * h, bis: 700, q: .8, laut: .16 * l, links: p }); },
    holz: (t, h, l, p) => { o(t, 330 * h, .09, { form: 'triangle', laut: .3 * l, nach: 200 * h, links: p }); o(t, 890 * h, .035, { laut: .14 * l, links: p }); r(t, .03, { von: 1500, q: 2, laut: .16 * l, links: p }); },
    stein: (t, h, l, p) => { o(t, 130 * h, .12, { form: 'triangle', laut: .3 * l, nach: 70, links: p }); r(t, .07, { von: 2200 * h, q: 1.6, laut: .22 * l, links: p }); },
    graben: (t, h, l, p) => { r(t, .16, { von: 700 * h, bis: 1500, q: .8, laut: .3 * l, anstieg: .02, links: p }); r(t + .16, .2, { von: 520 * h, art: 'lowpass', laut: .22 * l, anstieg: .02, links: p }); },
    metall: (t, h, l, p) => { for (const [f, k] of [[1, .16], [2.76, .1], [5.4, .06], [8.93, .03]]) o(t, 420 * h * f, .7 / Math.sqrt(f), { laut: k * l, links: p, hallen: .35 }); r(t, .03, { von: 5200, laut: .2 * l, links: p }); },
    glas: (t, h, l, p) => { for (const [f, k] of [[1, .12], [2.32, .08], [4.25, .05]]) o(t, 1250 * h * f, .5 / f, { laut: k * l, links: p, hallen: .4 }); },
    klirr: (t, h, l, p) => { r(t, .18, { von: 5200 * h, art: 'highpass', laut: .22 * l, links: p }); for (let i = 0; i < 6; i++) o(t + Math.random() * .16, (1800 + Math.random() * 3200) * h, .16, { laut: .05 * l, links: p, hallen: .3 }); },
    blatt: (t, h, l, p) => { for (let i = 0; i < 4; i++) r(t + i * .035, .06, { von: (3000 + Math.random() * 2500) * h, q: .7, laut: .09 * l, anstieg: .012, links: p }); },
    karte: (t, h, l, p) => { r(t, .06, { von: 1800 * h, bis: 4200, q: .8, laut: .2 * l, anstieg: .01, links: p }); r(t + .055, .03, { von: 900, laut: .16 * l, links: p }); },
    feuer: (t, h, l, p) => { r(t, .5, { von: 420 * h, bis: 180, art: 'lowpass', laut: .4 * l, anstieg: .05, links: p }); for (let i = 0; i < 5; i++) r(t + Math.random() * .4, .02, { von: 2600, q: 2, laut: .16 * l, links: p }); },
    knall: (t, h, l, p) => { r(t, .5, { von: 1600 * h, bis: 90, art: 'lowpass', laut: .6 * l, links: p, hallen: .3 }); o(t, 110 * h, .4, { laut: .45 * l, nach: 32, links: p }); },
    zisch: (t, h, l, p) => r(t, .35, { von: 5200 * h, bis: 2600, art: 'highpass', laut: .14 * l, anstieg: .02, links: p }),
    feder: (t, h, l, p) => { o(t, 180 * h, .3, { form: 'triangle', laut: .24 * l, nach: 720 * h, links: p, zitter: .05 }); },
    glocke: (t, h, l, p) => { for (const [f, k, d] of [[1, .2, 1.5], [2, .13, 1.1], [2.98, .08, .8], [4.2, .05, .5], [.5, .1, 1.3]]) o(t, 880 * h * f, d, { laut: k * l, links: p, hallen: .4 }); r(t, .02, { von: 4200, laut: .14 * l, links: p }); },
    trommel: (t, h, l, p) => { r(t, .07, { von: 2100 * h, q: .7, laut: .3 * l, links: p }); o(t, 190 * h, .06, { form: 'triangle', laut: .16 * l, nach: 140, links: p }); },
    klatschen: (t, h, l) => { for (let i = 0; i < 46; i++) { const w = Math.random() ** 1.5 * 1.7; r(t + w, .024, { von: (900 + Math.random() * 1500) * h, q: 1.6, laut: .13 * l * (1 - w * .42), links: Math.random() * 1.6 - .8, hallen: .1 }); } },
    falsch: (t, h, l, p) => { o(t, 196 * h, .16, { form: 'triangle', laut: .22 * l, links: p }); o(t + .12, 156 * h, .26, { form: 'triangle', laut: .22 * l, links: p }); },
    gut: (t, h, l, p) => [0, 4, 7].forEach((n, i) => o(t + i * .07, 523 * h * 2 ** (n / 12), .22, { form: 'triangle', laut: .18 * l, links: p, hallen: .25 })),
    zaehl: (t, h, l) => o(t, 523 * h, .16, { form: 'triangle', laut: .26 * l, hallen: .2 }),
    los: (t, h, l) => { for (const f of [784, 988, 1175]) o(t, f * h, .5, { form: 'triangle', laut: .13 * l, hallen: .3 }); },
    dran: (t, h, l) => { z(t, 392 * h, .5, { laut: .3 * l }); z(t + .1, 587 * h, .7, { laut: .3 * l }); },
    runde: (t, h, l) => [0, 4, 7, 12].forEach((n, i) => z(t + i * .1, 392 * h * 2 ** (n / 12), .8, { laut: .34 * l, hallen: .3 })),
    sieg: (t, h, l) => { [[0, 0], [0, .14], [0, .28], [5, .42], [4, .7], [5, .84], [9, .98], [12, 1.26]].forEach(([n, w]) => { for (const k of [0, 4, 7]) o(t + w, 523 * h * 2 ** ((n + k) / 12), n === 12 ? .9 : .22, { form: 'triangle', laut: .1 * l, hallen: .3 }); }); },
    verloren: (t, h, l) => [0, -2, -3, -7].forEach((n, i) => z(t + i * .2, 392 * h * 2 ** (n / 12), .9, { laut: .34 * l, hallen: .3 })),
  };
  function fx(name, { hoch = 1, laut = 1, links = 0, warte = 0 } = {}) { if (!AC || !an.ton || panik || AC.state !== 'running') return; FX[name]?.(AC.currentTime + warte + .001, hoch, laut, links); }
  function ton(f, dauer = .2, { warte = 0, ...m } = {}) { if (AC && an.ton && !panik && AC.state === 'running') o(AC.currentTime + warte, f, dauer, m); }

  /* Dauergeräusch wie Motor, Wind, Rollen: const g = K.dauer({ von: 300, art: 'lowpass' }); g.setz(laut, höhe) */
  function dauer({ von = 400, art = 'lowpass', q = .8, form } = {}) {
    let g = null, f = null, s = null;
    return { setz(laut, hoch = 1) {
      if (!AC || AC.state !== 'running') return;
      if (!s) { if (laut <= 0) return; g = ziel(fG); g.gain.value = 0; f = AC.createBiquadFilter(); f.type = art; f.Q.value = q; f.frequency.value = von; if (form) { s = AC.createOscillator(); s.type = form; s.frequency.value = von; f.frequency.value = von * 4; } else { s = AC.createBufferSource(); s.buffer = rausch; s.loop = true; } s.connect(f); f.connect(g); s.start(); }
      g.gain.setTargetAtTime(Math.max(0, laut), AC.currentTime, .06); (form ? s.frequency : f.frequency).setTargetAtTime(von * hoch, AC.currentTime, .06);
    } };
  }

  /* Musik: Aus wenigen Angaben entsteht ein Stück mit Bass, Begleitung, Melodie und Schlagzeug */
  function baue(l) {
    const { tempo = 104, ton: t = 'C', art = 'dur', akkorde = [1, 5, 6, 4], takt = 4, keim = 1, ruhe = .3, stimme = 'zupf', begleitung = 'zupf', schlag = 'leicht', swing = 0, lage = 0 } = l;
    const rnd = zufall(keim * 7919 + 13), L = LEITER[art], grund = 48 + ((NOTE[t] ?? 0) + 5) % 12 - 5, n = takt * 2; // Achtel je Takt
    const stufe = (s, okt = 0) => grund + 12 * (okt + Math.floor(s / 7)) + L[(s % 7 + 7) % 7];
    // Rhythmus: zwei Motive (A, B) über je zwei Takte, daraus A A' B A''
    const motiv = () => { const m = []; let i = 0; while (i < n * 2) { const stark = i % n === 0, w = rnd(), d = w < .42 ? 1 : w < .8 ? 2 : w < .92 ? 3 : 4; if (stark || rnd() > ruhe * .8) m.push([i, Math.min(d, n * 2 - i)]); i += d; } return m; };
    const A = motiv(), B = motiv(), teile = [];
    for (let k = 0; k < 2; k++) { // zwei Strophen zu acht Takten
      let s = 7 + (rnd() * 3 | 0); const mel = [], zug = {};
      [A, A, B, A].forEach((m, t2) => m.forEach(([i, d], j) => {
        const pos = t2 * 2 * n + i, ak = akkorde[(pos / n | 0) % akkorde.length] - 1, schwer = i % (n / 2) === 0; let q = m === A && t2 && zug[j] !== undefined ? s + zug[j] : s + [-2, -1, -1, 1, 1, 2, 3, -3][rnd() * 8 | 0];
        if (schwer) { let best = 99, w = q; for (let c = -14; c < 22; c++) if ([0, 2, 4].includes(((c - ak) % 7 + 7) % 7) && Math.abs(c - q) < best) { best = Math.abs(c - q); w = c; } q = w; }
        while (q > 13) q -= 7; while (q < 3) q += 7; if (t2 === 0) zug[j] = q - s; if (t2 === 3 && j === m.length - 1) q = ak + (ak < 3 ? 7 : 0); s = q; mel.push([pos, d, stufe(q, 1) + lage]);
      })); teile.push(mel);
    }
    const arp = [[0, 2, 4, 7, 4, 2, 4, 2], [0, 4, 2, 4, 7, 4, 2, 4], [0, 2, 4, 2, 7, 4, 2, 4]][rnd() * 3 | 0];
    return { tempo, takt, n, akkorde, stufe, teile, arp, stimme, begleitung, schlag, swing, art };
  }
  const STIMME = {
    bass: (t, m, d, l, p) => { o(t, hz(m - 12), d * .8 + .1, { form: 'triangle', laut: l * 1.5, anstieg: .012, tief: 900, wohin: mG, links: p * .4 }); o(t, hz(m), d * .5, { laut: l * .35, wohin: mG, links: p * .4 }); },
    harfe: (t, m, d, l, p) => { z(t, hz(m), Math.max(1.1, d * 2), { laut: l, wohin: mG, links: p, hallen: .5 }); o(t, hz(m) * 2, .5, { laut: l * .16, wohin: mG, links: -p, hallen: .5 }); },
    zupf: (t, m, d, l, p) => z(t, hz(m), Math.max(.5, d), { laut: l * 1.25, wohin: mG, links: p, hallen: .3 }),
    kalimba: (t, m, d, l, p) => { o(t, hz(m), .7, { laut: l * .9, wohin: mG, links: p, hallen: .35 }); o(t, hz(m) * 3.98, .1, { laut: l * .25, wohin: mG, links: p }); },
    glocke: (t, m, d, l, p) => { o(t, hz(m), 1.1, { laut: l * .7, wohin: mG, links: p, hallen: .5 }); o(t, hz(m) * 2.76, .4, { laut: l * .2, wohin: mG, links: p, hallen: .5 }); },
    floete: (t, m, d, l, p) => { o(t, hz(m), d * .95 + .08, { form: 'triangle', laut: l * .72, anstieg: .045, wohin: mG, links: p, hallen: .4, zitter: .006, tief: 2400 }); r(t, .09, { von: hz(m) * 2, q: 3, laut: l * .12, anstieg: .02, wohin: mG, links: p }); },
    orgel: (t, m, d, l, p) => { for (const [f, k] of [[1, .5], [2, .26], [3, .12]]) o(t, hz(m) * f, d + .05, { laut: l * k, anstieg: .02, wohin: mG, links: p, hallen: .25 }); },
    streicher: (t, m, d, l, p) => { for (const f of [.997, 1.004]) o(t, hz(m) * f, d + .3, { form: 'sawtooth', laut: l * .3, anstieg: .09, tief: 1500, wohin: mG, links: p, hallen: .5, zitter: .004 }); },
    akkordeon: (t, m, d, l, p) => { for (const [f, k] of [[1, .22], [1.006, .22], [2.01, .08]]) o(t, hz(m) * f, d + .04, { form: 'square', laut: l * k, anstieg: .03, tief: 1700, wohin: mG, links: p, hallen: .2 }); },
  };
  const bumm = (t, l) => o(t, 128, .2, { laut: .5 * l, nach: 42, wohin: mG }), tick = (t, l) => r(t, .035, { von: 7200, art: 'highpass', laut: .1 * l, wohin: mG, links: .25 }), klatsch = (t, l) => r(t, .12, { von: 1900, q: .8, laut: .2 * l, wohin: mG, hallen: .2 }), tom = (t, f, l) => o(t, f, .26, { form: 'triangle', laut: .36 * l, nach: f * .6, wohin: mG, hallen: .2 });
  const SCHLAG = {
    aus() {},
    leicht(t, i, n, k) { if (i === 0) bumm(t, .55 * k); if (i % 2 === 1) tick(t, .8 * k); if (i === n / 2) tick(t, 1.4 * k); },
    tanz(t, i, n, k) { if (i % 4 === 0 || i === 3 && n > 6) bumm(t, .85 * k); if (i % 4 === 2 || n === 6 && i) klatsch(t, .6 * k); tick(t, i % 2 ? .9 * k : .5 * k); },
    marsch(t, i, n, k) { if (i % 4 === 0) bumm(t, .9 * k); if (i % 2 === 0) klatsch(t, (i % 4 ? .7 : .25) * k); if (i === n - 1) klatsch(t, .4 * k); },
    trommeln(t, i, n, k) { const f = { 0: 92, 3: 124, 4: 92, 6: 164, 7: 124 }[i]; if (f) tom(t, f, .9 * k); if (i % 2) tick(t, .6 * k); },
    puls(t, i, n, k) { if (i % 4 === 0) bumm(t, .8 * k); if (i % 4 === 2) bumm(t + .02, .35 * k); },
  };
  function achtel(S, t, i) { // Achtel i seit Beginn, 32 Takte bis zur Wiederholung
    const tk = Math.floor(i / S.n) % 32, im = i % S.n, d8 = 30 / S.tempo, ak = S.akkorde[tk % S.akkorde.length] - 1, teil = tk >> 3, voll = teil === 0 ? .55 : teil === 3 ? .8 : 1;
    const bs = S.stufe(ak, 0) - (S.stufe(ak, 0) > 55 ? 12 : 0);
    if (im === 0 || im === S.n / 2 && S.takt === 4) { o(t, hz(im ? bs + (S.stufe(ak + 4) - S.stufe(ak)) : bs), d8 * 3.2, { form: 'triangle', laut: .26, tief: 700, wohin: mG }); }
    if (im === 0) for (const k of [0, 2, 4]) o(t, hz(S.stufe(ak + k, 1)), d8 * S.n * .98, { form: 'triangle', laut: .028, anstieg: d8 * 1.5, tief: 900, wohin: mG, hallen: .4, links: (k - 2) * .25 });
    if (!(teil === 0 && im % 2)) STIMME[S.begleitung](t, S.stufe(ak + S.arp[im % 8], 1) - (S.begleitung === 'zupf' ? 0 : 0), d8 * 1.5, .085 * voll, -.35);
    if (teil) for (const [p, d, m] of S.teile[teil === 2 ? 1 : 0]) if (p === (tk % 8) * S.n + im) STIMME[S.stimme](t, m, d * d8, .16, .18);
    SCHLAG[S.schlag](t, im, S.n, (teil === 0 ? .5 : 1) * (.45 + kraft));
  }
  function plan() {
    if (!AC || AC.state !== 'running' || !spielt || !an.musik || panik) { naechst = 0; return; }
    if (!naechst || naechst < AC.currentTime - .3) naechst = AC.currentTime + .08;
    while (naechst < AC.currentTime + .28) { const d8 = 30 / stueck.tempo; if (neuesStueck && schritt % stueck.n === 0) { stueck = neuesStueck; neuesStueck = null; schritt = 0; } achtel(stueck, naechst + (schritt % 2 ? stueck.swing * d8 * .5 : 0), schritt); schritt++; naechst += d8; }
  }
  stueck = baue(lied);
  return {
    fx, ton, dauer, wach, an, FX: Object.keys(FX),
    musik(v) { spielt = v; if (v && !uhr) uhr = setInterval(plan, 70); if (!v) { clearInterval(uhr); uhr = 0; naechst = 0; } },
    lied(l) { const n = baue(l); if (spielt && AC) neuesStueck = n; else { stueck = n; schritt = 0; } },
    stimmung(k) { kraft = Math.max(0, Math.min(1, k)); },
    setz(neu) { Object.assign(an, neu); pegel(); if (!an.musik) naechst = 0; },
    get ac() { return AC; },
    // Nur zum Prüfen: Stück ohne Lautsprecher rechnen
    async probe(l, sek = 20, ton) { const A = AC, H = [haupt, mG, fG, hall, rausch, saite]; AC = new OfflineAudioContext(2, 44100 * sek, 44100); const S = l ? baue(l) : stueck; haupt = AC.createGain(); haupt.connect(AC.destination); mG = AC.createGain(); mG.gain.value = .5; mG.connect(haupt); fG = AC.createGain(); fG.connect(haupt); hall = AC.createGain(); hall.gain.value = 0; hall.connect(haupt); if (!saite) throw new Error('erst wach()'); if (ton) FX[ton](.02, 1, 1, 0); else for (let i = 0; i * 30 / S.tempo < sek - 1; i++) achtel(S, i * 30 / S.tempo + .01, i + S.n * 8); const b = await AC.startRendering(); AC = A; [haupt, mG, fG, hall, rausch, saite] = H; return b; },
  };
};
