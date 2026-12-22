// Pixel-Icons statt Emojis. Erzeugt von tools/icons/build.py, hier nichts von Hand ändern.
// Im Quelltext der Spiele stehen eigene Zeichen (U+E000 bis U+E3FF), diese Datei bringt die Schrift dazu mit
// und tauscht Emojis, die erst im Browser entstehen (z. B. in Kommentaren), ebenfalls aus.
// Symbole: Material Design Icons, Apache License 2.0.
(() => {
  const FAMILY = '"Plyon Icons"', ICON = /[\uE000-\uE3FF]/;
  const MAP = new Map(__MAP__.split(' ').map(e => [e.slice(0, -1), e.slice(-1)]));
  const EMOJI = /\p{RI}\p{RI}|[0-9#*]\uFE0F?\u20E3|(?![0-9#*©®™])\p{Emoji}(?:\p{EMod}|\uFE0F|\uFE0E)?(?:\u200D\p{Emoji}(?:\p{EMod}|\uFE0F)?)*/gu;
  const swap = s => s.replace(EMOJI, e => { e = e.replace(/[\uFE0E\uFE0F]|\p{EMod}/gu, ''); return MAP.get(e) ?? MAP.get([...e][0]) ?? ''; });
  const plain = s => String(s).replace(/[\uE000-\uE3FF] ?/g, '').trim();

  const bytes = Uint8Array.from(atob('__FONT__'), c => c.charCodeAt(0));
  const face = new FontFace('Plyon Icons', bytes.buffer, { weight: '100 900', unicodeRange: 'U+E000-E3FF' });
  document.fonts.add(face); face.load();

  // Unsere Schrift muss vorne stehen: Schriften wie Inter belegen dieselben Zeichen mit etwas anderem.
  // Dank unicodeRange ändert sie an normalem Text und an der Zeilenhöhe nichts.
  const front = v => v.includes('Plyon Icons') ? v : v.replace(/(\d(?:\.\d*)?(?:px|pt|r?em|%|v\w+)(?:\s*\/\s*[\w.%]+)?\s*)(?=[^\s\d/])/, `$1${FAMILY},`);
  for (const C of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) {
    if (!C) continue;
    const font = Object.getOwnPropertyDescriptor(C.prototype, 'font');
    Object.defineProperty(C.prototype, 'font', { configurable: true, enumerable: true, get: font.get, set(v) { font.set.call(this, front(String(v))); } });
    for (const k of ['fillText', 'strokeText', 'measureText']) {
      const old = C.prototype[k];
      C.prototype[k] = function (s, ...a) { s = String(s); return old.call(this, /[^\x00-\u2000]/.test(s) ? swap(s) : s, ...a); };
    }
  }
  // Fenster des Browsers kennen unsere Schrift nicht
  for (const k of ['alert', 'confirm', 'prompt']) { const old = window[k]; window[k] = (s = '', ...a) => old.call(window, plain(swap(String(s))), ...a); }

  function text(n) {
    const s = n.data; if (!/[^\x00-\u2000]/.test(s)) return;
    const p = n.parentElement; if (!p || /^(SCRIPT|STYLE|TEXTAREA|TITLE)$/.test(p.tagName)) return;
    const t = swap(s); if (t !== s) n.data = t;
    if (!ICON.test(t)) return;
    const f = getComputedStyle(p).fontFamily;
    if (!f.includes('Plyon Icons')) p.style.setProperty('font-family', FAMILY + ',' + f, 'important');
  }
  const ATTR = ['title', 'aria-label', 'placeholder', 'alt'];
  const attrs = e => { for (const a of ATTR) { const v = e.getAttribute(a); if (v && /[^\x00-\u2000]/.test(v)) { const t = plain(swap(v)); if (t !== v.trim()) e.setAttribute(a, t); } } };
  function walk(n) {
    if (n.nodeType === 3) return text(n);
    if (n.nodeType !== 1 && n.nodeType !== 9) return;
    const w = document.createTreeWalker(n, 5); let c = w.currentNode;
    do { if (c.nodeType === 3) text(c); else if (c.nodeType === 1 && c.attributes.length) attrs(c); } while (c = w.nextNode());
  }
  // content:'…' in Stylesheets
  function sheets() {
    for (const s of document.styleSheets) {
      let rules; try { rules = s.cssRules; } catch { continue; }
      if (s.plyonIcons === rules.length) continue; s.plyonIcons = rules.length;
      const go = rs => { for (const r of rs) { if (r.style && ICON.test(r.style.content)) r.style.fontFamily = FAMILY + ',' + (r.style.fontFamily || 'Figtree, sans-serif'); if (r.cssRules) go(r.cssRules); } };
      go(rules);
    }
  }
  new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'characterData') text(m.target);
      else if (m.type === 'attributes') attrs(m.target);
      else for (const n of m.addedNodes) { walk(n); if (n.nodeName === 'STYLE' || n.nodeName === 'LINK') sheets(); }
    }
  }).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
  addEventListener('DOMContentLoaded', sheets); addEventListener('load', sheets);
})();
