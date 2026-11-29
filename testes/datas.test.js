import { test, expect } from 'vitest';
import { somarDias, diaDaSemana, diasDoMes, intervalo, dataValida } from '../src/logica/datas.js';

test('datas UTC na mudança de hora', () => {
  expect(somarDias('2026-03-28', 1)).toBe('2026-03-29');
  expect(somarDias('2026-03-29', 1)).toBe('2026-03-30');
  expect(intervalo('2026-10-24', '2026-10-26')).toEqual(['2026-10-24', '2026-10-25', '2026-10-26']);
  expect(diaDaSemana('2026-11-27')).toBe(4);
  expect(diasDoMes(2026, 2)).toHaveLength(28);
});

test('extremos', () => {
  expect(diaDaSemana('2026-11-23')).toBe(0);
  expect(diaDaSemana('2026-11-22')).toBe(6);
  expect(diasDoMes(2024, 2)).toHaveLength(29);
  expect(somarDias('2026-01-01', -1)).toBe('2025-12-31');
  expect(intervalo('2026-01-02', '2026-01-01')).toEqual([]);
});

test('dataValida: só datas que existem no calendário', () => {
  expect(dataValida('2026-02-28')).toBe(true);
  expect(dataValida('2028-02-29')).toBe(true);
  expect(dataValida('2026-02-29')).toBe(false);
  expect(dataValida('2026-04-31')).toBe(false);
  expect(dataValida('2026-1-05')).toBe(false);
  expect(dataValida('')).toBe(false);
  expect(dataValida(null)).toBe(false);
});
