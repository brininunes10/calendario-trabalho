import { test, expect } from '@playwright/test';
import { semRede } from './apoio.js';

const demo = (hoje) => `/?demo&hoje=${hoje}`;
const ehIphone = (info) => info.project.name === 'iphone';

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

// Abre a demonstração e espera pelos dados do "servidor" de exemplo.
async function abrir(page, hoje = '2026-11-27') {
  await page.goto(demo(hoje));
  const [a, m] = hoje.split('-');
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', `${a}-${m}`);
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
}

const dia = (page, inicio) => page.locator(`.grelha button.dia[aria-label^="${inicio},"]`);
const numero = (page, rotulo) => page.locator('.resumo .numero').filter({ hasText: rotulo }).locator('b');
const folhaDoDia = (page) => page.getByRole('dialog');

test('iPhone: resumo antes da grelha; computador: grelha com o tipo e resumo à direita', async ({ page }, info) => {
  await abrir(page, '2026-03-31');
  const resumo = await page.locator('.resumo').boundingBox();
  const grelha = await page.locator('.grelha').boundingBox();
  const ferias = dia(page, '10 de março');
  await expect(ferias).toHaveAttribute('aria-label', '10 de março, Férias');
  if (ehIphone(info)) {
    expect(resumo.y + resumo.height).toBeLessThanOrEqual(grelha.y);
    // Só o número: o tipo vai pela cor e pela folha do dia.
    await expect(ferias.locator('.rotulo')).toBeHidden();
    await expect(page.locator('.resumo-ano')).toBeHidden();
  } else {
    expect(resumo.x).toBeGreaterThanOrEqual(grelha.x + grelha.width);
    await expect(ferias.locator('.rotulo')).toHaveText('Férias');
    await expect(dia(page, '20 de março').locator('.rotulo')).toHaveText('Falta');
    await expect(page.locator('.resumo-ano')).toBeVisible();
  }
  // Ambos: notas do mês por baixo / ao lado.
  await expect(page.getByRole('heading', { name: 'Notas do mês' })).toBeVisible();
  await expect(page.locator('.notas-mes')).toContainText('Dia de falta combinado');
});

