import { test, expect } from '@playwright/test';
import { semRede } from './apoio.js';

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

test('aviso de privacidade: conteúdo, contacto e regresso à app', async ({ page }) => {
  await page.goto('/privacidade.html');
  await expect(page).toHaveTitle('Privacidade · Calendário');
  await expect(page.getByRole('heading', { level: 1, name: 'Privacidade' })).toBeVisible();
  for (const titulo of ['Onde fica', 'O que se guarda', 'Quem vê', 'Para que serve',
    'Por quanto tempo', 'Os seus direitos', 'Neste aparelho', 'Dúvidas sobre os seus dados?']) {
    await expect(page.getByRole('heading', { level: 2, name: titulo })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'suporte@mealheiroapp.pt' }).first())
    .toHaveAttribute('href', 'mailto:suporte@mealheiroapp.pt');
  await expect(page.getByText('Base de dados na Irlanda.')).toBeVisible();
  // O texto completo de cada tema abre e fecha.
  const tudo = page.getByText('Ler tudo sobre quem vê');
  await tudo.click();
  await expect(page.getByText('Esse acesso só é usado', { exact: false })).toBeVisible();
  // Nada sai para o lado no telemóvel.
  const larguras = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(larguras[0]).toBeLessThanOrEqual(larguras[1]);
  await page.getByRole('link', { name: 'Calendário', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('aviso de privacidade: as imagens carregam', async ({ page }) => {
  await page.goto('/privacidade.html');
  await expect(page.locator('img[src="icones/icone.svg"]')).toHaveJSProperty('complete', true);
  const naoCarregadas = await page.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src));
  expect(naoCarregadas).toEqual([]);
});

test('aviso de privacidade: as secções entram ao deslizar e a barra mostra o que já se leu', async ({ page }) => {
  await page.goto('/privacidade.html');
  await expect(page.locator('html')).toHaveClass(/anima/);
  const ultima = page.locator('.revela').last();
  await expect(ultima).not.toHaveClass(/visto/);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(ultima).toHaveClass(/visto/);
  await expect(ultima).toHaveCSS('opacity', '1');
  await expect.poll(() => page.locator('#progresso').evaluate((b) => getComputedStyle(b).transform)).toBe('matrix(1, 0, 0, 1, 0, 0)');
});

test('aviso de privacidade: com "reduzir movimento" tudo aparece logo', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/privacidade.html');
  await expect(page.locator('html')).not.toHaveClass(/anima/);
  for (const sec of await page.locator('.revela').all()) await expect(sec).toHaveClass(/visto/);
  await expect(page.locator('.revela').last()).toHaveCSS('opacity', '1');
});
