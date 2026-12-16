import { MARCAS, CONHECIDAS, trocarMarcas, lerMarca, validarCasa, textoMarca, NOME_GATILHO_LOGADO, NOME_GATILHO_PIX, NOME_VARIAVEL_CASA, PREFIXO_GUARDA } from './marcas.js';
import { caminho } from './gtm.js';
import { validar, gerarHtml, nomeDaTag, lerTag, instante, HTML_TAG_PIX, NOME_TAG_PIX } from './gerador.js';
import { ErroPainel } from './erro.js';

const RASCUNHO = 'Painel de Popups (automático) ';
const ABANDONADO_MS = 15 * 60_000; // rascunho mais novo pode ser de outra pessoa publicando agora
// Popup que terminou há mais que isso sai do GTM na próxima publicação daquela casa (não enche o contêiner).
export const LIMPAR_APOS_MS = 7 * 24 * 3600_000;
const CACHE_MS = 60_000;
const SO_LEITURA = ['path', 'accountId', 'containerId', 'workspaceId', 'fingerprint', 'tagManagerUrl'];
const NAO_CASA = 'painel_nao_casa'; // contêineres conferidos que não são casa: não precisa reler por 1 dia
const NAO_CASA_MS = 864e5;

const marcaDe = (c) => ({ nome: c.name, conta: c.accountId, container: c.containerId, gtm: c.publicId });
const chaveDe = (c) => String(c.publicId).toLowerCase();
const variavelCasa = (casa) => ({ name: NOME_VARIAVEL_CASA, type: 'c', notes: 'Criada pelo Painel de Popups: marca este site como casa do painel. Não apague.',
  parameter: [{ type: 'template', key: 'value', value: textoMarca(casa) }] });

const tagHtml = (name, html, gatilho) => ({
  name, type: 'html', paused: false, tagFiringOption: 'oncePerEvent', firingTriggerId: [gatilho],
  parameter: [{ type: 'template', key: 'html', value: html }, { type: 'boolean', key: 'supportDocumentWrite', value: 'false' }],
});

export class Servico {
  /** Avisa em que etapa está a alteração (texto para a pessoa). */
  aoAndar = null;
  #gtm; #cache = new Map(); #filas = new Map(); #memoria; #descoberta = null; #conteineres = null;
  /** `memoria`: onde lembrar dos contêineres que não são casa (localStorage no navegador). */
  constructor(gtm, { memoria = globalThis.localStorage } = {}) { this.#gtm = gtm; this.#memoria = memoria; }

  static marca(chave) {
    if (!Object.hasOwn(MARCAS, chave)) throw new ErroPainel('Site desconhecido.');
    return MARCAS[chave];
  }

  async #noAr(marca, novo) {
    const k = caminho(marca); const c = this.#cache.get(k);
    if (!novo && c && Date.now() - c.em < CACHE_MS) return c.versao;
    const versao = await this.#gtm.versaoNoAr(marca);
    this.#cache.set(k, { versao, em: Date.now() });
    return versao;
  }

  #naoCasas() { try { return JSON.parse(this.#memoria?.getItem(NAO_CASA) ?? '{}'); } catch { return {}; } }
  #anotarNaoCasa(id, sim) {
    const l = this.#naoCasas();
    if (sim) l[id] = Date.now(); else delete l[id];
    try { this.#memoria?.setItem(NAO_CASA, JSON.stringify(l)); } catch { /* sem memória: só relê mais vezes */ }
  }

