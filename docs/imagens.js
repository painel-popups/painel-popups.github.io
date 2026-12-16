import { CONFIG } from './config.js';
import { ErroPainel, esperar } from './erro.js';

const GUARDADO = 'painel_chave_imagens';
const { dono, repo, site } = CONFIG.imagens;
const API = `https://api.github.com/repos/${dono}/${repo}`;
/** A imagem leva cerca de 1 minuto para entrar no ar; até lá a prévia usa a cópia local. */
const locais = new Map();
export const verImagem = (url) => locais.get(url) ?? url;

export const temChave = () => !!localStorage.getItem(GUARDADO);
export const esquecerChave = () => localStorage.removeItem(GUARDADO);

const chamar = (rota, chave, op = {}) => fetch(`${API}${rota}`, { ...op, headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${chave}` } })
  .catch(() => { throw new ErroPainel('Sem conexão com o GitHub. Confira a internet e tente de novo.'); });

/** Pedido sem conteúdo: o GitHub responde 422 se a chave pode gravar e 403 se não pode. Nunca grava nada. */
const podeGravar = async (r, chave) => {
  const x = await fetch(`https://api.github.com/repos/${dono}/${r}/contents/teste`, { method: 'PUT', body: '{}', headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${chave}` } })
    .catch(() => { throw new ErroPainel('Sem conexão com o GitHub. Confira a internet e tente de novo.'); });
  return x.status === 422;
};

export async function guardarChave(chave) {
  if (!await podeGravar(repo, chave)) throw new ErroPainel('Essa chave não serve. Confira se ela tem acesso de escrita ao repositório das imagens.');
  // Uma chave que abre outros repositórios seria um estrago grande se vazasse deste computador.
  if (await podeGravar(CONFIG.imagens.repoProibido, chave)) throw new ErroPainel(`Essa chave abre outros repositórios. No GitHub, edite a chave e deixe só o repositório ${repo}.`);
  localStorage.setItem(GUARDADO, chave);
}

export async function enviarImagem(dataUrl, demo) {
  const [, tipo, dados] = /^data:image\/(jpeg|gif);base64,(.+)$/.exec(dataUrl) ?? [];
  if (!dados) throw new ErroPainel('Esse arquivo não é uma imagem que dá para usar.');
  const id = `${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 12)}.${tipo === 'gif' ? 'gif' : 'jpg'}`;
  const url = `${demo ? 'https://demonstracao.invalid' : site}/${id}`;
  if (!demo) {
    const r = await chamar(`/contents/${id}`, localStorage.getItem(GUARDADO), { method: 'PUT', body: JSON.stringify({ message: 'Imagem de popup', content: dados }) });
    if (r.status === 401) { esquecerChave(); throw new ErroPainel('A chave das imagens venceu. Cadastre uma nova.'); }
    if (!r.ok) { console.error('GitHub', r.status, await r.text()); throw new ErroPainel('A imagem não foi aceita pelo GitHub. Tente de novo.'); }
  }
  locais.set(url, dataUrl);
  return url;
}

/**
 * Só publica depois que a imagem estiver mesmo no ar para os jogadores.
 * 404 = o GitHub ainda está publicando: espera. Pedido recusado (bloqueio do navegador ou sem internet)
 * não melhora esperando: depois de poucas tentativas, para e diz o que houve.
 */
export async function esperarNoAr(url, { pausa = 5000, tentativas = 40, recusasMax = 3, aoAndar = null } = {}) {
  if (!locais.has(url) || url.startsWith('https://demonstracao.invalid/')) return;
  let recusas = 0, ultimo = null;
  for (let i = 0; i < tentativas; i++) {
    let r = null;
    try { r = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' }); } catch (e) { ultimo = e; }
    if (r?.ok) return;
    aoAndar?.(`Esperando a imagem entrar no ar (${Math.round((i + 1) * pausa / 1000)}s)…`);
    if (r) { recusas = 0; ultimo = r.status; } else if (++recusas >= recusasMax) {
      console.error('Conferência da imagem recusada', url, ultimo);
      throw new ErroPainel(navigator.onLine === false
        ? 'Sem internet. Confira a conexão e tente de novo.'
        : 'O navegador não deixou o painel conferir a imagem. Avise o suporte do painel.', { detalhe: String(ultimo) });
    }
    await esperar(pausa);
  }
  console.error('Imagem não entrou no ar', url, ultimo);
  throw new ErroPainel('A imagem ainda não entrou no ar. Espere um minuto e tente de novo.', { detalhe: String(ultimo) });
}
