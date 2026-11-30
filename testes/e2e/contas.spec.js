// Contas para várias pessoas (spec 7.1): criar conta, recuperar a palavra-passe, ligações de email
// e mudar a palavra-passe nas Definições. O Supabase é o falso de apoio.js.
import { test, expect } from '@playwright/test';
import { semRede, comConfig, comSessao, comServidorPendurado, semConfirmacao, ligacaoEmail, tamanhosDosCampos, configB64, CONFIG } from './apoio.js';

const MES = { level: 1, name: 'Novembro 2026' };
const falso = (page) => page.evaluate(() => globalThis.__supabaseFalso);
const fila = (page) => page.evaluate(async () => (await import('/src/app.js')).estado.local.fila());
const ler = (page, tabela) => page.evaluate(async (t) => (await import('/src/app.js')).estado.local.ler(t), tabela);
const marcarFerias = (page, data) => page.evaluate(async (d) => {
  const { estado } = await import('/src/app.js');
  await estado.sync.aplicar({ tabela: 'dias', tipo: 'upsert', linha: { data: d, tipo: 'ferias' } });
}, data);
const senha = (page) => page.getByLabel('Palavra-passe', { exact: true });
const confirmar = (page) => page.getByLabel('Confirmar a palavra-passe');

test.beforeEach(async ({ page }) => {
  await semRede(page);
});

async function abrirCriarConta(page, caminho = '/?hoje=2026-11-27') {
  await comConfig(page);
  await page.goto(caminho);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Criar conta' })).toBeVisible();
}

async function criarConta(page, email, pass = 'uma-senha-boa', conf = pass) {
  await page.getByLabel('E-mail').fill(email);
  await senha(page).fill(pass);
  await confirmar(page).fill(conf);
  await page.getByRole('button', { name: 'Criar conta' }).click();
}

