import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { semRede, comSessao, comErroNasLeituras, comServidorPendurado, tamanhosDosCampos, CONFIG } from './apoio.js';
import { diasDoMes, diaDaSemana } from '../../src/logica/datas.js';

const XLSX = createRequire(import.meta.url)('xlsx');
const DEMO = '/?demo&hoje=2026-11-27';
const SHEETJS = /cdn\.jsdelivr\.net\/npm\/xlsx@/;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4 exemplo');

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

const ler = (page, tabela) => page.evaluate(async (t) => (await import('/src/app.js')).estado.local.ler(t), tabela);
const ecra = (page) => page.locator('.definicoes');
const secaoAno = (page) => page.getByRole('region', { name: /^Ano de / });

async function irParaDefinicoes(page) {
  await page.locator('a[data-secao="definicoes"]:visible').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Definições' })).toBeVisible();
  await expect(ecra(page)).toHaveAttribute('data-pronta', 'sim');
}

async function abrir(page, url = DEMO) {
  await page.goto(url);
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
  await irParaDefinicoes(page);
}

// Excel inventado com o mesmo formato do calendário (spec 10): meses nas linhas 2–25, colunas B–AL.
function excel(folhas) {
  const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const wb = XLSX.utils.book_new();
  for (const [ano, letras] of Object.entries(folhas)) {
    const ws = {};
    const cel = (c, r) => XLSX.utils.encode_cell({ c, r: r - 1 });
    for (let c = 1; c <= 37; c++) ws[cel(c, 1)] = { t: 's', v: SEMANA[(c - 1) % 7] };
    for (let m = 1; m <= 12; m++) {
      const dias = diasDoMes(Number(ano), m);
      ws[cel(0, m * 2)] = { t: 's', v: MESES[m - 1] };
      dias.forEach((data, i) => {
        const c = 1 + diaDaSemana(dias[0]) + i;
        ws[cel(c, m * 2 + 1)] = { t: 'n', v: i + 1 };
        if (letras[data]) ws[cel(c, m * 2)] = { t: 's', v: letras[data] };
      });
    }
    ws['!ref'] = 'A1:AO28';
    XLSX.utils.book_append_sheet(wb, ws, ano);
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

// O SheetJS da CDN é servido a partir do node_modules (sem rede nos testes).
async function sheetjsLocal(page) {
  const corpo = await readFile(new URL('../../node_modules/xlsx/xlsx.mjs', import.meta.url), 'utf8');
  const pedidos = [];
  await page.route(SHEETJS, (route) => {
    pedidos.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: corpo });
  });
  return pedidos;
}

test('por ano: início, férias, transitadas, valor diário ("6" e "6,00") e Carnaval', async ({ page }) => {
  await abrir(page);
  const s = secaoAno(page);
  await expect(s.getByRole('heading', { name: 'Ano de 2026' })).toBeVisible();
  await expect(s.getByLabel('Data de início')).toHaveValue('2026-03-02');
  await expect(s.getByLabel('Dias de férias')).toHaveValue('20');
  await expect(s.getByLabel('Férias transitadas')).toHaveValue('0');
  const valor = s.getByLabel('Valor diário');
  await expect(valor).toHaveValue('6,00');
  await expect(valor).toHaveAttribute('inputmode', 'decimal');
  await expect(s.getByLabel(/Carnaval/)).toBeChecked();
  for (const t of await tamanhosDosCampos(page)) expect(t).toBeGreaterThanOrEqual(16);

  await valor.fill('6,5');
  await s.getByLabel('Dias de férias').fill('21');
  await s.getByLabel('Férias transitadas').fill('2');
  await s.getByLabel(/Carnaval/).uncheck();
  await s.getByRole('button', { name: 'Guardar' }).click();
  await expect(s.locator('[role="status"]')).toHaveText('Guardado.');
  let a = (await ler(page, 'anos')).find((x) => x.ano === 2026);
  expect(a).toMatchObject({ inicio: '2026-03-02', dias_ferias: 21, ferias_transitadas: 2, valor_diario_cent: 650, carnaval: false });
  await expect(valor).toHaveValue('6,50');

  await valor.fill('6');
  await s.getByRole('button', { name: 'Guardar' }).click();
  await expect(s.locator('[role="status"]')).toHaveText('Guardado.');
  // O aviso "Guardado." pode ainda ser o do primeiro guardar: esperar pela gravação nova.
  await expect.poll(async () => (await ler(page, 'anos')).find((x) => x.ano === 2026).valor_diario_cent).toBe(600);
  await expect(valor).toHaveValue('6,00');

  // Valores que não servem: aviso e nada gravado.
  await valor.fill('seis');
  await s.getByRole('button', { name: 'Guardar' }).click();
  await expect(s.getByRole('alert')).toHaveText('Escreva o valor diário em euros, por exemplo 6,00.');
  await expect(valor).toBeFocused();
  await s.getByLabel('Data de início').fill('2025-12-01');
  await valor.fill('6,00');
  await s.getByRole('button', { name: 'Guardar' }).click();
  await expect(s.getByRole('alert')).toHaveText('A data de início tem de ser em 2026.');

  // O Ano mostra logo o direito novo (21 + 2 transitadas).
  await page.locator('a[data-secao="ano"]:visible').click();
  await expect(page.locator('.ferias-linha').filter({ hasText: 'Direito' })).toContainText('23');
});

