// Modo de demonstração: um "servidor" em memória com dados inventados (nada real).
// Segue as mesmas regras do Supabase: ganha o atualizado_em mais recente nas
// tabelas editáveis (apagar é marcar); notas, versões e anexos só se acrescentam;
// ficheiros sem substituir.

import { EDITAVEIS, SO_INSERCAO, CHAVES, chaveDe, caminhoAnexo } from './local.js';
import { maisRecente } from './sync.js';

export const QUEM = '00000000-0000-4000-8000-000000000000';
const LICENCA = '11111111-1111-4111-8111-111111111111';
const T0 = '2026-02-01T09:00:00.000Z';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120">'
  + '<rect width="200" height="120" rx="12" fill="#eef2f7"/>'
  + '<text x="100" y="66" font-family="system-ui, sans-serif" font-size="16" text-anchor="middle" fill="#334">Declaração (exemplo)</text>'
  + '</svg>';

function dadosIniciais() {
  const dia = (data, tipo) => ({ user_id: QUEM, data, tipo, atualizado_em: T0 });
  const nota = (id, criada_em) => ({ id, user_id: QUEM, criada_em, criada_no_aparelho: criada_em });
  const versao = (id, nota_id, n, criada_em, campos) => ({
    id, user_id: QUEM, nota_id, versao: n, hora_entrada: null, hora_saida: null, pessoa: null, texto: '',
    arquivada: false, anexos_ocultos: [], criada_em, criada_no_aparelho: criada_em, ...campos,
  });
  return {
    anos: [{ user_id: QUEM, ano: 2026, inicio: '2026-03-02', dias_ferias: 20, ferias_transitadas: 0, valor_diario_cent: 600, carnaval: true, concelho: 'porto', hora_entrada: '09:00', hora_saida: '18:00', almoco_min: 90, atualizado_em: T0 }],
    dias: [
      dia('2026-03-10', 'ferias'), dia('2026-03-11', 'ferias'), dia('2026-03-12', 'ferias'),
      dia('2026-03-20', 'falta'),
      dia('2026-05-07', 'trabalho'), dia('2026-05-08', 'trabalho'),
      dia('2026-12-21', 'ferias'), dia('2026-12-22', 'ferias'), dia('2026-12-23', 'ferias'),
    ],
    licencas: [{ id: LICENCA, user_id: QUEM, inicio: '2026-05-04', fim: '2026-05-15', descricao: 'Licença de exemplo', atualizado_em: T0 }],
    recibos: [{ user_id: QUEM, ano: 2026, mes: 3, dias_pagos: 22, valor_cent: 13200, atualizado_em: T0 }],
    pagamentos: [{ id: '22222222-2222-4222-8222-222222222222', user_id: QUEM, data: '2026-06-15', descricao: 'Pagamento de exemplo', dias: 2, valor_cent: 1200, licenca_id: LICENCA, atualizado_em: T0 }],
    notas: [
      nota('33333333-0000-4000-8000-000000000001', '2026-03-20T17:05:00.000Z'),
      nota('33333333-0000-4000-8000-000000000002', '2026-05-07T08:40:00.000Z'),
      nota('33333333-0000-4000-8000-000000000003', '2026-06-02T15:10:00.000Z'),
      nota('33333333-0000-4000-8000-000000000004', '2026-11-05T16:00:00.000Z'),
      nota('33333333-0000-4000-8000-000000000005', '2026-11-18T09:15:00.000Z'),
      nota('33333333-0000-4000-8000-000000000006', '2026-11-26T17:20:00.000Z'),
      nota('33333333-0000-4000-8000-000000000007', '2026-11-10T19:35:00.000Z'),
    ],
    nota_versoes: [
      versao('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', 1, '2026-03-20T17:05:00.000Z',
        { data: '2026-03-20', tipo: 'outro', texto: 'Dia de falta combinado com antecedência (exemplo).' }),
      versao('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002', 1, '2026-05-07T08:40:00.000Z',
        { data: '2026-05-07', tipo: 'indicacao_chefia', pessoa: 'Chefia de exemplo', hora_entrada: '09:00', texto: 'Pedido para vir trabalhar durante a licença.' }),
      versao('44444444-0000-4000-8000-000000000003', '33333333-0000-4000-8000-000000000003', 1, '2026-06-02T15:10:00.000Z',
        { data: '2026-06-02', tipo: 'consulta', hora_saida: '15:00', texto: 'Consulta marcada.' }),
      versao('44444444-0000-4000-8000-000000000004', '33333333-0000-4000-8000-000000000003', 2, '2026-06-02T18:30:00.000Z',
        { data: '2026-06-02', tipo: 'consulta', hora_saida: '15:30', texto: 'Consulta marcada. Junto a declaração de presença.' }),
      versao('44444444-0000-4000-8000-000000000005', '33333333-0000-4000-8000-000000000004', 1, '2026-11-05T16:00:00.000Z',
        { data: '2026-11-05', tipo: 'consulta', hora_saida: '15:30', texto: 'Saída às 15:30 para uma consulta.' }),
      versao('44444444-0000-4000-8000-000000000006', '33333333-0000-4000-8000-000000000005', 1, '2026-11-18T09:15:00.000Z',
        { data: '2026-11-18', tipo: 'indicacao_chefia', pessoa: 'Chefia de exemplo', texto: 'Na próxima semana a entrada é às 8:00 (exemplo).' }),
      versao('44444444-0000-4000-8000-000000000007', '33333333-0000-4000-8000-000000000006', 1, '2026-11-26T17:20:00.000Z',
        { data: '2026-11-26', tipo: 'saida_antecipada', pessoa: 'Chefia de exemplo', hora_saida: '17:00', texto: 'Saída mais cedo, a compensar na segunda.' }),
      versao('44444444-0000-4000-8000-000000000008', '33333333-0000-4000-8000-000000000007', 1, '2026-11-10T19:35:00.000Z',
        { data: '2026-11-10', tipo: 'horas_a_mais', hora_saida: '19:30', texto: 'Fiquei para fechar o mês (exemplo).' }),
    ],
    anexos: [{
      id: '55555555-0000-4000-8000-000000000001', user_id: QUEM, nota_id: '33333333-0000-4000-8000-000000000003',
      versao_id: '44444444-0000-4000-8000-000000000004', recibo_ano: null, recibo_mes: null, licenca_id: null, pagamento_id: null,
      caminho: caminhoAnexo(QUEM, '55555555-0000-4000-8000-000000000001', 'Declaração de presença.svg'), nome: 'Declaração de presença.svg', tipo_mime: 'image/svg+xml',
      tamanho: new TextEncoder().encode(SVG).length, criado_em: '2026-06-02T18:30:00.000Z', criado_no_aparelho: '2026-06-02T18:30:00.000Z',
    }],
  };
}

