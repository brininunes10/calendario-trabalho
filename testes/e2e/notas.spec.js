import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { semRede, tamanhosDosCampos } from './apoio.js';

const DEMO = '/?demo&hoje=2026-11-27';
// PNG de 1×1 (transparente), válido para o browser descodificar.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

async function abrirMes(page) {
  await page.goto(DEMO);
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
}

async function irParaNotas(page) {
  await page.locator('a[data-secao="notas"]:visible').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notas' })).toBeVisible();
  await expect(page.locator('.notas-ecra')).toHaveAttribute('data-pronta', 'sim');
}

const editor = (page, nome) => page.getByRole('dialog', { name: nome });
const lista = (page) => page.locator('.notas-ecra .lista');
const cartao = (page, texto) => lista(page).locator('button.nota').filter({ hasText: texto });
const ler = (page, tabela) => page.evaluate(async (t) => (await import('/src/app.js')).estado.local.ler(t), tabela);
const semDeslocamento = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function filtrarMes(page, rotulo) {
  await page.getByLabel('Mês', { exact: true }).selectOption({ label: rotulo });
}

test('nova nota a partir do dia: tipo, hora, pessoa sugerida, texto e anexos', async ({ page }) => {
  await abrirMes(page);
  await page.locator('.grelha button.dia[aria-label^="24 de novembro,"]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nova nota' }).click();
  const nota = editor(page, 'Nova nota');
  await expect(nota).toBeVisible();
  await expect(nota.getByLabel('Dia', { exact: true })).toHaveValue('2026-11-24');
  for (const t of await tamanhosDosCampos(page)) expect(t).toBeGreaterThanOrEqual(16);

  await nota.getByRole('radio', { name: 'Consulta' }).check();
  await nota.getByLabel('Hora de saída').fill('15:30');
  const pessoa = nota.getByLabel('Quem autorizou ou pediu');
  // Sugestões com os nomes já usados.
  const lista = await pessoa.getAttribute('list');
  await expect(page.locator(`datalist#${lista} option[value="Chefia de exemplo"]`)).toHaveCount(1);
  await pessoa.fill('Chefia de exemplo');
  await nota.getByLabel('Texto').fill('Consulta no centro de saúde (exemplo).');
  await nota.getByLabel('Juntar fotografia ou ficheiro').setInputFiles([
    { name: 'declaracao.png', mimeType: 'image/png', buffer: PNG },
    { name: 'atestado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 exemplo') },
  ]);
  // A fotografia passa a JPEG; o PDF fica como está.
  await expect(nota.locator('.anexos-novos')).toContainText('declaracao.jpg');
  await expect(nota.locator('.anexos-novos')).toContainText('atestado.pdf');
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota).toHaveCount(0);

  // Aparece logo na folha do dia.
  const dia = page.getByRole('dialog', { name: 'Terça, 24 de novembro' });
  await expect(dia.locator('.nota')).toContainText('Consulta no centro de saúde');
  await expect(dia.locator('.nota')).toContainText('Saída 15:30');
  await expect(dia.locator('.nota')).toContainText('2 anexos');

  // Registo: nota → versão → anexos ligados ao id dessa versão.
  const [versoes, anexos] = [await ler(page, 'nota_versoes'), await ler(page, 'anexos')];
  const v = versoes.find((x) => x.texto === 'Consulta no centro de saúde (exemplo).');
  expect(v).toMatchObject({ data: '2026-11-24', tipo: 'consulta', hora_entrada: null, hora_saida: '15:30', pessoa: 'Chefia de exemplo', arquivada: false, anexos_ocultos: [] });
  const meus = anexos.filter((a) => a.nota_id === v.nota_id);
  expect(meus.map((a) => a.nome).sort()).toEqual(['atestado.pdf', 'declaracao.jpg']);
  for (const a of meus) {
    expect(a.versao_id).toBe(v.id);
    expect(a.caminho).toMatch(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|pdf)$/);
  }
  expect(meus.find((a) => a.nome === 'declaracao.jpg').tipo_mime).toBe('image/jpeg');

  await page.keyboard.press('Escape');
  await irParaNotas(page);
  const c = cartao(page, 'Consulta no centro de saúde');
  await expect(c).toContainText('criada a ');
  await expect(c).toContainText('Chefia de exemplo');

  // O PDF abre-se noutra janela; a fotografia mostra-se na folha.
  await c.click();
  const aberta = editor(page, 'Nota de 24 de novembro');
  await aberta.getByRole('button', { name: 'atestado.pdf', exact: true }).click();
  const pdf = editor(page, 'atestado.pdf');
  await expect(pdf.getByRole('link', { name: 'Abrir o PDF' })).toHaveAttribute('href', /^blob:/);
  await page.keyboard.press('Escape');
  await aberta.getByRole('button', { name: 'declaracao.jpg', exact: true }).click();
  const foto = editor(page, 'declaracao.jpg');
  await expect(foto.locator('img')).toHaveAttribute('src', /^blob:/);
  await expect(foto.getByRole('link', { name: 'Abrir noutra janela' })).toBeVisible();
});