test('por ano: um redesenho em segundo plano não apaga o que se está a escrever', async ({ page }) => {
  await abrir(page);
  const s = secaoAno(page);
  const valor = s.getByLabel('Valor diário');
  // Uma gravação de outro ano avisa os ecrãs (aoMudar), como faz a sincronização em segundo plano.
  const mudar = (n) => page.evaluate(async (n) => {
    const { estado } = await import('/src/app.js');
    await estado.sync.aplicar({ tabela: 'anos', tipo: 'upsert', linha: { ano: 2024, inicio: '2024-01-01', dias_ferias: 20 + n, ferias_transitadas: 0, valor_diario_cent: 600, carnaval: true } });
  }, n);
  const noFormulario = () => page.evaluate(() => document.querySelector('.def-ano-form').dataset.ano);

  // Campo em edição (selecionado para substituir), ainda sem alterações: o redesenho não lhe
  // mexe, e o que se escreve a seguir substitui o valor em vez de se misturar com ele.
  await valor.click();
  await valor.press('ControlOrMeta+a');
  await mudar(1);
  await page.waitForTimeout(150);
  await expect(valor).toBeFocused();
  await page.keyboard.type('6');
  await expect(valor).toHaveValue('6');

  // Com alterações por guardar, mesmo que o foco saia, o valor escrito sobrevive e é o que se grava.
  await valor.fill('6,5');
  await mudar(2);
  await page.waitForTimeout(150);
  await expect(valor).toHaveValue('6,5');
  await s.getByLabel('Dias de férias').focus();
  await mudar(3);
  await page.waitForTimeout(150);
  await expect(valor).toHaveValue('6,5');
  await s.getByRole('button', { name: 'Guardar' }).click();
  await expect.poll(async () => (await ler(page, 'anos')).find((x) => x.ano === 2026)?.valor_diario_cent).toBe(650);
  expect(await noFormulario()).toBe('2026');
  // Guardado e sem foco nos campos: o redesenho volta a normalizar o valor.
  await expect(valor).toHaveValue('6,50');
});

test('concelho do ano: lista por distrito com o feriado; mudar grava e muda o Mês', async ({ page }) => {
  await abrir(page);
  const s = secaoAno(page);
  const campo = s.getByLabel('Concelho (feriado municipal)');
  await expect(campo).toHaveValue('porto');
  await expect(campo.locator('option:checked')).toHaveText('Porto — São João (24 de junho)');
  await expect(campo.locator('optgroup')).toHaveCount(20);
  await expect(campo.locator('optgroup').first()).toHaveAttribute('label', 'Distrito de Aveiro');
  await expect(campo.locator('optgroup').last()).toHaveAttribute('label', 'Região Autónoma da Madeira');
  await expect(campo.locator('option')).toHaveCount(309);
  await expect(campo.locator('option').first()).toHaveText('Escolha…');
  // Datas ligadas à Páscoa: as do ano que se está a ver.
  await expect(campo.locator('option[value="beja"]')).toHaveText('Beja — Quinta-feira da Ascensão (14 de maio)');

  await expect(s.locator('#def-concelho-ajuda')).toHaveText('Feriado municipal em 2026: quarta, 24 de junho (São João).');
  await campo.selectOption('lisboa');
  await expect(s.locator('#def-concelho-ajuda')).toHaveText('Feriado municipal em 2026: sábado, 13 de junho (Santo António) (calha ao fim de semana).');
  await campo.selectOption('gondomar');
  await expect(s.locator('#def-concelho-ajuda')).toHaveText('Feriado municipal em 2026: segunda, 5 de outubro (Nossa Senhora do Rosário) (já é feriado nacional).');
  await campo.selectOption('lisboa');
  await s.getByRole('button', { name: 'Guardar' }).click();
  await expect(s.locator('[role="status"]')).toHaveText('Guardado.');
  expect((await ler(page, 'anos')).find((x) => x.ano === 2026).concelho).toBe('lisboa');

  await page.evaluate(async () => (await import('/src/app.js')).irPara('mes', { ano: 2026, mes: 6 }));
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-06');
  await expect(page.locator('.grelha button[aria-label^="24 de junho,"]')).toHaveAttribute('aria-label', '24 de junho, Trabalho');
  await expect(page.locator('.grelha button[aria-label^="13 de junho,"]')).toHaveAttribute('aria-label', '13 de junho, Feriado, Santo António (Lisboa)');
  await expect(page.locator('.resumo')).not.toContainText('Escolha o seu concelho');

  // Sem concelho: sem feriado municipal.
  await irParaDefinicoes(page);
  await secaoAno(page).getByLabel('Concelho (feriado municipal)').selectOption('');
  await expect(secaoAno(page).locator('#def-concelho-ajuda')).toHaveText('O feriado municipal do concelho onde trabalha conta como feriado. Sem concelho, não conta nenhum.');
  await secaoAno(page).getByRole('button', { name: 'Guardar' }).click();
  await expect.poll(async () => (await ler(page, 'anos')).find((x) => x.ano === 2026).concelho).toBeNull();
});

