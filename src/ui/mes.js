// Vista do mês. Telemóvel (versão B): resumo em vidro, grelha compacta (só o número), notas do mês.
// Computador (versão A, ≥ 900 px): grelha grande com o tipo em cada dia; à direita resumo, notas e ano.

import { estado, irPara } from '../app.js';
import { diasDoMes, diaDaSemana } from '../logica/datas.js';
import { tipoEfetivo, configAno } from '../logica/dias.js';
import { totaisMes, totaisAno, comparacaoRecibo } from '../logica/totais.js';
import { notasAtuais, TIPOS_NOTA } from '../logica/notas.js';
import { euros, nomeMes, nomeDia, diaEMes } from '../logica/formato.js';
import { abrirDia } from './dia.js';
import { abrirRecibo } from './recibo.js';
import { abrirNota } from './nota.js';

const SETA = (d) => `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dias = (n) => (Math.abs(n) === 1 ? `${n} dia` : `${n} dias`);

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Aparência e nome de cada tipo efetivo. O feriado diz o nome do feriado.
export function aparencia(e) {
  if (e.tipo === 'trabalho' && e.naLicenca) return { classe: 'tl', nome: 'Trabalho na licença', rotulo: 'Trabalho na licença' };
  switch (e.tipo) {
    case 'trabalho': return { classe: 'trabalho', nome: 'Trabalho', rotulo: '' };
    case 'ferias': return { classe: 'fer', nome: 'Férias', rotulo: 'Férias' };
    case 'licenca': return { classe: 'lic', nome: 'Licença', rotulo: 'Licença' };
    case 'feriado': return { classe: 'hol', nome: e.feriado ? `Feriado, ${e.feriado}` : 'Feriado', rotulo: e.feriado ?? 'Feriado' };
    case 'falta': return { classe: 'fa', nome: 'Falta', rotulo: 'Falta' };
    case 'fim_de_semana': return { classe: 'we', nome: 'Fim de semana', rotulo: '' };
    default: return { classe: 'fora', nome: 'Antes do início', rotulo: '' };
  }
}

// Notas atuais (não arquivadas) de um mês 'AAAA-MM' ou de um dia, com o número de anexos.
export async function lerNotas({ mes, data }) {
  const [notas, versoes, anexos] = await Promise.all(['notas', 'nota_versoes', 'anexos'].map((t) => estado.local.ler(t)));
  const lista = notasAtuais(notas, versoes, { mes: mes ?? data.slice(0, 7) }).filter((n) => !data || n.data === data);
  for (const n of lista) {
    const ocultos = new Set(n.anexos_ocultos);
    n.anexos = anexos.filter((a) => a.nota_id === n.id && !ocultos.has(a.id)).length;
  }
  return lista;
}

// Cartão de nota (lista do mês e folha do dia). Tocar abre a nota (Tarefa 8).
export function cartaoNota(n) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'nota';
  const [, m, d] = n.data.split('-').map(Number);
  const horas = [n.hora_entrada && `Entrada ${n.hora_entrada.slice(0, 5)}`, n.hora_saida && `Saída ${n.hora_saida.slice(0, 5)}`].filter(Boolean);
  const meta = [n.pessoa, n.anexos && (n.anexos === 1 ? '1 anexo' : `${n.anexos} anexos`)].filter(Boolean);
  b.innerHTML = `<span class="nota-quando"><b>${d}</b>${nomeMes(m).slice(0, 3)}</span>
    <span class="nota-corpo">
      <span class="nota-tipo">${esc([TIPOS_NOTA[n.tipo] ?? n.tipo, ...horas].join(' · '))}</span>
      <span class="nota-texto">${esc(n.texto)}</span>
      ${meta.length ? `<span class="nota-meta">${esc(meta.join(' · '))}</span>` : ''}
    </span>`;
  b.setAttribute('aria-label', `${diaEMes(n.data)}, ${TIPOS_NOTA[n.tipo] ?? n.tipo}: ${n.texto}`);
  b.addEventListener('click', () => abrirNota({ id: n.id, data: n.data }));
  return b;
}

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
        <li><i class="trabalho"></i>Trabalho</li><li><i class="fer"></i>Férias</li><li><i class="lic"></i>Licença</li>
        <li><i class="tl"></i>Trabalho na licença</li><li><i class="hol"></i>Feriado</li><li><i class="we"></i>Fim de semana</li><li><i class="fa"></i>Falta</li>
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
  const parar = estado.sync.aoMudar(agendar);
  estado.leitura?.then(agendar);

  async function desenhar() {
    const minha = ++vez;
    const hoje = estado.hoje();
    const [ctx, notas] = await Promise.all([estado.ctx(), lerNotas({ mes: chave })]);
    if (minha !== vez || !el.contains(raiz)) return;
    desenharGrelha(raiz.querySelector('.grelha'), ano, mes, ctx, notas, hoje);
    desenharResumo(raiz.querySelector('.resumo'), ano, mes, ctx, hoje);
    // Na lista do mês, por ordem do calendário.
    desenharNotas(raiz.querySelector('.notas-mes'), [...notas].reverse());
    desenharAno(raiz.querySelector('.resumo-ano'), ano, ctx, hoje);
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
      + (nota ? '<span class="ponto" aria-hidden="true"></span>' : '')
      + '</button>';
  }
  // O dia com foco continua com foco depois de redesenhar.
  const focado = grelha.contains(document.activeElement) ? document.activeElement.dataset.data : null;
  grelha.innerHTML = html;
  if (focado) grelha.querySelector(`[data-data="${focado}"]`)?.focus({ preventScroll: true });
  grelha.dataset.pronta = estado.lido ? 'sim' : 'não';
}

// Frase da comparação com o recibo, sem juízo.
export function fraseRecibo(c, tm, mes, valorDiario) {
  const n = Math.abs(c.diferencaDias);
  const dinheiro = euros(Math.abs(c.diferencaCent));
  if (c.estado === 'sem_recibo') {
    const fim = c.diferencaDias > 0 ? `mais ${n} do que trabalhou` : c.diferencaDias < 0 ? `menos ${n} do que trabalhou` : 'o mesmo que trabalhou';
    return `Recibo de ${nomeMes(mes)} por registar. Pelo calendário, a empresa deverá pagar `
      + `<strong>${dias(c.diasEsperados)} (${euros(c.diasEsperados * valorDiario)})</strong>: ${fim}.`;
  }
  if (c.estado === 'pago_a_mais') return `Pago a mais: <strong>${dias(n)} (${dinheiro})</strong>. Pode vir a ser descontado.`;
  if (c.estado === 'pago_a_menos') return `Pago a menos: <strong>${dias(n)} (${dinheiro})</strong>.`;
  const valor = c.diferencaCent ? ` No valor há ${euros(Math.abs(c.diferencaCent))} ${c.diferencaCent > 0 ? 'a mais' : 'a menos'}.` : '';
  return `O recibo bate certo com os ${dias(c.diasEsperados)} trabalhados.${valor}`;
}

function desenharResumo(caixa, ano, mes, ctx, hoje) {
  const tm = totaisMes(ano, mes, ctx, hoje);
  const valor = configAno(ano, ctx).valor_diario_cent;
  const recibo = ctx.recibos.get(`${ano}-${String(mes).padStart(2, '0')}`) ?? null;
  const c = comparacaoRecibo(tm, recibo, valor);
  const naLicenca = tm.trabalhadosNaLicenca
    ? `<p class="na-licenca">${dias(tm.trabalhadosNaLicenca)} ${tm.trabalhadosNaLicenca === 1 ? 'trabalhado' : 'trabalhados'} durante a licença</p>` : '';
  caixa.innerHTML = `<div class="numeros">
      <div class="numero"><b>${tm.trabalhados}</b><span>trabalhados</span></div>
      <div class="numero"><b>${tm.uteisCalendario}</b><span>dias úteis</span></div>
      <div class="numero"><b>${recibo ? recibo.dias_pagos : '—'}</b><span>pagos no recibo</span></div>
    </div>
    <div class="subsidio"><span>Subsídio de alimentação</span><b>${euros(tm.subsidioCent)}</b></div>
    <p class="diferenca">${fraseRecibo(c, tm, mes, valor)}</p>
    ${naLicenca}
    <button type="button" class="botao-sec">${recibo ? 'Alterar recibo' : 'Registar recibo'}</button>`;
  caixa.querySelector('.botao-sec').addEventListener('click', () => abrirRecibo(ano, mes));
}

function desenharNotas(caixa, notas) {
  caixa.replaceChildren(...(notas.length ? notas.map(cartaoNota) : []));
  if (!notas.length) caixa.innerHTML = '<p class="vazio-texto">Sem notas neste mês.</p>';
}

function desenharAno(caixa, ano, ctx, hoje) {
  const t = totaisAno(ano, ctx, hoje);
  caixa.innerHTML = `<h2>${ano}</h2>
    <div class="numeros">
      <div class="numero"><b>${t.trabalhados}</b><span>dias trabalhados</span></div>
      <div class="numero"><b>${t.feriasPorGozar}</b><span>férias por gozar</span></div>
      <div class="numero"><b>${t.licenca}</b><span>dias de licença</span></div>
    </div>
    <div class="subsidio"><span>Subsídio no ano</span><b>${euros(t.subsidioCent)}</b></div>`;
}

// Teclas ← → mudam de mês (sem folha aberta e fora de campos de texto).
document.addEventListener('keydown', (e) => {
  if (estado.secao !== 'mes' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
  if (document.querySelector('.folha') || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const b = document.querySelector(`.mes [data-passo="${e.key === 'ArrowLeft' ? -1 : 1}"]`);
  if (!b) return;
  e.preventDefault();
  b.click();
});
