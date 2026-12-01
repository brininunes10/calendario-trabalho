// Arranque e shell da app: configuração, sessão, sincronização e navegação entre secções.
//
// ?demo                → dados inventados, sem rede e sem configuração (base própria no aparelho)
// ?hoje=AAAA-MM-DD     → fixa o dia de hoje (demonstração e capturas)
// #config=<base64>     → {url, chave} de outro projeto Supabase; guarda-se e sai logo da barra de endereço
//                        (opcional: sem configuração guardada, usa-se o projeto do config.js)
// #token_hash=…&type=email|recovery, #access_token=…&type=signup|recovery, #error=…
//                      → ligações dos e-mails do Supabase (confirmar conta, recuperar a palavra-passe):
//                        guardam-se neste separador, saem logo da barra de endereço e usam-se depois
//                        de haver configuração (ver ligacaoDoEndereco)

import { abrir, apagarBase } from './dados/local.js';
import { criarSync, ctxDe } from './dados/sync.js';
import { criarRemoto } from './dados/remoto.js';
import { criarDemo, QUEM as PESSOA_DEMO } from './dados/demo.js';
import { mostrarMes as desenharMes } from './ui/mes.js';
import { mostrarAno as desenharAno } from './ui/ano.js';
import { mostrarNotas } from './ui/notas.js';
import { mostrarDefinicoes } from './ui/definicoes.js';
import { mostrarLigar, mostrarEntrar, mostrarNovaSenha, mostrarContinuarLigacao, mostrarOutraConta, mostrarPerderAlteracoes, configValida, erroDeRedeAuth, erroDeLigacao } from './ui/entrar.js';
import { anoNovo, HORA_POR_OMISSAO } from './logica/anos.js';
import { CONFIG_PADRAO } from '../config.js';
import { atribuicaoMealheiro } from './ui/mealheiro.js';
import { dataLonga, nomeMes } from './logica/formato.js';
import { animarEstados } from './ui/animar.js';
import { desligarLembretes } from './ui/lembretes.js';

if (typeof document !== 'undefined') animarEstados();

const CONFIG = 'ponto-config';
const SESSAO = 'ponto-sessao'; // a mesma chave que o remoto.js dá ao supabase-js
const DONO = 'ponto-dono'; // user_id de quem é a cópia local (as chaves locais não o têm)
const LIGACAO = 'ponto-ligacao'; // ligação de um e-mail à espera de ser usada (sessionStorage: só este separador)
const NOVA_SENHA = 'ponto-nova-senha'; // user_id que abriu uma ligação de recuperação e ainda não mudou a palavra-passe
const LIGACAO_VALIDADE_MS = 60 * 60 * 1000; // os tokens da ligação duram uma hora
const LIGAR = 'ponto-ligar'; // sessionStorage: «Mudar ligação» pede o ecrã Ligar mesmo havendo projeto por omissão
const APAGAR_COPIA = 'ponto-apagar-copia'; // a conta foi apagada mas a cópia local não (outro separador aberto): apaga-se ao abrir
const AVISO_ENTRADA = 'ponto-aviso-entrada'; // sessionStorage: mensagem para o ecrã Entrar depois de recarregar («A sua conta foi apagada.»)
const BASE = 'ponto';
const BASE_DEMO = 'ponto-demo';

const params = new URLSearchParams(location.search);
const demo = params.has('demo');
const hojeFixo = /^\d{4}-\d{2}-\d{2}$/.test(params.get('hoje') ?? '') ? params.get('hoje') : null;

function hojeLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Estado partilhado pelos ecrãs.
export const estado = {
  demo,
  sync: null,
  local: null,
  remoto: null,
  secao: null,
  // true depois da primeira leitura do servidor (com ou sem erro); estado.leitura resolve nesse momento.
  lido: false,
  leitura: null,
  hoje: () => hojeFixo ?? hojeLocal(),
  ctx: () => ctxDe(estado.local),
  // user_id da sessão (para o caminho dos anexos no Storage). Sem rede, com o token expirado,
  // o supabase-js não dá a sessão (não a consegue renovar): serve a que está guardada.
  idPessoa: async () => {
    if (demo) return PESSOA_DEMO;
    const guardada = idGuardado();
    if (semLigacao() && guardada) return guardada;
    const { data, error } = await estado.remoto.cliente.auth.getSession().catch((e) => ({ data: {}, error: e }));
    const id = data?.session?.user?.id ?? (erroDeRede(error) ? guardada : null);
    if (!id) throw new Error('sem sessão');
    return id;
  },
  // Envia a fila e lê o servidor; atualiza o aviso do cabeçalho. Os ecrãs chamam isto depois de gravar.
  sincronizar: async () => {
    if (!estado.sync) return { enviadas: 0, falhadas: 0 };
    // Nunca enviar a fila de uma conta com a sessão de outra.
    if (contaMudou()) { location.reload(); return { enviadas: 0, falhadas: 0 }; }
    let r = await estado.sync.sincronizar();
    // Um pedido feito a meio de outra sincronização junta-se a ela; o que entrou na fila entretanto vai agora.
    if (!r.falhadas && estado.sync.pendentes() > 0) r = await estado.sync.sincronizar();
    if (r.erro && erroDeSessao(r.erro) && !demo) { await sairParaEntrar(); return r; }
    // O servidor recusou a renovação: o supabase-js apagou a sessão e os pedidos vão só com a chave
    // pública (o servidor responde "permission denied"). Confirma-se aqui, sem rede não conta.
    if (r.erro && !erroDeRede(r.erro) && !demo && await sessaoPerdida()) { await sairParaEntrar(); return r; }
    // Erros de rede não são erros: a sincronização fica em pausa e o contador de pendentes chega.
    // O resto fica à vista.
    semRede = Boolean(r.erro) && erroDeRede(r.erro);
    erroSync = r.erro && !semRede ? { erro: r.erro, envio: r.falhadas > 0, op: r.falhadas > 0 ? r.op ?? null : null } : null;
    mostrarSync();
    return r;
  },
  // Endereço do projeto Supabase (nunca a chave), para as Definições.
  endereco: () => (demo ? null : lerJson(CONFIG)?.url ?? null),
  terminarSessao: (opcoes) => terminarSessao(opcoes),
  // Depois de a Edge Function apagar a conta: apaga a cópia local, termina a sessão e volta a Entrar
  // com «A sua conta foi apagada.» (as alterações por enviar já não têm para onde ir).
  contaApagada: () => terminarSessao({ contaApagada: true }),
  semLigacao: () => semLigacao(),
};