test('ano futuro (2027 visto em 2026): proposta calculada na hora, sem gravar', async ({ page }) => {
  await abrir(page);
  expect((await ler(page, 'anos')).map((a) => a.ano)).toEqual([2026]);
  await secaoAno(page).getByRole('button', { name: 'Ano seguinte' }).click();
  const s = secaoAno(page);
  await expect(s.getByRole('heading', { name: 'Ano de 2027' })).toBeVisible();
  await expect(s).toContainText('Estes valores vêm de 2026');
  await expect(s.getByLabel('Data de início')).toHaveValue('2027-01-01');
  await expect(s.getByLabel('Dias de férias')).toHaveValue('22');
  await expect(s.getByLabel('Férias transitadas')).toHaveValue('14');
  await expect(s.getByLabel('Valor diário')).toHaveValue('6,00');
  await expect(s.getByLabel(/Carnaval/)).toBeChecked();
  // Folhear o Ano e o Mês de 2027 também não grava nada.
  await page.evaluate(async () => (await import('/src/app.js')).irPara('ano', { ano: 2027 }));
  await expect(page.locator('.ano-ecra')).toHaveAttribute('data-ano', '2027');
  await page.waitForTimeout(200);
  expect((await ler(page, 'anos')).map((a) => a.ano)).toEqual([2026]);
});

test('abrir um ano já começado sem linha (2027, em janeiro de 2027) cria-o com os valores de 2026', async ({ page }) => {
  await abrir(page, '/?demo&hoje=2027-01-10');
  const s = secaoAno(page);
  await expect(s.getByRole('heading', { name: 'Ano de 2027' })).toBeVisible();
  await expect.poll(async () => (await ler(page, 'anos')).find((a) => a.ano === 2027)).toMatchObject({
    inicio: '2027-01-01', dias_ferias: 22, ferias_transitadas: 14, valor_diario_cent: 600, carnaval: true, concelho: 'porto',
  });
  await expect(s.getByLabel('Férias transitadas')).toHaveValue('14');
  await expect(s).not.toContainText('ainda não tem definições');
  // Criada com hora antiga: qualquer linha deste ano vinda de outro aparelho ganha.
  const a = (await ler(page, 'anos')).find((x) => x.ano === 2027);
  expect(Date.parse(a.atualizado_em)).toBe(0);
  // Um ano antes de todos (2025) não se cria sozinho: mostra valores para confirmar.
  await s.getByRole('button', { name: 'Ano anterior' }).click();
  await s.getByRole('button', { name: 'Ano anterior' }).click();
  await expect(s.getByRole('heading', { name: 'Ano de 2025' })).toBeVisible();
  await expect(s).toContainText('Este ano ainda não tem definições. Confirme os valores e guarde.');
  await expect(s.getByLabel('Data de início')).toHaveValue('2025-01-01');
  expect((await ler(page, 'anos')).map((x) => x.ano).sort()).toEqual([2026, 2027]);
});

test('mudar de ano com alterações por guardar avisa primeiro', async ({ page }) => {
  await abrir(page);
  const s = secaoAno(page);
  await s.getByLabel('Valor diário').fill('7');
  await s.getByRole('button', { name: 'Ano seguinte' }).click();
  await expect(s.getByRole('alert')).toHaveText('Há alterações por guardar em 2026. Guarde-as ou toque outra vez na seta para as descartar.');
  await expect(s.getByRole('heading', { name: 'Ano de 2026' })).toBeVisible();
  await expect(s.getByLabel('Valor diário')).toHaveValue('7');
  await s.getByRole('button', { name: 'Ano seguinte' }).click();
  await expect(s.getByRole('heading', { name: 'Ano de 2027' })).toBeVisible();
  await s.getByRole('button', { name: 'Ano anterior' }).click();
  await expect(s.getByLabel('Valor diário')).toHaveValue('6,00');
});

