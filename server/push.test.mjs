// Verschlüsselung der Benachrichtigungen: das Beispiel aus RFC 8291, Anhang A
import test from 'node:test';
import assert from 'node:assert/strict';
import { b64, bytes, lock } from './src/push.js';

test('Beispiel aus RFC 8291', async () => {
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', xy = bytes(pub), P = { name: 'ECDH', namedCurve: 'P-256' };
  const jwk = { kty: 'EC', crv: 'P-256', x: b64(xy.slice(1, 33)), y: b64(xy.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' };
  const own = { privateKey: await crypto.subtle.importKey('jwk', jwk, P, false, ['deriveBits']), publicKey: await crypto.subtle.importKey('raw', xy, P, true, []) };
  const out = await lock('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', own, bytes('DGv6ra1nlYgDCS1FRnbzlw'));
  assert.equal(b64(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
