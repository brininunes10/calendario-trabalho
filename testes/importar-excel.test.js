import { test, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { lerWorkbook, resumoImportacao, folhasValidas } from '../src/logica/importar-excel.js';
import { diasDoMes, diaDaSemana } from '../src/logica/datas.js';

const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

function fazerWorkbook(ano, letras) {
  const ws = {};
  const cel = (c, r) => XLSX.utils.encode_cell({ c, r: r - 1 });
  for (let c = 1; c <= 37; c++) ws[cel(c, 1)] = { t: 's', v: SEMANA[(c - 1) % 7] };
  for (let m = 1; m <= 12; m++) {
    const rPar = m * 2;
    ws[cel(0, rPar)] = { t: 's', v: MESES[m - 1] };
    const dias = diasDoMes(ano, m);
    dias.forEach((data, i) => {
      const c = 1 + diaDaSemana(dias[0]) + i;
      ws[cel(c, rPar + 1)] = { t: 'n', v: i + 1 };
      if (letras[data] !== undefined) ws[cel(c, rPar)] = { t: 's', v: letras[data] };
    });
    ws[cel(38, rPar)] = { t: 's', f: `COUNTIF(B${rPar}:AL${rPar},"V")`, v: 'V' };
    ws[cel(38, rPar + 1)] = { t: 'n', v: 19 };
  }
  for (let c = 1; c <= 37; c++) ws[cel(c, 26)] = { t: 's', v: SEMANA[(c - 1) % 7] };
  ws[cel(6, 28)] = { t: 's', v: 'V' };
  ws[cel(13, 28)] = { t: 's', v: 'X' };
  ws[cel(20, 28)] = { t: 's', v: 'L' };
  ws['!ref'] = 'A1:AO28';
  return { SheetNames: [String(ano)], Sheets: { [String(ano)]: ws } };
}

test('lê V, X e L nas datas certas', () => {
  const wb = fazerWorkbook(2026, { '2026-01-05': 'V', '2026-04-28': 'X', '2026-06-22': 'L', '2026-12-23': 'X' });
  expect(lerWorkbook(wb)).toEqual([{ ano: 2026, marcacoes: [['2026-01-05', 'trabalho'], ['2026-04-28', 'ferias'], ['2026-06-22', 'licenca'], ['2026-12-23', 'ferias']] }]);
});
test('folha vazia (2027) não cria nada', () => expect(lerWorkbook(fazerWorkbook(2027, {}))).toEqual([{ ano: 2027, marcacoes: [] }]));
test('ignora folhas sem nome de ano e letras desconhecidas', () => {
  const wb = fazerWorkbook(2026, { '2026-03-02': 'Q' });
  wb.SheetNames.push('Notas');
  wb.Sheets.Notas = {};
  expect(lerWorkbook(wb)).toEqual([{ ano: 2026, marcacoes: [] }]);
});
test('minúsculas e espaços', () => expect(lerWorkbook(fazerWorkbook(2026, { '2026-03-02': ' v ' }))[0].marcacoes).toEqual([['2026-03-02', 'trabalho']]));
test('resumo', () => expect(resumoImportacao({ ano: 2026, marcacoes: [['2026-01-05', 'trabalho'], ['2026-04-28', 'ferias']] })).toEqual({ ano: 2026, trabalho: 1, ferias: 1, licenca: 0 }));

test('folhas com o mesmo ano (nomes com espaços) juntam-se numa só', () => {
  const a = fazerWorkbook(2026, { '2026-01-05': 'V', '2026-02-02': 'X' });
  const b = fazerWorkbook(2026, { '2026-02-02': 'L', '2026-03-02': 'V' });
  const wb = { SheetNames: ['2026', ' 2026 '], Sheets: { 2026: a.Sheets['2026'], ' 2026 ': b.Sheets['2026'] } };
  // A última folha ganha no mesmo dia.
  expect(lerWorkbook(wb)).toEqual([{ ano: 2026, marcacoes: [['2026-01-05', 'trabalho'], ['2026-02-02', 'licenca'], ['2026-03-02', 'trabalho']] }]);
});

test('o que vem do worker valida-se outra vez: datas que existem no calendário, tipos e anos conhecidos', () => {
  expect(folhasValidas('x')).toBeNull();
  expect(folhasValidas([
    { ano: 2026, marcacoes: [['2026-02-30', 'trabalho'], ['2026-13-01', 'ferias'], ['2026-02-28', 'ferias'], ['2027-01-04', 'trabalho'], ['2026-03-02', 'feriado'], 'lixo'] },
    { ano: 1999, marcacoes: [['1999-01-04', 'trabalho']] },
    { ano: '2027', marcacoes: null },
  ])).toEqual([{ ano: 2026, marcacoes: [['2026-02-28', 'ferias']] }, { ano: 2027, marcacoes: [] }]);
});
