import { test, expect } from 'vitest';
import { ctx } from './fixtures/calendario-sintetico.js';
import { eventosDoAno, icsDoAno } from '../src/logica/ics.js';

const AGORA = new Date('2026-11-27T10:00:00Z');

test('férias seguidas num só evento; licença com a descrição', () => {
  expect(eventosDoAno(2026, ctx)).toEqual([
    { uid: 'ferias-2026-03-10', inicio: '2026-03-10', fim: '2026-03-12', resumo: 'Férias', descricao: '3 dias de férias' },
    { uid: 'licenca-lic1', inicio: '2026-05-04', fim: '2026-05-15', resumo: 'Licença de exemplo' },
    { uid: 'ferias-2026-12-21', inicio: '2026-12-21', fim: '2026-12-23', resumo: 'Férias', descricao: '3 dias de férias' },
  ]);
});

test('fim de semana e feriado a meio não cortam as férias; meio dia à parte; um dia de trabalho corta', () => {
  const c = {
    ...ctx,
    // 1–2 de abril, Sexta-feira Santa (3), fim de semana, 6–7; trabalho a 8; 9 férias; 10 meio dia.
    marcacoes: new Map([['2026-04-01', 'ferias'], ['2026-04-02', 'ferias'], ['2026-04-06', 'ferias'], ['2026-04-07', 'ferias'], ['2026-04-09', 'ferias'], ['2026-04-10', 'ferias']]),
    meios: new Set(['2026-04-10']),
    licencas: [],
  };
  expect(eventosDoAno(2026, c)).toEqual([
    { uid: 'ferias-2026-04-01', inicio: '2026-04-01', fim: '2026-04-07', resumo: 'Férias', descricao: '4 dias de férias' },
    { uid: 'ferias-2026-04-09', inicio: '2026-04-09', fim: '2026-04-09', resumo: 'Férias', descricao: '1 dia de férias' },
    { uid: 'meio-dia-2026-04-10', inicio: '2026-04-10', fim: '2026-04-10', resumo: 'Meio dia de férias' },
  ]);
});

test('ficheiro .ics: CRLF, dia inteiro com DTEND no dia seguinte, texto escapado e linhas dobradas', () => {
  const c = { ...ctx, licencas: [{ id: 'x', inicio: '2026-06-01', fim: '2026-06-30', descricao: 'parental; com vírgulas, e uma descrição muito comprida que passa dos setenta e cinco octetos' }] };
  const ics = icsDoAno(2026, c, AGORA);
  expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
  expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  expect(ics).toContain('DTSTART;VALUE=DATE:20260310\r\nDTEND;VALUE=DATE:20260313\r\n');
  expect(ics).toContain('DTSTAMP:20261127T100000Z');
  expect(ics).toContain('UID:licenca-x@calendario.mealheiroapp.pt');
  expect(ics).toContain('SUMMARY:Licença: parental\; com vírgulas\\, e uma');
  for (const linha of ics.split('\r\n')) expect(new TextEncoder().encode(linha).length).toBeLessThanOrEqual(75);
  // Desdobrada, a linha fica inteira.
  expect(ics.replace(/\r\n /g, '')).toContain('passa dos setenta e cinco octetos');
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
});
