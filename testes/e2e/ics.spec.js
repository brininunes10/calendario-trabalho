import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { semRede } from './apoio.js';

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

test('Ano: descarregar férias e licenças em .ics', async ({ page }) => {
  await page.goto('/?demo&hoje=2026-11-27');
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
  await page.locator('a[data-secao="ano"]:visible').click();
  await expect(page.locator('.ano-ecra')).toHaveAttribute('data-pronta', 'sim');
  const bloco = page.getByRole('region', { name: 'Levar para o calendário' });
  await expect(bloco).toContainText('As férias e as licenças de 2026');

  const [ficheiro] = await Promise.all([
    page.waitForEvent('download'),
    bloco.getByRole('button', { name: 'Descarregar férias e licenças (.ics)' }).click(),
  ]);
  expect(ficheiro.suggestedFilename()).toBe('Calendario-ferias-e-licencas-2026.ics');
  const ics = await readFile(await ficheiro.path(), 'utf8');
  expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
  const n = (ics.match(/BEGIN:VEVENT/g) ?? []).length;
  expect(n).toBeGreaterThan(0);
  expect(ics).toContain('SUMMARY:Férias');
  expect(ics).toContain('SUMMARY:Licença');
  await expect(bloco.getByRole('status')).toHaveText(`Ficheiro com ${n} eventos. Abra-o para o juntar ao seu calendário.`);
});

test('Ano sem férias nem licenças: diz que não há nada a exportar', async ({ page }) => {
  await page.goto('/?demo&hoje=2026-11-27');
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
  await page.evaluate(async () => (await import('/src/app.js')).irPara('ano', { ano: 2025 }));
  await expect(page.locator('.ano-ecra[data-ano="2025"]')).toHaveAttribute('data-pronta', 'sim');
  await page.getByRole('button', { name: 'Descarregar férias e licenças (.ics)' }).click();
  await expect(page.getByRole('region', { name: 'Levar para o calendário' }).getByRole('status')).toHaveText('Não há férias nem licenças em 2025.');
});
