import test from 'node:test';
import assert from 'node:assert/strict';
import { Servico } from '../docs/servico.js';
import { GtmDemo } from '../docs/gtm-demo.js';
import { MARCAS } from '../docs/marcas.js';
import { base } from './gerador.test.js';

const novo = () => { const g = new GtmDemo(); return { g, s: new Servico(g) }; };
const dois = { bo: { arte: '', link: '/creditos' }, sp: { arte: 'https://iili.io/b.jpg', link: '/creditos' } };

test('publica, lista junto, edita sem duplicar, pausa, ativa e exclui', async () => {
  const { g, s } = novo();
  const c = base({ sites: dois, pararPix: true });
  await s.publicar('bo', c); await s.publicar('sp', c);
  let { popups } = await s.listar();
  assert.equal(popups.length, 1);
  assert.deepEqual(Object.keys(popups[0].sites).sort(), ['bo', 'sp']);
  assert.equal(popups[0].sites.sp.arte, 'https://iili.io/b.jpg');

  await s.publicar('bo', { ...c, titulo: 'Novo', rev: 2 });
  const v = await g.versaoNoAr(MARCAS.bo);
  assert.equal(v.tag.length, 3, 'guarda + popup + marca de depósito, sem repetir');
  assert.equal((await s.listar()).popups[0].titulo, 'Novo');

  await s.acao('bo', c.id, 'pausar');
  assert.equal((await s.listar()).popups[0].sites.bo.pausado, true);
  await s.acao('bo', c.id, 'ativar');
  assert.equal((await s.listar()).popups[0].sites.bo.pausado, false);
  await s.acao('bo', c.id, 'excluir');
  assert.deepEqual(Object.keys((await s.listar()).popups[0].sites), ['sp']);
  assert.ok((await g.versaoNoAr(MARCAS.bo)).tag.some((t) => t.name.startsWith('GUARDA')), 'não mexe nas outras tags');
});

for (const etapa of ['criarTag', 'criarVersao', 'publicarVersao']) {
  test(`falha em ${etapa} não deixa sobra e a próxima tentativa funciona`, async () => {
    const { g, s } = novo();
    g.falharEm = etapa;
    await assert.rejects(s.publicar('bo', base()));
    g.falharEm = null;
    assert.deepEqual(await g.listarRascunhos(MARCAS.bo), []);
    assert.equal((await g.ultimaVersao(MARCAS.bo)).containerVersionId, '1');
    await s.publicar('bo', base());
    assert.equal((await s.listar()).popups.length, 1);
  });
}

test('não publica por cima de versão que outra pessoa deixou guardada', async () => {
  const { g, s } = novo();
  await g.versaoNoAr(MARCAS.bo);
  const r = await g.criarRascunho(MARCAS.bo, 'de outra pessoa');
  await g.criarVersao(r.path, 'guardada');
  await assert.rejects(s.publicar('bo', base()), /versão mais nova/);
});

test('recupera rascunho esquecido do próprio painel', async () => {
  const { g, s } = novo();
  await g.versaoNoAr(MARCAS.bo);
  await g.criarRascunho(MARCAS.bo, 'de outra pessoa');
  await g.criarRascunho(MARCAS.bo, 'Painel de Popups (automático) 1000');
  await s.publicar('bo', base());
  assert.deepEqual((await g.listarRascunhos(MARCAS.bo)).map((r) => r.name), ['de outra pessoa']);
});

test('publicações simultâneas no mesmo site não se atropelam', async () => {
  const { s } = novo();
  await Promise.all(['aaaaaaaa', 'bbbbbbbb', 'cccccccc'].map((id) => s.publicar('bo', base({ id }))));
  assert.equal((await s.listar()).popups.length, 3);
});

