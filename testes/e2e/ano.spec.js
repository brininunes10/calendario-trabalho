import { test, expect } from '@playwright/test';
import { semRede } from './apoio.js';

const ehIphone = (info) => info.project.name === 'iphone';

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

async function abrirAno(page, hoje = '2026-11-27') {
  await page.goto(`/?demo&hoje=${hoje}`);
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
  await page.getByRole('link', { name: 'Ano', exact: true }).last().click();
  await expect(page.locator('.ano-ecra')).toHaveAttribute('data-pronta', 'sim');
}

const linha = (page, mes) => page.locator('.ano-tabela tbody tr').filter({ has: page.locator('th', { hasText: mes }) });

test('12 meses em miniatura com as cores dos tipos e um resumo em cada', async ({ page }) => {
  await abrirAno(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('2026');
  await expect(page.locator('.mini')).toHaveCount(12);
  await expect(page.getByRole('button', { name: 'Novembro: 21 dias trabalhados' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Janeiro: 0 dias trabalhados' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Maio: 12 dias trabalhados' })).toBeVisible();
  // Março: 3 dias de férias e 1 falta, com as cores dos tipos.
  const marco = page.locator('.mini[data-mes="2026-03"]');
  await expect(marco.locator('.c.fer')).toHaveCount(3);
  await expect(marco.locator('.c.fa')).toHaveCount(1);
  await expect(page.locator('.mini[data-mes="2026-05"] .c.lic')).toHaveCount(8);
  await expect(page.locator('.mini[data-mes="2026-05"] .c.tl')).toHaveCount(2);
  const cor = await marco.locator('.c.fer').first().evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(cor).toBe('rgb(221, 243, 227)');
  // Cada mini tem alvo de toque razoável.
  expect((await marco.boundingBox()).height).toBeGreaterThanOrEqual(44);
});

test('tocar num mês abre o Mês desse mês', async ({ page }) => {
  await abrirAno(page);
  await page.getByRole('button', { name: 'Março: 18 dias trabalhados' }).click();
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-03');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Março');
});

test('totais do ano com os valores da demonstração', async ({ page }) => {
  await abrirAno(page);
  const r = page.locator('.ano-resumo');
  await expect(r.locator('.numero').filter({ hasText: 'dias trabalhados' }).locator('b')).toHaveText('195');
  await expect(r.locator('.numero').filter({ hasText: 'férias por gozar' }).locator('b')).toHaveText('14');
  await expect(r.locator('.numero').filter({ hasText: 'dias de licença' }).locator('b')).toHaveText('8');
  await expect(r.locator('.subsidio b')).toHaveText('1170,00 €');
  await expect(r).toContainText('Férias gozadas');
  await expect(r.locator('.ferias-linha').filter({ hasText: 'gozadas' })).toContainText('3');
  await expect(r.locator('.ferias-linha').filter({ hasText: 'marcadas' })).toContainText('3');
  await expect(r).toContainText('2 dias trabalhados durante a licença');
  await expect(r).toContainText('pagos à parte: 2 dias (12,00 €)');
  await expect(page.locator('.ano-aviso')).toHaveCount(0);
});

test('tabela mês a mês com valores do calendário de demonstração', async ({ page }) => {
  await abrirAno(page);
  const t = page.getByRole('table');
  await expect(t.locator('caption')).toContainText('2026');
  await expect(t.locator('thead th')).toHaveText(['Mês', 'Trabalhados', 'Dias úteis', 'Pagos', 'Diferença', 'Subsídio']);
  const marco = linha(page, 'Março').locator('td');
  await expect(marco).toHaveText(['18', '22', '22', '+4 dias · pago a mais', '108,00 €']);
  const abril = linha(page, 'Abril').locator('td');
  await expect(abril).toHaveText(['21', '21', '—', '—', '126,00 €']);
  await expect(linha(page, 'Novembro').locator('td').first()).toHaveText('21');
  // Linha de total.
  const total = page.locator('.ano-tabela tfoot tr');
  await expect(total.locator('th')).toHaveText('Total');
  await expect(total.locator('td')).toHaveText(['195', '210', '22', '+4 dias · pago a mais', '1170,00 €']);
  await expect(page.locator('.ano-nota')).toHaveText('"Pagos" e "Diferença" só contam os meses com recibo.');
  // A diferença não usa cor de alarme: mesma cor do texto normal.
  const c1 = await marco.nth(3).evaluate((e) => getComputedStyle(e).color);
  const c2 = await marco.nth(0).evaluate((e) => getComputedStyle(e).color);
  expect(c1).toBe(c2);
});