const copia = (x) => structuredClone(x);

// Sem rede o "servidor" de exemplo também não responde (como o fetch: TypeError).
function comRede() {
  if (globalThis.navigator?.onLine === false) throw new TypeError('Failed to fetch');
}

export function criarDemo({ vazio = false } = {}) {
  const inicial = vazio ? {} : dadosIniciais();
  const comColunas = (t, l) => (EDITAVEIS.includes(t) ? { apagado: false, ...l } : l);
  const tabelas = Object.fromEntries(Object.keys(CHAVES).map((t) => [t, new Map((inicial[t] ?? []).map((l) => [chaveDe(t, l), comColunas(t, l)]))]));
  const ficheiros = new Map(vazio ? [] : [[inicial.anexos[0].caminho, SVG]]);

  return {
    async puxar() {
      comRede();
      return { tabelas: Object.fromEntries(Object.entries(tabelas).map(([t, linhas]) => [t, copia([...linhas.values()])])) };
    },

    async enviar(op) {
      comRede();
      const { tabela, tipo } = op;
      const linhas = tabelas[tabela];
      if (!linhas) throw new Error(`tabela desconhecida: ${tabela}`);
      const linha = { ...copia(op.linha), user_id: QUEM };
      const k = chaveDe(tabela, linha);
      if (SO_INSERCAO.includes(tabela)) {
        if (tipo !== 'insert') throw new Error(`${tabela}: só se acrescentam linhas`);
        if (linhas.has(k)) return; // on conflict do nothing
        const agora = new Date().toISOString();
        if (tabela === 'anexos') linha.criado_em = agora;
        else linha.criada_em = agora;
        if (tabela === 'nota_versoes') {
          if (![...tabelas.notas.values()].some((n) => n.id === linha.nota_id)) throw new Error('nota inexistente');
          linha.versao = 1 + Math.max(0, ...[...linhas.values()].filter((v) => v.nota_id === linha.nota_id).map((v) => v.versao));
        }
        linhas.set(k, linha);
        return;
      }
      if (tipo !== 'upsert') throw new Error(`${tabela}: só upsert`);
      const existente = linhas.get(k);
      if (existente && maisRecente(existente.atualizado_em, linha.atualizado_em)) return;
      linhas.set(k, comColunas(tabela, { ...existente, ...linha }));
    },

    async enviarFicheiro(caminho, blob) {
      comRede();
      if (!ficheiros.has(caminho)) ficheiros.set(caminho, blob);
    },

    async urlTemporario(caminho) {
      comRede();
      const f = ficheiros.get(caminho);
      if (f == null) throw new Error('ficheiro inexistente');
      if (typeof f === 'string') return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(f)}`;
      return URL.createObjectURL(f);
    },
  };
}
