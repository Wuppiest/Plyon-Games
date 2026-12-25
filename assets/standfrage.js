// Zwei Geräte haben im selben Spiel weitergespielt, und die Stände lassen sich nicht zusammenlegen: Vor dem Spiel aussuchen, welcher gilt (staende.js).
import { popIn } from './bewegung.js';
import { el } from './parts.js';

// "gerade eben", "heute um 14:05", "gestern um 9:30", "am 3. Mai"
export function when(t) {
  const d = new Date(t), day = x => new Date(x).setHours(0, 0, 0, 0), days = Math.round((day(Date.now()) - day(t)) / 864e5), clock = d.toLocaleTimeString('de', { hour: 'numeric', minute: '2-digit' });
  return Date.now() - t < 90_000 ? 'gerade eben' : days < 1 ? `heute um ${clock}` : days === 1 ? `gestern um ${clock}` : `am ${d.toLocaleDateString('de', { day: 'numeric', month: 'long' })}`;
}
export function askStand(stage, game, { here, there }) {
  return new Promise(ok => {
    const pick = (value, name, text) => el('button', { type: 'button', className: 'btn', onclick: () => { box.remove(); ok(value); } }, el('strong', { textContent: name }), el('small', { textContent: text }));
    const box = el('div', { className: 'score-note stand-ask', role: 'dialog', ariaLabel: 'Spielstand auswählen' }, el('h2', { textContent: 'Welcher Spielstand soll gelten?' }),
      el('p', { textContent: `Du hast ${game.title} auf zwei Geräten gespielt. Der Stand, den du nicht nimmst, wird überschrieben.` }),
      el('div', {}, pick('here', 'Dieses Gerät', here ? `gespielt ${when(here)}` : 'von diesem Gerät'), pick('there', 'Anderes Gerät', `gesichert ${when(there)}`)));
    stage.append(box); popIn(box); box.querySelector('button').focus({ preventScroll: true });
  });
}
