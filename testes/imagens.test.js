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

const { enviarImagem, esperarNoAr } = await import('../docs/imagens.js');
const RAPIDO = { pausa: 0 };
/** Envia uma imagem de mentira para o painel passar a conferir aquele endereço. */
const enviada = async () => {
  guardado.set('painel_chave_imagens', 'x');
  globalThis.fetch = async () => ({ ok: true, status: 201 });
  return enviarImagem('data:image/jpeg;base64,AAAA', false);
};

test('espera a imagem sair do 404 e segue', async () => {
  const url = await enviada();
  let n = 0;
  globalThis.fetch = async () => (++n < 3 ? { ok: false, status: 404 } : { ok: true, status: 200 });
  await esperarNoAr(url, RAPIDO);
  assert.equal(n, 3);
});
test('para logo quando o navegador recusa a conferência', async () => {
  const url = await enviada();
  let n = 0;
  globalThis.fetch = async () => { n++; throw new TypeError('Failed to fetch'); };
  const erro = console.error; console.error = () => {};
  try { await assert.rejects(esperarNoAr(url, RAPIDO), /navegador não deixou/); } finally { console.error = erro; }
  assert.equal(n, 3);
});
test('desiste com aviso quando a imagem nunca entra no ar', async () => {
  const url = await enviada();
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  const erro = console.error; console.error = () => {};
  try { await assert.rejects(esperarNoAr(url, { pausa: 0, tentativas: 4 }), /ainda não entrou no ar/); } finally { console.error = erro; }
});
