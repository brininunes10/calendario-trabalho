import { test, expect } from 'vitest';
import { versaoAtual, notasAtuais, pessoasUsadas, notasCsv } from '../src/logica/notas.js';

const v = (id, nota_id, versao, data, extra = {}) => ({
  id, nota_id, versao, data, tipo: 'outro', hora_entrada: null, hora_saida: null, pessoa: null,
  texto: '', arquivada: false, anexos_ocultos: [], criada_no_aparelho: '2026-01-01T00:00:00.000Z', ...extra,
});
const notas = [
  { id: 'n1', criada_em: '2026-03-31T10:00:00Z', criada_no_aparelho: '2026-03-31T09:59:00Z' },
  { id: 'n2', criada_em: '2026-04-10T10:00:00Z', criada_no_aparelho: '2026-04-10T10:00:00Z' },
  { id: 'n3', criada_no_aparelho: '2026-04-20T10:00:00Z' },
];

test('versaoAtual e filtro por mês usa a data da versão atual', () => {
  const versoes = [
    v('a', 'n1', 1, '2026-03-31'),
    v('b', 'n1', 2, '2026-04-01', { texto: 'mudada de dia' }),
    v('c', 'n2', 1, '2026-04-10', { tipo: 'consulta' }),
  ];
  expect(versaoAtual(versoes.filter((x) => x.nota_id === 'n1')).id).toBe('b');
  // Versões ainda não sincronizadas (sem número) vêm depois, pela hora do aparelho.
  expect(versaoAtual([
    v('x', 'n1', null, '2026-04-03', { criada_no_aparelho: '2026-04-03T10:00:00Z' }),
    v('y', 'n1', 2, '2026-04-01'),
    v('z', 'n1', undefined, '2026-04-02', { criada_no_aparelho: '2026-04-02T10:00:00Z' }),
    v('w', 'n1', 1, '2026-03-31'),
  ]).id).toBe('x');
  expect(notasAtuais(notas, versoes, { mes: '2026-03' })).toEqual([]);
  const abril = notasAtuais(notas, versoes, { mes: '2026-04' });
  expect(abril.map((n) => n.id)).toEqual(['n2', 'n1']);
  expect(abril[1]).toMatchObject({ id: 'n1', data: '2026-04-01', texto: 'mudada de dia', versoes: 2, versao_id: 'b', criada_em: '2026-03-31T10:00:00Z' });
  expect(notasAtuais(notas, versoes, { tipo: 'consulta' }).map((n) => n.id)).toEqual(['n2']);
  // Nota sem versões não aparece; nota por sincronizar usa a hora do aparelho.
  const n3 = notasAtuais(notas, [...versoes, v('d', 'n3', null, '2026-04-20')], {}).find((n) => n.id === 'n3');
  expect(n3.criada_em).toBe('2026-04-20T10:00:00Z');
});

test('procura por texto e pessoa, sem acentos nem maiúsculas', () => {
  const versoes = [
    v('a', 'n1', 1, '2026-04-01', { texto: 'Saí às 15h para a CONSULTA', pessoa: 'Chefia' }),
    v('c', 'n2', 1, '2026-04-10', { texto: 'outra', pessoa: 'Recursos humanos' }),
  ];
  expect(notasAtuais(notas, versoes, { texto: 'sai as 15' }).map((n) => n.id)).toEqual(['n1']);
  expect(notasAtuais(notas, versoes, { texto: 'recursos' }).map((n) => n.id)).toEqual(['n2']);
  expect(notasAtuais(notas, versoes, { pessoa: 'Chefia' }).map((n) => n.id)).toEqual(['n1']);
});

test('arquivadas escondidas por omissão', () => {
  const versoes = [
    v('a', 'n1', 1, '2026-04-01'),
    v('b', 'n1', 2, '2026-04-01', { arquivada: true }),
    v('c', 'n2', 1, '2026-04-10'),
  ];
  expect(notasAtuais(notas, versoes, {}).map((n) => n.id)).toEqual(['n2']);
  expect(notasAtuais(notas, versoes, { arquivadas: true }).map((n) => n.id)).toEqual(['n2', 'n1']);
});

test('pessoasUsadas sem repetidos, ordem alfabética pt', () => {
  expect(pessoasUsadas([
    v('a', 'n1', 1, '2026-04-01', { pessoa: 'Óscar' }),
    v('b', 'n1', 2, '2026-04-01', { pessoa: 'Chefia ' }),
    v('c', 'n2', 1, '2026-04-10', { pessoa: 'Ana' }),
    v('d', 'n2', 2, '2026-04-10', { pessoa: 'Chefia' }),
    v('e', 'n3', 1, '2026-04-10', { pessoa: 'Pedro' }),
    v('f', 'n3', 2, '2026-04-10', { pessoa: '' }),
    v('g', 'n3', 3, '2026-04-10', { pessoa: null }),
  ])).toEqual(['Ana', 'Chefia', 'Óscar', 'Pedro']);
});

test('CSV com BOM, ; e aspas', () => expect(notasCsv([{data:'2026-11-05', tipo:'consulta', hora_entrada:null, hora_saida:'15:30', pessoa:'Chefia; turno "A"', texto:'linha1\nlinha2', versoes:2, criada_em:'2026-11-05T15:40:00Z'}])).toBe('﻿Data;Tipo;Entrada;Saída;Minutos no almoço;Quem;Texto;Versões;Criada em\r\n2026-11-05;Consulta;;15:30;;"Chefia; turno ""A""";"linha1\nlinha2";2;05/11/2026 15:40\r\n'));

test('CSV: hora de Lisboa no verão, horas do servidor e fórmulas desligadas', () => {
  const csv = notasCsv([{ data: '2026-07-01', tipo: 'indicacao_chefia', hora_entrada: '09:15:00', hora_saida: null, pessoa: null, texto: '=SOMA(A1)', versoes: 1, criada_em: '2026-07-01T23:30:00+00:00' }]);
  expect(csv.split('\r\n')[1]).toBe("2026-07-01;Indicação da chefia;09:15;;;;'=SOMA(A1);1;02/07/2026 00:30");
  const outros = notasCsv([{ data: '2026-07-01', tipo: 'outro', pessoa: '@chefia', texto: '-15 min; +351 900', versoes: 1, criada_em: null }]);
  expect(outros.split('\r\n')[1]).toBe(`2026-07-01;Outro;;;;'@chefia;"-15 min; +351 900";1;`);
  expect(notasCsv([])).toBe('﻿Data;Tipo;Entrada;Saída;Minutos no almoço;Quem;Texto;Versões;Criada em\r\n');
});

test('trabalho no almoço: horas da nota e coluna do CSV', async () => {
  const { horasDaNota } = await import('../src/logica/notas.js');
  expect(horasDaNota({ tipo: 'almoco', minutos: 90, hora_entrada: null, hora_saida: null })).toEqual(['1 h 30 no almoço']);
  expect(horasDaNota({ tipo: 'consulta', minutos: 90, hora_saida: '15:30:00' })).toEqual(['Saída 15:30']);
  expect(notasCsv([{ data: '2026-11-05', tipo: 'almoco', minutos: 45, versoes: 1, criada_em: '2026-11-05T13:40:00Z' }]))
    .toContain('2026-11-05;Trabalho no almoço;;;45;;;1;');
});