// Ano sem linha: cria-se ao ser aberto pela primeira vez (regras em logica/anos.js).
// Só depois da primeira leitura do servidor (senão criava um ano que já lá está) e com a
// hora mais antiga possível, para uma linha escrita à mão noutro aparelho ganhar sempre.
const aCriar = new Set();
export async function garantirAno(ano) {
  if (!estado.sync || aCriar.has(ano)) return;
  aCriar.add(ano);
  try {
    await estado.leitura;
    const linha = anoNovo(ano, await estado.ctx(), estado.hoje());
    if (!linha) return;
    await estado.sync.aplicar({ tabela: 'anos', tipo: 'upsert', linha, criada_no_aparelho: HORA_POR_OMISSAO });
    estado.sincronizar().catch(() => {});
  } catch (erro) {
    console.error(erro);
  } finally {
    aCriar.delete(ano);
  }
}

// ---------- Configuração ----------

const lerJson = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const idGuardado = () => lerJson(SESSAO)?.user?.id ?? null;
const semLigacao = () => globalThis.navigator?.onLine === false;
// A sessão guardada já não é da conta dona da cópia local (mudou noutro separador ou acabou).
const contaMudou = () => !demo && idGuardado() !== localStorage.getItem(DONO);

// Há sessão? Só um "não" do servidor conta (sem rede, o supabase-js também diz que não há).
async function sessaoPerdida() {
  const { data, error } = await estado.remoto.cliente.auth.getSession().catch((e) => ({ data: {}, error: e }));
  return !data?.session && !erroDeRede(error);
}

function guardarConfig(c) {
  const antes = lerJson(CONFIG);
  // Outro projeto: a sessão do anterior deixa de servir.
  if (antes && (antes.url !== c.url || antes.chave !== c.chave)) localStorage.removeItem(SESSAO);
  localStorage.setItem(CONFIG, JSON.stringify(c));
}

// Lê #config=<base64 de {url, chave}>, guarda e limpa a barra de endereço. Devolve um erro, se houver.
// A chave sai da barra de endereço antes de qualquer outra coisa, mesmo que o fragmento venha estragado.
function configDoFragmento() {
  if (!location.hash.startsWith('#config=')) return '';
  const bruto = location.hash.slice('#config='.length);
  history.replaceState(null, '', location.pathname + location.search);
  if (demo) return '';
  try {
    const b64 = decodeURIComponent(bruto).replace(/-/g, '+').replace(/_/g, '/');
    const texto = new TextDecoder().decode(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));
    const c = configValida(JSON.parse(texto));
    if (!c) throw new Error('inválida');
    guardarConfig(c);
    return '';
  } catch {
    return 'A ligação de configuração não é válida. Escreva o endereço e a chave.';
  }
}

// Ligações dos e-mails do Supabase. Os modelos do docs/instalar.md mandam #token_hash=…&type=…
// (usado só depois de a pessoa carregar em Continuar: os verificadores de ligações dos e-mails de
// empresa não o gastam); os modelos de origem mandam #access_token=…&refresh_token=…&type=…; os erros
// vêm como #error_code=…&error_description=…. O supabase-js não as lê sozinho
// (detectSessionInUrl: false, em remoto.js). A app tira-as logo da barra de endereço e guarda-as no
// sessionStorage: ficam à espera neste separador se ainda não houver configuração (o Safari do iPhone
// pode nunca ter aberto a ligação #config=) e desaparecem quando o separador fecha.
const CHAVES_LIGACAO = ['access_token', 'token_hash', 'error_code', 'error_description'];
const EXPIROU = 'A ligação do e-mail expirou ou já foi usada. Peça outra.';
const guardaLigacao = {
  ler: () => { try { return JSON.parse(sessionStorage.getItem(LIGACAO)); } catch { return null; } },
  gravar: (v) => { try { sessionStorage.setItem(LIGACAO, JSON.stringify(v)); } catch { /* sem armazenamento: perde-se */ } },
  apagar: () => { try { sessionStorage.removeItem(LIGACAO); } catch { /* idem */ } },
};
const fragmentoDeLigacao = () => {
  if (!location.hash.startsWith('#') || location.hash.startsWith('#config=')) return null;
  const f = new URLSearchParams(location.hash.slice(1));
  return CHAVES_LIGACAO.some((k) => f.has(k)) ? f : null;
};

