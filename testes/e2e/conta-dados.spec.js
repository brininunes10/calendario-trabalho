// Definições → Conta: «Exportar os meus dados» e «Apagar a minha conta». O Supabase é o falso de
// apoio.js (tabelas e ficheiros do servidor no localStorage); o fflate vem do node_modules.
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
import { test, expect } from '@playwright/test';
import { semRede, comConfig, comSessao, comErroNasLeituras } from './apoio.js';

const U = 'u';
const NOTA = '33333333-0000-4000-8000-000000000001';
const V1 = '44444444-0000-4000-8000-000000000001';
const V2 = '44444444-0000-4000-8000-000000000002';
const A1 = '55555555-0000-4000-8000-000000000001';
const A2 = '55555555-0000-4000-8000-000000000002';
const T = '2026-03-01T10:00:00+00:00';

// O que o servidor (falso) tem desta conta.
const SERVIDOR = {
  anos: [{ user_id: U, ano: 2026, inicio: '2026-01-01', dias_ferias: 22, ferias_transitadas: 0, valor_diario_cent: 600, carnaval: true, concelho: null, atualizado_em: T, apagado: false }],
  dias: [
    { user_id: U, data: '2026-11-02', tipo: 'ferias', atualizado_em: T, apagado: false },
    { user_id: U, data: '2026-11-03', tipo: 'falta', atualizado_em: T, apagado: true },
  ],
  notas: [{ id: NOTA, user_id: U, criada_em: T, criada_no_aparelho: T }],
  nota_versoes: [
    { id: V1, user_id: U, nota_id: NOTA, versao: 1, data: '2026-11-04', tipo: 'consulta', hora_entrada: null, hora_saida: null, pessoa: null, texto: 'primeira', arquivada: false, anexos_ocultos: [], criada_em: T, criada_no_aparelho: T },
    { id: V2, user_id: U, nota_id: NOTA, versao: 2, data: '2026-11-04', tipo: 'consulta', hora_entrada: null, hora_saida: null, pessoa: null, texto: 'segunda', arquivada: false, anexos_ocultos: [], criada_em: T, criada_no_aparelho: T },
  ],
  anexos: [
    { id: A1, user_id: U, nota_id: NOTA, versao_id: V1, recibo_ano: null, recibo_mes: null, licenca_id: null, pagamento_id: null, caminho: `${U}/${A1}.pdf`, nome: 'Declaração médica.pdf', tipo_mime: 'application/pdf', tamanho: 10, criado_em: T, criado_no_aparelho: T },
    { id: A2, user_id: U, nota_id: NOTA, versao_id: V2, recibo_ano: null, recibo_mes: null, licenca_id: null, pagamento_id: null, caminho: `${U}/${A2}.jpg`, nome: 'foto.jpg', tipo_mime: 'image/jpeg', tamanho: 10, criado_em: T, criado_no_aparelho: T },
  ],
};

const falso = (page) => page.evaluate(() => globalThis.__supabaseFalso);
const bases = (page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));

test.beforeEach(async ({ page }) => {
  await semRede(page);
  await comConfig(page);
  await comSessao(page, { email: 'alguem@exemplo.pt' });
  await page.addInitScript(({ tabelas, ficheiros }) => {
    localStorage.setItem('falso-tabelas', tabelas);
    localStorage.setItem('falso-ficheiros', ficheiros);
  }, { tabelas: JSON.stringify(SERVIDOR), ficheiros: JSON.stringify({ [`${U}/${A1}.pdf`]: '%PDF-1.4 exemplo' }) });
});

async function abrirConta(page) {
  await page.goto('/?hoje=2026-11-27');
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
  await page.locator('a[data-secao="definicoes"]').filter({ visible: true }).click();
  const conta = page.getByRole('region', { name: 'Conta' });
  await expect(conta).toBeVisible();
  return conta;
}

async function exportar(page, zona) {
  const transferencia = page.waitForEvent('download');
  await zona.getByRole('button', { name: 'Exportar os meus dados' }).click();
  const d = await transferencia;
  const zip = unzipSync(new Uint8Array(await readFile(await d.path())));
  return { nome: d.suggestedFilename(), zip, json: JSON.parse(strFromU8(zip['dados.json'])), leia: strFromU8(zip['LEIA-ME.txt']) };
}

