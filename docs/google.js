import { ErroPainel } from './erro.js';

const ESCOPOS = ['readonly', 'edit.containers', 'edit.containerversions', 'delete.containers', 'publish']
  .map((s) => `https://www.googleapis.com/auth/tagmanager.${s}`);

// v2: desde que o painel pede também o e-mail (para os registros); força entrar de novo uma vez.
const GUARDADO = 'painel_acesso_google_v2';

/**
 * Entrada com a conta Google. O acesso dura 1 hora.
 * Fica guardado só nesta aba (sessionStorage): sobrevive a recarregar a página e some ao fechar a aba.
 */
export class Google {
  #cliente; #token = null; #validade = 0; #pronto; #guarda;
  constructor(cliente, guarda = globalThis.sessionStorage) {
    this.#cliente = cliente; this.#guarda = guarda;
    try {
      const g = JSON.parse(this.#guarda?.getItem(GUARDADO) ?? 'null');
      if (g?.token && g.validade > Date.now()) { this.#token = g.token; this.#validade = g.validade; } else this.#guarda?.removeItem(GUARDADO);
    } catch { this.#guarda?.removeItem(GUARDADO); }
  }

  /** Já tem acesso válido (por exemplo, depois de recarregar a página)? */
  get conectado() { return !!this.#token && Date.now() < this.#validade; }

  carregar() {
    return this.#pronto ??= new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.onload = ok;
      s.onerror = () => { this.#pronto = null; no(new ErroPainel('Não deu para carregar a entrada do Google. Confira a internet ou desative o bloqueador de anúncios.')); };
      document.head.append(s);
    });
  }

  /** Precisa ser chamado a partir de um clique, senão o navegador bloqueia a janela do Google. */
  async entrar() {
    await this.carregar();
    return new Promise((ok, no) => {
      google.accounts.oauth2.initTokenClient({
        client_id: this.#cliente, scope: [...ESCOPOS, 'email'].join(' '), prompt: '',
        callback: (r) => {
          if (r.error) return no(new ErroPainel('O Google não liberou a entrada. Tente de novo.'));
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...ESCOPOS)) return no(new ErroPainel('Faltou marcar todas as permissões na janela do Google. Entre de novo e marque todas.'));
          this.#token = r.access_token; this.#validade = Date.now() + (Number(r.expires_in) - 60) * 1000;
          try { this.#guarda?.setItem(GUARDADO, JSON.stringify({ token: this.#token, validade: this.#validade })); } catch { /* sem guarda: só não sobrevive ao recarregar */ }
          ok();
        },
        error_callback: (e) => no(new ErroPainel(e.type === 'popup_failed_to_open' ? 'O navegador bloqueou a janela do Google. Libere as janelas deste site e tente de novo.' : 'A janela do Google foi fechada antes de terminar.')),
      }).requestAccessToken();
    });
  }

  /** Antes de uma publicação longa, renova se faltar menos de 10 minutos. */
  async garantir() { if (Date.now() > this.#validade - 600_000) await this.entrar(); }
  sair() {
    this.#token = null; this.#validade = 0; this.#guarda?.removeItem(GUARDADO);
  }
  get token() {
    if (!this.#token || Date.now() > this.#validade) { this.#guarda?.removeItem(GUARDADO); throw new ErroPainel('Sua entrada venceu. Entre de novo.', { sessao: true }); }
    return this.#token;
  }
}
