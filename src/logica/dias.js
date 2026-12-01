import { diaDaSemana } from './datas.js';
import { feriados } from './feriados.js';

// Configuração de um ano; sem linha: início 1/1, Carnaval ligado, valor e concelho do último ano anterior configurado.
export function configAno(ano, ctx) {
  const c = ctx.anos.get(ano);
  if (c) return c;
  let valor = 0;
  let concelho = null;
  let horario = { hora_entrada: null, hora_saida: null, almoco_min: null };
  let melhor = -Infinity;
  for (const [a, cfg] of ctx.anos) {
    if (a < ano && a > melhor) {
      melhor = a; valor = cfg.valor_diario_cent; concelho = cfg.concelho ?? null;
      horario = { hora_entrada: cfg.hora_entrada ?? null, hora_saida: cfg.hora_saida ?? null, almoco_min: cfg.almoco_min ?? null };
    }
  }
  return { ano, inicio: `${ano}-01-01`, dias_ferias: 22, ferias_transitadas: 0, valor_diario_cent: valor, carnaval: true, concelho, ...horario };
}

const cacheFeriados = new Map();
function feriadosDe(ano, carnaval, concelho) {
  const chave = `${ano}-${carnaval}-${concelho ?? ''}`;
  if (!cacheFeriados.has(chave)) cacheFeriados.set(chave, feriados(ano, { carnaval, concelho }));
  return cacheFeriados.get(chave);
}

export function tipoEfetivo(data, ctx) {
  const ano = Number(data.slice(0, 4));
  const cfg = configAno(ano, ctx);
  const util = diaDaSemana(data) < 5;
  const naLicenca = util && (ctx.licencas || []).some((l) => data >= l.inicio && data <= l.fim);
  const feriado = feriadosDe(ano, cfg.carnaval, cfg.concelho).get(data) ?? null;
  const marcacao = ctx.marcacoes.get(data);
  const r = (tipo, marcado) => ({ tipo, naLicenca, feriado, marcado, meio: false });

  // Meio dia: só férias e faltas marcadas à mão; o resto do dia é trabalho.
  if (marcacao) return { ...r(marcacao, true), meio: (marcacao === 'ferias' || marcacao === 'falta') && !!ctx.meios?.has(data) };
  if (data < cfg.inicio) return r('fora', false);
  if (naLicenca) return r('licenca', false);
  if (feriado) return r('feriado', false);
  if (!util) return r('fim_de_semana', false);
  return r('trabalho', false);
}
