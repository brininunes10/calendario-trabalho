import { test, expect } from '@playwright/test';
import { semRede } from './apoio.js';

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

async function abrir(page) {
  await page.goto('/?demo&hoje=2026-11-27');
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
}
const irParaDefinicoes = async (page) => {
  await page.locator('a[data-secao="definicoes"]:visible').click();
  await expect(page.locator('.definicoes')).toHaveAttribute('data-pronta', 'sim');
};

test('Mês e resumo do ano mostram o banco de horas das notas (demonstração: 9:00–18:00)', async ({ page }) => {
  await abrir(page);
  // Novembro: horas a mais até 19:30 (+1 h 30), saída às 17:00 (−1 h), consulta às 15:30 (à parte).
  const mes = page.locator('.resumo .banco');
  await expect(mes.locator('span')).toHaveText('Banco de horas do mês');
  await expect(mes.locator('b')).toHaveText('+30 min');
  await expect(page.locator('.resumo .banco-detalhe')).toHaveText('1 h 30 a mais · 1 h em saídas e entradas fora de horas · consultas: 2 h 30, à parte');
  // No ano entra também a consulta de junho (saída às 15:30, a versão atual).
  await expect(page.locator('.resumo-ano .banco b')).toHaveText('+30 min');
  await expect(page.locator('.resumo-ano .banco-detalhe')).toContainText('consultas: 5 h, à parte');
  // Ecrã Ano.
  await page.locator('a[data-secao="ano"]:visible').click();
  await expect(page.locator('.ano-resumo .banco b')).toHaveText('+30 min');
});

test('nova nota "Horas a mais" soma ao saldo do mês', async ({ page }) => {
  await abrir(page);
  await page.locator('.grelha button.dia[aria-label^="16 de novembro,"]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nova nota' }).click();
  const nota = page.getByRole('dialog', { name: 'Nova nota' });
  await nota.getByRole('radio', { name: 'Horas a mais' }).check();
  await nota.getByLabel('Hora de entrada').fill('08:00');
  await nota.getByRole('button', { name: 'Guardar' }).click();
  await expect(nota).toHaveCount(0);
  await expect(page.locator('.resumo .banco b')).toHaveText('+1 h 30');
});

test('Definições: horário normal valida e guarda; sem horário, o Mês convida a escrevê-lo', async ({ page }) => {
  await abrir(page);
  await irParaDefinicoes(page);
  const form = page.locator('.def-ano-form');
  await expect(form.getByLabel('Entrada', { exact: true })).toHaveValue('09:00');
  await expect(form.getByLabel('Saída', { exact: true })).toHaveValue('18:00');

  await form.getByLabel('Saída', { exact: true }).fill('');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form.getByRole('alert')).toHaveText('Escreva a hora de entrada e a de saída, ou deixe as duas vazias.');
  await expect(form.getByLabel('Saída', { exact: true })).toBeFocused();

  await form.getByLabel('Saída', { exact: true }).fill('08:00');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form.getByRole('alert')).toHaveText('A hora de saída tem de ser depois da de entrada.');

  // Sem horário: as notas com horas ficam por contar e o Mês leva às Definições.
  await form.getByLabel('Entrada', { exact: true }).fill('');
  await form.getByLabel('Saída', { exact: true }).fill('');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form.locator('.def-estado')).toHaveText('Guardado.');
  await page.locator('a[data-secao="mes"]:visible').click();
  await expect(page.locator('.resumo .banco')).toHaveCount(0);
  await page.locator('.resumo .ir-horario').click();
  await expect(page.locator('.def-ano-form').getByLabel('Entrada', { exact: true })).toBeFocused();
});

test('PDF das notas: banco de horas por mês, total e o que cada nota conta', async ({ page }) => {
  await abrir(page);
  await page.locator('a[data-secao="notas"]:visible').click();
  await expect(page.locator('.notas-ecra .lista .nota')).toHaveCount(4);
  await page.evaluate(() => { globalThis.__impressoes = 0; window.print = () => { globalThis.__impressoes++; }; });
  // Só as notas da chefia à vista: o banco de horas conta na mesma todas as do mês.
  await page.getByLabel('Pessoa').selectOption('Chefia de exemplo');
  await page.getByLabel('Incluir banco de horas').check();
  await page.getByRole('button', { name: 'Imprimir ou guardar PDF' }).click();
  await expect.poll(() => page.evaluate(() => globalThis.__impressoes)).toBe(1);
  const banco = page.locator('.impressao .imp-banco');
  await expect(banco).toContainText('Horário normal: 2026: 09:00–18:00');
  await expect(banco.locator('tbody tr')).toHaveCount(1);
  await expect(banco.locator('tbody tr')).toContainText('novembro de 2026+30 min1 h 30 a mais · 1 h em saídas e entradas fora de horas · consultas: 2 h 30, à parte');
  await expect(page.locator('.impressao .imp-nota h3').filter({ hasText: 'Saída antecipada' })).toContainText('banco de horas: −1 h');

  // Todos os meses: junho e novembro, com o total.
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  await page.getByLabel('Pessoa').selectOption('');
  await page.getByLabel('Mês', { exact: true }).selectOption({ label: 'Todos os meses' });
  await page.getByRole('button', { name: 'Imprimir ou guardar PDF' }).click();
  await expect.poll(() => page.evaluate(() => globalThis.__impressoes)).toBe(2);
  await expect(banco.locator('tbody tr')).toHaveCount(2);
  await expect(banco.locator('tfoot')).toContainText('Total+30 min');
  await expect(banco.locator('tfoot')).toContainText('consultas: 5 h, à parte');
});
