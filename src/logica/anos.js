// Ano sem linha (spec 6): ao ser aberto pela primeira vez cria-se com início 1/1, 22 dias de férias,
// valor diário, Carnaval e concelho (feriado municipal) copiados do ano anterior e transitadas = férias por gozar do ano anterior.
import { totaisAno } from './totais.js';

// Hora da linha criada sozinha: a mais antiga possível, para perder contra qualquer linha
// deste ano escrita à mão (neste ou noutro aparelho) na regra "ganha a mais recente".
export const HORA_POR_OMISSAO = new Date(0).toISOString();

// Valores de um ano sem linha, calculados agora a partir do ano anterior (que tem de ter linha).
// null se já tem linha ou não há ano anterior para copiar.
export function propostaAno(ano, ctx, hoje) {
  if (ctx.anos.has(ano)) return null;
  const anterior = ctx.anos.get(ano - 1);
  if (!anterior) return null;
  return {
    ano,
    inicio: `${ano}-01-01`,
    dias_ferias: 22,
    ferias_transitadas: Math.max(0, totaisAno(ano - 1, ctx, hoje).feriasPorGozar),
    valor_diario_cent: anterior.valor_diario_cent,
    carnaval: anterior.carnaval,
    concelho: anterior.concelho ?? null,
    hora_entrada: anterior.hora_entrada ?? null,
    hora_saida: anterior.hora_saida ?? null,
    almoco_min: anterior.almoco_min ?? null,
  };
}

// Linha a criar sozinha, ou null. Só para anos que já começaram (ano ≤ ano de hoje): antes disso
// as férias do ano anterior ainda podem mudar e as transitadas ficariam congeladas.
// Anos futuros mostram a proposta (propostaAno) sem a gravar.
export function anoNovo(ano, ctx, hoje) {
  if (ano > Number(hoje.slice(0, 4))) return null;
  return propostaAno(ano, ctx, hoje);
}

// Contexto para mostrar um ano: sem linha, usa a proposta (em memória, nunca gravada), como as
// Definições. Assim Mês, Ano e Definições mostram as mesmas transitadas para um ano futuro.
export function comProposta(ano, ctx, hoje) {
  const proposta = propostaAno(ano, ctx, hoje);
  return proposta ? { ...ctx, anos: new Map(ctx.anos).set(ano, proposta) } : ctx;
}