test('SVG e outros tipos que não são fotografia nem PDF são recusados', async ({ page }) => {
  await abrirMes(page);
  await irParaNotas(page);
  await page.getByRole('button', { name: 'Nova nota' }).click();
  const nota = editor(page, 'Nova nota');
  const campo = nota.getByLabel('Juntar fotografia ou ficheiro');
  await expect(campo).toHaveAttribute('accept', 'image/jpeg,image/png,image/heic,image/heif,image/webp,application/pdf');
  await campo.setInputFiles([
    { name: 'desenho.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>') },
    { name: 'pagina.html', mimeType: 'text/html', buffer: Buffer.from('<script>alert(1)</script>') },
  ]);
  await expect(nota.getByRole('alert')).toContainText('desenho.svg: este tipo de ficheiro não é aceite');
  await expect(nota.getByRole('alert')).toContainText('pagina.html: este tipo de ficheiro não é aceite');
  await expect(nota.locator('.anexos-novos li')).toHaveCount(0);
});

test('"Arquivar" parte da versão guardada; com alterações por guardar pede para decidir', async ({ page }) => {
  await abrirMes(page);
  await irParaNotas(page);
  const original = 'Na próxima semana a entrada é às 8:00 (exemplo).';
  await cartao(page, original).click();
  let nota = editor(page, 'Nota de 18 de novembro');
  await nota.getByLabel('Texto').fill('Texto mudado e não guardado');
  await nota.getByRole('button', { name: 'Arquivar' }).click();
  await expect(nota.getByRole('alert')).toHaveText('Há alterações por guardar. Guarde-as primeiro ou feche a nota sem guardar.');
  await expect(nota).toBeVisible();
  const daNota = async () => (await ler(page, 'nota_versoes')).filter((x) => x.nota_id === '33333333-0000-4000-8000-000000000005');
  expect(await daNota()).toHaveLength(1);

  // Fechar sem guardar (confirma descartar) e arquivar: a versão arquivada tem o texto guardado.
  await page.keyboard.press('Escape');
  await nota.getByRole('button', { name: 'Descartar' }).click();
  await expect(nota).toHaveCount(0);
  await cartao(page, original).click();
  nota = editor(page, 'Nota de 18 de novembro');
  await nota.getByRole('button', { name: 'Arquivar' }).click();
  await expect(nota).toHaveCount(0);
  const vs = await daNota();
  expect(vs).toHaveLength(2);
  expect(vs.every((v) => v.texto === original)).toBe(true);
  expect(vs.filter((v) => v.arquivada)).toHaveLength(1);
});