test('nota, hoje e dias futuros na grelha', async ({ page }) => {
  await abrir(page);
  const cinco = dia(page, '5 de novembro');
  await expect(cinco).toHaveAttribute('aria-label', '5 de novembro, Trabalho, com nota');
  await expect(cinco.locator('.ponto')).toBeVisible();
  await expect(dia(page, '4 de novembro')).toHaveAttribute('aria-label', '4 de novembro, Trabalho');
  await expect(dia(page, '4 de novembro').locator('.ponto')).toHaveCount(0);

  const hoje = dia(page, '27 de novembro');
  await expect(hoje).toHaveAttribute('aria-current', 'date');
  expect(await hoje.evaluate((e) => getComputedStyle(e).boxShadow)).toMatch(/0px 0px 0px 2px inset/);

  // Futuro: só os dias úteis simples ficam esbatidos.
  expect(await dia(page, '30 de novembro').evaluate((e) => getComputedStyle(e).opacity)).toBe('0.62');
  expect(await dia(page, '26 de novembro').evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
  expect(await dia(page, '28 de novembro').evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
  await expect(dia(page, '28 de novembro')).toHaveAttribute('aria-label', '28 de novembro, Fim de semana');
});

test('tocar num dia abre a folha; Férias muda a célula e os totais sem recarregar', async ({ page }) => {
  await abrir(page);
  await expect(numero(page, 'trabalhados')).toHaveText('21');
  await dia(page, '24 de novembro').click();
  const folha = folhaDoDia(page);
  await expect(folha).toBeVisible();
  await expect(folha.getByRole('heading', { name: 'Terça, 24 de novembro' })).toBeVisible();
  for (const nome of ['Trabalho', 'Férias', 'Licença', 'Feriado', 'Falta']) {
    const b = folha.getByRole('button', { name: nome, exact: true });
    await expect(b).toBeVisible();
    expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await expect(folha.getByRole('button', { name: 'Trabalho', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await folha.getByRole('button', { name: 'Férias', exact: true }).click();
  await expect(folha.getByRole('button', { name: 'Férias', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(dia(page, '24 de novembro')).toHaveAttribute('aria-label', '24 de novembro, Férias');
  await expect(numero(page, 'trabalhados')).toHaveText('20');
  await expect(page.locator('.resumo .subsidio b')).toHaveText('120,00 €');

  // Fica gravado no aparelho e na fila (sem recarregar a página).
  const marcado = await page.evaluate(async () => (await (await import('/src/app.js')).estado.ctx()).marcacoes.get('2026-11-24'));
  expect(marcado).toBe('ferias');
});

test('"Aplicar até…" marca só os dias úteis (sem fins de semana nem feriados)', async ({ page }) => {
  await abrir(page, '2026-03-31');
  await dia(page, '2 de março').click();
  const folha = folhaDoDia(page);
  await folha.getByRole('button', { name: 'Férias', exact: true }).click();
  await folha.getByLabel('Até', { exact: true }).fill('2026-03-13');
  await folha.getByRole('button', { name: 'Aplicar' }).click();
  // O dia 2 já ficou com Férias ao tocar e 10 a 12 já eram Férias: só 6 mudam.
  await expect(folha.getByRole('status')).toHaveText('6 dias alterados para Férias.');
  await expect(page.locator('.grelha [aria-label$=", Férias"]')).toHaveCount(10);
  // Outra vez: nada muda.
  await folha.getByRole('button', { name: 'Aplicar' }).click();
  await expect(folha.getByRole('status')).toHaveText('Esses dias já tinham este tipo.');
  await expect(dia(page, '7 de março')).toHaveAttribute('aria-label', '7 de março, Fim de semana');
  await expect(dia(page, '16 de março')).toHaveAttribute('aria-label', '16 de março, Trabalho');

  await page.keyboard.press('Escape');
  await abrir(page, '2026-06-15');
  await dia(page, '8 de junho').click();
  await folha.getByRole('button', { name: 'Férias', exact: true }).click();
  await folha.getByLabel('Até', { exact: true }).fill('2026-06-12');
  await folha.getByRole('button', { name: 'Aplicar' }).click();
  await expect(folha.getByRole('status')).toHaveText('3 dias alterados para Férias.');
  await expect(dia(page, '10 de junho')).toHaveAttribute('aria-label', '10 de junho, Feriado, Dia de Portugal');
  await expect(page.locator('.grelha [aria-label$=", Férias"]')).toHaveCount(4);
});

test('"Aplicar até…" recusa uma data antes do dia', async ({ page }) => {
  await abrir(page);
  await dia(page, '24 de novembro').click();
  const folha = folhaDoDia(page);
  await folha.getByLabel('Até', { exact: true }).fill('2026-11-20');
  await folha.getByRole('button', { name: 'Aplicar' }).click();
  await expect(folha.getByRole('status')).toHaveText('Escolha uma data depois de 24 de novembro.');
});

test('"Repor" volta ao tipo por omissão', async ({ page }) => {
  await abrir(page);
  await dia(page, '24 de novembro').click();
  const folha = folhaDoDia(page);
  await expect(folha.getByRole('button', { name: 'Repor' })).toHaveCount(0);
  await folha.getByRole('button', { name: 'Falta', exact: true }).click();
  await expect(dia(page, '24 de novembro')).toHaveAttribute('aria-label', '24 de novembro, Falta');
  await folha.getByRole('button', { name: 'Repor' }).click();
  await expect(dia(page, '24 de novembro')).toHaveAttribute('aria-label', '24 de novembro, Trabalho');
  await expect(folha.getByRole('button', { name: 'Trabalho', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(folha.getByRole('button', { name: 'Repor' })).toHaveCount(0);
  await expect(numero(page, 'trabalhados')).toHaveText('21');
});

test('registar recibo muda a frase da comparação', async ({ page }) => {
  await abrir(page, '2026-03-31');
  const frase = page.locator('.resumo .diferenca');
  await expect(frase).toHaveText('Pago a mais: 4 dias (24,00 €). Pode vir a ser descontado.');

  // Primeiro um recibo que bate certo (18 dias, sem valor).
  await page.getByRole('button', { name: 'Alterar recibo' }).click();
  let folha = page.getByRole('dialog', { name: 'Recibo de março' });
  await folha.getByLabel('Dias pagos').fill('18');
  await folha.getByLabel('Valor (opcional)').fill('');
  await folha.getByRole('button', { name: 'Guardar' }).click();
  await expect(folha).toHaveCount(0);
  await expect(frase).toHaveText('O recibo bate certo com os 18 dias trabalhados.');
  await expect(numero(page, 'pagos no recibo')).toHaveText('18');

  // Depois 22 dias, 132,00 € e um anexo.
  await page.getByRole('button', { name: 'Alterar recibo' }).click();
  folha = page.getByRole('dialog', { name: 'Recibo de março' });
  await expect(folha.getByLabel('Dias pagos')).toHaveValue('18');
  await folha.getByLabel('Dias pagos').fill('22');
  await folha.getByLabel('Valor (opcional)').fill('132,00');
  await folha.getByLabel('Anexo (opcional)').setInputFiles({ name: 'recibo-exemplo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 exemplo') });
  await folha.getByRole('button', { name: 'Guardar' }).click();
  await expect(frase).toHaveText('Pago a mais: 4 dias (24,00 €). Pode vir a ser descontado.');
  await expect(numero(page, 'pagos no recibo')).toHaveText('22');

  const anexos = await page.evaluate(async () => (await (await import('/src/app.js')).estado.local.ler('anexos')).filter((a) => a.recibo_mes === 3));
  expect(anexos).toHaveLength(1);
  expect(anexos[0]).toMatchObject({ recibo_ano: 2026, recibo_mes: 3, nome: 'recibo-exemplo.pdf', tipo_mime: 'application/pdf' });
  expect(anexos[0].caminho).toMatch(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/);

  await page.getByRole('button', { name: 'Alterar recibo' }).click();
  await expect(page.getByRole('dialog', { name: 'Recibo de março' })).toContainText('recibo-exemplo.pdf');
});

test('sem recibo: mostra o previsto pelo calendário', async ({ page }) => {
  await abrir(page);
  await expect(numero(page, 'pagos no recibo')).toHaveText('—');
  await expect(page.locator('.resumo .diferenca')).toHaveText('O recibo de novembro ainda não foi registado. Pelo calendário, a empresa deve pagar 21 dias (126,00 €), tantos como os dias trabalhados.');
  await expect(page.getByRole('button', { name: 'Registar recibo' })).toBeVisible();
});

test('dias trabalhados durante a licença', async ({ page }) => {
  await abrir(page, '2026-05-31');
  await expect(page.locator('.resumo')).toContainText('2 dias trabalhados durante a licença');
  await expect(dia(page, '7 de maio')).toHaveAttribute('aria-label', '7 de maio, Trabalho na licença, com nota');
  await expect(dia(page, '6 de maio')).toHaveAttribute('aria-label', '6 de maio, Licença');
  await abrir(page, '2026-11-27');
  await expect(page.locator('.resumo')).not.toContainText('durante a licença');
});

test('o dia mostra as notas e "Nova nota"', async ({ page }) => {
  await abrir(page, '2026-03-31');
  await dia(page, '20 de março').click();
  const folha = folhaDoDia(page);
  await expect(folha.getByRole('button', { name: 'Falta', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(folha).toContainText('Dia de falta combinado com antecedência');
  await expect(folha.getByRole('button', { name: 'Nova nota' })).toBeVisible();
});

test('setas mudam de mês; no computador também as teclas ← →', async ({ page }, info) => {
  await abrir(page);
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Outubro 2026' })).toBeVisible();
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-10');
  await page.getByRole('button', { name: 'Mês seguinte' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  if (ehIphone(info)) return;
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { level: 1, name: 'Dezembro 2026' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { level: 1, name: 'Outubro 2026' })).toBeVisible();
  // Com a folha aberta as setas não mudam de mês.
  await dia(page, '5 de outubro').click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { level: 1, name: 'Outubro 2026' })).toBeVisible();
});

test('o foco volta ao dia ao fechar com Esc e ao botão do recibo depois de guardar', async ({ page }) => {
  await abrir(page);
  await dia(page, '24 de novembro').click();
  const folha = folhaDoDia(page);
  await folha.getByRole('button', { name: 'Férias', exact: true }).click();
  await expect(dia(page, '24 de novembro')).toHaveAttribute('aria-label', '24 de novembro, Férias');
  await page.keyboard.press('Escape');
  await expect(dia(page, '24 de novembro')).toBeFocused();

  await page.getByRole('button', { name: 'Registar recibo' }).click();
  const recibo = page.getByRole('dialog', { name: 'Recibo de novembro' });
  await recibo.getByLabel('Dias pagos').fill('20');
  await recibo.getByRole('button', { name: 'Guardar' }).click();
  await expect(recibo).toHaveCount(0);
  await expect(numero(page, 'pagos no recibo')).toHaveText('20');
  await expect(page.getByRole('button', { name: 'Alterar recibo' })).toBeFocused();
});

test('valor do recibo diferente dos dias pagos fica numa frase à parte', async ({ page }) => {
  await abrir(page, '2026-03-31');
  await page.getByRole('button', { name: 'Alterar recibo' }).click();
  const folha = page.getByRole('dialog', { name: 'Recibo de março' });
  await folha.getByLabel('Valor (opcional)').fill('130,00');
  await folha.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.locator('.resumo .diferenca')).toHaveText(
    'Pago a mais: 4 dias (24,00 €). Pode vir a ser descontado. O valor no recibo (130,00 €) tem 2,00 € a menos do que 22 dias × 6,00 €.',
  );
});

test('"Aplicar até…" só grava os dias que mudam e não mexe antes do início', async ({ page }) => {
  await abrir(page, '2026-03-31');
  const marcacoes = () => page.evaluate(async () => Object.fromEntries((await (await import('/src/app.js')).estado.ctx()).marcacoes));
  await dia(page, '16 de março').click();
  const folha = folhaDoDia(page);
  await folha.getByLabel('Até', { exact: true }).fill('2026-03-20');
  await folha.getByRole('button', { name: 'Aplicar' }).click();
  await expect(folha.getByRole('status')).toHaveText('1 dia alterado para Trabalho.');
  await expect(dia(page, '20 de março')).toHaveAttribute('aria-label', '20 de março, Trabalho, com nota');
  const m = await marcacoes();
  expect(m['2026-03-20']).toBe('trabalho');
  for (const d of ['2026-03-16', '2026-03-17', '2026-03-18', '2026-03-19']) expect(m[d]).toBeUndefined();

  // Antes da data de início (2/3) nada se marca.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-02');
  await dia(page, '26 de fevereiro').click();
  await folha.getByRole('button', { name: 'Férias', exact: true }).click();
  await folha.getByLabel('Até', { exact: true }).fill('2026-03-04');
  await folha.getByRole('button', { name: 'Aplicar' }).click();
  await expect(folha.getByRole('status')).toHaveText('3 dias alterados para Férias.');
  const m2 = await marcacoes();
  expect(m2['2026-02-27']).toBeUndefined();
  expect([m2['2026-03-02'], m2['2026-03-03'], m2['2026-03-04']]).toEqual(['ferias', 'ferias', 'ferias']);
});

test('se gravar falhar, o tipo volta atrás e fica um aviso', async ({ page }) => {
  await abrir(page);
  await dia(page, '24 de novembro').click();
  const folha = folhaDoDia(page);
  await expect(folha.getByRole('button', { name: 'Trabalho', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    estado.sync.aplicar = () => Promise.reject(new Error('falha de teste'));
  });
  await folha.getByRole('button', { name: 'Falta', exact: true }).click();
  await expect(folha.getByRole('alert')).toHaveText('Não foi possível guardar neste aparelho. Tente outra vez.');
  await expect(folha.getByRole('button', { name: 'Trabalho', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(folha.getByRole('button', { name: 'Falta', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(dia(page, '24 de novembro')).toHaveAttribute('aria-label', '24 de novembro, Trabalho');
});

test('← → com foco num dia: o mesmo dia fica com o foco no mês novo', async ({ page }, info) => {
  test.skip(ehIphone(info), 'teclado só no computador');
  await abrir(page);
  await dia(page, '30 de novembro').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-12');
  await expect(dia(page, '30 de dezembro')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-10');
  await expect(dia(page, '30 de outubro')).toBeFocused();
});

test('recibo: só fotografia ou PDF; fotografia passa a JPEG reduzido', async ({ page }) => {
  await abrir(page);
  await page.getByRole('button', { name: 'Registar recibo' }).click();
  const folha = page.getByRole('dialog', { name: 'Recibo de novembro' });
  const anexo = folha.getByLabel('Anexo (opcional)');
  expect(await anexo.getAttribute('accept')).toBe('image/jpeg,image/png,image/heic,image/heif,image/webp,application/pdf');
  await folha.getByLabel('Dias pagos').fill('21');
  await anexo.setInputFiles({ name: 'pagina.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
  await folha.getByRole('button', { name: 'Guardar' }).click();
  await expect(folha.getByRole('alert')).toContainText('Este tipo de ficheiro não é aceite');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await anexo.setInputFiles({ name: 'recibo.png', mimeType: 'image/png', buffer: png });
  await folha.getByRole('button', { name: 'Guardar' }).click();
  await expect(folha).toHaveCount(0);
  const anexos = await page.evaluate(async () => (await (await import('/src/app.js')).estado.local.ler('anexos')).filter((a) => a.recibo_mes === 11));
  expect(anexos).toHaveLength(1);
  expect(anexos[0]).toMatchObject({ nome: 'recibo.jpg', tipo_mime: 'image/jpeg' });
  expect(anexos[0].caminho).toMatch(/\.jpg$/);
});

test('telemóvel: o tipo de cada dia vai também numa letra (não só pela cor); a legenda repete-a', async ({ page }, info) => {
  await abrir(page, '2026-03-31');
  const marca = (inicio) => dia(page, inicio).locator('.marca');
  if (ehIphone(info)) {
    await expect(marca('10 de março')).toHaveText('F');
    await expect(marca('20 de março')).toHaveText('Fa');
    await expect(marca('2 de março')).toHaveCount(0); // trabalho: sem letra
    await expect(marca('7 de março')).toHaveCount(0); // fim de semana: a coluna diz Sáb
    const legenda = page.locator('.mes .legenda');
    for (const [letra, nome] of [['F', 'Férias'], ['L', 'Licença'], ['TL', 'Trabalho na licença'], ['Fer', 'Feriado'], ['Fa', 'Falta']]) {
      await expect(legenda.locator('li').filter({ hasText: nome }).first().locator('i')).toHaveText(letra);
    }
    // A letra fica dentro do dia e não tapa o número.
    const caixa = await dia(page, '10 de março').boundingBox();
    const m = await marca('10 de março').boundingBox();
    const n = await dia(page, '10 de março').locator('.n').boundingBox();
    expect(m.y + m.height).toBeLessThanOrEqual(caixa.y + caixa.height);
    expect(n.y + n.height).toBeLessThanOrEqual(m.y + 1);
  } else {
    await expect(marca('10 de março')).toBeHidden();
    await expect(dia(page, '10 de março').locator('.rotulo')).toHaveText('Férias');
  }
  // Os nomes para leitores de ecrã ficam iguais.
  await expect(dia(page, '10 de março')).toHaveAttribute('aria-label', '10 de março, Férias');
});

test('o dia com foco não se confunde com hoje', async ({ page }) => {
  await abrir(page);
  const hoje = dia(page, '27 de novembro');
  const outro = dia(page, '18 de novembro');
  await outro.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(outro).toBeFocused();
  const estilo = (l) => l.evaluate((e) => ({ outline: getComputedStyle(e).outlineStyle, sombra: getComputedStyle(e).boxShadow }));
  const f = await estilo(outro);
  const h = await estilo(hoje);
  expect(f.outline).toBe('solid');
  expect(h.outline).toBe('none');
  expect(f.sombra).toContain('6px'); // halo por fora
  expect(h.sombra).toMatch(/0px 0px 0px 2px inset/);
});

test('mês com muitas notas: mostra as 8 mais recentes, texto cortado e "Ver as N notas"', async ({ page }) => {
  await abrir(page);
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    const ops = [];
    for (let i = 1; i <= 12; i++) {
      const id = crypto.randomUUID();
      ops.push({ tabela: 'notas', tipo: 'insert', linha: { id } });
      ops.push({ tabela: 'nota_versoes', tipo: 'insert', linha: { id: crypto.randomUUID(), nota_id: id, data: `2026-11-${String(i).padStart(2, '0')}`, tipo: 'outro', hora_entrada: null, hora_saida: null, pessoa: null, texto: `Nota ${i}\nlinha 2\nlinha 3\nlinha 4\n${'palavra '.repeat(200)}`, arquivada: false, anexos_ocultos: [] } });
    }
    await estado.sync.aplicarVarias(ops);
  });
  const notas = page.locator('.notas-mes .nota');
  await expect(notas).toHaveCount(8);
  const total = await page.evaluate(async () => (await import('/src/ui/util.js')).lerNotas({ mes: '2026-11' }).then((l) => l.length));
  // Cada cartão fica curto: no máximo 3 linhas de texto.
  const alturaTexto = await notas.first().locator('.nota-texto').evaluate((e) => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight || '20'));
  expect(alturaTexto).toBeLessThanOrEqual(3.2);
  const ver = page.getByRole('button', { name: `Ver as ${total} notas de novembro` });
  await expect(ver).toBeVisible();
  await ver.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notas' })).toBeVisible();
  await expect(page.getByLabel('Mês', { exact: true })).toHaveValue('2026-11');
  await expect(page.locator('.notas-ecra .contagem')).toHaveText(`${total} notas`);
});

test('recibo: valor acima de 1 000 000,00 € é recusado com uma mensagem clara', async ({ page }) => {
  await abrir(page);
  await page.getByRole('button', { name: 'Registar recibo' }).click();
  const folha = page.getByRole('dialog', { name: 'Recibo de novembro de 2026' });
  await folha.getByLabel('Dias pagos').fill('21');
  await folha.getByLabel('Valor (opcional)').fill('999 999 999,99');
  await folha.getByRole('button', { name: 'Guardar' }).click();
  await expect(folha.getByRole('alert')).toHaveText(/^Escreva um valor até 1\s000\s000,00\s€\.$/);
  await expect(folha.getByLabel('Valor (opcional)')).toBeFocused();
  expect(await page.evaluate(async () => (await import('/src/app.js')).estado.sync.pendentes())).toBe(0);
  // Sair sem guardar pergunta (há alterações); descartar fecha.
  await page.keyboard.press('Escape');
  await folha.getByRole('button', { name: 'Descartar' }).click();
  await expect(folha).toHaveCount(0);
});

test('computador: com o painel do dia aberto, um clique noutro dia abre esse dia', async ({ page }, info) => {
  test.skip(ehIphone(info), 'no telemóvel a folha tapa a grelha');
  await abrir(page);
  await dia(page, '24 de novembro').click();
  await expect(page.getByRole('dialog', { name: 'Terça, 24 de novembro' })).toBeVisible();
  const caixa = await dia(page, '12 de novembro').boundingBox();
  await page.mouse.click(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
  await expect(page.getByRole('dialog', { name: 'Quinta, 12 de novembro' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
});

test('"Saltar para o conteúdo" leva o foco ao título', async ({ page }) => {
  await abrir(page);
  await page.keyboard.press('Tab');
  const saltar = page.getByRole('link', { name: 'Saltar para o conteúdo' });
  await expect(saltar).toBeFocused();
  await expect(saltar).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeFocused();
});

test('a 320 px a grelha fica dentro da margem de 16 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page);
  const direita = await page.locator('.grelha .dia').evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().right)));
  expect(direita).toBeLessThanOrEqual(304.5);
  expect((await dia(page, '2 de novembro').boundingBox()).height).toBeGreaterThanOrEqual(44);
});

test('ano sem concelho: linha discreta no resumo que leva ao campo nas Definições', async ({ page }) => {
  await abrir(page);
  await expect(page.locator('.resumo')).not.toContainText('Escolha o seu concelho');
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    const [a] = (await estado.local.ler('anos')).filter((x) => x.ano === 2026);
    await estado.sync.aplicar({ tabela: 'anos', tipo: 'upsert', linha: { ...a, concelho: null } });
  });
  const linha = page.locator('.resumo .sem-concelho');
  await expect(linha).toHaveText('Escolha o seu concelho nas Definições para contar o feriado municipal.');
  // Sem concelho, o 24 de junho é um dia de trabalho.
  await page.locator('.mes [data-passo="-1"]').click();
  for (let i = 0; i < 4; i++) await page.locator('.mes [data-passo="-1"]').click();
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-06');
  await expect(dia(page, '24 de junho')).toHaveAttribute('aria-label', '24 de junho, Trabalho');
  await linha.getByRole('link', { name: 'Definições' }).click();
  const campo = page.getByLabel('Concelho (feriado municipal)');
  await expect(campo).toBeFocused();
  await expect(campo).toHaveValue('');
  await expect(page.getByRole('heading', { name: 'Ano de 2026' })).toBeVisible();
});

test('ano futuro sem definições: a folha do dia e "Aplicar até…" seguem a grelha (Carnaval do ano anterior)', async ({ page }) => {
  await abrir(page);
  // 2026 com o Carnaval desligado: 2027 (ainda sem linha) herda-o na proposta.
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    const [a] = (await estado.local.ler('anos')).filter((x) => x.ano === 2026);
    await estado.sync.aplicar({ tabela: 'anos', tipo: 'upsert', linha: { ...a, carnaval: false } });
    (await import('/src/app.js')).irPara('mes', { ano: 2027, mes: 2 });
  });
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2027-02');
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
  // Terça de Carnaval de 2027: 9 de fevereiro.
  await expect(dia(page, '9 de fevereiro')).toHaveAttribute('aria-label', '9 de fevereiro, Trabalho');
  await dia(page, '9 de fevereiro').click();
  const folha = folhaDoDia(page);
  await expect(folha.getByRole('button', { name: 'Trabalho', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // "Aplicar até…" a partir de 8/2 conta a terça como dia útil: 9, 10, 11 e 12 mudam (o 8 já mudou ao tocar).
  await page.keyboard.press('Escape');
  await expect(folha).toHaveCount(0);
  await dia(page, '8 de fevereiro').click();
  await folha.getByRole('button', { name: 'Férias', exact: true }).click();
  await folha.getByLabel('Até', { exact: true }).fill('2027-02-12');
  await folha.getByRole('button', { name: 'Aplicar' }).click();
  await expect(folha.getByRole('status')).toHaveText('4 dias alterados para Férias.');
  await expect(dia(page, '9 de fevereiro')).toHaveAttribute('aria-label', '9 de fevereiro, Férias');
});
