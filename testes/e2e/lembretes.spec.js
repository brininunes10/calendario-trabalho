// Definições → Lembretes. O serviço de notificações (PushManager, Notification) e a tabela
// "lembretes" do Supabase são simulados: no Chromium dos testes não há serviço de notificações.
import { test, expect } from '@playwright/test';
import { semRede, comConfig, comSessao } from './apoio.js';

// permissao: 'default' | 'granted' | 'denied'; push: false simula um navegador sem notificações.
async function comNotificacoes(page, { permissao = 'default', push = true } = {}) {
  await page.addInitScript(({ permissao, push }) => {
    if (!push) { delete window.PushManager; return; }
    let estadoPermissao = permissao;
    let sub = null;
    const novaSub = () => ({
      endpoint: 'https://push.exemplo/abc',
      toJSON: () => ({ endpoint: 'https://push.exemplo/abc', keys: { p256dh: 'P256', auth: 'AUTH' } }),
      unsubscribe: async () => { sub = null; globalThis.__cancelada = true; return true; },
    });
    const pushManager = {
      getSubscription: async () => sub,
      subscribe: async (o) => { globalThis.__chaveServidor = o.applicationServerKey?.length; sub = novaSub(); return sub; },
    };
    window.PushManager = window.PushManager ?? function PushManager() {};
    window.Notification = { get permission() { return estadoPermissao; }, requestPermission: async () => { if (estadoPermissao === 'default') estadoPermissao = 'granted'; return estadoPermissao; } };
    const reg = { pushManager };
    Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(reg) });
    navigator.serviceWorker.getRegistration = async () => reg;
  }, { permissao, push });
}

// A tabela "lembretes" do servidor, em memória da página.
async function tabelaFalsa(page) {
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    globalThis.__linhas = new Map();
    globalThis.__testes = 0;
    estado.remoto.lembretes = {
      ler: async (e) => globalThis.__linhas.get(e) ?? null,
      guardar: async (l) => { const antes = globalThis.__linhas.get(l.endpoint) ?? { recibo: true, recibo_dia: 20, transitadas: true, ferias: true }; globalThis.__linhas.set(l.endpoint, { ...antes, ...l }); },
      apagar: async (e) => { globalThis.__linhas.delete(e); },
      testar: async () => { globalThis.__testes++; return { enviadas: 1 }; },
    };
  });
}
const linha = (page) => page.evaluate(() => globalThis.__linhas.get('https://push.exemplo/abc') ?? null);

async function abrirDefinicoes(page) {
  await page.goto('/');
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
  await tabelaFalsa(page);
  await page.locator('a[data-secao="definicoes"]:visible').click();
  return page.getByRole('region', { name: 'Lembretes' });
}

test.beforeEach(async ({ page }) => {
  await semRede(page);
  await comConfig(page);
  await comSessao(page, { email: 'alguem@exemplo.pt' });
});

test('ativar, escolher, testar e desativar os lembretes neste aparelho', async ({ page }) => {
  await comNotificacoes(page);
  const bloco = await abrirDefinicoes(page);
  await expect(bloco).toContainText('Notificações neste aparelho, às 19:00');
  await bloco.getByRole('button', { name: 'Ativar lembretes neste aparelho' }).click();
  await expect(bloco.getByRole('status')).toHaveText('Lembretes ativados neste aparelho.');
  expect(await page.evaluate(() => globalThis.__chaveServidor)).toBe(65); // chave VAPID pública (65 bytes)
  expect(await linha(page)).toMatchObject({ endpoint: 'https://push.exemplo/abc', p256dh: 'P256', auth: 'AUTH', recibo: true, recibo_dia: 20 });

  await expect(bloco.getByLabel('Recibo por registar')).toBeChecked();
  await bloco.getByLabel('Dia do mês para lembrar o recibo').selectOption('15');
  await expect(bloco.getByRole('status')).toHaveText('Guardado.');
  await bloco.getByLabel('Férias a começar (na véspera)').uncheck();
  await expect.poll(() => linha(page)).toMatchObject({ recibo_dia: 15, ferias: false, transitadas: true });
  // Sem o lembrete do recibo, o dia esconde-se.
  await bloco.getByLabel('Recibo por registar').uncheck();
  await expect(bloco.getByLabel('Dia do mês para lembrar o recibo')).toBeHidden();

  await bloco.getByRole('button', { name: 'Enviar um teste' }).click();
  await expect(bloco.getByRole('status')).toHaveText('Enviado. Deve chegar daqui a uns segundos.');

  await bloco.getByRole('button', { name: 'Desativar neste aparelho' }).click();
  await expect(bloco.getByRole('status')).toHaveText('Lembretes desativados neste aparelho.');
  expect(await linha(page)).toBeNull();
  expect(await page.evaluate(() => globalThis.__cancelada)).toBe(true);
  await expect(bloco.getByRole('button', { name: 'Ativar lembretes neste aparelho' })).toBeVisible();
});

test('sem autorização ou sem notificações no navegador, explica porquê', async ({ page }) => {
  await comNotificacoes(page, { permissao: 'denied' });
  const bloco = await abrirDefinicoes(page);
  await expect(bloco).toContainText('As notificações estão bloqueadas para o Calendário.');
});

test('iPhone sem a app instalada: explica como instalar', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone');
  await comNotificacoes(page, { push: false });
  const bloco = await abrirDefinicoes(page);
  await expect(bloco).toContainText('«Adicionar ao ecrã principal»');
});

test('a demonstração não mostra os lembretes', async ({ page }) => {
  await page.goto('/?demo&hoje=2026-11-27');
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
  await page.locator('a[data-secao="definicoes"]:visible').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Definições' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Lembretes' })).toHaveCount(0);
});
