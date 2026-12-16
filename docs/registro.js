import { CONFIG } from './config.js';

/**
 * Registro do que cada pessoa faz no painel e do que dá errado, para quem dá suporte ver depois.
 * Vai em lotes para uma planilha Google (Apps Script em CONFIG.registro; código em registros/Codigo.gs),
 * com o acesso Google da pessoa: o script descobre o e-mail pelo próprio Google. Nunca atrapalha o painel: se falhar, só deixa de registrar.
 * A fila fica guardada na aba (sobrevive a recarregar) até ser enviada.
 */
const FILA = 'painel_registro_fila';
const LOTE = 50, MAX_FILA = 300;
const sessao = Math.random().toString(36).slice(2, 10);
// Versão do painel que a pessoa está usando: o carimbo (?v=) que o index.html põe nos arquivos.
const versao = (() => { try { return new URL(import.meta.url).searchParams.get('v') ?? 'local'; } catch { return ''; } })();
const navegador = (() => { try { return navigator.userAgent.slice(0, 200); } catch { return ''; } })();

let fila = (() => { try { return JSON.parse(sessionStorage.getItem(FILA) ?? '[]'); } catch { return []; } })();
let obterToken = () => null; let enviando = false; let espera;

const guardar = () => { try { sessionStorage.setItem(FILA, JSON.stringify(fila)); } catch { /* cheia: segue só na memória */ } };
const texto = (v, max) => (v === undefined || v === null ? undefined : String(v).slice(0, max));

/** tipo: o que aconteceu. campos: casa, popup, ok, mensagem, detalhe, duracao_ms, dados. */
export function registrar(tipo, campos = {}) {
  try {
    if (!CONFIG.registro) return;
    fila.push({ em: new Date().toISOString(), tipo, ...campos, mensagem: texto(campos.mensagem, 500), detalhe: texto(campos.detalhe, 2000) });
    if (fila.length > MAX_FILA) fila.splice(0, fila.length - MAX_FILA);
    guardar();
    clearTimeout(espera);
    espera = setTimeout(enviar, fila.length >= 20 ? 0 : 3000);
  } catch { /* registrar nunca quebra o painel */ }
}

async function enviar(saindo = false) {
  if (!CONFIG.registro || !fila.length || enviando) return;
  let token; try { token = obterToken(); } catch { return; } // sem entrada: espera a pessoa entrar
  if (!token) return;
  const lote = fila.slice(0, LOTE);
  enviando = true;
  try {
    // text/plain e sem cabeçalho próprio: o Apps Script não responde à consulta prévia (CORS) do navegador.
    const r = await fetch(CONFIG.registro, {
      method: 'POST', keepalive: saindo, headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token, sessao, versao, navegador, eventos: lote }),
    });
    const j = await r.json().catch(() => null);
    // Gravou, ou foi recusado por conteúdo/acesso (repetir não adianta): tira da fila.
    if (r.ok && j) { fila.splice(0, lote.length); guardar(); }
  } catch { /* sem rede ou backend fora: tenta de novo depois */ }
  finally { enviando = false; }
  if (fila.length && !saindo) setTimeout(enviar, 1500);
}

/** Liga o envio. `token` devolve o acesso Google atual (ou lança/devolve vazio se não houver). */
export function iniciarRegistro(token) {
  obterToken = token;
  addEventListener('pagehide', () => enviar(true));
  addEventListener('error', (e) => registrar('erro_js', { ok: false, mensagem: e.message, detalhe: `${e.filename}:${e.lineno}:${e.colno}\n${e.error?.stack ?? ''}` }));
  addEventListener('unhandledrejection', (e) => registrar('erro_js', { ok: false, mensagem: String(e.reason?.message ?? e.reason), detalhe: e.reason?.stack }));
  setInterval(enviar, 15_000).unref?.(); // unref: no Node (testes) não segura o processo
}

/** Depois de entrar com o Google: manda o que estava esperando. */
export const enviarAgora = () => enviar();
export const sessaoAtual = sessao;
