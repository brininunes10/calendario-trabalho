// Calendário inventado (sem dados reais) para testar as regras 5.1 a 5.3.
export const ctx = {
  anos: new Map([
    [2026, { ano: 2026, inicio: '2026-03-02', dias_ferias: 20, ferias_transitadas: 0, valor_diario_cent: 600, carnaval: true, concelho: 'porto' }],
  ]),
  marcacoes: new Map([
    ['2026-03-10', 'ferias'],
    ['2026-03-11', 'ferias'],
    ['2026-03-12', 'ferias'],
    ['2026-03-20', 'falta'],
    ['2026-05-07', 'trabalho'],
    ['2026-05-08', 'trabalho'],
    ['2026-12-21', 'ferias'],
    ['2026-12-22', 'ferias'],
    ['2026-12-23', 'ferias'],
  ]),
  licencas: [{ id: 'lic1', inicio: '2026-05-04', fim: '2026-05-15', descricao: 'Licença de exemplo' }],
  recibos: new Map([['2026-03', { dias_pagos: 22, valor_cent: 13200 }]]),
  pagamentos: [{ id: 'pag1', data: '2026-06-15', dias: 2, valor_cent: 1200, licenca_id: 'lic1' }],
};