test.describe('Exportar os meus dados', () => {
  test('com rede: lê o servidor e transfere um ZIP com dados.json, os anexos e o LEIA-ME', async ({ page }) => {
    const conta = await abrirConta(page);
    const fflate = [];
    page.on('request', (r) => { if (r.url().includes('fflate@')) fflate.push(r.url()); });
    const { nome, zip, json, leia } = await exportar(page, conta);
    expect(nome).toBe('calendario-dados-2026-11-27.zip');
    expect(Object.keys(zip).sort()).toEqual(['LEIA-ME.txt', 'anexos/Declaração médica.pdf', 'dados.json']);
    expect(strFromU8(zip['anexos/Declaração médica.pdf'])).toBe('%PDF-1.4 exemplo');
    expect(json).toMatchObject({ app: 'Calendário', origem: 'servidor', email: 'alguem@exemplo.pt', versao_app: expect.any(String), exportado_em: expect.any(String) });
    // Também as linhas apagadas (marcadas) e o histórico completo da nota.
    expect(json.tabelas.dias.map((d) => [d.data, d.apagado])).toEqual([['2026-11-02', false], ['2026-11-03', true]]);
    expect(json.tabelas.nota_versoes.map((v) => v.texto)).toEqual(['primeira', 'segunda']);
    expect(json.anexos_em_falta).toEqual([expect.objectContaining({ id: A2, nome: 'foto.jpg' })]);
    expect(leia).toContain('lidos do servidor');
    expect(leia).toContain('foto.jpg');
    expect((await falso(page)).transferencias.sort()).toEqual([`${U}/${A1}.pdf`, `${U}/${A2}.jpg`]);
    expect(fflate).toEqual(['https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js']);
    await expect(conta.getByRole('status').filter({ hasText: 'Pronto: calendario-dados-2026-11-27.zip' })).toContainText('1 anexo ficou de fora');
    await expect(conta.getByRole('link', { name: 'Guardar o ficheiro' })).toHaveAttribute('download', 'calendario-dados-2026-11-27.zip');
  });

  test('o fflate só se carrega ao exportar', async ({ page }) => {
    const fflate = [];
    page.on('request', (r) => { if (r.url().includes('fflate@')) fflate.push(r.url()); });
    await abrirConta(page);
    await page.waitForTimeout(300);
    expect(fflate).toEqual([]);
  });

  test('sem rede: exporta a cópia do aparelho (com o anexo guardado nele) e diz que pode não ter tudo', async ({ page, context }) => {
    const conta = await abrirConta(page);
    await context.setOffline(true);
    // Um anexo novo, ainda só neste aparelho.
    await page.evaluate(async () => {
      const { estado } = await import('/src/app.js');
      const id = '66666666-0000-4000-8000-000000000001';
      await estado.sync.aplicar({
        tabela: 'anexos', tipo: 'insert', ficheiro: new Blob(['local'], { type: 'image/png' }),
        linha: { id, nota_id: '33333333-0000-4000-8000-000000000001', versao_id: '44444444-0000-4000-8000-000000000002', recibo_ano: null, recibo_mes: null, licenca_id: null, pagamento_id: null, caminho: `u/${id}.png`, nome: 'Recibo: novembro.png', tipo_mime: 'image/png', tamanho: 5 },
      });
    });
    const { zip, json, leia } = await exportar(page, conta);
    expect(json.origem).toBe('aparelho');
    expect(Object.keys(zip)).toContain('anexos/Recibo_ novembro.png');
    expect(strFromU8(zip['anexos/Recibo_ novembro.png'])).toBe('local');
    // A cópia local já tinha o que veio do servidor ao abrir.
    expect(json.tabelas.nota_versoes).toHaveLength(2);
    expect(json.alteracoes_por_enviar).toBe(1);
    expect(leia).toContain('Sem rede: estes dados são a cópia deste aparelho');
    expect((await falso(page)).transferencias).toEqual([]);
    await expect(conta.getByRole('status').filter({ hasText: 'Pronto' })).toContainText('Sem rede: exportei a cópia deste aparelho, pode não ter tudo.');
  });
});

