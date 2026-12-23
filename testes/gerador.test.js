import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { validar, gerarHtml, gerarJs, lerTag, nomeDaTag, linkDoSorteio, sorteioDoLink, LIMITE_GTM } from '../docs/gerador.js';

export const base = (mais = {}) => ({
  id: 'abcd1234', rev: 1, nome: 'Natal', titulo: 'Oi', corpo: 'Ganhe *R$10*', botao: 'Depositar', cor: 'verde',
  inicio: '2020-01-01T00:00', fim: '2099-12-25T23:59', freq: 'dia',
  sites: { bo: { arte: 'https://iili.io/a.jpg', link: '/creditos' } }, ...mais,
});

test('popup válido passa', () => assert.deepEqual(validar(base()).erros, {}));

test('recusa link do site de outra marca', () => {
  const { erros } = validar(base({ sites: { bo: { arte: '', link: 'https://www.showpix.club/creditos' } } }));
  assert.match(erros['link.bo'], /Showpix/);
});

test('recusa links perigosos e completa https', () => {
  for (const link of ['javascript:alert(1)', '//mal.com', '/\\mal.com', 'http://x.com', ''])
    assert.ok(validar(base({ sites: { bo: { link } } })).erros['link.bo'], link);
  assert.equal(validar(base({ sites: { bo: { link: 'chat.whatsapp.com/abc' } } })).campanha.sites.bo.link, 'https://chat.whatsapp.com/abc');
});

test('recusa datas invertidas ou vencidas', () => {
  assert.ok(validar(base({ fim: '2019-01-01T00:00' })).erros.fim);
  assert.ok(validar(base({ fim: '2021-01-01T00:00' })).erros.fim);
});

test('texto malicioso não escapa do script nem vira variável do GTM, e volta igual', () => {
  const mau = '</script><img src=x onerror=alert(1)> {{Variavel}} */ /*FIM*/ "aspas" \\ fim}}';
  const c = validar(base({ corpo: mau, titulo: mau, rodape: mau })).campanha;
  const html = gerarHtml(c, 'bo');
  assert.equal(html.match(/<\/script/g).length, 1);
  assert.ok(!html.includes('{{'), 'não pode haver {{ em lugar nenhum da tag');
  const lido = lerTag({ name: nomeDaTag(c), parameter: [{ key: 'html', value: html }] });
  assert.equal(lido.corpo, c.corpo);
  assert.equal(lido.titulo, c.titulo);
  assert.equal(lido.nome, 'Natal');
  new vm.Script(gerarJs(c, 'bo'));
});

test('cabe com folga no limite do GTM e não vaza o nome interno', () => {
  const html = gerarHtml(validar(base({ nome: 'Segredo interno', corpo: 'é'.repeat(600) })).campanha, 'bo');
  assert.ok(html.length < LIMITE_GTM / 4, String(html.length));
  assert.ok(!html.includes('Segredo interno'));
});

test('ignora tags que não são do painel', () => {
  assert.equal(lerTag({ name: 'POPUP - SUPORTE', parameter: [{ key: 'html', value: 'x' }] }), null);
});

test('link de sorteio: exige o número, aceita com # e recusa número repetido entre sites', () => {
  assert.equal(linkDoSorteio(' #167721 '), '/modalidade/bingo?go=calendar&sorteio=167721');
  assert.equal(sorteioDoLink(linkDoSorteio('167721')), '167721');
  assert.equal(sorteioDoLink('/creditos'), null);
  const erros = (sites) => validar(base({ sites })).erros;
  assert.deepEqual(erros({ bo: { link: linkDoSorteio('45264') }, sp: { link: linkDoSorteio('62448') } }), {});
  assert.match(erros({ bo: { link: linkDoSorteio('') } })['link.bo'], /número do sorteio/);
  assert.match(erros({ bo: { link: linkDoSorteio('45264') }, sp: { link: linkDoSorteio('45264') } })['link.sp'], /diferente em cada site/);
});

/** Página do bingo de mentira: o calendário do jogo com dois sorteios. */
function paginaDoBingo({ busca, saldo = true }) {
  const cliques = []; const timers = []; const enderecos = [];
  const cartao = (n) => {
    const carrinho = { click: () => cliques.push(n), scrollIntoView() {} };
    const corpo = { querySelector: () => carrinho, parentElement: null };
    return { textContent: `Sorteio #${n}`, parentElement: { querySelector: () => null, parentElement: corpo } };
  };
  const jogo = { document: { querySelectorAll: () => [cartao('1677'), cartao('167721')] },
    performance: { getEntriesByType: () => (saldo ? [{ name: 'https://x/api/wallet/saldo', responseEnd: 9 }] : []) } };
  const ctx = { location: { pathname: '/modalidade/bingo', search: busca, hash: '' }, history: { state: null, replaceState: (a, b, u) => enderecos.push(u) },
    document: { getElementById: () => ({ contentWindow: jogo }), readyState: 'complete' }, setInterval: (f) => timers.push(f), clearInterval: () => { timers.length = 0; },
    setTimeout: () => { ctx.abriuPopup = true; }, localStorage: { getItem: () => null }, sessionStorage: { getItem: () => null } };
  ctx.window = ctx;
  const js = gerarJs(validar(base()).campanha, 'bo');
  const rodar = () => vm.runInNewContext(js, ctx);
  return { ctx, cliques, enderecos, rodar, passar: (n) => { for (let i = 0; i < n; i++) timers[0]?.(); } };
}

test('quem chega pelo link do sorteio vê a janela certa, uma vez só e sem popup por cima', () => {
  const p = paginaDoBingo({ busca: '?go=calendar&sorteio=167721' });
  p.rodar(); p.rodar(); p.passar(5);
  assert.deepEqual(p.cliques, ['167721']);
  assert.deepEqual(p.enderecos, ['/modalidade/bingo?go=calendar']);
  assert.ok(!p.ctx.abriuPopup);
});

test('sorteio fechado ou saldo que não carregou: não clica em nada', () => {
  for (const o of [{ busca: '?go=calendar&sorteio=999' }, { busca: '?go=calendar&sorteio=167721', saldo: false }]) {
    const p = paginaDoBingo(o); p.rodar(); p.passar(70);
    assert.deepEqual(p.cliques, []);
  }
});

test('sem sorteio no endereço o popup abre como sempre', () => {
  const p = paginaDoBingo({ busca: '?go=calendar' }); p.rodar();
  assert.ok(p.ctx.abriuPopup);
});