test('licenças: criar um período com comprovativo põe os dias úteis como Licença no Mês; apagar tira', async ({ page }) => {
  await abrir(page);
  const lic = page.getByRole('region', { name: 'Licenças' });
  await expect(lic).toContainText('Licença de exemplo');
  await lic.getByRole('button', { name: 'Nova licença' }).click();
  const f = page.getByRole('dialog', { name: 'Nova licença' });
  await f.getByLabel('Início').fill('2026-11-30');
  await f.getByLabel('Fim').fill('2026-11-25');
  await f.getByLabel('Descrição').fill('Licença inventada');
  await f.getByRole('button', { name: 'Guardar' }).click();
  await expect(f.getByRole('alert')).toHaveText('O fim não pode ser antes do início.');
  await f.getByLabel('Fim').fill('2026-12-04');
  await f.getByLabel('Comprovativo').setInputFiles({ name: 'comprovativo.pdf', mimeType: 'application/pdf', buffer: PDF });
  await f.getByRole('button', { name: 'Guardar' }).click();
  await expect(f).toHaveCount(0);
  await expect(lic).toContainText('Licença inventada');
  await expect(lic).toContainText('30 de novembro a 4 de dezembro de 2026');

  const l = (await ler(page, 'licencas')).find((x) => x.descricao === 'Licença inventada');
  expect(l).toMatchObject({ inicio: '2026-11-30', fim: '2026-12-04' });
  const anexo = (await ler(page, 'anexos')).find((a) => a.licenca_id === l.id);
  expect(anexo).toMatchObject({ nome: 'comprovativo.pdf', tipo_mime: 'application/pdf', nota_id: null, pagamento_id: null });
  expect(anexo.caminho).toMatch(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/);

  await page.locator('a[data-secao="mes"]:visible').click();
  await expect(page.locator('.grelha button[aria-label^="30 de novembro,"]')).toHaveAttribute('aria-label', '30 de novembro, Licença');

  // Apagar (fica marcado como apagado; o dia volta a Trabalho).
  await irParaDefinicoes(page);
  await lic.getByRole('button', { name: /Licença inventada/ }).click();
  const e = page.getByRole('dialog', { name: /^Licença de 30 de novembro/ });
  await expect(e).toContainText('comprovativo.pdf');
  await e.getByRole('button', { name: 'Apagar licença' }).click();
  await e.getByRole('button', { name: 'Sim, apagar' }).click();
  await expect(e).toHaveCount(0);
  await expect(lic).not.toContainText('Licença inventada');
  await page.locator('a[data-secao="mes"]:visible').click();
  await expect(page.locator('.grelha button[aria-label^="30 de novembro,"]')).toHaveAttribute('aria-label', '30 de novembro, Trabalho');
});

test('pagamentos à parte: data, descrição, dias, valor, licença e documento', async ({ page }) => {
  await abrir(page);
  const pag = page.getByRole('region', { name: 'Pagamentos à parte' });
  await expect(pag).toContainText('Pagamento de exemplo');
  await pag.getByRole('button', { name: 'Novo pagamento' }).click();
  const f = page.getByRole('dialog', { name: 'Novo pagamento' });
  for (const t of await tamanhosDosCampos(page)) expect(t).toBeGreaterThanOrEqual(16);
  await f.getByLabel('Data').fill('2026-07-10');
  await f.getByLabel('Descrição').fill('Dias da licença (exemplo)');
  await f.getByLabel('Dias').fill('3');
  await expect(f.getByLabel('Valor')).toHaveAttribute('inputmode', 'decimal');
  await f.getByLabel('Valor').fill('dezoito');
  await f.getByRole('button', { name: 'Guardar' }).click();
  await expect(f.getByRole('alert')).toHaveText('Escreva o valor em euros, por exemplo 18,00.');
  await f.getByLabel('Valor').fill('18');
  await f.getByLabel('Licença').selectOption('11111111-1111-4111-8111-111111111111');
  await f.getByLabel('Documento').setInputFiles({ name: 'documento.png', mimeType: 'image/png', buffer: PNG });
  await expect(f).toContainText('documento.jpg');
  await f.getByRole('button', { name: 'Guardar' }).click();
  await expect(f).toHaveCount(0);
  await expect(pag).toContainText('Dias da licença (exemplo)');
  await expect(pag).toContainText('18,00 €');

  const p = (await ler(page, 'pagamentos')).find((x) => x.descricao === 'Dias da licença (exemplo)');
  expect(p).toMatchObject({ data: '2026-07-10', dias: 3, valor_cent: 1800, licenca_id: '11111111-1111-4111-8111-111111111111' });
  const anexo = (await ler(page, 'anexos')).find((a) => a.pagamento_id === p.id);
  expect(anexo).toMatchObject({ nome: 'documento.jpg', tipo_mime: 'image/jpeg', licenca_id: null });

  // O resumo de maio (mês da licença) mostra os dias pagos à parte.
  await page.evaluate(async () => (await import('/src/app.js')).irPara('mes', { ano: 2026, mes: 5 }));
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-05');
  await expect(page.locator('.resumo')).toContainText('2 dias trabalhados durante a licença · pagos à parte: 5 dias (30,00 €)');
});

