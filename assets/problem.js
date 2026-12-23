// "Problem melden" in der Spielleiste: schickt Text, Spiel, Gerät und die letzten Fehlermeldungen des Spiels an den Server.
// Zu sehen ist das nur in der Verwaltung (/admin, "Probleme").
import { call } from './api.js';

function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; }

export function device(ua = navigator.userAgent, touch = navigator.maxTouchPoints > 1) {
  const v = re => ua.match(re)?.[1]?.replace(/_/g, '.') ?? '';
  const system = /iPhone|iPod/.test(ua) ? `iPhone, iOS ${v(/OS ([\d_]+)/)}` : /iPad/.test(ua) || /Macintosh/.test(ua) && touch ? 'iPad' : /Android/.test(ua) ? `Android ${v(/Android ([\d.]+)/)}`
    : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Unbekanntes Gerät';
  const browser = [['Edge', /Edg\w*\/(\d+)/], ['Samsung Internet', /SamsungBrowser\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/([\d.]+)/]].find(b => b[1].test(ua));
  return [system.trim(), browser ? `${browser[0]} ${v(browser[1])}` : ''].filter(Boolean).join(', ');
}
// Wird beim Öffnen gelesen, nicht beim Abschicken: Da verdeckt die Handy-Tastatur schon den halben Bildschirm
function facts(frame, stage, online) {
  let errors = [];
  try { errors = frame.contentWindow.plyonFehler ?? []; } catch { /* Spiel hat auf eine fremde Seite gewechselt */ }
  return [`${device()}${matchMedia('(display-mode: standalone)').matches ? ', vom Home-Bildschirm' : ''}`, `Bild ${stage.clientWidth} x ${stage.clientHeight}, ${matchMedia('(pointer: coarse)').matches ? 'Finger' : 'Maus'}, Stand ${new URL(import.meta.url).searchParams.get('v') ?? 'lokal'}`,
    ...(online ? ['online mit Freunden'] : []), ...errors.map(e => 'Fehler: ' + e)].join('\n').slice(0, 1500);
}

export function askProblem(game, stage, online) {
  const old = stage.querySelector('.problem'), frame = stage.querySelector('iframe');
  if (old) return void old.close();
  stage.querySelector('.score-note')?.remove(); // liegt an derselben Stelle
  const info = facts(frame, stage, online), text = el('textarea', { id: 'problem-text', maxLength: 500, rows: 4, placeholder: 'Zum Beispiel: Nach Level 3 bleibt das Bild stehen' });
  const status = el('p', { className: 'status', role: 'status' }), send = el('button', { className: 'btn small gold', textContent: 'Abschicken' });
  const box = el('form', { className: 'score-note problem' }, el('button', { type: 'button', className: 'note-close', textContent: '×', ariaLabel: 'Schließen', onclick: () => box.close() }),
    el('label', { htmlFor: 'problem-text', textContent: 'Was geht hier nicht?' }), text, el('p', { textContent: 'Mitgeschickt werden Spiel, Gerät, Bildschirmgröße und Fehlermeldungen. Bitte nichts Privates schreiben.' }), el('div', {}, send), status);
  box.close = () => { box.remove(); frame.focus(); };
  box.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); box.close(); } };
  box.onsubmit = async e => {
    e.preventDefault();
    if (!text.value.trim()) return text.focus();
    send.disabled = true; status.textContent = 'Wird abgeschickt …';
    try {
      await call('POST', 'bugs', { id: game.id, text: text.value, info });
      status.textContent = 'Danke, ist angekommen!'; box.replaceChildren(status); setTimeout(() => box.isConnected && box.close(), 2500);
    } catch (x) { status.textContent = x.message; send.disabled = false; }
  };
  stage.append(box); text.focus();
}
