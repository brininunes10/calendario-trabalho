const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

const moeda = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

export const euros = (cent) => moeda.format(cent / 100);
export const nomeMes = (mes) => MESES[mes - 1];
export const nomeDia = (i) => DIAS[i];

export function dataLonga(data) {
  const [a, m, d] = data.split('-').map(Number);
  return `${d} de ${nomeMes(m)} de ${a}`;
}