function ligacaoDoEndereco() {
  const f = fragmentoDeLigacao();
  if (!f) return;
  const dados = Object.fromEntries([...CHAVES_LIGACAO, 'refresh_token', 'type'].filter((k) => f.has(k)).map((k) => [k, f.get(k)]));
  history.replaceState(null, '', location.pathname + location.search);
  if (!demo) guardaLigacao.gravar({ ...dados, guardada: Date.now() });
}

function ligacaoPendente() {
  const l = guardaLigacao.ler();
  if (l && Date.now() - Number(l.guardada) < LIGACAO_VALIDADE_MS) return l;
  guardaLigacao.apagar();
  return null;
}

// Alterações por enviar na cópia local (de quem for a dona); 0 se não der para a abrir.
async function contarFila() {
  try {
    const local = await abrir(BASE);
    const n = (await local.fila()).length;
    local.fechar();
    return n;
  } catch (erro) {
    console.error(erro);
    return 0;
  }
}

// Envio da fila da conta atual antes de mudar de conta (ecrã "Esta ligação é de outra conta").
// Um só criarSync por envio ("Tentar enviar outra vez" junta-se ao que estiver a correr). abandonar()
// pára-o de vez antes de a sessão mudar: o remoto verifica a paragem antes de cada pedido (nenhum pedido
// sai depois disso, nem com a sessão nova) e espera-se, com limite, pelo pedido que já ia a caminho.
const esperar = (ms) => new Promise((r) => { setTimeout(r, ms); });
function envioDaFila(local, remoto) {
  let abandonado = false;
  let sync = null;
  let emCurso = null;
  return {
    // Tenta enviar (no máximo 10 s de espera); devolve quantas alterações ficaram.
    async enviar() {
      if (abandonado) throw new Error('envio abandonado');
      sync ??= criarSync(local, remoto.comParagem(() => abandonado));
      await sync.pronto;
      emCurso ??= sync.sincronizar().catch(() => {}).finally(() => { emCurso = null; });
      await Promise.race([emCurso, esperar(10000)]);
      return (await local.fila()).length;
    },
    async abandonar() {
      abandonado = true;
      if (emCurso) await Promise.race([emCurso, esperar(3000)]);
    },
  };
}

// Usa a ligação guardada. Devolve { aviso, erro } (ecrã Entrar ou, com sessão, mensagem na app) e
// { avisoApp }. A ligação é verificada num cliente só em memória: a sessão guardada não muda enquanto
// não se sabe de que conta é. Se for de outra conta (sessão aberta ou alterações por enviar de outra
// pessoa), pergunta antes de mudar e deixa enviar primeiro. Sem rede, fica para a próxima vez.
async function usarLigacao(remoto, l) {
  const tipo = l.type ?? '';
  if (l.error_code || l.error_description) { guardaLigacao.apagar(); return { erro: EXPIROU }; }
  if (l.token_hash && !(await mostrarContinuarLigacao(raiz, { tipo }))) { guardaLigacao.apagar(); return {}; }
  const temp = remoto.authTemporario();
  const r = await (l.token_hash
    ? temp.verifyOtp({ token_hash: l.token_hash, type: tipo })
    : temp.setSession({ access_token: l.access_token, refresh_token: l.refresh_token })).catch((e) => ({ error: e }));
  if (r.error && erroDeRedeAuth(r.error)) return { erro: 'Sem ligação. Para usar a ligação do e-mail, abra a app quando tiver rede.' };
  guardaLigacao.apagar();
  const nova = r.data?.session;
  if (r.error || !nova) {
    // Nas ligações de origem o servidor confirma a conta antes de voltar à app: mesmo sem sessão,
    // a conta ficou confirmada.
    if (!l.token_hash && tipo === 'signup') return { aviso: 'Conta confirmada. Já pode entrar.' };
    if (tipo === 'recovery') return { erro: 'A ligação para mudar a palavra-passe expirou ou já foi usada. Peça outra em «Esqueci-me da palavra-passe».' };
    return { erro: EXPIROU };
  }
  const id = nova.user?.id ?? null;
  const atual = idGuardado();
  const dono = localStorage.getItem(DONO);
  if ((atual && atual !== id) || (dono && dono !== id)) {
    let local = null;
    let pendentes = 0;
    if (dono && dono !== id) {
      try { local = await abrir(BASE); pendentes = (await local.fila()).length; } catch (erro) { console.error(erro); }
    }
    let escolha = 'mudar';
    // Só se pode enviar com a sessão da conta dona das alterações.
    const envio = local && atual && atual === dono ? envioDaFila(local, remoto) : null;
    if ((atual && atual !== id) || pendentes > 0) {
      escolha = await mostrarOutraConta(raiz, {
        emailNovo: nova.user?.email ?? '',
        emailAtual: atual ? lerJson(SESSAO)?.user?.email ?? '' : '',
        pendentes,
        enviar: envio ? () => envio.enviar() : null,
      });
    }
    // Antes de a sessão mudar (ou de a app abrir com a conta atual), o envio daqui pára de vez.
    await envio?.abandonar();
    try { local?.fechar(); } catch { /* já fechada */ }
    if (escolha !== 'mudar') {
      return { aviso: 'A ligação do e-mail não foi usada. Para mudar de conta, termine primeiro a sessão nas Definições e peça outra ligação.' };
    }
  }
  const r2 = await remoto.cliente.auth.setSession({ access_token: nova.access_token, refresh_token: nova.refresh_token })
    .catch((e) => ({ error: e }));
  if (r2.error || !r2.data?.session) {
    return { erro: erroDeRedeAuth(r2.error) ? 'Sem ligação. Tente outra vez quando tiver rede.' : EXPIROU };
  }
  if (tipo === 'recovery') localStorage.setItem(NOVA_SENHA, id ?? '');
  // confirmouMudar: a pessoa já escolheu mudar (e perder o que não se enviou); não se pergunta outra vez.
  return { confirmouMudar: true, ...(['signup', 'email'].includes(tipo) ? { avisoApp: 'Conta confirmada.' } : {}) };
}

