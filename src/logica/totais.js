import { diasDoMes, diaDaSemana } from './datas.js';
import { tipoEfetivo, configAno } from './dias.js';

const CAMPOS = ['trabalhados', 'trabalhadosAteHoje', 'trabalhadosNaLicenca', 'uteisCalendario', 'ferias', 'licenca', 'faltas', 'subsidioCent'];

export function totaisMes(ano, mes, ctx, hoje) {
  const cfg = configAno(ano, ctx);
  const t = Object.fromEntries(CAMPOS.map((c) => [c, 0]));
  for (const data of diasDoMes(ano, mes)) {
    const e = tipoEfetivo(data, ctx);
    // Úteis do calendário: seg–sex, sem feriados calculados, desde o início (ignora marcações).
    if (data >= cfg.inicio && diaDaSemana(data) < 5 && !e.feriado) t.uteisCalendario++;
    // Meio dia de férias ou de falta: o dia conta como trabalhado (com subsídio) e meio dia do tipo.
    if (e.tipo === 'trabalho' || e.meio) {
      t.trabalhados++;
      if (data <= hoje) t.trabalhadosAteHoje++;
      if (e.naLicenca) t.trabalhadosNaLicenca++;
    }
    const parte = e.meio ? 0.5 : 1;
    if (e.tipo === 'ferias') t.ferias += parte;
    else if (e.tipo === 'licenca') t.licenca++;
    else if (e.tipo === 'falta') t.faltas += parte;
  }
  t.subsidioCent = t.trabalhados * cfg.valor_diario_cent;
  return t;
}

export function totaisAno(ano, ctx, hoje) {
  const cfg = configAno(ano, ctx);
  const meses = [];
  for (let m = 1; m <= 12; m++) meses.push(totaisMes(ano, m, ctx, hoje));
  const soma = Object.fromEntries(CAMPOS.map((c) => [c, meses.reduce((s, x) => s + x[c], 0)]));

  let feriasGozadas = 0;
  let feriasMarcadas = 0;
  for (let m = 1; m <= 12; m++) {
    for (const data of diasDoMes(ano, m)) {
      const e = tipoEfetivo(data, ctx);
      if (e.tipo !== 'ferias') continue;
      const parte = e.meio ? 0.5 : 1;
      if (data <= hoje) feriasGozadas += parte; else feriasMarcadas += parte;
    }
  }
  const feriasDireito = cfg.dias_ferias;
  const feriasTransitadas = cfg.ferias_transitadas;
  const transitadasRestantes = Math.max(0, feriasTransitadas - (feriasGozadas + feriasMarcadas));
  const feriasPorGozar = feriasDireito + feriasTransitadas - feriasGozadas - feriasMarcadas;

  let avisoTransitadas = null;
  if (transitadasRestantes > 0) avisoTransitadas = hoje <= `${ano}-04-30` ? 'usar_ate' : 'prazo_ultrapassado';

  const pags = (ctx.pagamentos || []).filter((p) => p.data.slice(0, 4) === String(ano));
  return {
    ...soma,
    meses,
    feriasDireito,
    feriasTransitadas,
    feriasGozadas,
    feriasMarcadas,
    feriasPorGozar,
    transitadasRestantes,
    avisoTransitadas,
    pagamentosDias: pags.reduce((s, p) => s + p.dias, 0),
    pagamentosCent: pags.reduce((s, p) => s + p.valor_cent, 0),
  };
}

export function comparacaoRecibo(tm, recibo, valorDiarioCent) {
  const calculados = tm.trabalhados - tm.trabalhadosNaLicenca;
  if (!recibo) {
    const diferencaDias = tm.uteisCalendario - calculados;
    return {
      estado: 'sem_recibo',
      diasEsperados: tm.uteisCalendario,
      diasPagos: null,
      diferencaDias,
      diferencaCent: diferencaDias * valorDiarioCent,
      esperadoCent: tm.uteisCalendario * valorDiarioCent, // o que o calendário diz que se vai receber
      pagoCent: null,
    };
  }
  const diferencaDias = recibo.dias_pagos - calculados;
  const pagoCent = recibo.valor_cent ?? recibo.dias_pagos * valorDiarioCent;
  return {
    estado: diferencaDias > 0 ? 'pago_a_mais' : diferencaDias < 0 ? 'pago_a_menos' : 'igual',
    diasEsperados: calculados,
    diasPagos: recibo.dias_pagos,
    diferencaDias,
    diferencaCent: pagoCent - calculados * valorDiarioCent,
    esperadoCent: calculados * valorDiarioCent, // subsídio dos dias trabalhados (sem os da licença)
    pagoCent,
  };
}

// Pagamentos à parte a mostrar no resumo de um mês: os da licença que toca o mês
// (o pagamento chega muitas vezes depois) e, sem licença (ou licença apagada), os com data no mês.
export function pagamentosDoMes(ano, mes, ctx) {
  const dias = diasDoMes(ano, mes);
  const [primeiro, ultimo] = [dias[0], dias.at(-1)];
  const licencas = new Map((ctx.licencas || []).map((l) => [l.id, l]));
  let n = 0;
  let cent = 0;
  for (const p of ctx.pagamentos || []) {
    const l = p.licenca_id ? licencas.get(p.licenca_id) : null;
    const conta = l ? l.inicio <= ultimo && l.fim >= primeiro : p.data >= primeiro && p.data <= ultimo;
    if (conta) { n += p.dias; cent += p.valor_cent; }
  }
  return { dias: n, cent };
}
