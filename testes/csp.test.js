import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../docs/config.js';

/** Fontes de uma diretiva da CSP declarada no index.html. */
const fontes = (diretiva) => {
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1];
  assert.ok(csp, 'index.html sem CSP');
  const d = csp.split(';').map((x) => x.trim().split(/\s+/)).find(([nome]) => nome === diretiva);
  assert.ok(d, `CSP sem ${diretiva}`);
  return d.slice(1);
};
/** A fonte libera o endereço? Cobre origem pura, pasta (termina em /) e endereço exato. */
const libera = (fonte, url) => {
  const u = new URL(url);
  if (fonte === u.origin) return true;
  return fonte.endsWith('/') ? url.startsWith(fonte) : url === fonte;
};
const liberado = (diretiva, url) => fontes(diretiva).some((f) => libera(f, url));

test('o painel pode conferir se a imagem está no ar', () => {
  const imagem = `${CONFIG.imagens.site}/2026-01-01-abc.jpg`;
  assert.ok(liberado('connect-src', imagem), `Coloque ${CONFIG.imagens.site}/ em connect-src no docs/index.html`);
});
test('o painel pode enviar imagens pela API do GitHub', () => {
  assert.ok(liberado('connect-src', `https://api.github.com/repos/${CONFIG.imagens.dono}/${CONFIG.imagens.repo}/contents/x.jpg`));
});
test('a prévia mostra a imagem', () => {
  assert.ok(liberado('img-src', `${CONFIG.imagens.site}/x.jpg`) || fontes('img-src').includes('https:'));
});
test('o painel pode mandar os registros', () => {
  if (!CONFIG.registro) return;
  assert.ok(liberado('connect-src', CONFIG.registro), `Coloque ${CONFIG.registro} em connect-src no docs/index.html`);
});
