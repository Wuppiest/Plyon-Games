export const MIN = 60_000, DAY = 1440 * MIN;
export const fail = (status, error) => { throw Object.assign(new Error(error), { status }); };
export async function sha(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
// Jeder Browser hat einen zufälligen Schlüssel, gespeichert wird nur sein Hash
export const userOf = async token => typeof token === 'string' && /^[\w-]{32,64}$/.test(token) ? sha(token) : '';
// Steuerzeichen und unsichtbare Zeichen raus, Leerraum zusammenfassen
export const clean = (v, lines) => {
  if (typeof v !== 'string') return '';
  const s = v.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\p{Cc}\p{Zl}\p{Zp}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu, c => c === '\n' && lines ? c : c === '\n' || c === '\t' ? ' ' : '');
  return s.replace(/\p{M}{4,}/gu, '').replace(/\n{3,}/g, '\n\n').trim();
};
export const LINK = /https?:|www\.|\b[\w-]+\.(com|de|net|org|io|ru|gg|xyz|info|shop|link|me|tv|to)\b/i;
// Kein i, l, o, 0, 1: die verwechselt man beim Abtippen
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE = /^[A-HJKMNP-Z2-9]{6}$/;
export const newCode = () => {
  let s = '';
  while (s.length < 6) for (const b of crypto.getRandomValues(new Uint8Array(12))) if (b < 248 && s.length < 6) s += LETTERS[b % 31];
  return s;
};
