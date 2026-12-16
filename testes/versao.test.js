import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carimbado } from '../ferramentas/carimbar.mjs';

test('index.html carimbado com a versão atual dos arquivos (rode: npm run carimbar)', () => {
  const { html } = carimbado();
  assert.equal(readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8'), html, 'Rode: npm run carimbar');
});
