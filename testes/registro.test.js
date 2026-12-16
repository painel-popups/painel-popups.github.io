import test from 'node:test';
import assert from 'node:assert/strict';

const guarda = new Map();
const { CONFIG } = await import('../docs/config.js');
CONFIG.registro = 'https://script.google.com/macros/s/X/exec';
globalThis.sessionStorage = { getItem: (k) => guarda.get(k) ?? null, setItem: (k, v) => guarda.set(k, v) };
globalThis.addEventListener ??= () => {};
const envios = [];
let resposta = 200;
globalThis.fetch = async (url, op) => { envios.push({ url, op, corpo: JSON.parse(op.body) }); if (resposta === 'rede') throw new TypeError('Failed to fetch'); return { ok: resposta < 300, status: resposta, json: async () => ({ ok: true }) }; };
const { registrar, iniciarRegistro, enviarAgora } = await import('../docs/registro.js');
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let token = null;
iniciarRegistro(() => token);

test('sem entrada, guarda na fila; depois de entrar, envia com o acesso', async () => {
  registrar('pagina', { dados: { x: 1 } });
  await enviarAgora(); assert.equal(envios.length, 0);
  assert.equal(JSON.parse(guarda.get('painel_registro_fila')).length, 1, 'sobrevive a recarregar');
  token = 'tk'; await enviarAgora();
  assert.equal(envios.length, 1);
  assert.equal(envios[0].corpo.token, 'tk');
  assert.equal(envios[0].op.headers['content-type'], 'text/plain;charset=utf-8', 'sem consulta prévia de CORS');
  assert.equal(envios[0].op.headers.authorization, undefined);
  assert.deepEqual(envios[0].corpo.eventos.map((e) => e.tipo), ['pagina']);
  assert.equal(JSON.parse(guarda.get('painel_registro_fila')).length, 0);
});

test('backend fora do ar não perde o registro nem quebra', async () => {
  envios.length = 0; resposta = 'rede';
  registrar('tarefa', { ok: false, mensagem: 'x'.repeat(900) });
  await enviarAgora();
  assert.equal(JSON.parse(guarda.get('painel_registro_fila')).length, 1);
  assert.equal(envios[0].corpo.eventos[0].mensagem.length, 500);
  resposta = 200; await enviarAgora();
  assert.equal(JSON.parse(guarda.get('painel_registro_fila')).length, 0);
});

test('acesso que lança erro não quebra', async () => {
  const antes = envios.length;
  token = null;
  registrar('x'); await enviarAgora();
  assert.equal(envios.length, antes);
  token = 'tk'; await enviarAgora(); await esperar(0);
});