// ---------- Arranque ----------

const raiz = document.getElementById('app');

async function arrancar() {
  registarServiceWorker();
  let dono = null;
  ligacaoDoEndereco();
  const erroFragmento = configDoFragmento();
  // Uma ligação (de configuração ou de um e-mail) aberta com a app já aberta neste separador só muda
  // o #: recarrega para a tratar desde o início.
  addEventListener('hashchange', () => {
    if (location.hash.startsWith('#config=') || fragmentoDeLigacao()) location.reload();
  });

  if (demo) {
    estado.local = await abrir(BASE_DEMO);
    estado.remoto = criarDemo();
  } else {
    if (localStorage.getItem(APAGAR_COPIA)) {
      try {
        await apagarBase(BASE);
        localStorage.removeItem(APAGAR_COPIA);
        localStorage.removeItem(DONO);
      } catch (erro) { console.error(erro); /* fica para a próxima abertura; o ponto-dono protege-a até lá */ }
    }
    let erroConfig = erroFragmento;
    let proximaEntrada = null; // mensagem para o ecrã Entrar na volta seguinte
    let ignorarPadrao = false; // «Mudar a ligação» no ecrã Entrar: pede o ecrã Ligar em vez do projeto por omissão
    let ignorarSessao = false; // a sessão guardada é de outra conta (outro separador) e a pessoa não a quis aqui
    for (;;) {
      // Configuração guardada no aparelho; senão a do config.js (a menos que a pessoa tenha pedido para mudar).
      let forcarLigar = ignorarPadrao || sessionStorage.getItem(LIGAR) === '1';
      let config = configValida(lerJson(CONFIG)) ?? (forcarLigar ? null : configValida(CONFIG_PADRAO));
      if (!config) {
        const aviso = ligacaoPendente()
          ? 'Para continuar com a ligação do e-mail, ligue primeiro este aparelho ao Supabase: abra a ligação de configuração ou escreva o endereço e a chave.'
          : '';
        config = await mostrarLigar(raiz, { erro: erroConfig, aviso });
        erroConfig = '';
        ignorarPadrao = false;
        sessionStorage.removeItem(LIGAR);
        guardarConfig(config);
      }
      try {
        estado.remoto = await criarRemoto(config);
        enviarRecursosAoSW();
      } catch {
        raiz.innerHTML = '';
        await mostrarLigar(raiz, { erro: 'Não foi possível abrir a ligação ao Supabase. Confirme a internet e os dados.' })
          .then(guardarConfig);
        continue;
      }
      const auth = estado.remoto.cliente.auth;
      // Ligação de um e-mail (confirmar a conta, recuperar a palavra-passe): dá a sessão, que segue
      // pelo mesmo caminho de sempre (a cópia local de outra conta apaga-se mais abaixo).
      let entrada = proximaEntrada ?? {};
      proximaEntrada = null;
      const avisoGuardado = lerAvisoEntrada();
      if (avisoGuardado) entrada = { ...entrada, aviso: avisoGuardado };
      const pendente = semLigacao() ? null : ligacaoPendente();
      if (pendente) {
        entrada = await usarLigacao(estado.remoto, pendente);
        if (entrada.avisoApp) avisoApp = entrada.avisoApp;
      }
      // Sem rede e com sessão guardada: segue para a app com o que está no aparelho. Com o token
      // de acesso expirado, o supabase-js tentaria renová-lo (e esperava uns 25 s pela rede).
      // Quando a rede voltar, renova-se sozinho; só um "não" do servidor manda entrar outra vez.
      if (!ignorarSessao && semLigacao() && idGuardado()) { dono = idGuardado(); break; }
      const { data, error } = ignorarSessao ? { data: {} } : await auth.getSession().catch((e) => ({ data: {}, error: e }));
      if (data?.session) {
        // Ligação de recuperação aberta: pede a palavra-passe nova antes de abrir a app (também
        // se a app foi fechada a meio).
        const id = data.session.user?.id ?? null;
        if (id && localStorage.getItem(NOVA_SENHA) === id) {
          try {
            await mostrarNovaSenha(raiz, auth, { email: data.session.user?.email ?? '' });
            localStorage.removeItem(NOVA_SENHA);
            avisoApp = 'Palavra-passe alterada.';
          } catch {
            localStorage.removeItem(NOVA_SENHA);
            try { await auth.signOut({ scope: 'local' }); } catch { /* sem rede: basta apagar */ }
            localStorage.removeItem(SESSAO);
            continue;
          }
        }
        // Sessão de outra conta gravada por outro separador, com alterações por enviar da anterior:
        // também só se perdem com confirmação.
        const anterior = localStorage.getItem(DONO);
        const pendentes = id && anterior && anterior !== id && !entrada.confirmouMudar ? await contarFila() : 0;
        if (pendentes && !(await mostrarPerderAlteracoes(raiz, { pendentes }))) {
          // Esta sessão não é deste separador (gravou-a outro): não se termina, só não se usa aqui.
          ignorarSessao = true;
          proximaEntrada = { aviso: 'Para enviar as alterações, entre com a conta anterior.' };
          continue;
        }
        // Com sessão, o que a ligação tinha para dizer aparece na app.
        if (!avisoApp) avisoApp = entrada.erro || entrada.aviso || '';
        dono = id;
        break;
      }
      if (!ignorarSessao && erroDeRede(error) && idGuardado()) { dono = idGuardado(); break; }
      let sessaoNova;
      try {
        sessaoNova = await mostrarEntrar(raiz, auth, { aviso: entrada.aviso, erro: entrada.erro, ligacaoErrada: erroDeLigacao(error) });
      } catch {
        // "Mudar a ligação ao Supabase": a cópia local é do projeto antigo.
        localStorage.removeItem(CONFIG);
        localStorage.removeItem(SESSAO);
        ignorarPadrao = true;
        await apagarBase(BASE).catch((erro) => console.error(erro)); // se falhar, o DONO apanha-a a seguir
        continue;
      }
      const novo = sessaoNova?.user?.id ?? idGuardado();
      // Entrou (ou criou conta) outra conta e a anterior ainda tem alterações por enviar: só se
      // perdem se a pessoa confirmar. Sem alterações por enviar, a cópia apaga-se como sempre.
      const anterior = localStorage.getItem(DONO);
      const pendentes = novo && anterior && anterior !== novo ? await contarFila() : 0;
      if (pendentes && !(await mostrarPerderAlteracoes(raiz, { pendentes }))) {
        try { await auth.signOut({ scope: 'local' }); } catch { /* sem rede: basta apagar */ }
        localStorage.removeItem(SESSAO);
        proximaEntrada = { aviso: 'Para enviar as alterações, entre com a conta anterior.' };
        continue;
      }
      dono = novo;
      enviarRecursosAoSW();
      break;
    }
    // A cópia local é de outra conta (ou de outro projeto): apaga-se antes de abrir, para não ficar
    // à vista nem seguir para o servidor errado. A mesma conta fica com ela (e com a fila).
    const antes = localStorage.getItem(DONO);
    if (dono && antes && antes !== dono) await apagarBase(BASE);
    if (dono) localStorage.setItem(DONO, dono);
    estado.local = await abrir(BASE);
    // Outro separador mudou de conta (ligação de outra conta, entrar com outra conta) ou terminou a
    // sessão: o supabase-js deste separador já usa essa sessão, por isso pára tudo e recarrega
    // (o arranque decide de quem é a cópia local ou volta a Entrar).
    addEventListener('storage', (e) => {
      if ((e.key === SESSAO || e.key === null) && contaMudou()) location.reload();
    });
  }

  estado.sync = criarSync(estado.local, estado.remoto);
  let lido;
  estado.leitura = new Promise((r) => { lido = r; });
  montarShell();
  estado.sync.aoMudar(mostrarSync);
  await estado.sync.pronto;
  mostrarSync();
  estado.sincronizar().catch(() => {}).finally(() => { estado.lido = true; lido(); });
  // Também ao voltar à app e ao recuperar a rede.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') estado.sincronizar(); });
  addEventListener('online', () => estado.sincronizar());
  addEventListener('offline', () => mostrarSync());
}

