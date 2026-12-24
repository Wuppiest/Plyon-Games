// Bausteine für die 3D-Spiele: Himmel, Licht, Wasser, Natur, Figuren, Teilchen, Kamera. Braucht assets/three-128.js davor.
//   const W = Welt.neu(canvas, { himmel: ['#oben', '#horizont'], sonne: { von: [x, y, z], farbe, kraft }, licht: ['#oben', '#unten', kraft], nebel: [nah, fern], schatten: 22 });
//   W.folge(x, y, z)  Licht und Schatten wandern mit          W.kamera(dt, ort, blick, tempo)  weich nachziehen
//   W.rahmen(ecken, { neigung, dreh, oben, unten, links, rechts }) → { ort, blick }, damit alle Ecken in den freien Teil des Bildschirms passen
//   W.funken(x, y, z, { n, farbe, tempo, hoch, leben, groesse, fall, form })    W.schweb(x, y, z, '+5', farbe)    W.wackeln(k)    W.bild(dt) zeichnet
// Formen: Welt.bau([[Geometrie, Farbe oder [unten, oben], [x, y, z], [rx, ry, rz], Größe, flach], …]) klebt Teile zu einer bunten Form zusammen.
// Alle Farben normal als '#rrggbb', um das Umrechnen kümmert sich diese Datei.
window.Welt = (() => {
  const T = window.THREE, TAU = Math.PI * 2;
  const klemm = (v, a, b) => v < a ? a : v > b ? b : v, misch = (a, b, k) => a + (b - a) * k, sanft = (k, dt) => 1 - Math.exp(-k * dt);
  const lin = c => window.Glanz ? new T.Color(c) : new T.Color(c).convertSRGBToLinear(), uhr = { value: 0 };
  const zufall = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  /* Material: rau, metall, flach, bunt (Farben der Form), leucht, durch (0 bis 1), kante (heller Rand), wind (Blätter wiegen sich) */
  function mat(farbe = '#ffffff', o = {}) {
    const m = new T.MeshStandardMaterial({ color: lin(farbe), roughness: o.rau ?? .82, metalness: o.metall ?? 0, flatShading: !!o.flach, vertexColors: !!o.bunt, emissive: lin(o.leucht ?? '#000000'), side: o.beide ? T.DoubleSide : T.FrontSide, map: o.bild ?? null });
    if (o.durch < 1) { m.transparent = true; m.opacity = o.durch; }
    const kante = o.kante ?? .3, wind = o.wind ?? 0;
    m.onBeforeCompile = s => {
      s.uniforms.uhr = uhr;
      if (wind) s.vertexShader = 'uniform float uhr;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 ort = (modelMatrix * instanceMatrix[3]).xz;
        #else
          vec2 ort = modelMatrix[3].xz;
        #endif
        float biege = ${wind.toFixed(4)} * max(0., transformed.y);
        transformed.x += biege * (sin(uhr * 1.6 + ort.x * .31 + ort.y * .17) + .4 * sin(uhr * 3.7 + ort.x));
        transformed.z += biege * .6 * sin(uhr * 1.3 + ort.y * .29);`);
      if (o.beide) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace(/faceDirection = .*;/, 'faceDirection = 1.0;')); // Rückseiten nicht dunkler
      if (kante) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * ${kante.toFixed(3)} * pow(1. - saturate(dot(normalize(vViewPosition), normal)), 3.);`);
    };
    m.customProgramCacheKey = () => `k${kante}w${wind}${o.beide ? 'b' : ''}`;
    return m;
  }

  /* Formen */
  const G = {
    kugel: (r = 1, s = 16) => new T.SphereGeometry(r, s, Math.max(5, Math.round(s * .66))),
    halb: (r = 1, s = 16) => new T.SphereGeometry(r, s, Math.max(4, s >> 2), 0, TAU, 0, Math.PI / 2),
    ico: (r = 1, d = 1) => new T.IcosahedronGeometry(r, d),
    rohr: (oben = 1, unten = 1, h = 1, s = 12, offen = false) => new T.CylinderGeometry(oben, unten, h, s, 1, offen),
    kegel: (r = 1, h = 1, s = 12) => new T.ConeGeometry(r, h, s),
    ring: (r = 1, d = .2, s = 28, bogen = TAU) => new T.TorusGeometry(r, d, 8, s, bogen),
    scheibe: (r = 1, s = 32) => new T.CircleGeometry(r, s).rotateX(-Math.PI / 2),
    platte: (b = 1, t = 1, sb = 1, st = 1) => new T.PlaneGeometry(b, t, sb, st).rotateX(-Math.PI / 2),
    dreh: (punkte, s = 18) => new T.LatheGeometry(punkte.map(p => new T.Vector2(p[0], p[1])), s),
    kapsel(r = .5, h = 1, s = 12) { const p = []; for (let i = 0; i <= 6; i++) p.push([Math.sin(i / 12 * Math.PI) * r, -h / 2 - Math.cos(i / 12 * Math.PI) * r]); for (let i = 6; i >= 0; i--) p.push([Math.sin(i / 12 * Math.PI) * r, h / 2 + Math.cos(i / 12 * Math.PI) * r]); return G.dreh(p.map(([x, y]) => [Math.max(x, .0001), y]), s); },
    // Kasten mit runden Kanten: r Radius, k wie fein
    kasten(b = 1, h = 1, t = 1, r = .1, k = 2) {
      const n = 2 * k + 1, g = new T.BoxGeometry(b, h, t, n, n, n), p = g.attributes.position, q = g.attributes.normal, H = [b / 2, h / 2, t / 2], v = [0, 0, 0], w = [0, 0, 0]; r = Math.min(r, ...H);
      for (let i = 0; i < p.count; i++) {
        let l = 0;
        for (let a = 0; a < 3; a++) {
          const c = [p.getX(i), p.getY(i), p.getZ(i)][a], j = Math.round((c / (2 * H[a]) + .5) * n);
          v[a] = j <= k ? -H[a] + r * j / k : H[a] - r * (n - j) / k; const innen = klemm(v[a], r - H[a], H[a] - r); w[a] = v[a] - innen; v[a] = innen; l += w[a] * w[a];
        }
        l = Math.sqrt(l) || 1; p.setXYZ(i, v[0] + w[0] / l * r, v[1] + w[1] / l * r, v[2] + w[2] / l * r); q.setXYZ(i, w[0] / l, w[1] / l, w[2] / l);
      }
      return g;
    },
    prisma: (punkte, t = .1) => new T.ExtrudeGeometry(new T.Shape(punkte.map(p => new T.Vector2(p[0], p[1]))), { depth: t, bevelEnabled: false }).translate(0, 0, -t / 2), // Vieleck mit Dicke, steht aufrecht
    stein(seed = 1, r = 1, d = 1) { const z = zufall(seed), g = new T.IcosahedronGeometry(r, d), p = g.attributes.position, m = new Map(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(); if (!m.has(k)) m.set(k, .78 + z() * .36); const f = m.get(k); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * .82, p.getZ(i) * f); } g.computeVertexNormals(); return g; },
  };
  function bau(teile) {
    const P = [], N = [], F = [], o = new T.Object3D(), c = new T.Color();
    for (const [g0, f, p = [0, 0, 0], r = [0, 0, 0], s = 1, flach] of teile) {
      const g = g0.index ? g0.toNonIndexed() : g0.clone();
      o.position.set(...p); o.rotation.set(...r); Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); o.updateMatrix(); g.applyMatrix4(o.matrix);
      if (flach) g.computeVertexNormals();
      g.computeBoundingBox();
      const a = g.attributes.position, n = g.attributes.normal, y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, zwei = Array.isArray(f), u = lin(zwei ? f[0] : f), ob = lin(zwei ? f[1] : f);
      for (let i = 0; i < a.count; i++) { P.push(a.getX(i), a.getY(i), a.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); c.copy(u).lerp(ob, (a.getY(i) - y0) / h); F.push(c.r, c.g, c.b); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(F, 3));
    return g;
  }
  // Boden mit Höhen: hoehe(x, z), farbe(x, y, z, steil) gibt '#...' oder [r, g, b] (0 bis 1) zurück
  function gelaende(b, t, sb, st, hoehe, farbe, flach) {
    let g = new T.PlaneGeometry(b, t, sb, st).rotateX(-Math.PI / 2); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, hoehe(p.getX(i), p.getZ(i)));
    if (flach) g = g.toNonIndexed(); g.computeVertexNormals();
    const q = g.attributes.position, n = g.attributes.normal, F = new Float32Array(q.count * 3), c = new T.Color();
    for (let i = 0; i < q.count; i++) { const f = farbe(q.getX(i), q.getY(i), q.getZ(i), 1 - n.getY(i)); if (Array.isArray(f)) c.setRGB(...f).convertSRGBToLinear(); else c.copy(lin(f)); F.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new T.BufferAttribute(F, 3)); return g;
  }

  /* Natur: fertige bunte Formen für mat('#fff', { bunt: true, wind: … }) */
  const natur = {
    tanne: (f = ['#1d5a43', '#3f9a68'], schnee) => bau([[G.rohr(.13, .2, .9, 7), ['#4a2f1e', '#6b4630'], [0, .4, 0]],
      ...[[1.15, 1.35, 1.25], [.9, 1.2, 2.05], [.62, 1.05, 2.8]].flatMap(([r, h, y]) => [[G.kegel(r, h, 9), f, [0, y, 0], [0, y * 2, 0], 1, true], ...(schnee ? [[G.kegel(r * .72, h * .62, 9), ['#dfeef8', '#ffffff'], [0, y + h * .235, 0], [0, y * 2, 0], 1, true]] : [])])]),
    baum: (f = ['#3c7a35', '#8fce57'], stamm = ['#5a3a24', '#7d5636'], z = zufall(5)) => bau([[G.rohr(.16, .28, 1.9, 8), stamm, [0, .95, 0]], [G.rohr(.07, .11, .8, 6), stamm, [.32, 1.75, 0], [0, 0, -.8]],
      ...[[0, 2.75, 0, 1.15], [.75, 2.35, .2, .8], [-.7, 2.45, -.25, .85], [.1, 2.3, .7, .75], [-.1, 3.45, -.1, .75]].map(([x, y, w, r]) => [G.stein(z() * 99 | 0, r, 1), f, [x, y, w], [0, z() * 6, 0], 1, true])]),
    kugelbaum: (f = ['#3c7a35', '#8fce57'], stamm = ['#5a3a24', '#7d5636']) => bau([[G.rohr(.13, .2, 1.7, 8), stamm, [0, .85, 0]], [G.ico(1.1, 2), f, [0, 2.5, 0]], [G.ico(.7, 2), f, [.7, 2.05, .3]], [G.ico(.6, 2), f, [-.65, 2.15, -.2]]]),
    busch: (f = ['#2f6a34', '#77bb4d'], z = zufall(9)) => bau([[0, .42, 0, .62], [.55, .3, .1, .45], [-.5, .32, -.1, .48], [.05, .28, .5, .4]].map(([x, y, w, r]) => [G.stein(z() * 99 | 0, r, 1), f, [x, y, w], [0, 0, 0], 1, true])),
    palme(f = ['#1f7a4a', '#6cc35c'], stamm = ['#7a5230', '#b0814d']) {
      const t = []; let x = 0; for (let i = 0; i < 7; i++) { x += i * .035; t.push([G.rohr(.13 - i * .006, .17 - i * .006, .66, 8), stamm, [x, .3 + i * .6, 0], [0, 0, -.05 * i]]); }
      for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, tief = i % 2 ? .5 : .25, g = new T.PlaneGeometry(.62, 2.3, 2, 6), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const l = (p.getY(j) + 1.15) / 2.3, b = p.getX(j) * Math.sin(Math.min(1, l * 1.15 + .12) * Math.PI) * 1.2; p.setXYZ(j, b, -l * l * (1.1 + tief) + l * .5 - Math.abs(b) * .5, l * 2.3); } g.computeVertexNormals(); t.push([g, f, [x, 4.35, 0], [0, a, 0]]); }
      for (let i = 0; i < 3; i++) t.push([G.kugel(.16, 8), ['#5a3818', '#8a5a2a'], [x + Math.cos(i * 2.1) * .2, 4.2, Math.sin(i * 2.1) * .2]]);
      return bau(t);
    },
    stein: (seed = 3, f = ['#5c6570', '#a3adb5']) => bau([[G.stein(seed, 1, 1), f, [0, .35, 0], [0, 0, 0], 1, true]]),
    blume: (f = '#ff6f91') => bau([[G.rohr(.025, .03, .5, 5), ['#3f8a35', '#5aa845'], [0, .25, 0]], ...[0, 1, 2, 3, 4].map(i => [G.kugel(.1, 7), f, [Math.cos(i * 1.257) * .11, .52, Math.sin(i * 1.257) * .11], [0, 0, 0], [1, .5, 1]]), [G.kugel(.07, 7), '#ffd23a', [0, .55, 0]]]),
    pilz: (f = ['#b3241a', '#e8503a']) => bau([[G.dreh([[.0001, 0], [.26, .02], [.2, .3], [.16, .62], [.0001, .64]], 12), ['#d9c7a8', '#fff4dc']], [G.dreh([[.0001, .5], [.55, .5], [.6, .58], [.5, .8], [.28, .96], [.0001, 1.02]], 16), f], ...[[0, 1, .02], [.3, .86, .2], [-.28, .88, .18], [.05, .84, -.36], [-.36, .74, -.2], [.42, .72, -.12]].map(([x, y, z]) => [G.kugel(.085, 7), '#fff6e6', [x, y, z], [0, 0, 0], [1, .5, 1]])]),
    wolke: (z = zufall(4)) => bau(Array.from({ length: 6 }, (_, i) => [G.ico(1, 2), ['#c9d8e8', '#ffffff'], [(i - 2.5) * .85, z() * .25 + (i % 5 ? .25 : 0), (z() - .5) * .9], [0, 0, 0], .75 + z() * .55 - Math.abs(i - 2.5) * .1])),
  };
  function halm() { const g = new T.BufferGeometry(), b = .045; g.setAttribute('position', new T.Float32BufferAttribute([-b, 0, 0, b, 0, 0, -b * .7, .5, .04, b * .7, .5, .04, 0, 1, .16], 3)); g.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]); return g; }

  /* Die Bühne */
  function neu(canvas, o = {}) {
    let R;
    try { R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { window.Spiel?.fehler('Dein Gerät kann hier leider kein 3D. Probier einen anderen Browser oder ein anderes Gerät.'); throw new Error('Kein WebGL'); }
    R.outputEncoding = T.sRGBEncoding; R.toneMapping = o.film === false ? T.NoToneMapping : T.ACESFilmicToneMapping; R.toneMappingExposure = o.belichtung ?? 1; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); window.Spiel?.fehler('Die Grafik ist abgestürzt. Lad das Spiel einmal neu.'); });
    addEventListener('pagehide', e => { if (!e.persisted) R.dispose(); });
    const S = new T.Scene(), K = new T.PerspectiveCamera(o.fov ?? 52, 1, o.nah ?? .2, o.weit ?? 420), [oben, horizont = oben, boden = horizont] = o.himmel ?? ['#4aa8e8', '#d3ecf6'];
    S.fog = new T.Fog(new T.Color(horizont), ...(o.nebel ?? [40, 150]));
    const [hell = '#e6f3ff', dunkel = '#8c7f66', kraft = .52] = o.licht ?? [], hemi = new T.HemisphereLight(lin(hell), lin(dunkel), kraft); S.add(hemi);
    const richtung = new T.Vector3(...(o.sonne?.von ?? [9, 16, 7])).normalize(), sonne = new T.DirectionalLight(lin(o.sonne?.farbe ?? '#fff1d6'), o.sonne?.kraft ?? 1), halb = o.schatten ?? 22;
    sonne.castShadow = true; Object.assign(sonne.shadow.camera, { left: -halb, right: halb, top: halb, bottom: -halb, near: 1, far: 160 }); sonne.shadow.bias = -.0006; sonne.shadow.normalBias = .03 * halb / 12; S.add(sonne, sonne.target);
    const quer = new T.Vector3(0, 1, 0).cross(richtung).normalize(), hoch = new T.Vector3().crossVectors(richtung, quer), ziel = new T.Vector3();
    // Rundet auf Schattenpunkte, sonst flimmern die Ränder beim Mitfahren
    function folge(x, y, z) {
      const p = halb * 2 / sonne.shadow.mapSize.x; ziel.set(x, y, z); const a = Math.round(ziel.dot(quer) / p) * p, b = Math.round(ziel.dot(hoch) / p) * p, c = ziel.dot(richtung);
      sonne.target.position.set(0, 0, 0).addScaledVector(quer, a).addScaledVector(hoch, b).addScaledVector(richtung, c); sonne.position.copy(sonne.target.position).addScaledVector(richtung, 70);
    }
    // Himmel
    const kuppel = new T.Mesh(new T.SphereGeometry(1, 32, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, depthTest: false, uniforms: { oben: { value: new T.Color(oben) }, unten: { value: new T.Color(horizont) }, boden: { value: new T.Color(boden) }, sf: { value: new T.Color(o.sonne?.farbe ?? '#fff1d6') }, sr: { value: richtung }, nacht: { value: o.sterne ?? 0 }, schein: { value: o.sonne?.schein ?? 1 } },
      vertexShader: 'varying vec3 r;void main(){r=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 r;uniform vec3 oben,unten,boden,sf,sr;uniform float nacht,schein;
        float h3(vec3 p){return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5453);}
        void main(){vec3 d=normalize(r);vec3 c=mix(unten,oben,pow(clamp(d.y*1.3,0.,1.),.65));c=mix(c,boden,clamp(-d.y*5.,0.,1.));
        float s=max(dot(d,sr),0.);c+=sf*schein*(smoothstep(.9988,.9994,s)*.8+pow(s,90.)*.28+pow(s,9.)*.13);
        if(nacht>0.){vec3 g=floor(d*70.);float k=h3(g);vec3 m=fract(d*70.)-.5;c+=nacht*step(.982,k)*smoothstep(.32,.0,length(m))*smoothstep(.02,.35,d.y);}
        gl_FragColor=vec4(c,1.);}` }));
    kuppel.frustumCulled = false; kuppel.renderOrder = -10; kuppel.scale.setScalar(o.weit ? o.weit * .5 : 200); S.add(kuppel);
    const seen = [], fern = new T.Group(); S.add(fern); // wandert mit der Kamera mit, wirkt dadurch unendlich weit weg
    if (o.wolken !== false) {
      const { n = 16, weit = [70, 150], hoehe = [22, 58], farbe = '#ffffff', gross = 9 } = o.wolken ?? {}, z = zufall(77);
      const m = new T.MeshBasicMaterial({ vertexColors: true, fog: false, color: new T.Color(farbe), transparent: true, opacity: .93, toneMapped: false }); m.color.convertSRGBToLinear();
      for (let f = 0; f < 3; f++) { const w = viele(natur.wolke(zufall(f + 3)), m, n, { wirft: false }, fern); for (let i = f; i < n; i += 3) { const a = z() * TAU, d = misch(...weit, z()), s = gross * (.5 + z() * .8); w.da(Math.cos(a) * d, misch(...hoehe, z()), Math.sin(a) * d, z() * TAU, [s, s * .55, s * .8]); } w.fertig(); }
    }

    // Tageszeit oder Wetter wechseln, dieselben Angaben wie beim Start
    function stimmung(n) {
      if (n.himmel) { const [a, b = a, c = b] = n.himmel, u = kuppel.material.uniforms; u.oben.value.set(a); u.unten.value.set(b); u.boden.value.set(c); S.fog.color.set(n.dunst ?? b); for (const m of seen) m.uniforms.him.value.set(b); }
      if (n.nebel) [S.fog.near, S.fog.far] = n.nebel; if (n.sterne !== undefined) kuppel.material.uniforms.nacht.value = n.sterne;
      if (n.sonne) { const q = n.sonne; if (q.farbe) { sonne.color.copy(lin(q.farbe)); kuppel.material.uniforms.sf.value.set(q.farbe); for (const m of seen) m.uniforms.sf.value.set(q.farbe); } if (q.kraft !== undefined) sonne.intensity = q.kraft; if (q.schein !== undefined) kuppel.material.uniforms.schein.value = q.schein; if (q.von) { richtung.set(...q.von).normalize(); quer.set(0, 1, 0).cross(richtung).normalize(); hoch.crossVectors(richtung, quer); for (const m of seen) m.uniforms.sr.value.copy(richtung); } }
      if (n.licht) { hemi.color.copy(lin(n.licht[0])); hemi.groundColor.copy(lin(n.licht[1])); hemi.intensity = n.licht[2] ?? hemi.intensity; } if (n.belichtung) R.toneMappingExposure = n.belichtung; if (n.wolken) fern.traverse(k => k.material?.color.copy(lin(n.wolken)));
    }
    /* Schnee, Regen, Blätter, Glut, Blasen in einem Kasten um die Kamera. tempo: [x, y, z] je Sekunde, form wie bei den Funken */
    function niederschlag({ n = 420, farbe = '#ffffff', tempo = [.6, -2.6, .3], weit = 34, hoehe = 22, groesse = .16, form = 0, schwung = .8, durch = .9 } = {}) {
      const g = new T.BufferGeometry(), a = new Float32Array(n * 3), b = new Float32Array(n), z = zufall(31), F = [], L = (Array.isArray(farbe) ? farbe : [farbe]).map(x => new T.Color(x)); for (let i = 0; i < n; i++) { a.set([z(), z(), z()], i * 3); b[i] = z(); const c = L[i % L.length]; F.push(c.r, c.g, c.b); }
      g.setAttribute('position', new T.BufferAttribute(a, 3)); g.setAttribute('k', new T.BufferAttribute(b, 1)); g.setAttribute('farbe', new T.Float32BufferAttribute(F, 3));
      const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uhr, hoehe: tmat.uniforms.hoehe, ka: { value: K.position }, v: { value: new T.Vector3(...tempo) }, w: { value: new T.Vector3(weit * 2, hoehe, weit * 2) }, gr: { value: groesse }, sw: { value: schwung }, d: { value: durch } },
        vertexShader: 'attribute float k;attribute vec3 farbe;uniform float uhr,hoehe,gr,sw;uniform vec3 ka,v,w;varying float r;varying vec3 f;void main(){f=farbe;vec3 p=position*w+v*uhr*(.7+k*.6);p.x+=sin(uhr*(1.+k)+k*40.)*sw;p.z+=cos(uhr*(.8+k)+k*70.)*sw;vec3 o=ka-w*vec3(.5,.4,.5);p=o+mod(p-o,w);vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(gr*(.6+k*.8)*hoehe*projectionMatrix[1][1]*.5/max(.5,-m.z),40.);r=k*6.+uhr*(2.+k*3.);}',
        fragmentShader: `varying float r;varying vec3 f;uniform float d;void main(){vec2 p=gl_PointCoord*2.-1.;float l=length(p),k=${form === 0 ? 'smoothstep(1.,.2,l)' : form === 4 ? 'smoothstep(1.,.92,l)*(smoothstep(.62,.86,l)+.12+smoothstep(.35,.1,length(p-vec2(-.35,-.35))))' : 'k0(p,r)'};if(k<.02)discard;gl_FragColor=vec4(f,k*d);}`.replace('void main', 'float k0(vec2 p,float r){float c=cos(r),s=sin(r);p=mat2(c,-s,s,c)*p;p.y/=.35+.65*abs(sin(r*.7));return step(length(p*vec2(1.,1.7)),.8);}void main') });
      const p = new T.Points(g, m); p.frustumCulled = false; p.renderOrder = 4; S.add(p); return p;
    }

    // Viele gleiche Dinge: v.neu(); v.da(x, y, z, drehung, größe, rx, rz, farbe); v.fertig()
    function viele(geo, m, n, opt = {}, wohin = S) {
      const k = new T.InstancedMesh(geo, m, n), d = new T.Object3D(), fa = new T.Color(); let i = 0; k.count = 0; k.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); /* immer, sonst stolpert three r128 über gemeinsame Materialien */ k.frustumCulled = false; k.castShadow = opt.wirft ?? true; k.receiveShadow = opt.faengt ?? false; wohin.add(k);
      const v = { netz: k, neu() { i = 0; return v; }, da(x, y, z, ry = 0, s = 1, rx = 0, rz = 0, farbe) { if (i >= n) return; d.position.set(x, y, z); d.rotation.set(rx, ry, rz, 'YXZ'); typeof s === 'number' ? d.scale.setScalar(s) : d.scale.set(s[0], s[1], s[2]); d.updateMatrix(); k.setMatrixAt(i, d.matrix); if (farbe) k.setColorAt(i, fa.set(farbe).convertSRGBToLinear()); i++; }, fertig() { k.count = i; k.instanceMatrix.needsUpdate = true; if (k.instanceColor) k.instanceColor.needsUpdate = true; },
        setz(j, ...a) { const vor = i; i = j; v.da(...a); i = Math.max(vor, j + 1); k.count = i; k.instanceMatrix.needsUpdate = true; if (k.instanceColor) k.instanceColor.needsUpdate = true; }, weg(j) { d.scale.setScalar(0); d.position.set(0, -999, 0); d.updateMatrix(); k.setMatrixAt(j, d.matrix); k.instanceMatrix.needsUpdate = true; } };
      return v;
    }
    const netz = (geo, m, opt = {}) => { const k = new T.Mesh(geo, m); k.castShadow = opt.wirft ?? true; k.receiveShadow = opt.faengt ?? true; if (opt.ort) k.position.set(...opt.ort); (opt.in ?? S).add(k); return k; };
    // Gras: ort(zufall) gibt [x, y, z] oder null zurück
    function gras(n, ort, f = ['#4f8f35', '#a6d85c'], hoehe = .5, wind = .16) {
      const g = halm(), a = lin(f[0]), b = lin(f[1]), F = []; for (const y of [0, 0, .5, .5, 1]) { const c = a.clone().lerp(b, y); F.push(c.r, c.g, c.b); } g.setAttribute('color', new T.Float32BufferAttribute(F, 3));
      const v = viele(g, mat('#ffffff', { bunt: true, beide: true, wind, kante: 0 }), n, { wirft: false, faengt: true }), z = zufall(21); for (let i = 0; i < n; i++) { const p = ort(z); if (p) { const h = hoehe * (.6 + z() * .8); v.da(p[0], p[1], p[2], z() * TAU, [.8 + h, h, .8 + h], (z() - .5) * .5); } } v.fertig(); return v;
    }

    // Wiederholt Dinge (aus viele oder ein Netz) alle l Meter entlang x oder z, immer rund um die Kamera. Erst nach fertig() aufrufen.
    // Das Stück liegt bei x von 0 bis l oder z von -l bis 0, sonst den Anfang als von angeben. Was außer Sicht ist, wird nicht gezeichnet
    const baender = [];
    function endlos(v, l, achse = 'x', von = achse === 'x' ? 0 : -l, n = achse === 'x' ? 2 : Math.ceil(S.fog.far / l) + 1) {
      const a = v.netz ?? v, k = [a]; for (let i = 1; i < n; i++) { let c; if (a.isInstancedMesh) { c = new T.InstancedMesh(a.geometry, a.material, 1); c.instanceMatrix = a.instanceMatrix; c.instanceColor = a.instanceColor; c.count = a.count; } else c = a.clone(); c.frustumCulled = false; c.castShadow = a.castShadow; c.receiveShadow = a.receiveShadow; a.parent.add(c); k.push(c); }
      baender.push({ k, l, achse, von, o: a.position[achse] }); return v;
    }
    const ruecke = () => { const halb = Math.tan(K.fov * Math.PI / 360) * K.aspect * S.fog.far * .9 + 8; for (const b of baender) { const c = kort[b.achse], quer = b.achse === 'x', a = quer ? c - halb : c - S.fog.far, e = quer ? c + halb : c + 6, m = quer ? Math.floor((c - b.von) / b.l - .5) : Math.floor((a - b.von) / b.l); b.k.forEach((k, i) => { const p = (m + i) * b.l; k.position[b.achse] = b.o + p; k.visible = p + b.von < e && p + b.von + b.l > a; }); } };

    /* Teilchen: alle in einem Rutsch. form: 0 weich, 1 rund, 2 Konfetti, 3 Stern, 4 Ring */
    const N = 700, tp = new Float32Array(N * 3), tf = new Float32Array(N * 3), tg = new Float32Array(N * 4), tv = Array.from({ length: N }, () => ({ l: 0 })), tgeo = new T.BufferGeometry(); let tn = 0;
    tgeo.setAttribute('position', new T.BufferAttribute(tp, 3)); tgeo.setAttribute('farbe', new T.BufferAttribute(tf, 3)); tgeo.setAttribute('art', new T.BufferAttribute(tg, 4));
    const tmat = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { hoehe: { value: 800 } },
      vertexShader: 'attribute vec3 farbe;attribute vec4 art;varying vec3 f;varying vec4 a;uniform float hoehe;void main(){f=farbe;a=art;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(hoehe*(art.z<.5?.16:.045),art.x*hoehe*projectionMatrix[1][1]*.5/-m.z);}',
      fragmentShader: `varying vec3 f;varying vec4 a;void main(){vec2 p=gl_PointCoord*2.-1.;float d=length(p),k=1.;
        if(a.z<.5)k=smoothstep(1.,.1,d);else if(a.z<1.5)k=smoothstep(1.,.85,d);
        else if(a.z<2.5){float c=cos(a.w),s=sin(a.w);p=mat2(c,-s,s,c)*p;k=step(abs(p.x),.7)*step(abs(p.y),.7*abs(cos(a.w*1.7))+.05);}
        else if(a.z<3.5){p=abs(p);k=smoothstep(.0,.12,.16/(p.x*p.y*18.+.35)-.28)*smoothstep(1.,.4,d);}
        else k=smoothstep(1.,.92,d)*smoothstep(.7,.8,d);
        if(k*a.y<.01)discard;gl_FragColor=vec4(f,k*a.y);}` });
    const tpunkte = new T.Points(tgeo, tmat); tpunkte.frustumCulled = false; tpunkte.renderOrder = 5; S.add(tpunkte);
    const farbW = new T.Color();
    // farbe: eine oder mehrere; streu: Startradius; tempo: zur Seite; hoch: nach oben; mit: [vx, vy, vz] dazu
    function funken(x, y, z, { n = 12, farbe = '#ffffff', tempo = 3, hoch = 4, leben = .8, groesse = .25, fall = 9, form = 1, streu = .1, mit, wachs = 0, durch = 1 } = {}) {
      for (let i = 0; i < n; i++) {
        const p = tv[tn], j = tn; tn = (tn + 1) % N; const a = Math.random() * TAU, r = Math.sqrt(Math.random());
        p.l = p.m = leben * (.6 + Math.random() * .6); p.vx = Math.cos(a) * r * tempo + (mit?.[0] ?? 0); p.vz = Math.sin(a) * r * tempo + (mit?.[2] ?? 0); p.vy = hoch * (.35 + Math.random() * .85) + (mit?.[1] ?? 0); p.g = groesse * (.6 + Math.random() * .7); p.f = fall; p.w = wachs; p.d = (Math.random() - .5) * 14; p.a = durch;
        tp[j * 3] = x + Math.cos(a) * streu * r; tp[j * 3 + 1] = y + (Math.random() - .5) * streu; tp[j * 3 + 2] = z + Math.sin(a) * streu * r;
        farbW.set(Array.isArray(farbe) ? farbe[Math.random() * farbe.length | 0] : farbe); tf.set([farbW.r, farbW.g, farbW.b], j * 3); tg[j * 4 + 2] = form; tg[j * 4 + 3] = Math.random() * 6;
      }
    }
    const BUNT = ['#ff5a4a', '#ffc22e', '#3fbf74', '#2f9be0', '#ff8fb3', '#ffffff'], konfetti = (x, y, z, n = 90) => funken(x, y, z, { n, farbe: BUNT, tempo: 7, hoch: 11, leben: 2.6, groesse: .34, fall: 7, form: 2, streu: .8 });
    function teilchen(dt) {
      for (let i = 0; i < N; i++) {
        const p = tv[i]; if (p.l <= 0) { tg[i * 4 + 1] = 0; tg[i * 4] = 0; continue; }
        p.l -= dt; p.vy -= p.f * dt; const b = 1 - dt * (tg[i * 4 + 2] === 2 ? 1.6 : .8); p.vx *= b; p.vz *= b; if (tg[i * 4 + 2] === 2 && p.vy < -2.4) p.vy = -2.4;
        tp[i * 3] += p.vx * dt; tp[i * 3 + 1] += p.vy * dt; tp[i * 3 + 2] += p.vz * dt; const k = klemm(p.l / p.m, 0, 1);
        tg[i * 4] = p.g * (p.w ? 1 + (1 - k) * p.w : .45 + .55 * k); tg[i * 4 + 1] = p.a * Math.min(1, k * 2.2); tg[i * 4 + 3] += p.d * dt;
      }
      tgeo.attributes.position.needsUpdate = tgeo.attributes.farbe.needsUpdate = tgeo.attributes.art.needsUpdate = true;
    }

    /* Spur hinter etwas her (Reifen, Schnee, Kielwasser): s.weiter(x, y, z, breite) */
    function spur(farbe, n = 70, durch = .5) {
      const p = new Float32Array(n * 6), a = new Float32Array(n * 2), ix = [], g = new T.BufferGeometry(), L = []; for (let i = 0; i < n; i++) { a[i * 2] = a[i * 2 + 1] = i / (n - 1); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
      g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('a', new T.BufferAttribute(a, 1)); g.setIndex(ix);
      const m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { f: { value: new T.Color(farbe) }, d: { value: durch } }, vertexShader: 'attribute float a;varying float v;void main(){v=a;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float v;uniform vec3 f;uniform float d;void main(){gl_FragColor=vec4(f,v*d);}' })); m.frustumCulled = false; S.add(m);
      return { netz: m, neu() { L.length = 0; g.setDrawRange(0, 0); }, weiter(x, y, z, b = .5, ab = .35) {
        const l = L[L.length - 1]; if (l && Math.hypot(x - l[0], z - l[2]) < ab) return; L.push([x, y, z, b]); if (L.length > n) L.shift();
        for (let i = 0; i < L.length; i++) { const q = L[i], v = L[Math.max(0, i - 1)], w = L[Math.min(L.length - 1, i + 1)], dx = w[0] - v[0], dz = w[2] - v[2], k = q[3] / 2 / (Math.hypot(dx, dz) || 1), j = (n - L.length + i) * 6; p.set([q[0] - dz * k, q[1], q[2] + dx * k, q[0] + dz * k, q[1], q[2] - dx * k], j); }
        g.setDrawRange(Math.max(0, n - L.length) * 6, Math.max(0, L.length - 1) * 6); g.attributes.position.needsUpdate = true;
      } };
    }

    /* Wasser bis zum Horizont. wellen: [[richtung x, z, länge, höhe, tempo], …]; hoehe(x, z) für alles, was schwimmt */
    function wasser(w = {}) {
      const { tief = '#0f6f9c', flach = '#35c3cf', schaum = '#ffffff', wellen = [[1, .3, 14, .22, 1.1], [-.4, 1, 9, .14, 1.4], [.7, -.8, 5, .06, 2.1]], groesse = 240, feld = 110, y = 0, muster = .09, gischt = 1 } = w;
      const L = wellen.map(([x, z, l, h, v]) => { const n = Math.hypot(x, z), k = TAU / l; return { x: x / n * k, z: z / n * k, h, v: v * Math.sqrt(k) * 1.6 }; });
      const c = document.createElement('canvas'), Z = 128; c.width = c.height = Z; const g = c.getContext('2d'), im = g.createImageData(Z, Z), r = zufall(12), P = Array.from({ length: 26 }, () => [r() * Z, r() * Z]);
      for (let j = 0; j < Z; j++) for (let i = 0; i < Z; i++) { let a = 1e9, b = 1e9; for (const [px, py] of P) { let dx = Math.abs(i - px), dy = Math.abs(j - py); if (dx > Z / 2) dx = Z - dx; if (dy > Z / 2) dy = Z - dy; const d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; } const v = klemm(1 - (Math.sqrt(b) - Math.sqrt(a)) / 5, 0, 1) * 255, q = (j * Z + i) * 4; im.data[q] = v; im.data[q + 1] = Math.min(255, Math.sqrt(a) * 14); im.data[q + 3] = 255; } g.putImageData(im, 0, 0);
      const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping;
      const m = new T.ShaderMaterial({ fog: true, uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, { tief: { value: new T.Color(tief) }, flach: { value: new T.Color(flach) }, sch: { value: new T.Color(schaum) }, him: { value: new T.Color(horizont) }, sr: { value: richtung.clone() }, sf: { value: new T.Color(o.sonne?.farbe ?? '#fff1d6') }, mu: { value: muster }, gi: { value: gischt } }]),
        vertexShader: `uniform float uhr;varying vec3 wo,no;varying float ho;\n#include <fog_pars_vertex>\nvoid main(){vec4 w=modelMatrix*vec4(position,1.);float h=0.,dx=0.,dz=0.,p;${L.map(q => `p=w.x*${q.x.toFixed(4)}+w.z*${q.z.toFixed(4)}+uhr*${q.v.toFixed(4)};h+=sin(p)*${q.h.toFixed(4)};dx+=cos(p)*${(q.h * q.x).toFixed(5)};dz+=cos(p)*${(q.h * q.z).toFixed(5)};`).join('')}
          w.y+=h;ho=h;no=normalize(vec3(-dx,1.,-dz));wo=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
        fragmentShader: `uniform float uhr,mu,gi;uniform vec3 tief,flach,sch,him,sr,sf;uniform sampler2D bild;varying vec3 wo,no;varying float ho;\n#include <fog_pars_fragment>\nvoid main(){
          vec2 u=wo.xz*mu;vec4 a=texture2D(bild,u+vec2(uhr*.012,uhr*.02)),b=texture2D(bild,u*1.7-vec2(uhr*.021,uhr*.011));vec3 n=normalize(no+vec3(a.g-.35,0.,b.g-.35)*.22),v=normalize(cameraPosition-wo);
          float fr=pow(1.-max(dot(n,v),0.),4.);vec3 c=mix(tief,flach,clamp(.42+ho*.9+(a.g-.4)*.35,0.,1.));c=mix(c,him,fr*.55);
          float s=smoothstep(.62,.95,a.r*b.r*1.5+ho*.35);c=mix(c,sch,s*.55*gi);c+=sf*pow(max(dot(reflect(-sr,n),v),0.),70.)*.6;gl_FragColor=vec4(c,1.);\n#include <fog_fragment>\n}` });
      m.uniforms.uhr = uhr; m.uniforms.bild = { value: t }; seen.push(m);
      const k = new T.Mesh(G.platte(groesse, groesse, feld, feld), m), s = groesse / feld; k.position.y = y; k.frustumCulled = false; S.add(k);
      k.onBeforeRender = () => { if (w.fest) return; k.position.x = Math.round(K.position.x / s) * s; k.position.z = Math.round(K.position.z / s) * s; };
      return { netz: k, hoehe: (x, z) => { let h = y; for (const q of L) h += Math.sin(x * q.x + z * q.z + uhr.value * q.v) * q.h; return h; } };
    }

    /* Schilder und schwebende Zahlen */
    function schild(text, farbe = '#ffffff', gross = 1) {
      const c = document.createElement('canvas'), g = c.getContext('2d'), f = '600 44px "Plyon Sans",system-ui,sans-serif'; g.font = f; const b = Math.min(420, g.measureText(text).width) + 44; c.width = b; c.height = 68; g.font = f; g.textBaseline = 'middle'; g.textAlign = 'center';
      g.fillStyle = 'rgba(14,24,30,.72)'; const r = 20; g.beginPath(); g.moveTo(r, 0); g.arcTo(b, 0, b, 68, r); g.arcTo(b, 68, 0, 68, r); g.arcTo(0, 68, 0, 0, r); g.arcTo(0, 0, b, 0, r); g.fill(); g.fillStyle = farbe; g.fillText(text, b / 2, 36, b - 30);
      const t = new T.CanvasTexture(c); t.minFilter = T.LinearFilter; const s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, transparent: true, fog: false, toneMapped: false })); s.scale.set(b / 68 * .62 * gross, .62 * gross, 1); s.renderOrder = 6; return s;
    }
    const pv = new T.Vector3(), sammler = {};
    // sammel: Name, unter dem Zahlen zusammengezählt werden (+15, +30, +45 statt dreier Schilder übereinander)
    function schweb(x, y, z, text, farbe = '#ffffff', gross = 1, sammel) {
      const alt = sammel && sammler[sammel]; if (alt?.e.isConnected) { alt.n += +text; alt.e.textContent = '+' + alt.n; alt.e.style.animation = 'none'; alt.e.offsetWidth; alt.e.style.animation = ''; clearTimeout(alt.t); alt.t = setTimeout(() => alt.e.remove(), 900); return; }
      pv.set(x, y, z).project(K); if (pv.z > 1 || document.querySelectorAll('.schweb').length > 14) return; const e = document.createElement('div'); e.className = 'schweb'; e.textContent = text; e.style.cssText = `left:${klemm((pv.x + 1) * 50 + (Math.random() - .5) * 7, 14, 86)}%;top:${(1 - pv.y) * 50 + (Math.random() - .5) * 5}%;color:${farbe};--g:${gross}`; document.body.append(e); const t = setTimeout(() => e.remove(), 900); if (sammel) sammler[sammel] = { e, t, n: +text };
    }

    /* Kamera */
    const kort = new T.Vector3(0, 6, 12), kblick = new T.Vector3(); let beben = 0, erst = true;
    function kamera(dt, ort, blick, tempo = 5) { const k = erst || dt === 0 ? 1 : sanft(tempo, dt); erst = false; kort.x += (ort[0] - kort.x) * k; kort.y += (ort[1] - kort.y) * k; kort.z += (ort[2] - kort.z) * k; kblick.x += (blick[0] - kblick.x) * k; kblick.y += (blick[1] - kblick.y) * k; kblick.z += (blick[2] - kblick.z) * k; }

    /* Kamerastand, bei dem alle Eckpunkte genau in den freien Teil des Bildschirms passen. Ränder in Pixeln, dreh 0 = Blick nach hinten, π/2 = Kamera rechts vom Feld */
    function rahmen(ecken, { neigung = 1, dreh = 0, oben = 0, unten = 0, links = 0, rechts = 0 } = {}) {
      const w = innerWidth || 1, h = innerHeight || 1, P = new T.PerspectiveCamera(K.fov, w / h, .1, 900), v = new T.Vector3(), sd = Math.sin(dreh), cd = Math.cos(dreh), sn = Math.sin(neigung), cn = Math.cos(neigung), f = 2 * Math.tan(K.fov * Math.PI / 360) / h; let d = 30, x = 0, z = 0; const ort = () => [x + sd * cn * d, sn * d, z + cd * cn * d];
      for (let k = 0; k < 40; k++) { P.position.set(...ort()); P.lookAt(x, 0, z); P.updateMatrixWorld(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const e of ecken) { v.set(...e).project(P); const a = (v.x + 1) / 2 * w, b = (1 - v.y) / 2 * h; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); } const a = ((x0 + x1) - (links + w - rechts)) / 2 * f * d, b = ((y0 + y1) - (oben + h - unten)) / 2 * f * d / sn; x += (cd * a + sd * b) * .8; z += (cd * b - sd * a) * .8; d *= 1 + (Math.max((x1 - x0) / (w - links - rechts), (y1 - y0) / (h - oben - unten)) - 1) * .8; }
      return { ort: ort(), blick: [x, 0, z] };
    }

    /* Größe und Tempo: wird es langsam, sinkt erst die Auflösung, dann gehen die Schatten aus */
    const STUFEN = [[.85, 0], [1, 0], [1.3, 1024], [1.7, 1024], [2, 2048]]; let stufe = 4, fest = false, zeitN = 0, zeitS = 0, vorher = 0, zoom = 1;
    function passt() {
      const w = innerWidth || 1, h = innerHeight || 1; R.setPixelRatio(Math.min(devicePixelRatio || 1, STUFEN[stufe][0])); R.setSize(w, h, false); K.aspect = w / h; linse(); tmat.uniforms.hoehe.value = h * R.getPixelRatio();
    }
    function linse() {
      const f = (o.fov ?? 52) * Math.PI / 180, breit = (o.breit ?? 46) * Math.PI / 180; K.fov = klemm(Math.max(f, 2 * Math.atan(Math.tan(breit / 2) / K.aspect)) * 180 / Math.PI * zoom, 20, 100); K.updateProjectionMatrix();
    }
    function grafik(n) { n = klemm(n, 0, 4); const vor = STUFEN[stufe][1], neuS = STUFEN[n][1]; stufe = n; if (vor !== neuS) { sonne.castShadow = neuS > 0; sonne.shadow.map?.dispose(); sonne.shadow.map = null; if (neuS) sonne.shadow.mapSize.set(neuS, neuS); } passt(); }
    const WAHL = { niedrig: 1, mittel: 3, hoch: 4 };
    function wahl(w) { fest = w in WAHL; grafik(WAHL[w] ?? 4); }
    function messen(dt) {
      if (fest || dt > .25) return; zeitS += dt; if (++zeitN < 100) return; const m = zeitS / zeitN; zeitS = zeitN = 0;
      if (vorher && m > vorher * .92) { grafik(stufe + 1); fest = true; return; } // Runterdrehen hat nichts gebracht: Das Gerät zeigt einfach nicht mehr Bilder
      vorher = 0; if (m > 1 / 40 && stufe > 0) { vorher = m; grafik(stufe - 1); }
    }
    addEventListener('resize', passt); addEventListener('orientationchange', () => setTimeout(passt, 250)); sonne.shadow.mapSize.set(2048, 2048); passt(); folge(0, 0, 0);

    function bild(dt = 0) {
      uhr.value += dt; teilchen(dt); ruecke(); beben = Math.max(0, beben - dt * 2.4); const b = beben * beben * .5, t = uhr.value * 34;
      K.position.set(kort.x + Math.sin(t) * b, kort.y + Math.cos(t * 1.3) * b, kort.z); K.lookAt(kblick.x + Math.sin(t * .9) * b * .5, kblick.y, kblick.z);
      kuppel.position.copy(K.position); fern.position.set(K.position.x, o.fernMit ? K.position.y : 0, K.position.z); fern.rotation.y = uhr.value * .003; R.render(S, K); messen(dt);
    }
    return { R, S, K, hemi, sonne, richtung, kuppel, fern, uhr, folge, stimmung, niederschlag, viele, endlos, netz, gras, funken, konfetti, spur, wasser, schild, schweb, kamera, rahmen, bild, passt, wahl, nebel: S.fog,
      wackeln(k = 1) { beben = Math.min(1.6, Math.max(beben, k)); }, zoom(k) { if (Math.abs(k - zoom) > .002) { zoom = k; linse(); } }, springe() { erst = true; }, get zeit() { return uhr.value; }, get stufe() { return stufe; } };
  }
  /* Gemalte Kacheln als Bild fürs Material: malen(stift, größe), wdh = wie oft nebeneinander. pflaster malt Steine in Grau, die Farbe kommt vom Material */
  const kachel = (malen, wdh = 1, g = 128) => { const c = document.createElement('canvas'); c.width = c.height = g; malen(c.getContext('2d'), g); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(wdh, wdh); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t; };
  const pflaster = (wdh = 8, reihen = 6) => kachel((s, g) => { const r = zufall(5), h = g / reihen; s.fillStyle = '#a8a29c'; s.fillRect(0, 0, g, g); for (let j = 0; j < reihen; j++) for (let i = -1; i < reihen; i++) { const v = 214 + r() * 41 | 0, x = (i + j % 2 / 2) * h, n = i < 0 ? 0 : v; if (i < 0 && !(j % 2)) continue; s.fillStyle = `rgb(${i < 0 ? 235 : n},${i < 0 ? 235 : n},${i < 0 ? 235 : n})`; s.beginPath(); const e = h * .22, a = x + h * .06, b = j * h + h * .06, w = h * .88; s.moveTo(a + e, b); s.arcTo(a + w, b, a + w, b + w, e); s.arcTo(a + w, b + w, a, b + w, e); s.arcTo(a, b + w, a, b, e); s.arcTo(a, b, a + w, b, e); s.fill(); } }, wdh);
  /* Weicher runder Lichtfleck zum Auflegen: Leuchtstoff mit dieser Farbe, addiert sich zum Boden */
  const schein = (farbe = '#ffffff', mitte = .85) => new T.MeshBasicMaterial({ color: farbe, map: kachel((s, g) => { const v = s.createRadialGradient(g / 2, g / 2, 2, g / 2, g / 2, g / 2); v.addColorStop(0, `rgba(255,255,255,${mitte})`); v.addColorStop(.4, `rgba(255,255,255,${mitte * .38})`); v.addColorStop(1, 'rgba(255,255,255,0)'); s.fillStyle = v; s.fillRect(0, 0, g, g); }, 1, 64), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
  return { neu, mat, bau, G, natur, gelaende, zufall, klemm, misch, sanft, lin, uhr, TAU, kachel, pflaster, schein };
})();
