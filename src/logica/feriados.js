import { somarDias } from './datas.js';

const dois = (n) => String(n).padStart(2, '0');

// Páscoa gregoriana (algoritmo anónimo: Meeus/Jones/Butcher).
export function pascoa(ano) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${dois(mes)}-${dois(dia)}`;
}

// Mapa data -> nome. O Carnaval (Páscoa − 47) é tolerância e pode ser desligado.
export function feriados(ano, { carnaval = true } = {}) {
  const p = pascoa(ano);
  const fixos = [
    ['01-01', 'Ano Novo'],
    ['04-25', 'Dia da Liberdade'],
    ['05-01', 'Dia do Trabalhador'],
    ['06-10', 'Dia de Portugal'],
    ['06-24', 'São João (Porto)'],
    ['08-15', 'Assunção de Nossa Senhora'],
    ['10-05', 'Implantação da República'],
    ['11-01', 'Todos os Santos'],
    ['12-01', 'Restauração da Independência'],
    ['12-08', 'Imaculada Conceição'],
    ['12-25', 'Natal'],
  ];
  const mapa = new Map(fixos.map(([md, nome]) => [`${ano}-${md}`, nome]));
  mapa.set(somarDias(p, -2), 'Sexta-feira Santa');
  mapa.set(p, 'Páscoa');
  mapa.set(somarDias(p, 60), 'Corpo de Deus');
  if (carnaval) mapa.set(somarDias(p, -47), 'Carnaval');
  return mapa;
}
