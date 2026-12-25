// Gerüst für 3D-Spiele alleine: Startbild, Level mit Sternen oder endlose Läufe, Punkte, Leben, Rekord, Speichern, Bestenliste. Braucht welt.js, klang.js, spiel.js.
//   const G = Solo({ titel, farbe, satz, tipps, welt: W, klang: K, eingabe, leben: 3,
//     level: [{ name, … }], welten: [['Garten', 0], ['Strand', 6]]      Levelspiel: G.L und G.nr, am Ende G.geschafft(sterne, text) oder G.verloren(text)
//     modi: { lauf: 'Endlos', kurz: 'Zwei Minuten' }                    oder Läufe: G.modus, am Ende G.ende('Titel', 'Text')
//     mehr als drei modi stehen hinter einem Knopf (modusKnopf, modusText)
//     anfang(G) alles hinstellen (G.demo: nur als Hintergrund fürs Startbild), schritt(dt) 60-mal je Sekunde solange gespielt wird, bild(dt) jedes Bild mit Kamera,
//     werte(G) → Anzeige für S.werte, stand(G) → Text im Startbild, mehr(G) → weitere Knöpfe im Startbild [['Sammlung', fn]] })
//   G.punkte, G.plus(n, [x, y, z], farbe), G.leben, G.treffer() ein Leben weg (true = war das letzte), G.nach(sek, fn), G.zeit, G.lauf (wird gerade gespielt)
//   G.save eigener Speicherplatz, G.sichern(), G.boden(x, y, hoehe) → [x, z] unter dem Finger, G.strahl(x, y) → { o, d }, G.menue()
// Bestenliste: Läufe melden ihre Punkte mit dem Modus, Levelspiele die Summe der besten Punkte aller Level (Modus gesamt).
window.Solo = o => {
  const W = o.welt, K = o.klang, T = window.THREE, LV = o.level, MO = Object.entries(o.modi ?? { lauf: 'Los geht’s' }), post = m => { try { parent.postMessage(m, '*'); } catch { /* zu */ } };
  const lies = () => { try { return JSON.parse(localStorage.getItem('stand')) ?? {}; } catch { return {}; } }, save = { best: {}, lv: {}, ...lies() };
  const S = Spiel({ ...o, start: () => los(LV ? naechstes() : 0, MO[0][0]), pausenwahl: [['Neu starten', () => los(G.nr, G.modus)], ['Zum Menü', () => menue()]] }), E = S.eingabe(o.eingabe);
  const G = { S, E, W, K, save, punkte: 0, leben: 0, zeit: 0, nr: 0, L: LV?.[0], modus: MO[0][0], lauf: false, demo: true, bot: null, sichern, plus, treffer, nach, ende, geschafft, verloren, boden, strahl, menue, los };
  let uhren = [], id = 0;
  function sichern() { try { localStorage.setItem('stand', JSON.stringify(save)); } catch { /* gesperrt */ } }
  const naechstes = () => { const i = LV.findIndex((_, k) => !save.lv[k]?.s); return i < 0 ? 0 : i; }, frei = i => !i || !!save.lv[i - 1]?.s || !!save.lv[i]?.s, sterne = () => Object.values(save.lv).reduce((a, q) => a + (q.s ?? 0), 0);
  const ohneLeer = w => Object.fromEntries(Object.entries(w).filter(([, v]) => v));
  const zeigP = () => S.wert('punkte', G.punkte.toLocaleString('de-DE'));
  function plus(n, ort, farbe = '#ffffff', gross = 1) { n = Math.round(n); G.punkte += n; zeigP(); if (ort) W.schweb(...ort, '+' + n, farbe, gross); }
  function treffer(n = 1) { G.leben = Math.max(0, G.leben - n); S.wert('leben', G.leben); return !G.leben; }
  function nach(sek, fn) { uhren.push({ t: sek, fn, id }); }
  const ray = new T.Raycaster(), v2 = new T.Vector2();
  function strahl(x, y) { v2.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(v2, W.K); return { o: ray.ray.origin, d: ray.ray.direction, ray }; }
  function boden(x, y, h = 0) { const { o: a, d } = strahl(x, y), t = (h - a.y) / (d.y || -1e-6); return [a.x + d.x * t, a.z + d.z * t]; }

  function stelle(demo, nr, modus) { id++; uhren = []; S.zu(); S.hinweis(null); S.mess(null); S.uhr(null); Object.assign(G, { demo, nr, L: LV?.[nr], modus, punkte: 0, leben: o.leben ?? 0, zeit: 0, lauf: !demo }); if (!demo) S.werte(ohneLeer({ ...(o.ohnePunkte ? {} : { punkte: { bild: 'stern', name: 'Punkte', wert: 0 } }), ...(o.leben ? { leben: { bild: o.lebenBild ?? 'herz', name: 'Leben', wert: G.leben, von: o.leben } } : {}), ...(o.werte?.(G) ?? {}) })); S.unter(demo ? '' : LV ? `Level ${nr + 1}` : MO.length > 1 ? o.modi[modus] : ''); o.anfang(G); W.springe(); }
  function los(nr = 0, modus = MO[0][0]) { S.zu(); S.ohneStartbild(); stelle(false, nr, modus); S.da(); S.anzeige(true); E.ruhe(); E.zeig(true); K.musik(true); if (LV?.[nr].name) S.ruf(LV[nr].name, 1.6); }
  function menue() {
    stelle(true, LV ? naechstes() : 0, MO[0][0]); E.zeig(false); S.weg(); const n = LV ? naechstes() : 0, best = save.best[MO[0][0]];
    S.startbild({ knopf: LV ? (sterne() ? `Level ${n + 1} spielen` : 'Los geht’s') : MO.length > 1 ? MO[0][1] : 'Los geht’s', stand: o.stand?.(G) ?? (LV ? (sterne() ? `${sterne()} von ${LV.length * 3} Sternen` : `${LV.length} Level`) : best ? `Dein Rekord: ${best.toLocaleString('de-DE')}` : ''),
      mehr: [...(LV ? [['Level wählen', waehle]] : MO.length > 3 ? [[o.modusKnopf ?? 'Auswählen', async () => { const w = await S.karten({ titel: o.modusKnopf ?? 'Auswählen', karten: MO.map(([k, t]) => ({ name: t, text: o.modusText?.[k] ?? '', rechts: save.best[k] ? `Rekord ${save.best[k].toLocaleString('de-DE')}` : '', wert: k })), knoepfe: [['Zurück', null]] }); if (w) los(0, w); }]] : MO.slice(1).map(([k, t]) => [t, () => los(0, k), true])), ...(o.mehr?.(G) ?? [])] });
  }
  async function waehle() {
    const karten = []; LV.forEach((l, i) => { const w = o.welten?.find(q => q[1] === i); if (w) karten.push({ titel: w[0] }); karten.push({ name: String(i + 1), sterne: save.lv[i]?.s ?? 0, wert: i, aus: !frei(i) }); });
    const w = await S.karten({ titel: 'Level wählen', raster: true, karten, knoepfe: [['Zurück', -1]] }); if (w >= 0) los(w);
  }
  function halt() { if (!G.lauf) return false; G.lauf = false; E.zeig(false); S.hinweis(null); S.mess(null); return true; }
  function ende(titel, text = '') {
    if (!halt()) return; const alt = save.best[G.modus] ?? 0, neu = G.punkte > alt; if (neu) { save.best[G.modus] = G.punkte; sichern(); } if (G.punkte > 0) post({ type: 'plyon:score', score: G.punkte, mode: G.modus }); K.fx(neu && alt ? 'sieg' : 'verloren');
    nach(1.1, async () => { const w = await S.frage({ titel, text: `${text ? text + ' ' : ''}${G.punkte.toLocaleString('de-DE')} Punkte.${neu ? alt ? ' Das ist ein neuer Rekord!' : '' : ` Dein Rekord: ${Math.max(alt, G.punkte).toLocaleString('de-DE')}.`}`, knoepfe: [['Noch mal', 1, 'haupt'], ['Zum Menü', 0]] }); if (w) los(G.nr, G.modus); else menue(); });
  }
  function geschafft(s, text = '') {
    if (!halt()) return; const q = save.lv[G.nr] ?? {}, nr = G.nr; save.lv[nr] = { s: Math.max(q.s ?? 0, s), p: Math.max(q.p ?? 0, G.punkte) }; const gesamt = Object.values(save.lv).reduce((a, x) => a + (x.p ?? 0), 0); save.best.gesamt = gesamt; sichern(); post({ type: 'plyon:score', score: gesamt, mode: 'gesamt' }); K.fx('sieg');
    nach(1.2, async () => { const letzte = nr + 1 >= LV.length, w = await S.frage({ titel: ['', 'Geschafft!', 'Stark!', 'Perfekt!'][s] || 'Geschafft!', text: text || (letzte ? 'Das war das letzte Level.' : ''), extra: [S.sterne(s)], knoepfe: [...(letzte ? [] : [['Weiter', 1, 'haupt']]), ['Noch mal', 0, letzte ? 'haupt' : ''], ['Zum Menü', 2]] }); if (w === 2) menue(); else los(nr + w); });
  }
  function verloren(titel = 'Das war nichts', text = '') { if (!halt()) return; K.fx('verloren'); nach(1, async () => { const w = await S.frage({ titel, text, knoepfe: [['Noch mal', 1, 'haupt'], ['Zum Menü', 0]] }); if (w) los(G.nr, G.modus); else menue(); }); }

  const takt = G.takt = dt => { for (const u of [...uhren]) if ((u.t -= dt) <= 0) { uhren.splice(uhren.indexOf(u), 1); if (u.id === id) u.fn(); } E.lies(); if (G.lauf) { G.zeit += dt; G.bot?.(G, dt); o.schritt?.(dt); } o.immer?.(dt); };
  const lauf = () => S.schleife({
    schritt: takt,
    bild(dt) { o.bild(dt); W.bild(dt); },
  });
  Solo.da = G; setTimeout(() => { menue(); lauf(); }, 0); return G;
};