// Service worker. Quando uma versão nova toma conta da página, recarrega uma vez
// (só se já havia uma versão antes: na primeira visita não é preciso).
function registarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const tinha = Boolean(navigator.serviceWorker.controller);
  let recarregou = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!tinha || recarregou) return;
    recarregou = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // Primeira visita: o que a página carregou antes de o service worker a controlar não passou por
  // ele. Manda-lhe esses endereços para os guardar (ele escolhe o que aceita).
  enviarRecursosAoSW();
}

// O supabase-js (CDN) pode acabar de carregar depois de o service worker estar pronto: por isso
// volta a chamar-se depois de ligar ao Supabase e de entrar. O service worker salta o que já guardou.
function enviarRecursosAoSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.ready.then((reg) => {
    const urls = performance.getEntriesByType('resource')
      .filter((e) => !['fetch', 'xmlhttprequest', 'beacon'].includes(e.initiatorType))
      .map((e) => e.name);
    reg.active?.postMessage({ guardar: urls });
  }).catch(() => {});
}

// Sessão expirada ou inválida: termina a sessão e volta ao ecrã de entrada.
// As alterações por enviar ficam na fila do aparelho e seguem depois de entrar.
async function sairParaEntrar() {
  try { await estado.remoto?.cliente?.auth?.signOut?.({ scope: 'local' }); } catch { /* sem rede: basta apagar */ }
  localStorage.removeItem(SESSAO);
  location.reload();
}

