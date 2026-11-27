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
    if (e.tipo === 'trabalho') {
      t.trabalhados++;
      if (data <= hoje) t.trabalhadosAteHoje++;
      if (e.naLicenca) t.trabalhadosNaLicenca++;
    } else if (e.tipo === 'ferias') t.ferias++;
    else if (e.tipo === 'licenca') t.licenca++;
    else if (e.tipo === 'falta') t.faltas++;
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
      if (tipoEfetivo(data, ctx).tipo !== 'ferias') continue;
      if (data <= hoje) feriasGozadas++; else feriasMarcadas++;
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
