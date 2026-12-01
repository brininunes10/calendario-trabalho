import { test, expect } from '@playwright/test';
import { semRede } from './apoio.js';

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

async function abrir(page) {
  await page.goto('/?demo&hoje=2026-11-27');
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
}
const dia = (page, inicio) => page.locator(`.grelha button.dia[aria-label^="${inicio},"]`);
const numero = (page, rotulo) => page.locator('.resumo .numero').filter({ hasText: rotulo }).locator('b');

test('meio dia de férias: aparece só em Férias e Falta, conta o subsídio e meio dia de férias', async ({ page }) => {
  await abrir(page);
  await expect(numero(page, 'trabalhados')).toHaveText('21');
  const porGozar = page.locator('.resumo-ano .numero').filter({ hasText: 'férias por gozar' }).locator('b');
  const antes = Number(await porGozar.textContent());

  await dia(page, '24 de novembro').click();
  const folha = page.getByRole('dialog');
  const meio = folha.getByLabel('Só meio dia');
  await expect(meio).toBeHidden(); // dia de trabalho
  await folha.getByRole('button', { name: 'Férias', exact: true }).click();
  await expect(meio).toBeVisible();
  await expect(meio).not.toBeChecked();
  await expect(numero(page, 'trabalhados')).toHaveText('20');

  await meio.check();
  await expect(dia(page, '24 de novembro')).toHaveAttribute('aria-label', '24 de novembro, Meio dia de férias');
  await expect(dia(page, '24 de novembro')).toHaveClass(/\bmeio\b/);
  // O dia conta como trabalhado (com subsídio) e só meio dia de férias.
  await expect(numero(page, 'trabalhados')).toHaveText('21');
  await expect(page.locator('.resumo .subsidio b')).toHaveText('126,00 €');
  await expect(porGozar).toHaveText(String(antes - 0.5).replace('.', ','));
  await expect(folha.locator('.dia-estado')).toHaveText('Meio dia de férias, marcado à mão.');

  // Fica gravado com meio: true.
  const linha = await page.evaluate(async () => (await (await import('/src/app.js')).estado.local.ler('dias')).find((d) => d.data === '2026-11-24'));
  expect(linha).toMatchObject({ tipo: 'ferias', meio: true });

  // Escolher outro tipo tira o meio dia; Licença não tem meio dia.
  await folha.getByRole('button', { name: 'Licença', exact: true }).click();
  await expect(meio).toBeHidden();
  await folha.getByRole('button', { name: 'Falta', exact: true }).click();
  await expect(meio).not.toBeChecked();
  await meio.check();
  await expect(dia(page, '24 de novembro')).toHaveAttribute('aria-label', '24 de novembro, Meio dia de falta');
});

test('"Aplicar até…" com Férias torna um meio dia em dia inteiro', async ({ page }) => {
  await abrir(page);
  await dia(page, '24 de novembro').click();
  let folha = page.getByRole('dialog');
  await folha.getByRole('button', { name: 'Férias', exact: true }).click();
  await folha.getByLabel('Só meio dia').check();
  await expect(dia(page, '24 de novembro')).toHaveAttribute('aria-label', '24 de novembro, Meio dia de férias');
  await page.keyboard.press('Escape');
  await expect(folha).toHaveCount(0);

  await dia(page, '23 de novembro').click();
  folha = page.getByRole('dialog');
  await folha.getByRole('button', { name: 'Férias', exact: true }).click();
  await folha.getByLabel('Até', { exact: true }).fill('2026-11-25');
  await folha.getByRole('button', { name: 'Aplicar' }).click();
  await expect(folha.locator('.aplicar-estado')).toHaveText('2 dias alterados para Férias.');
  await expect(dia(page, '24 de novembro')).toHaveAttribute('aria-label', '24 de novembro, Férias');
});
