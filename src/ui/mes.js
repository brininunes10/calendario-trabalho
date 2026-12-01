// Vista do mês. Telemóvel (versão B): resumo em vidro, grelha compacta (só o número), notas do mês.
// Computador (versão A, ≥ 900 px): grelha grande com o tipo em cada dia; à direita resumo, notas e ano.

import { estado, irPara } from '../app.js';
import { diasDoMes, diaDaSemana } from '../logica/datas.js';
import { tipoEfetivo, configAno } from '../logica/dias.js';
import { totaisMes, totaisAno, comparacaoRecibo, pagamentosDoMes } from '../logica/totais.js';
import { comProposta } from '../logica/anos.js';
import { euros, nomeMes, nomeDia, diaEMes, numeroDias } from '../logica/formato.js';
import { abrirDia } from './dia.js';
import { abrirRecibo } from './recibo.js';
import { esc, aparencia, lerNotas, cartaoNota, linhaLicenca, linhaBanco } from './util.js';
import { bancoDeHoras } from '../logica/horas.js';

const SETA = (d) => `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
let focarDia = null; // número do dia a focar no próximo desenho da grelha (teclas ← →)
const MUDOU_MS = 200; // a duração de .dia.mudou em estilos/mes.css
let entrada = 0; // -1 ou 1: o mês novo entra do lado da seta (só no primeiro desenho)
const dias = (n) => (Math.abs(n) === 1 ? `${n} dia` : `${n} dias`);
const LIMITE_NOTAS = 8; // no Mês, as mais recentes; as outras no ecrã Notas

export function mostrarMes(el, { ano, mes }) {
  const chave = `${ano}-${String(mes).padStart(2, '0')}`;
  el.innerHTML = `<div class="mes">
    <header class="topo">
      <h1 tabindex="-1">${capital(nomeMes(mes))} <span>${ano}</span></h1>
      <div class="setas">
        <button type="button" aria-label="Mês anterior" data-passo="-1">${SETA('M11 4L6 9l5 5')}</button>
        <button type="button" aria-label="Mês seguinte" data-passo="1">${SETA('M7 4l5 5-5 5')}</button>
      </div>
    </header>
    <div class="calendario">
      <div class="semana" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<span>${nomeDia(i)}</span>`).join('')}</div>
      <div class="grelha" data-mes="${chave}" data-pronta="não" aria-label="Dias de ${nomeMes(mes)}" role="group"></div>
      <ul class="legenda" aria-label="Legenda">
        <li><i class="trabalho"></i>Trabalho</li><li><i class="fer">F</i>Férias</li><li><i class="lic">L</i>Licença</li>
        <li><i class="tl">TL</i>Trabalho na licença</li><li><i class="hol">Fer</i>Feriado</li><li><i class="we"></i>Fim de semana</li><li><i class="fa">Fa</i>Falta</li><li><i class="fer meio">½</i>Meio dia</li>
      </ul>
    </div>
    <div class="mes-lado">
      <section class="resumo vidro" aria-label="Resumo de ${nomeMes(mes)}"></section>
      <section class="notas-mes-bloco" aria-labelledby="notas-mes-titulo">
        <h2 id="notas-mes-titulo">Notas do mês</h2>
        <div class="notas-mes"></div>
      </section>
      <section class="resumo-ano vidro" aria-label="Resumo de ${ano}"></section>
    </div>
  </div>`;

  for (const b of el.querySelectorAll('[data-passo]')) {
    b.addEventListener('click', () => {
      const i = ano * 12 + (mes - 1) + Number(b.dataset.passo);
      entrada = Number(b.dataset.passo);
      irPara('mes', { ano: Math.floor(i / 12), mes: (i % 12) + 1 });
    });
  }
  el.querySelector('.grelha').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-data]');
    if (b) abrirDia(b.dataset.data);
  });

  // Redesenha quando os dados mudam (gravar, sincronizar); pára quando o mês sai do ecrã.
  let vez = 0;
  let agendado = false;
  const agendar = () => {
    if (!el.contains(raiz)) { parar(); return; }
    if (agendado) return;
    agendado = true;
    queueMicrotask(() => { agendado = false; desenhar(); });
  };
  const raiz = el.querySelector('.mes');
  let lado = entrada; // lido uma vez: os redesenhos seguintes não animam
  entrada = 0;
  const parar = estado.sync.aoMudar(agendar);
  estado.leitura?.then(agendar);

  async function desenhar() {
    const minha = ++vez;
    const hoje = estado.hoje();
    const [lido, notas, notasAno] = await Promise.all([estado.ctx(), lerNotas({ mes: chave }), lerNotas({ ano })]);
    if (minha !== vez || !el.contains(raiz)) return;
    // Ano sem linha: os valores propostos, como nas Definições (não se grava nada).
    const ctx = comProposta(ano, lido, hoje);
    const grelha = raiz.querySelector('.grelha');
    desenharGrelha(grelha, ano, mes, ctx, notas, hoje);
    if (lado) {
      // O mês novo entra do lado da seta (estilos/mes.css, .grelha[data-entrada]).
      grelha.dataset.entrada = lado > 0 ? 'seguinte' : 'anterior';
      grelha.addEventListener('animationend', () => delete grelha.dataset.entrada, { once: true });
      lado = 0;
    }
    desenharResumo(raiz.querySelector('.resumo'), ano, mes, ctx, hoje, bancoDeHoras(notas, ctx));
    // Na lista do mês, por ordem do calendário.
    desenharNotas(raiz.querySelector('.notas-mes'), notas, chave, mes);
    desenharAno(raiz.querySelector('.resumo-ano'), ano, ctx, hoje, bancoDeHoras(notasAno, ctx));
  }
  desenhar();
}