test.describe('Apagar a minha conta', () => {
  async function abrirApagar(page) {
    const conta = await abrirConta(page);
    await conta.getByRole('button', { name: 'Apagar a minha conta' }).click();
    const folha = page.getByRole('dialog', { name: 'Apagar a minha conta' });
    await expect(folha).toBeVisible();
    return folha;
  }

  test('explica, recomenda exportar e pede a palavra-passe e a confirmação', async ({ page }) => {
    const folha = await abrirApagar(page);
    await expect(folha).toContainText('alguem@exemplo.pt');
    await expect(folha).toContainText('Não se pode desfazer.');
    await expect(folha.getByRole('button', { name: 'Exportar os meus dados' })).toBeVisible();
    await expect(folha.getByLabel('Palavra-passe', { exact: true })).toHaveAttribute('autocomplete', 'current-password');
    await expect(folha.getByLabel('Palavra-passe', { exact: true })).toBeFocused();
    await folha.getByRole('button', { name: 'Apagar a conta' }).click();
    await expect(folha.getByRole('alert').last()).toHaveText('Escreva a sua palavra-passe.');
    await folha.getByLabel('Palavra-passe', { exact: true }).fill('certa');
    await folha.getByRole('button', { name: 'Apagar a conta' }).click();
    await expect(folha.getByRole('alert').last()).toHaveText('Marque «Percebo que isto não se pode desfazer» para continuar.');
    expect((await falso(page)).funcoes).toEqual([]);
    // Exportar também funciona aqui.
    const { json } = await exportar(page, folha);
    expect(json.origem).toBe('servidor');
  });

  test('palavra-passe errada: avisa e não apaga nada', async ({ page }) => {
    const folha = await abrirApagar(page);
    await folha.getByLabel('Palavra-passe', { exact: true }).fill('errada');
    await folha.getByLabel('Percebo que isto não se pode desfazer').check();
    await folha.getByRole('button', { name: 'Apagar a conta' }).click();
    await expect(folha.getByRole('alert').last()).toHaveText('A palavra-passe não está certa.');
    const f = await falso(page);
    expect(f.entrar.at(-1)).toEqual({ email: 'alguem@exemplo.pt', password: 'errada' });
    expect(f.funcoes).toEqual([]);
    expect(await bases(page)).toContain('ponto');
    expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).not.toBeNull();
    await expect(folha.getByRole('button', { name: 'Apagar a conta' })).toBeEnabled();
  });

  test('palavra-passe certa: chama a função com o token da sessão, apaga a cópia local e volta a Entrar', async ({ page }) => {
    const folha = await abrirApagar(page);
    await folha.getByLabel('Palavra-passe', { exact: true }).fill('certa');
    await folha.getByLabel('Percebo que isto não se pode desfazer').check();
    await folha.getByRole('button', { name: 'Apagar a conta' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'A sua conta foi apagada.' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBeNull();
    expect(await bases(page)).not.toContain('ponto');
    // A mensagem só aparece uma vez.
    expect(await page.evaluate(() => sessionStorage.getItem('ponto-aviso-entrada'))).toBeNull();
  });

  test('a chamada leva o token da sessão acabada de abrir com a palavra-passe (não o guardado) e nenhum id', async ({ page }) => {
    const folha = await abrirApagar(page);
    await page.evaluate(() => localStorage.setItem('falso-funcao', 'pendurada'));
    await folha.getByLabel('Palavra-passe', { exact: true }).fill('certa');
    await folha.getByLabel('Percebo que isto não se pode desfazer').check();
    await folha.getByRole('button', { name: 'Apagar a conta' }).click();
    await expect(folha.getByRole('status').filter({ hasText: 'A apagar a conta…' })).toBeVisible();
    expect((await falso(page)).funcoes).toEqual([{ nome: 'apagar-conta', token: 'falso-temp', corpo: null }]);
    // A sessão guardada não mudou.
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).access_token).toBe('falso');
  });

  async function apagarCom(page, modo) {
    const folha = await abrirApagar(page);
    await page.evaluate((m) => localStorage.setItem('falso-funcao', m), modo);
    await folha.getByLabel('Palavra-passe', { exact: true }).fill('certa');
    await folha.getByLabel('Percebo que isto não se pode desfazer').check();
    await folha.getByRole('button', { name: 'Apagar a conta' }).click();
    return folha;
  }

  test('a resposta perde-se mas a conta foi apagada: confirma no servidor e trata como apagada', async ({ page }) => {
    await apagarCom(page, 'apagada-sem-resposta');
    await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'A sua conta foi apagada.' })).toBeVisible();
    expect(await bases(page)).not.toContain('ponto');
    expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).toBeNull();
  });

  test('a resposta perde-se e a conta ainda existe: mensagem de rede e nada apagado', async ({ page }) => {
    const folha = await apagarCom(page, 'rede');
    await expect(folha.getByRole('alert').last()).toContainText('Não foi possível falar com o servidor.');
    expect((await falso(page)).verificarConta).toBe(1);
    expect(await bases(page)).toContain('ponto');
    expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).not.toBeNull();
  });

  test('o servidor pede a palavra-passe outra vez (403): diz para a escrever de novo, nada apagado', async ({ page }) => {
    const folha = await apagarCom(page, 'reautenticar');
    await expect(folha.getByRole('alert').last()).toHaveText('Por segurança, escreva outra vez a palavra-passe e repita. Nada foi apagado.');
    await expect(folha.getByLabel('Palavra-passe', { exact: true })).toBeFocused();
    expect(await bases(page)).toContain('ponto');
  });

  test('erro da função: mensagem clara e nada apagado no aparelho', async ({ page }) => {
    const folha = await abrirApagar(page);
    await page.evaluate(() => localStorage.setItem('falso-funcao', 'erro'));
    await folha.getByLabel('Palavra-passe', { exact: true }).fill('certa');
    await folha.getByLabel('Percebo que isto não se pode desfazer').check();
    await folha.getByRole('button', { name: 'Apagar a conta' }).click();
    await expect(folha.getByRole('alert').last()).toContainText('O servidor não conseguiu apagar a conta. Os dados deste aparelho ficam como estão.');
    expect(await bases(page)).toContain('ponto');
    expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).not.toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe(U);
    await expect(folha.getByRole('button', { name: 'Apagar a conta' })).toBeEnabled();

    // Função por publicar no servidor.
    await page.evaluate(() => localStorage.setItem('falso-funcao', 'ausente'));
    await folha.getByRole('button', { name: 'Apagar a conta' }).click();
    await expect(folha.getByRole('alert').last()).toContainText('ainda não tem a função para apagar contas');
    expect(await bases(page)).toContain('ponto');
  });

  test('sem rede: botões desativados, com explicação', async ({ page, context }) => {
    const conta = await abrirConta(page);
    await conta.getByRole('button', { name: 'Apagar a minha conta' }).click();
    const folha = page.getByRole('dialog', { name: 'Apagar a minha conta' });
    await context.setOffline(true);
    await expect(folha.getByRole('button', { name: 'Apagar a conta' })).toBeDisabled();
    await expect(folha.getByText('Sem rede. Para apagar a conta, é preciso ligação.')).toBeVisible();
    await folha.getByRole('button', { name: 'Fechar' }).click();
    await expect(conta.getByRole('button', { name: 'Apagar a minha conta' })).toBeDisabled();
    await expect(conta.getByText('Sem rede. Para mudar a palavra-passe ou apagar a conta, é preciso ligação.')).toBeVisible();
    // Exportar continua disponível.
    await expect(conta.getByRole('button', { name: 'Exportar os meus dados' })).toBeEnabled();
    await context.setOffline(false);
    await expect(conta.getByRole('button', { name: 'Apagar a minha conta' })).toBeEnabled();
  });

  test('com alterações por enviar, diz que também se perdem', async ({ page }) => {
    await comErroNasLeituras(page, { message: 'falha de exemplo', status: 500 });
    const conta = await abrirConta(page);
    await page.evaluate(async () => {
      const { estado } = await import('/src/app.js');
      await estado.sync.aplicar({ tabela: 'dias', tipo: 'upsert', linha: { data: '2026-11-30', tipo: 'falta' } });
    });
    await conta.getByRole('button', { name: 'Apagar a minha conta' }).click();
    const folha = page.getByRole('dialog', { name: 'Apagar a minha conta' });
    await expect(folha).toContainText('Há 1 alteração deste aparelho que ainda não foi enviada. Também se perde.');
  });
});
