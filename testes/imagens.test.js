import test from 'node:test';
import assert from 'node:assert/strict';

const guardado = new Map();
globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) };
const { guardarChave, temChave } = await import('../docs/imagens.js');
const responder = (f) => { guardado.clear(); globalThis.fetch = async (url) => ({ status: f(url) }); };

test('aceita chave que só grava nas imagens', async () => {
  responder((u) => (u.includes('/popup-imagens/') ? 422 : 403));
  await guardarChave('x'); assert.ok(temChave());
});
test('recusa chave que grava em outros repositórios', async () => {
  responder(() => 422);
  await assert.rejects(guardarChave('x'), /abre outros repositórios/); assert.ok(!temChave());
});
test('recusa chave inválida ou só de leitura', async () => {
  for (const s of [401, 403, 404]) { responder(() => s); await assert.rejects(guardarChave('x'), /não serve/); assert.ok(!temChave()); }
});
