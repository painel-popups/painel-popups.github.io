/** Nada aqui é segredo: este arquivo é público. */
export const CONFIG = {
  // ID do cliente OAuth ("...apps.googleusercontent.com"). Vazio = modo demonstração.
  clienteGoogle: '369765622595-oa1tpigj5pghadbpcohvpbljo9713qh5.apps.googleusercontent.com',
  // Para onde vão os registros do painel: Apps Script da planilha de registros (registros/Codigo.gs). null = não registra.
  registro: 'https://script.google.com/macros/s/AKfycbwUl84RMKX7N8EChvHybRzAWbICQcL-WTbj6HVnNGLw2HmSMvMvygoQyr7KTywT-EVo/exec',
  // Muda a cada publicação do painel: aparece nos registros para saber qual versão a pessoa usava.
  versao: '2026-12-16.3',
  // Repositório que guarda as imagens dos popups, publicado com GitHub Pages.
  // repoProibido: repositório da mesma conta onde a chave das imagens NÃO pode gravar; serve para recusar chave ampla demais.
  imagens: { dono: 'evertonlamartine084-web', repo: 'popup-imagens', repoProibido: 'painel-popups', site: 'https://evertonlamartine084-web.github.io/popup-imagens' },
};
