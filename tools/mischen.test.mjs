// node --test tools/mischen.test.mjs : Spielstände von zwei Geräten zusammenlegen (assets/mischen.js)
import assert from 'node:assert/strict';
import test from 'node:test';
import { merge, mergePage } from '../assets/mischen.js';

const j = JSON.stringify, l = o => ({ l: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : j(v)])) }), out = (r, k) => JSON.parse(r.l[k]);
test('Gerüste', () => {
  let r = merge(l({ x_reise: [3, 1], x_best: '20', x_best_zeit: '5', x_modus: 'b' }), l({ x_reise: [1, 2, 3], x_best: '100', x_modus: 'a', neu: 'da' }));
  assert.deepEqual([out(r, 'x_reise'), r.l.x_best, r.l.x_best_zeit, r.l.x_modus, r.l.neu], [[3, 2, 3], '100', '5', 'b', 'da']);
  r = merge(l({ stand: { best: { endlos: 5, gesamt: 30 }, lv: { 0: { s: 3, p: 30 } }, helfer: 'a' } }), l({ stand: { best: { endlos: 9, gesamt: 60 }, lv: { 0: { s: 1, p: 10 }, 1: { s: 2, p: 50 } }, helfer: 'b' } }));
  assert.deepEqual(out(r, 'stand'), { best: { endlos: 9, gesamt: 80 }, lv: { 0: { s: 3, p: 30 }, 1: { s: 2, p: 50 } }, helfer: 'a' });
  r = merge(l({ stand: { best: 5, welle: 9, lauf: null, kennt: ['a'] } }), l({ stand: { best: 7, welle: 3, lauf: { w: 3 }, kennt: ['b'] } })); assert.deepEqual(out(r, 'stand'), { best: 7, welle: 9, lauf: null, kennt: ['a', 'b'] });
  r = merge(l({ pokale: { s: { 0: 1 }, p: { 0: 9 } } }), l({ pokale: { s: { 0: 3, 1: 2 }, p: { 0: 4 } } })); assert.deepEqual(out(r, 'pokale'), { s: { 0: 3, 1: 2 }, p: { 0: 9 } });
  r = merge(l({ save: { v: 2, serie: { leicht: 0 }, beste: { leicht: 4 }, siege: {}, reise: { 0: 1 } } }), l({ save: { v: 2, serie: { leicht: 5 }, beste: { leicht: 5 }, siege: { leicht: 5 } } })); assert.deepEqual(out(r, 'save'), { v: 2, serie: { leicht: 0 }, beste: { leicht: 5 }, siege: { leicht: 5 }, reise: { 0: 1 } });
});
test('Eigene Formate entscheidet der Spieler', () => {
  assert.equal(merge(l({ save: { geld: 5 } }), l({ save: { geld: 9 } })), null);
  assert.equal(merge({ l: {}, d: { easy: 1 } }, l({})), null);
  assert.deepEqual(merge(l({ save: { geld: 5 } }), l({ save: { geld: 5 }, mehr: '1' })), l({ save: { geld: 5 }, mehr: '1' }));
});
test('Seite', () => {
  const r = mergePage(l({ 'plyon.favs': ['a', 'b'], 'plyon.recent': ['a'], 'plyon.time': { a: [10, 5], b: [1, 1] }, 'plyon.board': true, 'plyon.best.1': { 'a|x': { score: 5 }, 'z|x': { score: 5 } } }),
    l({ 'plyon.favs': ['c', 'a'], 'plyon.recent': ['c', 'a'], 'plyon.time': { a: [4, 9], c: [7, 20] }, 'plyon.board': false, 'plyon.options': { a: { x: 1 } }, 'plyon.best.1': { 'a|x': { score: 9 }, 'z|x': { score: 9 } } }), id => id === 'z');
  assert.deepEqual([out(r, 'plyon.favs'), out(r, 'plyon.recent'), out(r, 'plyon.time'), out(r, 'plyon.board'), out(r, 'plyon.options'), out(r, 'plyon.best.1')],
    [['a', 'b', 'c'], ['c', 'a'], { a: [10, 9], b: [1, 1], c: [7, 20] }, false, { a: { x: 1 } }, { 'a|x': { score: 9 }, 'z|x': { score: 5 } }]);
});
