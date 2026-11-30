// Definições → Conta: «Exportar os meus dados» (ZIP com dados.json, anexos e LEIA-ME) e
// «Apagar a minha conta» (Edge Function apagar-conta, depois de confirmar a palavra-passe).

import { estado } from '../app.js';
import { TABELAS } from '../dados/local.js';
import { montarExportacao } from '../logica/exportar.js';
import { abrirFolha } from './folha.js';
import { tamanho } from './nota.js';
import { campoSenha, ligarOlho, erroDeRedeAuth } from './entrar.js';
import { VERSAO_APP } from './mealheiro.js';

// fflate (ZIP) da CDN, com a versão fixa; só se carrega ao exportar. O service worker guarda-o
// (versão fixa no endereço), por isso depois da primeira exportação também serve sem rede.
export const opcoesExportar = { fflate: 'https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js', esperaSyncMs: 8000 };

const SEM_REDE_EXPORTAR = 'Sem rede: exportei a cópia deste aparelho, pode não ter tudo.';
const SEM_SERVIDOR_EXPORTAR = 'Não foi possível ler o servidor: exportei a cópia deste aparelho, pode não ter tudo.';
const esperar = (ms) => new Promise((r) => { setTimeout(r, ms); });
const ocupar = (botoes, sim) => { for (const b of botoes) { b.setAttribute('aria-busy', String(sim)); b.disabled = sim; } };

async function emailDaSessao() {
  const { data } = await estado.remoto.cliente.auth.getSession().catch(() => ({ data: {} }));
  return data?.session?.user ?? null;
}

// ---------------------------------------------------------------------------
// Exportar
// ---------------------------------------------------------------------------

// Lê as linhas (do servidor com rede; senão, a cópia do aparelho) e os ficheiros dos anexos.
async function recolher(progresso) {
  let tabelas = null;
  let origem = 'aparelho';
  let aviso = '';
  if (estado.semLigacao()) {
    aviso = SEM_REDE_EXPORTAR;
  } else {
    progresso('A ler os dados do servidor…');
    try {
      // Primeiro envia o que falta (sem esperar muito por uma rede lenta), para a exportação ter tudo.
      await Promise.race([estado.sincronizar().catch(() => {}), esperar(opcoesExportar.esperaSyncMs)]);
      tabelas = (await estado.remoto.puxar()).tabelas;
      origem = 'servidor';
    } catch (erro) {
      console.error(erro);
      aviso = estado.semLigacao() ? SEM_REDE_EXPORTAR : SEM_SERVIDOR_EXPORTAR;
    }
  }
  if (!tabelas) {
    progresso('A ler a cópia deste aparelho…');
    tabelas = {};
    for (const t of TABELAS) tabelas[t] = await estado.local.ler(t, { comApagadas: true });
  }

  const anexos = tabelas.anexos ?? [];
  const conteudos = new Map();
  const falhas = new Map();
  let feitos = 0;
  const umAnexo = async (a) => {
    let blob = null;
    if (origem === 'servidor') blob = await estado.remoto.baixarFicheiro(a.caminho).catch((erro) => { console.error(erro); return null; });
    // Sem rede ou sem o ficheiro no servidor (ainda por enviar): a cópia do aparelho, se houver.
    blob ??= await estado.local.lerFicheiro(a.id).catch(() => null);
    if (blob) conteudos.set(a.id, new Uint8Array(await new Blob([blob]).arrayBuffer()));
    else falhas.set(a.id, origem === 'servidor' ? 'não foi possível transferir do servidor' : 'sem rede e sem cópia neste aparelho');
    progresso(`A juntar os anexos (${++feitos} de ${anexos.length})…`);
  };
  if (anexos.length) progresso(`A juntar os anexos (0 de ${anexos.length})…`);
  // Quatro de cada vez.
  const fila = [...anexos];
  await Promise.all(Array.from({ length: Math.min(4, fila.length) }, async () => {
    while (fila.length) await umAnexo(fila.shift());
  }));
  return { tabelas, conteudos, falhas, origem, aviso };
}

