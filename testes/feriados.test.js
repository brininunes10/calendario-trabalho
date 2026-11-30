import { test, expect } from 'vitest';
import { pascoa, feriados } from '../src/logica/feriados.js';

test('pascoa', () => {
  expect(pascoa(2026)).toBe('2026-04-05');
  expect(pascoa(2027)).toBe('2027-03-28');
  expect(pascoa(2024)).toBe('2024-03-31');
});

test('feriados 2026 com carnaval e concelho Porto = 15 dias do Excel', () => {
  expect([...feriados(2026, { carnaval: true, concelho: 'porto' }).keys()].sort()).toEqual([
    '2026-01-01', '2026-02-17', '2026-04-03', '2026-04-05', '2026-04-25', '2026-05-01',
    '2026-06-04', '2026-06-10', '2026-06-24', '2026-08-15', '2026-10-05', '2026-11-01',
    '2026-12-01', '2026-12-08', '2026-12-25',
  ]);
});

test('sem carnaval', () => expect(feriados(2026, { carnaval: false }).has('2026-02-17')).toBe(false));

test('nomes', () => expect(feriados(2026, { carnaval: true, concelho: 'porto' }).get('2026-06-24')).toBe('São João (Porto)'));

test('sem concelho não há feriado municipal', () => {
  expect(feriados(2026).has('2026-06-24')).toBe(false);
  expect(feriados(2026, { concelho: null }).size).toBe(14);
  expect(feriados(2026, { concelho: 'desconhecido' }).size).toBe(14);
});
