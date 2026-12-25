// Gerüst für 3D-Spiele alleine: Startbild, Level mit Sternen oder endlose Läufe, Punkte, Leben, Rekord, Speichern, Bestenliste. Braucht welt.js, klang.js, spiel.js.
//   const G = Solo({ titel, farbe, satz, tipps, welt: W, klang: K, eingabe, leben: 3,
//     level: [{ name, … }], welten: [['Garten', 0], ['Strand', 6]]      Levelspiel: G.L und G.nr, am Ende G.geschafft(sterne, text) oder G.verloren(text)
//     modi: { lauf: 'Endlos', kurz: 'Zwei Minuten' }                    oder Läufe: G.modus, am Ende G.ende('Titel', 'Text')
//     mehr als drei modi stehen hinter einem Knopf (modusKnopf, modusText)
//     anfang(G) alles hinstellen (G.demo: nur als Hintergrund fürs Startbild), schritt(dt) 60-mal je Sekunde solange gespielt wird, bild(dt) jedes Bild mit Kamera,
//     werte(G) → Anzeige für S.werte, stand(G) → Text im Startbild, mehr(G) → weitere Knöpfe im Startbild [['Sammlung', fn]] })
//   G.punkte, G.plus(n, [x, y, z], farbe), G.leben, G.treffer() ein Leben weg (true = war das letzte), G.nach(sek, fn), G.zeit, G.lauf (wird gerade gespielt)
//   G.save eigener Speicherplatz, G.sichern(), G.boden(x, y, hoehe) → [x, z] unter dem Finger, G.strahl(x, y) → { o, d }, G.menue()
//   Beides zusammen: level und modi. Level laufen dann unter G.modus 'reise', die Läufe stehen daneben. Mit endlos(n, G) → Level hängt ein Lauf Level aneinander:
//     geschafft() führt zum nächsten, verloren() kostet einen von drei Versuchen (oder beendet den Lauf, wenn es leben gibt), jedes zweite Level gibt es eine Kraft
//   level: { name, tipp: 'steht die ersten Sekunden da', boss: true }
//   kraefte: { id: { n: 'Name', t: 'was sie macht', bild: 'blitz', max: 3, wenn() } }, G.waehle(danach, titel) zeigt drei davon, G.kraft.id zählt, wie oft man sie hat; kraftNeu(id)
//   helfer: { id: { n, t, bild, ab: 6 } }: ab so vielen Sternen frei, einen davon nimmt man in jedes Level mit, G.helfer === 'id'
// Bestenliste: Läufe melden ihre Punkte mit dem Modus, Levelspiele die Summe der besten Punkte aller Level (Modus gesamt).
window.Solo = o => {
  const W = o.welt, K = o.klang, T = window.THREE, LV = o.level, MO = Object.entries(o.modi ?? { lauf: 'Los geht’s' }), REISE = LV && o.modi ? 'reise' : MO[0][0], KR = o.kraefte ?? {}, HE = Object.entries(o.helfer ?? {}), post = m => { try { parent.postMessage(m, '*'); } catch { /* zu */ } };
  const lies = () => { try { return JSON.parse(localStorage.getItem('stand')) ?? {}; } catch { return {}; } }, save = { best: {}, lv: {}, ...lies() };
  const S = Spiel({ ...o, start: () => duell ? los(0, duell) : los(LV ? naechstes() : 0, REISE), pausenwahl: [['Neu starten', () => los(LV && G.modus !== REISE ? 0 : G.nr, G.modus)], ['Zum Menü', () => menue()]] }), E = S.eingabe(o.eingabe);
  const G = { S, E, W, K, save, punkte: 0, leben: 0, zeit: 0, nr: 0, L: LV?.[0], modus: REISE, lauf: false, demo: true, bot: null, kraft: {}, helfer: '', basis: 0, versuche: 0, waehle: waehleKraft, sichern, plus, treffer, nach, ende, geschafft, verloren, boden, strahl, menue, los };
  let uhren = [], id = 0, duell = '', steht = false; // duell: Modus, in dem ein Freund herausgefordert hat
  function sichern() { try { localStorage.setItem('stand', JSON.stringify(save)); } catch { /* gesperrt */ } }
  const naechstes = () => { const i = LV.findIndex((_, k) => !save.lv[k]?.s); return i < 0 ? 0 : i; }, frei = i => !i || !!save.lv[i - 1]?.s || !!save.lv[i]?.s, sterne = () => Object.values(save.lv).reduce((a, q) => a + (q.s ?? 0), 0);
  const ohneLeer = w => Object.fromEntries(Object.entries(w).filter(([, v]) => v));
  const zeigP = () => S.wert('punkte', (G.basis + G.punkte).toLocaleString('de-DE')), endlos = () => !!(LV && o.endlos && G.modus !== REISE && (G.modus === 'endlos' || MO.length === 1));
  function plus(n, ort, farbe = '#ffffff', gross = 1) { n = Math.round(n); G.punkte += n; zeigP(); if (ort) W.schweb(...ort, '+' + n, farbe, gross); }
  function treffer(n = 1) { G.leben = Math.max(0, G.leben - n); S.wert('leben', G.leben); return !G.leben; }
  function nach(sek, fn) { uhren.push({ t: sek, fn, id }); }
  const ray = new T.Raycaster(), v2 = new T.Vector2();
  function strahl(x, y) { v2.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(v2, W.K); return { o: ray.ray.origin, d: ray.ray.direction, ray }; }
  function boden(x, y, h = 0) { const { o: a, d } = strahl(x, y), t = (h - a.y) / (d.y || -1e-6); return [a.x + d.x * t, a.z + d.z * t]; }

  function stelle(demo, nr, modus) { id++; uhren = []; S.zu(); S.hinweis(null); S.mess(null); S.uhr(null); const neu = demo || modus === REISE || !nr || G.modus !== modus || !G.kette; G.kette = false; Object.assign(G, { demo, nr, modus, punkte: 0, zeit: 0, lauf: !demo, helfer: demo ? '' : hilft() }); if (neu) Object.assign(G, { basis: 0, kraft: {}, leben: o.leben ?? 0, versuche: 3 }); G.L = LV && !demo && endlos() ? o.endlos(nr, G) : demo || modus === REISE || !o.modi ? LV?.[nr] : undefined; if (!demo) S.werte(ohneLeer({ ...(o.ohnePunkte ? {} : { punkte: { bild: 'stern', name: 'Punkte', wert: G.basis.toLocaleString('de-DE') } }), ...(endlos() && !o.leben ? { versuche: { bild: 'herz', name: 'Versuche', wert: G.versuche, von: 3 } } : {}), ...(o.leben ? { leben: { bild: o.lebenBild ?? 'herz', name: 'Leben', wert: G.leben, von: o.leben } } : {}), ...(o.werte?.(G) ?? {}) })); S.unter(demo ? '' : G.L ? endlos() ? `Runde ${nr + 1}` : `Level ${nr + 1}` : MO.length > 1 ? o.modi[modus] : ''); o.anfang(G); W.springe(); }
  function los(nr = 0, modus = REISE) { S.zu(); S.ohneStartbild(); stelle(false, nr, modus); S.da(); S.anzeige(true); E.ruhe(); E.zeig(true); K.musik(true); if (G.L?.name) S.ruf(G.L.boss ? 'Boss: ' + G.L.name : G.L.name, 1.8); if (G.L?.tipp && (modus === REISE || !nr)) { const t = G.L.tipp; S.hinweis(t); nach(7, () => { if (S.box.querySelector('.sp-hinweis')?.textContent === t) S.hinweis(null); }); } }
  const hilft = () => { const h = save.helfer, q = o.helfer?.[h]; return q && sterne() >= q.ab ? h : ''; };
  async function waehleHelfer() { const n = sterne(), w = await S.karten({ titel: 'Wer kommt mit?', text: `Du hast ${n} Sterne. Ein Helfer darf mit.`, karten: [{ bild: 'haken', name: 'Alleine', text: 'Ohne Hilfe', rechts: hilft() ? '' : 'dabei', wert: 'ohne' }, ...HE.map(([k, h]) => ({ bild: n < h.ab ? 'schloss' : h.bild ?? 'stern', name: h.n, text: h.t, rechts: n < h.ab ? `ab ${h.ab} Sternen` : hilft() === k ? 'dabei' : '', aus: n < h.ab, wert: k }))], knoepfe: [['Zurück', null]] }); if (w) { save.helfer = w; sichern(); menue(); } }
  async function waehleKraft(danach, titel = 'Nimm dir etwas mit') {
    const L = Object.entries(KR).filter(([k, v]) => (G.kraft[k] ?? 0) < (v.max ?? 1) && !(v.wenn && !v.wenn(G))), drei = []; while (L.length && drei.length < 3) drei.push(L.splice(Math.random() * L.length | 0, 1)[0]); if (!drei.length) return danach?.();
    const war = G.lauf, da = id; G.lauf = false; E.zeig(false); let w = G.bot ? drei[0][0] : await S.karten({ titel, karten: drei.map(([k, v]) => ({ bild: v.bild ?? 'stern', name: v.n + (G.kraft[k] ? ` ${G.kraft[k] + 1}` : ''), text: v.t, wert: k })) }); if (da !== id) return; G.kraft[w] = (G.kraft[w] ?? 0) + 1; o.kraftNeu?.(w, G); G.lauf = war; if (war) E.zeig(true); danach?.();
  }
  function menue() {
    stelle(true, LV ? naechstes() : 0, REISE); E.zeig(false); S.weg(); const n = LV ? naechstes() : 0, best = save.best[MO[0][0]], lang = MO.length > (LV ? 2 : 3), auswahl = [o.modusKnopf ?? 'Auswählen', async () => { const w = await S.karten({ titel: o.modusKnopf ?? 'Auswählen', karten: MO.map(([k, t]) => ({ name: t, text: o.modusText?.[k] ?? '', rechts: save.best[k] ? `Rekord ${save.best[k].toLocaleString('de-DE')}` : '', wert: k })), knoepfe: [['Zurück', null]] }); if (w) los(0, w); }];
    S.startbild({ knopf: duell ? o.modi?.[duell] ?? 'Los geht’s' : LV ? (sterne() ? `Level ${n + 1} spielen` : 'Los geht’s') : MO.length > 1 ? MO[0][1] : 'Los geht’s', stand: o.stand?.(G) ?? (LV ? (sterne() ? `${sterne()} von ${LV.length * 3} Sternen` : `${LV.length} Level`) : best ? `Dein Rekord: ${best.toLocaleString('de-DE')}` : ''),
      mehr: [...(LV ? [['Level wählen', waehle]] : []), ...(lang ? [auswahl] : o.modi ? (LV || duell ? MO : MO.slice(1)).filter(([k]) => k !== duell).map(([k, t]) => [t, () => los(0, k), true]) : []), ...(HE.length ? [['Helfer', waehleHelfer]] : []), ...(o.mehr?.(G) ?? [])] });
  }
  async function waehle() {
    const karten = []; LV.forEach((l, i) => { const w = o.welten?.find(q => q[1] === i); if (w) karten.push({ titel: w[0] }); karten.push({ name: String(i + 1), boss: l.boss, sterne: save.lv[i]?.s ?? 0, wert: i, aus: !frei(i) }); });
    const w = await S.karten({ titel: 'Level wählen', raster: true, karten, knoepfe: [['Zurück', -1]] }); if (w >= 0) los(w, REISE);
  }
  function halt() { if (!G.lauf) return false; G.lauf = false; E.zeig(false); S.hinweis(null); S.mess(null); return true; }
  function ende(titel, text = '') {
    if (!halt()) return; G.punkte += G.basis; G.basis = 0; const alt = save.best[G.modus] ?? 0, neu = G.punkte > alt; if (neu) { save.best[G.modus] = G.punkte; sichern(); } if (G.punkte > 0) post({ type: 'plyon:score', score: G.punkte, mode: G.modus }); K.fx(neu && alt ? 'sieg' : 'verloren');
    nach(1.1, async () => { const w = await S.frage({ titel, text: `${text ? text + ' ' : ''}${G.punkte.toLocaleString('de-DE')} Punkte.${neu ? alt ? ' Das ist ein neuer Rekord!' : '' : ` Dein Rekord: ${Math.max(alt, G.punkte).toLocaleString('de-DE')}.`}`, knoepfe: [['Noch mal', 1, 'haupt'], ['Zum Menü', 0]] }); if (w) los(LV && G.modus !== REISE ? 0 : G.nr, G.modus); else menue(); });
  }
  function kette(nr) { G.kette = true; los(nr, G.modus); }
  function geschafft(s, text = '') {
    if (!halt()) return; if (endlos()) { G.basis += G.punkte + s * 20 + G.nr * 5; o.runde?.(s, G); G.punkte = 0; zeigP(); K.fx('gut'); const n = G.nr + 1; return nach(1.3, () => { const w = () => kette(n); if (n % 2 || !Object.keys(KR).length) w(); else waehleKraft(w); }); } const vorher = sterne(); const q = save.lv[G.nr] ?? {}, nr = G.nr; save.lv[nr] = { s: Math.max(q.s ?? 0, s), p: Math.max(q.p ?? 0, G.punkte) }; const gesamt = Object.values(save.lv).reduce((a, x) => a + (x.p ?? 0), 0); save.best.gesamt = gesamt; sichern(); const frisch = HE.find(([, h]) => h.ab > vorher && h.ab <= sterne()); if (frisch && !save.helfer) { save.helfer = frisch[0]; sichern(); } post({ type: 'plyon:score', score: gesamt, mode: 'gesamt' }); K.fx('sieg');
    nach(1.2, async () => { const letzte = nr + 1 >= LV.length, w = await S.frage({ titel: ['', 'Geschafft!', 'Stark!', 'Perfekt!'][s] || 'Geschafft!', text: [text || (letzte ? 'Das war das letzte Level.' : ''), frisch ? `Neuer Helfer: ${frisch[1].n}. ${frisch[1].t}.` : ''].filter(Boolean).join(' '), extra: [S.sterne(s)], knoepfe: [...(letzte ? [] : [['Weiter', 1, 'haupt']]), ['Noch mal', 0, letzte ? 'haupt' : ''], ['Zum Menü', 2]] }); if (w === 2) menue(); else los(nr + w, REISE); });
  }
  function verloren(titel = 'Das war nichts', text = '') { if (endlos()) { if (o.leben) return ende(titel, `Du warst in Runde ${G.nr + 1}.`); if (!G.lauf) return; S.wert('versuche', --G.versuche); if (!G.versuche) return ende(titel, `Du warst in Runde ${G.nr + 1}.`); halt(); K.fx('verloren'); S.ruf(titel + ', noch mal', 1.4); return nach(1.6, () => kette(G.nr)); } if (!halt()) return; K.fx('verloren'); nach(1, async () => { const w = await S.frage({ titel, text, knoepfe: [['Noch mal', 1, 'haupt'], ['Zum Menü', 0]] }); if (w) los(G.nr, G.modus); else menue(); }); }

  const takt = G.takt = dt => { for (const u of [...uhren]) if ((u.t -= dt) <= 0) { uhren.splice(uhren.indexOf(u), 1); if (u.id === id) u.fn(); } E.lies(); if (G.lauf) { G.zeit += dt; G.bot?.(G, dt); o.schritt?.(dt); } o.immer?.(dt); };
  const lauf = () => S.schleife({
    schritt: takt,
    bild(dt) { o.bild(dt); W.bild(dt); },
  });
  window.plyonDuell?.(() => G.demo ? null : { score: G.basis + G.punkte, mode: G.modus }, m => { if (!MO.some(([k]) => k === m) || steht && !G.demo) return; duell = m; if (steht) menue(); });
  Solo.da = G; setTimeout(() => { menue(); steht = true; lauf(); }, 0); return G;
};
