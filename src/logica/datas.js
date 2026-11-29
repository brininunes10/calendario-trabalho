// Datas como texto 'AAAA-MM-DD'; toda a aritmética em UTC (sem efeito da mudança de hora).

const MS_DIA = 86400000;

function paraUTC(data) {
  const [a, m, d] = data.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

function deUTC(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function somarDias(data, n) {
  return deUTC(paraUTC(data) + n * MS_DIA);
}

// 0 = segunda … 6 = domingo
export function diaDaSemana(data) {
  return (new Date(paraUTC(data)).getUTCDay() + 6) % 7;
}

export function diasDoMes(ano, mes) {
  const total = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const mm = String(mes).padStart(2, '0');
  return Array.from({ length: total }, (_, i) => `${ano}-${mm}-${String(i + 1).padStart(2, '0')}`);
}

export function intervalo(inicio, fim) {
  const dias = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

// 'AAAA-MM-DD' que existe no calendário (recusa 2026-02-30, 2026-13-01, …).
export function dataValida(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === s;
}
