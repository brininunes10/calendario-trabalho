// Ano sem linha (spec 6): ao ser aberto pela primeira vez cria-se com início 1/1, 22 dias de férias,
// valor diário e Carnaval copiados do ano anterior e transitadas = férias por gozar do ano anterior.
import { totaisAno } from './totais.js';

// Hora da linha criada sozinha: a mais antiga possível, para perder contra qualquer linha
// deste ano escrita à mão (neste ou noutro aparelho) na regra "ganha a mais recente".
export const HORA_POR_OMISSAO = new Date(0).toISOString();

// Devolve a linha a criar, ou null. Só se o ano anterior tem linha (encadeado, nunca saltos)
// e o ano não está mais de um ano à frente de hoje (folhear o futuro não cria anos).
export function anoNovo(ano, ctx, hoje) {
  if (ctx.anos.has(ano)) return null;
  const anterior = ctx.anos.get(ano - 1);
  if (!anterior || ano > Number(hoje.slice(0, 4)) + 1) return null;
  return {
    ano,
    inicio: `${ano}-01-01`,
    dias_ferias: 22,
    ferias_transitadas: Math.max(0, totaisAno(ano - 1, ctx, hoje).feriasPorGozar),
    valor_diario_cent: anterior.valor_diario_cent,
    carnaval: anterior.carnaval,
  };
}
