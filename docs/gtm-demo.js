import { caminho } from './gtm.js';
import { CONHECIDAS, NOME_GATILHO_LOGADO, NOME_GATILHO_PIX } from './marcas.js';

/** Contêineres que a conta de demonstração enxerga: as casas conhecidas e uma casa nova, ainda sem marca. */
export const CONTEINERES_DEMO = [
  ...Object.values(CONHECIDAS).map((m) => ({ accountId: m.conta, containerId: m.container, publicId: m.gtm, name: m.nome, domainName: m.dominios, usageContext: ['web'], gatilhoLogado: m.gatilhoLogado, gatilhoPix: m.gatilhoPix })),
  { accountId: '7000000001', containerId: '700000101', publicId: 'GTM-DEMO0001', name: 'casanova.bet', domainName: ['casanova.bet'], usageContext: ['web'], gatilhoLogado: '7', gatilhoPix: '' },
  { accountId: '7000000001', containerId: '700000102', publicId: 'GTM-DEMOAPP1', name: 'App da casa', domainName: [], usageContext: ['android'] },
];

const copia = (o) => structuredClone(o);

/** GTM de mentira, em memória. Serve para experimentar o painel e para os testes. */
export class GtmDemo {
  #c = new Map(); #seq = 1000;
  chamadas = [];
  falharEm = null; // nome do método que deve falhar (testes)

  constructor({ atraso = 0 } = {}) { this.atraso = atraso; }

  async #reg(nome) {
    this.chamadas.push(nome);
    if (this.atraso) await new Promise((r) => setTimeout(r, this.atraso));
    if (this.falharEm === nome) throw new Error(`falha simulada em ${nome}`);
  }
  /** Contêineres visíveis; os testes tiram alguns para simular falta de acesso. */
  conteineres = structuredClone(CONTEINERES_DEMO);

  #do(m) {
    const k = caminho(m);
    if (!this.#c.has(k)) {
      const d = CONTEINERES_DEMO.find((c) => c.containerId === String(m.container)) ?? m;
      const trigger = [{ triggerId: d.gatilhoLogado ?? '50', name: NOME_GATILHO_LOGADO }];
      if (d.gatilhoPix !== '') trigger.push({ triggerId: d.gatilhoPix ?? '8', name: NOME_GATILHO_PIX });
      trigger.push({ triggerId: '900', name: 'All Pages' });
      const v = { path: `${k}/versions/1`, containerVersionId: '1', name: 'Inicial',
        tag: [{ tagId: '1', name: 'GUARDA - Popups (deposito + fila)', type: 'html' }], trigger, variable: [] };
      this.#c.set(k, { versoes: [v], noAr: v, rascunhos: new Map(), n: 1 });
    }
    return this.#c.get(k);
  }
  #porCaminho(p) { return this.#c.get(p.split('/').slice(0, 4).join('/')); }
  #rasc(p) { const r = this.#porCaminho(p).rascunhos.get(p); if (!r) throw new Error('rascunho inexistente'); return r; }

  async listarContas() {
    await this.#reg('listarContas');
    return [...new Set(this.conteineres.map((c) => c.accountId))].map((accountId) => ({ accountId, name: `Conta ${accountId}` }));
  }
  async listarConteineres(conta) {
    await this.#reg('listarConteineres');
    return copia(this.conteineres.filter((c) => c.accountId === conta).map(({ gatilhoLogado, gatilhoPix, ...c }) => c));
  }
  async versaoNoAr(m) { await this.#reg('versaoNoAr'); return copia(this.#do(m).noAr); }
  async ultimaVersao(m) { await this.#reg('ultimaVersao'); return copia(this.#do(m).versoes.at(-1)); }
  async listarRascunhos(m) { await this.#reg('listarRascunhos'); return [...this.#do(m).rascunhos.values()].map(({ path, name }) => ({ path, name })); }
  async criarRascunho(m, name) {
    await this.#reg('criarRascunho');
    const c = this.#do(m);
    if (c.rascunhos.size >= 2) throw new Error('limite de rascunhos');
    const r = { path: `${caminho(m)}/workspaces/${++this.#seq}`, name, base: copia(c.versoes.at(-1)) };
    c.rascunhos.set(r.path, r);
    return { path: r.path, name };
  }
  async apagarRascunho(p) { await this.#reg('apagarRascunho'); this.#porCaminho(p).rascunhos.delete(p); }
  async criarTag(p, t) { await this.#reg('criarTag'); const tag = { ...copia(t), tagId: String(++this.#seq) }; this.#rasc(p).base.tag.push(tag); return tag; }
  async atualizarTag(p, id, t) {
    await this.#reg('atualizarTag');
    const l = this.#rasc(p).base.tag; const i = l.findIndex((x) => x.tagId === id);
    if (i < 0) throw new Error('tag inexistente');
    return (l[i] = { ...copia(t), tagId: id });
  }
  async apagarTag(p, id) { await this.#reg('apagarTag'); const r = this.#rasc(p); r.base.tag = r.base.tag.filter((x) => x.tagId !== id); }
  async criarVariavel(p, v) { await this.#reg('criarVariavel'); const b = this.#rasc(p).base; const x = { ...copia(v), variableId: String(++this.#seq) }; (b.variable ??= []).push(x); return x; }
  async atualizarVariavel(p, id, v) {
    await this.#reg('atualizarVariavel');
    const l = this.#rasc(p).base.variable ?? []; const i = l.findIndex((x) => x.variableId === id);
    if (i < 0) throw new Error('variável inexistente');
    return (l[i] = { ...copia(v), variableId: id });
  }
  async apagarVariavel(p, id) { await this.#reg('apagarVariavel'); const b = this.#rasc(p).base; b.variable = (b.variable ?? []).filter((x) => x.variableId !== id); }
  async criarVersao(p, name, notes) {
    await this.#reg('criarVersao');
    const c = this.#porCaminho(p); const r = this.#rasc(p); const id = String(++c.n);
    const v = { ...r.base, path: `${p.split('/').slice(0, 4).join('/')}/versions/${id}`, containerVersionId: id, name, notes };
    c.versoes.push(v); c.rascunhos.delete(p);
    return { containerVersion: copia(v) };
  }
  async publicarVersao(p) {
    await this.#reg('publicarVersao');
    const c = this.#porCaminho(p); c.noAr = c.versoes.find((v) => v.path === p);
    return { containerVersion: copia(c.noAr) };
  }
  async apagarVersao(p) { await this.#reg('apagarVersao'); const c = this.#porCaminho(p); c.versoes = c.versoes.filter((v) => v.path !== p); }
}
