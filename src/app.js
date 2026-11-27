// Arranque e shell da app: configuração, sessão, sincronização e navegação entre secções.
//
// ?demo                → dados inventados, sem rede e sem configuração (base própria no aparelho)
// ?hoje=AAAA-MM-DD     → fixa o dia de hoje (demonstração e capturas)
// #config=<base64>     → {url, chave} do Supabase; guarda-se e sai logo da barra de endereço

import { abrir } from './dados/local.js';
import { criarSync, ctxDe } from './dados/sync.js';
import { criarRemoto } from './dados/remoto.js';
import { criarDemo } from './dados/demo.js';
import { nomeMes } from './logica/formato.js';
import { mostrarLigar, mostrarEntrar, configValida } from './ui/entrar.js';

const CONFIG = 'ponto-config';
const SESSAO = 'ponto-sessao'; // a mesma chave que o remoto.js dá ao supabase-js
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
  hoje: () => hojeFixo ?? hojeLocal(),
  ctx: () => ctxDe(estado.local),
  // Envia a fila e lê o servidor; atualiza o aviso do cabeçalho. Os ecrãs chamam isto depois de gravar.
  sincronizar: async () => {
    if (!estado.sync) return { enviadas: 0, falhadas: 0 };
    let r = await estado.sync.sincronizar();
    // Um pedido feito a meio de outra sincronização junta-se a ela; o que entrou na fila entretanto vai agora.
    if (!r.falhadas && estado.sync.pendentes() > 0) r = await estado.sync.sincronizar();
    erroSync = r.falhadas && r.erro && !erroDeRede(r.erro) ? r.erro : null;
    mostrarSync();
    return r;
  },
};

// ---------- Configuração ----------

const lerJson = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

function guardarConfig(c) {
  const antes = lerJson(CONFIG);
  // Outro projeto: a sessão do anterior deixa de servir.
  if (antes && (antes.url !== c.url || antes.chave !== c.chave)) localStorage.removeItem(SESSAO);
  localStorage.setItem(CONFIG, JSON.stringify(c));
}

// Lê #config=<base64 de {url, chave}>, guarda e limpa a barra de endereço. Devolve um erro, se houver.
function configDoFragmento() {
  if (!location.hash.startsWith('#config=')) return '';
  const b64 = decodeURIComponent(location.hash.slice('#config='.length)).replace(/-/g, '+').replace(/_/g, '/');
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const texto = new TextDecoder().decode(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));
    const c = configValida(JSON.parse(texto));
    if (!c) throw new Error('inválida');
    guardarConfig(c);
    return '';
  } catch {
    return 'A ligação de configuração não é válida. Escreva o endereço e a chave.';
  }
}

// ---------- Arranque ----------

const raiz = document.getElementById('app');

async function arrancar() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  if (demo) {
    estado.local = await abrir(BASE_DEMO);
    estado.remoto = criarDemo();
  } else {
    let erroConfig = configDoFragmento();
    for (;;) {
      let config = configValida(lerJson(CONFIG));
      if (!config) {
        config = await mostrarLigar(raiz, { erro: erroConfig });
        erroConfig = '';
        guardarConfig(config);
      }
      try {
        estado.remoto = await criarRemoto(config);
      } catch {
        raiz.innerHTML = '';
        await mostrarLigar(raiz, { erro: 'Não foi possível abrir a ligação ao Supabase. Confirme a internet e os dados.' })
          .then(guardarConfig);
        continue;
      }
      const auth = estado.remoto.cliente.auth;
      const { data } = await auth.getSession().catch(() => ({ data: {} }));
      if (data?.session) break;
      try {
        await mostrarEntrar(raiz, auth);
        break;
      } catch {
        // "Mudar a ligação ao Supabase"
        localStorage.removeItem(CONFIG);
        localStorage.removeItem(SESSAO);
      }
    }
    estado.local = await abrir(BASE);
  }

  estado.sync = criarSync(estado.local, estado.remoto);
  montarShell();
  estado.sync.aoMudar(mostrarSync);
  await estado.sync.pronto;
  mostrarSync();
  estado.sincronizar();
  // Também ao voltar à app e ao recuperar a rede.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') estado.sincronizar(); });
  addEventListener('online', () => estado.sincronizar());
}

// ---------- Shell e navegação ----------

const SECOES = [
  ['mes', 'Mês'],
  ['ano', 'Ano'],
  ['notas', 'Notas'],
  ['definicoes', 'Definições'],
];