async function criarZip(ficheiros) {
  let fflate;
  try {
    fflate = await import(opcoesExportar.fflate);
  } catch (erro) {
    console.error(erro);
    throw Object.assign(new Error('fflate'), {
      claro: estado.semLigacao()
        ? 'Sem rede, não foi possível preparar o ficheiro ZIP neste aparelho. Tente outra vez com rede.'
        : 'Não foi possível carregar o compressor do ficheiro ZIP. Confirme a ligação à internet e tente outra vez.',
    });
  }
  const entrada = {};
  for (const [caminho, v] of Object.entries(ficheiros)) {
    // Texto comprimido; fotografias e PDF já vêm comprimidos.
    entrada[caminho] = typeof v === 'string' ? [fflate.strToU8(v), { level: 6 }] : [v, { level: 0 }];
  }
  return fflate.zipSync(entrada, { mtime: new Date() });
}

let exportacao = null; // a que está a correr (dois toques não exportam duas vezes)

// Exporta e devolve { blob, nome, aviso }. progresso(texto) vai dizendo em que passo está.
export function exportarDados(progresso = () => {}) {
  exportacao ??= (async () => {
    try {
      const utilizador = await emailDaSessao();
      const { tabelas, conteudos, falhas, origem, aviso } = await recolher(progresso);
      progresso('A criar o ficheiro…');
      const { nome, ficheiros } = montarExportacao({
        tabelas, conteudos, falhas, origem,
        exportadoEm: new Date().toISOString(),
        hoje: estado.hoje(),
        versao: VERSAO_APP,
        email: utilizador?.email ?? null,
        pendentes: estado.sync?.pendentes?.() ?? 0,
      });
      const zip = await criarZip(ficheiros);
      return { blob: new Blob([zip], { type: 'application/zip' }), nome, aviso, emFalta: falhas.size };
    } finally {
      exportacao = null;
    }
  })();
  return exportacao;
}

// iPhone com a app no ecrã principal: a transferência direta pode não ter para onde ir; a folha de
// partilha («Guardar em Ficheiros») funciona sempre.
const ecraPrincipalIos = () => globalThis.navigator?.standalone === true;
function podePartilhar(ficheiro) {
  try { return Boolean(navigator.canShare?.({ files: [ficheiro] })); } catch { return false; }
}

// Liga o botão «Exportar os meus dados» de um bloco (htmlExportar) à zona de estado (role=status),
// ao alerta e à zona onde aparecem «Guardar o ficheiro» e «Partilhar…» quando o ZIP está pronto.
export function ligarBlocoExportar(caixa) {
  const botao = caixa.querySelector('.exportar-dados');
  const estadoEl = caixa.querySelector('.def-exportar-estado');
  const prontoEl = caixa.querySelector('.def-exportar-pronto');
  const alerta = caixa.querySelector('.def-exportar-erro');
  let url = null;
  botao.addEventListener('click', async () => {
    if (botao.getAttribute('aria-busy') === 'true') return;
    ocupar([botao], true);
    alerta.textContent = '';
    prontoEl.hidden = true;
    prontoEl.replaceChildren();
    if (url) { URL.revokeObjectURL(url); url = null; }
    estadoEl.textContent = 'A preparar a exportação…';
    let r;
    try {
      r = await exportarDados((t) => { if (estadoEl.isConnected) estadoEl.textContent = t; });
    } catch (erro) {
      console.error(erro);
      estadoEl.textContent = '';
      alerta.textContent = erro.claro ?? 'Não foi possível exportar. Tente outra vez.';
      ocupar([botao], false);
      return;
    }
    ocupar([botao], false);
    if (!estadoEl.isConnected) return;
    url = URL.createObjectURL(r.blob);
    const ficheiro = new File([r.blob], r.nome, { type: 'application/zip' });
    const partilhar = podePartilhar(ficheiro);
    const a = document.createElement('a');
    a.className = 'botao-sec';
    a.href = url;
    a.download = r.nome;
    a.textContent = 'Guardar o ficheiro';
    prontoEl.append(a);
    if (partilhar) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'botao-sec';
      b.textContent = 'Partilhar…';
      b.addEventListener('click', () => {
        navigator.share({ files: [ficheiro], title: r.nome }).catch((erro) => {
          if (erro?.name !== 'AbortError') console.error(erro);
        });
      });
      prontoEl.append(b);
    }
    prontoEl.hidden = false;
    const faltam = r.emFalta ? ` ${r.emFalta === 1 ? '1 anexo ficou de fora' : `${r.emFalta} anexos ficaram de fora`} (ver LEIA-ME).` : '';
    estadoEl.textContent = `${r.aviso ? `${r.aviso} ` : ''}Pronto: ${r.nome} (${tamanho(r.blob.size)}).${faltam}`;
    // Transfere logo. Sem transferências (ou no iPhone com a app no ecrã principal), abre a folha de
    // partilha; se o navegador já não a deixar abrir sem um toque novo, fica o botão Partilhar.
    const semTransferir = !('download' in HTMLAnchorElement.prototype);
    if (!partilhar || !(semTransferir || ecraPrincipalIos())) { a.click(); return; }
    navigator.share({ files: [ficheiro], title: r.nome }).catch((erro) => {
      if (erro?.name !== 'AbortError') prontoEl.querySelector('button')?.focus();
    });
  });
}