function desenharGrelha(grelha, ano, mes, ctx, notas, hoje) {
  const comNota = new Set(notas.map((n) => n.data));
  const lista = diasDoMes(ano, mes);
  const vazios = diaDaSemana(lista[0]);
  let html = '<span class="vazio" aria-hidden="true"></span>'.repeat(vazios);
  for (const data of lista) {
    const e = tipoEfetivo(data, ctx);
    const a = aparencia(e);
    const nota = comNota.has(data);
    const classes = ['dia', a.classe];
    if (data === hoje) classes.push('hoje');
    if (data > hoje) classes.push('futuro');
    const rotulo = [diaEMes(data), a.nome, nota && 'com nota'].filter(Boolean).join(', ');
    html += `<button type="button" class="${classes.join(' ')}" data-data="${data}" aria-label="${esc(rotulo)}"${data === hoje ? ' aria-current="date"' : ''}>`
      + `<span class="n" aria-hidden="true">${Number(data.slice(8))}</span>`
      + (a.rotulo ? `<span class="rotulo" aria-hidden="true">${esc(a.rotulo)}</span>` : '')
      + (a.letra ? `<span class="marca" aria-hidden="true">${a.letra}</span>` : '')
      + (nota ? '<span class="ponto" aria-hidden="true"></span>' : '')
      + '</button>';
  }
  // O dia com foco continua com foco depois de redesenhar; depois de ← → com foco num dia, o mesmo número.
  let focado = grelha.contains(document.activeElement) ? document.activeElement.dataset.data : null;
  if (focarDia) { focado = lista[Math.min(focarDia, lista.length) - 1]; focarDia = null; }
  // Os dias que mudaram de tipo desde o último desenho deste mês (gravar, sincronizar) assinalam a mudança
  // (.mudou, 200 ms). Um redesenho a meio (a sincronização logo a seguir) continua a animação onde ia.
  const antes = new Map([...grelha.querySelectorAll('[data-data]')].map((b) => [b.dataset.data, b.className.replace(/\s*mudou\b/, '')]));
  const agora = performance.now();
  const mudados = (grelha.mudados ??= new Map());
  grelha.innerHTML = html;
  for (const b of grelha.querySelectorAll('[data-data]')) {
    const c = antes.get(b.dataset.data);
    if (c !== undefined && c !== b.className) mudados.set(b.dataset.data, agora);
    const desde = agora - (mudados.get(b.dataset.data) ?? -Infinity);
    if (desde < MUDOU_MS) {
      b.classList.add('mudou');
      if (desde > 0) b.style.animationDelay = `-${Math.round(desde)}ms`;
    } else mudados.delete(b.dataset.data);
  }
  if (focado) grelha.querySelector(`[data-data="${focado}"]`)?.focus({ preventScroll: true });
  grelha.dataset.pronta = estado.lido ? 'sim' : 'não';
}

// Frase da comparação com o recibo, sem juízo. Cada número de dias leva o seu próprio valor
// (dias × valor diário); se o valor escrito no recibo não bater com os dias pagos, isso vai numa frase à parte.
export function fraseRecibo(c, mes, valorDiario) {
  const n = Math.abs(c.diferencaDias);
  const dosDias = euros(n * valorDiario);
  if (c.estado === 'sem_recibo') {
    const fim = c.diferencaDias > 0 ? `mais ${dias(n)} do que os trabalhados` : c.diferencaDias < 0 ? `menos ${dias(n)} do que os trabalhados` : 'tantos como os dias trabalhados';
    return `O recibo de ${nomeMes(mes)} ainda não foi registado. Pelo calendário, a empresa deve pagar `
      + `<strong>${dias(c.diasEsperados)} (${euros(c.esperadoCent)})</strong>, ${fim}.`;
  }
  let frase;
  if (c.estado === 'pago_a_mais') frase = `Pago a mais: <strong>${dias(n)} (${dosDias})</strong>. Pode vir a ser descontado.`;
  else if (c.estado === 'pago_a_menos') frase = `Pago a menos: <strong>${dias(n)} (${dosDias})</strong>.`;
  else frase = `O recibo bate certo com os ${dias(c.diasEsperados)} trabalhados.`;
  const dosPagos = c.diasPagos * valorDiario;
  const desvio = c.pagoCent - dosPagos;
  if (desvio) {
    frase += ` O valor no recibo (${euros(c.pagoCent)}) tem ${euros(Math.abs(desvio))} ${desvio > 0 ? 'a mais' : 'a menos'}`
      + ` do que ${dias(c.diasPagos)} × ${euros(valorDiario)}.`;
  }
  return frase;
}

