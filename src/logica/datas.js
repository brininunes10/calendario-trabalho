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

export function compararDatas(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