function guardarAvisoEntrada(texto) {
  try { sessionStorage.setItem(AVISO_ENTRADA, texto); } catch { /* sem sessionStorage: sem mensagem */ }
}

function lerAvisoEntrada() {
  try {
    const v = sessionStorage.getItem(AVISO_ENTRADA);
    sessionStorage.removeItem(AVISO_ENTRADA);
    return v ?? '';
  } catch { return ''; }
}

// Terminar sessão (ou mudar de ligação, ou sair da demonstração): a cópia local não tem
// user_id nas chaves, por isso apaga-se toda. aceitar = id_local das alterações por enviar que a
// pessoa aceitou perder; a fila relê-se mesmo antes de apagar (outro separador pode ter acrescentado
// ou trocado alterações, mesmo que o número fique igual).
// Devolve { pendentes, ids } (perguntar outra vez) ou { erro } (nada recarrega); com sucesso, recarrega.
// contaApagada: a conta já não existe no servidor. Não pergunta pelas alterações por enviar e termina
// a sessão mesmo que a cópia local não se apague (outro separador aberto): o ponto-dono fica, por isso
// a próxima conta a entrar neste aparelho apaga-a.
let aSair = false;
async function terminarSessao({ mudarLigacao = false, aceitar = [], contaApagada = false } = {}) {
  if (aSair) return { erro: '' };
  aSair = true;
  try {
    const ids = contaApagada ? [] : (await estado.local.fila()).map((op) => op.id_local);
    const aceites = new Set(aceitar);
    if (ids.some((id) => !aceites.has(id))) return { pendentes: ids.length, ids };
    let falha = null;
    try {
      await apagarBase(demo ? BASE_DEMO : BASE, estado.local);
    } catch (erro) {
      console.error(erro);
      falha = erro;
    }
    if (falha && contaApagada && !demo) {
      // A conta já não existe: a sessão termina na mesma; a cópia apaga-se na próxima abertura.
      try { await estado.remoto?.cliente?.auth?.signOut?.({ scope: 'local' }); } catch { /* sem rede: basta apagar */ }
      localStorage.removeItem(SESSAO);
      localStorage.removeItem(NOVA_SENHA);
      localStorage.setItem(APAGAR_COPIA, '1');
      guardarAvisoEntrada('A sua conta foi apagada. Feche os outros separadores do Calendário: a cópia deste aparelho apaga-se quando voltar a abrir a app.');
      location.replace(location.pathname + location.search);
      return null;
    }
    if (falha) {
      return {
        erro: falha?.bloqueada
          ? 'Não foi possível apagar os dados deste aparelho: o Calendário está aberto noutro separador. Feche-o e recarregue esta página.'
          : 'Não foi possível apagar os dados deste aparelho. Recarregue a página e tente outra vez.',
      };
    }
    if (contaApagada) guardarAvisoEntrada('A sua conta foi apagada.');
    // Só depois de apagar: se apagar falhar, a sessão continua (não fica uma cópia sem dona).
    if (!demo) {
      // Este aparelho deixa de receber os lembretes desta conta.
      if (!contaApagada) await desligarLembretes();
      try { await estado.remoto?.cliente?.auth?.signOut?.({ scope: 'local' }); } catch { /* sem rede: basta apagar */ }
      localStorage.removeItem(SESSAO);
      localStorage.removeItem(DONO);
      localStorage.removeItem(NOVA_SENHA);
      if (mudarLigacao) {
        localStorage.removeItem(CONFIG);
        try { sessionStorage.setItem(LIGAR, '1'); } catch { /* sem sessionStorage: usa o projeto por omissão */ }
      }
    }
    location.replace(demo ? location.pathname : location.pathname + location.search);
    return null;
  } finally {
    aSair = false;
  }
}

// ---------- Shell e navegação ----------

const SECOES = [
  ['mes', 'Mês'],
  ['ano', 'Ano'],
  ['notas', 'Notas'],
  ['definicoes', 'Definições'],
];

let principal;
let conteudo;
let zonaSync;
let erroSync = null;
let semRede = false; // a última sincronização falhou por falta de rede
let mesVisto = null; // { ano, mes } do último mês mostrado
let avisoApp = ''; // mensagem ao abrir a app ("Palavra-passe alterada."); sai ao mudar de secção
let anoVisto = null; // ano da última vista de ano