function desenharResumo(caixa, ano, mes, ctx, hoje, banco) {
  const tm = totaisMes(ano, mes, ctx, hoje);
  const valor = configAno(ano, ctx).valor_diario_cent;
  const recibo = ctx.recibos.get(`${ano}-${String(mes).padStart(2, '0')}`) ?? null;
  const c = comparacaoRecibo(tm, recibo, valor);
  const naLicenca = linhaLicenca(tm.trabalhadosNaLicenca, pagamentosDoMes(ano, mes, ctx));
  // O botão do recibo pode ter o foco (ao voltar da folha): continua com ele depois de redesenhar.
  const tinhaFoco = caixa.contains(document.activeElement);
  caixa.innerHTML = `<div class="numeros">
      <div class="numero"><b>${tm.trabalhados}</b><span>trabalhados</span></div>
      <div class="numero"><b>${tm.uteisCalendario}</b><span>dias úteis</span></div>
      <div class="numero"><b>${recibo ? recibo.dias_pagos : '—'}</b><span>pagos no recibo</span></div>
    </div>
    <div class="subsidio"><span>Subsídio de alimentação</span><b>${euros(tm.subsidioCent)}</b></div>
    <p class="diferenca">${fraseRecibo(c, mes, valor)}</p>
    ${naLicenca}
    ${linhaBanco(banco, 'Banco de horas do mês')}
    ${configAno(ano, ctx).concelho ? '' : `<p class="sem-concelho">Escolha o seu concelho nas <a href="#definicoes" class="ir-concelho">Definições</a> para contar o feriado municipal.</p>`}
    <button type="button" class="botao-sec botao-recibo">${recibo ? 'Alterar recibo' : 'Registar recibo'}</button>`;
  const botao = caixa.querySelector('.botao-recibo');
  botao.addEventListener('click', () => abrirRecibo(ano, mes));
  caixa.querySelector('.ir-concelho')?.addEventListener('click', (e) => {
    e.preventDefault();
    irPara('definicoes', { ano, foco: 'concelho' });
  });
  caixa.querySelector('.ir-horario')?.addEventListener('click', (e) => {
    e.preventDefault();
    irPara('definicoes', { ano, foco: 'horario' });
  });
  if (tinhaFoco) botao.focus({ preventScroll: true });
}

// notas: da mais recente para a mais antiga. Mostra as mais recentes, por ordem do calendário.
function desenharNotas(caixa, notas, chave, mes) {
  caixa.replaceChildren(...notas.slice(0, LIMITE_NOTAS).reverse().map(cartaoNota));
  if (!notas.length) caixa.innerHTML = '<p class="vazio-texto">Sem notas neste mês.</p>';
  if (notas.length > LIMITE_NOTAS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'botao-sec ver-todas';
    b.textContent = `Ver as ${notas.length} notas de ${nomeMes(mes)}`;
    b.addEventListener('click', () => irPara('notas', { mes: chave }, { focar: true }));
    caixa.append(b);
  }
}

function desenharAno(caixa, ano, ctx, hoje, banco) {
  const t = totaisAno(ano, ctx, hoje);
  caixa.innerHTML = `<h2>${ano}</h2>
    <div class="numeros">
      <div class="numero"><b>${t.trabalhados}</b><span>dias trabalhados</span></div>
      <div class="numero"><b>${numeroDias(t.feriasPorGozar)}</b><span>férias por gozar</span></div>
      <div class="numero"><b>${t.licenca}</b><span>dias de licença</span></div>
    </div>
    <div class="subsidio"><span>Subsídio no ano</span><b>${euros(t.subsidioCent)}</b></div>
    ${banco.contadas || banco.consultas ? linhaBanco(banco, 'Banco de horas no ano') : ''}`;
}

// Teclas ← → mudam de mês (sem folha aberta e fora de campos de texto).
document.addEventListener('keydown', (e) => {
  if (estado.secao !== 'mes' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
  if (document.querySelector('.folha') || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (e.target.closest?.('[role="region"]')) return; // uma região que desliza usa as setas
  const b = document.querySelector(`.mes [data-passo="${e.key === 'ArrowLeft' ? -1 : 1}"]`);
  if (!b) return;
  e.preventDefault();
  // Com o foco num dia, o mesmo número (ou o último do mês) fica com o foco no mês novo.
  const dia = document.activeElement?.closest?.('.grelha [data-data]');
  // Duas teclas seguidas: a grelha nova ainda não foi desenhada (foco no body); o pedido anterior mantém-se.
  if (dia) focarDia = Number(dia.dataset.data.slice(8));
  else if (document.activeElement && document.activeElement !== document.body) focarDia = null;
  b.click();
});