test('a tabela não alarga a página (sem deslocação horizontal)', async ({ page }, info) => {
  await abrirAno(page);
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra).toBeLessThanOrEqual(0);
  if (ehIphone(info)) {
    // Se a tabela for mais larga que o ecrã, rola dentro do seu contentor, que tem nome.
    const r = page.getByRole('region', { name: /Tabela de 2026/ });
    await expect(r).toBeVisible();
  }
});

test('navegação por anos: setas e teclado', async ({ page }) => {
  await abrirAno(page);
  await page.getByRole('button', { name: 'Ano seguinte' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('2027');
  await expect(page.locator('.ano-ecra')).toHaveAttribute('data-ano', '2027');
  await expect(page.locator('.mini')).toHaveCount(12);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('2026');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('2025');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('2026');
  // Num ano sem configuração não há erro e a tabela fica completa.
  await page.getByRole('button', { name: 'Ano seguinte' }).click();
  await expect(page.locator('.ano-tabela tbody tr')).toHaveCount(12);
});

test('aviso das férias transitadas, antes e depois de 30 de abril', async ({ page }) => {
  await abrirAno(page, '2026-03-31');
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    const [a] = await estado.local.ler('anos');
    await estado.sync.aplicar({ tabela: 'anos', tipo: 'upsert', linha: { ...a, ferias_transitadas: 5 } });
  });
  // 3 gozadas + 3 marcadas cobrem as 5 transitadas: sem aviso. Com 9, faltam 3.
  await expect(page.locator('.ano-aviso')).toHaveCount(0);
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    const [a] = await estado.local.ler('anos');
    await estado.sync.aplicar({ tabela: 'anos', tipo: 'upsert', linha: { ...a, ferias_transitadas: 9 } });
  });
  await expect(page.locator('.ano-aviso')).toHaveText('Tem 3 dias de férias do ano anterior. Use-os até 30 de abril.');
  await abrirAno(page, '2026-06-10');
  await expect(page.locator('.ano-aviso')).toHaveText('Tem 3 dias de férias do ano anterior, mas o prazo de 30 de abril já passou.');
});

test('ano futuro sem definições: Ano, Mês e Definições mostram as mesmas transitadas (sem gravar)', async ({ page }) => {
  await abrirAno(page);
  await page.getByRole('button', { name: 'Ano seguinte' }).click();
  await expect(page.locator('.ano-ecra')).toHaveAttribute('data-ano', '2027');
  const aviso = page.locator('.ano-aviso');
  await expect(aviso).toContainText('de férias do ano anterior');
  const n = Number((await aviso.textContent()).match(/Tem (\d+) dias?/)[1]);
  expect(n).toBeGreaterThan(0);

  // O resumo do ano no Mês (janeiro de 2027) usa os mesmos valores: 22 dias do ano + as transitadas.
  await page.getByRole('button', { name: /^Janeiro:/ }).click();
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2027-01');
  await expect(page.locator('.resumo-ano .numero').filter({ hasText: 'férias por gozar' }).locator('b')).toHaveText(String(22 + n));

  await page.locator('a[data-secao="definicoes"]:visible').click();
  await expect(page.locator('.definicoes')).toHaveAttribute('data-pronta', 'sim');
  const def = page.getByRole('region', { name: /^Ano de / });
  await def.getByRole('button', { name: 'Ano seguinte' }).click();
  await expect(def.getByLabel('Férias transitadas')).toHaveValue(String(n));
  // Nada foi gravado para 2027.
  const anos = await page.evaluate(async () => (await import('/src/app.js')).estado.local.ler('anos'));
  expect(anos.some((a) => a.ano === 2027)).toBe(false);
});

test('setas na tabela deslocam a tabela, não mudam de ano', async ({ page }) => {
  await abrirAno(page);
  await page.locator('.ano-rolar').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2026');
  // Fora da tabela, as setas continuam a mudar de ano.
  await page.getByRole('heading', { level: 1 }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2027');
});
