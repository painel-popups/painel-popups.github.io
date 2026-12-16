import test from 'node:test';
import assert from 'node:assert/strict';
import { Servico } from '../docs/servico.js';
import { GtmDemo, CONTEINERES_DEMO } from '../docs/gtm-demo.js';
import { Gtm } from '../docs/gtm.js';
import { MARCAS, CONHECIDAS, lerMarca, validarCasa, NOME_VARIAVEL_CASA } from '../docs/marcas.js';
import { validar } from '../docs/gerador.js';
import { base } from './gerador.test.js';

const memoria = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const novo = (mem = memoria()) => { const g = new GtmDemo(); return { g, s: new Servico(g, { memoria: mem }), mem }; };
const NOVA = CONTEINERES_DEMO.find((c) => c.publicId === 'GTM-DEMO0001');
const dadosNova = (mais = {}) => ({ nome: 'Casa Nova', sigla: 'cn', cor: '#059669', dominios: ['https://www.CasaNova.bet/'], logado: 'Dom Ready - Logado', pix: '', ...mais });
const contar = (g, nome) => g.chamadas.filter((c) => c === nome).length;

test('descobre as casas conhecidas sem precisar de marca e deixa as outras para adicionar', async () => {
  const { s } = novo();
  const d = await s.descobrir();
  assert.deepEqual(Object.keys(MARCAS).sort(), Object.keys(CONHECIDAS).sort());
  assert.deepEqual(d.semAcesso, []);
  assert.deepEqual(d.outros.map((c) => c.publicId), ['GTM-DEMO0001'], 'contêiner de app não entra');
});

test('casa sem acesso não gera erro vermelho nem gasta chamada', async () => {
  const { g, s } = novo();
  g.conteineres = g.conteineres.filter((c) => !['GTM-WPN4ZPJ4', 'GTM-WSG5X3BP'].includes(c.publicId));
  const r = await s.listar();
  assert.deepEqual(r.semAcesso, ['PixBingo', 'Show Online']);
  assert.deepEqual(r.falhas, []);
  assert.deepEqual(Object.keys(MARCAS).sort(), ['bo', 'sp']);
});

test('adiciona casa nova pelo painel e publica popup nela', async () => {
  const { g, s } = novo();
  await s.descobrir();
  const conf = await s.conferir(NOVA);
  assert.equal(conf.logado, 'Dom Ready - Logado');
  assert.equal(conf.pix, '', 'essa casa não tem acionador de PIX');
  assert.equal(conf.guarda, true);

  await s.salvarCasa(NOVA, dadosNova());
  const v = await g.versaoNoAr({ conta: NOVA.accountId, container: NOVA.containerId });
  assert.equal(v.variable.filter((x) => x.name === NOME_VARIAVEL_CASA).length, 1);

  const d = await s.descobrir();
  assert.deepEqual(d.outros, []);
  const casa = MARCAS['gtm-demo0001'];
  assert.equal(casa.nome, 'Casa Nova'); assert.equal(casa.sigla, 'CN'); assert.deepEqual(casa.dominios, ['casanova.bet']);

  await s.publicar('gtm-demo0001', base({ sites: { 'gtm-demo0001': { arte: '', link: '/creditos' } } }));
  const tag = (await g.versaoNoAr(casa)).tag.find((t) => t.name.startsWith('PAINEL - '));
  assert.deepEqual(tag.firingTriggerId, ['7'], 'usa o acionador escolhido para a casa');
  assert.deepEqual(Object.keys((await s.listar()).popups[0].sites), ['gtm-demo0001']);
});

test('editar a casa troca a marca em vez de duplicar', async () => {
  const { g, s } = novo();
  await s.descobrir();
  await s.salvarCasa(NOVA, dadosNova());
  await s.salvarCasa(NOVA, dadosNova({ nome: 'Casa Nova Bet' }));
  const v = await g.versaoNoAr({ conta: NOVA.accountId, container: NOVA.containerId });
  assert.equal(v.variable.filter((x) => x.name === NOME_VARIAVEL_CASA).length, 1);
  await s.descobrir();
  assert.equal(MARCAS['gtm-demo0001'].nome, 'Casa Nova Bet');
});

