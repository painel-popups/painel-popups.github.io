/**
 * Registros do Painel de Popups → esta planilha.
 * Recebe lotes de eventos do painel (painel-popups.github.io) e grava uma linha por evento na aba "registros".
 * Quem fez vem do PRÓPRIO Google (tokeninfo do acesso da pessoa), nunca do que o navegador manda.
 *
 * Implantar: Implantar → Nova implantação → App da Web → Executar como: Eu → Quem pode acessar: Qualquer pessoa.
 * Copie a URL (termina em /exec) para `registro` em docs/config.js do painel.
 */

const CLIENTE_PAINEL = '369765622595-oa1tpigj5pghadbpcohvpbljo9713qh5.apps.googleusercontent.com';
const ABA = 'registros';
const COLUNAS = ['em', 'email', 'tipo', 'casa', 'popup', 'ok', 'mensagem', 'detalhe', 'duracao_ms', 'dados', 'sessao', 'versao', 'recebido_em'];
const MAX_EVENTOS = 50;
const RETENCAO_DIAS = 90;
const SEGREDO = /(bearer\s+)?(ya29\.[\w.-]+|github_pat_\w+|ghp_\w+)/gi;

function doPost(e) {
  try {
    const corpo = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const email = emailDoToken_(String(corpo.token || ''));
    if (email === undefined) return resposta_({ ok: false, erro: 'acesso inválido' });
    const linhas = normalizar_(corpo, email);
    if (linhas.length) gravar_(linhas);
    if (Math.random() < 0.02) limpar_();
    return resposta_({ ok: true, gravados: linhas.length });
  } catch (x) {
    return resposta_({ ok: false, erro: String(x).slice(0, 200) });
  }
}

/** Para conferir no navegador se a implantação está no ar. */
function doGet() { return resposta_({ ok: true, servico: 'registros do Painel de Popups' }); }

function resposta_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** e-mail (ou null se o Google não deu), ou undefined se o acesso não é do painel / venceu. */
function emailDoToken_(token) {
  if (!/^ya29\.[\w.-]+$/.test(token)) return undefined;
  const cache = CacheService.getScriptCache();
  const chave = 't:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  const guardado = cache.get(chave);
  if (guardado !== null) return guardado === '-' ? null : guardado;
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return undefined;
  const j = JSON.parse(r.getContentText());
  if (j.aud !== CLIENTE_PAINEL && j.azp !== CLIENTE_PAINEL) return undefined;
  const email = j.email && String(j.email_verified) === 'true' ? String(j.email).toLowerCase() : null;
  cache.put(chave, email || '-', Math.max(60, Math.min(Number(j.expires_in) || 0, 1800)));
  return email;
}

function corta_(v, max) { return v === undefined || v === null || v === '' ? '' : String(v).slice(0, max).replace(SEGREDO, '[oculto]'); }

function normalizar_(b, email) {
  if (!b || !Array.isArray(b.eventos)) return [];
  const agora = Date.now();
  const sessao = corta_(b.sessao, 40), versao = corta_(b.versao, 40);
  return b.eventos.slice(0, MAX_EVENTOS).map(function (e) {
    e = e || {};
    const tipo = corta_(e.tipo, 40);
    if (!tipo) return null;
    // Relógio do navegador pode estar errado: aceita até 1 dia para trás e nada no futuro.
    const t = Date.parse(String(e.em || ''));
    const em = isFinite(t) && t <= agora + 60000 && t >= agora - 864e5 ? new Date(t) : new Date(agora);
    let dados = '';
    try { dados = e.dados === undefined || e.dados === null ? '' : corta_(JSON.stringify(e.dados), 4000); } catch (x) { dados = ''; }
    const d = Number(e.duracao_ms);
    return [em, email || '', tipo, corta_(e.casa, 40), corta_(e.popup, 40),
      typeof e.ok === 'boolean' ? (e.ok ? 'sim' : 'NÃO') : '',
      corta_(e.mensagem, 500), corta_(e.detalhe, 2000), isFinite(d) && d >= 0 ? Math.round(d) : '',
      dados, sessao, versao, new Date(agora)];
  }).filter(Boolean);
}

function aba_() {
  const p = SpreadsheetApp.getActiveSpreadsheet();
  let a = p.getSheetByName(ABA);
  if (!a) {
    a = p.insertSheet(ABA, 0);
    a.getRange(1, 1, 1, COLUNAS.length).setValues([COLUNAS]).setFontWeight('bold');
    a.setFrozenRows(1);
    a.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm:ss');
    a.getRange('M:M').setNumberFormat('dd/MM/yyyy HH:mm:ss');
  }
  return a;
}

function gravar_(linhas) {
  const trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    const a = aba_();
    a.getRange(a.getLastRow() + 1, 1, linhas.length, COLUNAS.length).setValues(linhas);
  } finally { trava.releaseLock(); }
}

/** Apaga registros com mais de RETENCAO_DIAS (as linhas estão em ordem de chegada). */
function limpar_() {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) return;
  try {
    const a = aba_(); const n = a.getLastRow() - 1;
    if (n < 1) return;
    const limite = Date.now() - RETENCAO_DIAS * 864e5;
    const datas = a.getRange(2, 13, n, 1).getValues();
    let velhas = 0;
    while (velhas < n && datas[velhas][0] instanceof Date && datas[velhas][0].getTime() < limite) velhas++;
    if (velhas) a.deleteRows(2, velhas);
  } finally { trava.releaseLock(); }
}

/** Rode uma vez pelo editor (botão Executar) para criar a aba e liberar as permissões. */
function preparar() { aba_(); return 'ok'; }
