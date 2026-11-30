// Exportar os meus dados: o conteúdo do ZIP a partir das linhas e dos ficheiros (dados inventados).
import { test, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import * as fflate from 'fflate';
import { montarExportacao, nomeSeguro, nomeZip, nomeador, ordemAnexos, TABELAS_EXPORTADAS } from '../src/logica/exportar.js';
import { zipEmFluxo } from '../src/logica/zip.js';

const bytes = (t) => new TextEncoder().encode(t);
const NOTA = '33333333-0000-4000-8000-000000000001';

function tabelas() {
  return {
    anos: [{ ano: 2026, inicio: '2026-01-01', dias_ferias: 22, ferias_transitadas: 0, valor_diario_cent: 600, carnaval: true, concelho: null, atualizado_em: 't' }],
    dias: [
      { data: '2026-03-10', tipo: 'ferias', atualizado_em: 't' },
      { data: '2026-03-11', tipo: 'falta', atualizado_em: 't', apagado: true },
    ],
    recibos: [],
    licencas: [{ id: 'l1', inicio: '2026-05-04', fim: '2026-05-15', descricao: '', atualizado_em: 't' }],
    pagamentos: [],
    notas: [{ id: NOTA, criada_em: '2026-03-20T17:05:00Z' }],
    nota_versoes: [
      { id: 'v1', nota_id: NOTA, versao: 1, data: '2026-03-20', tipo: 'outro', texto: 'primeira' },
      { id: 'v2', nota_id: NOTA, versao: 2, data: '2026-03-20', tipo: 'outro', texto: 'segunda' },
    ],
    anexos: [
      { id: 'a1', nota_id: NOTA, versao_id: 'v1', caminho: 'u/a1.pdf', nome: 'Declaração médica.pdf', tipo_mime: 'application/pdf', tamanho: 3, criado_em: '2026-03-20T17:06:00Z' },
      { id: 'a2', licenca_id: 'l1', caminho: 'u/a2.pdf', nome: 'declaração Médica.pdf', tipo_mime: 'application/pdf', tamanho: 3, criado_em: '2026-03-21T10:00:00Z' },
      { id: 'a3', licenca_id: 'l1', caminho: 'u/a3.jpg', nome: '../../etc/passwd', tipo_mime: 'image/jpeg', tamanho: 3, criado_em: '2026-03-22T10:00:00Z' },
      { id: 'a4', pagamento_id: 'p1', caminho: 'u/a4.jpg', nome: 'perdido.jpg', tipo_mime: 'image/jpeg', tamanho: 3, criado_em: '2026-03-23T10:00:00Z' },
    ],
  };
}

const base = {
  origem: 'servidor', exportadoEm: '2026-11-30T10:00:00.000Z', hoje: '2026-11-30', versao: '1.0.0', email: 'alguem@exemplo.pt',
};

test('nome do ZIP com a data', () => {
  expect(nomeZip('2026-11-30')).toBe('calendario-dados-2026-11-30.zip');
});

test('nomes seguros: sem pastas nem caracteres proibidos, com acentos e extensão', () => {
  expect(nomeSeguro('Declaração médica.pdf')).toBe('Declaração médica.pdf');
  expect(nomeSeguro('../../etc/passwd')).toBe('_.._etc_passwd');
  expect(nomeSeguro('a:b*c?"d<e>f|g.png')).toBe('a_b_c__d_e_f_g.png');
  expect(nomeSeguro('  .escondido.  ')).toBe('escondido');
  expect(nomeSeguro('linha\nnova\t.txt')).toBe('linhanova.txt');
  expect(nomeSeguro('CON.txt')).toBe('_CON.txt');
  expect(nomeSeguro('', 'anexo-1')).toBe('anexo-1');
  expect(nomeSeguro('...', 'anexo-1')).toBe('anexo-1');
  const longo = nomeSeguro(`${'x'.repeat(300)}.pdf`);
  expect(longo.length).toBeLessThanOrEqual(100);
  expect(longo.endsWith('.pdf')).toBe(true);
  // Forma decomposta (macOS) passa à composta.
  expect(nomeSeguro('Declaração.pdf')).toBe('Declaração.pdf');
});

test('ZIP: dados.json com todas as tabelas, anexos com nome original e os que faltam listados', () => {
  // Os anexos entram no ZIP um a um (pela ordem de criação), cada um com o seu nome único.
  const nomear = nomeador();
  const caminhos = new Map();
  for (const a of [...tabelas().anexos].sort(ordemAnexos)) if (a.id !== 'a4') caminhos.set(a.id, nomear(a));
  expect([...caminhos.values()]).toEqual(['anexos/Declaração médica.pdf', 'anexos/declaração Médica (2).pdf', 'anexos/_.._etc_passwd']);
  const falhas = new Map([['a4', 'sem rede']]);
  const { nome, ficheiros } = montarExportacao({ ...base, tabelas: tabelas(), caminhos, falhas, pendentes: 0 });
  expect(nome).toBe('calendario-dados-2026-11-30.zip');
  // Só os textos: os anexos já foram para o ZIP.
  expect(Object.keys(ficheiros).sort()).toEqual(['LEIA-ME.txt', 'dados.json']);

  const dados = JSON.parse(ficheiros['dados.json']);
  expect(dados).toMatchObject({ app: 'Calendário', versao_app: '1.0.0', exportado_em: base.exportadoEm, origem: 'servidor', email: 'alguem@exemplo.pt', alteracoes_por_enviar: 0 });
  expect(Object.keys(dados.tabelas)).toEqual(TABELAS_EXPORTADAS);
  // As apagadas ficam, marcadas; as outras levam apagado: false.
  expect(dados.tabelas.dias).toEqual([
    { data: '2026-03-10', tipo: 'ferias', atualizado_em: 't', apagado: false },
    { data: '2026-03-11', tipo: 'falta', atualizado_em: 't', apagado: true },
  ]);
  // O histórico completo das notas.
  expect(dados.tabelas.nota_versoes.map((v) => v.texto)).toEqual(['primeira', 'segunda']);
  expect(dados.tabelas.anexos.find((a) => a.id === 'a2').ficheiro_no_zip).toBe('anexos/declaração Médica (2).pdf');
  expect(dados.tabelas.anexos.find((a) => a.id === 'a4').ficheiro_no_zip).toBeNull();
  expect(dados.anexos_em_falta).toEqual([{ id: 'a4', nome: 'perdido.jpg', caminho: 'u/a4.jpg', motivo: 'sem rede' }]);

  const leia = ficheiros['LEIA-ME.txt'];
  expect(leia).toContain('lidos do servidor');
  expect(leia).toContain('dias: dias marcados (1)');
  expect(leia).toContain('(1 nota, 2 versões)');
  expect(leia).toContain('"apagado": true');
  expect(leia).toContain('Não foi possível obter 1 anexo:');
  expect(leia).toContain('  - perdido.jpg');
  expect(leia).not.toContain('Sem rede');
});

test('sem rede: o LEIA-ME diz que é a cópia do aparelho e conta as alterações por enviar', () => {
  const t = { ...tabelas(), anexos: [] };
  const { ficheiros } = montarExportacao({ ...base, email: null, origem: 'aparelho', tabelas: t, pendentes: 2 });
  expect(Object.keys(ficheiros).sort()).toEqual(['LEIA-ME.txt', 'dados.json']);
  const dados = JSON.parse(ficheiros['dados.json']);
  expect(dados.origem).toBe('aparelho');
  expect(dados).not.toHaveProperty('email');
  expect(dados.anexos_em_falta).toEqual([]);
  const leia = ficheiros['LEIA-ME.txt'];
  expect(leia).toContain('Sem rede: estes dados são a cópia deste aparelho e podem não ter tudo');
  expect(leia).toContain('Havia 2 alterações deste aparelho por enviar ao servidor.');
  expect(leia).not.toContain('Não foi possível obter');
});

test('nomeador sem nome: usa o início do id', () => {
  expect(nomeador()({ id: 'abcdef12-3456', nome: '' })).toBe('anexos/anexo-abcdef12');
});

test('ZIP em fluxo: cada anexo vai para o ZIP antes de chegar o seguinte, e o resultado abre-se', async () => {
  const grande = new Uint8Array(200000).map((_, i) => i % 251);
  const partes = [];
  const escrito = () => partes.reduce((s, p) => s + p.length, 0);
  const vistos = [];
  async function* entradas() {
    yield { caminho: 'anexos/a.bin', dados: grande };
    vistos.push(escrito());
    yield { caminho: 'anexos/b.bin', dados: bytes('b') };
    vistos.push(escrito());
    yield { caminho: 'dados.json', dados: '{"ok":true}' };
  }
  const devolvidas = await zipEmFluxo(fflate, entradas(), partes);
  expect(devolvidas).toBe(partes);
  // Quando se pede o segundo anexo, o primeiro (200 KB, sem comprimir) já está escrito.
  expect(vistos[0]).toBeGreaterThan(grande.length);
  expect(vistos[1]).toBeGreaterThan(vistos[0]);
  const total = new Uint8Array(escrito());
  let i = 0;
  for (const p of partes) { total.set(p, i); i += p.length; }
  const zip = unzipSync(total);
  expect(Object.keys(zip)).toEqual(['anexos/a.bin', 'anexos/b.bin', 'dados.json']);
  expect(zip['anexos/a.bin']).toEqual(grande);
  expect(strFromU8(zip['dados.json'])).toBe('{"ok":true}');
});

test('tabelas em falta contam como vazias', () => {
  const { ficheiros } = montarExportacao({ ...base, tabelas: {} });
  const dados = JSON.parse(ficheiros['dados.json']);
  for (const t of TABELAS_EXPORTADAS) expect(dados.tabelas[t]).toEqual([]);
});
