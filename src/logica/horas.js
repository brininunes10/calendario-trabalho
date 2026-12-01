// Banco de horas a partir das notas, comparado com o horário de cada ano (anos.hora_entrada e
// anos.hora_saida, em Definições → Ano). Tudo em minutos.
// - Saída antecipada e entrada tardia: o tempo antes da saída normal ou depois da entrada normal desconta.
// - Horas a mais: o tempo antes da entrada normal ou depois da saída normal soma.
// - Consulta: o tempo fora fica à parte (falta justificada), sem mexer no saldo.
// - Os outros tipos não contam. Horas do lado contrário (sair mais tarde numa saída antecipada) também não.
import { configAno } from './dias.js';

const minutos = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);
const CONTAM = new Set(['saida_antecipada', 'entrada_tardia', 'consulta', 'horas_a_mais']);
// Trabalho no almoço: o tempo escrito na nota (minutos) soma ao saldo, com ou sem horário.

// Tempo fora do horário (chegar depois, sair antes) e tempo a mais (chegar antes, sair depois).
function diferencas(nota, entrada, saida) {
  const e = minutos(nota.hora_entrada);
  const s = minutos(nota.hora_saida);
  return {
    fora: (e != null ? Math.max(0, e - entrada) : 0) + (s != null ? Math.max(0, saida - s) : 0),
    aMais: (e != null ? Math.max(0, entrada - e) : 0) + (s != null ? Math.max(0, s - saida) : 0),
  };
}

// Conta de uma nota: null se não entra (tipo que não conta ou sem horas); { semHorario: true } se o
// ano não tem horário; senão { saldo, consulta } em minutos (saldo com sinal; consulta à parte).
export function minutosDaNota(n, ctx) {
  if (n.tipo === 'almoco') return n.minutos > 0 ? { saldo: n.minutos, consulta: 0, almoco: n.minutos } : null;
  if (!CONTAM.has(n.tipo) || (!n.hora_entrada && !n.hora_saida)) return null;
  const cfg = configAno(Number(n.data.slice(0, 4)), ctx);
  const entrada = minutos(cfg.hora_entrada);
  const saida = minutos(cfg.hora_saida);
  if (entrada == null || saida == null) return { semHorario: true };
  const { fora, aMais } = diferencas(n, entrada, saida);
  if (n.tipo === 'consulta') return { saldo: 0, consulta: fora };
  return { saldo: n.tipo === 'horas_a_mais' ? aMais : -fora, consulta: 0 };
}

// notas: as atuais (lerNotas), de qualquer mês ou ano. ctx: para o horário de cada ano.
// contadas: notas que entraram nas contas; semHorario: notas que contariam mas o ano não tem horário.
export function bancoDeHoras(notas, ctx) {
  const r = { mais: 0, menos: 0, almoco: 0, saldo: 0, consultas: 0, contadas: 0, semHorario: 0 };
  for (const n of notas) {
    const m = minutosDaNota(n, ctx);
    if (!m) continue;
    if (m.semHorario) { r.semHorario++; continue; }
    if (m.almoco) r.almoco += m.almoco;
    else if (m.saldo > 0) r.mais += m.saldo;
    else r.menos -= m.saldo;
    r.consultas += m.consulta;
    if (m.saldo || m.consulta) r.contadas++;
  }
  r.saldo = r.mais + r.almoco - r.menos;
  return r;
}

// 90 → "1 h 30"; com sinal: "+1 h 30" / "−1 h 30" (sinal de menos tipográfico); 0 → "0 min".
export function formatoHoras(min, { sinal = false } = {}) {
  const a = Math.abs(min);
  const h = Math.floor(a / 60);
  const m = a % 60;
  const texto = h ? (m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`) : `${m} min`;
  if (!sinal || !min) return texto;
  return `${min > 0 ? '+' : '−'}${texto}`;
}