// HTML de um bloco de exportação (o mesmo na secção Conta e na folha Apagar a conta).
export const htmlExportar = () => `<p class="alerta def-exportar-erro" role="alert"></p>
  <button type="button" class="botao-sec exportar-dados">Exportar os meus dados</button>
  <p class="def-estado def-exportar-estado" role="status"></p>
  <div class="def-exportar-pronto" hidden></div>`;

// ---------------------------------------------------------------------------
// Apagar a conta
// ---------------------------------------------------------------------------

function mensagemSenha(error) {
  const c = String(error?.code ?? '');
  const t = String(error?.message ?? '');
  if (erroDeRedeAuth(error)) return 'Sem ligação. Tente outra vez quando tiver rede.';
  if (c === 'invalid_credentials' || /invalid login|invalid credentials/i.test(t)) return 'A palavra-passe não está certa.';
  if (error?.status === 429 || /rate limit|too many/i.test(t)) return 'Demasiadas tentativas seguidas. Espere um minuto e tente outra vez.';
  return 'Não foi possível confirmar a palavra-passe. Tente outra vez.';
}

function mensagemApagar(erro) {
  const status = Number(erro?.status ?? 0);
  const nome = erro?.causa?.name ?? '';
  if (status === 404) return 'O servidor desta app ainda não tem a função para apagar contas. Peça a quem gere a app para a publicar. Nada foi apagado.';
  if (status === 401 || status === 403) return 'A sessão terminou. Termine a sessão, entre outra vez e repita. Nada foi apagado.';
  if (nome === 'FunctionsFetchError' || nome === 'FunctionsRelayError' || estado.semLigacao()) {
    return 'Não foi possível falar com o servidor. Os dados deste aparelho ficam como estão. Tente outra vez quando tiver rede.';
  }
  return 'O servidor não conseguiu apagar a conta. Os dados deste aparelho ficam como estão. Tente outra vez mais tarde; se continuar, fale com quem gere a app.';
}

