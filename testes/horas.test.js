import { describe, it, expect } from 'vitest';
import { bancoDeHoras, formatoHoras, minutosDaNota } from '../src/logica/horas.js';

const ctx = (horario = { hora_entrada: '09:00:00', hora_saida: '18:00:00' }) => ({
  anos: new Map([[2026, { ano: 2026, inicio: '2026-01-01', dias_ferias: 22, ferias_transitadas: 0, valor_diario_cent: 600, carnaval: true, ...horario }]]),
  marcacoes: new Map(), licencas: [],
});
const nota = (tipo, extra) => ({ data: '2026-11-05', tipo, hora_entrada: null, hora_saida: null, ...extra });

describe('bancoDeHoras', () => {
  it('saída antecipada e entrada tardia descontam', () => {
    const b = bancoDeHoras([nota('saida_antecipada', { hora_saida: '17:00' }), nota('entrada_tardia', { hora_entrada: '09:30:00' })], ctx());
    expect(b).toMatchObject({ mais: 0, menos: 90, saldo: -90, consultas: 0, semHorario: 0 });
  });
  it('horas a mais somam, antes da entrada e depois da saída', () => {
    const b = bancoDeHoras([nota('horas_a_mais', { hora_entrada: '08:15', hora_saida: '19:00' })], ctx());
    expect(b).toMatchObject({ mais: 105, menos: 0, saldo: 105 });
  });
  it('consultas ficam à parte, sem mexer no saldo', () => {
    const b = bancoDeHoras([nota('consulta', { hora_saida: '15:30' })], ctx());
    expect(b).toMatchObject({ saldo: 0, consultas: 150 });
  });
  it('horas do lado contrário não contam (sair mais tarde numa saída antecipada)', () => {
    const b = bancoDeHoras([nota('saida_antecipada', { hora_saida: '18:30' }), nota('horas_a_mais', { hora_saida: '17:00' })], ctx());
    expect(b).toMatchObject({ mais: 0, menos: 0, saldo: 0 });
  });
  it('outros tipos e notas sem horas não contam', () => {
    const b = bancoDeHoras([nota('outro', { hora_saida: '12:00' }), nota('indicacao_chefia', { hora_entrada: '10:00' }), nota('saida_antecipada')], ctx());
    expect(b).toMatchObject({ mais: 0, menos: 0, consultas: 0, semHorario: 0, contadas: 0 });
  });
  it('sem horário no ano: não conta e diz quantas notas ficaram por contar', () => {
    const b = bancoDeHoras([nota('saida_antecipada', { hora_saida: '17:00' }), nota('outro', { hora_saida: '12:00' })], ctx({ hora_entrada: null, hora_saida: null }));
    expect(b).toMatchObject({ saldo: 0, semHorario: 1, contadas: 0 });
  });
});

describe('formatoHoras', () => {
  it('horas e minutos, com sinal quando pedido', () => {
    expect(formatoHoras(0)).toBe('0 min');
    expect(formatoHoras(45)).toBe('45 min');
    expect(formatoHoras(120)).toBe('2 h');
    expect(formatoHoras(90)).toBe('1 h 30');
    expect(formatoHoras(65)).toBe('1 h 05');
    expect(formatoHoras(-90, { sinal: true })).toBe('−1 h 30');
    expect(formatoHoras(30, { sinal: true })).toBe('+30 min');
    expect(formatoHoras(0, { sinal: true })).toBe('0 min');
  });
});

describe('minutosDaNota', () => {
  it('cada nota com o seu contributo', () => {
    expect(minutosDaNota(nota('saida_antecipada', { hora_saida: '17:00' }), ctx())).toEqual({ saldo: -60, consulta: 0 });
    expect(minutosDaNota(nota('horas_a_mais', { hora_saida: '19:30' }), ctx())).toEqual({ saldo: 90, consulta: 0 });
    expect(minutosDaNota(nota('consulta', { hora_saida: '15:30' }), ctx())).toEqual({ saldo: 0, consulta: 150 });
    expect(minutosDaNota(nota('outro', { hora_saida: '12:00' }), ctx())).toBeNull();
    expect(minutosDaNota(nota('saida_antecipada', { hora_saida: '17:00' }), ctx({ hora_entrada: null, hora_saida: null }))).toEqual({ semHorario: true });
  });
});

describe('trabalho no almoço', () => {
  it('soma o tempo escrito, com ou sem horário, numa parte própria', () => {
    const notas = [nota('almoco', { minutos: 45 }), nota('almoco', { minutos: 90 }), nota('saida_antecipada', { hora_saida: '17:00' })];
    expect(bancoDeHoras(notas, ctx())).toMatchObject({ almoco: 135, mais: 0, menos: 60, saldo: 75, contadas: 3 });
    expect(bancoDeHoras([nota('almoco', { minutos: 30 })], ctx({ hora_entrada: null, hora_saida: null }))).toMatchObject({ almoco: 30, saldo: 30, semHorario: 0 });
    expect(minutosDaNota(nota('almoco', { minutos: null }), ctx())).toBeNull();
  });
});