  async #listarConteineres(novo) {
    if (this.#conteineres && !novo) return this.#conteineres;
    const contas = await this.#gtm.listarContas();
    const listas = await Promise.all(contas.map((c) => this.#gtm.listarConteineres(c.accountId)));
    return (this.#conteineres = listas.flat().filter((c) => (c.usageContext ?? ['web']).includes('web')));
  }

  /**
   * Descobre as casas que esta pessoa enxerga no Tag Manager e troca MARCAS por elas.
   * Casas conhecidas valem sem marca; as outras precisam da variável NOME_VARIAVEL_CASA publicada.
   * `completo` relê tudo, inclusive contêineres já conferidos que não eram casa.
   * Se a descoberta falhar, fica com as casas conhecidas: a lista continua funcionando.
   */
  async descobrir({ completo = false } = {}) {
    if (this.#descoberta && !completo) return this.#descoberta;
    let conteineres;
    try { conteineres = await this.#listarConteineres(completo); }
    catch (e) {
      if (e.sessao) throw e;
      console.error('descoberta de casas', e.detalhe ?? e);
      trocarMarcas(CONHECIDAS);
      return { semAcesso: [], outros: [], falhou: true }; // não guarda: tenta de novo na próxima
    }
    const visiveis = new Set(conteineres.map((c) => c.containerId));
    const casas = {}; const semAcesso = []; const outros = [];
    for (const [k, m] of Object.entries(CONHECIDAS)) {
      if (visiveis.has(m.container)) casas[k] = structuredClone(m); else semAcesso.push(m.nome);
    }
    const naoCasas = this.#naoCasas();
    await Promise.all(conteineres.map(async (c) => {
      const conhecida = Object.keys(CONHECIDAS).find((k) => CONHECIDAS[k].container === c.containerId);
      if (!conhecida && !completo && Date.now() - (naoCasas[c.containerId] ?? 0) < NAO_CASA_MS) { outros.push(c); return; }
      let versao;
      try { versao = await this.#noAr(conhecida ? casas[conhecida] : marcaDe(c), completo); }
      catch (e) { if (e.sessao) throw e; if (!conhecida) outros.push(c); return; } // sem versão publicada ou sem acesso de leitura
      const marca = lerMarca(versao);
      if (conhecida) { if (marca) Object.assign(casas[conhecida], marca, { marcada: true }); return; }
      if (!marca) { outros.push(c); this.#anotarNaoCasa(c.containerId, true); return; }
      casas[chaveDe(c)] = { ...marca, conta: c.accountId, container: c.containerId, gtm: c.publicId, marcada: true };
    }));
    trocarMarcas(casas);
    outros.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    return (this.#descoberta = { semAcesso, outros });
  }

  /** O que a casa já tem no Tag Manager, para a tela de adicionar casa. */
  async conferir(conteiner) {
    const versao = await this.#noAr(marcaDe(conteiner), true);
    const gatilhos = (versao.trigger ?? []).map((t) => t.name).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return {
      gatilhos,
      logado: gatilhos.includes(NOME_GATILHO_LOGADO) ? NOME_GATILHO_LOGADO : '',
      pix: gatilhos.includes(NOME_GATILHO_PIX) ? NOME_GATILHO_PIX : '',
      guarda: (versao.tag ?? []).some((t) => t.name?.startsWith(PREFIXO_GUARDA)),
      dominios: conteiner.domainName ?? [],
      marca: lerMarca(versao),
    };
  }

  /** Marca o contêiner como casa do painel (ou atualiza a marca). Publica uma versão só com essa variável. */
  async salvarCasa(conteiner, bruto) {
    const { casa, erros } = validarCasa(bruto);
    if (Object.keys(erros).length) throw new ErroPainel('Confira os campos marcados.', { campos: erros });
    const repetida = Object.values(MARCAS).find((m) => m.container !== conteiner.containerId && m.sigla === casa.sigla);
    if (repetida) throw new ErroPainel(`A sigla ${casa.sigla} já é do ${repetida.nome}.`, { campos: { sigla: `Já é do ${repetida.nome}.` } });
    const marca = marcaDe(conteiner);
    const r = await this.#alterar(marca, `Painel: casa ${casa.nome}`, async (versao, rascunho) => {
      const nomes = (versao.trigger ?? []).map((t) => t.name);
      for (const [campo, nome] of [['logado', casa.logado], ['pix', casa.pix]])
        if (nome && !nomes.includes(nome)) throw new ErroPainel(`O acionador "${nome}" não existe mais no Tag Manager.`, { campos: { [campo]: 'Esse acionador não existe mais. Escolha outro.' } });
      const atual = versao.variable?.find((v) => v.name === NOME_VARIAVEL_CASA);
      if (atual) await this.#gtm.atualizarVariavel(rascunho, atual.variableId, variavelCasa(casa));
      else await this.#gtm.criarVariavel(rascunho, variavelCasa(casa));
    });
    this.#anotarNaoCasa(conteiner.containerId, false);
    this.#descoberta = null;
    return r;
  }

  /** Tira a marca: a casa some do painel. Popups já publicados nela seguem até a data de fim. */
  async removerCasa(chave) {
    const marca = Servico.marca(chave);
    if (!marca.marcada) throw new ErroPainel('Esta casa vem do próprio painel e não pode ser removida por aqui.');
    const r = await this.#alterar(marca, `Painel: removeu a casa ${marca.nome}`, async (versao, rascunho) => {
      const atual = versao.variable?.find((v) => v.name === NOME_VARIAVEL_CASA);
      if (!atual) return false;
      await this.#gtm.apagarVariavel(rascunho, atual.variableId);
    });
    this.#descoberta = null;
    return r;
  }

  /** Junta as tags de todas as casas em uma lista de popups. Casa com problema não derruba a lista. */
  async listar({ novo = false } = {}) {
    let semAcesso = [];
    try { ({ semAcesso } = await this.descobrir()); }
    catch (e) { return { popups: [], falhas: [{ marca: null, mensagem: e.message, sessao: e.sessao }], semAcesso }; }
    const popups = new Map(); const falhas = [];
    await Promise.all(Object.keys(MARCAS).map(async (chave) => {
      let versao;
      try { versao = await this.#noAr(MARCAS[chave], novo); }
      catch (e) { falhas.push({ marca: chave, mensagem: e instanceof ErroPainel ? e.message : 'Não deu para consultar este site.', sessao: e.sessao }); console.error(chave, e.detalhe ?? e); return; }
      for (const tag of versao.tag ?? []) {
        const p = lerTag(tag);
        if (!p) continue;
        const { arte, link, pausado, ...comum } = p;
        const atual = popups.get(p.id);
        // Se uma publicação parou no meio, os sites divergem: vale a revisão mais nova.
        if (!atual || comum.rev > atual.rev) popups.set(p.id, { ...comum, sites: atual?.sites ?? {} });
        popups.get(p.id).sites[chave] = { arte, link, pausado };
      }
    }));
    return { popups: [...popups.values()].sort((a, b) => b.inicio.localeCompare(a.inicio)), falhas, semAcesso };
  }

  /** Relógio (os testes trocam). */
  agora = () => Date.now();

  /** Apaga, no mesmo rascunho, os popups que terminaram há mais de LIMPAR_APOS_MS. Não mexe em `exceto`. */
  async #limparVencidos(versao, rascunho, exceto) {
    const limite = this.agora() - LIMPAR_APOS_MS;
    const vencidas = (versao.tag ?? []).filter((t) => {
      const p = lerTag(t);
      return p && p.id !== exceto && instante(p.fim) < limite;
    });
    if (!vencidas.length) return;
    this.aoAndar?.(vencidas.length === 1 ? 'Tirando 1 popup encerrado do Tag Manager…' : `Tirando ${vencidas.length} popups encerrados do Tag Manager…`);
    for (const t of vencidas) await this.#gtm.apagarTag(rascunho, t.tagId);
    this.aoLimpar?.(vencidas.map((t) => t.name));
  }

  publicar(chave, bruto) {
    const marca = Servico.marca(chave);
    const { campanha, erros } = validar(bruto);
    if (Object.keys(erros).length) throw new ErroPainel('Confira os campos marcados.', { campos: erros });
    if (!campanha.sites[chave]) throw new ErroPainel('Este popup não foi marcado para esse site.');
    return this.#alterar(marca, `Painel: ${campanha.nome}`, async (versao, rascunho) => {
      const gatilho = (nome, id) => {
        const g = versao.trigger?.find((t) => t.name === nome) ?? versao.trigger?.find((t) => t.triggerId === id);
        if (!g) throw new ErroPainel(`O acionador "${nome}" não existe no Tag Manager do ${marca.nome}. Confira a casa na tela Casas.`);
        return g.triggerId;
      };
      const tag = tagHtml(nomeDaTag(campanha), gerarHtml(campanha, chave), gatilho(marca.logado || NOME_GATILHO_LOGADO, marca.gatilhoLogado));
      const atual = versao.tag?.find((t) => lerTag(t)?.id === campanha.id);
      if (atual) await this.#gtm.atualizarTag(rascunho, atual.tagId, tag);
      else await this.#gtm.criarTag(rascunho, tag);

      if (campanha.pararPix && marca.marcada && !marca.pix && !marca.gatilhoPix)
        throw new ErroPainel(`O ${marca.nome} não tem o acionador de PIX gerado. Desmarque "Parar de mostrar para quem já gerou um PIX".`);
      if (campanha.pararPix) {
        const pix = versao.tag?.find((t) => t.name === NOME_TAG_PIX);
        const nova = tagHtml(NOME_TAG_PIX, HTML_TAG_PIX, gatilho(marca.pix || NOME_GATILHO_PIX, marca.gatilhoPix));
        if (!pix) await this.#gtm.criarTag(rascunho, nova);
        else if (pix.paused) await this.#gtm.atualizarTag(rascunho, pix.tagId, nova);
      }
      await this.#limparVencidos(versao, rascunho, campanha.id);
    });
  }

  acao(chave, id, acao) {
    const marca = Servico.marca(chave);
    const verbo = { pausar: 'pausou', ativar: 'ativou', excluir: 'excluiu' }[acao];
    if (!verbo) throw new ErroPainel('Ação desconhecida.');
    return this.#alterar(marca, `Painel: ${verbo} popup ${String(id).slice(0, 8)}`, async (versao, rascunho) => {
      const tag = versao.tag?.find((t) => lerTag(t)?.id === id);
      if (!tag) return acao === 'excluir' ? false : Promise.reject(new ErroPainel('Este popup não está mais neste site. Atualize a lista.'));
      if (acao === 'excluir') await this.#gtm.apagarTag(rascunho, tag.tagId);
      else {
        if ((tag.paused === true) === (acao === 'pausar')) return false;
        const limpa = Object.fromEntries(Object.entries(tag).filter(([k]) => !SO_LEITURA.includes(k)));
        await this.#gtm.atualizarTag(rascunho, tag.tagId, { ...limpa, paused: acao === 'pausar' });
      }
      await this.#limparVencidos(versao, rascunho, id);
    });
  }

