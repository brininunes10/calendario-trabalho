import { test, expect } from 'vitest';
import { diaEMes, nomeDiaLongo, paraCent } from '../src/logica/formato.js';

test('dia e mês por extenso', () => {
  expect(diaEMes('2026-11-05')).toBe('5 de novembro');
  expect(nomeDiaLongo(1)).toBe('Terça');
});

test('valor escrito à mão em cêntimos', () => {
  expect(paraCent('')).toBeNull();
  expect(paraCent('  ')).toBeNull();
  expect(paraCent('132')).toBe(13200);
  expect(paraCent('132,5')).toBe(13250);
  expect(paraCent('132,05')).toBe(13205);
  expect(paraCent('1 176,00 €')).toBe(117600);
  expect(paraCent('1.176,00')).toBe(117600);
  expect(paraCent('132.50')).toBe(13250);
  expect(paraCent('12,345')).toBeNaN();
  expect(paraCent('-3')).toBeNaN();
  expect(paraCent('abc')).toBeNaN();
});

test('limites dos valores em euros cabem com folga no int do Postgres', async () => {
  const { MAX_VALOR_DIARIO_CENT, MAX_VALOR_CENT, euros } = await import('../src/logica/formato.js');
  expect(MAX_VALOR_DIARIO_CENT).toBe(100000);
  expect(MAX_VALOR_CENT).toBe(100000000);
  expect(MAX_VALOR_CENT).toBeLessThan(2 ** 31);
  expect(euros(MAX_VALOR_DIARIO_CENT).replace(/\s/g, ' ')).toBe('1000,00 €');
  expect(euros(MAX_VALOR_CENT).replace(/\s/g, ' ')).toBe('1 000 000,00 €');
});