test('editar cria uma versão nova; o histórico mostra as duas, a antiga intacta', async ({ page }) => {
  await abrirMes(page);
  await irParaNotas(page);
  await cartao(page, 'Saída às 15:30 para uma consulta.').click();
  let nota = editor(page, 'Nota de 5 de novembro');
  await expect(nota).toContainText('criada a ');
  await expect(nota.getByRole('button', { name: /versões/ })).toHaveCount(0);
  await nota.getByLabel('Texto').fill('Saída às 15:30 para uma consulta. Voltei às 17:00.');
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota).toHaveCount(0);

  await cartao(page, 'Voltei às 17:00').click();
  nota = editor(page, 'Nota de 5 de novembro');
  await expect(nota.getByRole('button', { name: '2 versões' })).toBeVisible();
  await nota.getByRole('button', { name: '2 versões' }).click();
  const hist = editor(page, 'Histórico');
  await expect(hist.locator('.versao')).toHaveCount(2);
  await expect(hist.locator('.versao').nth(0)).toContainText('Versão 1');
  await expect(hist.locator('.versao').nth(0)).toContainText('Saída às 15:30 para uma consulta.');
  await expect(hist.locator('.versao').nth(0)).not.toContainText('Voltei');
  await expect(hist.locator('.versao').nth(1)).toContainText('Versão 2');
  await expect(hist.locator('.versao').nth(1)).toContainText('Voltei às 17:00');
  await expect(hist.locator('.versao').nth(1)).toContainText('Texto alterado');

  const versoes = (await ler(page, 'nota_versoes')).filter((x) => x.nota_id === '33333333-0000-4000-8000-000000000004');
  expect(versoes).toHaveLength(2);
  expect(versoes.find((x) => x.versao === 1).texto).toBe('Saída às 15:30 para uma consulta.');

  // Guardar sem mudar nada não cria versões.
  await page.keyboard.press('Escape');
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota).toHaveCount(0);
  expect((await ler(page, 'nota_versoes')).filter((x) => x.nota_id === '33333333-0000-4000-8000-000000000004')).toHaveLength(2);
});

test('mudar o dia de 31/3 para 1/4: sai de março, aparece em abril, o histórico mostra a mudança', async ({ page }) => {
  await abrirMes(page);
  await irParaNotas(page);
  await page.getByRole('button', { name: 'Nova nota' }).click();
  let nota = editor(page, 'Nova nota');
  await nota.getByLabel('Dia', { exact: true }).fill('2026-03-31');
  await nota.getByRole('radio', { name: 'Entrada tardia' }).check();
  await nota.getByLabel('Hora de entrada').fill('10:15');
  await nota.getByLabel('Texto').fill('Entrada mais tarde por causa do comboio (exemplo).');
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota).toHaveCount(0);

  await filtrarMes(page, 'março de 2026');
  await cartao(page, 'comboio').click();
  nota = editor(page, 'Nota de 31 de março');
  await nota.getByLabel('Dia', { exact: true }).fill('2026-04-01');
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota).toHaveCount(0);
  await expect(cartao(page, 'comboio')).toHaveCount(0);
  await filtrarMes(page, 'abril de 2026');
  await expect(cartao(page, 'comboio')).toHaveCount(1);

  await cartao(page, 'comboio').click();
  await editor(page, 'Nota de 1 de abril').getByRole('button', { name: '2 versões' }).click();
  const hist = editor(page, 'Histórico');
  await expect(hist.locator('.versao').nth(1)).toContainText('Dia: 31 de março de 2026 → 1 de abril de 2026');
  await expect(hist.locator('.versao').nth(0)).toContainText('31 de março de 2026');

  // E no mês.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('a[data-secao="mes"]:visible').click();
  await page.getByRole('button', { name: 'Mês anterior' }).click(); // outubro
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-04');
  await expect(page.locator('.notas-mes')).toContainText('comboio');
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-03');
  await expect(page.locator('.notas-mes')).not.toContainText('comboio');
});

