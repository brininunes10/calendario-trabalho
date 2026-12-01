import { test, expect } from '@playwright/test';
import { semRede, comSessao } from './apoio.js';

const DEMO = '/?demo&hoje=2026-11-27';
const ehIphone = (info) => info.project.name === 'iphone';
const NOME = 'Uma app do Mealheiro (abre mealheiroapp.pt numa janela nova)';
const atribuicao = (page) => page.getByRole('link', { name: NOME });

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

async function verificarLigacao(link) {
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', 'https://mealheiroapp.pt');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener');
  await expect(link).toContainText('Uma app do Mealheiro · mealheiroapp.pt');
  await expect(link.locator('img')).toHaveAttribute('alt', '');
}

// Luminância relativa WCAG 2 da cor de texto contra o fundo opaco atrás (o cartão ou o vidro sobre o fundo).
async function contraste(page, seletor) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const rgba = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
    const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
    // Compõe os fundos de dentro para fora até ficar opaco.
    let fundo = { r: 255, g: 255, b: 255, a: 0 };
    const camadas = [];
    for (let n = el; n; n = n.parentElement) camadas.push(rgba(getComputedStyle(n).backgroundColor));
    const bg = rgba(getComputedStyle(document.body).backgroundColor);
    const base = bg.a ? bg : { r: 247, g: 249, b: 252, a: 1 };
    let c = base;
    for (const l of camadas.reverse()) {
      if (!l.a) continue;
      c = { r: l.r * l.a + c.r * (1 - l.a), g: l.g * l.a + c.g * (1 - l.a), b: l.b * l.a + c.b * (1 - l.a), a: 1 };
    }
    void fundo;
    const t = rgba(getComputedStyle(el).color);
    const [a, b] = [lum(t), lum(c)].sort((x, y) => y - x);
    return (a + .05) / (b + .05);
  }, seletor);
}

for (const esquema of ['light', 'dark']) {
  test(`contraste da atribuição (${esquema}) cumpre 4,5:1`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema });
    await page.goto('/');
    await verificarLigacao(atribuicao(page));
    expect(await contraste(page, '.mealheiro-entrada span')).toBeGreaterThanOrEqual(4.5);
  });
}

test('ecrã de entrada mostra a atribuição', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await verificarLigacao(atribuicao(page));
  await page.getByRole('button', { name: 'Criar conta' }).or(page.getByRole('link', { name: 'Criar conta' })).first().click();
  await verificarLigacao(atribuicao(page));
});

test('ecrã Ligar ao Supabase mostra a atribuição', async ({ page }) => {
  await page.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const CONFIG_PADRAO = { url: '', chave: '' };" }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ligar ao Supabase' })).toBeVisible();
  await verificarLigacao(atribuicao(page));
});

test('barra lateral (computador) mostra a atribuição; no telemóvel Mês não', async ({ page }, info) => {
  await page.goto(DEMO);
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
  if (ehIphone(info)) {
    await expect(atribuicao(page)).toBeHidden();
    await expect(page.locator('.mealheiro:visible')).toHaveCount(0);
  } else {
    await verificarLigacao(atribuicao(page));
    const lateral = await page.locator('.lateral').boundingBox();
    const link = await atribuicao(page).boundingBox();
    expect(link.y + link.height).toBeGreaterThan(lateral.y + lateral.height - 40);
    expect(await contraste(page, '.mealheiro-lateral span')).toBeGreaterThanOrEqual(4.5);
  }
});

test('Definições › Sobre: atribuição, versão e Privacidade; sem comentários quando não há contacto', async ({ page }) => {
  await page.route('**/config.js', (r) => r.fulfill({
    contentType: 'text/javascript',
    body: "export const CONFIG_PADRAO = { url: 'https://exemplo.supabase.co', chave: 'sb_publishable_x', contacto: '' };",
  }));
  await page.goto(DEMO);
  await page.locator('a[data-secao="definicoes"]:visible').click();
  const sobre = page.getByRole('region', { name: 'Sobre' });
  await expect(sobre).toBeVisible();
  await verificarLigacao(sobre.getByRole('link', { name: NOME }));
  await expect(sobre).toContainText('Versão');
  await expect(sobre).toContainText('1.0.0');
  await expect(sobre.getByRole('link', { name: 'Privacidade' })).toHaveAttribute('href', 'privacidade.html');
  await expect(sobre.getByRole('link', { name: 'Comentários e sugestões' })).toHaveCount(0);
  expect(await contraste(page, '.mealheiro-sobre span')).toBeGreaterThanOrEqual(4.5);
});

test('com contacto em config.js aparece Comentários e sugestões', async ({ page }) => {
  await page.route('**/config.js', (r) => r.fulfill({
    contentType: 'text/javascript',
    body: "export const CONFIG_PADRAO = { url: 'https://exemplo.supabase.co', chave: 'sb_publishable_x', contacto: 'ola@exemplo.pt' };",
  }));
  await page.goto(DEMO);
  await page.locator('a[data-secao="definicoes"]:visible').click();
  const ligacao = page.getByRole('region', { name: 'Sobre' }).getByRole('link', { name: 'Comentários e sugestões' });
  await expect(ligacao).toBeVisible();
  await expect(ligacao).toHaveAttribute('href', /^mailto:ola@exemplo\.pt\?subject=/);
});

test('as exportações não levam a atribuição', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const f of ['src/ui/recibo.js', 'estilos/impressao.css']) {
    expect(await readFile(f, 'utf8')).not.toMatch(/mealheiro/i);
  }
});
