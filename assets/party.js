// Ablauf für kleine Partyspiele: Alle spielen gleichzeitig, alleine gegen Bots, online live gegen Freunde. Braucht welt.js, klang.js, spiel.js.
// Das Spiel beschreibt nur seine Regeln, Runden, Zählen, Tabellen, Bots, Netz und Siegertreppe macht diese Datei:
//   const G = Party({ titel, farbe, satz, tipps, welt: W, klang: K, eingabe, sek: 30, runden: 5, leute: [['Du', '#e53935'], ['Frieda', '#1e88e5'], …],
//     bahn(keim, runde)          Strecke für diese Runde bauen (bei allen gleich, darum nur Welt.zufall(keim) benutzen)
//     anfang(p)                  Startwerte setzen. p: { i, name, farbe, ich, stark (0 bis 1, Können des Bots), punkte }
//     lenk(E, p)                 darf aus dem Finger E.x und E.y machen     denk(p, E, dt)  dasselbe für den Bot: E.x, E.y, E.druck('a')
//     schritt(p, E, dt)          eigene Figur und Bots bewegen, Punkte in p.punkte schreiben, p.fertig = true beendet den Lauf früher
//     paket(p), lies(p, a)       Zahlen fürs Netz und zurück, winkel: [2] nennt die Stellen, die Winkel sind
//     zeig(p, dt), kamera(p, dt), danach(dt)     jedes Bild: Figur, Kamera, alles andere
//     rufe: { name(p, d) {…} }   Ereignisse, die alle sehen sollen: G.ruf(p, 'name', d)
//     figur(p), siegerort })     Figur für die Siegertreppe und wo sie steht
// G.t Zeit im Lauf, G.phase, G.P alle Spieler, G.ich eigene Figur, G.fx(p, 'muenze', {…}) Ton (leiser, wenn es ein anderer ist)
window.Party = o => {
  const W = o.welt, K = o.klang, T = window.THREE, TAFEL = 5.5, kopf = () => { const u = new Set(), n = new Set(); return { x: 0, y: 0, zug: null, unten: k => u.has(k), tipp: k => n.delete(k), druck(k, an = true) { if (!an) return void u.delete(k); if (!u.has(k)) n.add(k); u.add(k); }, leer() { u.clear(); n.clear(); this.x = this.y = 0; } }; };
  const S = Spiel({ ...o, start: los, neu: neustart, aufgeben: () => post({ type: 'plyon:mp:resign' }) }), E = S.eingabe(o.eingabe);
  const G = { S, E, W, K, P: [], phase: 'demo', t: 0, runde: 0, max: o.runden ?? 5, sek: o.sek ?? 30, ich: null, blick: 0, demo: true, ruf, fx };
  let netz = null, leit = true, keim = 1, bot = 'mittel', nachlauf = 0, tafelZeit = 0, da = new Set(), warte = 0, senden = 0, entschieden = false, summen = [], treppe = null, letzte = null, beste = 0;
  const post = m => { try { parent.postMessage(m, '*'); } catch { /* zu */ } }, sende = (data, to) => { if (netz) post({ type: 'plyon:mp:send', data, to: to ?? 'all', kurz: data.t === 'p' }); };
  const neuerKeim = () => 1 + Math.random() * 2e9 | 0, plaetze = () => G.P.length, aktiv = p => !p.aus;

  function besetze(liste) { // liste: [{ name, farbe, ich, art }]
    for (const p of G.P) { o.weg?.(p); if (p.modell) W.S.remove(p.modell); }
    G.P = liste.map((p, i) => ({ i, punkte: 0, aus: false, fertig: false, E: p.art === 'ich' ? E : kopf(), netzweg: [], versatz: 9, stark: 0, ...p })); G.ich = G.P.find(p => p.ich); G.blick = G.ich?.i ?? 0; summen = G.P.map(() => 0);
    G.P.forEach((p, i) => { p.stark = Math.max(.08, Math.min(1, ({ leicht: .28, mittel: .58, schwer: .9 }[bot] ?? .58) + [0, .06, -.07, 0][i % 4])); }); o.besetzt?.(G.P);
  }
  const leuteAllein = art => (o.leute).map(([name, farbe], i) => ({ name, farbe, ich: !i, art: i ? 'bot' : art }));
  const chips = () => S.leute(G.P.map(p => ({ name: p.name, farbe: p.farbe, ich: p.ich, punkte: summen[p.i] })));

  /* Runden */
  function stelle(k, r) { keim = k; G.runde = r; o.bahn(k, r); for (const p of G.P) { p.punkte = 0; p.fertig = false; p.E.leer?.(); p.weit = 0; o.anfang(p); p.netzweg = []; p.versatz = 9; } W.springe(); }
  function demo() { G.demo = true; G.phase = 'demo'; besetze(leuteAllein('bot')); G.t = 0; stelle(neuerKeim(), 1); }
  function los() {
    raeume(); K.musik(true);
    if (netz) { S.hinweis('Warte auf die anderen …'); da.add(netz.seat); sende({ t: 'da' }); return; }
    G.demo = false; beste = 0; besetze(leuteAllein('ich')); chips(); runde(1, neuerKeim());
  }
  function neustart() { S.zu(); los(); }
  function runde(r, k, rest) { S.zu(); S.hinweis(null); raeume(); G.demo = false; if (r === 1 && rest === undefined) { summen = G.P.map(() => 0); chips(); } stelle(k, r); G.phase = 'zaehl'; G.t = rest === undefined ? -3.05 : G.sek - rest; letzte = null; S.unter(`Runde ${r} von ${G.max}`); S.uhr(G.sek); E.ruhe(); E.zeig(!!G.ich && !G.ich.aus); S.da(); S.anzeige(true); K.stimmung(.4 + .6 * r / G.max); }
  function zuEnde() { // eigener Lauf vorbei: kurz ausrollen, dann Tabelle
    G.phase = 'aus'; nachlauf = 1.15; S.uhr(0); S.gross(o.schluss ?? 'Zeit um!'); K.fx('los', { hoch: .75 }); E.zeig(false); if (netz && G.ich && !G.ich.aus) sende({ t: 'fertig', r: G.runde, n: G.ich.punkte });
  }
  function auswerten() { // nur wer leitet
    const plus = G.P.map(p => p.aus ? 0 : Math.round(p.punkte)); summen = summen.map((s, i) => s + plus[i]); const d = { t: 'tafel', r: G.runde, plus, p: summen }; if (netz) { sende(d); post({ type: 'plyon:mp:save', state: stand('tafel') }); } else if (G.ich) beste = Math.max(beste, plus[G.ich.i]); zeigTafel(d);
  }
  const stand = ph => ({ v: 2, phase: ph, runde: G.runde, max: G.max, keim, punkte: summen, out: G.P.map(p => p.aus) });
  function zeigTafel(d) {
    summen = d.p; G.phase = 'tafel'; tafelZeit = TAFEL; const letzteR = G.runde >= G.max; chips(); G.P.forEach(p => S.aus(p.i, p.aus)); E.zeig(false); K.fx('runde');
    const zeilen = G.P.map(p => ({ name: p.name, farbe: p.farbe, ich: p.ich, aus: p.aus, plus: d.plus[p.i], wert: d.p[p.i] }));
    S.tafel({ titel: letzteR ? 'Letzte Runde geschafft' : `Runde ${G.runde} von ${G.max}`, zeilen, text: o.zeile?.(G) ?? '', knopf: netz ? '' : letzteR ? 'Zur Siegerehrung' : 'Nächste Runde', unten: true }).then(() => { if (!netz && G.phase === 'tafel') weiter(); });
  }
  function weiter() {
    if (G.runde >= G.max || G.P.filter(aktiv).length < 2 && netz) { if (netz) { const rk = rang(); sende({ t: 'ende', p: summen }); post({ type: 'plyon:mp:end', state: stand('ende'), winner: rk[0], ranking: rk, reason: 'Alle Runden gespielt' }); } return ende(); }
    const r = G.runde + 1, k = neuerKeim(); if (netz) { sende({ t: 'los', r, k, p: summen }); post({ type: 'plyon:mp:save', state: { ...stand('lauf'), runde: r, keim: k } }); } runde(r, k);
  }
  const rang = () => G.P.map(p => p.i).sort((a, b) => (G.P[a].aus - G.P[b].aus) || summen[b] - summen[a]);

  /* Siegertreppe */
  function raeume() { if (treppe) { W.S.remove(treppe); treppe = null; } for (const p of G.P) if (p.modell) p.modell.visible = true; o.treppe?.(false); }
  function ende() {
    if (G.phase === 'ende') return; G.phase = 'ende'; if (!netz && beste > 0) post({ type: 'plyon:score', score: beste, mode: 'runde' }); S.zu(); S.hinweis(null); S.anzeige(false); E.zeig(false); G.t = 0; const rk = rang(), [x, y, z] = o.siegerort ?? [0, 0, 0]; treppe = new T.Group(); treppe.position.set(x, y, z); treppe.figuren = []; o.treppe?.(true);
    const stufe = [[0, 1.5], [-2.3, 1], [2.3, .6], [4.5, .16]];
    rk.forEach((i, n) => {
      const p = G.P[i], [px, h] = stufe[n]; if (p.modell) p.modell.visible = false; const b = new T.Mesh(Welt.G.kasten(2.1, h, 2.1, .14), Welt.mat(p.farbe, { rau: .6 })); b.position.set(px, h / 2, 0); b.castShadow = b.receiveShadow = true; treppe.add(b);
      const f = o.figur(p, summen[i]); f.position.set(px, h, 0); treppe.add(f); treppe.figuren.push([f, h, n]);
      const s = W.schild(p.name, '#ffffff', .8); s.position.set(px, h + (o.figurHoehe ?? 2.4) + .35, 0); treppe.add(s);
    });
    W.S.add(treppe); W.springe(); const ich = G.ich?.i ?? -1, platz = rk.indexOf(ich); K.fx(platz === 0 || ich < 0 ? 'sieg' : 'runde'); W.konfetti(x, y + 5, z, 120);
    const zeilen = G.P.map(p => ({ name: p.name, farbe: p.farbe, ich: p.ich, aus: p.aus, wert: summen[p.i] })), titel = ich < 0 || platz < 0 ? 'Siegerehrung' : ['Gewonnen!', 'Zweiter Platz', 'Dritter Platz', 'Vierter Platz'][platz];
    setTimeout(() => { if (G.phase === 'ende') S.tafel({ titel, zeilen, knopf: netz ? '' : 'Noch mal spielen', unten: true, neuSortieren: false }).then(() => { if (!netz) los(); }); }, 900);
  }

  /* Netz */
  function starteNetz(d) {
    entschieden = true; netz = { seat: d.seat | 0 }; S.live = true; leit = (d.host ?? 0) === netz.seat; da = new Set(); warte = 24; const r = d.settings?.runden; if (Number.isInteger(r) && r > 0) G.max = r; o.einstellen?.(d.settings ?? {});
    besetze((d.names ?? []).map((name, i) => ({ name, farbe: o.leute[i][1], ich: i === netz.seat, art: i === netz.seat ? 'ich' : 'netz' }))); (d.out ?? []).forEach((a, i) => raus(i, a)); G.phase = 'demo'; G.demo = true; G.t = 0; stelle(neuerKeim(), 1);
    const s = d.state?.v === 2 && d.state.punkte?.length === plaetze() ? d.state : null; if (s) { summen = s.punkte; G.max = s.max; G.runde = s.runde; }
    if (d.status === 'done') { S.ohneStartbild(); chips(); G.runde = G.max; return ende(); }
    if (!s) return S.startbild({ knopf: 'Bereit' });
    S.ohneStartbild(); chips(); K.musik(true); G.P.forEach(p => da.add(p.i)); if (leit) { S.hinweis('Gleich geht es weiter …'); setTimeout(() => { const nr = s.phase === 'tafel' ? s.runde + 1 : s.runde; if (nr > G.max) { G.runde = G.max; return weiter(); } const k = neuerKeim(); sende({ t: 'los', r: nr, k, p: summen }); runde(nr, k); }, 1200); } else { S.hinweis('Verbinde …'); sende({ t: 'wo' }); }
  }
  function raus(i, a) { const p = G.P[i]; if (!p || p.aus === !!a) return; p.aus = !!a; S.aus(i, p.aus); if (p.modell) p.modell.visible = !p.aus; if (p.ich) { E.zeig(false); G.blick = G.P.find(aktiv)?.i ?? 0; } }
  function empfang(von, d) {
    const p = G.P[von]; if (!p || !d) return;
    if (d.t === 'da') { da.add(von); if (da.has(netz.seat) && G.phase === 'demo') S.hinweis(warten()); }
    else if (d.t === 'los') { summen = d.p; if (d.r > 1) chips(); G.P.forEach(x => S.aus(x.i, x.aus)); if (Spiel.da && !S.laeuft) S.ohneStartbild(); runde(d.r, d.k); if (d.r > 1) chips(); }
    else if (d.t === 'p' && Array.isArray(d.d) && G.phase !== 'demo') { p.versatz = Math.min(p.versatz + .004, G.t - d.z); p.netzweg.push({ t: d.z, a: d.d }); if (p.netzweg.length > 14) p.netzweg.shift(); p.punkte = d.n; }
    else if (d.t === 'x') o.rufe?.[d.n]?.(p, d.d);
    else if (d.t === 'fertig' && d.r === G.runde) { p.punkte = d.n; p.gemeldet = d.r; }
    else if (d.t === 'tafel') { G.runde = d.r; zeigTafel(d); }
    else if (d.t === 'ende') { summen = d.p; ende(); }
    else if (d.t === 'wo' && leit) sende({ t: 'stand', ph: G.phase, r: G.runde, k: keim, p: summen, rest: G.sek - G.t, live: G.P.map(x => x.punkte) }, von);
    else if (d.t === 'stand' && von !== netz.seat) { summen = d.p; chips(); if (d.ph === 'zaehl' || d.ph === 'lauf' && d.rest > 4) { runde(d.r, d.k, Math.min(d.rest, G.sek)); G.P.forEach((x, i) => { x.punkte = d.live[i]; }); if (d.rest > G.sek) G.t = G.sek - d.rest; } else S.hinweis('Gleich geht die nächste Runde los.'); }
  }
  const warten = () => { const f = G.P.filter(p => !p.aus && !da.has(p.i)).map(p => p.name); return f.length ? `Warte auf ${f.join(' und ')} …` : 'Gleich geht es los …'; };
  addEventListener('message', e => {
    const d = e.data; if (!d || typeof d.type !== 'string') return;
    if (d.type === 'plyon:settings') { const s = d.settings ?? {}; if (s.bot) bot = s.bot; if (Number.isInteger(s.runden)) G.max = s.runden; o.einstellen?.(s); if (!entschieden) allein(); }
    else if (d.type === 'plyon:allein') allein();
    else if (d.type === 'plyon:mp:start') starteNetz(d);
    else if (!netz) return;
    else if (d.type === 'plyon:mp:msg') empfang(d.from, d.data);
    else if (d.type === 'plyon:mp:lead') { leit = d.seat === netz.seat; tafelZeit = Math.max(tafelZeit, 1.5); warte = Math.min(warte, 6); }
    else if (d.type === 'plyon:mp:sync') { if (!leit) sende({ t: 'wo' }); }
    else if (d.type === 'plyon:mp:update') { (d.out ?? []).forEach((a, i) => raus(i, a)); if (d.status === 'done' && G.phase !== 'ende') { if (d.state?.punkte?.length === plaetze()) summen = d.state.punkte; ende(); } }
  });
  function allein() { if (entschieden) return; entschieden = true; clearTimeout(frist); S.startbild(); }
  // Ereignis: bei allen dasselbe tun
  function ruf(p, name, d) { o.rufe?.[name]?.(p, d); if (netz && (p.ich || p.art === 'bot')) sende({ t: 'x', n: name, d }); }
  function fx(p, name, m = {}) { if (G.demo) return; const meins = !p || p.i === G.blick; if (!meins && !p.nah) return; K.fx(name, meins ? m : { ...m, laut: (m.laut ?? 1) * .3 }); }

  /* Zwischen zwei Paketen gleiten, 150 ms hinterher */
  function gleite(p) {
    const s = p.netzweg; if (!s?.length) return; const z = G.t - p.versatz - .15; let i = s.length - 1; while (i > 0 && s[i - 1].t > z) i--; const b = s[i], a = s[Math.max(0, i - 1)], k = b.t > a.t ? Math.max(0, Math.min(1.6, (z - a.t) / (b.t - a.t))) : 1;
    o.lies(p, b.a.map((v, j) => { let d = v - (a.a[j] ?? v); if (o.winkel?.includes(j)) d = Math.atan2(Math.sin(d), Math.cos(d)); return o.fest?.includes(j) ? v : a.a[j] === undefined ? v : v - d + d * k; }));
  }

  /* Schleife */
  function schritt(dt) {
    if (G.phase === 'ende') { G.t += dt; return; }
    if (netz && G.phase === 'demo') { warte -= dt; if (leit && da.has(netz.seat) && (warte < 0 || G.P.every(p => p.aus || da.has(p.i)))) { const k = neuerKeim(); summen = G.P.map(() => 0); sende({ t: 'los', r: 1, k, p: summen }); G.runde = 1; G.demo = false; post({ type: 'plyon:mp:save', state: { ...stand('lauf'), runde: 1, keim: k } }); runde(1, k); return; } if (da.has(netz.seat)) return; }
    if (G.phase === 'tafel') { tafelZeit -= dt; if (netz && leit && tafelZeit <= 0) weiter(); return; }
    if (G.phase === 'aus') { nachlauf -= dt; G.t += dt; if (nachlauf > .35) bewege(dt * .55, true); if (leit && nachlauf <= 0 && (!netz || nachlauf < -4 || G.P.every(p => p.aus || p.art !== 'netz' || p.gemeldet === G.runde))) auswerten(); return; }
    const vor = G.t; G.t += dt;
    if (G.phase === 'zaehl') { for (const n of [3, 2, 1]) if (vor < -n && G.t >= -n || n === 3 && vor < -3) { if (letzte !== n) { letzte = n; S.gross(n); K.fx('zaehl'); } } if (G.t >= 0) { G.phase = 'lauf'; S.gross('Los!'); K.fx('los'); } else { o.vorher?.(dt); return; } }
    bewege(dt);
    if (G.phase === 'lauf') { S.uhr(G.sek - G.t); for (const p of G.P) S.punkte(p.i, summen[p.i] + Math.round(p.punkte)); if (netz && G.ich && !G.ich.aus && (senden -= dt) <= 0) { senden = .125; sende({ t: 'p', z: +G.t.toFixed(2), n: Math.round(G.ich.punkte), d: o.paket(G.ich).map(v => Math.round(v * 100) / 100) }); } }
    if (G.t >= G.sek || G.P.every(p => p.aus || p.fertig)) { if (G.phase === 'demo') { G.t = 0; stelle(neuerKeim(), 1); } else zuEnde(); }
  }
  let reihe = 0; // jeden Schritt fängt ein anderer an, sonst schnappt der Erste den anderen alles weg
  function bewege(dt, aus) {
    const n = G.P.length; reihe = (reihe + 1) % n;
    for (let k = 0; k < n; k++) {
      const p = G.P[(k + reihe) % n];
      if (p.aus) continue; if (p.art === 'netz' && !G.demo) { gleite(p); continue; }
      if (p.fertig) { p.weit += dt; if (p.ich && p.weit > 1.6 && G.blick === p.i) G.blick = G.P.find(x => !x.aus && !x.fertig)?.i ?? p.i; }
      const e = p.art === 'ich' && G.test.auto ? p.EA ??= kopf() : p.E;
      if (e === E) { E.lies(); o.lenk?.(E, p); if (aus) E.x = E.y = 0; } else if (aus) e.leer(); else if (!p.fertig) o.denk(p, e, dt);
      o.schritt(p, e, dt);
    }
    o.gemeinsam?.(dt);
  }
  function bild(dt) {
    if (G.phase === 'ende') {
      const [x, y, z] = o.siegerort ?? [0, 0, 0], a = Math.sin(G.t * .35) * .55, hoch = innerHeight > innerWidth, gr = Math.max(1, (o.figurHoehe ?? 2.4) / 2.7), d = (hoch ? 13.6 : 10.4) * gr, tief = (hoch ? 2 : 1.2) * gr; for (const [f, h, n] of treppe?.figuren ?? []) { f.position.y = h + (n < 1 ? Math.abs(Math.sin(G.t * 4.2)) * .42 : n < 3 ? Math.abs(Math.sin(G.t * 3 + n)) * .12 : 0); f.rotation.y = Math.sin(G.t * 1.4 + n) * .3; }
      if (Math.random() < dt * 1.6) W.konfetti(x + (Math.random() - .5) * 7, y + 6, z, 16);
      W.folge(x, y, z); W.kamera(dt, [x + 1 + Math.sin(a) * d, y + 4.3 * gr, z + Math.cos(a) * d], [x + (hoch ? 1.1 : -1.4), y + 1.9 * gr - tief, z], 4); o.danach?.(dt); W.bild(dt); return;
    }
    const b = G.P[G.blick] ?? G.P[0]; for (const p of G.P) { if (p.aus) continue; p.nah = b && p !== b && p.x !== undefined && Math.hypot((p.x ?? 0) - (b.x ?? 0), (p.z ?? 0) - (b.z ?? 0)) < 16; o.zeig(p, dt); }
    if (b) (G.demo && o.demoKamera ? o.demoKamera : o.kamera)(b, dt); o.danach?.(dt); W.bild(dt);
  }
  const frist = setTimeout(allein, parent === window ? 0 : 1500);
  setTimeout(() => { demo(); S.schleife({ schritt, bild }); if (parent !== window) post({ type: 'plyon:mp:ready' }); }, 0);
  window.addEventListener('pagehide', () => clearTimeout(frist)); G.test = { ende, auswerten, zuEnde, runde: (r, k = neuerKeim()) => runde(r, k), get netz() { return netz; }, get leit() { return leit; }, get summen() { return summen; }, set summen(v) { summen = v; }, setz: t => { G.t = t; } }; Party.da = G;
  return G;
};
