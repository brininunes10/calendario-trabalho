// Vista do ano: 12 meses em miniatura, totais do ano e tabela mês a mês.

import { estado, irPara } from '../app.js';
import { diasDoMes, diaDaSemana } from '../logica/datas.js';
import { tipoEfetivo, configAno } from '../logica/dias.js';
import { totaisAno, comparacaoRecibo } from '../logica/totais.js';
import { comProposta } from '../logica/anos.js';
import { euros, nomeMes, numeroDias } from '../logica/formato.js';
import { esc, aparencia, linhaLicenca, linhaBanco, lerNotas, descarregar } from './util.js';
import { eventosDoAno, icsDoAno } from '../logica/ics.js';
import { bancoDeHoras } from '../logica/horas.js';

const SETA = (d) => `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dias = (n) => (Math.abs(n) === 1 ? `${n} dia` : `${numeroDias(n)} dias`);
const chaveMes = (ano, m) => `${ano}-${String(m).padStart(2, '0')}`;

export function mostrarAno(el, { ano }) {
  el.innerHTML = `<div class="ano-ecra" data-ano="${ano}" data-pronta="não">
    <header class="topo">
      <h1 tabindex="-1">${ano}</h1>
      <div class="setas">
        <button type="button" aria-label="Ano anterior" data-passo="-1">${SETA('M11 4L6 9l5 5')}</button>
        <button type="button" aria-label="Ano seguinte" data-passo="1">${SETA('M7 4l5 5-5 5')}</button>
      </div>
    </header>
    <div class="ano-aviso-lugar"></div>
    <section class="ano-resumo vidro" aria-label="Resumo de ${ano}"></section>
    <div class="ano-meses" role="group" aria-label="Meses de ${ano}"></div>
    <ul class="legenda" aria-label="Legenda">
      <li><i class="trabalho"></i>Trabalho</li><li><i class="fer"></i>Férias</li><li><i class="lic"></i>Licença</li>
      <li><i class="tl"></i>Trabalho na licença</li><li><i class="hol"></i>Feriado</li><li><i class="we"></i>Fim de semana</li><li><i class="fa"></i>Falta</li><li><i class="fer meio"></i>Meio dia</li>
    </ul>
    <section class="ano-tabela-bloco">
      <div class="ano-rolar" role="region" aria-label="Tabela de ${ano}, mês a mês" tabindex="0"></div>
      <p class="ano-nota">"Pagos" e "Diferença" só contam os meses com recibo.</p>
      <p class="ano-dica">Deslize a tabela para ver todas as colunas.</p>
    </section>
    <section class="ano-exportar" aria-labelledby="ano-exportar-titulo">
      <h2 id="ano-exportar-titulo">Levar para o calendário</h2>
      <p class="ano-ajuda">As férias e as licenças de ${ano} num ficheiro .ics, para o Calendário do iPhone, o Google Calendar ou o Outlook.</p>
      <button type="button" class="botao-sec exportar-ics">Descarregar férias e licenças (.ics)</button>
      <p class="ano-ajuda exportar-estado" role="status"></p>
    </section>
  </div>`;
  const raiz = el.querySelector('.ano-ecra');

  for (const b of el.querySelectorAll('[data-passo]')) {
    b.addEventListener('click', () => irPara('ano', { ano: ano + Number(b.dataset.passo) }));
  }
  raiz.querySelector('.exportar-ics').addEventListener('click', async () => {
    const estadoTxt = raiz.querySelector('.exportar-estado');
    const ctx = comProposta(ano, await estado.ctx(), estado.hoje());
    const n = eventosDoAno(ano, ctx).length;
    if (!n) { estadoTxt.textContent = `Não há férias nem licenças em ${ano}.`; return; }
    descarregar(new Blob([icsDoAno(ano, ctx)], { type: 'text/calendar;charset=utf-8' }), `Calendario-ferias-e-licencas-${ano}.ics`);
    estadoTxt.textContent = `Ficheiro com ${n === 1 ? '1 evento' : `${n} eventos`}. Abra-o para o juntar ao seu calendário.`;
  });
  raiz.querySelector('.ano-meses').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mes]');
    if (b) irPara('mes', { ano, mes: Number(b.dataset.mes.slice(5)) });
  });

  // Redesenha quando os dados mudam; pára quando o ano sai do ecrã.
  let vez = 0;
  let agendado = false;
  const agendar = () => {
    if (!el.contains(raiz)) { parar(); return; }
    if (agendado) return;
    agendado = true;
    queueMicrotask(() => { agendado = false; desenhar(); });
  };
  const parar = estado.sync.aoMudar(agendar);
  estado.leitura?.then(agendar);

  async function desenhar() {
    const minha = ++vez;
    const hoje = estado.hoje();
    // Ano sem linha: os valores propostos, como nas Definições (não se grava nada).
    const [lido, notas] = await Promise.all([estado.ctx(), lerNotas({ ano })]);
    const ctx = comProposta(ano, lido, hoje);
    if (minha !== vez || !el.contains(raiz)) return;
    const t = totaisAno(ano, ctx, hoje);
    desenharAviso(raiz.querySelector('.ano-aviso-lugar'), t);
    desenharResumo(raiz.querySelector('.ano-resumo'), t, bancoDeHoras(notas, ctx));
    desenharMeses(raiz.querySelector('.ano-meses'), ano, ctx, t);
    desenharTabela(raiz.querySelector('.ano-rolar'), ano, ctx, t);
    raiz.dataset.pronta = estado.lido ? 'sim' : 'não';
  }
  desenhar();
}

function desenharAviso(lugar, t) {
  const n = t.transitadasRestantes;
  const texto = t.avisoTransitadas === 'usar_ate'
    ? `Tem ${dias(n)} de férias do ano anterior. Use-os até 30 de abril.`
    : t.avisoTransitadas === 'prazo_ultrapassado'
      ? `Tem ${dias(n)} de férias do ano anterior, mas o prazo de 30 de abril já passou.` : '';
  lugar.innerHTML = texto ? `<p class="ano-aviso">${esc(texto)}</p>` : '';
}

function desenharResumo(caixa, t, banco) {
  const naLicenca = linhaLicenca(t.trabalhadosNaLicenca, { dias: t.pagamentosDias, cent: t.pagamentosCent });
  caixa.innerHTML = `<div class="numeros">
      <div class="numero"><b>${t.trabalhados}</b><span>dias trabalhados</span></div>
      <div class="numero"><b>${numeroDias(t.feriasPorGozar)}</b><span>férias por gozar</span></div>
      <div class="numero"><b>${t.licenca}</b><span>dias de licença</span></div>
    </div>
    <div class="subsidio"><span>Subsídio no ano</span><b>${euros(t.subsidioCent)}</b></div>
    ${banco.contadas || banco.consultas ? linhaBanco(banco, 'Banco de horas no ano') : ''}
    <dl class="ferias">
      <div class="ferias-linha"><dt>Férias gozadas</dt><dd>${numeroDias(t.feriasGozadas)}</dd></div>
      <div class="ferias-linha"><dt>Férias marcadas (ainda por vir)</dt><dd>${numeroDias(t.feriasMarcadas)}</dd></div>
      <div class="ferias-linha"><dt>Direito a férias${t.feriasTransitadas ? ' (com transitadas)' : ''}</dt><dd>${t.feriasDireito + t.feriasTransitadas}</dd></div>
    </dl>
    ${naLicenca}`;
}

function desenharMeses(caixa, ano, ctx, t) {
  let html = '';
  for (let m = 1; m <= 12; m++) {
    const n = t.meses[m - 1].trabalhados;
    const lista = diasDoMes(ano, m);
    let celulas = '<i class="c vazio"></i>'.repeat(diaDaSemana(lista[0]));
    for (const data of lista) celulas += `<i class="c ${aparencia(tipoEfetivo(data, ctx)).classe}"></i>`;
    html += `<button type="button" class="mini" data-mes="${chaveMes(ano, m)}" aria-label="${capital(nomeMes(m))}: ${n === 1 ? '1 dia trabalhado' : `${n} dias trabalhados`}">`
      + `<span class="mini-nome" aria-hidden="true">${capital(nomeMes(m))}</span>`
      + `<span class="mini-grelha" aria-hidden="true">${celulas}</span></button>`;
  }
  caixa.innerHTML = html;
}

// Diferença com sinal, em palavras e sem cores de alarme. Sem recibo não há diferença a mostrar.
function textoDiferenca(c) {
  if (c.estado === 'sem_recibo') return '—';
  const n = c.diferencaDias;
  if (n === 0) return '0 · bate certo';
  return `${n > 0 ? '+' : '−'}${dias(Math.abs(n))} · ${n > 0 ? 'pago a mais' : 'pago a menos'}`;
}

function desenharTabela(caixa, ano, ctx, t) {
  const valor = configAno(ano, ctx).valor_diario_cent;
  let linhas = '';
  let pagosTotal = 0;
  let difTotal = 0;
  let comRecibo = 0;
  for (let m = 1; m <= 12; m++) {
    const tm = t.meses[m - 1];
    const recibo = ctx.recibos.get(chaveMes(ano, m)) ?? null;
    const c = comparacaoRecibo(tm, recibo, valor);
    if (c.estado !== 'sem_recibo') { pagosTotal += recibo.dias_pagos; difTotal += c.diferencaDias; comRecibo++; }
    linhas += `<tr><th scope="row">${capital(nomeMes(m))}</th><td>${tm.trabalhados}</td><td>${tm.uteisCalendario}</td>`
      + `<td>${recibo ? recibo.dias_pagos : '—'}</td><td class="dif">${textoDiferenca(c)}</td><td>${euros(tm.subsidioCent)}</td></tr>`;
  }
  caixa.innerHTML = `<table class="ano-tabela">
    <caption>Mês a mês em ${ano}</caption>
    <thead><tr><th scope="col">Mês</th><th scope="col">Trabalhados</th><th scope="col">Dias úteis</th><th scope="col">Pagos</th><th scope="col">Diferença</th><th scope="col">Subsídio</th></tr></thead>
    <tbody>${linhas}</tbody>
    <tfoot><tr><th scope="row">Total</th><td>${t.trabalhados}</td><td>${t.uteisCalendario}</td><td>${comRecibo ? pagosTotal : '—'}</td><td class="dif">${comRecibo ? textoDiferenca({ estado: 'x', diferencaDias: difTotal }) : '—'}</td><td>${euros(t.subsidioCent)}</td></tr></tfoot>
  </table>`;
}

// Teclas ← → mudam de ano (fora de campos de texto e sem folha aberta).
document.addEventListener('keydown', (e) => {
  if (estado.secao !== 'ano' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
  if (document.querySelector('.folha') || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  // Na tabela (região que desliza), as setas deslocam a tabela.
  if (e.target.closest?.('.ano-rolar, [role="region"]')) return;
  const b = document.querySelector(`.ano-ecra [data-passo="${e.key === 'ArrowLeft' ? -1 : 1}"]`);
  if (!b) return;
  e.preventDefault();
  b.click();
});
