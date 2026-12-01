// Notas: só se acrescentam versões. A atual é a de número mais alto; as que ainda
// não chegaram ao servidor (sem número) vêm depois, pela hora do aparelho.

import { formatoHoras } from './horas.js';

export const TIPOS_NOTA = {
  saida_antecipada: 'Saída antecipada',
  entrada_tardia: 'Entrada tardia',
  consulta: 'Consulta',
  horas_a_mais: 'Horas a mais',
  almoco: 'Trabalho no almoço',
  indicacao_chefia: 'Indicação da chefia',
  outro: 'Outro',
};

const temNumero = (v) => v.versao != null;
const hora = (t) => (t ? Date.parse(t) || 0 : 0);

function ordemVersoes(a, b) {
  if (temNumero(a) && temNumero(b)) return a.versao - b.versao;
  if (temNumero(a) !== temNumero(b)) return temNumero(a) ? -1 : 1;
  return hora(a.criada_no_aparelho) - hora(b.criada_no_aparelho);
}

// Versões de uma nota, da mais antiga para a mais recente.
export const historico = (versoes) => [...versoes].sort(ordemVersoes);

export function versaoAtual(versoes) {
  const h = historico(versoes);
  return h[h.length - 1] ?? null;
}

const simples = (s) => (s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function notasAtuais(notas, versoes, { mes, pessoa, tipo, texto, arquivadas = false } = {}) {
  const porNota = new Map();
  for (const v of versoes) {
    if (!porNota.has(v.nota_id)) porNota.set(v.nota_id, []);
    porNota.get(v.nota_id).push(v);
  }
  const procura = simples(texto).trim();
  const lista = [];
  for (const n of notas) {
    const vs = porNota.get(n.id);
    if (!vs) continue;
    const a = versaoAtual(vs);
    if (a.arquivada && !arquivadas) continue;
    if (mes && !a.data.startsWith(mes)) continue;
    if (pessoa && (a.pessoa ?? '').trim() !== pessoa) continue;
    if (tipo && a.tipo !== tipo) continue;
    if (procura && !simples(`${a.texto} ${a.pessoa ?? ''}`).includes(procura)) continue;
    lista.push({
      id: n.id,
      versao_id: a.id,
      data: a.data,
      tipo: a.tipo,
      hora_entrada: a.hora_entrada ?? null,
      hora_saida: a.hora_saida ?? null,
      minutos: a.minutos ?? null,
      pessoa: a.pessoa ?? null,
      texto: a.texto ?? '',
      arquivada: !!a.arquivada,
      anexos_ocultos: a.anexos_ocultos ?? [],
      versoes: vs.length,
      criada_em: n.criada_em ?? n.criada_no_aparelho,
      criada_no_aparelho: n.criada_no_aparelho ?? null,
    });
  }
  // Mais recentes primeiro: pelo dia a que se referem e, no mesmo dia, pela criação.
  return lista.sort((x, y) => (x.data !== y.data ? (x.data < y.data ? 1 : -1) : hora(y.criada_em) - hora(x.criada_em)));
}

export function pessoasUsadas(versoes) {
  const nomes = new Set();
  for (const v of versoes) {
    const p = (v.pessoa ?? '').trim();
    if (p) nomes.add(p);
  }
  return [...nomes].sort(new Intl.Collator('pt').compare);
}

// ---------------------------------------------------------------------------
// CSV para o Excel português: UTF-8 com BOM, separador ';', linhas CRLF.
// ---------------------------------------------------------------------------

const lisboa = new Intl.DateTimeFormat('pt-PT', {
  timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function dataHoraLisboa(iso) {
  if (!iso) return '';
  const p = Object.fromEntries(lisboa.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

// Texto escrito à mão que comece por = ou @ seria lido pelo Excel como fórmula.
const semFormula = (s) => (/^[=@]/.test(s) ? `'${s}` : s);

function celula(valor) {
  const s = valor == null ? '' : String(valor);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// "Entrada 09:00", "Saída 18:00" e, no trabalho no almoço, "45 min no almoço": o que se mostra ao lado do tipo.
export function horasDaNota(n) {
  const hhmm = (t) => (t ? String(t).slice(0, 5) : '');
  return [
    hhmm(n.hora_entrada) && `Entrada ${hhmm(n.hora_entrada)}`,
    hhmm(n.hora_saida) && `Saída ${hhmm(n.hora_saida)}`,
    n.tipo === 'almoco' && n.minutos > 0 && `${formatoHoras(n.minutos)} no almoço`,
  ].filter(Boolean);
}

export function notasCsv(lista) {
  const linhas = [['Data', 'Tipo', 'Entrada', 'Saída', 'Minutos no almoço', 'Quem', 'Texto', 'Versões', 'Criada em']];
  for (const n of lista) {
    linhas.push([
      n.data,
      TIPOS_NOTA[n.tipo] ?? n.tipo,
      (n.hora_entrada ?? '').slice(0, 5),
      (n.hora_saida ?? '').slice(0, 5),
      n.tipo === 'almoco' && n.minutos > 0 ? n.minutos : '',
      semFormula(n.pessoa ?? ''),
      semFormula(n.texto ?? ''),
      n.versoes,
      dataHoraLisboa(n.criada_em),
    ]);
  }
  return '﻿' + linhas.map((l) => l.map(celula).join(';') + '\r\n').join('');
}
