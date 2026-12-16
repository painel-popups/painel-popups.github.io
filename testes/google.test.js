import test from 'node:test';
import assert from 'node:assert/strict';
import { Google } from '../docs/google.js';

const guarda = (inicial = {}) => { const m = new Map(Object.entries(inicial)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const K = 'painel_acesso_google_v2';

test('recarregar a página mantém a entrada enquanto o acesso vale', () => {
  const g = new Google('x', guarda({ [K]: JSON.stringify({ token: 'tk', validade: Date.now() + 60_000 }) }));
  assert.equal(g.conectado, true);
  assert.equal(g.token, 'tk');
});
test('acesso vencido ou estragado é descartado', () => {
  for (const v of [JSON.stringify({ token: 'tk', validade: Date.now() - 1 }), '{quebrado']) {
    const gu = guarda({ [K]: v }); const g = new Google('x', gu);
    assert.equal(g.conectado, false); assert.equal(gu.m.has(K), false);
    assert.throws(() => g.token, (e) => e.sessao === true);
  }
});
test('sair apaga o acesso guardado', () => {
  const gu = guarda({ [K]: JSON.stringify({ token: 'tk', validade: Date.now() + 60_000 }) });
  const g = new Google('x', gu); g.sair();
  assert.equal(g.conectado, false); assert.equal(gu.m.has(K), false);
});