function montarShell() {
  const links = SECOES.map(([id, nome]) => `<a href="#${id}" data-secao="${id}">${nome}</a>`).join('');
  raiz.innerHTML = `<a class="saltar" href="#conteudo">Saltar para o conteúdo</a><div class="app">
    <nav class="lateral" aria-label="Secções"><div class="marca"><img class="marca-icone" src="icones/icone.svg" alt="" width="32" height="32"><span>Calendário${demo ? '<small>Dados de exemplo</small>' : ''}</span></div>${links}${atribuicaoMealheiro('mealheiro-lateral')}</nav>
    <main class="principal">
      ${demo ? '<p class="etiqueta-demo">Dados de exemplo</p>' : ''}
      <div class="sync" role="status"></div>
      ${avisoApp ? '<p class="aviso-app" role="status"></p>' : ''}
      <div class="conteudo" id="conteudo"></div>
    </main>
    <nav class="separadores" aria-label="Secções">${links}</nav>
  </div>`;
  principal = raiz.querySelector('.principal');
  conteudo = raiz.querySelector('.conteudo');
  zonaSync = raiz.querySelector('.sync');
  zonaSync.addEventListener('click', acoesSync);
  // A região role=status existe vazia antes do texto, para o leitor de ecrã o anunciar.
  const aviso = raiz.querySelector('.aviso-app');
  if (aviso) {
    const texto = avisoApp;
    avisoApp = '';
    setTimeout(() => { aviso.textContent = texto; }, 100);
  }
  raiz.addEventListener('click', (e) => {
    if (e.target.closest('a.saltar')) {
      e.preventDefault();
      conteudo.querySelector('h1')?.focus();
      return;
    }
    const a = e.target.closest('a[data-secao]');
    if (!a) return;
    e.preventDefault();
    // Tocar em "Mês" estando no Mês volta ao mês de hoje.
    const igual = a.dataset.secao === estado.secao;
    const params = igual && a.dataset.secao === 'mes' ? hojeComoMes() : igual && a.dataset.secao === 'ano' ? { ano: hojeComoMes().ano } : undefined;
    irPara(a.dataset.secao, params, { focar: true });
  });
  irPara('mes');
}

function hojeComoMes() {
  const [ano, mes] = estado.hoje().split('-').map(Number);
  return { ano, mes };
}

