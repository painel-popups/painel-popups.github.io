# Painel de Popups

Painel para quem não é técnico criar popups nos sites: escolhe os sites, envia a imagem, escreve o texto,
define o link e as datas de começo e fim, e publica.

No ar em https://painel-popups.github.io/

Site estático em `docs/`, servido pelo GitHub Pages. Fica em uma organização separada de propósito: assim o painel não divide
o endereço com as imagens nem com outros sites da conta pessoal. **Não publique outro site nesta organização.** Não há servidor, banco de dados nem senha no código.

## Como funciona

- A pessoa entra com a **conta Google dela**. Quem decide se ela pode publicar é o Google Tag Manager.
- O popup é gravado direto no GTM, pela API oficial, na tag `PAINEL - <nome> [id]`. A configuração fica dentro da tag.
- O botão pode levar direto às cartelas de um sorteio (`/modalidade/bingo?go=calendar&sorteio=NÚMERO`). O jogo abre o
  calendário e a própria tag do popup abre a janela daquele sorteio; a compra continua sendo confirmada pelo jogador.
  O número é diferente em cada site. Se o sorteio já fechou, a pessoa fica no calendário.
- Se o painel sair do ar, os popups publicados continuam funcionando.
- Cada publicação usa um rascunho próprio e não leva junto o que outra pessoa deixou pela metade.
- As tags que não foram criadas pelo painel não são tocadas.
- As imagens vão para o repositório `popup-imagens`, também com GitHub Pages.

## Ligar de verdade (uma vez só)

Enquanto `clienteGoogle` estiver vazio em `docs/config.js`, o painel abre em **demonstração**.

1. Em https://console.cloud.google.com crie um projeto e ative a **Tag Manager API**.
2. Em *Google Auth Platform*, configure o app como **Externo**, deixe **em teste** e coloque em *Usuários de teste*
   o e-mail de cada pessoa que vai usar o painel.
3. Em *Clientes*, crie um do tipo **Aplicativo da Web**. Em *Origens JavaScript autorizadas* coloque
   `https://painel-popups.github.io` (e `http://localhost:4300` para testar na máquina).
4. Copie o ID do cliente (`...apps.googleusercontent.com`) para `clienteGoogle`. Ele não é segredo. A chave secreta não é usada.
5. No Tag Manager de cada site, dê a permissão **Publicar** ao e-mail de cada pessoa.
6. Imagens: em https://github.com/settings/personal-access-tokens/new crie uma chave com acesso **somente** ao repositório
   `popup-imagens` e a permissão *Contents: Read and write*. No primeiro envio de imagem, o painel pede essa chave uma vez
   por computador. **Nunca** coloque essa chave neste repositório.

## Na máquina

    npm start    # http://localhost:4300
    npm test

## Antes de publicar uma mudança no painel

Rode `npm run carimbar` e depois `npm test`. O carimbo muda o endereço de todos os arquivos
(`app.js?v=...`) para o navegador não misturar arquivo novo com antigo guardado. Se esquecer, o teste avisa.

## Registros (o que cada pessoa faz e o que deu errado)

Vão para a planilha Google "Painel de Popups – Registros" (aba `registros`), pelo Apps Script dela
(código em `registros/Codigo.gs`; o endereço `/exec` fica em `registro` no `docs/config.js`).
Ao mudar o `Codigo.gs`: cole no editor do script e use Implantar → Gerenciar implantações → editar → Nova versão
(assim o endereço continua o mesmo).
