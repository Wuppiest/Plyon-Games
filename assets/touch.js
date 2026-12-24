// Stick und Knöpfe auf dem Bildschirm für Spiele, die nur Tasten kennen. Erscheint, sobald ein Finger
// drückt, und verschwindet bei Maus und Tastatur wieder (assets/speicher.js). Die Knöpfe drücken echte Tasten, am Spiel selbst muss sich nichts ändern.
//   <script src="../../assets/touch.js"></script>
//   const T = Touch({
//     stick: () => laeuft,             // Stick zeigen? Drückt W A S D. true, false oder Funktion
//     analog: true,                    // Stick drückt keine Tasten, das Spiel liest T.x und T.y (-1 bis 1)
//     voll: 'ShiftLeft',               // Taste, solange der Finger bis an den Rand zieht (Rennen)
//     knoepfe: [{ taste: 'KeyE', name: 'Tasche', wann: () => laeuft, gross: true }],
//   });
// taste: KeyboardEvent.code, wird beim Drücken gehalten. Statt taste geht tu: () => {…}. name darf eine Funktion sein.
// wann: Knopf nur zeigen, wenn er etwas bewirkt. Der erste Knopf liegt rechts unten am Daumen.
// T.an ist wahr, sobald die Steuerung sichtbar ist (dazu Klasse touch-an am body), T.neu() zeichnet sofort neu.
window.Touch = o => {
  const T = { an: false, x: 0, y: 0 }, unten = new Set();
  const css = document.createElement('style'), box = document.createElement('div');
  css.textContent = `.touch{position:fixed;inset:0;z-index:40;pointer-events:none;display:none;--r:max(12px,env(safe-area-inset-right));--l:max(12px,env(safe-area-inset-left));--b:max(14px,env(safe-area-inset-bottom))}
.touch-an .touch{display:block}.touch *{box-sizing:border-box;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.touch-stick{position:absolute;left:0;bottom:0;width:176px;height:176px;pointer-events:auto}
.touch-stick i{position:absolute;left:var(--l);bottom:var(--b);width:132px;height:132px;border-radius:50%!important;background:rgba(22,29,55,.55);box-shadow:inset 0 0 0 4px rgba(79,99,163,.8),0 0 0 4px rgba(5,7,15,.7)}
.touch-stick b{position:absolute;left:36px;top:36px;width:60px;height:60px;border-radius:50%!important;background:rgba(243,233,210,.9);box-shadow:inset 0 -6px rgba(163,174,203,.9),0 0 0 4px rgba(5,7,15,.8)}
.touch-knoepfe{position:absolute;right:var(--r);bottom:var(--b);display:flex;flex-flow:row-reverse wrap-reverse;gap:12px;width:min(196px,48vw)}
.touch button{pointer-events:auto;flex:1 0 82px;height:58px;padding:0 6px;margin:0;border:0;font:600 16px/1.05 Pixel,Figtree,monospace;letter-spacing:0;text-shadow:none;color:#f3e9d2;background:rgba(34,45,85,.92);box-shadow:inset 0 4px #4f63a3,inset 0 -4px #161d3a,0 0 0 4px rgba(5,7,15,.85)}
.touch button.gross{flex-basis:100%;height:66px;font-size:19px;color:#2a1c08;background:rgba(232,184,78,.96);box-shadow:inset 0 4px #f7d98a,inset 0 -4px #b7842f,0 0 0 4px rgba(5,7,15,.85)}
.touch button.an{translate:0 2px;filter:brightness(1.25)}.touch [hidden]{display:none!important}`;
  box.className = 'touch';
  box.innerHTML = '<div class="touch-stick" hidden><i><b></b></i></div><div class="touch-knoepfe"></div>';
  const [stick, reihe] = box.children, grund = stick.firstChild, knauf = grund.firstChild;

  const taste = (code, an) => {
    if (unten.has(code) === an) return;
    unten[an ? 'add' : 'delete'](code);
    const key = code === 'Space' ? ' ' : code.replace(/^(Key|Digit)/, '').replace(/^[A-Z]$/, c => c.toLowerCase()).replace(/(Left|Right)$/, (m, _, i, s) => /^Arrow/.test(s) ? m : '');
    document.body.dispatchEvent(new KeyboardEvent(an ? 'keydown' : 'keyup', { key, code, bubbles: true, cancelable: true }));
  };

  // Stick: bis 26 % Ausschlag passiert nichts
  let finger = null;
  const lenk = (x, y, rand = false) => {
    const l = Math.hypot(x, y);
    T.x = l < .26 ? 0 : x; T.y = l < .26 ? 0 : y;
    knauf.style.transform = `translate(${x * 46}px,${y * 46}px)`;
    if (!o.analog) for (const [c, an] of [['KeyA', T.x < -.36], ['KeyD', T.x > .36], ['KeyW', T.y < -.36], ['KeyS', T.y > .36]]) taste(c, an);
    if (o.voll) taste(o.voll, rand);
  };
  const zieh = e => {
    if (e.pointerId !== finger) return;
    const r = grund.getBoundingClientRect(), x = (e.clientX - r.x - r.width / 2) / (r.width * .4), y = (e.clientY - r.y - r.height / 2) / (r.height * .4), weit = Math.hypot(x, y), l = Math.max(1, weit);
    lenk(x / l, y / l, weit > 1.2);
  };
  const los = () => { if (finger === null) return; finger = null; lenk(0, 0); };
  stick.onpointerdown = e => { e.preventDefault(); if (finger !== null) return; finger = e.pointerId; stick.setPointerCapture(finger); zieh(e); };
  stick.onpointermove = zieh;
  stick.onpointerup = stick.onpointercancel = stick.onlostpointercapture = e => { if (e.pointerId === finger) los(); };

  const liste = (o.knoepfe || []).map(k => {
    const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.hidden = true; if (k.gross) b.className = 'gross';
    const auf = () => { if (!b.classList.contains('an')) return; b.classList.remove('an'); if (k.taste) taste(k.taste, false); };
    b.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); b.classList.add('an'); if (k.taste) taste(k.taste, true); else k.tu(); T.neu(); };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = auf;
    reihe.append(b);
    return { k, b, auf };
  });
  box.oncontextmenu = e => e.preventDefault();

  const wert = v => typeof v === 'function' ? v() : v;
  T.neu = () => {
    if (!T.an) return;
    const s = !!wert(o.stick ?? true); if (stick.hidden === s) { stick.hidden = !s; if (!s) los(); }
    for (const { k, b, auf } of liste) {
      const da = !!wert(k.wann ?? true), n = da && wert(k.name);
      if (b.hidden === da) { b.hidden = !da; if (!da) auf(); }
      if (da && b.textContent !== n) b.textContent = n;
    }
  };
  const ende = () => { los(); liste.forEach(l => l.auf()); for (const c of [...unten]) taste(c, false); };
  let da = false;
  const start = () => { if (T.an) return; T.an = true; if (!da) { da = true; document.head.append(css); document.body.append(box); setInterval(T.neu, 100); } document.body.classList.add('touch-an'); T.neu(); dispatchEvent(new Event('resize')); };
  const stopp = () => { if (!T.an) return; ende(); T.an = false; document.body.classList.remove('touch-an'); dispatchEvent(new Event('resize')); };
  addEventListener('blur', ende); document.addEventListener('visibilitychange', () => { if (document.hidden) ende(); });
  if (plyonFinger()) start();
  addEventListener('plyon:finger', e => e.detail ? start() : stopp());
  return T;
};
