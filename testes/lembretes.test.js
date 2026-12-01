import { test, expect } from 'vitest';
import { lembretesDoDia, agoraEmLisboa } from '../supabase/functions/lembretes/regras.js';

const tudo = { recibo: true, recibo_dia: 20, transitadas: true, ferias: true };
const dados = (extra = {}) => ({
  anos: new Map([[2026, { ano: 2026, inicio: '2026-03-02', ferias_transitadas: 0 }], [2027, { ano: 2027, inicio: '2027-01-01', ferias_transitadas: 3 }]]),
  recibos: new Set(['2026-03']),
  dias: new Map(),
  ...extra,
});
const chaves = (l) => l.map((x) => x.chave);

test('recibo: no dia escolhido e 5 dias depois, só se faltar o do mês anterior', () => {
  expect(lembretesDoDia('2026-11-20', tudo, dados())).toEqual([{ chave: 'recibo-2026-10-20', titulo: 'Recibo por registar', corpo: 'Ainda não registou o recibo de outubro. Registe-o para o comparar com os dias trabalhados.' }]);
  expect(chaves(lembretesDoDia('2026-11-25', tudo, dados()))).toEqual(['recibo-2026-10-25']);
  expect(lembretesDoDia('2026-11-21', tudo, dados())).toEqual([]);
  expect(lembretesDoDia('2026-04-20', tudo, dados())).toEqual([]); // março registado
  expect(lembretesDoDia('2026-03-20', tudo, dados())).toEqual([]); // fevereiro: antes do início
  expect(chaves(lembretesDoDia('2027-01-05', { ...tudo, recibo_dia: 5 }, dados()))).toEqual(['recibo-2026-12-5']);
  expect(lembretesDoDia('2026-11-20', { ...tudo, recibo: false }, dados())).toEqual([]);
});

test('recibo: o segundo aviso não passa do fim do mês', () => {
  expect(lembretesDoDia('2027-02-28', { ...tudo, recibo_dia: 28, transitadas: false }, dados())).toHaveLength(1);
  expect(chaves(lembretesDoDia('2026-11-28', { ...tudo, recibo_dia: 23 }, dados()))).toEqual(['recibo-2026-10-28']);
});

test('férias transitadas: 1 e 20 de abril, com o que ainda resta', () => {
  const d = dados({ dias: new Map([['2027-02-01', { tipo: 'ferias', meio: false }], ['2027-02-02', { tipo: 'ferias', meio: true }]]) });
  const [l] = lembretesDoDia('2027-04-01', { ...tudo, recibo: false }, d);
  expect(l).toMatchObject({ chave: 'transitadas-2027-1', corpo: 'Ainda tem 1,5 dias de férias do ano anterior. Use-os até 30 de abril.' });
  expect(chaves(lembretesDoDia('2027-04-20', { ...tudo, recibo: false }, d))).toEqual(['transitadas-2027-20']);
  expect(lembretesDoDia('2027-04-02', { ...tudo, recibo: false }, d)).toEqual([]);
  const gastas = dados({ dias: new Map([['2027-02-01', { tipo: 'ferias' }], ['2027-02-02', { tipo: 'ferias' }], ['2027-02-03', { tipo: 'ferias' }]]) });
  expect(lembretesDoDia('2027-04-01', { ...tudo, recibo: false }, gastas)).toEqual([]);
});

test('férias a começar: na véspera do primeiro dia', () => {
  const d = dados({ dias: new Map([['2026-12-21', { tipo: 'ferias' }], ['2026-12-22', { tipo: 'ferias' }]]) });
  expect(lembretesDoDia('2026-12-20', { ...tudo, recibo: false }, d)).toEqual([{ chave: 'ferias-2026-12-21', titulo: 'Férias amanhã', corpo: 'Amanhã começam as suas férias. Boas férias!' }]);
  expect(lembretesDoDia('2026-12-21', { ...tudo, recibo: false }, d)).toEqual([]);
  const meio = dados({ dias: new Map([['2026-12-21', { tipo: 'ferias', meio: true }]]) });
  expect(lembretesDoDia('2026-12-20', { ...tudo, recibo: false }, meio)[0].corpo).toBe('Amanhã tem meio dia de férias.');
  expect(lembretesDoDia('2026-12-20', { ...tudo, ferias: false, recibo: false }, d)).toEqual([]);
});

test('agora em Lisboa: hora de verão e de inverno', () => {
  expect(agoraEmLisboa(new Date('2026-07-01T18:30:00Z'))).toEqual({ data: '2026-07-01', hora: 19 });
  expect(agoraEmLisboa(new Date('2026-12-01T19:30:00Z'))).toEqual({ data: '2026-12-01', hora: 19 });
  expect(agoraEmLisboa(new Date('2026-12-31T23:30:00Z'))).toEqual({ data: '2026-12-31', hora: 23 });
});