  /** Uma alteração por vez em cada contêiner. */
  #alterar(marca, nome, editar) {
    const k = caminho(marca);
    const vez = (this.#filas.get(k) ?? Promise.resolve()).then(() => this.#executar(marca, nome, editar));
    this.#filas.set(k, vez.catch(() => {}));
    return vez;
  }

  async #executar(marca, nome, editar) {
    const gtm = this.#gtm; const chave = caminho(marca);
    this.aoAndar?.('Lendo o que está no ar…');
    const versao = await this.#noAr(marca, true);
    await this.#conferirUltima(marca, versao);

    let rascunho; let criada;
    try {
      this.aoAndar?.('Abrindo um rascunho no Tag Manager…');
      rascunho = (await this.#abrirRascunho(marca)).path;
      this.aoAndar?.('Gravando…');
      if (await editar(versao, rascunho) === false) { await gtm.apagarRascunho(rascunho); return { versao: versao.containerVersionId }; }
      // Outra pessoa pode ter publicado enquanto isso: publicar agora desfaria o que ela fez.
      await this.#conferirUltima(marca, versao);
      this.aoAndar?.('Criando a versão…');
      const r = await gtm.criarVersao(rascunho, nome.slice(0, 120), 'Feito no Painel de Popups');
      criada = r.containerVersion?.path;
      if (r.compilerError || !criada) throw new ErroPainel('O Tag Manager encontrou um erro no conteúdo e nada foi publicado.');
      rascunho = null; // create_version já apaga o rascunho
      this.aoAndar?.('Publicando…');
      await gtm.publicarVersao(criada);
      this.#cache.delete(chave);
      return { versao: r.containerVersion.containerVersionId };
    } catch (e) {
      this.#cache.delete(chave);
      // Não deixa sobra: um rascunho ocupa vaga e uma versão solta travaria a próxima publicação.
      if (criada) await this.#desfazerVersao(marca, criada);
      if (rascunho) await gtm.apagarRascunho(rascunho).catch((x) => console.error('rascunho ficou no GTM:', x.detalhe ?? x));
      throw e;
    }
  }

