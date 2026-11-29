// Gera os PNG do ícone a partir de icones/icone.svg (node scripts/icones.js).
// Os PNG ficam sem cantos arredondados: o iPhone e o Android aplicam a máscara deles.
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const svg = (await readFile(new URL('../icones/icone.svg', import.meta.url), 'utf8')).replace('rx="112"', 'rx="0"');
const executablePath = process.env.PLAYWRIGHT_BROWSERS_PATH ? `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium` : undefined;
const browser = await chromium.launch({ executablePath }).catch(() => chromium.launch());
for (const lado of [180, 192, 512]) {
  const page = await browser.newPage({ viewport: { width: lado, height: lado } });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${lado}px;height:${lado}px}</style>${svg}`);
  await page.screenshot({ path: new URL(`../icones/icone-${lado}.png`, import.meta.url).pathname });
  await page.close();
}
await browser.close();
