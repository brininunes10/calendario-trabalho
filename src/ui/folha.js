// Folha: sobe de baixo no telemóvel (< 900 px), painel à direita no computador.
// Fecha com Esc, com o botão, ao tocar fora e (no telemóvel) ao arrastar para baixo.
// Com alterações por guardar (sujo()), esses gestos perguntam antes "Descartar as alterações?".

const FECHAR = '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="14" fill="currentColor" opacity=".12"/>'
  + '<path d="M10.5 10.5l9 9m0-9l-9 9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const telemovel = () => !matchMedia('(min-width: 900px)').matches;

let n = 0;
const abertas = [];

// aoFechar: chamado uma vez, quando a folha fecha (botão, Esc, fundo, arrastar ou fechar()).
// devolverFoco: quando o elemento que abriu a folha já não existe (o ecrã foi redesenhado),
// diz onde pôr o foco ao fechar.
// sujo: () => true quando há alterações por guardar; fechar() (depois de guardar) não pergunta.
export function abrirFolha(conteudo, { titulo = '', aoFechar = null, devolverFoco = null, sujo = null } = {}) {
  const anterior = document.activeElement;
  const id = `folha-titulo-${++n}`;

  const fundo = document.createElement('div');
  fundo.className = 'folha-fundo';

  const folha = document.createElement('section');
  folha.className = 'folha';
  folha.setAttribute('role', 'dialog');
  folha.setAttribute('aria-modal', 'true');
  folha.setAttribute('aria-labelledby', id);
  folha.tabIndex = -1;
  folha.innerHTML = `<div class="folha-pega" aria-hidden="true"></div>
    <header class="folha-topo"><h2 id="${id}"></h2><button type="button" class="folha-fechar" aria-label="Fechar">${FECHAR}</button></header>
    <div class="folha-descartar" role="group" aria-labelledby="${id}-descartar" hidden>
      <p id="${id}-descartar">Descartar as alterações?</p>
      <div class="folha-descartar-botoes"><button type="button" class="botao-sec perigo descartar">Descartar</button><button type="button" class="botao-sec continuar">Continuar a editar</button></div>
    </div>
    <div class="folha-corpo"></div>`;
  folha.querySelector('h2').textContent = titulo;
  folha.querySelector('.folha-corpo').append(conteudo);

  const app = document.getElementById('app');
  if (app) app.inert = true;
  document.body.append(fundo, folha);
  abertas.push(folha);
  // Força o estilo inicial antes de abrir, para haver transição.
  folha.getBoundingClientRect();
  fundo.classList.add('aberta');
  folha.classList.add('aberta');
  folha.focus({ preventScroll: true });

  let fechada = false;
  function fechar() {
    if (fechada) return;
    fechada = true;
    document.removeEventListener('keydown', teclas, true);
    abertas.splice(abertas.indexOf(folha), 1);
    if (app && !abertas.length) app.inert = false;
    folha.classList.remove('aberta');
    fundo.classList.remove('aberta');
    folha.style.transform = '';
    const tirar = () => { folha.remove(); fundo.remove(); };
    if (semMovimento()) tirar();
    else {
      folha.addEventListener('transitionend', tirar, { once: true });
      setTimeout(tirar, 400); // se a transição não chegar a acontecer
    }
    if (anterior?.isConnected) anterior.focus({ preventScroll: true });
    else if (devolverFoco) { try { devolverFoco(); } catch (erro) { console.error(erro); } }
    try { aoFechar?.(); } catch (erro) { console.error(erro); }
  }

  // Gestos da pessoa (Esc, botão, fundo, arrastar): com alterações por guardar, pergunta primeiro.
  // Devolve true se fechou.
  const pergunta = folha.querySelector('.folha-descartar');
  function pedirFechar() {
    let comAlteracoes = false;
    try { comAlteracoes = Boolean(sujo?.()); } catch (erro) { console.error(erro); }
    if (!comAlteracoes) { fechar(); return true; }
    pergunta.hidden = false;
    pergunta.querySelector('.continuar').focus({ preventScroll: true });
    return false;
  }
  function continuar() {
    pergunta.hidden = true;
    folha.focus({ preventScroll: true });
  }
  pergunta.querySelector('.continuar').addEventListener('click', continuar);
  pergunta.querySelector('.descartar').addEventListener('click', fechar);

  function teclas(e) {
    if (abertas.at(-1) !== folha) return; // só a de cima responde
    if (e.key === 'Escape') { e.preventDefault(); if (pergunta.hidden) pedirFechar(); else continuar(); return; }
    if (e.key !== 'Tab') return;
    // Foco preso dentro da folha.
    const els = [...folha.querySelectorAll(FOCAVEIS)].filter((el) => el.offsetParent !== null);
    if (!els.length) { e.preventDefault(); return; }
    const [primeiro, ultimo] = [els[0], els.at(-1)];
    if (e.shiftKey && (document.activeElement === primeiro || document.activeElement === folha)) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  }
  document.addEventListener('keydown', teclas, true);
  folha.querySelector('.folha-fechar').addEventListener('click', pedirFechar);
  fundo.addEventListener('click', (e) => {
    if (!pedirFechar() || telemovel() || abertas.length) return;
    // Computador: o painel não tapa a grelha; um clique noutro dia fecha este e abre esse.
    fundo.style.pointerEvents = 'none';
    const alvo = document.elementFromPoint(e.clientX, e.clientY)?.closest('.grelha [data-data]');
    if (alvo) { alvo.focus({ preventScroll: true }); alvo.click(); }
  });
  arrastarParaFechar(folha, pedirFechar);

  return { fechar, pedirFechar, elemento: folha };
}