  async #conferirUltima(marca, versao) {
    const ultima = await this.#gtm.ultimaVersao(marca);
    if (ultima.containerVersionId !== versao.containerVersionId)
      throw new ErroPainel(`Há uma versão mais nova (${ultima.containerVersionId}) no Tag Manager do ${marca.nome}. Se outra pessoa está publicando, espere um minuto e tente de novo. Se continuar, essa versão ficou sem publicar: publique ou apague lá.`);
  }

  /** Se a publicação falhou por queda de rede, ela pode ter entrado: a versão no ar nunca é apagada. */
  async #desfazerVersao(marca, path) {
    try {
      const noAr = await this.#gtm.versaoNoAr(marca);
      if (noAr.path !== path) await this.#gtm.apagarVersao(path);
    } catch (x) { console.error('versão ficou no GTM:', path, x.detalhe ?? x); }
  }

  async #abrirRascunho(marca) {
    const criar = () => this.#gtm.criarRascunho(marca, RASCUNHO + Date.now());
    try { return await criar(); }
    catch (e) {
      if (e.cota || e.sessao) throw e;
      const velhos = (await this.#gtm.listarRascunhos(marca))
        .filter((r) => r.name.startsWith(RASCUNHO) && Date.now() - Number(r.name.slice(RASCUNHO.length)) > ABANDONADO_MS);
      if (!velhos.length) throw new ErroPainel(`Não deu para abrir um rascunho no Tag Manager do ${marca.nome}. Pode ser falta de permissão ou excesso de espaços de trabalho abertos lá.`, { detalhe: e.detalhe ?? e.message });
      for (const v of velhos) await this.#gtm.apagarRascunho(v.path);
      return criar();
    }
  }
}