test('esconder um anexo e arquivar criam versões; "Mostrar arquivadas" volta a mostrá-la; não há "Apagar"', async ({ page }) => {
  await abrirMes(page);
  await irParaNotas(page);
  await filtrarMes(page, 'junho de 2026');
  await expect(cartao(page, 'Consulta marcada.')).toContainText('1 anexo');
  await cartao(page, 'Consulta marcada.').click();
  let nota = editor(page, 'Nota de 2 de junho');
  await expect(nota.getByRole('button', { name: '2 versões' })).toBeVisible();
  await expect(page.getByRole('button', { name: /apagar/i })).toHaveCount(0);

  // Abrir o anexo (ligação temporária do servidor de exemplo).
  await nota.getByRole('button', { name: 'Declaração de presença.svg', exact: true }).click();
  const ver = editor(page, 'Declaração de presença.svg');
  await expect(ver.locator('img')).toHaveAttribute('src', /^(blob|data):/);
  // SVG: só como imagem, nunca noutra janela (correria código na origem da app).
  await expect(ver.getByRole('link')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await nota.getByRole('button', { name: 'Esconder Declaração de presença.svg' }).click();
  await expect(nota.locator('.anexos-atuais')).toContainText('Fica escondido ao guardar');
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota).toHaveCount(0);
  await expect(cartao(page, 'Consulta marcada.')).not.toContainText('anexo');
  // O ficheiro continua no registo.
  expect((await ler(page, 'anexos')).some((a) => a.nome === 'Declaração de presença.svg')).toBe(true);

  await cartao(page, 'Consulta marcada.').click();
  nota = editor(page, 'Nota de 2 de junho');
  await expect(nota.getByRole('button', { name: '3 versões' })).toBeVisible();
  await expect(nota.locator('.anexos-escondidos')).toContainText('Declaração de presença.svg');
  await nota.getByRole('button', { name: 'Arquivar' }).click();
  await expect(nota).toHaveCount(0);
  await expect(cartao(page, 'Consulta marcada.')).toHaveCount(0);

  await page.getByLabel('Mostrar arquivadas').check();
  await expect(cartao(page, 'Consulta marcada.')).toContainText('arquivada');
  await cartao(page, 'Consulta marcada.').click();
  nota = editor(page, 'Nota de 2 de junho');
  await expect(nota.getByRole('button', { name: '4 versões' })).toBeVisible();
  await expect(nota.getByRole('button', { name: 'Tirar do arquivo' })).toBeVisible();
  await expect(page.getByRole('button', { name: /apagar/i })).toHaveCount(0);
  await nota.getByRole('button', { name: '4 versões' }).click();
  const hist = editor(page, 'Histórico');
  await expect(hist.locator('.versao').nth(2)).toContainText('Anexo escondido: Declaração de presença.svg');
  await expect(hist.locator('.versao').nth(3)).toContainText('Arquivada');

  const versoes = (await ler(page, 'nota_versoes')).filter((x) => x.nota_id === '33333333-0000-4000-8000-000000000003');
  expect(versoes).toHaveLength(4);
});

test('filtros por mês, pessoa, tipo e texto; exportar CSV e PDF', async ({ page }) => {
  await abrirMes(page);
  await irParaNotas(page);
  await expect(page.getByLabel('Mês', { exact: true })).toHaveValue('2026-11');
  await expect(lista(page).locator('.nota')).toHaveCount(4);
  await expect(page.locator('.contagem')).toHaveText('4 notas');

  await filtrarMes(page, 'Todos os meses');
  await expect(lista(page).locator('.nota')).toHaveCount(7);
  await page.getByLabel('Pessoa').selectOption('Chefia de exemplo');
  await expect(lista(page).locator('.nota')).toHaveCount(3);
  await page.getByLabel('Pessoa').selectOption('');
  await page.getByLabel('Tipo', { exact: true }).selectOption({ label: 'Consulta' });
  await expect(lista(page).locator('.nota')).toHaveCount(2);
  await page.getByLabel('Tipo', { exact: true }).selectOption('');
  await page.getByLabel('Procurar').fill('licenca');
  await expect(lista(page).locator('.nota')).toHaveCount(1);
  await expect(lista(page)).toContainText('Pedido para vir trabalhar durante a licença.');
  await page.getByLabel('Procurar').fill('nada disto existe');
  await expect(page.locator('.contagem')).toHaveText('Nenhuma nota com estes filtros.');
  await page.getByLabel('Procurar').fill('');

  // CSV do mês: UTF-8 com BOM.
  await filtrarMes(page, 'novembro de 2026');
  const [descarga] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()]);
  expect(descarga.suggestedFilename()).toBe('Calendario-notas-2026-11.csv');
  const texto = await readFile(await descarga.path(), 'utf8');
  expect(texto.charCodeAt(0)).toBe(0xFEFF);
  expect(texto).toContain('Data;Tipo;Entrada;Saída;Minutos no almoço;Quem;Texto;Versões;Criada em');
  expect(texto.split('\r\n').filter(Boolean)).toHaveLength(5);

  // PDF: vista de impressão e window.print().
  await page.evaluate(() => { globalThis.__impressoes = 0; window.print = () => { globalThis.__impressoes++; }; });
  await page.getByLabel('Pessoa').selectOption('Chefia de exemplo');
  await page.getByLabel('Incluir histórico').check();
  await page.getByLabel('Incluir comparação com o recibo').check();
  await page.getByRole('button', { name: 'Imprimir ou guardar PDF' }).click();
  await expect.poll(() => page.evaluate(() => globalThis.__impressoes)).toBe(1);
  const imp = page.locator('.impressao');
  await expect(imp).toContainText('Período: novembro de 2026');
  await expect(imp).toContainText('Pessoa: Chefia de exemplo');
  await expect(imp).toContainText('O recibo de novembro ainda não foi registado');
  await expect(imp.locator('.imp-nota')).toHaveCount(2);
  await expect(imp).toContainText('Versão 1');
  // No ecrã a vista de impressão não aparece.
  await expect(imp).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(imp).toBeVisible();
  await expect(page.locator('#app')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  // Depois de imprimir, a vista sai do DOM.
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  await expect(imp).toHaveCount(0);

  // Junho tem um anexo: aparece por nome e data.
  await filtrarMes(page, 'junho de 2026');
  await page.getByLabel('Pessoa').selectOption('');
  await page.getByRole('button', { name: 'Imprimir ou guardar PDF' }).click();
  await expect(imp).toContainText('Declaração de presença.svg');
  await expect(imp).toContainText('O recibo de junho ainda não foi registado');
});

