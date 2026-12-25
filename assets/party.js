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
// Mehr Tiefe, alles freiwillig (Vorlage games/zu-viert/schneckenspur.html):
//     arten: { eis: { n: 'Glatteis', t: 'Alle rutschen' } }     Sonderrunden ab der zweiten Runde, G.art sagt welche gerade läuft, die letzte von dreien zählt doppelt
//     kraefte: { turbo: { n: 'Turbo', t: 'Du bist schneller', farbe: '#ffb020', sek: 6 } }, kisten: { ort(z) → [x, z] }     Kisten auf dem Feld,
//       p.kraft sagt, was jemand gerade hat, nimmt(p, id) läuft beim Öffnen (für alles, was sofort wirkt). hoch(k) → Höhe, stelle(k) → [x, y, z], abstand(p, k),
//       nicht(p) → true, wenn p gerade nichts nehmen kann, jeder: true lässt die Kiste für die anderen liegen, bots: false, wenn denk selbst hinsteuert (G.kisten)
//     pokale: [['Blumenpokal', ['', 'eis']], ['…', ['eis', ''], 'Name vom Chef']]     Reise für alleine: Runden mit festen Arten, immer stärkere Bots, Sterne, Talente
// G.t Zeit im Lauf, G.phase, G.P alle Spieler, G.ich eigene Figur, G.fx(p, 'muenze', {…}) Ton (leiser, wenn es ein anderer ist)
window.Party = o => {
  const W = o.welt, K = o.klang, T = window.THREE, TAFEL = 5.5, kopf = () => { const u = new Set(), n = new Set(); return { x: 0, y: 0, zug: null, unten: k => u.has(k), tipp: k => n.delete(k), druck(k, an = true) { if (!an) return void u.delete(k); if (!u.has(k)) n.add(k); u.add(k); }, leer() { u.clear(); n.clear(); this.x = this.y = 0; } }; };
  const S = Spiel({ ...o, ...(o.pokale ? { pausenwahl: [['Neu starten', 'neu'], ['Zum Menü', menue]] } : {}), start: () => netz || !o.pokale ? los() : pokalLos(naechster()), neu: neustart, aufgeben: () => post({ type: 'plyon:mp:resign' }) }), E = S.eingabe(o.eingabe);
  const G = { S, E, W, K, P: [], phase: 'demo', t: 0, runde: 0, max: o.runden ?? 5, sek: o.sek ?? 30, ich: null, blick: 0, demo: true, ruf, fx, art: '', kisten: [], pokal: null, finale: false, kraefte: o.kraefte };
  let netz = null, leit = true, keim = 1, bot = 'mittel', nachlauf = 0, tafelZeit = 0, da = new Set(), warte = 0, senden = 0, entschieden = false, summen = [], treppe = null, letzte = null, beste = 0, frei = o.runden ?? 5;
  const save = (() => { try { return JSON.parse(localStorage.getItem('pokale')) ?? {}; } catch { return {}; } })(); save.s ??= {}; save.p ??= {}; const sichern = () => { try { localStorage.setItem('pokale', JSON.stringify(save)); } catch { /* zu */ } };
  const post = m => { try { parent.postMessage(m, '*'); } catch { /* zu */ } }, sende = (data, to) => { if (netz) post({ type: 'plyon:mp:send', data, to: to ?? 'all', kurz: data.t === 'p' }); };
  const neuerKeim = () => 1 + Math.random() * 2e9 | 0, plaetze = () => G.P.length, aktiv = p => !p.aus;

  function besetze(liste) { // liste: [{ name, farbe, ich, art }]
    for (const p of G.P) { o.weg?.(p); if (p.modell) W.S.remove(p.modell); }
    G.P = liste.map((p, i) => ({ i, punkte: 0, aus: false, fertig: false, E: p.art === 'ich' ? E : kopf(), netzweg: [], versatz: 9, stark: 0, ...p })); G.ich = G.P.find(p => p.ich); G.blick = G.ich?.i ?? 0; summen = G.P.map(() => 0);
    G.P.forEach((p, i) => { p.stark = Math.max(.08, Math.min(1, (G.pokal !== null ? .2 + .62 * G.pokal / Math.max(1, o.pokale.length - 1) : { leicht: .28, mittel: .58, schwer: .9 }[bot] ?? .58) + [0, .06, -.07, 0][i % 4])); p.boss = G.pokal !== null && i === G.P.length - 1 && !!o.pokale[G.pokal][2]; if (p.boss) { p.name = o.pokale[G.pokal][2]; p.stark = Math.min(1, p.stark + .22); } p.talent = p.ich && !netz && !G.demo ? save.talent ?? '' : ''; }); o.besetzt?.(G.P);
  }
  const leuteAllein = art => (o.leute).map(([name, farbe], i) => ({ name, farbe, ich: !i, art: i ? 'bot' : art }));
  const chips = () => S.leute(G.P.map(p => ({ name: p.name, farbe: p.farbe, ich: p.ich, punkte: summen[p.i] })));

  /* Runden */
  function stelle(k, r, art = '') { keim = k; G.runde = r; G.art = art; packe(k); o.bahn(k, r); for (const p of G.P) { p.punkte = 0; p.fertig = false; p.E.leer?.(); p.weit = 0; p.kraft = ''; p.kraftT = 0; p.chefT = 5; o.anfang(p); if (p.boss) kroene(p); p.netzweg = []; p.versatz = 9; } W.springe(); }
  // Kisten: bei allen dieselben, weil sie aus dem Keim kommen
  function packe(k) { G.kisten = []; if (G.demo || !o.kraefte) return; const z = Welt.zufall(k % 1e9 + 77), ids = Object.keys(o.kraefte), q = o.kisten; let t = q.jeder ? 0 : 5 + z() * 3, i = 0; while (q.jeder ? i < q.jeder : t < G.sek - 6) { const [x, y] = q.ort(z, i); G.kisten.push({ i: i++, x, z: y, t: q.jeder ? -99 : t, bis: q.jeder ? 1e9 : t + 11, art: ids[z() * ids.length | 0], weg: new Set() }); t += (q.alle ?? 8) * (.75 + z() * .5); } }
  const offen = (p, k) => G.t > k.t && G.t < k.bis && !(o.kisten.jeder ? k.weg.has(p.i) : k.weg.size), weit = (p, k) => o.kisten.abstand?.(p, k) ?? Math.hypot(p.x - k.x, p.z - k.z);
  function gib(p, id, k) { const q = o.kraefte[id]; p.kraft = id; p.kraftT = p.kraftV = q.sek * (p.talent === 'lang' ? 1.5 : 1); o.nimmt?.(p, id); fx(p, 'gold'); if (p.ich) S.ruf(`${q.n}: ${q.t}`, 2); const m = k ? ort(k) : p.modell ? [p.modell.position.x, p.modell.position.y + 1, p.modell.position.z] : null; if (m) W.funken(...m, { n: 18, farbe: [q.farbe, '#ffffff'], tempo: 4, hoch: 5, groesse: .3, form: 2 }); }
  const ort = k => o.kisten.stelle?.(k) ?? [k.x, o.kisten.hoch?.(k) ?? 0, k.z];
  let kisteV = null, auraV = null; function kroene(p) { if (!p.modell || p.krone) return; p.krone = new T.Mesh(Welt.bau([[Welt.G.rohr(.36, .32, .2, 16), '#ffc42a', [0, 0, 0]], ...Array.from({ length: 6 }, (_, i) => [Welt.G.kegel(.11, .3, 6), ['#ffc42a', '#fff0a0'], [Math.sin(i * 1.047) * .32, .2, Math.cos(i * 1.047) * .32]])]), Welt.mat('#ffffff', { bunt: true, rau: .3, leucht: '#5a3000' })); p.krone.position.y = (o.figurHoehe ?? 2.4) + (o.kroneHoch ?? .3); p.modell.add(p.krone); }
  function zeigKisten(dt) {
    if (!o.kraefte) return; kisteV ??= W.viele(Welt.bau([[Welt.G.kasten(.95, .72, .95, .1), '#ffffff', [0, .4, 0]], [Welt.G.kasten(1.08, .24, 1.08, .08), '#ffffff', [0, .82, 0]], [Welt.G.kasten(.22, 1.1, 1.12, .04), '#fff2c8', [0, .5, 0]], [Welt.G.kasten(1.12, 1.1, .22, .04), '#fff2c8', [0, .5, 0]], [Welt.G.ring(.2, .07, 14), '#fff2c8', [-.18, 1.08, 0], [0, 0, .5]], [Welt.G.ring(.2, .07, 14), '#fff2c8', [.18, 1.08, 0], [0, 0, -.5]]]), Welt.mat('#ffffff', { bunt: true, rau: .4 }), 30); auraV ??= W.viele(Welt.G.ring(1.05, .07, 40).rotateX(Math.PI / 2), Welt.mat('#ffffff', { durch: .85 }), 8, { wirft: false }); kisteV.neu(); auraV.neu(); const b = G.P[G.blick] ?? G.P[0], t = W.zeit;
    if (G.phase !== 'ende') { for (const k of G.kisten) if (b && offen(b, k)) { const [x, y, z] = ort(k), u = Math.min(1, (G.t - k.t) * 3), r = k.bis - G.t; if (r < 2 && Math.sin(t * 20) > .4) continue; kisteV.da(x, y + (1 - u) * 6 + Math.abs(Math.sin(t * 3 + k.i)) * .16, z, t * .9 + k.i, .95, Math.sin(t * 2.2 + k.i) * .08, 0, o.kraefte[k.art].farbe); } for (const p of G.P) if (p.kraftT > 0 && !p.aus && p.modell?.visible) { const m = p.modell.position; auraV.da(m.x, m.y + .12, m.z, 0, (1 + Math.sin(t * 8) * .06) * (o.kisten.aura ?? 1) * (p.kraftT < 1.2 && Math.sin(t * 22) > 0 ? .6 : 1), 0, 0, o.kraefte[p.kraft].farbe); if (Math.random() < dt * 5) W.funken(m.x + (Math.random() - .5), m.y + .3, m.z + (Math.random() - .5), { n: 1, farbe: o.kraefte[p.kraft].farbe, tempo: .5, hoch: 2.4, groesse: .22, form: 1, leben: .7, fall: 0 }); } }
    kisteV.fertig(); auraV.fertig(); if (o.kisten.mess !== false) { const p = G.ich; if (p?.kraftT > 0 && G.phase === 'lauf') S.mess(p.kraftT / p.kraftV, o.kraefte[p.kraft].farbe); else S.mess(null); }
  }
  const waehle = r => { if (!o.arten) return ''; if (G.pokal !== null) return o.pokale[G.pokal][1][r - 1] ?? ''; if (r < 2) return ''; const l = Object.keys(o.arten).filter(a => !alteArt.includes(a)), a = l[Math.random() * l.length | 0]; alteArt.push(a); if (alteArt.length >= Object.keys(o.arten).length - 1) alteArt = [a]; return a; }; let alteArt = [];

  /* Reise alleine: Pokale, Sterne, Talente */
  const sterne = () => Object.values(save.s).reduce((a, b) => a + b, 0), naechster = () => { const n = o.pokale.findIndex((_, i) => !save.s[i]); return n < 0 ? o.pokale.length - 1 : n; };
  const TAL = { '': { n: 'Kein Talent', t: 'Ohne Hilfe', bild: 'haken', ab: 0 }, lang: { n: 'Langer Atem', t: 'Kräfte aus Kisten halten länger', bild: 'uhr', ab: 4 }, griff: { n: 'Lange Arme', t: 'Kisten nimmst du schon von weitem', bild: 'hand', ab: 9 }, start: { n: 'Vorrat', t: 'Jede Runde beginnt mit einer Kraft', bild: 'blitz', ab: 15 } };
  function menue() { S.zu(); S.hinweis(null); S.mess(null); raeume(); G.pokal = null; demo(); startbild(); }
  function startbild() { if (!o.pokale) return S.startbild(); const n = naechster(), st = sterne(); S.startbild({ knopf: st ? `Pokal ${n + 1} spielen` : 'Los geht’s', stand: st ? `${st} von ${o.pokale.length * 3} Sternen` : '', mehr: [['Pokale', pokalWahl], ['Freies Spiel', los, true], ['Talente', talentWahl]] }); }
  const artName = a => a ? o.arten[a].n : 'Normal';
  async function pokalWahl() { const w = await S.karten({ titel: 'Pokale', text: 'Zweiter Platz: ein Stern. Sieg: zwei. Sieg mit großem Vorsprung: drei.', karten: o.pokale.map(([n, r, chef], i) => ({ bild: i && !save.s[i - 1] ? 'schloss' : 'pokal', name: n, text: (chef ? `Chef: ${chef}. ` : '') + r.map(artName).join(', '), rechts: `${save.s[i] ?? 0}/3`, wert: i, aus: i > 0 && !save.s[i - 1], boss: !!chef })), knoepfe: [['Zurück', null]] }); if (w !== null) { S.ohneStartbild(); pokalLos(w); } }
  async function talentWahl() { const st = sterne(), w = await S.karten({ titel: 'Talente', text: `Du hast ${st} Sterne. Ein Talent darf mit, alleine und nicht online.`, karten: Object.entries(TAL).map(([id, q]) => ({ bild: st < q.ab ? 'schloss' : q.bild, name: q.n, text: q.t, rechts: (save.talent ?? '') === id ? 'dabei' : st < q.ab ? `ab ${q.ab}` : '', wert: id, aus: st < q.ab })), knoepfe: [['Zurück', null]] }); if (w !== null) { save.talent = w; sichern(); } }
  function pokalLos(i) { raeume(); S.zu(); K.musik(true); G.demo = false; G.pokal = i; beste = 0; G.max = o.pokale[i][1].length; besetze(leuteAllein('ich')); chips(); runde(1, neuerKeim(), undefined, waehle(1)); }
  function demo() { G.demo = true; G.phase = 'demo'; besetze(leuteAllein('bot')); G.t = 0; stelle(neuerKeim(), 1); }
  function los() {
    raeume(); K.musik(true);
    if (netz) { S.hinweis('Warte auf die anderen …'); da.add(netz.seat); sende({ t: 'da' }); return; }
    G.demo = false; if (G.pokal !== null) G.max = frei; G.pokal = null; alteArt = []; beste = 0; besetze(leuteAllein('ich')); chips(); runde(1, neuerKeim());
  }
  function neustart() { S.zu(); if (G.pokal !== null) pokalLos(G.pokal); else los(); }
  function runde(r, k, rest, art = '') { S.zu(); S.hinweis(null); raeume(); G.demo = false; if (r === 1 && rest === undefined) { summen = G.P.map(() => 0); chips(); } G.finale = !!o.arten && G.max > 2 && r === G.max; stelle(k, r, art); G.phase = 'zaehl'; const q = o.arten?.[art]; G.t = rest === undefined ? q ? -4.9 : -3.05 : G.sek - rest; if (q && rest === undefined) { S.ruf(q.n, 4.4); S.hinweis(q.t); } letzte = null; S.unter(G.finale ? 'Finale, zählt doppelt' : `Runde ${r} von ${G.max}`); S.uhr(G.sek); E.ruhe(); E.zeig(!!G.ich && !G.ich.aus); S.da(); S.anzeige(true); K.stimmung(.4 + .6 * r / G.max); }
  function zuEnde() { // eigener Lauf vorbei: kurz ausrollen, dann Tabelle
    G.phase = 'aus'; nachlauf = 1.15; S.uhr(0); S.gross(o.schluss ?? 'Zeit um!'); K.fx('los', { hoch: .75 }); E.zeig(false); if (netz && G.ich && !G.ich.aus) sende({ t: 'fertig', r: G.runde, n: G.ich.punkte });
  }
  function auswerten() { // nur wer leitet
    const roh = G.P.map(p => p.aus ? 0 : Math.round(p.punkte)), plus = roh.map(v => v * (G.finale ? 2 : 1)); summen = summen.map((s, i) => s + plus[i]); const d = { t: 'tafel', r: G.runde, plus, p: summen }; if (netz) { sende(d); post({ type: 'plyon:mp:save', state: stand('tafel') }); } else if (G.ich) beste = Math.max(beste, roh[G.ich.i]); zeigTafel(d);
  }
  const naechsteArt = () => waehle(G.runde + 1), stand = ph => ({ v: 2, phase: ph, runde: G.runde, max: G.max, keim, punkte: summen, out: G.P.map(p => p.aus) });
  function zeigTafel(d) {
    summen = d.p; G.phase = 'tafel'; tafelZeit = TAFEL; const letzteR = G.runde >= G.max; chips(); G.P.forEach(p => S.aus(p.i, p.aus)); E.zeig(false); K.fx('runde');
    const zeilen = G.P.map(p => ({ name: p.name, farbe: p.farbe, ich: p.ich, aus: p.aus, plus: d.plus[p.i], wert: d.p[p.i] }));
    S.tafel({ titel: letzteR ? 'Letzte Runde geschafft' : `Runde ${G.runde} von ${G.max}`, zeilen, text: o.zeile?.(G) ?? '', knopf: netz ? '' : letzteR ? 'Zur Siegerehrung' : 'Nächste Runde', unten: true }).then(() => { if (!netz && G.phase === 'tafel') weiter(); });
  }
  function weiter() {
    if (G.runde >= G.max || G.P.filter(aktiv).length < 2 && netz) { if (netz) { const rk = rang(); sende({ t: 'ende', p: summen }); post({ type: 'plyon:mp:end', state: stand('ende'), winner: rk[0], ranking: rk, reason: 'Alle Runden gespielt' }); } return ende(); }
    const r = G.runde + 1, k = neuerKeim(), a = naechsteArt(); if (netz) { sende({ t: 'los', r, k, a, p: summen }); post({ type: 'plyon:mp:save', state: { ...stand('lauf'), runde: r, keim: k } }); } runde(r, k, undefined, a);
  }
  const rang = () => G.P.map(p => p.i).sort((a, b) => (G.P[a].aus - G.P[b].aus) || summen[b] - summen[a]);

  /* Siegertreppe */
  function raeume() { if (treppe) { W.S.remove(treppe); treppe = null; } for (const p of G.P) if (p.modell) p.modell.visible = true; o.treppe?.(false); }
  function ende() {
    if (G.phase === 'ende') return; G.phase = 'ende'; if (!netz && beste > 0) post({ type: 'plyon:score', score: beste, mode: 'runde' }); let st = -1, neuS = false; if (G.pokal !== null) { const me = G.ich.i, rk0 = rang(), pl = rk0.indexOf(me), vor = summen[me] - Math.max(...summen.filter((_, i) => i !== me)); st = pl === 0 ? vor >= summen[me] * .2 ? 3 : 2 : pl === 1 ? 1 : 0; neuS = st > (save.s[G.pokal] ?? 0); if (neuS) save.s[G.pokal] = st; save.p[G.pokal] = Math.max(save.p[G.pokal] ?? 0, st ? summen[me] : 0); sichern(); post({ type: 'plyon:score', score: Object.values(save.p).reduce((a, b) => a + b, 0), mode: 'gesamt' }); } S.zu(); S.hinweis(null); S.anzeige(false); E.zeig(false); G.t = 0; const rk = rang(), [x, y, z] = o.siegerort ?? [0, 0, 0]; treppe = new T.Group(); treppe.position.set(x, y, z); treppe.figuren = []; o.treppe?.(true);
    const stufe = [[0, 1.5], [-2.3, 1], [2.3, .6], [4.5, .16]];
    rk.forEach((i, n) => {
      const p = G.P[i], [px, h] = stufe[n]; if (p.modell) p.modell.visible = false; const b = new T.Mesh(Welt.G.kasten(2.1, h, 2.1, .14), Welt.mat(p.farbe, { rau: .6 })); b.position.set(px, h / 2, 0); b.castShadow = b.receiveShadow = true; treppe.add(b);
      const f = o.figur(p, summen[i]); f.position.set(px, h, 0); treppe.add(f); treppe.figuren.push([f, h, n]);
      const s = W.schild(p.name, '#ffffff', .8); s.position.set(px, h + (o.figurHoehe ?? 2.4) + .35, 0); treppe.add(s);
    });
    W.S.add(treppe); W.springe(); const ich = G.ich?.i ?? -1, platz = rk.indexOf(ich); K.fx(platz === 0 || ich < 0 ? 'sieg' : 'runde'); W.konfetti(x, y + 5, z, 120);
    const zeilen = G.P.map(p => ({ name: p.name, farbe: p.farbe, ich: p.ich, aus: p.aus, wert: summen[p.i] })), titel = ich < 0 || platz < 0 ? 'Siegerehrung' : ['Gewonnen!', 'Zweiter Platz', 'Dritter Platz', 'Vierter Platz'][platz];
    setTimeout(() => { if (G.phase === 'ende' && !netz && o.pokale) { const i = G.pokal, weiterP = i !== null && i + 1 < o.pokale.length && save.s[i]; S.tafel({ titel, zeilen, text: i === null ? '' : `${o.pokale[i][0]}: ${st ? `${st} von 3 Sternen` : 'Für einen Stern brauchst du mindestens Platz zwei'}`, knoepfe: [...(weiterP ? [['Nächster Pokal', 'n', 'haupt']] : []), ['Noch mal', 'w', weiterP ? '' : 'haupt'], ['Menü', 'm']], unten: true, neuSortieren: false }).then(w => { if (w === 'n') pokalLos(i + 1); else if (w === 'w') neustart(); else menue(); }); } else if (G.phase === 'ende') S.tafel({ titel, zeilen, knopf: netz ? '' : 'Noch mal spielen', unten: true, neuSortieren: false }).then(() => { if (!netz) los(); }); }, 900);
  }

  /* Netz */
  function starteNetz(d) {
    entschieden = true; netz = { seat: d.seat | 0 }; S.live = true; leit = (d.host ?? 0) === netz.seat; da = new Set(); warte = 24; const r = d.settings?.runden; if (Number.isInteger(r) && r > 0) G.max = r; o.einstellen?.(d.settings ?? {});
    besetze((d.names ?? []).map((name, i) => ({ name, farbe: o.leute[i][1], ich: i === netz.seat, art: i === netz.seat ? 'ich' : 'netz' }))); (d.out ?? []).forEach((a, i) => raus(i, a)); G.phase = 'demo'; G.demo = true; G.t = 0; stelle(neuerKeim(), 1);
    const s = d.state?.v === 2 && d.state.punkte?.length === plaetze() ? d.state : null; if (s) { summen = s.punkte; G.max = s.max; G.runde = s.runde; }
    if (d.status === 'done') { S.ohneStartbild(); chips(); G.runde = G.max; return ende(); }
    if (!s) return S.startbild({ knopf: 'Bereit' });
    S.ohneStartbild(); chips(); K.musik(true); G.P.forEach(p => da.add(p.i)); if (leit) { S.hinweis('Gleich geht es weiter …'); setTimeout(() => { const nr = s.phase === 'tafel' ? s.runde + 1 : s.runde; if (nr > G.max) { G.runde = G.max; return weiter(); } const k = neuerKeim(), a = waehle(nr); sende({ t: 'los', r: nr, k, a, p: summen }); runde(nr, k, undefined, a); }, 1200); } else { S.hinweis('Verbinde …'); sende({ t: 'wo' }); }
  }
  function raus(i, a) { const p = G.P[i]; if (!p || p.aus === !!a) return; p.aus = !!a; S.aus(i, p.aus); if (p.modell) p.modell.visible = !p.aus; if (p.ich) { E.zeig(false); G.blick = G.P.find(aktiv)?.i ?? 0; } }
  function empfang(von, d) {
    const p = G.P[von]; if (!p || !d) return;
    if (d.t === 'da') { da.add(von); if (da.has(netz.seat) && G.phase === 'demo') S.hinweis(warten()); }
    else if (d.t === 'los') { summen = d.p; if (d.r > 1) chips(); G.P.forEach(x => S.aus(x.i, x.aus)); if (Spiel.da && !S.laeuft) S.ohneStartbild(); runde(d.r, d.k, undefined, d.a); if (d.r > 1) chips(); }
    else if (d.t === 'p' && Array.isArray(d.d) && G.phase !== 'demo') { p.versatz = Math.min(p.versatz + .004, G.t - d.z); p.netzweg.push({ t: d.z, a: d.d }); if (p.netzweg.length > 14) p.netzweg.shift(); p.punkte = d.n; }
    else if (d.t === 'x') tu(p, d.n, d.d);
    else if (d.t === 'fertig' && d.r === G.runde) { p.punkte = d.n; p.gemeldet = d.r; }
    else if (d.t === 'tafel') { G.runde = d.r; zeigTafel(d); }
    else if (d.t === 'ende') { summen = d.p; ende(); }
    else if (d.t === 'wo' && leit) sende({ t: 'stand', ph: G.phase, r: G.runde, k: keim, a: G.art, p: summen, rest: G.sek - G.t, live: G.P.map(x => x.punkte) }, von);
    else if (d.t === 'stand' && von !== netz.seat) { summen = d.p; chips(); if (d.ph === 'zaehl' || d.ph === 'lauf' && d.rest > 4) { runde(d.r, d.k, Math.min(d.rest, G.sek), d.a); G.P.forEach((x, i) => { x.punkte = d.live[i]; }); if (d.rest > G.sek) G.t = G.sek - d.rest; } else S.hinweis('Gleich geht die nächste Runde los.'); }
  }
  const warten = () => { const f = G.P.filter(p => !p.aus && !da.has(p.i)).map(p => p.name); return f.length ? `Warte auf ${f.join(' und ')} …` : 'Gleich geht es los …'; };
  addEventListener('message', e => {
    const d = e.data; if (!d || typeof d.type !== 'string') return;
    if (d.type === 'plyon:settings') { const s = d.settings ?? {}; if (s.bot) bot = s.bot; if (Number.isInteger(s.runden)) G.max = frei = s.runden; o.einstellen?.(s); if (!entschieden) allein(); }
    else if (d.type === 'plyon:allein') allein();
    else if (d.type === 'plyon:mp:start') starteNetz(d);
    else if (!netz) return;
    else if (d.type === 'plyon:mp:msg') empfang(d.from, d.data);
    else if (d.type === 'plyon:mp:lead') { leit = d.seat === netz.seat; tafelZeit = Math.max(tafelZeit, 1.5); warte = Math.min(warte, 6); }
    else if (d.type === 'plyon:mp:sync') { if (!leit) sende({ t: 'wo' }); }
    else if (d.type === 'plyon:mp:update') { (d.out ?? []).forEach((a, i) => raus(i, a)); if (d.status === 'done' && G.phase !== 'ende') { if (d.state?.punkte?.length === plaetze()) summen = d.state.punkte; ende(); } }
  });
  function allein() { if (entschieden) return; entschieden = true; clearTimeout(frist); startbild(); }
  // Ereignis: bei allen dasselbe tun
  const tu = (p, n, d) => { if (n === 'kiste') { const k = G.kisten[d]; if (k) { k.weg.add(p.i); gib(p, k.art, k); } } else o.rufe?.[n]?.(p, d); };
  function ruf(p, name, d) { tu(p, name, d); if (netz && (p.ich || p.art === 'bot')) sende({ t: 'x', n: name, d }); }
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
    if (G.phase === 'zaehl') { for (const n of [3, 2, 1]) if (vor < -n && G.t >= -n) { if (letzte !== n) { letzte = n; S.gross(n); K.fx('zaehl'); } } if (G.t >= 0) { G.phase = 'lauf'; S.gross('Los!'); K.fx('los'); S.hinweis(null); for (const p of G.P) if (p.talent === 'start' && o.kraefte) { const l = Object.keys(o.kraefte); gib(p, l[Math.random() * l.length | 0]); } } else { o.vorher?.(dt); return; } }
    bewege(dt);
    if (G.phase === 'lauf') { S.uhr(G.sek - G.t); for (const p of G.P) S.punkte(p.i, summen[p.i] + Math.round(p.punkte) * (G.finale ? 2 : 1)); if (netz && G.ich && !G.ich.aus && (senden -= dt) <= 0) { senden = .125; sende({ t: 'p', z: +G.t.toFixed(2), n: Math.round(G.ich.punkte), d: o.paket(G.ich).map(v => Math.round(v * 100) / 100) }); } }
    if (G.t >= G.sek || G.P.every(p => p.aus || p.fertig)) { if (G.phase === 'demo') { G.t = 0; stelle(neuerKeim(), 1); } else zuEnde(); }
  }
  let reihe = 0; // jeden Schritt fängt ein anderer an, sonst schnappt der Erste den anderen alles weg
  function bewege(dt, aus) {
    const n = G.P.length; reihe = (reihe + 1) % n;
    for (let k = 0; k < n; k++) {
      const p = G.P[(k + reihe) % n];
      if (p.aus) continue; if (p.kraftT > 0 && (p.kraftT -= dt) <= 0) p.kraft = ''; if (p.art === 'netz' && !G.demo) { gleite(p); continue; }
      if (p.fertig) { p.weit += dt; if (p.ich && p.weit > 1.6 && G.blick === p.i) G.blick = G.P.find(x => !x.aus && !x.fertig)?.i ?? p.i; }
      const e = p.art === 'ich' && G.test.auto ? p.EA ??= kopf() : p.E;
      if (e === E) { E.lies(); o.lenk?.(E, p); if (aus) E.x = E.y = 0; } else if (aus) e.leer(); else if (!p.fertig) { o.denk(p, e, dt); if (G.kisten.length && o.kisten.bots !== false && !o.kisten.nicht?.(p)) { let z = null, zd = 3 + p.stark * 4; for (const k of G.kisten) if ((k.i * 7 + p.i * 3) % 4 < 3 && offen(p, k)) { const d = weit(p, k); if (d < zd) { zd = d; z = k; } } if (z) { e.x = (z.x - p.x) / (zd || 1); e.y = (z.z - p.z) / (zd || 1); } } if (p.boss && o.kraefte && !G.demo && (p.chefT -= dt) < 0) { p.chefT = 11; const l = Object.keys(o.kraefte); gib(p, l[Math.random() * l.length | 0]); } }
      o.schritt(p, e, dt); if (!aus && !p.fertig && !o.kisten?.nicht?.(p)) for (const k of G.kisten) if (offen(p, k) && weit(p, k) < (p.talent === 'griff' ? 2.7 : 1.5)) ruf(p, 'kiste', k.i);
    }
    o.gemeinsam?.(dt);
  }
  function bild(dt) {
    zeigKisten(dt);
    if (G.phase === 'ende') {
      const [x, y, z] = o.siegerort ?? [0, 0, 0], a = Math.sin(G.t * .35) * .55, hoch = innerHeight > innerWidth, gr = Math.max(1, (o.figurHoehe ?? 2.4) / 2.7), d = (hoch ? 13.6 : 10.4) * gr, tief = (hoch ? 2 : 1.2) * gr; for (const [f, h, n] of treppe?.figuren ?? []) { f.position.y = h + (n < 1 ? Math.abs(Math.sin(G.t * 4.2)) * .42 : n < 3 ? Math.abs(Math.sin(G.t * 3 + n)) * .12 : 0); f.rotation.y = Math.sin(G.t * 1.4 + n) * .3; }
      if (Math.random() < dt * 1.6) W.konfetti(x + (Math.random() - .5) * 7, y + 6, z, 16);
      W.folge(x, y, z); W.kamera(dt, [x + 1 + Math.sin(a) * d, y + 4.3 * gr, z + Math.cos(a) * d], [x + (hoch ? 1.1 : -1.4), y + 1.9 * gr - tief, z], 4); o.danach?.(dt); W.bild(dt); return;
    }
    const b = G.P[G.blick] ?? G.P[0]; for (const p of G.P) { if (p.aus) continue; p.nah = b && p !== b && p.x !== undefined && Math.hypot((p.x ?? 0) - (b.x ?? 0), (p.z ?? 0) - (b.z ?? 0)) < 16; o.zeig(p, dt); }
    if (b) (G.demo && o.demoKamera ? o.demoKamera : o.kamera)(b, dt); o.danach?.(dt); W.bild(dt);
  }
  const frist = setTimeout(allein, parent === window ? 0 : 1500);
  window.plyonDuell?.(() => G.phase === 'lauf' && !netz && G.ich ? { score: Math.max(0, Math.round(G.ich.punkte)), mode: 'runde' } : null);
  setTimeout(() => { demo(); S.schleife({ schritt, bild }); if (parent !== window) post({ type: 'plyon:mp:ready' }); }, 0);
  window.addEventListener('pagehide', () => clearTimeout(frist)); G.test = { pokalLos, gib, save, menue, ende, auswerten, zuEnde, runde: (r, k = neuerKeim(), a) => runde(r, k, undefined, a), get netz() { return netz; }, get leit() { return leit; }, get summen() { return summen; }, set summen(v) { summen = v; }, setz: t => { G.t = t; } }; Party.da = G;
  return G;
};