export function irPara(secao, params, { focar = false } = {}) {
  if (!conteudo) return;
  const secoes = { mes: mostrarMes, ano: mostrarAno, notas: mostrarNotas, definicoes: mostrarDefinicoes };
  const mostrar = secoes[secao];
  if (!mostrar) throw new Error(`secção desconhecida: ${secao}`);
  const mudou = estado.secao !== secao;
  const primeira = estado.secao === null;
  estado.secao = secao;
  for (const a of raiz.querySelectorAll('a[data-secao]')) {
    if (a.dataset.secao === secao) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (mudou && !primeira) raiz.querySelector('.aviso-app')?.remove();
  conteudo.replaceChildren();
  mostrar(conteudo, params ?? {}, secao);
  if (mudou) { principal.scrollTop = 0; scrollTo(0, 0); }
  if (focar) conteudo.querySelector('h1')?.focus({ preventScroll: true });
}

function mostrarMes(el, { ano, mes }) {
  mesVisto = ano && mes ? { ano, mes } : (mesVisto ?? hojeComoMes());
  desenharMes(el, mesVisto);
  garantirAno(mesVisto.ano);
}

function mostrarAno(el, { ano }) {
  anoVisto = ano ?? anoVisto ?? hojeComoMes().ano;
  desenharAno(el, { ano: anoVisto });
  garantirAno(anoVisto);
}

// ---------- Estado da sincronização ----------

const causa = (erro) => erro?.causa ?? erro;
const textoDe = (erro) => String(causa(erro)?.message ?? erro?.message ?? erro ?? '');

// Sem rede: o fetch falha com TypeError ("Failed to fetch" no Chrome, "Load failed" no Safari,
// "NetworkError…" no Firefox); o supabase-js embrulha-o em AuthRetryableFetchError ou numa mensagem.
function erroDeRede(erro) {
  if (globalThis.navigator?.onLine === false) return true;
  const nome = causa(erro)?.name ?? erro?.name;
  if (nome === 'TypeError' || nome === 'AuthRetryableFetchError') return true;
  return /failed to fetch|networkerror|load failed|network request failed/i.test(textoDe(erro));
}

// Sessão expirada ou inválida (PostgREST devolve 401 / PGRST301 / "JWT expired").
function erroDeSessao(erro) {
  const c = causa(erro);
  if (c?.status === 401 || c?.statusCode === 401 || String(c?.statusCode) === '401') return true;
  if (c?.code === 'PGRST301' || c?.code === 'PGRST302') return true;
  return /jwt (expired|malformed)|invalid jwt|invalid refresh token|refresh token not found/i.test(textoDe(erro));
}

// Erros conhecidos do servidor em português; a mensagem original fica como detalhe técnico.
export function explicarErro(erro, envio) {
  const c = causa(erro);
  const m = textoDe(erro);
  const code = String(c?.code ?? '');
  const status = Number(c?.status ?? c?.statusCode ?? 0);
  if (code === '42501' || status === 403 || /permission denied|row-level security/i.test(m)) return 'O servidor não deu permissão para esta operação.';
  if (code === '23505' || /duplicate key/i.test(m)) return 'O servidor já tem um registo igual.';
  if (code === '23503' || /foreign key|nota inexistente/i.test(m)) return 'Esta alteração depende de um registo que o servidor não tem.';
  if (code === '23514' || code === '22P02' || code === '22003' || /check constraint|invalid input|out of range/i.test(m)) return 'O servidor recusou um dos valores desta alteração.';
  if (status === 413 || /maximum allowed size|too large/i.test(m)) return 'O ficheiro é demasiado grande para o servidor.';
  if (/sem ficheiro no aparelho/i.test(m)) return 'O ficheiro deste anexo já não está neste aparelho.';
  if (status >= 500 || /^5\d\d$/.test(code)) return 'O servidor teve um problema. Tente mais tarde.';
  return envio ? 'O servidor recusou a alteração.' : 'O servidor não respondeu como esperado.';
}

const erroDoServidor = (erro) => {
  const c = causa(erro);
  return Number(c?.status ?? c?.statusCode ?? 0) >= 500 || /^5\d\d$/.test(String(c?.code ?? ''));
};

// O que se perde ao descartar uma alteração da fila, em palavras.
export function descreverOp(op) {
  const l = op.linha ?? {};
  switch (op.tabela) {
    case 'dias': return `a marcação de ${dataLonga(l.data)}`;
    case 'anos': return `as definições de ${l.ano}`;
    case 'recibos': return `o recibo de ${nomeMes(l.mes)} de ${l.ano}`;
    case 'licencas': return l.inicio && l.fim ? `a licença de ${dataLonga(l.inicio)} a ${dataLonga(l.fim)}` : 'uma licença';
    case 'pagamentos': return l.data ? `o pagamento de ${dataLonga(l.data)}` : 'um pagamento';
    case 'notas': return 'uma nota nova';
    case 'nota_versoes': return l.data ? `a versão da nota de ${dataLonga(l.data)}` : 'uma versão de uma nota';
    case 'anexos': return `o anexo «${l.nome ?? 'sem nome'}»`;
    default: return 'esta alteração';
  }
}

// Botões do erro de sincronização (a zona é redesenhada; os cliques chegam aqui).
function acoesSync(e) {
  const b = e.target.closest('button');
  if (!b || !zonaSync.contains(b)) return;
  const confirmar = zonaSync.querySelector('.sync-confirmar');
  if (b.classList.contains('tentar')) {
    b.disabled = true;
    estado.sincronizar().finally(() => { if (b.isConnected) b.disabled = false; });
  } else if (b.classList.contains('descartar')) {
    confirmar.hidden = false;
    confirmar.querySelector('.nao').focus();
  } else if (b.classList.contains('nao')) {
    confirmar.hidden = true;
    zonaSync.querySelector('.descartar')?.focus();
  } else if (b.classList.contains('sim')) {
    const op = erroSync?.op;
    if (!op) return;
    b.disabled = true;
    estado.sync.descartar(op.id_local)
      .then(() => { erroSync = null; ultimoSync = ''; mostrarSync(); return estado.sincronizar(); })
      .catch((erro) => { console.error(erro); if (b.isConnected) b.disabled = false; });
  }
}

let ultimoSync = '';
function mostrarSync() {
  if (!zonaSync || !estado.sync) return;
  const n = estado.sync.pendentes();
  const pausa = !erroSync && (semRede || semLigacao()) && !demo;
  const titulo = erroSync ? (erroSync.envio ? 'Há uma alteração que não foi enviada' : 'Não foi possível atualizar os dados') : '';
  const texto = erroSync ? explicarErro(erroSync.erro, erroSync.envio) + (n > 1 ? ` ${n} alterações à espera.` : '') : '';
  const tecnico = erroSync ? textoDe(erroSync.erro) : '';
  const op = erroSync?.op ?? null;
  const chave = `${n}|${pausa}|${titulo}|${texto}|${tecnico}|${op?.id_local ?? ''}`;
  if (chave === ultimoSync) return; // não fecha o detalhe aberto a cada mudança
  ultimoSync = chave;
  if (erroSync) {
    // Um erro do servidor (não 5xx) volta a acontecer sempre: a pessoa pode descartar essa alteração.
    const descartavel = op && !erroDoServidor(erroSync.erro);
    zonaSync.innerHTML = `<details><summary></summary><p></p><p class="tecnico"></p>
      <div class="sync-acoes"><button type="button" class="botao-sec tentar">Tentar outra vez</button>${descartavel ? '<button type="button" class="botao-sec perigo descartar">Descartar esta alteração</button>' : ''}</div>
      <div class="sync-confirmar" hidden><p></p><div class="sync-acoes"><button type="button" class="botao-sec perigo sim">Sim, descartar</button><button type="button" class="botao-sec nao">Cancelar</button></div></div>
    </details>`;
    zonaSync.querySelector('summary').textContent = titulo;
    zonaSync.querySelector('p').textContent = texto;
    zonaSync.querySelector('.tecnico').textContent = `Detalhe técnico: ${tecnico}`;
    if (descartavel) zonaSync.querySelector('.sync-confirmar p').textContent = `Descartar ${descreverOp(op)}? A alteração perde-se e fica o que está no servidor.`;
  } else if (n > 0 || pausa) {
    const pendentes = n === 0 ? '' : n === 1 ? '1 alteração por enviar' : `${n} alterações por enviar`;
    zonaSync.innerHTML = `<span class="pendentes"></span>`;
    zonaSync.firstChild.textContent = [pausa && 'Sem rede: sincronização em pausa', pendentes].filter(Boolean).join(' · ');
  } else {
    zonaSync.textContent = '';
  }
}

arrancar().catch((erro) => {
  console.error(erro);
  raiz.innerHTML = '<main class="entrada"><div class="entrada-caixa vidro"><h1>Não foi possível abrir</h1>'
    + '<p class="explica">Feche e volte a abrir a app. Se o problema continuar, apague os dados deste site nas definições do navegador.</p></div></main>';
});
