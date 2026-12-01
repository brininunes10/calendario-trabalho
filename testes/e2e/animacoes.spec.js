import { test, expect } from '@playwright/test';
import { semRede } from './apoio.js';

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

async function abrir(page) {
  await page.goto('/?demo&hoje=2026-11-27');
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
}
const nomeAnimacao = (loc) => loc.evaluate((el) => getComputedStyle(el).animationName);

test('mudar de mês: a grelha nova entra do lado da seta e a marca sai no fim', async ({ page }) => {
  await abrir(page);
  await page.getByRole('button', { name: 'Mês seguinte' }).click();
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-12');
  await expect(page.locator('.grelha')).not.toHaveAttribute('data-entrada', /.*/);
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  const grelha = page.locator('.grelha[data-mes="2026-11"]');
  await expect(grelha).toBeVisible();
  await expect(grelha).not.toHaveAttribute('data-entrada', /.*/); // a animação terminou
  await expect(grelha).toHaveCSS('opacity', '1');
});

test('mudar de mês: a grelha anima com o nome certo para cada lado', async ({ page }) => {
  await abrir(page);
  // Abranda as animações para as conseguir ler.
  await page.addStyleTag({ content: '.grelha[data-entrada] { animation-duration: 5s !important; }' });
  await page.getByRole('button', { name: 'Mês seguinte' }).click();
  await expect(page.locator('.grelha')).toHaveAttribute('data-entrada', 'seguinte');
  expect(await nomeAnimacao(page.locator('.grelha'))).toBe('mes-seguinte');
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(page.locator('.grelha')).toHaveAttribute('data-entrada', 'anterior');
  expect(await nomeAnimacao(page.locator('.grelha'))).toBe('mes-anterior');
});

test('mudar o tipo de um dia assinala só esse dia', async ({ page }) => {
  await abrir(page);
  await page.locator('.grelha button.dia[aria-label^="24 de novembro,"]').click();
  // Regista os dias que chegam a ter .mudou (a classe dura só a animação).
  await page.evaluate(() => {
    window.__mudados = new Set();
    new MutationObserver(() => document.querySelectorAll('.grelha .dia.mudou').forEach((b) => window.__mudados.add(b.dataset.data)))
      .observe(document.querySelector('.grelha'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Férias', exact: true }).click();
  const dia = page.locator('.grelha button.dia[aria-label^="24 de novembro,"]');
  await expect(dia).toHaveAttribute('aria-label', '24 de novembro, Férias');
  await expect.poll(() => page.evaluate(() => [...window.__mudados])).toEqual(['2026-11-24']);
});

test('com "reduzir movimento" nada anima', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await abrir(page);
  await page.getByRole('button', { name: 'Mês seguinte' }).click();
  await expect(page.locator('.grelha')).toHaveAttribute('data-mes', '2026-12');
  expect(await nomeAnimacao(page.locator('.grelha'))).toBe('none');
});
