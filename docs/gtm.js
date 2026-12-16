import { ErroPainel, esperar } from './erro.js';

const BASE = 'https://tagmanager.googleapis.com/tagmanager/v2';
// Cota do Google: 25 chamadas a cada 100 s. Uma de folga.
const JANELA = 100_000, MAXIMO = 24;

export const caminho = (m) => `accounts/${m.conta}/containers/${m.container}`;

/** Cliente da API oficial do Tag Manager. `acesso.token` é o acesso da pessoa que entrou. */
export class Gtm {
  #acesso; #usos = []; #vez = Promise.resolve();
  /** Avisa quem está olhando quando a cota do Google obriga a esperar (texto para a pessoa). */
  aoEsperar = null;
  /** Cada chamada ao Google, para os registros: { metodo, rota, status, ms, erro }. */
  aoChamar = null;

  constructor(acesso) { this.#acesso = acesso; }

  /** Fila única: espera a cota em vez de estourar. */
  #esperarCota() {
    this.#vez = this.#vez.then(async () => {
      for (;;) {
        this.#usos = this.#usos.filter((t) => Date.now() - t < JANELA);
        if (this.#usos.length < MAXIMO) break;
        const ms = this.#usos[0] + JANELA - Date.now() + 50;
        this.aoEsperar?.(`Esperando a vez no Google (${Math.ceil(ms / 1000)}s)…`);
        await esperar(ms);
      }
      this.#usos.push(Date.now());
    });
    return this.#vez;
  }

  async #chamar(metodo, rota, corpo) {
    for (let tentativa = 1; ; tentativa++) {
      await this.#esperarCota();
      const t0 = Date.now();
      const r = await fetch(`${BASE}/${rota}`, {
        method: metodo, signal: AbortSignal.timeout(60_000),
        headers: { authorization: `Bearer ${this.#acesso.token}`, ...(corpo ? { 'content-type': 'application/json' } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined })
        .catch((e) => { this.aoChamar?.({ metodo, rota, status: 0, ms: Date.now() - t0, erro: e.message }); throw new ErroPainel('O Google Tag Manager não respondeu. Confira a internet e tente de novo.', { detalhe: e.message }); });
      const j = await r.json().catch(() => ({}));
      const msg = r.ok ? '' : j.error?.message ?? `HTTP ${r.status}`;
      this.aoChamar?.({ metodo, rota, status: r.status, ms: Date.now() - t0, erro: msg || undefined });
      if (r.ok) return j;
      const cota = r.status === 429 || (r.status === 403 && /quota|rate limit/i.test(msg));
      if (cota && tentativa < 4) { this.aoEsperar?.('O Google pediu para esperar. Tentando de novo em 20s…'); await esperar(20_000); continue; } // recusado antes de executar: repetir é seguro
      const erro = cota ? new ErroPainel('O Google pediu para esperar. Tente de novo em 2 minutos.', { cota: true })
        : r.status === 401 ? new ErroPainel('Sua entrada venceu. Entre de novo.', { sessao: true })
          : r.status === 403 || r.status === 404
            ? new ErroPainel('Sua conta Google não tem permissão para publicar neste site no Tag Manager. Peça o acesso ao responsável.')
            : new ErroPainel('O Google Tag Manager recusou a operação. Tente de novo.');
      erro.detalhe = `${metodo} ${rota} → ${r.status} ${msg}`;
      throw erro;
    }
  }

  async listarContas() { return (await this.#chamar('GET', 'accounts')).account ?? []; }
  async listarConteineres(conta) { return (await this.#chamar('GET', `accounts/${conta}/containers`)).container ?? []; }
  versaoNoAr(m) { return this.#chamar('GET', `${caminho(m)}/versions:live`); }
  ultimaVersao(m) { return this.#chamar('GET', `${caminho(m)}/version_headers:latest`); }
  async listarRascunhos(m) { return (await this.#chamar('GET', `${caminho(m)}/workspaces`)).workspace ?? []; }
  criarRascunho(m, name) { return this.#chamar('POST', `${caminho(m)}/workspaces`, { name, description: 'Criado pelo Painel de Popups. Some sozinho.' }); }
  apagarRascunho(path) { return this.#chamar('DELETE', path); }
  criarTag(rascunho, tag) { return this.#chamar('POST', `${rascunho}/tags`, tag); }
  atualizarTag(rascunho, id, tag) { return this.#chamar('PUT', `${rascunho}/tags/${id}`, tag); }
  apagarTag(rascunho, id) { return this.#chamar('DELETE', `${rascunho}/tags/${id}`); }
  criarVariavel(rascunho, v) { return this.#chamar('POST', `${rascunho}/variables`, v); }
  atualizarVariavel(rascunho, id, v) { return this.#chamar('PUT', `${rascunho}/variables/${id}`, v); }
  apagarVariavel(rascunho, id) { return this.#chamar('DELETE', `${rascunho}/variables/${id}`); }
  criarVersao(rascunho, name, notes) { return this.#chamar('POST', `${rascunho}:create_version`, { name, notes }); }
  publicarVersao(path) { return this.#chamar('POST', `${path}:publish`); }
  apagarVersao(path) { return this.#chamar('DELETE', path); }
}
