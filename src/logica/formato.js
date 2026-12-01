const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

const moeda = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

export const euros = (cent) => moeda.format(cent / 100);
// Número de dias, com meio dia à portuguesa: 14 → '14', 14.5 → '14,5'.
export const numeroDias = (n) => (Number.isInteger(n) ? String(n) : n.toLocaleString('pt-PT', { maximumFractionDigits: 1 }));
export const nomeMes = (mes) => MESES[mes - 1];
export const nomeDia = (i) => DIAS[i];

export function dataLonga(data) {
  const [a, m, d] = data.split('-').map(Number);
  return `${d} de ${nomeMes(m)} de ${a}`;
}

const DIAS_LONGOS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
export const nomeDiaLongo = (i) => DIAS_LONGOS[i];

// '2026-11-05' → '5 de novembro'
export function diaEMes(data) {
  const [, m, d] = data.split('-').map(Number);
  return `${d} de ${nomeMes(m)}`;
}

// Limites dos valores escritos à mão (bem abaixo do int do servidor, 2 147 483 647 cêntimos).
export const MAX_VALOR_DIARIO_CENT = 100000; // 1000,00 €
export const MAX_VALOR_CENT = 100000000; // 1 000 000,00 €

// Texto escrito à mão ('132', '132,5', '1 234,00 €', '132.50') → cêntimos; null se vazio; NaN se inválido.
export function paraCent(texto) {
  let s = String(texto ?? '').replace(/[\s €]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  const [inteiros, dec = ''] = s.split('.');
  return Number(inteiros) * 100 + Number(dec.padEnd(2, '0'));
}
