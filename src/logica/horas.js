// Banco de horas a partir das notas, comparado com o horário de cada ano (anos.hora_entrada e
// anos.hora_saida, em Definições → Ano). Tudo em minutos.
// - Saída antecipada e entrada tardia: o tempo antes da saída normal ou depois da entrada normal desconta.
// - Horas a mais: o tempo antes da entrada normal ou depois da saída normal soma.
// - Consulta: o tempo fora fica à parte (falta justificada), sem mexer no saldo.
// - Os outros tipos não contam. Horas do lado contrário (sair mais tarde numa saída antecipada) também não.
import { configAno } from './dias.js';

const minutos = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);
const CONTAM = new Set(['saida_antecipada', 'entrada_tardia', 'consulta', 'horas_a_mais']);

// Tempo fora do horário (chegar depois, sair antes) e tempo a mais (chegar antes, sair depois).
function diferencas(nota, entrada, saida) {
  const e = minutos(nota.hora_entrada);
  const s = minutos(nota.hora_saida);
  return {
    fora: (e != null ? Math.max(0, e - entrada) : 0) + (s != null ? Math.max(0, saida - s) : 0),
    aMais: (e != null ? Math.max(0, entrada - e) : 0) + (s != null ? Math.max(0, s - saida) : 0),
  };
}

// notas: as atuais (lerNotas), de qualquer mês ou ano. ctx: para o horário de cada ano.
// contadas: notas que entraram nas contas; semHorario: notas que contariam mas o ano não tem horário.
export function bancoDeHoras(notas, ctx) {
  const r = { mais: 0, menos: 0, saldo: 0, consultas: 0, contadas: 0, semHorario: 0 };
  for (const n of notas) {
    if (!CONTAM.has(n.tipo) || (!n.hora_entrada && !n.hora_saida)) continue;
    const cfg = configAno(Number(n.data.slice(0, 4)), ctx);
    const entrada = minutos(cfg.hora_entrada);
    const saida = minutos(cfg.hora_saida);
    if (entrada == null || saida == null) { r.semHorario++; continue; }
    const { fora, aMais } = diferencas(n, entrada, saida);
    if (n.tipo === 'consulta') r.consultas += fora;
    else if (n.tipo === 'horas_a_mais') r.mais += aMais;
    else r.menos += fora;
    if (fora || aMais) r.contadas++;
  }
  r.saldo = r.mais - r.menos;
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