test('nota criada sem rede aparece logo e fica por enviar; com rede é enviada', async ({ page, context }) => {
  await abrirMes(page);
  await irParaNotas(page);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Nova nota' }).click();
  const nota = editor(page, 'Nova nota');
  await expect(nota.getByLabel('Dia', { exact: true })).toHaveValue('2026-11-27');
  await nota.getByRole('radio', { name: 'Saída antecipada' }).check();
  await nota.getByLabel('Hora de saída').fill('16:00');
  await nota.getByLabel('Texto').fill('Escrita sem rede (exemplo).');
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota).toHaveCount(0);
  const c = cartao(page, 'Escrita sem rede');
  await expect(c).toContainText('por enviar');
  await expect(page.locator('.sync')).toHaveText('2 alterações por enviar'); // demonstração: sem aviso de pausa

  await context.setOffline(false);
  await expect(page.locator('.sync')).toHaveText('');
  await expect(c).not.toContainText('por enviar');
  const v = (await ler(page, 'nota_versoes')).find((x) => x.texto === 'Escrita sem rede (exemplo).');
  expect(v.versao).toBe(1);
});

test('dados extremos: pessoa com 60 caracteres e texto de 2000 sem deslocamento horizontal', async ({ page }) => {
  await abrirMes(page);
  await irParaNotas(page);
  const pessoa = 'Responsável-de-turno-com-um-nome-muito-comprido-sem-espaços!';
  expect(pessoa.length).toBe(60);
  const texto = `${'Indicação longa com muitas palavras. '.repeat(50)}${'x'.repeat(150)}`.slice(0, 2000);
  await page.getByRole('button', { name: 'Nova nota' }).click();
  let nota = editor(page, 'Nova nota');
  await nota.getByRole('radio', { name: 'Indicação da chefia' }).check();
  await nota.getByLabel('Quem autorizou ou pediu').fill(pessoa);
  await nota.getByLabel('Texto').fill(texto);
  expect(await semDeslocamento(page)).toBe(true);
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota).toHaveCount(0);
  await expect(cartao(page, 'Indicação longa')).toHaveCount(1);
  expect(await semDeslocamento(page)).toBe(true);
  await page.getByLabel('Pessoa').selectOption(pessoa);
  expect(await semDeslocamento(page)).toBe(true);

  await cartao(page, 'Indicação longa').click();
  nota = editor(page, 'Nota de 27 de novembro');
  await nota.getByLabel('Texto').fill(`${texto.slice(0, 1990)} editada`);
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await cartao(page, 'Indicação longa').click();
  await editor(page, 'Nota de 27 de novembro').getByRole('button', { name: '2 versões' }).click();
  const hist = editor(page, 'Histórico');
  await expect(hist.locator('.versao')).toHaveCount(2);
  for (const d of [hist, editor(page, 'Nota de 27 de novembro')]) {
    const corpo = d.locator('.folha-corpo');
    expect(await corpo.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
  expect(await semDeslocamento(page)).toBe(true);
});

test('reduzirImagem no browser: lado maior 2000, proporção mantida, JPEG', async ({ page }) => {
  await abrirMes(page);
  const r = await page.evaluate(async () => {
    const { reduzirImagem } = await import('/src/ui/imagem.js');
    const c = document.createElement('canvas');
    c.width = 3000; c.height = 1500;
    c.getContext('2d').fillRect(0, 0, 10, 10);
    const png = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    const jpeg = await reduzirImagem(png);
    const img = await createImageBitmap(jpeg);
    return { tipo: jpeg.type, w: img.width, h: img.height };
  });
  expect(r).toEqual({ tipo: 'image/jpeg', w: 2000, h: 1000 });
});

test('ficheiro com mais de 10 MB é recusado com mensagem', async ({ page }) => {
  await abrirMes(page);
  await irParaNotas(page);
  await page.getByRole('button', { name: 'Nova nota' }).click();
  const nota = editor(page, 'Nova nota');
  await nota.getByLabel('Juntar fotografia ou ficheiro').setInputFiles({ name: 'grande.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(nota.getByRole('alert')).toContainText('grande.pdf: o ficheiro tem mais de 10 MB. Escolha um mais pequeno.');
  await expect(nota.locator('.anexos-novos li')).toHaveCount(0);
});

test('nota sem tipo não se guarda e diz porquê', async ({ page }) => {
  await abrirMes(page);
  await irParaNotas(page);
  await page.getByRole('button', { name: 'Nova nota' }).click();
  const nota = editor(page, 'Nova nota');
  await nota.getByLabel('Texto').fill('Sem tipo');
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota.getByRole('alert')).toHaveText('Escolha o tipo de nota.');
  await expect(nota).toBeVisible();
});

test('editor com alterações: Esc pergunta antes de descartar; sem alterações fecha logo', async ({ page }) => {
  await abrirMes(page);
  await irParaNotas(page);
  await page.getByRole('button', { name: 'Nova nota' }).click();
  const nota = editor(page, 'Nova nota');
  await expect(nota).toBeVisible();
  // Sem nada escrito, Esc fecha logo.
  await page.keyboard.press('Escape');
  await expect(nota).toHaveCount(0);

  await page.getByRole('button', { name: 'Nova nota' }).click();
  await nota.getByLabel('Texto').fill('Texto importante que não se pode perder.');
  await page.keyboard.press('Escape');
  const pergunta = nota.getByRole('group', { name: 'Descartar as alterações?' });
  await expect(pergunta).toBeVisible();
  await expect(pergunta.getByRole('button', { name: 'Continuar a editar' })).toBeFocused();
  // Continuar a editar: o texto fica.
  await pergunta.getByRole('button', { name: 'Continuar a editar' }).click();
  await expect(pergunta).toBeHidden();
  await expect(nota.getByLabel('Texto')).toHaveValue('Texto importante que não se pode perder.');
  // Esc com a pergunta à vista também continua a editar.
  await page.keyboard.press('Escape');
  await expect(pergunta).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pergunta).toBeHidden();
  await expect(nota).toBeVisible();
  // O botão Fechar também pergunta; Descartar fecha.
  await nota.getByRole('button', { name: 'Fechar' }).click();
  await pergunta.getByRole('button', { name: 'Descartar' }).click();
  await expect(nota).toHaveCount(0);
  expect((await ler(page, 'nota_versoes')).some((v) => v.texto.startsWith('Texto importante'))).toBe(false);
});

test('editor com alterações: tocar fora não fecha sem confirmar', async ({ page }) => {
  await abrirMes(page);
  await page.locator('.notas-mes .nota').first().click();
  const nota = page.getByRole('dialog', { name: /^Nota de/ });
  await expect(nota).toBeVisible();
  await nota.getByLabel('Texto').fill('Mudança por guardar');
  // Toque no fundo, fora da folha (em cima no telemóvel, à esquerda no computador).
  await page.mouse.click(30, 30);
  await expect(nota.getByRole('group', { name: 'Descartar as alterações?' })).toBeVisible();
  await expect(nota.getByLabel('Texto')).toHaveValue('Mudança por guardar');
  await nota.getByRole('button', { name: 'Continuar a editar' }).click();
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota).toHaveCount(0);
  expect((await ler(page, 'nota_versoes')).some((v) => v.texto === 'Mudança por guardar')).toBe(true);
});
