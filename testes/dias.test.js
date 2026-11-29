import { test, expect } from 'vitest';
import { ctx } from './fixtures/calendario-sintetico.js';
import { tipoEfetivo } from '../src/logica/dias.js';

const t = (d) => tipoEfetivo(d, ctx);
test('antes do início', () => expect(t('2026-02-27').tipo).toBe('fora'));
test('dia normal', () => expect(t('2026-03-03')).toMatchObject({tipo:'trabalho', naLicenca:false, marcado:false}));
test('fim de semana', () => expect(t('2026-03-07').tipo).toBe('fim_de_semana'));
test('feriado', () => expect(t('2026-06-10')).toMatchObject({tipo:'feriado', feriado:'Dia de Portugal'}));
test('licença por período', () => expect(t('2026-05-05').tipo).toBe('licenca'));
test('trabalho na licença', () => expect(t('2026-05-07')).toMatchObject({tipo:'trabalho', naLicenca:true}));
test('licença ganha a feriado', () => { const c={...ctx, licencas:[{id:'x',inicio:'2026-11-22',fim:'2026-12-11'}]}; expect(tipoEfetivo('2026-12-08',c).tipo).toBe('licenca'); expect(tipoEfetivo('2026-11-22',c).tipo).toBe('fim_de_semana'); });
test('marcação ganha a tudo', () => expect(t('2026-03-10').tipo).toBe('ferias'));
test('ano sem configuração começa a 1/1 com Carnaval', () => {
  expect(tipoEfetivo('2028-01-03', ctx).tipo).toBe('trabalho');
  expect(tipoEfetivo('2028-02-29', ctx)).toMatchObject({tipo:'feriado', feriado:'Carnaval'});
});
