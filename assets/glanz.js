// glanz.js : gibt älteren three-Spielen das Licht von welt.js. Direkt nach three-128.js einbinden, mehr ist nicht nötig.
//   <script src="../../assets/glanz.js" data-kante=".3" data-rau=".85" data-hell="1"></script>
// Farben werden linear gerechnet und als sRGB ausgegeben, MeshLambertMaterial wird glatt beleuchtet und bekommt einen hellen Rand,
// Schatten sind weich. Farben schreibt man weiter ganz normal ('#ff8800'), getHex und getStyle geben sie auch so zurück.
// Glanz.himmel(S, { r, sterne, mond:[x,y,z], mondFarbe }) → { g, setz(oben, horizont, unten, sterne 0..1), folge(kamera) }   Himmel mit weichem Verlauf und Sternen
// Glanz.foto(R, objekt, { von, auf, fov, n }) → Bild als dataURL, zum Beispiel für den Laden
// data-film="aus" schaltet die Filmkurve ab. Eigene ShaderMaterials bekommen ihre Farben linear: am Ende selbst mit LinearTosRGB umrechnen.
(() => {
  const T = THREE, o = document.currentScript?.dataset ?? {}, kante = +(o.kante ?? .3), rau = +(o.rau ?? .85), C = T.Color.prototype, alt = {}; let tief = 0;
  for (const n of ['setHex', 'setStyle', 'setHSL', 'getHex', 'getStyle', 'getHSL']) alt[n] = C[n];
  for (const n of ['setHex', 'setStyle', 'setHSL']) C[n] = function (...a) { tief++; alt[n].apply(this, a); if (!--tief) this.convertSRGBToLinear(); return this; };
  const hilf = new T.Color(); for (const n of ['getHex', 'getStyle', 'getHSL']) C[n] = function (...a) { return alt[n].apply(hilf.copy(this).convertLinearToSRGB(), a); };
  T.ShaderChunk.fog_fragment = T.ShaderChunk.fog_fragment.replace('fogColor, fogFactor', 'LinearTosRGB(vec4(fogColor, 1.)).rgb, fogFactor');
  const neu = (n, tu) => { const A = T[n]; T[n] = class extends A { constructor(...a) { super(...a); tu(this, a[0]); } }; };
  neu('CanvasTexture', t => { t.encoding = T.sRGBEncoding; t.anisotropy = Math.max(4, t.anisotropy); });
  for (const n of ['MeshBasicMaterial', 'SpriteMaterial', 'PointsMaterial', 'LineBasicMaterial']) neu(n, (m, p) => { if (p?.toneMapped === undefined) m.toneMapped = false; });
  T.MeshLambertMaterial = class extends T.MeshStandardMaterial {
    constructor(p = {}) {
      const { reflectivity, ...q } = p; super({ roughness: rau, metalness: 0, ...q });
      this.onBeforeCompile = s => { if (kante) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float r = 1. - clamp(dot(normalize(vViewPosition), normal), 0., 1.); totalEmissiveRadiance += diffuseColor.rgb * pow(r, 2.6) * ${kante.toFixed(3)}; }`); };
      this.customProgramCacheKey = () => 'glanz' + kante;
    }
  };
  const R = T.WebGLRenderer; T.WebGLRenderer = function (p) {
    const r = new R(p), g = r.getContext(), leer = g.clearColor.bind(g), s = v => v < .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
    g.clearColor = (a, b, c, d) => leer(s(a), s(b), s(c), d); r.outputEncoding = T.sRGBEncoding; r.toneMapping = o.film === 'aus' ? T.NoToneMapping : T.ACESFilmicToneMapping; r.toneMappingExposure = +(o.hell ?? 1); return r;
  };

  const himmel = (S, { r = 100, sterne = 0, mond, mondFarbe = '#fff6da' } = {}) => {
    const g = new T.Group(), u = { o: { value: new T.Color('#3f86d8') }, h: { value: new T.Color('#cfe6f5') }, u: { value: new T.Color('#9fb4bd') } }; g.renderOrder = -10; S.add(g);
    const d = new T.Mesh(new T.SphereGeometry(r, 32, 24), new T.ShaderMaterial({ uniforms: u, side: T.BackSide, depthWrite: false, fog: false, vertexShader: 'varying float vY;void main(){vY=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform vec3 o,h,u;varying float vY;void main(){vec3 c=vY>0.?mix(h,o,pow(smoothstep(0.,.75,vY),.8)):mix(h,u,smoothstep(0.,-.5,vY));gl_FragColor=LinearTosRGB(vec4(c,1.));}' })); d.renderOrder = -10; d.frustumCulled = false; g.add(d);
    let st = null; if (sterne) { const p = [], c = []; for (let i = 0; i < sterne; i++) { const a = Math.random() * 6.283, y = Math.random() ** .8 * .97 + .03, q = Math.sqrt(1 - y * y), l = .35 + Math.random() ** 3 * .65; p.push(Math.cos(a) * q * r * .97, y * r * .97, Math.sin(a) * q * r * .97); c.push(l, l, l * 1.05); }
      const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(p, 3)); q.setAttribute('color', new T.Float32BufferAttribute(c, 3)); st = new T.Points(q, new T.PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending })); st.renderOrder = -9; st.frustumCulled = false; g.add(st); }
    let mo = null; if (mond) { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), f = x.createRadialGradient(128, 128, 40, 128, 128, 128); f.addColorStop(0, 'rgba(255,255,255,.4)'); f.addColorStop(.3, 'rgba(255,255,255,.12)'); f.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = f; x.fillRect(0, 0, 256, 256); x.fillStyle = '#fff'; x.beginPath(); x.arc(128, 128, 44, 0, 7); x.fill(); x.fillStyle = 'rgba(120,130,160,.2)'; for (const [a, b, e] of [[112, 116, 10], [142, 136, 13], [120, 150, 7], [146, 106, 6]]) { x.beginPath(); x.arc(a, b, e, 0, 7); x.fill(); }
      mo = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), color: mondFarbe, transparent: true, depthWrite: false, fog: false })); mo.position.set(...mond).setLength(r * .92); mo.scale.setScalar(r * .34); mo.renderOrder = -8; g.add(mo); }
    return { g, sterne: st, mond: mo, setz(o, h, un, s = 0) { u.o.value.set(o); u.h.value.set(h); u.u.value.set(un ?? h); if (st) { st.material.opacity = s; st.visible = s > .01; } }, folge(k) { g.position.copy(k.position); } };
  };
  const foto = (R, obj, { von = [.9, 1.3, 3.2], auf = [0, .5, 0], fov = 24, n = 176, sonne = 1, hell = .75 } = {}) => {
    const S = new T.Scene(), K = new T.PerspectiveCamera(fov, 1, .05, 200), l = new T.DirectionalLight('#fff2dc', sonne), z = new T.WebGLRenderTarget(n, n), p = new Uint8Array(n * n * 4), altC = R.getClearColor(new T.Color()).clone(), a = R.getClearAlpha(), alterZiel = R.getRenderTarget(), eltern = obj.parent; l.position.set(-3, 6, 5); z.texture.encoding = T.sRGBEncoding; S.add(l, new T.HemisphereLight('#ffffff', '#93a2b6', hell), obj); K.position.set(...von); K.lookAt(...auf);
    R.setClearColor(0, 0); R.setRenderTarget(z); R.clear(); R.render(S, K); R.readRenderTargetPixels(z, 0, 0, n, n, p); R.setRenderTarget(alterZiel); R.setClearColor(altC, a); S.remove(obj); if (eltern) eltern.add(obj); z.dispose();
    const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n); for (let y = 0; y < n; y++) im.data.set(p.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4); x.putImageData(im, 0, 0); return c.toDataURL();
  };
  window.Glanz = { himmel, foto };
})();
