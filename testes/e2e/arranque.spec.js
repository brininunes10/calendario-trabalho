import { test, expect } from '@playwright/test';
import { semRede, comConfig, comSessao, comErroNasLeituras, comServidorPendurado, comRenovacao, expirarSessao, semConfigPadrao, configB64, CONFIG, tamanhosDosCampos } from './apoio.js';

const DEMO = '/?demo&hoje=2026-11-27';
const ehIphone = (info) => info.project.name === 'iphone';
const SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const PAUSA = 'Sem rede: sincronização em pausa';

// Espera até os ficheiros da app (e os extra) estarem na cache do service worker.
async function esperarCache(page, extra = []) {
  const urls = ['/', '/src/app.js', '/src/ui/mes.js', '/src/dados/sync.js', '/estilos/app.css', '/estilos/mes.css', ...extra];
  await expect.poll(() => page.evaluate(async (us) => (await Promise.all(us.map((u) => caches.match(u)))).every(Boolean), urls), { timeout: 10000 }).toBe(true);
}

const ler = (page, tabela) => page.evaluate(async (t) => (await import('/src/app.js')).estado.local.ler(t), tabela);
const fila = (page) => page.evaluate(async () => (await import('/src/app.js')).estado.local.fila());
const marcarFerias = (page, data) => page.evaluate(async (d) => {
  const { estado } = await import('/src/app.js');
  await estado.sync.aplicar({ tabela: 'dias', tipo: 'upsert', linha: { data: d, tipo: 'ferias' } });
}, data);

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

test('meta viewport cobre o ecrã e não impede o zoom', async ({ page }) => {
  await page.goto(DEMO);
  const viewport = await page.getAttribute('meta[name="viewport"]', 'content');
  expect(viewport).toContain('viewport-fit=cover');
  expect(viewport).toContain('interactive-widget=resizes-content');
  expect(viewport).not.toMatch(/user-scalable|maximum-scale/);
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', 'manifest.webmanifest');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('sizes', '180x180');
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'Calendário', display: 'standalone', lang: 'pt-PT', theme_color: '#F7F9FC', background_color: '#F7F9FC' });
  for (const i of manifest.icons) expect((await page.request.get(i.src)).ok()).toBe(true);
});

test('sem configuração pede o endereço e a chave do Supabase', async ({ page }) => {
  await semConfigPadrao(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ligar ao Supabase' })).toBeVisible();
  await expect(page.getByLabel('Endereço')).toBeVisible();
  await expect(page.getByLabel('Chave')).toBeVisible();
  for (const t of await tamanhosDosCampos(page)) expect(t).toBeGreaterThanOrEqual(16);

  // Guardar leva ao ecrã de entrada.
  await page.getByLabel('Endereço').fill(CONFIG.url);
  await page.getByLabel('Chave').fill(CONFIG.chave);
  await page.getByRole('button', { name: 'Ligar' }).click();
  await expect(page.getByLabel('E-mail')).toBeVisible();
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ponto-config')))).toEqual(CONFIG);
});

test('endereço simples, sem configuração guardada: abre Entrar com o projeto do config.js', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ligar ao Supabase' })).toHaveCount(0);
  const { CONFIG_PADRAO } = await import('../../config.js');
  expect(CONFIG_PADRAO.chave).toMatch(/^sb_publishable_/);
  expect(await page.evaluate(() => globalThis.__supabaseFalso.clientes)).toEqual([{ url: CONFIG_PADRAO.url, chave: CONFIG_PADRAO.chave }]);
  expect(await page.evaluate(() => localStorage.getItem('ponto-config'))).toBeNull();
});