test('um site com problema não derruba a lista', async () => {
  const { g, s } = novo();
  const orig = g.versaoNoAr.bind(g);
  g.versaoNoAr = (m) => (m.container === MARCAS.so.container ? Promise.reject(new Error('x')) : orig(m));
  const r = await s.listar();
  assert.deepEqual(r.falhas.map((f) => f.marca), ['so']);
});

test('não apaga rascunho de outra pessoa que está publicando agora', async () => {
  const { g, s } = novo();
  await g.versaoNoAr(MARCAS.bo);
  for (const n of [1, 2]) await g.criarRascunho(MARCAS.bo, `Painel de Popups (automático) ${Date.now() - n}`);
  await assert.rejects(s.publicar('bo', base()), /rascunho/);
  assert.equal((await g.listarRascunhos(MARCAS.bo)).length, 2);
});

test('se alguém publica no meio do caminho, não desfaz o trabalho dela', async () => {
  const { g, s } = novo();
  await g.versaoNoAr(MARCAS.bo);
  const orig = g.criarTag.bind(g); let uma = true;
  g.criarTag = async (...a) => {
    const t = await orig(...a);
    if (uma) { uma = false; const r = await g.criarRascunho(MARCAS.bo, 'outra'); await g.publicarVersao((await g.criarVersao(r.path, 'outra')).containerVersion.path); }
    return t;
  };
  await assert.rejects(s.publicar('bo', base()), /espere um minuto/);
  assert.equal((await g.versaoNoAr(MARCAS.bo)).name, 'outra');
  assert.deepEqual(await g.listarRascunhos(MARCAS.bo), []);
});

test('conta em que etapa a publicação está', async () => {
  const { s } = novo(); const etapas = [];
  s.aoAndar = (t) => etapas.push(t);
  await s.publicar('bo', base());
  assert.deepEqual(etapas, ['Lendo o que está no ar…', 'Abrindo um rascunho no Tag Manager…', 'Gravando…', 'Criando a versão…', 'Publicando…']);
});

test('publicar tira do GTM os popups que terminaram há mais de 7 dias, e só eles', async () => {
  const { g, s } = novo();
  const velho = base({ id: 'velho001', nome: 'Velho' });
  const recente = base({ id: 'recent01', nome: 'Recente', fim: velho.fim.replace(/T.*/, 'T23:58') });
  await s.publicar('bo', velho); await s.publicar('bo', recente);
  const fimVelho = new Date(`${velho.fim}:00-03:00`).getTime();
  const etapas = []; s.aoAndar = (t) => etapas.push(t);
  let limpos; s.aoLimpar = (n) => { limpos = n; };

  // 6 dias depois do fim: ainda não limpa.
  s.agora = () => fimVelho + 6 * 864e5;
  await s.publicar('bo', base({ id: 'novo0001', nome: 'Novo', fim: '2099-12-31T23:59' }));
  assert.equal((await s.listar()).popups.length, 3);

  // 8 dias depois: sai o velho e o recente (fim no mesmo dia), fica o que acabou de ser publicado.
  s.agora = () => fimVelho + 8 * 864e5;
  await s.publicar('bo', base({ id: 'novo0002', nome: 'Outro' }));
  const ids = (await s.listar()).popups.map((p) => p.id).sort();
  assert.deepEqual(ids, ['novo0001', 'novo0002']);
  assert.equal(limpos.length, 2);
  assert.ok(etapas.includes('Tirando 2 popups encerrados do Tag Manager…'));
  assert.ok((await g.versaoNoAr(MARCAS.bo)).tag.some((t) => t.name.startsWith('GUARDA')), 'não mexe nas outras tags');
});

test('excluir um popup vencido não tenta apagar ele duas vezes', async () => {
  const { s } = novo();
  const velho = base({ id: 'velho002' });
  await s.publicar('bo', velho);
  s.agora = () => new Date(`${velho.fim}:00-03:00`).getTime() + 30 * 864e5;
  await s.acao('bo', 'velho002', 'excluir');
  assert.equal((await s.listar()).popups.length, 0);
});