const SETA = (d) => `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

let principal;
let conteudo;
let zonaSync;
let erroSync = null;
let mesVisto = null; // { ano, mes } do último mês mostrado

function montarShell() {
  const links = SECOES.map(([id, nome]) => `<a href="#${id}" data-secao="${id}">${nome}</a>`).join('');
  raiz.innerHTML = `<div class="app">
    <nav class="lateral" aria-label="Secções"><div class="marca">Ponto${demo ? '<small>Dados de exemplo</small>' : ''}</div>${links}</nav>
    <main class="principal">
      <div class="sync" role="status"></div>
      <div class="conteudo"></div>
    </main>
    <nav class="separadores" aria-label="Secções">${links}</nav>
  </div>`;
  principal = raiz.querySelector('.principal');
  conteudo = raiz.querySelector('.conteudo');
  zonaSync = raiz.querySelector('.sync');
  raiz.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-secao]');
    if (!a) return;
    e.preventDefault();
    // Tocar em "Mês" estando no Mês volta ao mês de hoje.
    const params = a.dataset.secao === 'mes' && estado.secao === 'mes' ? hojeComoMes() : undefined;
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
  const secoes = { mes: mostrarMes, ano: porFazer, notas: porFazer, definicoes: porFazer };
  const mostrar = secoes[secao];
  if (!mostrar) throw new Error(`secção desconhecida: ${secao}`);
  const mudou = estado.secao !== secao;
  estado.secao = secao;
  for (const a of raiz.querySelectorAll('a[data-secao]')) {
    if (a.dataset.secao === secao) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  conteudo.replaceChildren();
  mostrar(conteudo, params ?? {}, secao);
  if (mudou) { principal.scrollTop = 0; scrollTo(0, 0); }
  if (focar) conteudo.querySelector('h1')?.focus({ preventScroll: true });
}

function mostrarMes(el, { ano, mes }) {
  mesVisto = ano && mes ? { ano, mes } : (mesVisto ?? hojeComoMes());
  const { ano: a, mes: m } = mesVisto;
  el.innerHTML = `<header class="topo">
      <h1 tabindex="-1">${capital(nomeMes(m))} <span>${a}</span></h1>
      <div class="setas">
        <button type="button" aria-label="Mês anterior" data-passo="-1">${SETA('M11 4L6 9l5 5')}</button>
        <button type="button" aria-label="Mês seguinte" data-passo="1">${SETA('M7 4l5 5-5 5')}</button>
      </div>
    </header>
    <div class="mes-corpo"></div>`;
  for (const b of el.querySelectorAll('[data-passo]')) {
    b.addEventListener('click', () => {
      const i = a * 12 + (m - 1) + Number(b.dataset.passo);
      irPara('mes', { ano: Math.floor(i / 12), mes: (i % 12) + 1 });
    });
  }
}

function porFazer(el, _params, secao) {
  const nome = SECOES.find(([id]) => id === secao)[1];
  el.innerHTML = `<header class="topo"><h1 tabindex="-1">${nome}</h1></header><p class="por-fazer">Ainda não disponível.</p>`;
}

// ---------- Estado da sincronização ----------

function erroDeRede(erro) {
  if (globalThis.navigator?.onLine === false) return true;
  return /failed to fetch|networkerror|network request failed|load failed|fetch/i.test(String(erro?.message ?? erro));
}

let ultimoSync = '';
function mostrarSync() {
  if (!zonaSync || !estado.sync) return;
  const n = estado.sync.pendentes();
  const detalhe = erroSync ? `${erroSync.message ?? erroSync}${n > 1 ? ` · ${n} alterações à espera` : ''}` : '';
  const chave = `${n}|${detalhe}`;
  if (chave === ultimoSync) return; // não fecha o detalhe aberto a cada mudança
  ultimoSync = chave;
  if (erroSync) {
    zonaSync.innerHTML = '<details><summary>Há uma alteração que não foi enviada</summary><p></p></details>';
    zonaSync.querySelector('p').textContent = detalhe;
  } else if (n > 0) {
    zonaSync.innerHTML = `<span class="pendentes">${n === 1 ? '1 alteração por enviar' : `${n} alterações por enviar`}</span>`;
  } else {
    zonaSync.textContent = '';
  }
}

arrancar().catch((erro) => {
  console.error(erro);
  raiz.innerHTML = '<main class="entrada"><div class="entrada-caixa vidro"><h1>Não foi possível abrir</h1>'
    + '<p class="explica">Feche e volte a abrir a app. Se continuar, apague os dados do site no browser.</p></div></main>';
});
