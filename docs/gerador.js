/**
 * Transforma o que a pessoa preencheu no código da tag do GTM — e lê de volta.
 * Usado pelo servidor (publicar) e pelo navegador (prévia): a prévia é o popup real.
 * A configuração viaja dentro da própria tag, então o GTM é o único banco de dados.
 */
import { MARCAS } from './marcas.js';

export const FREQUENCIAS = {
  dia: 'Uma vez por dia',
  visita: 'Uma vez por visita',
  uma: 'Uma única vez',
};
export const CORES_BOTAO = { verde: ['#22C55E', '#15803D'], laranja: ['#F97316', '#C2410C'], azul: ['#3B82F6', '#1D4ED8'], roxo: ['#A855F7', '#7E22CE'], vermelho: ['#EF4444', '#B91C1C'] };
export const NOME_TAG_PIX = 'PAINEL - MARCA DEPOSITO';
export const LIMITE_GTM = 102400;

const DATA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
/** Os horários do painel são sempre de Brasília. */
export const instante = (local) => new Date(`${local}:00-03:00`).getTime();

const texto = (v, max) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);

export function normalizarLink(v) {
  const s = String(v ?? '').trim();
  return /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i.test(s) ? `https://${s}` : s;
}

/** Link direto para as cartelas de um sorteio: o jogo abre o calendário (go=calendar) e a tag do popup abre o sorteio. */
const LINK_SORTEIO = '/modalidade/bingo?go=calendar&sorteio=';
export const linkDoSorteio = (numero) => LINK_SORTEIO + String(numero ?? '').replace(/\D/g, '').slice(0, 12);
/** Número do sorteio ('' se ainda não foi escrito); null se o link não é de sorteio. */
export const sorteioDoLink = (link) => (String(link ?? '').startsWith(LINK_SORTEIO) ? link.slice(LINK_SORTEIO.length) : null);

