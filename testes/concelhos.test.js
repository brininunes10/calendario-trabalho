import { test, expect } from 'vitest';
import { CONCELHOS, concelho } from '../src/logica/concelhos.js';
import { dataFeriadoMunicipal, feriados } from '../src/logica/feriados.js';

test('os 308 concelhos, com ids únicos e nomes com acentos', () => {
  expect(CONCELHOS).toHaveLength(308);
  expect(new Set(CONCELHOS.map((c) => c.id)).size).toBe(308);
  for (const c of CONCELHOS) {
    expect(c.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(c.nome.length).toBeGreaterThan(1);
    expect(c.feriado.length).toBeGreaterThan(1);
    // Exatamente uma regra.
    expect([c.data != null, c.pascoa != null, c.semana != null].filter(Boolean)).toHaveLength(1);
    if (c.data) expect(c.data).toMatch(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
    if (c.semana != null) expect(c.desde).toMatch(/^\d{2}-\d{2}$/);
  }
  expect(concelho('agueda').nome).toBe('Águeda');
  expect(concelho('sao-joao-da-madeira').nome).toBe('São João da Madeira');
});

test('por região: 18 distritos, Açores (19) e Madeira (11)', () => {
  const n = (d) => CONCELHOS.filter((c) => c.distrito === d).length;
  expect(new Set(CONCELHOS.map((c) => c.distrito)).size).toBe(20);
  expect(n('Açores')).toBe(19);
  expect(n('Madeira')).toBe(11);
  expect(n('Lisboa')).toBe(16);
  expect(n('Porto')).toBe(18);
  // Nomes repetidos ficam com a região no id.
  expect(concelho('lagoa-faro').distrito).toBe('Faro');
  expect(concelho('lagoa-acores').distrito).toBe('Açores');
  expect(concelho('calheta-madeira').data).toBe('06-24');
  expect(concelho('calheta-acores').data).toBe('11-25');
});

test('feriados conhecidos', () => {
  expect(concelho('porto')).toMatchObject({ nome: 'Porto', data: '06-24', feriado: 'São João' });
  expect(concelho('lisboa')).toMatchObject({ data: '06-13', feriado: 'Santo António' });
  expect(concelho('coimbra')).toMatchObject({ data: '07-04', feriado: 'Rainha Santa Isabel' });
  expect(concelho('braga')).toMatchObject({ data: '06-24' });
  expect(concelho('nao-existe')).toBeNull();
  expect(concelho(null)).toBeNull();
});

test('regras ligadas à Páscoa e ao dia da semana', () => {
  // Páscoa 2026: 5 de abril.
  expect(concelho('beja').feriado).toBe('Quinta-feira da Ascensão');
  expect(dataFeriadoMunicipal(concelho('beja'), 2026)).toBe('2026-05-14');
  expect(dataFeriadoMunicipal(concelho('beja'), 2027)).toBe('2027-05-06');
  expect(dataFeriadoMunicipal(concelho('ilhavo'), 2026)).toBe('2026-04-06'); // Segunda-feira de Páscoa
  expect(dataFeriadoMunicipal(concelho('matosinhos'), 2026)).toBe('2026-05-26'); // Terça-feira de Pentecostes
  expect(dataFeriadoMunicipal(concelho('ponta-delgada'), 2026)).toBe('2026-05-11');
  expect(dataFeriadoMunicipal(concelho('ponta-delgada'), 2027)).toBe('2027-05-03');
  // Maia: segunda-feira a seguir ao 2.º domingo de julho.
  expect(dataFeriadoMunicipal(concelho('maia'), 2026)).toBe('2026-07-13');
  expect(dataFeriadoMunicipal(concelho('maia'), 2027)).toBe('2027-07-12');
  // Gondomar: 1.ª segunda-feira de outubro.
  expect(dataFeriadoMunicipal(concelho('gondomar'), 2026)).toBe('2026-10-05');
  expect(dataFeriadoMunicipal(concelho('gondomar'), 2029)).toBe('2029-10-01');
  // Alcoutim: sexta-feira das festas (2.ª sexta de setembro).
  expect(dataFeriadoMunicipal(concelho('alcoutim'), 2026)).toBe('2026-09-11');
  expect(dataFeriadoMunicipal(concelho('porto'), 2026)).toBe('2026-06-24');
});

test('o Corpo de Deus é nacional: nenhum concelho o repete', () => {
  for (const c of CONCELHOS) expect(c.pascoa).not.toBe(60);
});

test('feriado municipal no mapa de feriados', () => {
  expect(feriados(2026, { concelho: 'lisboa' }).get('2026-06-13')).toBe('Santo António (Lisboa)');
  expect(feriados(2026, { concelho: 'beja' }).get('2026-05-14')).toBe('Quinta-feira da Ascensão (Beja)');
  // 13 nacionais + o municipal.
  expect(feriados(2026, { carnaval: false, concelho: 'lisboa' }).size).toBe(14);
});

test('feriado municipal que coincide com um nacional: fica o nome do nacional e o mapa não cresce', () => {
  // Gondomar: segunda-feira a seguir a 1 de outubro, em 2026 é 5 de outubro.
  const com = feriados(2026, { carnaval: true, concelho: 'gondomar' });
  const sem = feriados(2026, { carnaval: true });
  expect(com.get('2026-10-05')).toBe('Implantação da República');
  expect(com.size).toBe(sem.size);
});
