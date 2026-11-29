import { existsSync } from 'node:fs';
import { defineConfig, devices, chromium } from '@playwright/test';

// Se o Chromium desta versão do Playwright não estiver instalado, usa o que houver em
// PLAYWRIGHT_BROWSERS_PATH/chromium (ambientes sem acesso à transferência dos browsers).
// Na CI (npx playwright install) o Chromium certo existe e isto não muda nada.
const pasta = process.env.PLAYWRIGHT_BROWSERS_PATH;
const alternativo = pasta ? `${pasta}/chromium` : null;
// LANG: o Chromium formata os campos de data e hora pela língua do sistema, não pelo locale do contexto.
const launchOptions = {
  env: { ...process.env, LANG: 'pt_PT.UTF-8' },
  ...(alternativo && !existsSync(chromium.executablePath()) && existsSync(alternativo) ? { executablePath: alternativo } : {}),
};

export default defineConfig({
  testDir: 'testes/e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    // O service worker apanharia os pedidos antes do page.route; há um teste próprio que o liga.
    serviceWorkers: 'block',
    // Campos de data e hora como em Portugal (as capturas para o PR não mostram o formato americano).
    locale: 'pt-PT',
    timezoneId: 'Europe/Lisbon',
    launchOptions,
  },
  projects: [
    // Só há Chromium instalado: o iPhone 15 é emulado em Chromium (tamanho, toque, escala).
    { name: 'iphone', use: { ...devices['iPhone 15'], browserName: 'chromium' } },
    { name: 'computador', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: 'npm run serve',
    port: 4173,
    reuseExistingServer: true,
  },
});
