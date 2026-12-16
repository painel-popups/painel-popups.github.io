/**
 * Carimba a versão dos arquivos do painel no docs/index.html, para o navegador nunca misturar
 * arquivo novo com arquivo antigo guardado (o GitHub Pages deixa guardar por 10 minutos).
 * A versão é um resumo do conteúdo de todos os arquivos: mudou qualquer um, mudam todos os endereços.
 * Um "import map" troca './x.js' por './x.js?v=VERSAO' sem mexer nos imports do código.
 *
 *   node ferramentas/carimbar.mjs          → atualiza o index.html
 *   node ferramentas/carimbar.mjs --checar → só confere (falha se esqueceram de carimbar)
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));

export function carimbado() {
  const arquivos = readdirSync(DOCS).filter((n) => /\.(js|css)$/.test(n)).sort();
  const resumo = createHash('sha256');
  for (const n of arquivos) resumo.update(n).update('\0').update(readFileSync(DOCS + n)).update('\0');
  const v = resumo.digest('hex').slice(0, 10);
  const mapa = JSON.stringify({ imports: Object.fromEntries(arquivos.filter((n) => n.endsWith('.js')).map((n) => [`./${n}`, `./${n}?v=${v}`])) });
  const hashMapa = `'sha256-${createHash('sha256').update(mapa).digest('base64')}'`;
  let html = readFileSync(DOCS + 'index.html', 'utf8');
  const troca = (re, por) => { if (!re.test(html)) throw new Error(`index.html: não achei ${re}`); html = html.replace(re, por); };
  troca(/<script type="importmap">[^<]*<\/script>\n|(?=<script type="module")/, `<script type="importmap">${mapa}</script>\n`);
  troca(/<script type="module" src="app\.js(\?v=\w+)?"><\/script>/, `<script type="module" src="app.js?v=${v}"></script>`);
  troca(/href="estilo\.css(\?v=\w+)?"/, `href="estilo.css?v=${v}"`);
  troca(/script-src 'self'( 'sha256-[^']+')?/, `script-src 'self' ${hashMapa}`);
  return { v, html };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { v, html } = carimbado();
  const atual = readFileSync(DOCS + 'index.html', 'utf8');
  if (process.argv.includes('--checar')) {
    if (html !== atual) { console.error('docs/index.html está com a versão velha. Rode: npm run carimbar'); process.exit(1); }
    console.log(`ok, versão ${v}`);
  } else { writeFileSync(DOCS + 'index.html', html); console.log(`versão ${v}`); }
}