test('documento que não é fotografia nem PDF fica recusado', async ({ page }) => {
  await abrir(page);
  await page.getByRole('region', { name: 'Pagamentos à parte' }).getByRole('button', { name: 'Novo pagamento' }).click();
  const f = page.getByRole('dialog', { name: 'Novo pagamento' });
  const input = f.getByLabel('Documento');
  expect(await input.getAttribute('accept')).toBe('image/jpeg,image/png,image/heic,image/heif,image/webp,application/pdf');
  await input.setInputFiles({ name: 'pagina.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
  await expect(f.getByRole('alert')).toContainText('Este tipo de ficheiro não é aceite');
});

test('importar Excel: resumo antes de gravar, Confirmar grava, outra vez não duplica, SheetJS só depois de escolher', async ({ page }) => {
  const pedidos = await sheetjsLocal(page);
  await abrir(page);
  const imp = page.getByRole('region', { name: 'Importar Excel' });
  const ficheiro = excel({
    2026: {
      '2026-11-02': 'V', '2026-11-03': 'V', '2026-11-04': 'V', '2026-11-05': 'V', '2026-11-06': 'V',
      '2026-11-30': 'X', '2026-12-02': 'X', '2026-06-01': 'L',
    },
    2027: { '2027-01-04': 'V', '2027-01-05': 'V' },
    2028: {},
  });
  expect(pedidos).toHaveLength(0);
  await imp.getByLabel('Escolher ficheiro do Excel').setInputFiles({ name: 'calendario.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: ficheiro });
  const r2026 = imp.locator('.importar-ano').filter({ hasText: '2026:' });
  // 195 trabalhados na demonstração, menos 30/11, 2/12 (férias) e 1/6 (licença).
  await expect(r2026.locator('.importar-resumo')).toHaveText('2026: 5 dias de trabalho, 2 de férias, 1 de licença · subsídio 1152,00 €');
  expect(pedidos).toHaveLength(1);
  await expect(imp).not.toContainText('2028');

  // 2027 não tem definições: pergunta início, férias e valor (preenchidos com 1/1, 22 e 6,00).
  const r2027 = imp.locator('.importar-ano').filter({ hasText: '2027:' });
  await expect(r2027.getByLabel('Data de início')).toHaveValue('2027-01-01');
  await expect(r2027.getByLabel('Dias de férias')).toHaveValue('22');
  await expect(r2027.getByLabel('Valor diário')).toHaveValue('6,00');
  // Concelho: o de 2026 (Porto); pode mudar-se, e o resumo acompanha.
  const concelho2027 = r2027.getByLabel('Concelho (feriado municipal)');
  await expect(concelho2027).toHaveValue('porto');
  await concelho2027.selectOption('lisboa');
  const antes = await r2027.locator('.importar-resumo').textContent();
  expect(antes).toMatch(/^2027: 2 dias de trabalho, 0 de férias, 0 de licença · subsídio \d+,\d\d\s€$/);
  await r2027.getByLabel('Valor diário').fill('5');
  await expect(r2027.locator('.importar-resumo')).not.toHaveText(antes);
  // Nada gravado antes de confirmar.
  expect((await ler(page, 'dias')).find((d) => d.data === '2026-11-30')).toBeUndefined();

  await imp.getByRole('button', { name: /^Importar/ }).click();
  await expect(imp.locator('[role="status"]')).toHaveText('Importação feita: 10 dias guardados.');
  const dias = await ler(page, 'dias');
  expect(dias.find((d) => d.data === '2026-11-30').tipo).toBe('ferias');
  expect(dias.find((d) => d.data === '2026-06-01').tipo).toBe('licenca');
  expect(dias.find((d) => d.data === '2027-01-04').tipo).toBe('trabalho');
  expect((await ler(page, 'anos')).find((a) => a.ano === 2027)).toMatchObject({ inicio: '2027-01-01', dias_ferias: 22, valor_diario_cent: 500, concelho: 'lisboa' });
  const hora = (await ler(page, 'dias')).find((d) => d.data === '2026-11-30').atualizado_em;

  // Outra vez o mesmo ficheiro: nada de novo (escreve por data).
  await imp.getByLabel('Escolher ficheiro do Excel').setInputFiles({ name: 'calendario.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: ficheiro });
  await expect(imp.locator('.importar-ano').filter({ hasText: '2027:' }).getByLabel('Valor diário')).toHaveCount(0);
  await imp.getByRole('button', { name: /^Importar/ }).click();
  await expect(imp.locator('[role="status"]')).toHaveText('Nada a mudar: o calendário já tem estes dias.');
  expect((await ler(page, 'dias')).length).toBe(dias.length);
  expect((await ler(page, 'dias')).find((d) => d.data === '2026-11-30').atualizado_em).toBe(hora);
});

test('importar: um erro ao preparar liberta os botões e não grava nada', async ({ page }) => {
  await sheetjsLocal(page);
  await abrir(page);
  const imp = page.getByRole('region', { name: 'Importar Excel' });
  await imp.getByLabel('Escolher ficheiro do Excel').setInputFiles({ name: 'c.xlsx', mimeType: 'application/octet-stream', buffer: excel({ 2026: { '2026-11-30': 'X' } }) });
  await expect(imp.locator('.importar-resumo')).toContainText('2026: 0 dias de trabalho, 1 de férias');
  // A próxima leitura da cópia local falha uma vez.
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    const original = estado.ctx;
    estado.ctx = () => { estado.ctx = original; return Promise.reject(new Error('falha inventada')); };
  });
  await imp.getByRole('button', { name: /^Importar/ }).click();
  await expect(imp.getByRole('alert')).toHaveText('Não foi possível preparar a importação. Nada foi guardado. Tente outra vez.');
  await expect(imp.getByRole('button', { name: /^Importar/ })).toBeEnabled();
  await expect(imp.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
  expect((await ler(page, 'dias')).find((d) => d.data === '2026-11-30')).toBeUndefined();
  // Tentar outra vez já funciona.
  await imp.getByRole('button', { name: /^Importar/ }).click();
  await expect(imp.locator('[role="status"]')).toHaveText('Importação feita: 1 dia guardado.');
});

test('importar um ficheiro que não é o calendário avisa', async ({ page }) => {
  await sheetjsLocal(page);
  await abrir(page);
  const imp = page.getByRole('region', { name: 'Importar Excel' });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['nada']]), 'Folha1');
  await imp.getByLabel('Escolher ficheiro do Excel').setInputFiles({ name: 'outro.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) });
  await expect(imp.getByRole('alert')).toHaveText('O ficheiro não tem folhas com o nome de um ano (2026, 2027…) com dias marcados.');
  await expect(imp.getByRole('button', { name: /^Importar/ })).toHaveCount(0);
});

test.describe('sessão e ligação', () => {
  test.beforeEach(async ({ page }) => {
    // Configuração só na primeira abertura (comConfig repunha-a a cada recarga).
    await page.addInitScript((v) => {
      if (sessionStorage.getItem('config-posta')) return;
      sessionStorage.setItem('config-posta', '1');
      localStorage.setItem('ponto-config', v);
    }, JSON.stringify(CONFIG));
    await comSessao(page);
  });

  async function abrirComSessao(page) {
    await page.goto('/?hoje=2026-11-27');
    await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
    await irParaDefinicoes(page);
  }

  test('Ligação mostra só o endereço; a conta tem secção própria', async ({ page }) => {
    await abrirComSessao(page);
    const lig = page.getByRole('region', { name: 'Ligação e sessão' });
    await expect(lig).toContainText(CONFIG.url);
    await expect(page.locator('body')).not.toContainText(CONFIG.chave);
    await expect(lig).not.toContainText('painel do Supabase');
    await expect(lig.getByRole('button', { name: 'Mudar ligação' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Conta' }).getByRole('button', { name: 'Mudar palavra-passe' })).toBeVisible();
  });

  test('Terminar sessão sem alterações por enviar: apaga a cópia local e volta a Entrar', async ({ page }) => {
    await abrirComSessao(page);
    expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).toContain('ponto');
    await page.getByRole('button', { name: 'Terminar sessão' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).toBeNull();
    expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).not.toContain('ponto');
  });

  test('Terminar sessão com alterações por enviar avisa antes', async ({ page }) => {
    await comErroNasLeituras(page, { message: 'falha de exemplo', status: 500 });
    await abrirComSessao(page);
    const s = secaoAno(page);
    await s.getByLabel('Valor diário').fill('7');
    await s.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.locator('.sync')).toContainText('alteração');
    const lig = page.getByRole('region', { name: 'Ligação e sessão' });
    await lig.getByRole('button', { name: 'Terminar sessão' }).click();
    await expect(lig.getByRole('alert')).toHaveText('Há 1 alteração por enviar. Se terminar a sessão agora, perde-se.');
    await lig.getByRole('button', { name: 'Cancelar' }).click();
    await expect(lig.getByRole('button', { name: 'Terminar mesmo assim' })).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).not.toBeNull();
    await lig.getByRole('button', { name: 'Terminar sessão' }).click();
    await lig.getByRole('button', { name: 'Terminar mesmo assim' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).not.toContain('ponto');
  });

  test('Terminar mesmo assim pergunta outra vez se as alterações por enviar mudaram (mesmo com o mesmo número)', async ({ page }) => {
    await comErroNasLeituras(page, { message: 'falha de exemplo', status: 500 });
    await abrirComSessao(page);
    const s = secaoAno(page);
    await s.getByLabel('Valor diário').fill('7');
    await s.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.locator('.sync')).toContainText('alteração');
    const lig = page.getByRole('region', { name: 'Ligação e sessão' });
    await lig.getByRole('button', { name: 'Terminar sessão' }).click();
    await expect(lig.getByRole('alert')).toHaveText('Há 1 alteração por enviar. Se terminar a sessão agora, perde-se.');
    // Entretanto (outro separador) a alteração mostrada foi enviada e entrou outra: continua a haver 1.
    await page.evaluate(async () => {
      const { estado } = await import('/src/app.js');
      const [op] = await estado.local.fila();
      await estado.local.tirarDaFila(op.id_local);
      await estado.sync.aplicar({ tabela: 'dias', tipo: 'upsert', linha: { data: '2026-11-30', tipo: 'falta' } });
    });
    await lig.getByRole('button', { name: 'Terminar mesmo assim' }).click();
    await expect(lig.getByRole('alert')).toHaveText('Há 1 alteração por enviar. Se terminar a sessão agora, perde-se.');
    await expect(page.getByRole('heading', { level: 1, name: 'Definições' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).not.toBeNull();
    // Com a pergunta nova respondida, sai.
    await lig.getByRole('button', { name: 'Terminar mesmo assim' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  });

  test('Mudar ligação volta a pedir o endereço e a chave', async ({ page }) => {
    await abrirComSessao(page);
    await page.getByRole('button', { name: 'Mudar ligação' }).click();
    await expect(page.getByRole('heading', { name: 'Ligar ao Supabase' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('ponto-config'))).toBeNull();
    expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).not.toContain('ponto');
  });
});

test('demonstração: sem ligação para mostrar, com saída da demonstração', async ({ page }) => {
  await abrir(page);
  const lig = page.getByRole('region', { name: 'Ligação e sessão' });
  await expect(lig).toContainText('Dados de exemplo');
  await expect(lig.getByRole('button', { name: 'Terminar sessão' })).toHaveCount(0);
  await expect(lig.getByRole('button', { name: 'Sair da demonstração' })).toBeVisible();
});

test('Definições sem deslocação horizontal', async ({ page }) => {
  await abrir(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

const XLSX_FALSO = (corpo) => (route) => route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: corpo });
const encurtar = (page) => page.evaluate(async () => {
  Object.assign((await import('/src/ui/definicoes.js')).opcoesImportacao, { carregarMs: 800, limiteMs: 800 });
});
const umExcel = () => ({ name: 'c.xlsx', mimeType: 'application/octet-stream', buffer: excel({ 2026: { '2026-11-02': 'V' } }) });

test('importar: o leitor que não chega da rede a tempo não culpa o ficheiro', async ({ page }) => {
  // Um "SheetJS" que nunca acaba de carregar.
  await page.route(SHEETJS, XLSX_FALSO('await new Promise(() => {}); export const read = null;'));
  await abrir(page);
  await encurtar(page);
  const imp = page.getByRole('region', { name: 'Importar Excel' });
  await imp.getByLabel('Escolher ficheiro do Excel').setInputFiles(umExcel());
  await expect(imp.getByRole('alert')).toHaveText('Não foi possível ler o ficheiro a tempo. Confirme a ligação à internet e tente outra vez.');
  await expect(imp.getByRole('button', { name: /^Importar/ })).toHaveCount(0);
});

test('importar: o ficheiro que não acaba de ler é terminado com uma mensagem clara', async ({ page }) => {
  // O leitor chega, mas a leitura nunca termina.
  await page.route(SHEETJS, XLSX_FALSO('export const read = () => { for (;;) {} };'));
  await abrir(page);
  await encurtar(page);
  const imp = page.getByRole('region', { name: 'Importar Excel' });
  await imp.getByLabel('Escolher ficheiro do Excel').setInputFiles(umExcel());
  await expect(imp.getByRole('alert')).toHaveText('O ficheiro demorou demasiado a ler.');
  await expect(imp.getByRole('button', { name: /^Importar/ })).toHaveCount(0);
});

test('importar: navegador sem workers de módulo recebe uma mensagem própria', async ({ page }) => {
  await abrir(page);
  // O worker falha antes de mandar qualquer mensagem (como num navegador que não o consegue correr).
  await page.route('**/src/ui/importar-worker.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: 'isto não é javascript (' }));
  const imp = page.getByRole('region', { name: 'Importar Excel' });
  await imp.getByLabel('Escolher ficheiro do Excel').setInputFiles(umExcel());
  await expect(imp.getByRole('alert')).toHaveText('Este navegador não consegue ler o Excel aqui. Experimente noutro navegador.');
});

test('o SheetJS corre num worker, não na página', async ({ page }) => {
  await sheetjsLocal(page);
  await abrir(page);
  const imp = page.getByRole('region', { name: 'Importar Excel' });
  await imp.getByLabel('Escolher ficheiro do Excel').setInputFiles({ name: 'c.xlsx', mimeType: 'application/octet-stream', buffer: excel({ 2026: { '2026-11-02': 'V' } }) });
  await expect(imp.locator('.importar-resumo')).toContainText('2026: 1 dia de trabalho');
  // Na página não há sinal do SheetJS (nem módulo carregado, nem global).
  const naPagina = await page.evaluate(() => performance.getEntriesByType('resource').some((r) => r.name.includes('xlsx@')) || 'XLSX' in globalThis);
  expect(naPagina).toBe(false);
});

test('sair com a base aberta noutro separador: avisa e não recarrega', async ({ page }) => {
  await abrir(page);
  // Uma ligação antiga, sem onversionchange, como a de um separador com uma versão anterior.
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('ponto-demo'); r.onsuccess = () => { globalThis.__presa = r.result; ok(); }; }));
  const lig = page.getByRole('region', { name: 'Ligação e sessão' });
  await lig.getByRole('button', { name: 'Sair da demonstração' }).click();
  await expect(lig.getByRole('alert')).toContainText('aberto noutro separador');
  await expect(lig.getByRole('button', { name: 'Sair da demonstração' })).toBeEnabled();
  expect(new URL(page.url()).search).toContain('demo');
});

test('Definições aparecem logo, sem esperar pela primeira leitura do servidor', async ({ page }) => {
  await page.addInitScript((v) => {
    if (sessionStorage.getItem('config-posta')) return;
    sessionStorage.setItem('config-posta', '1');
    localStorage.setItem('ponto-config', v);
  }, JSON.stringify(CONFIG));
  await comSessao(page);
  await comServidorPendurado(page);
  await page.goto('/?hoje=2026-11-27');
  await page.locator('a[data-secao="definicoes"]:visible').click();
  const s = secaoAno(page);
  await expect(s.getByRole('heading', { name: 'Ano de 2026' })).toBeVisible();
  await expect(s.getByLabel('Data de início')).toHaveValue('2026-01-01');
  await expect(ecra(page)).toHaveAttribute('data-pronta', 'não');
  await s.getByRole('button', { name: 'Ano seguinte' }).click();
  await expect(s.getByRole('heading', { name: 'Ano de 2027' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Licenças' })).toContainText('Sem licenças registadas.');
});

test('valores em euros com limite: valor diário até 1000,00 €, pagamento até 1 000 000,00 € e dias até 366', async ({ page }) => {
  await abrir(page);
  const s = secaoAno(page);
  await s.getByLabel('Valor diário').fill('1000,01');
  await s.getByRole('button', { name: 'Guardar' }).click();
  await expect(s.getByRole('alert')).toHaveText(/^Escreva um valor diário até 1000,00\s€\.$/);
  await s.getByLabel('Valor diário').fill('1000');
  await s.getByRole('button', { name: 'Guardar' }).click();
  await expect(s.getByRole('status')).toHaveText('Guardado.');

  const pag = page.getByRole('region', { name: 'Pagamentos à parte' });
  await pag.getByRole('button', { name: 'Novo pagamento' }).click();
  const f = page.getByRole('dialog', { name: 'Novo pagamento' });
  await f.getByLabel('Dias').fill('367');
  await f.getByLabel('Valor').fill('10');
  await f.getByRole('button', { name: 'Guardar' }).click();
  await expect(f.getByRole('alert')).toHaveText('Escreva os dias pagos, de 0 a 366.');
  await f.getByLabel('Dias').fill('3');
  await f.getByLabel('Valor').fill('999 999 999,99');
  await f.getByRole('button', { name: 'Guardar' }).click();
  await expect(f.getByRole('alert')).toHaveText(/^Escreva um valor até 1\s000\s000,00\s€\.$/);
  const pendentes = await page.evaluate(async () => (await import('/src/app.js')).estado.local.fila());
  expect(pendentes.some((op) => op.tabela === 'pagamentos')).toBe(false);
  await f.getByLabel('Valor').fill('1 000 000,00');
  await f.getByRole('button', { name: 'Guardar' }).click();
  await expect(f).toHaveCount(0);
  expect((await ler(page, 'pagamentos')).some((p) => p.valor_cent === 100000000)).toBe(true);
});

test('pagamento com descrição longa: a descrição parte entre palavras e o valor não a aperta', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page);
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    await estado.sync.aplicar({ tabela: 'pagamentos', tipo: 'upsert', linha: { id: crypto.randomUUID(), data: '2026-11-02', descricao: 'Pagamento dos dias trabalhados durante a licença de outubro, com o acerto do subsídio de alimentação', dias: 3, valor_cent: 100000000, licenca_id: null } });
  });
  const item = page.locator('.def-item').filter({ hasText: 'acerto do subsídio' });
  const larg = await item.locator('.def-item-titulo span').evaluate((e) => e.getBoundingClientRect().width);
  const caixa = await item.evaluate((e) => e.getBoundingClientRect().width);
  expect(larg).toBeGreaterThan(caixa * 0.6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