test('a configuração guardada no aparelho ganha ao config.js', async ({ page }) => {
  await comConfig(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  expect(await page.evaluate(() => globalThis.__supabaseFalso.clientes)).toEqual([CONFIG]);
});

test('a ligação #config= ganha ao config.js', async ({ page }) => {
  await page.goto(`/#config=${configB64()}`);
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  expect(await page.evaluate(() => globalThis.__supabaseFalso.clientes)).toEqual([CONFIG]);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ponto-config')))).toEqual(CONFIG);
});

test('endereço que não é https fica recusado', async ({ page }) => {
  await semConfigPadrao(page);
  await page.goto('/');
  await page.getByLabel('Endereço').fill('exemplo');
  await page.getByLabel('Chave').fill('x');
  await page.getByRole('button', { name: 'Ligar' }).click();
  await expect(page.getByRole('alert')).toContainText('https://');
  expect(await page.evaluate(() => localStorage.getItem('ponto-config'))).toBeNull();
});

test('a ligação de configuração guarda os valores e limpa o fragmento', async ({ page }) => {
  await page.goto(`/#config=${configB64()}`);
  await expect(page.getByLabel('E-mail')).toBeVisible();
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ponto-config')))).toEqual(CONFIG);
  expect(await page.evaluate(() => location.hash)).toBe('');
  expect(page.url()).not.toContain('config');
});

test('ligação de configuração estragada sai da barra de endereço e avisa', async ({ page }) => {
  await semConfigPadrao(page);
  await page.goto('/#config=%E0%A4%A');
  await expect(page.getByRole('alert')).toContainText('não é válida');
  expect(await page.evaluate(() => location.hash)).toBe('');
  expect(await page.evaluate(() => localStorage.getItem('ponto-config'))).toBeNull();
});

test('na demonstração o #config= também sai da barra de endereço', async ({ page }) => {
  await page.goto(`${DEMO}#config=${configB64()}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  expect(await page.evaluate(() => location.hash)).toBe('');
  expect(await page.evaluate(() => localStorage.getItem('ponto-config'))).toBeNull();
});

test('entrar com email e palavra-passe', async ({ page }) => {
  await comConfig(page);
  await page.goto('/');
  const email = page.getByLabel('E-mail');
  const senha = page.getByLabel('Palavra-passe', { exact: true });
  await expect(email).toHaveAttribute('type', 'email');
  await expect(email).toHaveAttribute('autocomplete', 'username');
  await expect(email).toHaveAttribute('autocapitalize', 'none');
  await expect(senha).toHaveAttribute('type', 'password');
  await expect(senha).toHaveAttribute('autocomplete', 'current-password');
  await expect(page.locator('form input[name="email"]')).toHaveCount(1);
  for (const t of await tamanhosDosCampos(page)) expect(t).toBeGreaterThanOrEqual(16);

  // Mostrar e esconder a palavra-passe.
  const olho = page.getByRole('button', { name: 'Mostrar palavra-passe' });
  await expect(olho).toHaveAttribute('aria-pressed', 'false');
  await olho.click();
  await expect(senha).toHaveAttribute('type', 'text');
  // O texto visível não muda (o nome acessível tem de o conter): o estado vai no aria-pressed.
  await expect(olho).toHaveAttribute('aria-pressed', 'true');
  await expect(olho).toHaveText('Mostrar');
  await olho.click();
  await expect(senha).toHaveAttribute('type', 'password');
  await expect(olho).toHaveAttribute('aria-pressed', 'false');
  await expect(olho).toHaveText('Mostrar');

  await email.fill('alguem@exemplo.pt');
  await senha.fill('errada');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('E-mail ou palavra-passe errados.');
  // O foco volta à palavra-passe (o botão esteve desativado durante o pedido).
  await expect(senha).toBeFocused();

  await senha.fill('por-confirmar');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('A conta ainda não está confirmada. Abra a ligação que recebeu por e-mail.');

  await senha.fill('certa');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /\d{4}$/ })).toBeVisible();
  // Depois de entrar, a palavra-passe não fica em nenhum campo da página.
  await expect(page.locator('input[type="password"], input[name="password"]')).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.__supabaseFalso.entrar.at(-1))).toEqual(
    { email: 'alguem@exemplo.pt', password: 'certa' },
  );

  // A sessão fica: ao voltar a abrir, entra logo.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: /\d{4}$/ })).toBeVisible();
});

test('entrar com Enter no campo da palavra-passe', async ({ page }) => {
  await comConfig(page);
  await page.goto('/');
  await page.getByLabel('E-mail').fill('alguem@exemplo.pt');
  await page.getByLabel('Palavra-passe', { exact: true }).fill('certa');
  await page.getByLabel('Palavra-passe', { exact: true }).press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: /\d{4}$/ })).toBeVisible();
});

test('entrar sem rede ou com limite de pedidos mostra a mensagem certa', async ({ page }) => {
  await comConfig(page);
  await page.goto('/');
  await page.getByLabel('E-mail').fill('alguem@exemplo.pt');
  await page.getByLabel('Palavra-passe', { exact: true }).fill('sem-rede');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('Sem ligação. Tente outra vez quando tiver rede.');
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeEnabled();
  await page.getByLabel('Palavra-passe', { exact: true }).fill('muitas');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('Espere um minuto');
});

test('entrar com campos vazios pede os dois', async ({ page }) => {
  await comConfig(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('e-mail');
  await page.getByLabel('E-mail').fill('alguem@exemplo.pt');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('palavra-passe');
});

test('demonstração abre em novembro de 2026 com a navegação certa', async ({ page }, info) => {
  await page.goto(DEMO);
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  const barra = page.locator('nav.separadores');
  const lateral = page.locator('nav.lateral');
  if (ehIphone(info)) {
    await expect(barra).toBeVisible();
    await expect(lateral).toBeHidden();
    const caixa = await barra.boundingBox();
    expect(caixa.y + caixa.height).toBeGreaterThan(page.viewportSize().height - 60);
  } else {
    await expect(lateral).toBeVisible();
    await expect(barra).toBeHidden();
    await expect(lateral.getByText('Calendário')).toBeVisible();
  }
  // Fica claro que são dados de exemplo, no telemóvel e no computador.
  await expect(page.getByText('Dados de exemplo').filter({ visible: true })).toHaveCount(1);
  const nav = ehIphone(info) ? barra : lateral;
  await expect(nav.getByRole('link', { name: 'Mês' })).toHaveAttribute('aria-current', 'page');

  await nav.getByRole('link', { name: 'Ano' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '2026' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Ano' })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Notas' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notas' })).toBeVisible();
  await nav.getByRole('link', { name: 'Definições' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Definições' })).toBeVisible();
  await nav.getByRole('link', { name: 'Mês' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();

  // Mês anterior e seguinte, com passagem de ano.
  await page.getByRole('button', { name: 'Mês seguinte' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dezembro 2026' })).toBeVisible();
  await page.getByRole('button', { name: 'Mês seguinte' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Janeiro 2027' })).toBeVisible();
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
});

test('estado e irPara ficam disponíveis para os ecrãs', async ({ page }) => {
  await page.goto(DEMO);
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  const r = await page.evaluate(async () => {
    const app = await import('/src/app.js');
    await app.estado.sincronizar(); // a primeira leitura do servidor de demonstração
    const ctx = await app.estado.ctx();
    app.irPara('mes', { ano: 2026, mes: 3 });
    return { hoje: app.estado.hoje(), ano: ctx.anos.get(2026)?.ano, ferias: ctx.marcacoes.get('2026-03-10') };
  });
  expect(r).toEqual({ hoje: '2026-11-27', ano: 2026, ferias: 'ferias' });
  await expect(page.getByRole('heading', { level: 1, name: 'Março 2026' })).toBeVisible();
  // A demonstração usa uma base própria no aparelho.
  const bases = await page.evaluate(async () => (await indexedDB.databases()).map((b) => b.name));
  expect(bases).toContain('ponto-demo');
  expect(bases).not.toContain('ponto');
});

test('indicador discreto de alterações por enviar e de erro', async ({ page }) => {
  await page.goto(DEMO);
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  const estadoSync = page.getByRole('status');
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    await estado.sincronizar(); // acaba a sincronização do arranque
    await estado.sync.aplicar({ tabela: 'dias', tipo: 'upsert', linha: { data: '2026-11-23', tipo: 'ferias' } });
  });
  await expect(estadoSync).toHaveText('1 alteração por enviar');
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    await estado.sync.aplicar({ tabela: 'dias', tipo: 'upsert', linha: { data: '2026-11-24', tipo: 'ferias' } });
  });
  await expect(estadoSync).toHaveText('2 alterações por enviar');
  await page.evaluate(async () => (await import('/src/app.js')).estado.sincronizar());
  await expect(estadoSync).toHaveText('');

  // Uma alteração que o servidor recusa fica à vista, com o detalhe.
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    await estado.sync.aplicar({
      tabela: 'nota_versoes', tipo: 'insert',
      linha: { id: crypto.randomUUID(), nota_id: 'nao-existe', data: '2026-11-27', tipo: 'outro', texto: '' },
    });
    await estado.sincronizar();
  });
  await expect(estadoSync).toContainText('Há uma alteração que não foi enviada');
  await page.getByText('Há uma alteração que não foi enviada').click();
  await expect(page.getByText('Esta alteração depende de um registo que o servidor não tem.')).toBeVisible();
  await expect(page.getByText('Detalhe técnico: nota inexistente')).toBeVisible();

  // Há saída: tentar outra vez, ou descartar só essa alteração (com confirmação).
  await expect(page.getByRole('button', { name: 'Tentar outra vez' })).toBeVisible();
  await page.getByRole('button', { name: 'Descartar esta alteração' }).click();
  await expect(page.getByText('Descartar a versão da nota de 27 de novembro de 2026? A alteração perde-se e fica o que está no servidor.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Descartar esta alteração' })).toBeFocused();
  await page.getByRole('button', { name: 'Descartar esta alteração' }).click();
  await page.getByRole('button', { name: 'Sim, descartar' }).click();
  await expect(estadoSync).toHaveText('');
  expect(await page.evaluate(async () => (await import('/src/app.js')).estado.local.fila())).toEqual([]);
});

test('leitura recusada pelo servidor fica à vista, em português', async ({ page }) => {
  await comConfig(page);
  await comSessao(page);
  await comErroNasLeituras(page, { message: 'permission denied for table anos', code: '42501' });
  await page.goto('/');
  const estadoSync = page.getByRole('status');
  await expect(estadoSync).toContainText('Não foi possível atualizar os dados');
  await page.getByText('Não foi possível atualizar os dados').click();
  await expect(page.getByText('O servidor não deu permissão para esta operação.')).toBeVisible();
  await expect(page.getByText('Detalhe técnico: permission denied for table anos')).toBeVisible();
});

test('sessão expirada volta ao ecrã de entrada', async ({ page }) => {
  await comConfig(page);
  await comSessao(page);
  await comErroNasLeituras(page, { message: 'JWT expired', code: 'PGRST301' });
  await page.goto('/');
  await expect(page.getByLabel('E-mail')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).toBeNull();
});

test('sem rede não é erro: só conta as alterações por enviar', async ({ page, context }) => {
  await comConfig(page);
  await comSessao(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await context.setOffline(true);
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    await estado.sincronizar();
    // O supabase-js devolve as falhas de rede como TypeError embrulhado.
    estado.sync.sincronizar = async () => ({ enviadas: 0, falhadas: 1, erro: Object.assign(new Error('TypeError: Failed to fetch'), { causa: new TypeError('Failed to fetch') }) });
    await estado.sync.aplicar({ tabela: 'dias', tipo: 'upsert', linha: { data: '2026-11-23', tipo: 'ferias' } });
    await estado.sincronizar();
  });
  await expect(page.getByRole('status')).toHaveText(`${PAUSA} · 1 alteração por enviar`);
  await context.setOffline(false);
});

test('sessão recusada a meio (renovação revogada): volta a Entrar em vez de "não deu permissão"', async ({ page }) => {
  await comConfig(page);
  await comSessao(page);
  await page.goto('/?hoje=2026-11-27');
  await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
  // O servidor recusa a renovação: o supabase-js apaga a sessão e passa à chave pública (42501).
  await page.evaluate(() => localStorage.setItem('falso-refresh', 'recusa'));
  await expirarSessao(page);
  await page.evaluate(async () => { (await import('/src/app.js')).estado.sincronizar(); });
  await expect(page.getByLabel('E-mail')).toBeVisible();
  // Nada do estado da sincronização fica à vista (o ecrã Entrar só tem a sua zona de avisos, vazia).
  await expect(page.locator('.sync')).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('');
});

test('sessão expirada e renovação recusada pelo servidor ao abrir: pede para entrar', async ({ page }) => {
  await comConfig(page);
  await comSessao(page, { expirada: true });
  await comRenovacao(page, 'recusa');
  await page.goto('/');
  await expect(page.getByLabel('E-mail')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).toBeNull();
});

test('sessão expirada e a renovação falha por rede (navigator.onLine diz que há): abre a app em pausa', async ({ page }) => {
  await comConfig(page);
  await comSessao(page, { expirada: true });
  await comRenovacao(page, 'rede');
  await page.goto('/?hoje=2026-11-27');
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(PAUSA);
  expect(await page.evaluate(async () => (await import('/src/app.js')).estado.idPessoa())).toBe('u');
  expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).not.toBeNull();
});

test('outra conta no mesmo aparelho: a cópia local da anterior é apagada; a mesma conta fica com ela', async ({ page }) => {
  await comConfig(page);
  await comSessao(page);
  await comServidorPendurado(page); // a alteração fica na fila
  await page.goto('/?hoje=2026-11-27');
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  await marcarFerias(page, '2026-11-24');
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('u');

  const entrarComo = async (email, { confirmar = false } = {}) => {
    await page.evaluate(() => localStorage.removeItem('ponto-sessao'));
    await page.reload().catch(() => {}); // a app também recarrega sozinha (sessão perdida)
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Palavra-passe', { exact: true }).fill('certa');
    await page.getByRole('button', { name: 'Entrar' }).click();
    // Com alterações por enviar da conta anterior, só se perdem depois de a pessoa confirmar.
    if (confirmar) await page.getByRole('button', { name: 'Entrar mesmo assim' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  };
  // A mesma conta (sessão perdida): as alterações por enviar continuam, sem perguntar nada.
  await entrarComo('nome@exemplo.pt');
  expect(await fila(page)).toHaveLength(1);
  // Outra conta: nada da anterior fica à vista nem segue para o servidor.
  await entrarComo('outra@exemplo.pt', { confirmar: true });
  expect(await fila(page)).toEqual([]);
  expect(await ler(page, 'dias')).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('v');
});

test('"Mudar a ligação ao Supabase" só aparece quando o servidor não responde como devia', async ({ page, context }) => {
  await comConfig(page);
  await page.goto('/?hoje=2026-11-27');
  const mudar = page.getByRole('button', { name: 'Mudar a ligação ao Supabase' });
  const explica = page.getByText('Não foi possível falar com o servidor desta app. Se a ligação estiver errada, pode mudá-la.');
  const tentar = async (senha) => {
    await page.getByLabel('E-mail').fill('nome@exemplo.pt');
    await page.getByLabel('Palavra-passe', { exact: true }).fill(senha);
    await page.getByRole('button', { name: 'Entrar' }).click();
  };
  await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
  await expect(mudar).toBeHidden();
  await tentar('errada');
  await expect(page.getByRole('alert')).toHaveText('E-mail ou palavra-passe errados.');
  await expect(mudar).toBeHidden();
  await tentar('muitas');
  await expect(page.getByRole('alert')).toContainText('Demasiadas tentativas');
  await expect(mudar).toBeHidden();
  await tentar('sem-rede');
  await expect(page.getByRole('alert')).toContainText('Sem ligação');
  await expect(mudar).toBeHidden();
  await context.setOffline(true);
  await tentar('chave-errada');
  await expect(page.getByRole('alert')).toContainText('Sem ligação');
  await expect(mudar).toBeHidden();
  await context.setOffline(false);
  await tentar('chave-errada');
  await expect(explica).toBeVisible();
  await expect(mudar).toBeVisible();
});

test('"Mudar a ligação ao Supabase" no ecrã Entrar apaga a cópia local', async ({ page }) => {
  await comConfig(page);
  await comSessao(page);
  await comServidorPendurado(page);
  await page.goto('/?hoje=2026-11-27');
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  await marcarFerias(page, '2026-11-24');
  await page.evaluate(() => localStorage.removeItem('ponto-sessao'));
  await page.reload();
  await page.getByLabel('E-mail').fill('nome@exemplo.pt');
  await page.getByLabel('Palavra-passe', { exact: true }).fill('chave-errada');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByRole('button', { name: 'Mudar a ligação ao Supabase' }).click();
  await expect(page.getByRole('heading', { name: 'Ligar ao Supabase' })).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).not.toContain('ponto');
});

test('folha: em baixo no telemóvel, à direita no computador; Esc fecha', async ({ page }, info) => {
  await page.goto(DEMO);
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  await page.evaluate(async () => {
    const { abrirFolha } = await import('/src/ui/folha.js');
    const p = document.createElement('p');
    p.textContent = 'Conteúdo de teste';
    globalThis.__folha = abrirFolha(p, { titulo: 'Sexta, 27 de novembro' });
  });
  const folha = page.getByRole('dialog', { name: 'Sexta, 27 de novembro' });
  await expect(folha).toBeVisible();
  await expect(folha.getByText('Conteúdo de teste')).toBeVisible();
  await page.waitForTimeout(350);
  const caixa = await folha.boundingBox();
  const { width, height } = page.viewportSize();
  if (ehIphone(info)) {
    expect(Math.round(caixa.y + caixa.height)).toBeGreaterThanOrEqual(height - 1);
    expect(caixa.width).toBeGreaterThan(width - 2);
  } else {
    expect(caixa.x).toBeGreaterThan(width / 2);
    expect(caixa.width).toBeLessThan(420);
  }
  await page.keyboard.press('Escape');
  await expect(folha).toHaveCount(0);

  // Fechar pelo botão e devolve o foco a quem a abriu.
  await page.evaluate(async () => {
    const { abrirFolha } = await import('/src/ui/folha.js');
    globalThis.__folha = abrirFolha(document.createElement('div'), { titulo: 'Outra' });
  });
  await page.getByRole('dialog', { name: 'Outra' }).getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('folha fecha ao arrastar para baixo', async ({ page }, info) => {
  test.skip(!ehIphone(info), 'só no telemóvel');
  await page.goto(DEMO);
  await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
  await page.evaluate(async () => {
    const { abrirFolha } = await import('/src/ui/folha.js');
    abrirFolha(document.createElement('div'), { titulo: 'Arrastar' });
  });
  const pega = page.locator('.folha-pega');
  await expect(pega).toBeVisible();
  await page.waitForTimeout(350);
  const c = await pega.boundingBox();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2, c.y + 60, { steps: 4 });
  await page.mouse.move(c.x + c.width / 2, c.y + 200, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test.describe('sem rede depois da primeira visita', () => {
  test.use({ serviceWorkers: 'allow' });
  test('o service worker guarda a app e ela abre offline', async ({ page, context }) => {
    await page.goto(DEMO);
    await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); // a página passa a ser controlada pelo service worker
    await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
    const caches = await page.evaluate(async () => caches.keys());
    expect(caches.some((c) => /^ponto-v\d+/.test(c))).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
    await context.setOffline(false);
  });

  test('a primeira visita já fica guardada: abre sem rede sem ter recarregado com rede', async ({ page, context }) => {
    await page.goto(DEMO);
    await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
    await esperarCache(page);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
    await context.setOffline(false);
  });

  test('sessão expirada sem rede: mostra os dados do aparelho em pausa; com rede renova e envia', async ({ page, context }) => {
    await semRede(context); // os pedidos do service worker (supabase-js da CDN) só passam pelo context
    await comConfig(page);
    await comSessao(page);
    await page.goto('/?hoje=2026-11-27');
    await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
    await esperarCache(page, [SUPABASE_CDN]);

    // Sem rede: marca um dia; uma hora depois (token expirado) volta a abrir a app, ainda sem rede.
    await context.setOffline(true);
    await marcarFerias(page, '2026-11-24');
    await expirarSessao(page);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
    await expect(page.locator('.grelha button.dia[aria-label^="24 de novembro,"]')).toHaveAttribute('aria-label', '24 de novembro, Férias');
    await expect(page.getByRole('status')).toHaveText(`${PAUSA} · 1 alteração por enviar`);
    await expect(page.getByLabel('E-mail')).toHaveCount(0);
    // Os anexos também sabem de quem são (caminho no Storage), sem rede.
    expect(await page.evaluate(async () => (await import('/src/app.js')).estado.idPessoa())).toBe('u');

    // A rede volta: o supabase-js renova a sessão e a fila é enviada.
    await context.setOffline(false);
    await expect(page.getByRole('status')).toHaveText('');
    expect(await fila(page)).toEqual([]);
    const sessao = await page.evaluate(() => JSON.parse(localStorage.getItem('ponto-sessao')));
    expect(sessao.access_token).toBe('falso-renovado');
    expect(sessao.expires_at * 1000).toBeGreaterThan(Date.now());
  });

  test('supabase-js que acaba de carregar depois do service worker pronto fica guardado', async ({ page, context }) => {
    await semRede(context, { atrasoSupabaseMs: 1500 });
    await comConfig(page);
    await comSessao(page);
    await page.goto('/?hoje=2026-11-27');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect(page.locator('.grelha')).toHaveAttribute('data-pronta', 'sim');
    await esperarCache(page, [SUPABASE_CDN]);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ligar ao Supabase' })).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await context.setOffline(false);
  });

  test('na demonstração sem rede não aparece a pausa de sincronização', async ({ page, context }) => {
    await page.goto(DEMO);
    await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
    await esperarCache(page);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeVisible();
    await expect(page.getByText(PAUSA)).toHaveCount(0);
    await context.setOffline(false);
  });
});
