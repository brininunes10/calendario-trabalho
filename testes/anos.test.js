import { test, expect } from 'vitest';
import { ctx } from './fixtures/calendario-sintetico.js';
import { anoNovo, propostaAno, comProposta, HORA_POR_OMISSAO } from '../src/logica/anos.js';
import { totaisAno } from '../src/logica/totais.js';
import { pagamentosDoMes } from '../src/logica/totais.js';
import { prepararImportacao } from '../src/logica/importar-excel.js';

test('ano sem linha: 1/1, 22 dias, valor, Carnaval e concelho do ano anterior, transitadas = por gozar', () => {
  expect(anoNovo(2027, ctx, '2027-01-04')).toEqual({
    ano: 2027, inicio: '2027-01-01', dias_ferias: 22, ferias_transitadas: 14, valor_diario_cent: 600, carnaval: true, concelho: 'porto',
    hora_entrada: null, hora_saida: null, almoco_min: null,
  });
});

test('horário do ano anterior passa para o ano novo', () => {
  const c = { ...ctx, anos: new Map([[2026, { ...ctx.anos.get(2026), hora_entrada: '09:00:00', hora_saida: '17:30:00' }]]) };
  expect(anoNovo(2027, c, '2027-01-04')).toMatchObject({ hora_entrada: '09:00:00', hora_saida: '17:30:00' });
});

test('concelho do ano anterior: outro concelho ou nenhum', () => {
  const com = (concelho) => ({ ...ctx, anos: new Map([[2026, { ...ctx.anos.get(2026), concelho }]]) });
  expect(anoNovo(2027, com('lisboa'), '2027-01-04').concelho).toBe('lisboa');
  expect(anoNovo(2027, com(null), '2027-01-04').concelho).toBeNull();
  // Linha antiga, sem a coluna: fica sem concelho.
  const semCampo = { ...ctx.anos.get(2026) };
  delete semCampo.concelho;
  expect(anoNovo(2027, { ...ctx, anos: new Map([[2026, semCampo]]) }, '2027-01-04').concelho).toBeNull();
});

test('Carnaval desligado no ano anterior fica desligado', () => {
  const c = { ...ctx, anos: new Map([[2026, { ...ctx.anos.get(2026), carnaval: false, valor_diario_cent: 650 }]]) };
  expect(anoNovo(2027, c, '2027-01-04')).toMatchObject({ carnaval: false, valor_diario_cent: 650 });
});

test('transitadas nunca negativas', () => {
  const muitas = new Map([...ctx.marcacoes]);
  for (let d = 1; d <= 30; d++) muitas.set(`2026-06-${String(d).padStart(2, '0')}`, 'ferias');
  expect(anoNovo(2027, { ...ctx, marcacoes: muitas }, '2027-01-04').ferias_transitadas).toBe(0);
});

test('não cria: já existe, sem ano anterior, ou ano ainda por chegar', () => {
  expect(anoNovo(2026, ctx, '2026-11-27')).toBeNull();
  expect(anoNovo(2025, ctx, '2026-11-27')).toBeNull();
  expect(anoNovo(2028, ctx, '2028-01-04')).toBeNull(); // 2027 ainda não tem linha
  // 2027 visto em novembro de 2026: as férias de 2026 ainda podem mudar, não se congela nada.
  expect(anoNovo(2027, ctx, '2026-11-27')).toBeNull();
  expect(anoNovo(2027, ctx, '2027-01-01')).not.toBeNull();
});

test('proposta para um ano futuro: os mesmos valores, calculados na hora e sem gravar', () => {
  expect(propostaAno(2027, ctx, '2026-11-27')).toMatchObject({ inicio: '2027-01-01', dias_ferias: 22, ferias_transitadas: 14, valor_diario_cent: 600 });
  const mais = { ...ctx, marcacoes: new Map([...ctx.marcacoes, ['2026-12-28', 'ferias']]) };
  expect(propostaAno(2027, mais, '2026-11-27').ferias_transitadas).toBe(13);
  expect(propostaAno(2025, ctx, '2026-11-27')).toBeNull();
});

test('a linha criada sozinha perde contra qualquer outra', () => {
  expect(Date.parse(HORA_POR_OMISSAO)).toBe(0);
});

test('pagamentos à parte no mês: pela licença a que pertencem, ou pela data', () => {
  expect(pagamentosDoMes(2026, 5, ctx)).toEqual({ dias: 2, cent: 1200 }); // licença de maio, pago em junho
  expect(pagamentosDoMes(2026, 6, ctx)).toEqual({ dias: 0, cent: 0 });
  const soltos = { ...ctx, pagamentos: [...ctx.pagamentos, { id: 'p2', data: '2026-06-20', dias: 1, valor_cent: 600, licenca_id: null }] };
  expect(pagamentosDoMes(2026, 6, soltos)).toEqual({ dias: 1, cent: 600 });
  // Licença apagada: conta pela data.
  const semLicenca = { ...ctx, licencas: [] };
  expect(pagamentosDoMes(2026, 6, semLicenca)).toEqual({ dias: 2, cent: 1200 });
});

test('importação: resumo, subsídio do ano e só os dias que mudam', () => {
  const folha = {
    ano: 2026,
    marcacoes: [['2026-03-03', 'trabalho'], ['2026-03-10', 'ferias'], ['2026-06-01', 'ferias'], ['2026-06-02', 'licenca']],
  };
  const p = prepararImportacao(folha, ctx, ctx.anos.get(2026), '2026-11-27');
  expect(p.resumo).toEqual({ ano: 2026, trabalho: 1, ferias: 2, licenca: 1 });
  // 195 trabalhados no calendário de exemplo, menos 2 (1/6 e 2/6).
  expect(p.subsidioCent).toBe(193 * 600);
  // Guarda-se cada dia com letra; 10/3 já estava guardado como férias e fica como está.
  expect(p.gravar).toEqual([['2026-03-03', 'trabalho'], ['2026-06-01', 'ferias'], ['2026-06-02', 'licenca']]);
  // O contexto original fica igual.
  expect(ctx.marcacoes.has('2026-06-01')).toBe(false);
});

test('importação de um ano novo usa a configuração dada', () => {
  const folha = { ano: 2027, marcacoes: [['2027-01-04', 'trabalho']] };
  const cfg = { ano: 2027, inicio: '2027-12-01', dias_ferias: 22, ferias_transitadas: 0, valor_diario_cent: 500, carnaval: true };
  const p = prepararImportacao(folha, ctx, cfg, '2026-11-27');
  // Dezembro de 2027: 23 dias seg–sex menos 1/12 e 8/12 = 21; 4/1 marcado conta também.
  expect(p.subsidioCent).toBe(22 * 500);
  expect(p.gravar).toEqual([['2027-01-04', 'trabalho']]);
});

test('vistas de um ano futuro sem linha usam a proposta (sem a gravar): as transitadas batem com as Definições', () => {
  const visto = comProposta(2027, ctx, '2026-11-27');
  expect(visto.anos.get(2027)).toEqual(propostaAno(2027, ctx, '2026-11-27'));
  expect(totaisAno(2027, visto, '2026-11-27').feriasTransitadas).toBe(14);
  expect(ctx.anos.has(2027)).toBe(false); // o contexto original fica igual
  // Com linha, ou sem ano anterior: o mesmo contexto.
  expect(comProposta(2026, ctx, '2026-11-27')).toBe(ctx);
  expect(comProposta(2029, ctx, '2026-11-27')).toBe(ctx);
});