test('recusa casa com dados ruins, acionador inexistente ou sigla repetida, sem publicar nada', async () => {
  const { g, s } = novo();
  await s.descobrir();
  await assert.rejects(s.salvarCasa(NOVA, dadosNova({ nome: '', dominios: ['não é domínio'] })), (e) => !!(e.campos.nome && e.campos.dominios));
  await assert.rejects(s.salvarCasa(NOVA, dadosNova({ logado: 'Não existe' })), (e) => !!e.campos.logado);
  await assert.rejects(s.salvarCasa(NOVA, dadosNova({ sigla: 'bo' })), /já é do Bingo Online/);
  assert.equal(contar(g, 'publicarVersao'), 0);
  assert.deepEqual(await g.listarRascunhos({ conta: NOVA.accountId, container: NOVA.containerId }), []);
});

test('casa sem acionador de PIX não aceita "parar para quem gerou PIX"', async () => {
  const { s } = novo();
  await s.descobrir(); await s.salvarCasa(NOVA, dadosNova()); await s.descobrir();
  await assert.rejects(s.publicar('gtm-demo0001', base({ pararPix: true, sites: { 'gtm-demo0001': { arte: '', link: '/creditos' } } })), /PIX/);
});

test('remove casa adicionada; casa conhecida sem marca não é removível', async () => {
  const { s } = novo();
  await s.descobrir(); await s.salvarCasa(NOVA, dadosNova()); await s.descobrir();
  await s.removerCasa('gtm-demo0001');
  const d = await s.descobrir();
  assert.ok(!MARCAS['gtm-demo0001']);
  assert.deepEqual(d.outros.map((c) => c.publicId), ['GTM-DEMO0001']);
  await assert.rejects(s.removerCasa('bo'), /não pode ser removida/);
});

test('lembra quem não é casa por um dia; procurar de novo relê', async () => {
  const mem = memoria();
  let { g, s } = novo(mem);
  await s.descobrir();
  const lidas = contar(g, 'versaoNoAr');
  ({ g, s } = novo(mem));
  await s.descobrir();
  assert.equal(contar(g, 'versaoNoAr'), lidas - 1, 'não relê o contêiner que já sabe que não é casa');
  await s.descobrir({ completo: true });
  assert.equal(contar(g, 'versaoNoAr'), lidas - 1 + lidas);
});

test('se a descoberta falhar, segue com as casas conhecidas', async () => {
  const { g, s } = novo();
  g.listarContas = async () => { throw new Error('fora do ar'); };
  const erro = console.error; console.error = () => {};
  try { const r = await s.listar(); assert.deepEqual(r.falhas, []); } finally { console.error = erro; }
  assert.deepEqual(Object.keys(MARCAS).sort(), Object.keys(CONHECIDAS).sort());
});

test('entrada vencida na descoberta manda entrar de novo', async () => {
  const { g, s } = novo();
  g.listarContas = async () => { throw Object.assign(new Error('x'), { sessao: true }); };
  const r = await s.listar();
  assert.equal(r.falhas[0].sessao, true);
});

test('link de casa nova é recusado em popup de outra casa', async () => {
  const { s } = novo();
  await s.descobrir(); await s.salvarCasa(NOVA, dadosNova()); await s.descobrir();
  const { erros } = validar(base({ sites: { bo: { arte: '', link: 'https://casanova.bet/promo' } } }));
  assert.match(erros['link.bo'], /Casa Nova/);
});

test('marca estragada ou alterada à mão é ignorada', () => {
  const versao = (value) => ({ variable: [{ name: NOME_VARIAVEL_CASA, variableId: '1', parameter: [{ key: 'value', value }] }] });
  assert.equal(lerMarca(versao('{quebrado')), null);
  assert.equal(lerMarca(versao(JSON.stringify({ nome: 'X' }))), null);
  assert.equal(lerMarca({}), null);
  assert.equal(validarCasa(dadosNova({ nome: '<b>{{x}}</b>' })).casa.nome, 'bx/b');
});

test('Gtm chama as rotas de contas, contêineres e variáveis', async (t) => {
  const rotas = [];
  t.mock.method(globalThis, 'fetch', async (url, op) => { rotas.push(`${op.method} ${String(url).split('/v2/')[1]}`); return Response.json({}); });
  const g = new Gtm({ token: 'tk' }); const w = 'accounts/1/containers/2/workspaces/3';
  assert.deepEqual(await g.listarContas(), []);
  assert.deepEqual(await g.listarConteineres('1'), []);
  await g.criarVariavel(w, {}); await g.atualizarVariavel(w, '9', {}); await g.apagarVariavel(w, '9');
  assert.deepEqual(rotas, ['GET accounts', 'GET accounts/1/containers', `POST ${w}/variables`, `PUT ${w}/variables/9`, `DELETE ${w}/variables/9`]);
});