// Retrato dos campos de um formulário (para saber se mudou desde que a folha abriu).
export function retrato(form) {
  return JSON.stringify([...form.elements].filter((e) => e.name).map((e) => {
    if (e.type === 'file') return e.files?.length ?? 0;
    if (e.type === 'checkbox' || e.type === 'radio') return e.checked;
    return e.value;
  }));
}

// Arrastar a pega ou o topo para baixo: passa de 100 px, ou um gesto rápido, fecha.
function arrastarParaFechar(folha, fechar) {
  let inicio = null;
  let ultimo = null;

  const zonas = [folha.querySelector('.folha-pega'), folha.querySelector('.folha-topo')];
  for (const zona of zonas) {
    zona.addEventListener('pointerdown', (e) => {
      if (!telemovel() || e.button !== 0 || e.target.closest('button')) return;
      inicio = { y: e.clientY, t: e.timeStamp };
      ultimo = inicio;
      zona.setPointerCapture(e.pointerId);
      folha.classList.add('a-arrastar');
    });
    zona.addEventListener('pointermove', (e) => {
      if (!inicio) return;
      ultimo = { y: e.clientY, t: e.timeStamp, antes: ultimo };
      const dy = Math.max(0, e.clientY - inicio.y);
      folha.style.transform = `translateY(${dy}px)`;
    });
    const largar = (e) => {
      if (!inicio) return;
      const dy = e.clientY - inicio.y;
      const antes = ultimo?.antes ?? inicio;
      const velocidade = (ultimo.y - antes.y) / Math.max(1, ultimo.t - antes.t); // px/ms
      inicio = null;
      folha.classList.remove('a-arrastar');
      // Se não fechar (alterações por guardar), a folha volta ao sítio.
      if (!((dy > 100 || (dy > 30 && velocidade > 0.5)) && fechar())) folha.style.transform = '';
    };
    zona.addEventListener('pointerup', largar);
    zona.addEventListener('pointercancel', () => { if (inicio) { inicio = null; folha.classList.remove('a-arrastar'); folha.style.transform = ''; } });
  }
}
