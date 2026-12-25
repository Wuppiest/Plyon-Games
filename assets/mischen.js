// Zwei Geräte haben im selben Spiel weitergespielt: Was sich ohne Verlust zusammenlegen lässt (Sterne, Level, Rekorde aus unseren Gerüsten), legt das hier zusammen.
// Pakete siehe staende.js: { l: { name: text }, d: … }. Reine Funktionen, geprüft in tools/mischen.test.mjs.
const json = t => { try { return JSON.parse(t); } catch { return undefined; } }, isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

// Alles Zählbare: das Höhere gewinnt, Listen und Tabellen Feld für Feld
export function most(a, b) {
  if (a === undefined || a === null) return b;
  if (b === undefined || b === null) return a;
  if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
  if (Array.isArray(a) && Array.isArray(b)) return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => most(a[i], b[i]) ?? 0);
  if (isObj(a) && isObj(b)) return Object.fromEntries([...new Set([...Object.keys(b), ...Object.keys(a)])].map(k => [k, most(a[k], b[k])]));
  return a;
}
const fields = (neu, alt, names) => ({ ...alt, ...neu, ...Object.fromEntries(names.filter(k => k in neu || k in alt).map(k => [k, most(neu[k], alt[k])])) });

// Ein Eintrag, den beide haben und der verschieden ist. undefined: geht nicht von alleine
function entry(name, neu, alt) {
  if (/_modus$/.test(name)) return neu;
  const a = json(neu), b = json(alt);
  if (/_best(_\w+)?$/.test(name) && Number.isFinite(a) && Number.isFinite(b)) return String(Math.max(a, b)); // arcade.js
  if (/_reise$/.test(name) && Array.isArray(a) && Array.isArray(b)) return JSON.stringify(most(a, b));
  if (!isObj(a) || !isObj(b)) return undefined;
  if (name === 'stand' && isObj(a.lv) && isObj(b.lv)) { // solo.js
    const r = fields(a, b, ['best', 'lv']); if (Object.keys(r.lv).length) r.best = { ...r.best, gesamt: Object.values(r.lv).reduce((s, x) => s + (x?.p ?? 0), 0) }; return JSON.stringify(r);
  }
  if (name === 'stand' && 'welle' in a && 'welle' in b) return JSON.stringify({ ...fields(a, b, ['best', 'welle']), kennt: [...new Set([...(a.kennt ?? []), ...(b.kennt ?? [])])] }); // kern.js
  if (name === 'pokale') return JSON.stringify(fields(a, b, ['s', 'p'])); // party.js
  if (name === 'save' && a.v === 2 && b.v === 2 && a.serie && b.serie) return JSON.stringify(fields(a, b, ['reise', 'beste', 'siege'])); // tisch.js
  return undefined;
}
// neu und alt: zwei Pakete, neu wurde zuletzt gespielt. null: Das muss der Spieler entscheiden
export function merge(neu, alt) {
  if (neu.d || alt.d) return null;
  const l = { ...alt.l, ...neu.l };
  for (const k of Object.keys(neu.l)) if (k in alt.l && alt.l[k] !== neu.l[k]) { const v = entry(k, neu.l[k], alt.l[k]); if (v === undefined) return null; l[k] = v; }
  return { l };
}

// Das Paket der Seite selbst: Favoriten beider Geräte, die längere Spielzeit. low(id): In dieser Bestenliste ist weniger besser
export function mergePage(neu, alt, low = () => false) {
  const l = { ...alt.l, ...neu.l }, both = (k, f) => { const a = json(neu.l[k] ?? 'null'), b = json(alt.l[k] ?? 'null'); if (a !== null && a !== undefined && b !== null && b !== undefined) l[k] = JSON.stringify(f(a, b)); };
  both('plyon.favs', (a, b) => [...new Set([...a, ...b])]);
  both('plyon.time', (a, b) => most(a, b));
  const time = json(l['plyon.time'] ?? '{}') ?? {};
  both('plyon.recent', (a, b) => [...new Set([...a, ...b])].sort((x, y) => (time[y]?.[1] ?? 0) - (time[x]?.[1] ?? 0)).slice(0, 16));
  both('plyon.options', (a, b) => ({ ...b, ...a }));
  both('plyon.board', (a, b) => a && b); // einmal ausgetragen bleibt ausgetragen
  for (const k of Object.keys(l)) if (k.startsWith('plyon.best')) both(k, (a, b) => {
    const r = { ...b, ...a };
    for (const [id, v] of Object.entries(b)) if (a[id] && (low(id.split('|')[0]) ? v.score < a[id].score : v.score > a[id].score)) r[id] = v;
    return r;
  });
  return { l };
}
