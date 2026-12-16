/**
 * Casas (sites) atendidas pelo painel.
 * CONHECIDAS: as que já existiam antes da descoberta. Continuam valendo sem nenhuma marca no GTM.
 * Outras casas entram pela variável NOME_VARIAVEL_CASA publicada no próprio contêiner (tela "Casas").
 */
export const CONHECIDAS = {
  bo: { nome: 'Bingo Online', sigla: 'BO', cor: '#F4501E', dominios: ['bingoonline.club'],
    conta: '6218184124', container: '253859588', gtm: 'GTM-TX8NFTGC', gatilhoLogado: '50', gatilhoPix: '8' },
  pb: { nome: 'PixBingo', sigla: 'PB', cor: '#7C3AED', dominios: ['pixbingobr.club', 'pixbingobr.com', 'pixbingobr.app'],
    conta: '6306191394', container: '226181444', gtm: 'GTM-WPN4ZPJ4', gatilhoLogado: '95', gatilhoPix: '31' },
  so: { nome: 'Show Online', sigla: 'SO', cor: '#1D4ED8', dominios: ['showonline.club', 'showonline.app'],
    conta: '6327384439', container: '237091889', gtm: 'GTM-WSG5X3BP', gatilhoLogado: '209', gatilhoPix: '143' },
  sp: { nome: 'Showpix', sigla: 'SP', cor: '#C026D3', dominios: ['showpix.club'],
    conta: '6218184124', container: '247527538', gtm: 'GTM-W2KPPQZZ', gatilhoLogado: '84', gatilhoPix: '18' },
};

/** Casas em uso agora. Sempre o mesmo objeto: quem importou enxerga a troca. */
export const MARCAS = structuredClone(CONHECIDAS);
export function trocarMarcas(novas) {
  for (const k of Object.keys(MARCAS)) delete MARCAS[k];
  Object.assign(MARCAS, structuredClone(novas));
}

export const NOME_GATILHO_LOGADO = 'Dom Ready - Logado';
export const NOME_GATILHO_PIX = 'QRcode gerado';
export const NOME_VARIAVEL_CASA = 'PAINEL - CASA';
export const PREFIXO_GUARDA = 'GUARDA - Popups';
export const CORES_CASA = ['#F4501E', '#7C3AED', '#1D4ED8', '#C026D3', '#059669', '#DC2626', '#D97706', '#0891B2', '#DB2777', '#4B5563'];

const COR = /^#[0-9a-f]{6}$/i;
const DOMINIO = /^([a-z0-9-]+\.)+[a-z]{2,}$/i;
const limpar = (v, max) => String(v ?? '').replace(/[\u0000-\u001f{}<>]/g, '').trim().slice(0, max);

/** Confere e limpa os dados de uma casa. Devolve { casa, erros }. */
export function validarCasa(b) {
  const casa = {
    nome: limpar(b?.nome, 40),
    sigla: limpar(b?.sigla, 3).toUpperCase(),
    cor: COR.test(b?.cor) ? b.cor.toUpperCase() : '',
    dominios: [...new Set((b?.dominios ?? []).map((d) => limpar(d, 100).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')).filter(Boolean))].slice(0, 10),
    logado: limpar(b?.logado, 100), // nome do acionador "jogador logado"
    pix: limpar(b?.pix, 100), // nome do acionador "PIX gerado"; vazio = casa sem essa opção
  };
  const erros = {};
  if (!casa.nome) erros.nome = 'Dê um nome para a casa.';
  if (!/^[A-Z0-9]{1,3}$/.test(casa.sigla)) erros.sigla = 'Use de 1 a 3 letras ou números.';
  if (!casa.cor) erros.cor = 'Escolha uma cor.';
  if (!casa.dominios.length) erros.dominios = 'Coloque pelo menos um endereço do site, por exemplo casa.com.';
  else if (casa.dominios.some((d) => !DOMINIO.test(d))) erros.dominios = 'Algum endereço não parece válido. Use só o domínio, por exemplo casa.com.';
  if (!casa.logado) erros.logado = 'Escolha o acionador de jogador logado.';
  return { casa, erros };
}

/** A marca que vai dentro do GTM. Sem conta/contêiner: isso o GTM já sabe. */
export const textoMarca = (casa) => JSON.stringify({ v: 1, ...casa });

/** Lê a marca de uma versão do GTM; null se o contêiner não é casa do painel ou a marca estiver estragada. */
export function lerMarca(versao) {
  const v = versao?.variable?.find((x) => x.name === NOME_VARIAVEL_CASA);
  const valor = v?.parameter?.find((p) => p.key === 'value')?.value;
  if (!valor) return null;
  try {
    const { casa, erros } = validarCasa(JSON.parse(valor));
    return Object.keys(erros).length ? null : { ...casa, variableId: v.variableId };
  } catch { return null; }
}
