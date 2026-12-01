import { test, expect } from 'vitest';
import { ctx } from './fixtures/calendario-sintetico.js';
import { totaisMes, totaisAno, comparacaoRecibo } from '../src/logica/totais.js';
import { euros, nomeMes, nomeDia, dataLonga } from '../src/logica/formato.js';

test('março', () => expect(totaisMes(2026,3,ctx,'2026-11-27')).toMatchObject({uteisCalendario:22, trabalhados:18, ferias:3, faltas:1, subsidioCent:10800}));
test('maio', () => expect(totaisMes(2026,5,ctx,'2026-11-27')).toMatchObject({uteisCalendario:20, trabalhados:12, trabalhadosNaLicenca:2, licenca:8}));
test('até hoje', () => expect(totaisMes(2026,3,ctx,'2026-03-13').trabalhadosAteHoje).toBe(7));
test('recibo pago a mais', () => expect(comparacaoRecibo(totaisMes(2026,3,ctx,'2026-11-27'), {dias_pagos:22, valor_cent:13200}, 600)).toMatchObject({estado:'pago_a_mais', diferencaDias:4, diferencaCent:2400}));
test('recibo sem valor usa dias × valor', () => expect(comparacaoRecibo(totaisMes(2026,3,ctx,'2026-11-27'), {dias_pagos:18, valor_cent:null}, 600)).toMatchObject({estado:'igual', diferencaCent:0}));
test('sem recibo', () => expect(comparacaoRecibo(totaisMes(2026,4,ctx,'2026-11-27'), null, 600).estado).toBe('sem_recibo'));
test('maio compara sem os dias da licença', () => expect(comparacaoRecibo(totaisMes(2026,5,ctx,'2026-11-27'), {dias_pagos:10, valor_cent:6000}, 600).estado).toBe('igual'));
test('pago a menos', () => expect(comparacaoRecibo(totaisMes(2026,3,ctx,'2026-11-27'), {dias_pagos:17, valor_cent:null}, 600)).toMatchObject({estado:'pago_a_menos', diferencaDias:-1, diferencaCent:-600}));
test('férias no ano', () => expect(totaisAno(2026,ctx,'2026-11-27')).toMatchObject({feriasGozadas:3, feriasMarcadas:3, feriasPorGozar:14, trabalhadosNaLicenca:2, pagamentosDias:2, pagamentosCent:1200}));
test('transitadas gastas primeiro e aviso', () => { const c={...ctx, anos:new Map([[2027,{ano:2027,inicio:'2027-01-01',dias_ferias:22,ferias_transitadas:2,valor_diario_cent:600,carnaval:true}]]), marcacoes:new Map([['2027-01-04','ferias']])}; expect(totaisAno(2027,c,'2027-02-01')).toMatchObject({transitadasRestantes:1, feriasPorGozar:23, avisoTransitadas:'usar_ate'}); expect(totaisAno(2027,c,'2027-05-02').avisoTransitadas).toBe('prazo_ultrapassado'); });
test('euros', () => expect(euros(120000)).toBe(new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(1200)));
test('nomes e data longa', () => {
  expect(nomeMes(1)).toBe('janeiro');
  expect(nomeMes(12)).toBe('dezembro');
  expect(nomeDia(0)).toBe('Seg');
  expect(nomeDia(6)).toBe('Dom');
  expect(dataLonga('2026-11-27')).toBe('27 de novembro de 2026');
});
test('esperadoCent e pagoCent', () => {
  const tm = totaisMes(2026, 3, ctx, '2026-11-27');
  expect(comparacaoRecibo(tm, null, 600)).toMatchObject({ esperadoCent: 22 * 600, pagoCent: null });
  expect(comparacaoRecibo(tm, { dias_pagos: 22, valor_cent: 13000 }, 600)).toMatchObject({ esperadoCent: 18 * 600, pagoCent: 13000, diferencaDias: 4 });
  expect(comparacaoRecibo(tm, { dias_pagos: 18, valor_cent: null }, 600)).toMatchObject({ esperadoCent: 10800, pagoCent: 10800 });
});

test('meio dia de férias e de falta: o dia conta como trabalhado (com subsídio) e meio dia do tipo', () => {
  const c = { ...ctx, meios: new Set(['2026-03-10', '2026-03-20']) };
  expect(totaisMes(2026, 3, c, '2026-11-27')).toMatchObject({ trabalhados: 20, ferias: 2.5, faltas: 0.5, subsidioCent: 12000 });
  expect(totaisAno(2026, c, '2026-11-27')).toMatchObject({ feriasGozadas: 2.5, feriasPorGozar: 14.5 });
});

test('meio dia só vale para férias e faltas marcadas', () => {
  const c = { ...ctx, meios: new Set(['2026-03-02', '2026-03-03']) }; // dias de trabalho, sem marcação
  expect(totaisMes(2026, 3, c, '2026-11-27')).toMatchObject({ trabalhados: 18, ferias: 3, faltas: 1 });
});