function problemaNoLink(link, marca) {
  if (sorteioDoLink(link) !== null && !/^[1-9]\d*$/.test(sorteioDoLink(link))) return 'Escreva o número do sorteio, por exemplo 167721.';
  if (!link) return 'Escolha para onde o botão leva.';
  if (/\s/.test(link)) return 'O link não pode ter espaços.';
  if (/^\/(?![/\\])/.test(link)) return null; // caminho no próprio site
  let u;
  try { u = new URL(link); } catch { return 'Esse link não parece válido. Copie o endereço completo, começando com https://'; }
  if (u.protocol !== 'https:' || u.username) return 'O link precisa começar com https://';
  for (const [k, m] of Object.entries(MARCAS)) {
    if (k !== marca && m.dominios.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`)))
      return `Esse link é do ${m.nome}, mas o popup vai aparecer no ${MARCAS[marca].nome}.`;
  }
  return null;
}

function problemaNaImagem(arte) {
  if (!arte) return null;
  try { if (new URL(arte).protocol === 'https:') return null; } catch { /* cai no aviso */ }
  return 'A imagem não foi enviada direito. Envie de novo.';
}

/** Devolve { campanha, erros }. `erros` é { campo: mensagem }; vazio = pode publicar. */
export function validar(bruto, { previa = false } = {}) {
  const b = bruto ?? {};
  const erros = {};
  const sites = {};
  for (const k of Object.keys(MARCAS)) {
    const s = b.sites?.[k];
    if (s) sites[k] = { arte: texto(s.arte, 1000), link: normalizarLink(texto(s.link, 1000)) };
  }
  const c = {
    id: String(b.id ?? ''),
    rev: Math.max(1, Math.min(9999, Math.trunc(Number(b.rev)) || 1)),
    nome: texto(b.nome, 60).replace(/[[\]\n]/g, ' ').trim(),
    titulo: texto(b.titulo, 90),
    corpo: texto(b.corpo, 600),
    botao: texto(b.botao, 40),
    cor: Object.hasOwn(CORES_BOTAO, b.cor) ? b.cor : 'verde',
    rodape: texto(b.rodape, 300),
    inicio: String(b.inicio ?? ''),
    fim: String(b.fim ?? ''),
    freq: Object.hasOwn(FREQUENCIAS, b.freq) ? b.freq : 'dia',
    contador: b.contador === true,
    pararPix: b.pararPix === true,
    primeiro: b.primeiro === true,
    sites,
  };
  if (!/^[a-z0-9]{8}$/.test(c.id)) erros.geral = 'Identificador do popup inválido.';
  if (!c.nome) erros.nome = 'Dê um nome para achar este popup depois.';
  if (!Object.keys(sites).length) erros.sites = 'Marque pelo menos um site.';
  if (!c.botao) erros.botao = 'Escreva o que aparece no botão.';
  const dataOk = (d) => DATA.test(d) && Number.isFinite(instante(d));
  if (!dataOk(c.inicio)) erros.inicio = 'Escolha quando começa.';
  if (!dataOk(c.fim)) erros.fim = 'Escolha quando termina.';
  else if (!erros.inicio && instante(c.fim) <= instante(c.inicio)) erros.fim = 'O fim precisa ser depois do começo.';
  else if (!previa && instante(c.fim) <= Date.now()) erros.fim = 'Essa data já passou. O popup não apareceria para ninguém.';
  for (const [k, s] of Object.entries(sites)) {
    const l = problemaNoLink(s.link, k); if (l) erros[`link.${k}`] = l;
    const n = sorteioDoLink(s.link);
    if (n && Object.entries(sites).some(([o, x]) => o !== k && sorteioDoLink(x.link) === n))
      erros[`link.${k}`] = 'O mesmo sorteio tem um número diferente em cada site. Confira o número no calendário deste site.';
    const a = problemaNaImagem(s.arte); if (a) erros[`arte.${k}`] = a;
    if (!s.arte && !c.titulo && !c.corpo) erros[`arte.${k}`] = 'Envie uma imagem ou escreva um título.';
  }
  return { campanha: c, erros };
}

/** JSON seguro dentro de <script> e dentro do GTM, onde {{x}} seria lido como variável. */
const embutir = (o) => JSON.stringify(o)
  .replace(/</g, '\\u003c').replace(/\*\//g, '*\\/')
  .replace(/\{\{/g, '\\u007b\\u007b').replace(/\}\}/g, '\\u007d\\u007d')
  .replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);

/* Roda no site do jogador. ES5 de propósito: o GTM e celulares antigos agradecem.
   Nunca escreva duas chaves de abertura seguidas aqui: o GTM trataria como variável. */
function popup(P) {
  var previa = P.previa === true;
  var INICIO = new Date(P.inicio + ':00-03:00').getTime();
  var FIM = new Date(P.fim + ':00-03:00').getTime();
  var CHAVE = 'pnl_' + P.id + '_' + P.rev;
  var DELAY = previa ? 0 : 800;

  function carimbo() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function jaViu() {
    if (P.freq === 'visita') return sessionStorage.getItem(CHAVE) === '1';
    var v = localStorage.getItem(CHAVE);
    return P.freq === 'uma' ? !!v : v === carimbo();
  }
  function anotarVisto() {
    try {
      if (P.freq === 'visita') sessionStorage.setItem(CHAVE, '1');
      else localStorage.setItem(CHAVE, carimbo());
    } catch (e) {}
  }
  function podeAbrir() {
    var agora = Date.now();
    if (agora < INICIO || agora > FIM) return false;
    // Nunca na tela de depósito, saque ou cadastro.
    if (/^\/(creditos?|deposit(o|ar|os)?|saque|sacar|registrar|register|registro|cadastr(o|ar|e))/i.test(location.pathname)) return false;
    try {
      if (jaViu()) return false;
      if (P.pararPix && Number(localStorage.getItem('pnl_pix') || 0) >= INICIO) return false;
    } catch (e) { return false; }
    return true;
  }

  // Chegou pelo link de um sorteio: abre a escolha de cartelas dele no calendário do jogo.
  // Só abre a janela; quem escolhe a quantidade e confirma é o jogador.
  function abrirSorteio(numero) {
    var tentativas = 0, mostrou = false;
    var relogio = setInterval(function () {
      if (++tentativas > 60) { clearInterval(relogio); return; }
      try {
        var jogo = document.getElementById('iframeGame').contentWindow;
        var ps = jogo.document.querySelectorAll('p'), carrinho = null;
        for (var i = 0; i < ps.length && !carrinho; i++) {
          var fim = /#(\d+)\s*$/.exec(ps[i].textContent);
          if (!fim || fim[1] !== numero) continue;
          for (var pai = ps[i].parentElement; pai && !carrinho; pai = pai.parentElement) carrinho = pai.querySelector('[class*="buy_button"]');
        }
        if (!carrinho) return;
        if (!mostrou) { mostrou = true; carrinho.scrollIntoView({ block: 'center' }); return; }
        // Sem o saldo carregado, a janela do jogo não deixa mudar a quantidade.
        var pedidos = jogo.performance.getEntriesByType('resource'), saldo = false;
        for (var j = 0; j < pedidos.length; j++) if (/wallet\/saldo/.test(pedidos[j].name) && pedidos[j].responseEnd > 0) saldo = true;
        if (!saldo) return;
        clearInterval(relogio);
        carrinho.click();
      } catch (e) {}
    }, 500);
  }

  if (!previa) {
    // Quem veio escolher cartela não leva outro popup por cima.
    if (window.__pnlSorteio) return;
    var pedido = /^\/modalidade\/bingo\/?$/.test(location.pathname) && /[?&]sorteio=(\d+)/.exec(location.search);
    if (pedido) {
      window.__pnlSorteio = pedido[1];
      // Tira o número do endereço para não abrir de novo se a pessoa recarregar. O go=calendar fica: o jogo lê.
      try { history.replaceState(history.state, '', location.pathname + location.search.replace(/([?&])sorteio=\d+&?/, '$1').replace(/[?&]$/, '') + location.hash); } catch (e) {}
      abrirSorteio(pedido[1]);
      return;
    }
    if (!podeAbrir()) return;
    if (window['__' + CHAVE]) return;
    window['__' + CHAVE] = true;
    if (P.primeiro) {
      try { window.__guardaPopups.reservarVez(DELAY + 3000); } catch (e) {}
    }
  }

  function el(tag, classe, txt) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (txt) e.textContent = txt;
    return e;
  }
  // *palavra* vira negrito; quebra de linha vira linha nova. Tudo via textContent.
  function escrever(pai, txt) {
    var linhas = txt.split('\n');
    for (var i = 0; i < linhas.length; i++) {
      if (i) pai.appendChild(document.createElement('br'));
      var partes = linhas[i].split(/\*([^*]+)\*/);
      for (var j = 0; j < partes.length; j++) {
        if (j % 2) pai.appendChild(el('b', '', partes[j]));
        else if (partes[j]) pai.appendChild(document.createTextNode(partes[j]));
      }
    }
  }
  function faltam() {
    var m = Math.max(0, Math.floor((FIM - Date.now()) / 60000));
    var d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), r = m % 60;
    if (d) return d + (d > 1 ? ' dias' : ' dia') + (h ? ' e ' + h + 'h' : '');
    return h ? h + 'h' + (r < 10 ? '0' : '') + r : r + ' min';
  }

  function abrir() {
    if (!previa && !podeAbrir()) return;
    var R = '.pnl-' + P.id;
    var css = el('style');
    css.textContent = [
      R + '{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(4,6,18,.86);font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;animation:pnl-fade .25s ease both}',
      R + ' *{box-sizing:border-box}',
      R + ' .pnl-card{position:relative;width:100%;max-width:520px;max-height:94vh;overflow:auto;background:#0E1017;color:#fff;border-radius:20px;box-shadow:0 24px 60px rgba(0,0,0,.65);outline:none;text-align:center;animation:pnl-in .3s cubic-bezier(.2,.9,.3,1.2) both}',
      R + ' .pnl-arte{display:block;width:100%;height:auto;border-radius:20px 20px 0 0}',
      R + ' .pnl-corpo{padding:16px 18px 18px}',
      R + ' .pnl-sem-arte{padding-top:52px}',
      R + ' .pnl-titulo{margin:0 0 8px;font-size:21px;line-height:1.25;font-weight:800;color:#fff}',
      R + ' .pnl-texto{margin:0 0 14px;font-size:15px;line-height:1.5;color:#D5D9E6;overflow-wrap:anywhere}',
      R + ' .pnl-texto b{color:#fff}',
      R + ' .pnl-cta{display:block;width:100%;background:linear-gradient(180deg,' + P.cor1 + ',' + P.cor2 + ');color:#fff;text-decoration:none;border-radius:14px;padding:16px 12px;font-size:17px;line-height:1.25;font-weight:900;text-transform:uppercase}',
      R + ' .pnl-cta:hover{filter:brightness(1.08)}',
      R + ' .pnl-prazo{margin:10px 0 0;font-size:13px;color:#C9CEDD}',
      R + ' .pnl-depois{width:100%;margin-top:8px;background:none;border:0;cursor:pointer;color:#A3ABC0;font:inherit;font-size:14px;padding:10px;text-decoration:underline}',
      R + ' .pnl-legal{margin:8px 0 0;font-size:11px;line-height:1.45;color:#8A92A8}',
      R + ' .pnl-x{position:absolute;top:10px;right:10px;width:40px;height:40px;padding:0;border:1px solid rgba(255,255,255,.55);border-radius:50%;cursor:pointer;background:rgba(0,0,0,.6);color:#fff;font-size:22px;line-height:1;z-index:2}',
      R + ' a:focus-visible,' + R + ' button:focus-visible{outline:3px solid #fff;outline-offset:2px}',
      '@keyframes pnl-fade{from{opacity:0}to{opacity:1} }',
      '@keyframes pnl-in{from{opacity:0;transform:translateY(22px) scale(.96)}to{opacity:1;transform:none} }',
      '@media (prefers-reduced-motion:reduce){' + R + ',' + R + ' *{animation:none!important} }'
    ].join('');
    document.head.appendChild(css);

    var externo = P.link.charAt(0) !== '/';
    function ligar(a) {
      a.href = P.link;
      if (externo) { a.target = '_blank'; a.rel = 'noopener'; }
      a.addEventListener('click', function (e) {
        if (previa) { e.preventDefault(); return; }
        (window.dataLayer = window.dataLayer || []).push({ event: 'painel_popup_clique', popup: P.id, marca: P.marca });
        if (externo) fechar();
      });
      return a;
    }

    // #vip-ago é o id que o guarda de popups deixa passar na frente da fila.
    var box = el('div', 'pnl-' + P.id);
    box.id = P.primeiro ? 'vip-ago' : 'pnl-' + P.id;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', P.titulo || P.botao);
    var card = el('div', 'pnl-card');
    card.tabIndex = -1;
    var x = el('button', 'pnl-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', 'Fechar');
    card.appendChild(x);
    var corpo = el('div', 'pnl-corpo' + (P.arte ? '' : ' pnl-sem-arte'));
    if (P.arte) {
      var aArte = ligar(el('a')), img = el('img', 'pnl-arte');
      img.alt = P.titulo || P.botao;
      img.onerror = function () { aArte.remove(); corpo.className = 'pnl-corpo pnl-sem-arte'; };
      img.src = P.arte;
      aArte.appendChild(img);
      card.appendChild(aArte);
    }
    if (P.titulo) corpo.appendChild(el('h2', 'pnl-titulo', P.titulo));
    if (P.corpo) { var t = el('p', 'pnl-texto'); escrever(t, P.corpo); corpo.appendChild(t); }
    corpo.appendChild(ligar(el('a', 'pnl-cta', P.botao)));
    var prazo = null;
    if (P.contador) { prazo = el('p', 'pnl-prazo'); corpo.appendChild(prazo); }
    var depois = el('button', 'pnl-depois', 'Agora não');
    depois.type = 'button';
    corpo.appendChild(depois);
    var legal = el('p', 'pnl-legal');
    escrever(legal, (P.rodape ? P.rodape + '\n' : '') + '18+ Jogue com responsabilidade.');
    corpo.appendChild(legal);
    card.appendChild(corpo);
    box.appendChild(card);

    function contar() { if (prazo) prazo.textContent = 'Termina em ' + faltam(); }
    contar();
    var relogio = setInterval(contar, 30000);
    document.body.appendChild(box);

    // Só conta como visto quando aparece de verdade: o guarda pode deixá-lo na fila.
    var vigia = null;
    function conferir() {
      if (getComputedStyle(box).display === 'none') return;
      clearInterval(vigia);
      anotarVisto();
      card.focus();
    }
    if (!previa) { vigia = setInterval(conferir, 400); setTimeout(conferir, 50); }

    function fechar() {
      if (previa) return;
      clearInterval(vigia); clearInterval(relogio);
      box.remove(); css.remove();
      document.removeEventListener('keydown', tecla);
    }
    function tecla(e) { if (e.key === 'Escape') fechar(); }
    x.onclick = fechar;
    depois.onclick = fechar;
    box.addEventListener('click', function (e) { if (e.target === box) fechar(); });
    document.addEventListener('keydown', tecla);
  }

  if (previa) { abrir(); return; }
  function iniciar() { setTimeout(abrir, DELAY); }
  if (document.readyState === 'complete') iniciar();
  else window.addEventListener('load', iniciar);
}

function config(c, marca) {
  const s = c.sites[marca];
  const [cor1, cor2] = CORES_BOTAO[c.cor];
  // O nome interno fica só no nome da tag: o conteúdo da tag é público.
  return { id: c.id, rev: c.rev, marca, arte: s.arte, link: s.link, titulo: c.titulo, corpo: c.corpo, botao: c.botao,
    cor: c.cor, cor1, cor2, rodape: c.rodape, inicio: c.inicio, fim: c.fim, freq: c.freq,
    contador: c.contador, pararPix: c.pararPix, primeiro: c.primeiro };
}

export const gerarJs = (c, marca, extra = {}) =>
  `(${popup.toString()})(/*PAINEL*/${embutir({ ...config(c, marca), ...extra })}/*FIM*/);`;

export const nomeDaTag = (c) => `PAINEL - ${c.nome} [${c.id}]`;

export const gerarHtml = (c, marca) =>
  `<!-- Criado pelo Painel de Popups. Edite pelo painel, nao aqui. -->\n<script>\n${gerarJs(c, marca)}\n</script>`;

export const HTML_TAG_PIX = `<!-- Criado pelo Painel de Popups. Anota que o jogador gerou um PIX de deposito. -->
<script>
try { localStorage.setItem('pnl_pix', String(Date.now())); } catch (e) {}
</script>`;

/** Lê uma tag do GTM; devolve null se não foi criada pelo painel. */
export function lerTag(tag) {
  const nome = /^PAINEL - (.*) \[([a-z0-9]{8})\]$/.exec(tag?.name ?? '');
  const html = tag?.parameter?.find((p) => p.key === 'html')?.value ?? '';
  const cfg = /\/\*PAINEL\*\/([\s\S]*?)\/\*FIM\*\//.exec(html);
  if (!nome || !cfg) return null;
  try {
    const { marca, arte, link, cor1, cor2, ...resto } = JSON.parse(cfg[1]);
    if (resto.id !== nome[2]) return null;
    return { ...resto, nome: nome[1], arte, link, pausado: tag.paused === true };
  } catch { return null; }
}