test('três modos no ecrã de entrada, cada um com o seu formulário, e com o teclado', async ({ page }) => {
  await comConfig(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
  await expect(page.locator('form')).toHaveCount(1);
  await page.getByLabel('E-mail').fill('alguem@exemplo.pt');

  // Criar conta, só com o teclado.
  await page.getByRole('button', { name: 'Criar conta' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Criar conta' })).toBeVisible();
  await expect(page.locator('form')).toHaveCount(1);
  // O e-mail escrito passa de um modo para o outro.
  await expect(page.getByLabel('E-mail')).toHaveValue('alguem@exemplo.pt');
  await expect(page.getByLabel('E-mail')).toHaveAttribute('autocomplete', 'username');
  await expect(senha(page)).toHaveAttribute('autocomplete', 'new-password');
  await expect(confirmar(page)).toHaveAttribute('autocomplete', 'new-password');
  await expect(senha(page)).toHaveAttribute('minlength', '8');
  await expect(page.getByText('Os seus dados ficam no projeto de quem gere esta app, que os pode ver. Para apagar a conta, peça a essa pessoa.')).toBeVisible();
  for (const t of await tamanhosDosCampos(page)) expect(t).toBeGreaterThanOrEqual(16);
  // Mostrar mostra as duas.
  await page.getByRole('button', { name: 'Mostrar palavra-passe' }).click();
  await expect(senha(page)).toHaveAttribute('type', 'text');
  await expect(confirmar(page)).toHaveAttribute('type', 'text');

  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
  await expect(senha(page)).toHaveAttribute('autocomplete', 'current-password');

  await page.getByRole('button', { name: 'Esqueci-me da palavra-passe' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Recuperar a palavra-passe' })).toBeVisible();
  await expect(page.locator('form')).toHaveCount(1);
  await expect(page.getByLabel('E-mail')).toHaveValue('alguem@exemplo.pt');
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Voltar a Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
});

test('criar conta: valida o e-mail, o tamanho e a confirmação antes de pedir', async ({ page }) => {
  await abrirCriarConta(page);
  await criarConta(page, 'sem-arroba');
  await expect(page.getByRole('alert')).toHaveText('Escreva um e-mail completo, como nome@exemplo.pt.');
  await criarConta(page, 'nova@exemplo.pt', 'curta12');
  await expect(page.getByRole('alert')).toHaveText('A palavra-passe tem de ter pelo menos 8 caracteres.');
  await expect(senha(page)).toBeFocused();
  await criarConta(page, 'nova@exemplo.pt', 'uma-senha-boa', 'outra-senha-boa');
  await expect(page.getByRole('alert')).toHaveText('As duas palavras-passe não são iguais.');
  await expect(confirmar(page)).toBeFocused();
  expect((await falso(page)).registos).toEqual([]);
});

test('criar conta com confirmação por e-mail: avisa para abrir a ligação', async ({ page }) => {
  await abrirCriarConta(page, '/?hoje=2026-11-27#qualquer');
  await criarConta(page, 'nova@exemplo.pt');
  await expect(page.getByRole('heading', { level: 1, name: 'Veja o seu e-mail' })).toBeVisible();
  await expect(page.getByText('Enviámos um e-mail para nova@exemplo.pt. Abra a ligação para confirmar a conta e depois entre aqui.')).toBeVisible();
  const [pedido] = (await falso(page)).registos;
  // A ligação do e-mail volta à app: endereço base, sem ?hoje nem #.
  expect(pedido).toEqual({ email: 'nova@exemplo.pt', password: 'uma-senha-boa', options: { emailRedirectTo: 'http://localhost:4173/' } });
  await page.getByRole('button', { name: 'Voltar a Entrar' }).click();
  await expect(page.getByLabel('E-mail')).toHaveValue('nova@exemplo.pt');
});

test('criar conta sem confirmação: entra logo na app', async ({ page }) => {
  await semConfirmacao(page);
  await abrirCriarConta(page);
  await criarConta(page, 'nova@exemplo.pt');
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('n');
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
});

test('criar conta: erros do servidor em português', async ({ page }) => {
  await abrirCriarConta(page);
  const casos = [
    ['existe@exemplo.pt', 'uma-senha-boa', 'Já existe uma conta com este e-mail. Entre ou recupere a palavra-passe.'],
    ['escondida@exemplo.pt', 'uma-senha-boa', 'Já existe uma conta com este e-mail. Entre ou recupere a palavra-passe.'],
    ['nova@exemplo.pt', 'fraca1234', 'Esta palavra-passe é fácil de adivinhar. Escolha outra, mais longa.'],
    ['muitos@exemplo.pt', 'uma-senha-boa', 'Demasiados pedidos seguidos. Espere uns minutos e tente outra vez.'],
    ['sem-rede@exemplo.pt', 'uma-senha-boa', 'Sem ligação. Tente outra vez quando tiver rede.'],
    ['fechado@exemplo.pt', 'uma-senha-boa', 'Neste momento não é possível criar contas.'],
  ];
  for (const [email, pass, texto] of casos) {
    await criarConta(page, email, pass);
    await expect(page.getByRole('alert')).toHaveText(texto);
    await expect(page.getByRole('button', { name: 'Criar conta' })).toBeEnabled();
  }
});

test('esqueci-me da palavra-passe: resposta sempre igual; rede e limite avisam', async ({ page }) => {
  await comConfig(page);
  await page.goto('/?hoje=2026-11-27');
  await page.getByRole('button', { name: 'Esqueci-me da palavra-passe' }).click();
  const enviar = page.getByRole('button', { name: 'Enviar ligação' });
  await enviar.click();
  await expect(page.getByRole('alert')).toHaveText('Escreva um e-mail completo, como nome@exemplo.pt.');
  const neutra = 'Se existir uma conta com esse e-mail, vai receber uma ligação.';
  for (const email of ['alguem@exemplo.pt', 'ninguem@exemplo.pt']) {
    await page.getByLabel('E-mail').fill(email);
    await enviar.click();
    await expect(page.getByRole('status').filter({ hasText: neutra })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveText('');
  }
  expect((await falso(page)).recuperar[0]).toEqual({ email: 'alguem@exemplo.pt', opcoes: { redirectTo: 'http://localhost:4173/' } });
  await page.getByLabel('E-mail').fill('sem-rede@exemplo.pt');
  await enviar.click();
  await expect(page.getByRole('alert')).toHaveText('Sem ligação. Tente outra vez quando tiver rede.');
  await expect(page.getByText(neutra)).toHaveCount(0);
  await page.getByLabel('E-mail').fill('muitos@exemplo.pt');
  await enviar.click();
  await expect(page.getByRole('alert')).toHaveText('Demasiados pedidos seguidos. Espere uns minutos e tente outra vez.');
});

test('o cliente do Supabase não lê a barra de endereço sozinho (a app trata das ligações)', async ({ page }) => {
  await comConfig(page);
  await page.goto('/');
  await expect(page.getByLabel('E-mail')).toBeVisible();
  expect((await falso(page)).opcoes.auth).toMatchObject({ detectSessionInUrl: false, flowType: 'implicit', storageKey: 'ponto-sessao' });
});

test('ligação de recuperação: Nova palavra-passe e depois a app, sem tokens na barra', async ({ page }) => {
  await comConfig(page);
  await page.goto(`/?hoje=2026-11-27${ligacaoEmail('recovery')}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Nova palavra-passe' })).toBeVisible();
  expect(page.url()).toBe('http://localhost:4173/?hoje=2026-11-27');
  expect((await falso(page)).ligacoes).toEqual([{ access_token: 'tok-w', refresh_token: 'r-w' }]);
  await expect(page.getByText('w@exemplo.pt')).toBeVisible();
  const nova = page.getByLabel('Nova palavra-passe');
  await expect(nova).toHaveAttribute('autocomplete', 'new-password');
  // O gestor de palavras-passe sabe de que conta é.
  await expect(page.locator('input[autocomplete="username"]')).toHaveValue('w@exemplo.pt');
  for (const t of await tamanhosDosCampos(page)) expect(t).toBeGreaterThanOrEqual(16);
  const guardar = page.getByRole('button', { name: 'Guardar palavra-passe' });

  await nova.fill('curta');
  await confirmar(page).fill('curta');
  await guardar.click();
  await expect(page.getByRole('alert')).toHaveText('A palavra-passe tem de ter pelo menos 8 caracteres.');
  await nova.fill('mesma-senha');
  await confirmar(page).fill('mesma-senha');
  await guardar.click();
  await expect(page.getByRole('alert')).toHaveText('A palavra-passe nova tem de ser diferente da anterior.');

  // Fechar a app a meio: ao voltar, continua a pedir a palavra-passe nova.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Nova palavra-passe' })).toBeVisible();

  await page.getByLabel('Nova palavra-passe').fill('uma-senha-nova');
  await confirmar(page).fill('uma-senha-nova');
  await page.getByRole('button', { name: 'Guardar palavra-passe' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  await expect(page.getByText('Palavra-passe alterada.')).toBeVisible();
  expect((await falso(page)).novaSenha.at(-1)).toEqual({ password: 'uma-senha-nova' });
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('w');
  // A mensagem sai ao mudar de secção.
  await page.locator('a[data-secao="ano"]').filter({ visible: true }).click();
  await expect(page.getByText('Palavra-passe alterada.')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: /\d{4}$/ })).toBeVisible();
});

test('ligação de recuperação: "Terminar sessão" volta a Entrar', async ({ page }) => {
  await comConfig(page);
  await page.goto(`/${ligacaoEmail('recovery')}`);
  await page.getByRole('button', { name: 'Terminar sessão' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).toBeNull();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
});

test('ligação de confirmação da conta: entra na app', async ({ page }) => {
  await comConfig(page);
  await page.goto(`/?hoje=2026-11-27${ligacaoEmail('signup', 'n')}`);
  await expect(page.getByRole('heading', MES)).toBeVisible();
  await expect(page.getByText('Conta confirmada.')).toBeVisible();
  expect(page.url()).toBe('http://localhost:4173/?hoje=2026-11-27');
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('n');
});

test('ligação de confirmação já usada: a conta está confirmada, pede para entrar', async ({ page }) => {
  await comConfig(page);
  await page.goto(`/${ligacaoEmail('signup', 'usado')}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Conta confirmada. Já pode entrar.' })).toBeVisible();
  expect(await page.evaluate(() => location.hash)).toBe('');
});

test('ligação expirada ou de recuperação já usada: explica e pede outra', async ({ page }) => {
  await comConfig(page);
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await expect(page.getByRole('alert')).toHaveText('A ligação do e-mail expirou ou já foi usada. Peça outra.');
  expect(await page.evaluate(() => location.hash)).toBe('');
  // Com a app já aberta no mesmo separador (só muda o #): a app recarrega e trata a ligação.
  await page.goto(`/${ligacaoEmail('recovery', 'usado')}`);
  await expect(page.getByRole('alert')).toHaveText('A ligação para mudar a palavra-passe expirou ou já foi usada. Peça outra em «Esqueci-me da palavra-passe».');
});

test('?code= (outro fluxo): sai da barra de endereço e explica', async ({ page }) => {
  await comConfig(page);
  await page.goto('/?hoje=2026-11-27&code=abc');
  await expect(page.getByRole('status').filter({ hasText: 'Se abriu a ligação de confirmação' })).toBeVisible();
  expect(page.url()).toBe('http://localhost:4173/?hoje=2026-11-27');
});

test('ligação de e-mail num aparelho ainda sem ligação ao Supabase: pede a ligação e continua depois', async ({ page }) => {
  await page.goto(`/?hoje=2026-11-27${ligacaoEmail('recovery')}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Ligar ao Supabase' })).toBeVisible();
  await expect(page.getByText('Para continuar com a ligação do e-mail, ligue primeiro este aparelho ao Supabase')).toBeVisible();
  expect(page.url()).toBe('http://localhost:4173/?hoje=2026-11-27');
  // A ligação de configuração aberta noutro separador (ou colada aqui) também serve.
  await page.goto(`/?hoje=2026-11-27#config=${configB64()}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Nova palavra-passe' })).toBeVisible();
  expect(page.url()).toBe('http://localhost:4173/?hoje=2026-11-27');
});

test('ligação de e-mail sem configuração: escrever o endereço e a chave também continua', async ({ page }) => {
  await page.goto(`/${ligacaoEmail('signup', 'n')}`);
  await page.getByLabel('Endereço').fill(CONFIG.url);
  await page.getByLabel('Chave').fill(CONFIG.chave);
  await page.getByRole('button', { name: 'Ligar' }).click();
  await expect(page.getByText('Conta confirmada.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ponto-ligacao'))).toBeNull();
});

test('aparelho partilhado: criar conta ou abrir uma ligação de outra conta apaga a cópia local da anterior', async ({ page }) => {
  await comConfig(page);
  await comSessao(page);
  await comServidorPendurado(page); // a alteração fica na fila
  await semConfirmacao(page);
  await page.goto('/?hoje=2026-11-27');
  await expect(page.getByRole('heading', MES)).toBeVisible();
  await marcarFerias(page, '2026-11-24');
  expect(await fila(page)).toHaveLength(1);

  // Outra pessoa cria conta no mesmo aparelho (sessão anterior perdida).
  await page.evaluate(() => localStorage.removeItem('ponto-sessao'));
  await page.reload();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await criarConta(page, 'nova@exemplo.pt');
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(await fila(page)).toEqual([]);
  expect(await ler(page, 'dias')).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('n');

  // Uma terceira abre uma ligação de recuperação com a sessão da segunda ainda aberta.
  await marcarFerias(page, '2026-11-25');
  await page.goto(`/?hoje=2026-11-27${ligacaoEmail('recovery', 'w')}`);
  await page.getByLabel('Nova palavra-passe').fill('uma-senha-nova');
  await confirmar(page).fill('uma-senha-nova');
  await page.getByRole('button', { name: 'Guardar palavra-passe' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(await fila(page)).toEqual([]);
  expect(await ler(page, 'dias')).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('w');
});

test.describe('Definições → Conta', () => {
  async function abrirConta(page) {
    await comConfig(page);
    await comSessao(page, { email: 'alguem@exemplo.pt' });
    await page.goto('/?hoje=2026-11-27');
    await page.locator('a[data-secao="definicoes"]').filter({ visible: true }).click();
    const conta = page.getByRole('region', { name: 'Conta' });
    await expect(conta).toBeVisible();
    return conta;
  }

  test('mostra o e-mail e muda a palavra-passe', async ({ page }) => {
    const conta = await abrirConta(page);
    await expect(conta.getByText('alguem@exemplo.pt')).toBeVisible();
    await expect(conta.getByLabel('Nova palavra-passe')).toBeHidden();
    await conta.getByRole('button', { name: 'Mudar palavra-passe' }).click();
    const nova = conta.getByLabel('Nova palavra-passe');
    await expect(nova).toBeFocused();
    await expect(nova).toHaveAttribute('autocomplete', 'new-password');
    for (const t of await tamanhosDosCampos(page)) expect(t).toBeGreaterThanOrEqual(16);
    const guardar = conta.getByRole('button', { name: 'Guardar palavra-passe' });
    await nova.fill('uma-senha-nova');
    await conta.getByLabel('Confirmar a palavra-passe').fill('outra-coisa');
    await guardar.click();
    await expect(conta.getByRole('alert')).toHaveText('As duas palavras-passe não são iguais.');
    await conta.getByLabel('Confirmar a palavra-passe').fill('uma-senha-nova');
    await guardar.click();
    await expect(conta.getByText('Palavra-passe alterada.')).toBeVisible();
    await expect(conta.getByLabel('Nova palavra-passe')).toBeHidden();
    await expect(conta.getByRole('button', { name: 'Mudar palavra-passe' })).toBeFocused();
    expect((await falso(page)).novaSenha).toEqual([{ password: 'uma-senha-nova' }]);

    // Cancelar fecha sem pedir nada.
    await conta.getByRole('button', { name: 'Mudar palavra-passe' }).click();
    await conta.getByRole('button', { name: 'Cancelar' }).click();
    await expect(conta.getByLabel('Nova palavra-passe')).toBeHidden();
    expect((await falso(page)).novaSenha).toHaveLength(1);
  });

  test('sem rede: botão desativado, com explicação', async ({ page, context }) => {
    const conta = await abrirConta(page);
    await conta.getByRole('button', { name: 'Mudar palavra-passe' }).click();
    await context.setOffline(true);
    await expect(conta.getByRole('button', { name: 'Mudar palavra-passe' })).toBeDisabled();
    await expect(conta.getByLabel('Nova palavra-passe')).toBeHidden();
    await expect(conta.getByText('Sem rede. Para mudar a palavra-passe, é preciso ligação.')).toBeVisible();
    await context.setOffline(false);
    await expect(conta.getByRole('button', { name: 'Mudar palavra-passe' })).toBeEnabled();
    await expect(conta.getByText('Sem rede. Para mudar a palavra-passe, é preciso ligação.')).toBeHidden();
  });

  test('na demonstração não há secção Conta', async ({ page }) => {
    await page.goto('/?demo&hoje=2026-11-27');
    await page.locator('a[data-secao="definicoes"]').filter({ visible: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Definições' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Conta' })).toHaveCount(0);
  });
});
