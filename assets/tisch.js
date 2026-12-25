// Ablauf für Brettspiele, in denen man nacheinander zieht: alleine gegen Bots, zu zweit an einem Gerät, online unter Freunden. Braucht welt.js, klang.js, spiel.js.
// Das Spiel beschreibt nur Regeln und Aussehen. Züge, Bots, Netz, Speichern, Kamera, Antippen, Knöpfe und das Ende macht diese Datei:
//   const T = Tisch({ titel, farbe, satz, tipps, welt: W, klang: K, regeln: Regeln, leute: [['Du', '#e8743b'], ['Bruno', '#3f86c8']], wahl: { ziel: 12 },
//     anleitung: [['bild', 'Titel', 'Text'], …]      Knopf "Regeln"
//     kamera: { weit: 5, tief: 5, hoch: 1, neigung: [1.0, .8] }      so viel muss zu sehen sein, weit auch als Funktion der Spielerzahl, Neigung hochkant und quer, dreh(i) Blick von Platz i
//     stelle(Z)                        alles ohne Bewegung hinstellen
//     async spiele(alt, neu, p, z)     einen Zug vorführen (await T.warte(s), T.bewege(netz, [x, y, z], { dauer, hoch }), T.tween(s, k => …)), danach kommt stelle(neu)
//     ziele(Z, i) → [{ ort: [x, y, z], r, wert, farbe }]     was man gerade antippen darf (farbe null = ohne Ring), nimm(wert) bekommt es
//     knoepfe(Z, i) → [{ text, bild, tu, aus, an, haupt }], hilfe(Z, i) → was jetzt zu tun ist, schau(wert oder null) Vorschau unter dem Finger
//     punkte(Z, i) → Zahl oder [Zahl, Text], oben(Z) → kleiner Text links oben, sieg(Z, i), bild(dt) })
//   T.ziehe(z) eigener Zug, T.frisch() nach einem halben Zug Ziele und Knöpfe neu holen, T.meins ist man dran, T.ich eigener Platz, T.Z Stand, T.neuePartie() ruft beginn(Z)
//     reise: [{ n: 'Am Teich', wer: 'Quirin' (oder eine Liste), t: 'Was hier anders ist', wahl: { loch: 'ja' }, stufe: 'leicht' }]     Stationen für alleine, jede mit eigenen Regeln,
//       sterne(Z, i) → 1 bis 3 für einen Sieg, sternText: 'Drei Sterne gibt es, wenn …'
//     stand: 2     hochzählen, wenn alte angefangene Partien nicht mehr zu den Regeln passen
// Die Regeln laufen auch im Worker und dürfen nichts von außen benutzen:
//   function Regeln(H) { return { anfang(n, wahl, keim, start), zug(Z, p, z) → neuer Stand oder null, ende(Z) → null oder { sieger, rang, grund },
//     zuege(Z, p) → alle Züge, wert(Z, p) → wie gut es für p steht, sicht(Z, p) → Stand ohne Geheimnisse, bot(Z, p, stufe, ms) → eigener Bot, breite (so viele Züge schaut er sich an), tief (so weit denkt „mittel“) } }
//   Ein Stand ist einfaches JSON mit dran (wer zieht), leute (Anzahl) und k (Zufall, H.wurf(Z)). H.kopie(Z), H.weiter(Z) nächster Spieler, H.mische(Z, liste)
(() => {
  function Hilfe() {
    const H = {
      kopie: Z => JSON.parse(JSON.stringify(Z)),
      wurf(Z) { let t = Z.k = Z.k + 0x6D2B79F5 | 0; t = Math.imul(t ^ t >>> 15, 1 | t); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; },
      mische(Z, l) { for (let i = l.length - 1; i > 0; i--) { const j = H.wurf(Z) * (i + 1) | 0; [l[i], l[j]] = [l[j], l[i]]; } return l; },
      weiter(Z, p = Z.dran) { for (let i = 1; i <= Z.leute; i++) { const q = (p + i) % Z.leute; if (!Z.out?.[q]) return q; } return p; },
      // Wer liegt vorn? Aus einer Liste von Punkten: sieger (null bei Gleichstand) und rang
      rang(punkte, out) { const r = punkte.map((_, i) => i).sort((a, b) => (out?.[a] ? 1 : 0) - (out?.[b] ? 1 : 0) || punkte[b] - punkte[a]); return { sieger: r.length > 1 && punkte[r[0]] === punkte[r[1]] && !out?.[r[1]] ? null : r[0], rang: r }; },
      denk(R, Z, p, stufe, ms) {
        if (R.sicht) Z = R.sicht(H.kopie(Z), p);
        const eigen = R.bot?.(Z, p, stufe, ms); if (eigen !== undefined && eigen !== null) return eigen;
        const t0 = Date.now(), wert = (S, t) => { const e = R.ende(S); return !e ? R.wert(S, p) : e.sieger === p ? 1e6 + t : e.sieger === null ? 0 : -1e6 - t; };
        const folgen = (S, t) => { const q = S.dran, l = []; for (const z of R.zuege(S, q)) { const N = R.zug(S, q, z); if (N) l.push({ z, N, v: wert(N, t) }); } return l.sort((a, b) => q === p ? b.v - a.v : a.v - b.v); };
        const geh = (S, t, a, b, breit) => {
          if (Date.now() - t0 > ms) throw 0; if (R.ende(S)) return wert(S, t); const l = folgen(S, t).slice(0, breit); if (!l.length) return wert(S, t); if (t <= 1) return l[0].v; const gross = S.dran === p; let best = gross ? -Infinity : Infinity;
          for (const x of l) { const v = geh(x.N, t - 1, a, b, breit); if (gross) { if (v > best) best = v; if (v > a) a = v; } else { if (v < best) best = v; if (v < b) b = v; } if (a >= b) break; } return best;
        };
        let l = folgen(Z, 9); if (!l.length) return null; const klar = l[0].v >= 1e6;
        if (stufe === 'leicht') { if (klar) return l[0].z; const n = Math.random() < .4 ? Math.ceil(l.length * .5) : 3; return l[Math.random() * Math.min(n, l.length) | 0].z; }
        if (klar) return l[0].z; const spiel = v => stufe === 'mittel' ? Math.abs(v) * .06 + .5 : 1e-6; /* so viel schlechter darf ein Zug sein und wird trotzdem ausgelost */ const breit = R.breite ?? 12, fest = stufe === 'mittel' ? R.tief ?? 2 : 14; l = l.slice(0, breit * 2); if (stufe === 'mittel') ms = Math.max(ms, 1500);
        for (let t = 2; t <= fest; t++) { try { let a = -Infinity; const neu = []; for (const x of l) { const v = geh(x.N, t - 1, a - spiel(a) - .001, Infinity, breit); neu.push({ ...x, v }); a = Math.max(a, v); } l = neu.sort((x, y) => y.v - x.v); if (Math.abs(l[0].v) > 5e5 || l.length === 1) break; } catch (e) { if (e !== 0) throw e; break; } }
        const gut = l.filter(x => x.v >= l[0].v - spiel(l[0].v)); return gut[Math.random() * gut.length | 0].z;
      },
    };
    return H;
  }
  Spiel.bild?.('buch', '<path d="M12 6.500C10 5 7 4.500 4 5v13.500c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500V20"/>');

  window.Tisch = o => {
    const W = o.welt, K = o.klang, G3 = window.THREE, H = Hilfe(), R = o.regeln(H), el = Spiel.el, { klemm } = Welt;
    const T = { W, K, R, H, P: [], Z: null, ich: 0, phase: 'leer', demo: true, meins: false, wahl: { ...o.wahl }, reise: null, test: { auto: false } };
    let duell = ''; // Ein Freund hat herausgefordert: gegen diese Bots zählt es
    let lauf = 0, tweens = [], zeigt = false, netz = null, bot = 'mittel', schnell = 1, ziele = [], zeiger = -1, entschieden = false, reihe = [], arbeiter, auftrag = 0, ergebnis = null, erster = null, zuckt = 0;
    const post = m => { try { parent.postMessage(m, '*'); } catch { /* zu */ } }, neuerKeim = () => 1 + Math.random() * 2e9 | 0;

    /* Speichern: Siege je Bot-Stärke und die angefangene Partie */
    const name = decodeURIComponent(new URL(document.baseURI).pathname).replace(/^.*?\/games\//, '').replace(/(\/index)?\.html?$/i, ''), hol = t => { try { return JSON.parse(t) || {}; } catch { return {}; } };
    const D = (() => { let d = {}; try { d = hol(localStorage.getItem('save')); if (d.v === 2) return d; const alt = hol(window.plyonSpeicher?.('gegen-den-Bot/' + name.split('/').pop(), 'save')); d = alt.serie !== undefined || alt.best !== undefined ? alt : d; } catch { /* gesperrt */ } return { v: 2, serie: { mittel: d.serie | 0 }, beste: { mittel: d.best | 0 }, siege: {}, partie: null, naechster: 0 }; })();
    D.reise ??= {}; for (const k of ['partie', 'partieR']) if (D[k] && D[k].stand !== o.stand) D[k] = null; let grund = { ...o.wahl }; const stark = () => T.reise === null ? bot : o.reise[T.reise].stufe, offen = i => !i || !!D.reise[i - 1];
    const sichern = () => { try { localStorage.setItem('save', JSON.stringify(D)); } catch { /* voll */ } };

    const S = Spiel({ ...o, start: () => { K.musik(true); if (!netz) duell ? D.partie?.bot === duell && !D.partie.zuZweit ? fortsetzen() : neu() : D.partie || D.partieR ? fortsetzen() : o.reise ? reiseLos(naechste()) : los(); }, pausenwahl: [['Regeln', regeln], ['Neue Partie', () => T.reise === null ? neu() : reiseLos(T.reise)], ['Zum Menü', menue]], livewahl: [['Regeln', regeln]], aufgeben: () => post({ type: 'plyon:mp:resign' }) });
    const hilfe = el('p', { className: 'ti-hilfe', role: 'status' }), knopfBox = el('div', { className: 'ti-knoepfe' }), unten = el('div', { className: 'ti-unten weg' }, hilfe, knopfBox); S.box.append(unten);

    /* Bewegungen: laufen im Takt des Spiels, stehen in der Pause und sterben mit der alten Partie */
    const FORM = { gerade: k => k, ein: k => k * k, aus: k => 1 - (1 - k) ** 3, beide: k => k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2, feder: k => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2, prall: k => k < .36 ? 7.5625 * k * k : k < .73 ? 7.5625 * (k -= .545) * k + .75 : k < .91 ? 7.5625 * (k -= .8182) * k + .9375 : 7.5625 * (k -= .9545) * k + .984 };
    T.tween = (dauer, tu, form = 'beide') => new Promise(ok => { const f = FORM[form]; tu?.(f(0)); tweens.push({ z: 0, d: Math.max(.001, dauer), tu, f, ok }); });
    T.warte = s => T.tween(s);
    // hoch: Bogen, dreh: Winkel um y, gross: Größe
    T.bewege = (n, nach, { dauer = .4, hoch = 0, dreh, gross, form = 'beide' } = {}) => {
      const a = n.position.toArray(), g0 = n.scale.x, w0 = n.rotation.y, dw = dreh === undefined ? 0 : Math.atan2(Math.sin(dreh - w0), Math.cos(dreh - w0));
      return T.tween(dauer, k => { n.position.set(a[0] + (nach[0] - a[0]) * k, a[1] + (nach[1] - a[1]) * k + Math.sin(Math.min(1, Math.max(0, k)) * Math.PI) * hoch, a[2] + (nach[2] - a[2]) * k); if (dreh !== undefined) n.rotation.y = w0 + dw * Math.min(1, k * 2.4); if (gross !== undefined) n.scale.setScalar(g0 + (gross - g0) * k); }, form);
    };
    T.alle = (...l) => Promise.all(l); T.fx = (n, e) => { if (!T.demo) K.fx(n, e); };

    /* Kamera: Brett einpassen, drehen mit einem Finger, zoomen mit zweien */
    const kam = { a: 0, h: 1, z: 1 }, will = { a: 0, h: 1, z: 1 }, auge = new G3.PerspectiveCamera(), v = new G3.Vector3(), M = o.kamera ?? {}, mitte = M.mitte ?? [0, 0, 0]; let ab = 10, oh = 0, uh = 0, gross = 0;
    const neigung = () => { const n = M.neigung ?? [1.02, .84]; return typeof n === 'number' ? n : n[innerHeight > innerWidth ? 0 : 1]; }, dreh = i => M.dreh?.(i, T.P.length) ?? 0;
    const ort = (a, h, d) => [mitte[0] + Math.sin(a) * Math.cos(h) * d, mitte[1] + Math.sin(h) * d, mitte[2] + Math.cos(a) * Math.cos(h) * d];
    function passe() { // Abstand suchen, bei dem alle Ecken zwischen Anzeige und Knöpfe passen
      const b = innerWidth, hh = innerHeight, hoch = hh > b, frei = T.demo; const rand = frei && !hoch ? .6 : 1 - 14 / b; oh = frei ? hoch ? 40 : 0 : hoch && b <= 620 ? 112 : hh < 480 ? 44 : 66; uh = frei ? hoch ? hh * .4 : 0 : Math.max(gross, hh < 480 ? 58 : 120);
      const w = M.weit?.call ? M.weit(T.P.length) : M.weit ?? 5, t = M.tief ?? w, y = M.hoch ?? 0, ecken = []; for (const x of [-w, w]) for (const z of [-t, t]) for (const q of [0, y]) ecken.push([mitte[0] + x, mitte[1] + q, mitte[2] + z]);
      auge.fov = W.K.fov; auge.aspect = b / hh; auge.updateProjectionMatrix(); let u = 1, g = 200, my = 0;
      for (let i = 0; i < 22; i++) { const d = (u + g) / 2; auge.position.set(...ort(0, neigung(), d)); auge.lookAt(...mitte); auge.updateMatrixWorld(); let mx = 0, o1 = -9, u1 = 9, hinten = false; for (const e of ecken) { v.set(...e).project(auge); if (v.z > 1) hinten = true; mx = Math.max(mx, Math.abs(v.x)); o1 = Math.max(o1, v.y); u1 = Math.min(u1, v.y); } my = (o1 + u1) / 2; if (hinten || mx > rand || (o1 - u1) / 2 > (hh - oh - uh) / hh) u = d; else g = d; }
      ab = g * (frei ? 1.12 : 1); const seite = frei && !hoch ? -b * .2 : 0; W.K.setViewOffset(b, hh, seite, (uh - oh) / 2 - my * hh / 2, b, hh);
    }
    const blick = () => { const w = dreh(T.ich); will.a = w + Math.round((kam.a - w) / Math.PI / 2) * Math.PI * 2; };
    T.passe = passe; T.blick = blick; addEventListener('resize', () => { will.h = neigung(); passe(); setTimeout(passe, 300); });

    /* Antippen: das nächste Ziel im Bild zählt, nicht der genaue Punkt */
    const feld = S.eingabe({ taste }).lage.querySelector('.sp-feld'), finger = new Map(); let weit = 0, kniff = 0;
    const pixel = (z) => { v.set(...z.ort).project(W.K); const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight; v.set(...z.ort); return [x, y, (z.r ?? .45) * innerHeight / (2 * Math.tan(W.K.fov * Math.PI / 360) * W.K.position.distanceTo(v))]; };
    function unterm(x, y) { let best = -1, b = 1; ziele.forEach((z, i) => { const [px, py, r] = pixel(z), d = Math.hypot(px - x, py - y) / Math.max(26, r * 1.25); if (d < b) { b = d; best = i; } }); return best; }
    const zeige = i => { if (i === zeiger) return; zeiger = i; o.schau?.(i < 0 ? null : ziele[i].wert); feld.style.cursor = i < 0 ? '' : 'pointer'; };
    const nimm = i => { const w = ziele[i].wert; zeige(-1); K.fx('klick'); o.nimm ? o.nimm(w) : T.ziehe(w); };
    feld.addEventListener('pointerdown', e => { if (!S.laeuft || S.pausiert) return; finger.set(e.pointerId, [e.clientX, e.clientY, e.clientX, e.clientY]); if (finger.size === 1) weit = 0; if (finger.size === 2) { const [a, b] = [...finger.values()]; kniff = Math.hypot(a[0] - b[0], a[1] - b[1]); zeige(-1); } else if (T.meins) zeige(unterm(e.clientX, e.clientY)); if (!T.meins && !netz) schnell = 2.6; });
    feld.addEventListener('pointermove', e => {
      const f = finger.get(e.pointerId); if (!f) { if (e.pointerType === 'mouse' && T.meins) zeige(unterm(e.clientX, e.clientY)); return; } const dx = e.clientX - f[0], dy = e.clientY - f[1]; f[0] = e.clientX; f[1] = e.clientY;
      if (finger.size === 2) { const [a, b] = [...finger.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (kniff) will.z = klemm(will.z * kniff / d, .45, 1.5); kniff = d; weit = 99; return; }
      weit = Math.max(weit, Math.hypot(e.clientX - f[2], e.clientY - f[3])); if (weit > 14) { zeige(-1); will.a -= dx * .0065; will.h = klemm(will.h + dy * .005, .35, 1.45); }
    });
    const hoch = e => { const f = finger.get(e.pointerId); finger.delete(e.pointerId); if (!f || e.type === 'pointercancel' || finger.size || weit > 14) { zeige(-1); return; } if (!T.meins) return; const i = unterm(e.clientX, e.clientY); if (i >= 0) nimm(i); else { zuckt = 1; o.daneben?.(); } };
    feld.addEventListener('pointerup', hoch); feld.addEventListener('pointercancel', hoch); feld.addEventListener('wheel', e => { e.preventDefault(); will.z = klemm(will.z * (1 + e.deltaY * .001), .45, 1.5); }, { passive: false });
    function taste(c) {
      if (!T.meins) return; if (c === 'Enter' || c === 'Space') { if (zeiger >= 0 && document.activeElement?.tagName !== 'BUTTON') nimm(zeiger); return; } const r = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[c]; if (!r || !ziele.length) return; document.activeElement?.blur?.(); if (zeiger < 0) return zeige(0);
      const [x, y] = pixel(ziele[zeiger]); let best = -1, b = 1e9; ziele.forEach((z, i) => { if (i === zeiger) return; const [px, py] = pixel(z), l = (px - x) * r[0] + (py - y) * r[1], q = Math.abs((px - x) * r[1]) + Math.abs((py - y) * r[0]); if (l > 4 && l + q * 2 < b) { b = l + q * 2; best = i; } }); if (best >= 0) zeige(best);
    }

    /* Leuchtende Felder */
    const MAX = 160, ring = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const kreis = (r, b, f) => { g.strokeStyle = f; g.lineWidth = b; g.beginPath(); g.arc(64, 64, r, 0, 7); g.stroke(); }; g.fillStyle = 'rgba(255,255,255,.46)'; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.fill(); kreis(53, 20, 'rgba(12,28,20,.42)'); kreis(53, 11, '#fff'); const t = new G3.CanvasTexture(c); t.anisotropy = 4; return t; })();
    const marken = new G3.InstancedMesh(new G3.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new G3.MeshBasicMaterial({ map: ring, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false }), MAX), matrix = new G3.Matrix4(); marken.count = 0; marken.frustumCulled = false; marken.renderOrder = 5; marken.instanceColor = new G3.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); W.S.add(marken);
    marken.name = 'ziele';
    function setzZiele(l) { ziele = l.slice(0, MAX); zeiger = -1; feld.style.cursor = ''; marken.count = ziele.length; ziele.forEach((z, i) => marken.setColorAt(i, Welt.lin(z.farbe ?? '#ffe27a'))); marken.instanceColor.needsUpdate = true; }
    function malZiele(zeit) { ziele.forEach((z, i) => { const s = (z.r ?? .45) * (i === zeiger ? 1.16 : .9 + Math.sin(zeit * 4 - (z.ort[0] + z.ort[2]) * .5) * .05 + zuckt * .25) * (z.farbe === null ? .001 : 1); matrix.makeScale(s, 1, s); matrix.setPosition(z.ort[0], z.ort[1] + .03, z.ort[2]); marken.setMatrixAt(i, matrix); }); if (ziele.length) marken.instanceMatrix.needsUpdate = true; }

    /* Anzeige */
    const punkt = (Z, i) => { const p = o.punkte?.(Z, i) ?? 0; return Array.isArray(p) ? p : [p]; };
    function anzeige() { if (T.demo) return; T.P.forEach((p, i) => S.punkte(i, ...punkt(T.Z, i))); S.dran(T.phase === 'spiel' ? T.Z.dran : -1); S.unter(o.oben?.(T.Z) ?? ''); }
    function leiste() {
      unten.classList.toggle('weg', T.demo || T.phase !== 'spiel'); if (T.demo) return; const p = T.P[T.Z.dran];
      hilfe.textContent = T.phase !== 'spiel' ? '' : T.meins ? (T.zuZweit ? p.name + ': ' : '') + (o.hilfe?.(T.Z, T.ich) ?? 'Du bist dran') : p && !p.ich ? p.art === 'bot' ? `${p.name} überlegt …` : `${p.name} ist dran` : '';
      knopfBox.replaceChildren(...(T.meins ? o.knoepfe?.(T.Z, T.ich) ?? [] : []).filter(Boolean).map(k => { const b = el('button', { type: 'button', className: 'ti-kn' + (k.an ? ' an' : '') + (k.haupt ? ' haupt' : ''), disabled: !!k.aus, onclick: () => { if (!T.meins) return; K.fx('klick'); k.tu(); } }, ...(k.bild ? [Spiel.svg(k.bild)] : []), ...(k.text ? [el('span', { textContent: k.text })] : [])); if (k.name) b.ariaLabel = k.name; if (k.an !== undefined) b.setAttribute('aria-pressed', !!k.an); return b; }));
      const g = Math.round(unten.getBoundingClientRect().height) + 10; if (g > gross + 4 && T.phase === 'spiel') { gross = g; passe(); }
    }
    T.frisch = () => { setzZiele(T.meins ? o.ziele?.(T.Z, T.ich) ?? [] : []); leiste(); };

    /* Zug um Zug */
    const mach = (Z, p, z) => { if (Z.dran !== p) return null; const N = R.zug(Z, p, z); if (N) { N.n = (Z.n | 0) + 1; N.z = [p, z]; } return N; };
    async function fuehre(p, z, fertig) {
      const alt = T.Z, neu = fertig ?? mach(alt, p, z), m = lauf; if (!neu) return false;
      T.Z = neu; T.meins = false; zeigt = true; setzZiele([]); o.schau?.(null); if (netz && !fertig) sende(neu); else if (!netz && T.phase === 'spiel') merke(neu); leiste();
      try { await o.spiele?.(alt, neu, p, z); } catch (e) { setTimeout(() => { throw e; }); } if (m !== lauf) return true;
      zeigt = false; schnell = 1; o.stelle(T.Z); weiter(); return true;
    }
    function weiter() {
      if (reihe.length) return vonServer(); anzeige(); const e = ergebnis ? { sieger: ergebnis.winner ?? null, rang: ergebnis.ranking, grund: ergebnis.reason } : R.ende(T.Z); if (e) return ende(e);
      const p = T.P[T.Z.dran]; if (T.zuZweit && T.ich !== T.Z.dran) { T.ich = T.Z.dran; blick(); } T.meins = T.phase === 'spiel' && p.ich && !T.test.auto;
      if (T.meins) { K.fx('dran'); o.dran?.(T.Z, T.ich); T.frisch(); } else { setzZiele([]); leiste(); if (p.art === 'bot' || p.ich) denke(T.Z.dran); }
    }
    T.ziehe = z => { if (!T.meins || zeigt) return false; if (!R.zug(T.Z, T.ich, z)) { K.fx('falsch'); zuckt = 1; return false; } fuehre(T.ich, z); return true; };

    /* Bots rechnen im Worker, damit nichts ruckelt */
    function denke(p) {
      const m = lauf, id = ++auftrag, Z = T.Z, t0 = performance.now(), stufe = T.demo ? 'mittel' : T.test.stufe ?? stark(), ms = T.test.auto ? 120 : stufe === 'schwer' ? 1100 : 500;
      const fertig = z => { if (id !== auftrag || m !== lauf) return; auftrag++; const rest = T.test.auto ? .02 : (Z.z?.[0] === p ? .12 : T.demo ? .9 : .65) - (performance.now() - t0) / 1000; T.warte(rest).then(async () => { if (m !== lauf || T.Z !== Z) return; if (z === null || !await fuehre(p, z)) { const ersatz = R.zuege(Z, p).find(x => R.zug(Z, p, x)); if (ersatz !== undefined) fuehre(p, ersatz); } }); };
      const hier = () => setTimeout(() => { if (id === auftrag) fertig(H.denk(R, Z, p, stufe, 160)); }, 20);
      if (arbeiter === undefined) try { arbeiter = new Worker(URL.createObjectURL(new Blob([`const H=(${Hilfe})(),R=(${o.regeln})(H);onmessage=e=>{const[id,...a]=e.data;let z=null;try{z=H.denk(R,...a)}catch(f){z=undefined}postMessage([id,z])}`], { type: 'text/javascript' }))); } catch { arbeiter = null; }
      if (!arbeiter) return hier(); arbeiter.onmessage = e => { if (e.data[0] !== id) return; if (e.data[1] === undefined) hier(); else fertig(e.data[1]); }; arbeiter.onerror = () => { arbeiter = null; hier(); }; arbeiter.postMessage([id, Z, p, stufe, ms]); setTimeout(() => { if (id === auftrag && m === lauf) { arbeiter?.terminate(); arbeiter = undefined; hier(); } }, 6000);
    }

    /* Partien */
    const wer = i => T.reise !== null && !T.demo && i ? [o.reise[T.reise].wer].flat()[i - 1] : 0, leuteAllein = n => o.leute.slice(0, n).map(([name, farbe], i) => ({ i, name: wer(i) || name, farbe, ich: !i, art: i ? 'bot' : 'ich' }));
    function neuerLauf() { lauf++; auftrag++; tweens = []; zeigt = false; schnell = 1; T.meins = false; reihe = []; ergebnis = null; gross = 0; setzZiele([]); S.zu(); knopfBox.replaceChildren(); }
    const zahl = () => { const [a, b] = o.spieler ?? [2, 2]; return klemm((T.wahl.gegner | 0 || a - 1) + 1, a, b); };
    function auf(P, Z, phase) { // Partie aufstellen und loslegen
      T.P = P; T.Z = Z; T.phase = phase; T.demo = phase === 'demo'; T.ich = Math.max(0, P.findIndex(p => p.ich)); o.beginn?.(Z); o.stelle(Z);
      if (!T.demo) { S.leute(P.map((p, i) => ({ name: p.name, farbe: p.farbe, ich: p.ich && !T.zuZweit, punkte: punkt(Z, i)[0] }))); (Z.out ?? []).forEach((a, i) => S.aus(i, !!a)); }
      will.h = neigung(); will.z = 1; blick(); anzeige(); leiste(); passe();
    }
    /* Reise: Stationen mit eigenen Regeln und Gegnern, dafür gibt es Sterne */
    const naechste = () => { const i = o.reise.findIndex((_, k) => !D.reise[k]); return i < 0 ? o.reise.length - 1 : i; }, alleSterne = () => Object.values(D.reise).reduce((a, b) => a + b, 0);
    async function reiseLos(i) { const q = o.reise[i]; neuerLauf(); T.reise = i; T.demo = false; T.wahl = { ...o.wahl, ...q.wahl }; await S.frage({ titel: q.n, text: q.t + (o.sternText ? ' ' + o.sternText : ''), knoepfe: [['Los', true, 'haupt']] }); los(false, i); }
    async function reiseWahl() { const w = await S.karten({ titel: 'Reise', text: `${alleSterne()} von ${o.reise.length * 3} Sternen`, karten: o.reise.map((q, i) => ({ bild: offen(i) ? q.boss ? 'pokal' : 'ziel' : 'schloss', name: `${i + 1}. ${q.n}`, text: q.t, rechts: `${D.reise[i] ?? 0}/3`, wert: i, aus: !offen(i), boss: !!q.boss })), knoepfe: [['Zurück', null]] }); if (w !== null) { S.ohneStartbild(); reiseLos(w); } }
    function los(zuZweit, station = null) { neuerLauf(); T.reise = station; if (station === null) T.wahl = { ...grund }; T.demo = false; T.zuZweit = zuZweit === true; const n = T.zuZweit ? 2 : zahl(), start = T.zuZweit ? 0 : D.naechster % n; D.naechster = start + 1; let P = leuteAllein(n); if (T.zuZweit) P = P.map((p, i) => ({ ...p, name: `Spieler ${i + 1}`, ich: true, art: 'ich' })); auf(P, R.anfang(n, T.wahl, neuerKeim(), start), 'spiel'); merke(T.Z); K.musik(true); S.ruf(T.P[start].ich && !T.zuZweit ? 'Du fängst an' : `${T.P[start].name} fängt an`); weiter(); }
    async function neu() { const q = D.partie; if (q && !q.zuZweit && (q.reise ?? null) === null && q.Z.n > 3 && D.serie[q.bot] > 0) { if (!await S.frage({ titel: 'Neue Partie?', text: `Die angefangene zählt dann als verloren und deine ${D.serie[q.bot]} Siege in Folge sind weg.`, knoepfe: [['Neue Partie', true], ['Zurück', false, 'haupt']] })) return T.phase === 'spiel' ? undefined : menue(); D.serie[q.bot] = 0; } los(); }
    function merke(Z) { D[T.reise === null ? 'partie' : 'partieR'] = R.ende(Z) ? null : { Z, n: T.P.length, bot, zuZweit: T.zuZweit, wahl: T.wahl, reise: T.reise, stand: o.stand }; sichern(); }
    function fortsetzen() { const q = D.partie ?? D.partieR; neuerLauf(); T.zuZweit = !!q.zuZweit; bot = q.bot ?? bot; T.demo = false; T.reise = q.reise ?? null; T.wahl = { ...T.wahl, ...q.wahl }; let P = leuteAllein(q.n); if (T.zuZweit) P = P.map((p, i) => ({ ...p, name: `Spieler ${i + 1}`, ich: true, art: 'ich' })); auf(P, q.Z, 'spiel'); K.musik(true); weiter(); }
    function vorfuehren() { neuerLauf(); T.zuZweit = false; T.reise = null; T.demo = true; T.wahl = { ...grund }; const n = zahl(); auf(leuteAllein(n).map(p => ({ ...p, ich: false, art: 'bot' })), R.anfang(n, T.wahl, neuerKeim(), 0), 'demo'); weiter(); }
    function menue() {
      vorfuehren(); K.stimmung(.35); const s = D.serie[bot] | 0, r = D.beste[bot] | 0, stand = s > 1 ? `${s} Siege in Folge gegen Bots (${bot})${r > s ? `, Rekord ${r}` : ''}` : r > 1 ? `Dein Rekord: ${r} Siege in Folge (${bot})` : '';
      if (duell) return S.startbild({ knopf: D.partie?.bot === duell && !D.partie.zuZweit ? 'Weiterspielen' : 'Freies Spiel', stand: stand || `Gegen Bots (${bot})`, mehr: [['Zum Menü', () => { duell = ''; menue(); }]] });
      S.startbild({ knopf: D.partie || D.partieR ? 'Weiterspielen' : o.reise && alleSterne() ? `Station ${naechste() + 1} spielen` : 'Los geht’s', stand: stand || (o.reise && alleSterne() ? `${alleSterne()} von ${o.reise.length * 3} Sternen` : ''), mehr: [...(D.partie ? [[o.reise ? 'Freies Spiel' : 'Neue Partie', neu, true]] : o.reise ? [['Freies Spiel', neu, true]] : []), ...(o.reise ? [['Reise', reiseWahl]] : []), ...((o.spieler?.[0] ?? 2) === 2 && !o.geheim ? [['Zu zweit hier', () => los(true), true]] : []), ...(o.anleitung ? [['Regeln', regeln]] : [])] });
    }
    function regeln() { return S.frage({ titel: 'So geht’s', extra: [el('ul', { className: 'ti-regeln' }, ...(o.anleitung ?? o.tipps.map(([b, t, f]) => [b, t, f])).map(([b, t, x]) => el('li', {}, Spiel.svg(b), el('span', {}, el('b', { textContent: t }), x))))], knoepfe: [['Alles klar', true, 'haupt']] }); }

    /* Ende */
    async function ende(e) {
      if (T.phase === 'ende') return; const vor = T.phase, m = lauf; T.phase = 'ende'; T.meins = false; setzZiele([]); leiste(); anzeige(); if (vor === 'demo') { await T.warte(4); if (m === lauf) vorfuehren(); return; }
      const s = e.sieger, mein = T.zuZweit ? s !== null : s === T.ich; const st = T.reise, neuSt = st !== null && mein ? klemm(o.sterne?.(T.Z, T.ich) ?? 1, 1, 3) : 0; if (st !== null && !netz) { D.partieR = null; D.reise[st] = Math.max(D.reise[st] ?? 0, neuSt) || undefined; } else if (!netz && !T.zuZweit) { D.partie = null; if (mein) { D.siege[bot] = (D.siege[bot] | 0) + 1; D.serie[bot] = (D.serie[bot] | 0) + 1; D.beste[bot] = Math.max(D.beste[bot] | 0, D.serie[bot]); post({ type: 'plyon:score', score: D.serie[bot], mode: bot }); } else if (s !== null) D.serie[bot] = 0; }
      D.partie = netz ? D.partie : null; sichern(); K.fx(mein ? 'sieg' : s === null ? 'runde' : 'verloren'); if (mein) W.konfetti(mitte[0], mitte[1] + 5, mitte[2], 140);
      try { await o.sieg?.(T.Z, s); } catch (f) { setTimeout(() => { throw f; }); } await T.warte(.9); if (m !== lauf) return;
      const titel = s === null ? 'Unentschieden' : T.zuZweit ? `${T.P[s].name} gewinnt` : mein ? 'Gewonnen!' : T.P.length > 2 ? `${T.P[s]?.name} gewinnt` : `${T.P[s]?.name} hat gewonnen`, serie = !netz && st === null && !T.zuZweit && mein && D.serie[bot] > 1 ? ` Das war dein ${D.serie[bot]}. Sieg in Folge.` : '';
      S.tafel({ titel, text: ((e.grund ?? '') + serie + (neuSt ? ` ${neuSt} von 3 Sternen.` : '')).trim(), zeilen: T.P.map((p, i) => ({ name: p.name, farbe: p.farbe, ich: p.ich && !T.zuZweit, aus: p.aus, wert: punkt(T.Z, i)[0] })), unten: true, neuSortieren: false, knoepfe: netz ? [['Brett ansehen', null]] : [...(st !== null && st + 1 < o.reise.length && D.reise[st] ? [['Nächste Station', 'weiter', 'haupt']] : []), ['Noch mal', 'neu', st !== null && st + 1 < o.reise.length && D.reise[st] ? '' : 'haupt'], ['Zum Menü', 'menue']] }).then(w => { if (m !== lauf) return; if (w === 'weiter') reiseLos(st + 1); if (w === 'neu') st === null ? los(T.zuZweit) : reiseLos(st); if (w === 'menue') menue(); });
    }

    /* Netz: Der Server schickt immer den ganzen Stand, jeder Browser spielt den letzten Zug daraus vor */
    const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    function sende(Z) { const e = R.ende(Z); post(e ? { type: 'plyon:mp:end', state: Z, winner: e.sieger, ranking: e.rang, reason: e.grund } : { type: 'plyon:mp:move', state: Z, turn: Z.dran }); }
    function starteNetz(d) {
      entschieden = true; clearTimeout(frist); neuerLauf(); T.reise = null; T.demo = false; netz = { seat: d.seat | 0 }; S.live = true; T.zuZweit = false; Object.assign(T.wahl, d.settings ?? {}); const P = (d.names ?? []).map((name, i) => ({ i, name, farbe: o.leute[i][1], ich: i === netz.seat, art: i === netz.seat ? 'ich' : 'netz' }));
      erster ??= R.anfang(P.length, T.wahl, d.keim ?? 1, d.turn | 0); const Z = d.state ? { ...d.state, ...(Number.isInteger(d.turn) && { dran: d.turn }) } : H.kopie(erster); auf(P, Z, 'spiel'); aus(d.out); if (d.status === 'done') ergebnis = d.result ?? null;
      if (d.state) S.ohneStartbild(); else S.startbild({ knopf: 'Los geht’s', mehr: o.anleitung ? [['Regeln', regeln]] : [] }); weiter();
    }
    const aus = l => (l ?? []).forEach((a, i) => { if (T.P[i] && !!a !== !!T.P[i].aus) { T.P[i].aus = !!a; S.aus(i, !!a); if (a && T.phase === 'spiel') S.ruf(`${T.P[i].name} ist raus`); } });
    function update(d) {
      if (d.status === 'done') ergebnis = d.result ?? ergebnis; aus(d.out); const s = d.state ? { ...d.state, ...(Number.isInteger(d.turn) && { dran: d.turn }) } : d.ver === 0 ? H.kopie(erster) : null;
      if (s && !gleich(s, reihe.length ? reihe[reihe.length - 1] : T.Z) && !(d.status === 'done' && s.n === T.Z.n)) reihe.push(s); if (!zeigt && (reihe.length || ergebnis && T.phase === 'spiel')) weiter();
    }
    function vonServer() { while (reihe.length > 2) T.Z = reihe.shift(); const s = reihe.shift(), a = T.Z; if (s.n === (a.n | 0) + 1 && s.z) return fuehre(s.z[0], s.z[1], s); neuerLaufLeise(); T.Z = s; o.stelle(s); weiter(); }
    function neuerLaufLeise() { lauf++; auftrag++; tweens = []; zeigt = false; T.meins = false; setzZiele([]); if (T.phase === 'ende') T.phase = 'spiel'; }
    window.plyonDuell?.(() => T.demo || netz ? null : { score: D.serie[bot] | 0, mode: T.reise !== null ? 'reise' : T.zuZweit ? 'zuzweit' : bot }, m => { if (!['leicht', 'mittel', 'schwer'].includes(m) || netz || !T.demo && T.Z) return; bot = duell = m; if (entschieden) menue(); });
    function allein() { if (entschieden) return; entschieden = true; clearTimeout(frist); menue(); }
    addEventListener('message', e => {
      const d = e.data; if (!d || typeof d.type !== 'string') return;
      if (d.type === 'plyon:settings') { const { bot: b, ...s } = d.settings ?? {}; if (b) bot = duell || b; Object.assign(grund, s); Object.assign(T.wahl, s); allein(); }
      else if (d.type === 'plyon:allein') allein(); else if (d.type === 'plyon:mp:start') starteNetz(d);
      else if (!netz) return; else if (d.type === 'plyon:mp:update') update(d); else if (d.type === 'plyon:mp:error') S.ruf(d.text ?? 'Der Zug ging nicht durch');
    });

    /* Schleife */
    let zeit = 0;
    function schritt(dt) { zeit += dt; const d = dt * schnell; for (const t of [...tweens]) { t.z += d; const k = Math.min(1, t.z / t.d); t.tu?.(t.f(k)); if (k >= 1) { const i = tweens.indexOf(t); if (i >= 0) tweens.splice(i, 1); t.ok(); } } o.schritt?.(dt); }
    function bild(dt, roh) {
      const d = dt || Math.min(.05, roh ?? 0); if (T.demo) will.a += d * .07; zuckt = Math.max(0, zuckt - d * 3); const k = Welt.sanft(6, d); kam.a += (will.a - kam.a) * k; kam.h += (will.h - kam.h) * k; kam.z += (will.z - kam.z) * k;
      W.kamera(0, ort(kam.a, kam.h, ab * kam.z), mitte); W.folge(...mitte); malZiele(zeit); o.bild?.(dt, zeit); W.bild(dt);
    }
    const frist = setTimeout(allein, parent === window ? 0 : 1500);
    T.test.weiter = () => { if (!zeigt) weiter(); }; T.test.setz = Z => { neuerLaufLeise(); T.Z = Z; o.stelle(Z); weiter(); }; Object.assign(T, { reiseLos, D, S, will, kam, post, menue, los, fortsetzen });
    for (const [k, f] of Object.entries({ bot: () => bot, ziele: () => ziele, zeigt: () => zeigt, netz: () => netz, reihe: () => reihe })) Object.defineProperty(T, k, { get: f });
    setTimeout(() => { will.h = kam.h = neigung(); S.schleife({ schritt, bild }); if (parent !== window) post({ type: 'plyon:mp:ready' }); if (!T.Z) vorfuehren(); }, 0);
    window.Tisch.da = T; return T;
  };
  Tisch.Hilfe = Hilfe;
})();
