// Ecrã Notas: procurar, filtrar por mês, pessoa e tipo, mostrar arquivadas; exportar CSV e PDF.
// A filtragem é a de logica/notas.js (notasAtuais); aqui só se desenha.

import { estado } from '../app.js';
import { notasAtuais, pessoasUsadas, notasCsv, historico, TIPOS_NOTA } from '../logica/notas.js';
import { totaisMes, comparacaoRecibo } from '../logica/totais.js';
import { configAno } from '../logica/dias.js';
import { bancoDeHoras, minutosDaNota, formatoHoras } from '../logica/horas.js';
import { nomeMes, dataLonga } from '../logica/formato.js';
import { fraseRecibo } from './mes.js';
import { abrirNota, htmlHistorico, tamanho } from './nota.js';
import { esc, cartaoNota, completarNotas, dataHora } from './util.js';

const nomeDoMes = (chave) => { const [a, m] = chave.split('-').map(Number); return `${nomeMes(m)} de ${a}`; };
const contar = (k) => (k === 1 ? '1 nota' : `${k} notas`);
const semTags = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent; };

// Os filtros ficam enquanto a app está aberta (voltar a Notas mostra o mesmo).
let filtros = null;

export function mostrarNotas(el, { mes = null } = {}) {
  filtros ??= { mes: estado.hoje().slice(0, 7), pessoa: '', tipo: '', texto: '', arquivadas: false, historico: false, recibo: false, banco: false };
  // Vindo de "Ver as N notas de …" no Mês: só o filtro do mês, para as N estarem todas à vista.
  if (mes) Object.assign(filtros, { mes, pessoa: '', tipo: '', texto: '', arquivadas: false });
  el.innerHTML = `<div class="notas-ecra" data-pronta="não">
    <header class="topo"><h1 tabindex="-1">Notas</h1><button type="button" class="botao-sec nova-nota">Nova nota</button></header>
    <div class="notas-lado">
      <section class="filtros vidro" aria-label="Filtros">
        <div class="campo procurar"><label for="notas-texto">Procurar</label><input id="notas-texto" type="search" autocomplete="off" enterkeyhint="search" placeholder="Texto ou nome…"></div>
        <div class="filtros-linha">
          <div class="campo"><label for="notas-mes">Mês</label><select id="notas-mes"></select></div>
          <div class="campo"><label for="notas-tipo">Tipo</label><select id="notas-tipo"><option value="">Todos os tipos</option>
            ${Object.entries(TIPOS_NOTA).map(([t, nome]) => `<option value="${t}">${nome}</option>`).join('')}</select></div>
        </div>
        <div class="campo"><label for="notas-pessoa">Pessoa</label><select id="notas-pessoa"></select></div>
        <label class="caixa"><input type="checkbox" id="notas-arquivadas"> Mostrar arquivadas</label>
      </section>
      <section class="exportar vidro" aria-labelledby="exportar-titulo">
        <h2 id="exportar-titulo">Exportar</h2>
        <p class="ajuda">Exporta as notas à vista, com os filtros escolhidos.</p>
        <div class="exportar-botoes">
          <button type="button" class="botao-sec csv">Exportar CSV</button>
          <button type="button" class="botao-sec pdf">Imprimir ou guardar PDF</button>
        </div>
        <fieldset class="exportar-opcoes"><legend>No PDF</legend>
          <label class="caixa"><input type="checkbox" id="exp-historico"> Incluir histórico</label>
          <label class="caixa"><input type="checkbox" id="exp-recibo"> Incluir comparação com o recibo</label>
          <label class="caixa"><input type="checkbox" id="exp-banco"> Incluir banco de horas</label>
        </fieldset>
      </section>
    </div>
    <section class="notas-resultados" aria-label="Notas">
      <p class="contagem" role="status"></p>
      <div class="lista"></div>
    </section>
  </div>`;

  const raiz = el.querySelector('.notas-ecra');
  const $ = (s) => raiz.querySelector(s);
  const campoTexto = $('#notas-texto');
  const campoMes = $('#notas-mes');
  const campoTipo = $('#notas-tipo');
  const campoPessoa = $('#notas-pessoa');
  const campoArq = $('#notas-arquivadas');
  campoTexto.value = filtros.texto;
  campoTipo.value = filtros.tipo;
  campoArq.checked = filtros.arquivadas;
  $('#exp-historico').checked = filtros.historico;
  $('#exp-recibo').checked = filtros.recibo;
  $('#exp-banco').checked = !!filtros.banco;

  const ligar = (campo, chave, evento = 'change', ler = (c) => c.value) => campo.addEventListener(evento, () => { filtros[chave] = ler(campo); agendar(); });
  ligar(campoTexto, 'texto', 'input');
  ligar(campoMes, 'mes');
  ligar(campoTipo, 'tipo');
  ligar(campoPessoa, 'pessoa');
  ligar(campoArq, 'arquivadas', 'change', (c) => c.checked);
  $('#exp-historico').addEventListener('change', (e) => { filtros.historico = e.target.checked; });
  $('#exp-recibo').addEventListener('change', (e) => { filtros.recibo = e.target.checked; });
  $('#exp-banco').addEventListener('change', (e) => { filtros.banco = e.target.checked; });
  $('.nova-nota').addEventListener('click', () => abrirNota(null));

  let ultimo = null; // { lista, tabelas } do último desenho, para exportar o que está à vista
  $('.csv').addEventListener('click', () => { if (ultimo) exportarCsv(ultimo.lista); });
  $('.pdf').addEventListener('click', async () => { if (ultimo) await exportarPdf(ultimo, { ...filtros }); });

  let vez = 0;
  let agendado = false;
  const parar = estado.sync.aoMudar(() => agendar());
  function agendar() {
    if (!el.contains(raiz)) { parar(); return; }
    if (agendado) return;
    agendado = true;
    queueMicrotask(() => { agendado = false; desenhar(); });
  }
  estado.leitura?.then(agendar);

  async function desenhar() {
    const minha = ++vez;
    const [notas, versoes, anexos] = await Promise.all(['notas', 'nota_versoes', 'anexos'].map((t) => estado.local.ler(t)));
    if (minha !== vez || !el.contains(raiz)) return;

    // Meses com notas (também arquivadas) e o mês de hoje, do mais recente para o mais antigo.
    const atuais = notasAtuais(notas, versoes, { arquivadas: true });
    const meses = [...new Set([estado.hoje().slice(0, 7), ...atuais.map((x) => x.data.slice(0, 7))])].sort().reverse();
    if (filtros.mes && !meses.includes(filtros.mes)) meses.push(filtros.mes);
    opcoes(campoMes, [['', 'Todos os meses'], ...meses.map((m) => [m, nomeDoMes(m)])], filtros.mes);
    const pessoas = pessoasUsadas(versoes);
    if (filtros.pessoa && !pessoas.includes(filtros.pessoa)) pessoas.push(filtros.pessoa);
    opcoes(campoPessoa, [['', 'Todas as pessoas'], ...pessoas.map((p) => [p, p])], filtros.pessoa);

    const lista = completarNotas(notasAtuais(notas, versoes, {
      mes: filtros.mes || undefined,
      pessoa: filtros.pessoa || undefined,
      tipo: filtros.tipo || undefined,
      texto: filtros.texto,
      arquivadas: filtros.arquivadas,
    }), versoes, anexos);
    ultimo = { lista, tabelas: { notas, versoes, anexos } };

    $('.contagem').textContent = lista.length ? contar(lista.length) : 'Nenhuma nota com estes filtros.';
    // O cartão com foco continua com foco depois de redesenhar.
    const focado = raiz.querySelector('.lista .nota:focus')?.dataset.id;
    const cartoes = lista.map((x) => { const c = cartaoNota(x, { detalhe: true }); c.dataset.id = x.id; return c; });
    $('.lista').replaceChildren(...cartoes);
    if (focado) raiz.querySelector(`.lista .nota[data-id="${CSS.escape(focado)}"]`)?.focus({ preventScroll: true });
    raiz.dataset.pronta = estado.lido ? 'sim' : 'não';
  }
  desenhar();
}