export async function abrirApagarConta() {
  const utilizador = await emailDaSessao();
  const email = utilizador?.email ?? '';
  const n = estado.sync?.pendentes?.() ?? 0;
  const form = document.createElement('form');
  form.className = 'def-form apagar-conta-form';
  form.noValidate = true;
  form.innerHTML = `<p class="apagar-explica">Apaga a conta <strong class="apagar-email"></strong> e tudo o que guardou: as definições dos anos, os dias, os recibos, as licenças, os pagamentos, as notas com o histórico e os anexos. Também se apaga a cópia deste aparelho.</p>
    <p class="apagar-explica"><strong>Não se pode desfazer.</strong> Nem quem gere a app consegue recuperar os dados.</p>
    <div class="def-aviso apagar-exportar">
      <p>Antes de apagar, exporte os seus dados para ficar com uma cópia.</p>
      ${htmlExportar()}
    </div>
    ${n ? `<p class="def-aviso apagar-pendentes">${n === 1 ? 'Há 1 alteração deste aparelho que ainda não foi enviada. Também se perde.' : `Há ${n} alterações deste aparelho que ainda não foram enviadas. Também se perdem.`}</p>` : ''}
    <p class="def-explica apagar-sem-rede" hidden>Sem rede. Para apagar a conta, é preciso ligação.</p>
    <input class="so-gestor" type="email" name="username" autocomplete="username" readonly tabindex="-1" aria-hidden="true">
    ${campoSenha('apagar-senha', 'Palavra-passe', 'current-password', { mostrar: true, ajuda: 'Escreva a palavra-passe desta conta, para confirmar.' })}
    <label class="caixa"><input type="checkbox" name="percebo">Percebo que isto não se pode desfazer</label>
    <p class="alerta apagar-alerta" role="alert"></p>
    <button type="submit" class="botao botao-perigo apagar-confirmar">Apagar a conta</button>
    <p class="def-estado apagar-estado" role="status"></p>`;
  form.querySelector('.apagar-email').textContent = email || 'desta sessão';
  form.username.value = email;
  ligarOlho(form);
  ligarBlocoExportar(form.querySelector('.apagar-exportar'));
  // O alerta fica junto do botão: é ali que a pessoa está a olhar quando falha.
  const alerta = form.querySelector('.apagar-alerta');
  const estadoTexto = form.querySelector('.apagar-estado');
  const senha = form.querySelector('#apagar-senha');
  const percebo = form.elements.percebo;
  const confirmar = form.querySelector('.apagar-confirmar');
  const semRedeTexto = form.querySelector('.apagar-sem-rede');
  let aApagar = false;

  const folha = abrirFolha(form, {
    titulo: 'Apagar a minha conta',
    sujo: () => !aApagar && (senha.value !== '' || percebo.checked),
    devolverFoco: () => document.querySelector('.apagar-conta')?.focus({ preventScroll: true }),
    aoFechar: () => { removeEventListener('online', rede); removeEventListener('offline', rede); },
  });

  function rede() {
    const sem = estado.semLigacao();
    semRedeTexto.hidden = !sem;
    if (!aApagar) confirmar.disabled = sem;
  }
  addEventListener('online', rede);
  addEventListener('offline', rede);
  rede();
  senha.focus({ preventScroll: true });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (aApagar) return;
    alerta.textContent = '';
    if (estado.semLigacao()) { alerta.textContent = 'Sem rede. Para apagar a conta, é preciso ligação.'; return; }
    if (!senha.value) { alerta.textContent = 'Escreva a sua palavra-passe.'; senha.focus(); return; }
    if (!percebo.checked) { alerta.textContent = 'Marque «Percebo que isto não se pode desfazer» para continuar.'; percebo.focus(); return; }
    if (!utilizador?.id || !email) { alerta.textContent = 'Não foi possível saber qual é a conta desta sessão. Termine a sessão, entre outra vez e repita.'; return; }
    aApagar = true;
    const botoes = [...form.querySelectorAll('button')];
    ocupar(botoes, true);
    const parar = (texto, foco) => {
      aApagar = false;
      ocupar(botoes, false);
      rede();
      estadoTexto.textContent = '';
      alerta.textContent = texto;
      foco?.focus();
    };

    // A palavra-passe confirma-se num cliente só em memória: a sessão guardada não muda.
    estadoTexto.textContent = 'A confirmar a palavra-passe…';
    const temp = estado.remoto.authTemporario();
    const r = await temp.signInWithPassword({ email, password: senha.value }).catch((erro) => ({ error: erro }));
    if (r.error || (r.data?.user ?? r.data?.session?.user)?.id !== utilizador.id) {
      parar(r.error ? mensagemSenha(r.error) : 'Esta palavra-passe não é desta conta.', senha);
      senha.select();
      return;
    }
    temp.signOut?.({ scope: 'local' })?.catch?.(() => {});

    estadoTexto.textContent = 'A apagar a conta…';
    try {
      await estado.remoto.apagarConta();
    } catch (erro) {
      console.error(erro);
      parar(mensagemApagar(erro));
      return;
    }
    estadoTexto.textContent = 'Conta apagada. A apagar a cópia deste aparelho…';
    const fim = await estado.contaApagada();
    // Sem erro a página recarrega; com erro (raro), fica a explicação.
    if (fim?.erro) estadoTexto.textContent = fim.erro;
  });
  return folha;
}
