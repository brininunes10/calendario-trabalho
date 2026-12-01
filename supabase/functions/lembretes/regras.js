// Que lembretes mandar hoje a uma inscrição (um aparelho). Sem dependências: corre na Edge Function
// (Deno) e nos testes (Node). Datas em 'AAAA-MM-DD', no fuso de Lisboa.
//
// - Recibo por registar: no dia escolhido (recibo_dia, 1 a 28) e 5 dias depois, se o recibo do mês
//   anterior ainda não foi registado e esse mês já contava (início do ano antes do fim do mês).
// - Férias transitadas a acabar: a 1 e a 20 de abril, se ainda houver dias do ano anterior por gozar
//   (transitadas menos as férias marcadas no ano; o prazo é 30 de abril).
// - Férias a começar: na véspera do primeiro dia de férias marcado (um dia de férias cujo dia
//   anterior não é de férias).

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function somarDias(data, n) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const diasNoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const numero = (n) => (Number.isInteger(n) ? String(n) : String(n).replace('.', ','));

// dados: { anos: Map(ano → linha), recibos: Set('AAAA-MM'), dias: Map(data → { tipo, meio }) }
export function lembretesDoDia(hoje, inscricao, dados) {
  const [ano, mes, dia] = hoje.split('-').map(Number);
  const saida = [];

  if (inscricao.recibo) {
    const marcado = Math.min(Math.max(1, inscricao.recibo_dia ?? 20), 28);
    const segundo = marcado + 5;
    if (dia === marcado || (dia === segundo && segundo <= diasNoMes(ano, mes))) {
      const anoAnt = mes === 1 ? ano - 1 : ano;
      const mesAnt = mes === 1 ? 12 : mes - 1;
      const chave = `${anoAnt}-${String(mesAnt).padStart(2, '0')}`;
      const linha = dados.anos.get(anoAnt);
      const contava = linha && linha.inicio <= `${chave}-${diasNoMes(anoAnt, mesAnt)}`;
      if (contava && !dados.recibos.has(chave)) {
        saida.push({
          chave: `recibo-${chave}-${dia}`,
          titulo: 'Recibo por registar',
          corpo: `Ainda não registou o recibo de ${MESES[mesAnt - 1]}. Registe-o para o comparar com os dias trabalhados.`,
        });
      }
    }
  }

  if (inscricao.transitadas && mes === 4 && (dia === 1 || dia === 20)) {
    const linha = dados.anos.get(ano);
    if (linha?.ferias_transitadas > 0) {
      let usadas = 0;
      for (const [data, d] of dados.dias) {
        if (data.startsWith(`${ano}-`) && d.tipo === 'ferias') usadas += d.meio ? 0.5 : 1;
      }
      const restam = linha.ferias_transitadas - usadas;
      if (restam > 0) {
        saida.push({
          chave: `transitadas-${ano}-${dia}`,
          titulo: 'Férias do ano anterior',
          corpo: `Ainda tem ${numero(restam)} ${restam === 1 ? 'dia' : 'dias'} de férias do ano anterior. Use-os até 30 de abril.`,
        });
      }
    }
  }

  if (inscricao.ferias) {
    const amanha = somarDias(hoje, 1);
    if (dados.dias.get(amanha)?.tipo === 'ferias' && dados.dias.get(hoje)?.tipo !== 'ferias') {
      saida.push({
        chave: `ferias-${amanha}`,
        titulo: 'Férias amanhã',
        corpo: dados.dias.get(amanha).meio ? 'Amanhã tem meio dia de férias.' : 'Amanhã começam as suas férias. Boas férias!',
      });
    }
  }
  return saida;
}

// Data e hora de agora em Lisboa: { data: 'AAAA-MM-DD', hora: 0–23 }.
export function agoraEmLisboa(agora = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(agora).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}