// Só reescreve as opções quando mudam (não fecha uma lista aberta nem perde a escolha).
function opcoes(select, pares, valor) {
  const chave = JSON.stringify(pares);
  if (select.dataset.chave !== chave) {
    select.dataset.chave = chave;
    select.innerHTML = pares.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  }
  select.value = valor ?? '';
}

// ---------- CSV ----------

function exportarCsv(lista) {
  const nome = filtros.mes ? `Calendario-notas-${filtros.mes}.csv` : 'Calendario-notas-todas.csv';
  descarregar(new Blob([notasCsv(lista)], { type: 'text/csv;charset=utf-8' }), nome);
}

function descarregar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---------- PDF (impressão do browser) ----------

function textoFiltros(f) {
  const partes = [];
  if (f.pessoa) partes.push(`Pessoa: ${f.pessoa}`);
  if (f.tipo) partes.push(`Tipo: ${TIPOS_NOTA[f.tipo]}`);
  if (f.texto.trim()) partes.push(`Texto: «${f.texto.trim()}»`);
  partes.push(f.arquivadas ? 'Com as arquivadas' : 'Sem as arquivadas');
  return partes.join(' · ');
}

async function exportarPdf({ lista, tabelas }, f) {
  const ctx = f.recibo || f.banco ? await estado.ctx() : null;
  const comNotas = [...new Set(lista.map((x) => x.data.slice(0, 7)))].sort();
  // Todos os meses do período (também os sem notas), do primeiro ao último com notas.
  const meses = f.mes ? [f.mes] : [];
  if (!f.mes && comNotas.length) {
    let [a, m] = comNotas[0].split('-').map(Number);
    for (let k = comNotas[0]; k <= comNotas.at(-1);) {
      meses.push(k);
      if (++m > 12) { a++; m = 1; }
      k = `${a}-${String(m).padStart(2, '0')}`;
    }
  }
  const periodo = f.mes ? nomeDoMes(f.mes) : (meses.length ? `todos os meses (${nomeDoMes(meses[0])} a ${nomeDoMes(meses.at(-1))})` : 'todos os meses');

  let recibos = '';
  if (f.recibo) {
    // Meses antes da data de início do ano não contam (diriam "0 dias").
    const contam = meses.filter((chave) => chave >= configAno(Number(chave.slice(0, 4)), ctx).inicio.slice(0, 7));
    recibos = `<section class="imp-recibos"><h2>Comparação com o recibo</h2>${contam.map((chave) => {
      const [ano, mes] = chave.split('-').map(Number);
      const tm = totaisMes(ano, mes, ctx, estado.hoje());
      const valor = configAno(ano, ctx).valor_diario_cent;
      const recibo = ctx.recibos.get(chave) ?? null;
      const c = comparacaoRecibo(tm, recibo, valor);
      return `<div class="imp-recibo"><h3>${esc(nomeDoMes(chave))}</h3>
        <p>${tm.trabalhados} trabalhados · ${tm.uteisCalendario} dias úteis · pagos no recibo: ${recibo ? recibo.dias_pagos : '—'}</p>
        <p>${esc(semTags(fraseRecibo(c, mes, valor)))}</p></div>`;
    }).join('')}</section>`;
  }

  // Banco de horas: conta todas as notas do período (não arquivadas), mesmo as que os filtros escondem.
  let banco = '';
  if (f.banco) {
    const doMes = (chave) => notasAtuais(tabelas.notas, tabelas.versoes, { mes: chave });
    const linhas = meses.map((chave) => ({ chave, b: bancoDeHoras(doMes(chave), ctx) }))
      .filter(({ b }) => b.contadas || b.consultas || b.semHorario);
    const total = bancoDeHoras(meses.flatMap(doMes), ctx);
    const anos = [...new Set(meses.map((k) => Number(k.slice(0, 4))))];
    const horario = anos.map((a) => {
      const c = configAno(a, ctx);
      return c.hora_entrada && c.hora_saida ? `${a}: ${c.hora_entrada.slice(0, 5)}–${c.hora_saida.slice(0, 5)}` : `${a}: sem horário (não se conta)`;
    }).join(' · ');
    const detalhe = (b) => [
      b.mais && `${formatoHoras(b.mais)} a mais`,
      b.menos && `${formatoHoras(b.menos)} em saídas e entradas fora de horas`,
      b.consultas && `consultas: ${formatoHoras(b.consultas)}, à parte`,
      b.semHorario && `${b.semHorario === 1 ? '1 nota' : `${b.semHorario} notas`} por contar (sem horário)`,
    ].filter(Boolean).join(' · ');
    banco = `<section class="imp-banco"><h2>Banco de horas</h2>
      <p>Horário normal: ${esc(horario)}. Saídas antecipadas e entradas tardias descontam; as notas «Horas a mais» somam; as consultas ficam à parte. Contam todas as notas do período, mesmo as que os filtros escondem.</p>
      ${linhas.length ? `<table><thead><tr><th scope="col">Mês</th><th scope="col">Saldo</th><th scope="col">Detalhe</th></tr></thead><tbody>${linhas.map(({ chave, b }) => `<tr><td>${esc(nomeDoMes(chave))}</td><td>${esc(formatoHoras(b.saldo, { sinal: true }))}</td><td>${esc(detalhe(b))}</td></tr>`).join('')}</tbody>
        ${linhas.length > 1 ? `<tfoot><tr><th scope="row">Total</th><td>${esc(formatoHoras(total.saldo, { sinal: true }))}</td><td>${esc(detalhe(total))}</td></tr></tfoot>` : ''}</table>`
        : '<p>Sem notas com horas neste período.</p>'}
    </section>`;
  }

  const notasHtml = lista.map((x) => {
    const vs = historico(tabelas.versoes.filter((v) => v.nota_id === x.id));
    const anexos = tabelas.anexos.filter((a) => a.nota_id === x.id);
    const ocultos = new Set(x.anexos_ocultos);
    const horas = [x.hora_entrada && `Entrada ${x.hora_entrada.slice(0, 5)}`, x.hora_saida && `Saída ${x.hora_saida.slice(0, 5)}`].filter(Boolean);
    const quando = (a) => a.criado_em ?? a.criado_no_aparelho;
    // Com o banco de horas: o que esta nota conta (arquivadas não contam).
    const m = f.banco && !x.arquivada ? minutosDaNota(x, ctx) : null;
    const conta = !m || m.semHorario ? '' : m.consulta ? `consulta: ${formatoHoras(m.consulta)}, à parte` : m.saldo ? `banco de horas: ${formatoHoras(m.saldo, { sinal: true })}` : '';
    return `<article class="imp-nota">
      <h3>${esc(dataLonga(x.data))} · ${esc([TIPOS_NOTA[x.tipo], ...horas, conta].filter(Boolean).join(' · '))}${x.arquivada ? ' · arquivada' : ''}</h3>
      ${x.pessoa ? `<p><b>Quem autorizou ou pediu:</b> ${esc(x.pessoa)}</p>` : ''}
      ${x.texto ? `<p class="imp-texto">${esc(x.texto)}</p>` : ''}
      <p class="imp-meta">criada a ${esc(dataHora(x.criada_em))}${x.versoes > 1 ? ` · ${x.versoes} versões` : ''}${x.porEnviar ? ' · com alterações por enviar' : ''}</p>
      ${anexos.length ? `<div class="imp-anexos"><b>Anexos</b><ul>${anexos.map((a) => `<li>${esc(a.nome)} · junto a ${esc(dataHora(quando(a)))}${a.tamanho != null ? ` · ${esc(tamanho(a.tamanho))}` : ''}${ocultos.has(a.id) ? ' · escondido na versão atual' : ''}</li>`).join('')}</ul></div>` : ''}
      ${f.historico ? `<div class="imp-historico"><b>Histórico</b>${htmlHistorico(vs, anexos)}</div>` : ''}
    </article>`;
  }).join('');

  document.querySelector('.impressao')?.remove();
  const caixa = document.createElement('section');
  caixa.className = 'impressao';
  document.body.append(caixa);
  caixa.innerHTML = `<header class="imp-topo">
      <h1>Notas · Calendário</h1>
      <p>Período: ${esc(periodo)}</p>
      <p>Filtros: ${esc(textoFiltros(f))}</p>
      <p>${esc(contar(lista.length))} · exportado a ${esc(dataHora(new Date().toISOString()))}</p>
    </header>
    ${recibos}
    ${banco}
    <section class="imp-notas">${notasHtml || '<p>Nenhuma nota com estes filtros.</p>'}</section>`;
  // Depois de imprimir, a vista sai do DOM (não fica uma cópia das notas escondida na página).
  addEventListener('afterprint', () => caixa.remove(), { once: true });
  window.print();
}
