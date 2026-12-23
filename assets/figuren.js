// Figuren für die 3D-Spiele: Tiere und Leute aus wenigen runden Teilen, rund 2 hoch, Gesicht nach +z. Braucht welt.js.
//   const f = Figur('biber', { farbe: '#e53935', hut: 'helm', schal: true });  scene.add(f)
//   f.lebe(dt, { lauf: 0 bis 1.5, luft: false, pose: 'steh' })   Posen: steh, sitz, jubel, trauer, winken, halten, haengen, rudern, schwimmen, tragen, arbeit
// Arten: siehe ARTEN. farbe ist die Spielerfarbe (Schal, Hut, Hemd). f.teile.kopf, .arm, .bein, .schwanz, .rumpf zum Selberbewegen, f.halte(netz) gibt etwas in die Hand.
window.Figur = (() => {
  const T = window.THREE, { bau, G, mat } = Welt, M = {};
  const ARTEN = {
    pinguin: { fell: ['#1c2a3c', '#30465f'], bauch: '#f6f4ee', maul: 'schnabel', schwanz: 'stummel', fuss: '#f0922b', flosse: 1, gesicht: '#f6f4ee' },
    affe: { fell: ['#5d3820', '#8a5832'], bauch: '#e6b88c', gesicht: '#e6b88c', ohren: 'seite', maul: 'breit', schwanz: 'lang' },
    eichhorn: { fell: ['#a84618', '#d8702b'], bauch: '#fbe8d0', gesicht: '#fbe8d0', ohren: 'pinsel', maul: 'spitz', schwanz: 'busch' },
    biber: { fell: ['#5b3820', '#875531'], bauch: '#c39a6d', ohren: 'rund', maul: 'zaehne', schwanz: 'platt' },
    dachs: { fell: ['#4a525b', '#7b858e'], bauch: '#2c3238', kopf: ['#eceff0', '#fbfbfa'], ohren: 'rund', maul: 'spitz', schwanz: 'stummel', streifen: '#23292e', arme: ['#23292e', '#343c43'] },
    fuchs: { fell: ['#c4511b', '#ea8034'], bauch: '#fff3e2', gesicht: '#fff3e2', ohren: 'spitz', maul: 'spitz', schwanz: 'busch', spitze: '#fff3e2', arme: ['#3a2a26', '#c4511b'] },
    hase: { fell: ['#b9a893', '#ddd0bd'], bauch: '#fbf6ee', gesicht: '#fbf6ee', ohren: 'lang', maul: 'nase', schwanz: 'puschel' },
    baer: { fell: ['#6a4527', '#98683e'], bauch: '#c99b6b', gesicht: '#dab288', ohren: 'rund', maul: 'breit', schwanz: 'stummel', gross: 1.1 },
    waschbaer: { fell: ['#5c6470', '#939ca8'], bauch: '#dfe3e6', gesicht: '#e9ecee', ohren: 'spitz', maul: 'spitz', schwanz: 'ringel', maske: '#2b3037' },
    frosch: { fell: ['#3f9a3a', '#7bc94a'], bauch: '#eaf2bf', maul: 'froschmund', augen: 'oben', fuss: '#5fb443' },
    maus: { fell: ['#8d8791', '#bdb6c0'], bauch: '#f4eef2', gesicht: '#f4eef2', ohren: 'gross', maul: 'spitz', schwanz: 'faden' },
    katze: { fell: ['#4a4550', '#777080'], bauch: '#f4f0f2', gesicht: '#f4f0f2', ohren: 'spitz', maul: 'nase', schwanz: 'lang' },
    igel: { fell: ['#c9a27a', '#e3c39c'], bauch: '#f2dfc4', ohren: 'rund', maul: 'spitz', stachel: ['#4b3626', '#8a6a4a'] },
    dino: { fell: 'farbe', bauch: '#fff3cf', maul: 'dino', schwanz: 'dino', zacken: '#ffd23e', ohneTuch: 1 },
    drache: { fell: 'farbe', bauch: '#ffe9b8', maul: 'dino', schwanz: 'dino', zacken: '#fff3cf', fluegel: 1, ohneTuch: 1 },
    ente: { fell: ['#f0b91f', '#ffd94a'], bauch: '#ffe680', maul: 'schnabel', schwanz: 'stummel', fuss: '#f0822b', flosse: 1 },
    schaf: { fell: ['#e6e1d6', '#ffffff'], bauch: '#ffffff', kopf: ['#3a3536', '#565051'], ohren: 'haenge', maul: 'breit', schwanz: 'puschel', wolle: 1, arme: ['#3a3536', '#565051'] },
    mensch: { fell: ['#eab48c', '#f6cba6'], bauch: null, ohren: 'klein', maul: 'mensch', kleid: 1, haar: '#5a3a24' },
    wichtel: { fell: ['#eab48c', '#f6cba6'], bauch: null, ohren: 'klein', maul: 'knolle', kleid: 1, bart: '#f4f1ea', gross: .92 },
    roboter: { fell: ['#8fa1ac', '#d3dde2'], bauch: '#4d6470', maul: 'gitter', eckig: 1, antenne: 1 },
    geist: { fell: ['#cfe0f2', '#ffffff'], bauch: null, maul: 'o', schweben: 1 },
  };
  const m = () => M.a ??= mat('#ffffff', { bunt: true, rau: .78, kante: .34 }), glanz = () => M.b ??= mat('#ffffff', { bunt: true, rau: .25, kante: 0 });
  const netz = (teile, mm = m()) => { const k = new T.Mesh(bau(teile), mm); k.castShadow = true; k.receiveShadow = true; return k; };
  const dunkler = (c, f) => { const x = new T.Color(c); return '#' + x.multiplyScalar(f).getHexString(); };

  const HUT = {
    pudel: c => [[G.dreh([[.0001, .34], [.2, .32], [.4, .2], [.5, .02], [.51, -.08]], 18), [dunkler(c, .8), c]], [G.ring(.49, .085, 22), '#ffffff', [0, -.04, 0], [Math.PI / 2, 0, 0]], [G.ico(.15, 2), '#ffffff', [0, .42, 0]]],
    helm: c => [[G.halb(.54, 20), [dunkler(c, .8), c], [0, -.02, 0]], [G.kasten(.12, .09, 1, .04), dunkler(c, .7), [0, .5, 0], [0, 0, 0], [1, 1, .9]], [G.rohr(.6, .62, .05, 22), c, [0, -.02, .06]]],
    stroh: c => [[G.rohr(.92, .95, .05, 26), ['#c99a45', '#ecc979'], [0, -.02, 0]], [G.dreh([[.0001, .4], [.3, .38], [.46, .22], [.5, 0]], 20), ['#d9ad58', '#f2d58c']], [G.rohr(.5, .515, .12, 22), c, [0, .08, 0]]],
    zylinder: c => [[G.rohr(.78, .78, .05, 26), '#23262b', [0, 0, 0]], [G.rohr(.48, .45, .72, 24), ['#1d2024', '#343a41'], [0, .36, 0]], [G.rohr(.468, .464, .17, 24), c, [0, .12, 0]], [G.rohr(.3, .3, .02, 24), c, [0, .725, 0]]],
    zipfel: c => [[G.dreh([[.54, -.06], [.5, .12], [.36, .5], [.2, .9], [.08, 1.2], [.0001, 1.3]], 18), [dunkler(c, .75), c], [0, 0, 0], [-.18, 0, 0]], [G.ring(.52, .07, 22), dunkler(c, .65), [0, -.03, 0], [Math.PI / 2, 0, 0]]],
    kappe: c => [[G.halb(.53, 20), [dunkler(c, .82), c]], [G.kasten(.72, .06, .5, .03), dunkler(c, .8), [0, .03, .6], [.12, 0, 0]], [G.kugel(.06, 8), '#ffffff', [0, .53, 0]]],
    matrose: () => [[G.rohr(.56, .46, .22, 22), ['#e8edf0', '#ffffff'], [0, .12, 0]], [G.rohr(.47, .47, .12, 22), '#22406b', [0, 0, 0]]],
    kapitaen: () => [[G.rohr(.62, .48, .24, 22), ['#e6ebee', '#ffffff'], [0, .18, 0]], [G.rohr(.49, .49, .16, 22), '#1f3050', [0, .02, 0]], [G.kasten(.7, .05, .3, .02), '#14203a', [0, -.02, .5], [.2, 0, 0]], [G.kugel(.07, 8), '#f2c53d', [0, .07, .5]]],
    krone: () => [[G.rohr(.44, .4, .22, 20, true), ['#d99a1c', '#ffd24a'], [0, .08, 0]], ...[0, 1, 2, 3, 4, 5].map(i => [G.kegel(.11, .26, 6), '#ffd24a', [Math.cos(i * 1.047) * .4, .3, Math.sin(i * 1.047) * .4]])],
    grubenlampe: c => [[G.halb(.54, 20), [dunkler(c, .8), c], [0, -.02, 0]], [G.rohr(.6, .62, .05, 22), c, [0, -.02, .06]], [G.rohr(.13, .15, .12, 12), '#fff3b0', [0, .22, .5], [Math.PI / 2, 0, 0]]],
    kochmuetze: () => [[G.rohr(.46, .46, .3, 20), ['#e9ecee', '#ffffff'], [0, .1, 0]], [G.kugel(.42, 14), '#ffffff', [.16, .46, 0]], [G.kugel(.42, 14), '#ffffff', [-.18, .44, .1]], [G.kugel(.38, 14), '#ffffff', [0, .5, -.18]]],
    kopftuch: c => [[G.halb(.53, 20), [dunkler(c, .82), c]], [G.kegel(.14, .4, 8), dunkler(c, .8), [0, -.02, -.58], [-2.2, 0, 0]]],
    blume: () => [[G.kugel(.09, 8), '#ffd23a', [.34, .3, .16]], ...[0, 1, 2, 3, 4].map(i => [G.kugel(.09, 8), '#ff6f91', [.34 + Math.cos(i * 1.257) * .13, .3 + Math.sin(i * 1.257) * .13, .14], [0, 0, 0], [1, 1, .5]])],
  };

  function kopfTeile(A, o, fell) {
    const c = A.kopf ?? fell, t = [], ges = A.gesicht, z0 = .44;
    t.push(A.eckig ? [G.kasten(.98, .8, .84, .16), c] : [G.kugel(.52, 22), c, [0, 0, 0], [0, 0, 0], A.maul === 'dino' ? [.92, .92, .95] : [1.04, .94, .96]]);
    if (ges) t.push([G.kugel(.4, 16), ges, [0, -.12, .17], [0, 0, 0], [1, .82, .96]]);
    if (A.streifen) for (const s of [-1, 1]) t.push([G.kugel(.3, 14), A.streifen, [s * .23, .13, .2], [.2, s * .15, s * -.12], [.42, 1.12, 1.05]]);
    if (A.maske) t.push([G.kugel(.4, 16), A.maske, [0, .06, .165], [0, 0, 0], [1.14, .36, .9]]);
    const ohr = { rund: [[.36, .4, -.02, .16]], gross: [[.42, .42, -.06, .3]], seite: [[.54, .04, 0, .19]] }[A.ohren];
    if (ohr) for (const s of [-1, 1]) for (const [x, y, z, r] of ohr) t.push([G.kugel(r, 14), c, [s * x, y, z], [0, 0, 0], [1, 1, .5]], [G.kugel(r * .64, 12), ges ?? A.bauch ?? '#e9b7a4', [s * x, y, z + r * .3], [0, 0, 0], [1, 1, .4]]);
    if (A.ohren === 'spitz' || A.ohren === 'pinsel') for (const s of [-1, 1]) t.push([G.kegel(.2, .44, 10), c, [s * .29, .52, -.02], [-.05, 0, s * -.24], [1, 1, .62]], [G.kegel(.11, .28, 8), '#e9a99a', [s * .285, .49, .06], [-.05, 0, s * -.24], [1, 1, .5]], ...(A.ohren === 'pinsel' ? [[G.kegel(.05, .22, 6), dunkler(Array.isArray(c) ? c[0] : c, .7), [s * .34, .76, -.02], [0, 0, s * -.2]]] : []));
    if (A.ohren === 'lang') for (const s of [-1, 1]) t.push([G.kapsel(.13, .58, 10), c, [s * .2, .82, -.05], [-.1, 0, s * -.16], [1, 1, .6]], [G.kapsel(.07, .46, 8), '#eba9a4', [s * .2, .82, .02], [-.1, 0, s * -.16], [1, 1, .5]]);
    if (A.ohren === 'haenge') for (const s of [-1, 1]) t.push([G.kapsel(.11, .24, 10), c, [s * .56, .08, 0], [0, 0, s * 1.2], [1, 1, .6]]);
    if (A.ohren === 'klein') for (const s of [-1, 1]) t.push([G.kugel(.12, 10), c, [s * .53, -.02, 0], [0, 0, 0], [.6, 1, .8]]);
    const nase = '#2a2226';
    if (A.maul === 'schnabel') t.push([G.kegel(.17, .34, 12), '#f3a02e', [0, -.06, z0 + .2], [Math.PI / 2, 0, 0], [1.25, 1, .72]]);
    if (A.maul === 'spitz') t.push([G.kugel(.23, 14), ges ?? c, [0, -.13, z0 + .02], [0, 0, 0], [.95, .8, 1.35]], [G.kugel(.085, 10), nase, [0, -.07, z0 + .31]]);
    if (A.maul === 'breit') t.push([G.kugel(.27, 14), ges ?? c, [0, -.17, z0 - .02], [0, 0, 0], [1.25, .85, .9]], [G.kugel(.075, 10), nase, [0, -.06, z0 + .22], [0, 0, 0], [1.5, .8, .8]], [G.ring(.1, .018, 12, Math.PI), nase, [0, -.19, z0 + .215], [Math.PI + .25, 0, 0]]);
    if (A.maul === 'nase') t.push([G.kugel(.17, 12), ges ?? c, [-.1, -.16, z0], [0, 0, 0], [1, .8, .9]], [G.kugel(.17, 12), ges ?? c, [.1, -.16, z0], [0, 0, 0], [1, .8, .9]], [G.kugel(.06, 8), '#d9737a', [0, -.08, z0 + .12], [0, 0, 0], [1.3, .9, .8]]);
    if (A.maul === 'zaehne') t.push([G.kugel(.25, 14), dunkler('#c39a6d', 1), [0, -.15, z0 - .02], [0, 0, 0], [1.2, .85, 1]], [G.kugel(.09, 10), nase, [0, -.05, z0 + .22], [0, 0, 0], [1.3, .85, .8]], [G.kasten(.2, .19, .06, .02), '#fffbe8', [0, -.33, z0 + .15]]);
    if (A.maul === 'dino') t.push([G.kugel(.36, 16), c, [0, -.14, .38], [0, 0, 0], [.98, .74, 1.15]], [G.kugel(.03, 6), nase, [-.11, -.02, .77]], [G.kugel(.03, 6), nase, [.11, -.02, .77]], [G.ring(.22, .02, 14, Math.PI * .8), nase, [0, -.13, .56], [Math.PI / 2 + .3, 0, Math.PI * .1], [1, 1, .7]]);
    if (A.maul === 'froschmund') t.push([G.kugel(.42, 16), c, [0, -.12, .1], [0, 0, 0], [1.22, .72, 1.05]], [G.ring(.36, .02, 18, Math.PI * .8), '#2c5a24', [0, -.1, .2], [Math.PI / 2 + .12, 0, Math.PI * .1], [1, .98, .7]]);
    if (A.maul === 'mensch') t.push([G.kugel(.08, 10), dunkler('#eab48c', .94), [0, -.06, z0 + .06]], [G.ring(.12, .02, 12, Math.PI), '#9a4a3c', [0, -.17, z0 + .015], [Math.PI, 0, 0]]);
    if (A.maul === 'knolle') t.push([G.kugel(.14, 12), '#e8967a', [0, -.07, z0 + .11]]);
    if (A.maul === 'gitter') t.push([G.kasten(.5, .16, .06, .03), '#33454f', [0, -.2, .42]], ...[-.15, -.05, .05, .15].map(x => [G.kasten(.03, .16, .04, .01), '#c8d5db', [x, -.2, .45]]));
    if (A.maul === 'o') t.push([G.kugel(.09, 10), '#39465a', [0, -.17, z0 + .03], [0, 0, 0], [.8, 1.2, .5]]);
    if (A.haar || o.haar) { const h = o.haar ?? A.haar; if (h !== 'glatze') t.push([G.halb(.56, 20), [dunkler(h, .8), h], [0, .02, -.05], [-.28, 0, 0], o.hut && o.hut !== 'blume' ? [1, .74, 1] : [1, 1, 1]], [G.kugel(.3, 12), h, [0, -.1, -.33], [0, 0, 0], [1.4, 1.1, .7]]); if (o.zopf) for (const s of [-1, 1]) t.push([G.kugel(.17, 10), h, [s * .54, -.08, -.14]], [G.kapsel(.1, .22, 8), h, [s * .62, -.32, -.14], [0, 0, s * .25]]); }
    if (A.bart || o.bart) { const b = o.bart ?? A.bart; t.push([G.dreh([[.0001, -.62], [.16, -.42], [.36, -.12], [.44, .1]], 16), [dunkler(b, .88), b], [0, -.14, .1], [-.12, 0, 0], [1, 1, .8]], ...[-1, 1].map(s => [G.kugel(.13, 10), b, [s * .1, -.17, z0 + .06], [0, 0, s * .3], [1.4, .6, .7]])); }
    if (A.zacken) for (const [y, z, r] of [[.5, .08, .13], [.46, -.2, .15], [.26, -.42, .14]]) t.push([G.kegel(r, .3, 5), A.zacken, [0, y, z], [-Math.atan2(-z, y) * 1, 0, 0], [.5, 1, 1]]);
    if (A.antenne) t.push([G.rohr(.025, .025, .3, 6), '#7e8f99', [0, .54, 0]], [G.kugel(.08, 8), '#ff5a4a', [0, .72, 0]]);
    if (A.stachel) for (let i = 0; i < 26; i++) { const a = i * 2.4, h = i / 26, y = .5 - h * .75, r = Math.sqrt(Math.max(.02, 1 - (y / .56) ** 2)) * .48; if (Math.sin(a) * r > .16) continue; const v = new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).normalize(), e = new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v)); t.push([G.kegel(.09, .34, 5), A.stachel, [v.x * .56, v.y * .54, v.z * .54], [e.x, e.y, e.z]]); }
    if (A.wolle) for (const [x, y, z] of [[0, .46, .1], [.26, .4, .02], [-.26, .4, .02], [0, .44, -.2]]) t.push([G.ico(.22, 1), '#ffffff', [x, y, z]]);
    return t;
  }
  function augen(A) {
    const t = [], oben = A.augen === 'oben', x = oben ? .27 : A.maul === 'dino' ? .27 : .19, y = oben ? .42 : A.maul === 'dino' ? .16 : .07, z = oben ? .12 : A.maul === 'dino' ? .34 : A.eckig ? .43 : .425;
    for (const s of [-1, 1]) { if (oben) t.push([G.kugel(.2, 14), ['#5fb443', '#8fd65a'], [s * x, y, z - .05]], [G.kugel(.15, 12), '#fffef2', [s * x, y + .03, z + .06]]); const r = A.eckig ? .1 : .085, zz = oben ? z + .19 : z; t.push([G.kugel(r, 12), A.eckig ? '#7fe3f0' : '#1b1a22', [s * x, y + (oben ? .03 : 0), zz], [0, 0, 0], [1, 1.22, .6]], [G.kugel(.03, 6), '#ffffff', [s * x + .03, y + .045 + (oben ? .03 : 0), zz + .045]]); }
    return t;
  }

  return Object.assign(function Figur(art, o = {}) {
    const A = { ...ARTEN[art] ?? ARTEN.mensch, ...o.aussehen }, farbe = o.farbe ?? '#e53935', f = new T.Group(), k = new T.Group(); f.add(k);
    const fell = A.fell === 'farbe' ? [dunkler(farbe, .72), farbe] : o.haut ? [dunkler(o.haut, .92), o.haut] : A.fell, hemd = [dunkler(farbe, .74), farbe], hose = o.hose ?? '#34506b', arme = A.arme ?? fell;
    // Rumpf: Drehpunkt an der Hüfte
    const rumpf = new T.Group(), R = [[A.eckig ? G.kasten(.84, .8, .64, .14).translate(0, .42, 0) : G.dreh([[.0001, 0], [.27, .01], [.41, .14], [.44, .34], [.37, .6], [.24, .8], [.0001, .88]], 20), A.kleid ? hemd : fell]];
    if (A.bauch && !A.kleid) R.push([G.kugel(.36, 16), A.bauch, [0, .36, .14], [0, 0, 0], [.92, 1.06, .92]]);
    if (A.kleid) R.push([G.dreh([[.0001, -.02], [.29, -.01], [.425, .13], [.452, .28]], 20), hose], [G.rohr(.455, .455, .07, 20), dunkler(hose, .6), [0, .29, 0]], ...(o.traeger ? [-1, 1].map(s => [G.kapsel(.04, .5, 6), hose, [s * .2, .52, .3], [-.42, 0, 0]]) : []));
    if (A.zacken) for (const [y, z, r] of [[.72, -.3, .14], [.46, -.43, .15], [.2, -.42, .13]]) R.push([G.kegel(r, .3, 5), A.zacken, [0, y, z], [-1.2, 0, 0], [.5, 1, 1]]);
    if (A.stachel) for (let i = 0; i < 34; i++) { const a = Math.PI + (i * 2.4 % 3.6) - 1.8 + Math.PI / 2 * 0, y = .1 + (i / 34) * .7, r = .42 - Math.abs(y - .34) * .2; const v = new T.Vector3(Math.sin(a) * r, 0, Math.cos(a) * r), e = new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().setY(.12).normalize())); R.push([G.kegel(.09, .36, 5), A.stachel, [v.x * 1.1, y, v.z * 1.1], [e.x, e.y, e.z]]); }
    if (A.wolle) for (let i = 0; i < 22; i++) { const a = i * 2.4, y = .08 + i / 22 * .72, r = .4 - Math.abs(y - .36) * .3; R.push([G.ico(.2, 1), ['#ddd7ca', '#ffffff'], [Math.cos(a) * r, y, Math.sin(a) * r]]); }
    if (A.fluegel) for (const s of [-1, 1]) R.push([G.kegel(.34, .9, 4), [dunkler(farbe, .6), dunkler(farbe, .85)], [s * .52, .74, -.34], [.3, s * .4, s * -1.05], [1, 1, .14]]);
    if (!A.ohneTuch && (o.schal ?? !A.kleid)) R.push([G.ring(.29, .105, 20), hemd, [0, .8, 0], [Math.PI / 2, 0, 0], [1, 1, .9]], [G.kasten(.17, .46, .07, .03), hemd, [.19, .56, .33], [-.18, 0, -.14]]);
    if (o.weste) R.push([G.dreh([[.44, .1], [.47, .3], [.41, .6], [.3, .78]], 20), hemd]);
    rumpf.add(netz(R)); rumpf.position.y = .36; k.add(rumpf);
    const kopf = new T.Group(); kopf.position.y = 1.2; rumpf.add(kopf); kopf.add(netz(kopfTeile(A, o, fell))); const au = netz(augen(A), glanz()); au.castShadow = false; kopf.add(au);
    const hut = o.hut && HUT[o.hut] ? netz(HUT[o.hut](o.hutFarbe ?? farbe)) : null; if (hut) { hut.position.set(0, A.eckig ? .38 : .27, -.03); hut.rotation.x = -.1; kopf.add(hut); if (/zipfel/.test(o.hut)) hut.position.y = .24; }
    const arm = [], bein = [];
    for (const s of [-1, 1]) {
      const a = new T.Group(); a.position.set(s * .36, .68, 0); a.add(netz(A.flosse ? [[G.kugel(.2, 12), arme, [s * .05, -.24, 0], [0, 0, s * .16], [.42, 1.35, 1]]] : [[G.kapsel(.115, .3, 10), A.kleid ? hemd : arme, [0, -.2, 0]], [G.kugel(.14, 12), A.kleid ? fell : arme, [0, -.42, .02]]])); a.rotation.z = s * .3; rumpf.add(a); arm.push(a);
      const b = new T.Group(); b.position.set(s * .2, .4, 0); b.add(netz([[G.kapsel(.13, .14, 10), A.kleid ? hose : A.beine ?? arme, [0, -.16, 0]], [G.kugel(.17, 12), A.fuss ?? (A.kleid ? o.schuh ?? '#4a3222' : dunkler(Array.isArray(arme) ? arme[0] : arme, .85)), [0, -.31, .07], [0, 0, 0], [.95, .55, 1.4]]])); if (A.schweben) b.visible = false; k.add(b); bein.push(b);
    }
    let schwanz = null; const S = [], c2 = dunkler(Array.isArray(fell) ? fell[0] : fell, .9);
    if (A.schwanz === 'busch') S.push([G.kugel(.26, 14), fell, [0, .16, -.2]], [G.kugel(.34, 14), fell, [0, .52, -.38]], [G.kugel(.36, 14), fell, [0, .92, -.36]], [G.kugel(.27, 14), A.spitze ?? fell, [0, 1.26, -.2]]);
    if (A.schwanz === 'ringel') for (let i = 0; i < 6; i++) S.push([G.kugel(.2 + Math.sin(i / 5 * Math.PI) * .06, 12), i % 2 ? '#2b3037' : fell, [0, .1 + i * .17, -.14 - Math.sin(i / 5 * 2.4) * .34]]);
    if (A.schwanz === 'platt') S.push([G.kasten(.56, .1, .95, .05), ['#3b2a20', '#54402f'], [0, 0, -.52], [.18, 0, 0]], ...[-.25, 0, .25].map(z => [G.kasten(.5, .02, .03, .01), '#2c1f17', [0, .06 - z * .18, -.52 + z], [.18, 0, 0]]));
    if (A.schwanz === 'lang') { for (let i = 0; i < 8; i++) S.push([G.kugel(.085, 8), fell, [0, Math.sin(i * .5) * .1 + i * i * .014, -i * .13]]); }
    if (A.schwanz === 'faden') for (let i = 0; i < 9; i++) S.push([G.kugel(.045 - i * .002, 6), '#d9a0a4', [0, i * i * .01, -i * .1]]);
    if (A.schwanz === 'dino') S.push([G.dreh([[.0001, -1.05], [.09, -.8], [.21, -.4], [.33, 0], [.0001, .1]], 14), fell, [0, 0, 0], [Math.PI / 2 - .35, 0, 0]], ...(A.zacken ? [[G.kegel(.11, .24, 5), A.zacken, [0, .26, -.34], [-.9, 0, 0], [.5, 1, 1]], [G.kegel(.08, .18, 5), A.zacken, [0, .22, -.64], [-.8, 0, 0], [.5, 1, 1]]] : []));
    if (A.schwanz === 'stummel') S.push([G.kegel(.14, .3, 8), c2, [0, .02, -.06], [-2, 0, 0]]); if (A.schwanz === 'puschel') S.push([G.ico(.18, 1), '#ffffff', [0, .02, -.06]]);
    if (S.length) { schwanz = new T.Group(); schwanz.position.set(0, .16, -.36); schwanz.add(netz(S)); rumpf.add(schwanz); }
    if (o.gross ?? A.gross) k.scale.setScalar((o.gross ?? 1) * (A.gross ?? 1));

    f.teile = { ganz: k, rumpf, kopf, arm, bein, schwanz, augen: au, hut }; f.t = Math.random() * 9; let zwinker = 2 + Math.random() * 3, lauf = 0; const Z = { a: [0, 0], az: [.3, .3], b: [0, 0], r: 0, rz: 0, y: 0, k: 0 }, IST = { a: [0, 0], az: [.3, .3], b: [0, 0], r: 0, rz: 0, y: 0, k: 0 };
    f.lebe = (dt, { lauf: v = 0, luft = false, pose = 'steh', takt = 1 } = {}) => {
      f.t += dt; const t = f.t, atem = Math.sin(t * 2.2); lauf += dt * (6 + v * 7) * takt * (v > .03 ? 1 : 0); const w = Math.sin(lauf), g = Math.min(1, v);
      Z.a[0] = w * .85 * g; Z.a[1] = -w * .85 * g; Z.az[0] = Z.az[1] = .3 + atem * .03; Z.b[0] = -w * .8 * g; Z.b[1] = w * .8 * g; Z.r = g * .14; Z.rz = Math.sin(lauf) * .05 * g; Z.y = Math.abs(Math.cos(lauf)) * .1 * g; Z.k = 0;
      if (luft) { Z.a = [-.6, -.6]; Z.az = [1.5, 1.5]; Z.b = [.5, -.3]; Z.r = .1; }
      if (pose === 'sitz') { Z.b = [-1.45, -1.45]; Z.y = -.24; Z.a = [-.5, -.5]; Z.r = 0; }
      if (pose === 'jubel') { const j = Math.abs(Math.sin(t * 5)); Z.a = [-.2, -.2]; Z.az = [2.5 + j * .3, 2.5 + j * .3]; Z.y = j * .22; Z.b = [j * .2, -j * .2]; Z.k = -.15; }
      if (pose === 'trauer') { Z.a = [.1, .1]; Z.az = [.08, .08]; Z.r = .18; Z.k = .4; }
      if (pose === 'winken') { Z.az[1] = 2.5 + Math.sin(t * 8) * .3; }
      if (pose === 'halten' || pose === 'tragen') { Z.a = [-1.35, -1.35]; Z.az = [.05, .05]; }
      if (pose === 'haengen') { Z.a = [0, 0]; Z.az = [2.95, 2.95]; Z.b = [.25 + Math.sin(t * 3) * .15, -.1 - Math.sin(t * 3) * .15]; }
      if (pose === 'rudern') { const q = Math.sin(t * 6); Z.a = [-1 + q * .6, -1 + q * .6]; Z.r = q * .16; Z.b = [-1.3, -1.3]; Z.y = -.2; }
      if (pose === 'schwimmen') { Z.r = 1.25; Z.a = [-2.4 + Math.sin(t * 6) * .8, -2.4 + Math.sin(t * 6 + 3) * .8]; Z.b = [Math.sin(t * 9) * .5, -Math.sin(t * 9) * .5]; Z.k = -.9; }
      if (pose === 'arbeit') { const q = Math.sin(t * 7); Z.a[1] = -1.5 + q * .9; Z.a[0] = -.7; Z.r = .1 + q * .06; }
      if (A.schweben) Z.y = Math.sin(t * 2) * .12 + .1;
      const q = Math.min(1, dt * 16); for (const n of ['a', 'az', 'b']) for (const i of [0, 1]) IST[n][i] += (Z[n][i] - IST[n][i]) * q; for (const n of ['r', 'rz', 'y', 'k']) IST[n] += (Z[n] - IST[n]) * q;
      arm[0].rotation.set(IST.a[0], 0, -IST.az[0]); arm[1].rotation.set(IST.a[1], 0, IST.az[1]); bein[0].rotation.x = IST.b[0]; bein[1].rotation.x = IST.b[1]; rumpf.rotation.x = IST.r; rumpf.rotation.z = IST.rz; k.position.y = IST.y;
      rumpf.scale.set(1 - atem * .008, 1 + atem * .012, 1 - atem * .008); kopf.rotation.x = -IST.r * .7 + IST.k; if (schwanz) schwanz.rotation.set(Math.sin(t * 2.6) * .07 + g * .1, Math.sin(t * (2.2 + g * 6)) * (.18 + g * .2), 0);
      if ((zwinker -= dt) < 0) { au.scale.y = .12; if (zwinker < -.11) { au.scale.y = 1; zwinker = 1.6 + Math.random() * 3.6; } }
    };
    f.halte = (n, rechts = true, y = -.44) => { n.position.y += y; arm[rechts ? 1 : 0].add(n); return n; };
    f.art = art; return f;
  }, { ARTEN, HUT: Object.keys(HUT) });
})();
