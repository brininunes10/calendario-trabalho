// Contas para várias pessoas (spec 7.1): criar conta, recuperar a palavra-passe, ligações de email
// e mudar a palavra-passe nas Definições. O Supabase é o falso de apoio.js.
import { test, expect } from '@playwright/test';
import { semRede, comConfig, comSessao, semConfirmacao, ligacaoEmail, ligacaoHash, tamanhosDosCampos, configB64, CONFIG, semConfigPadrao } from './apoio.js';

const MES = { level: 1, name: 'Novembro 2026' };
const falso = (page) => page.evaluate(() => globalThis.__supabaseFalso);
const dono = (page) => page.evaluate(() => localStorage.getItem('ponto-dono')).catch(() => null); // pode estar a recarregar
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
  await expect(page.getByText('Os seus dados ficam guardados na UE e não são partilhados. Pode exportar ou apagar a conta nas Definições.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Aviso de privacidade' })).toHaveAttribute('href', 'privacidade.html');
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
  await expect(page.getByText('Enviámos um e-mail para nova@exemplo.pt. Abra a ligação para confirmar a conta e depois entre aqui. Se não chegar nenhum e-mail, talvez já tenha conta: entre ou recupere a palavra-passe.')).toBeVisible();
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

test('criar conta com um e-mail já registado (confirmação ligada): a mesma resposta de um registo novo', async ({ page }) => {
  // O Supabase disfarça a resposta (identities: []) para não dizer quem tem conta; a app também não diz.
  await abrirCriarConta(page);
  await criarConta(page, 'escondida@exemplo.pt');
  await expect(page.getByRole('heading', { level: 1, name: 'Veja o seu e-mail' })).toBeVisible();
  await expect(page.getByText('Enviámos um e-mail para escondida@exemplo.pt. Abra a ligação para confirmar a conta e depois entre aqui. Se não chegar nenhum e-mail, talvez já tenha conta: entre ou recupere a palavra-passe.')).toBeVisible();
  await expect(page.getByText('Já existe uma conta')).toHaveCount(0);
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
  expect((await falso(page)).ligacoes[0]).toEqual({ access_token: 'tok-w', refresh_token: 'r-w' });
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

test('ligação de e-mail num aparelho ainda sem ligação ao Supabase: pede a ligação e continua depois', async ({ page }) => {
  await semConfigPadrao(page);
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
  await semConfigPadrao(page);
  await page.goto(`/${ligacaoEmail('signup', 'n')}`);
  await page.getByLabel('Endereço').fill(CONFIG.url);
  await page.getByLabel('Chave').fill(CONFIG.chave);
  await page.getByRole('button', { name: 'Ligar' }).click();
  await expect(page.getByText('Conta confirmada.')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('ponto-ligacao'))).toBeNull();
});

test('a ligação à espera fica só neste separador (sessionStorage), nunca no localStorage', async ({ page, context }) => {
  await semConfigPadrao(page);
  await page.goto(`/${ligacaoEmail('recovery')}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Ligar ao Supabase' })).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('tok-w');
  expect(await page.evaluate(() => sessionStorage.getItem('ponto-ligacao'))).toContain('tok-w');
  // Outro separador (ou o mesmo navegador depois de fechar este) não a vê.
  const outra = await context.newPage();
  await semRede(outra);
  await semConfigPadrao(outra);
  await outra.goto('/');
  await expect(outra.getByRole('heading', { level: 1, name: 'Ligar ao Supabase' })).toBeVisible();
  await expect(outra.getByText('Para continuar com a ligação do e-mail')).toHaveCount(0);
});

test('ligação com token_hash: só é usada depois de carregar em Continuar (verificadores de e-mail não a gastam)', async ({ page }) => {
  await comConfig(page);
  await page.goto(`/?hoje=2026-11-27${ligacaoHash('recovery', 'w')}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Mudar a palavra-passe' })).toBeVisible();
  expect(page.url()).toBe('http://localhost:4173/?hoje=2026-11-27');
  expect((await falso(page)).verificacoes).toEqual([]);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nova palavra-passe' })).toBeVisible();
  expect((await falso(page)).verificacoes).toEqual([{ token_hash: 'hash-w', type: 'recovery' }]);
  await page.getByLabel('Nova palavra-passe').fill('uma-senha-nova');
  await confirmar(page).fill('uma-senha-nova');
  await page.getByRole('button', { name: 'Guardar palavra-passe' }).click();
  await expect(page.getByText('Palavra-passe alterada.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('w');
});

test('ligação de confirmação com token_hash: Continuar entra na app; já usada explica', async ({ page }) => {
  await comConfig(page);
  await page.goto(`/?hoje=2026-11-27${ligacaoHash('email', 'n')}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Confirmar a conta' })).toBeVisible();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  await expect(page.getByText('Conta confirmada.')).toBeVisible();
  await page.goto(`/?hoje=2026-11-27${ligacaoHash('email', 'usado')}`);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  // Com sessão aberta, o erro aparece na app.
  await expect(page.getByText('A ligação do e-mail expirou ou já foi usada. Peça outra.')).toBeVisible();
});

test('aparelho partilhado: criar conta com outra conta apaga a cópia local da anterior', async ({ page }) => {
  await comConfig(page);
  await comSessao(page);
  await semConfirmacao(page);
  await page.goto('/?hoje=2026-11-27');
  await expect(page.getByRole('heading', MES)).toBeVisible();
  await page.evaluate(() => localStorage.setItem('falso-pendurado', '1')); // a alteração fica na fila
  await marcarFerias(page, '2026-11-24');
  expect(await fila(page)).toHaveLength(1);
  // Outra pessoa cria conta no mesmo aparelho (sessão anterior perdida, como em Entrar com outra conta).
  await page.evaluate(() => { localStorage.removeItem('ponto-sessao'); localStorage.removeItem('falso-pendurado'); });
  // A app também recarrega sozinha (a sessão deixou de ser da dona da cópia local).
  await page.reload().catch(() => {});
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await criarConta(page, 'nova@exemplo.pt');
  // A conta anterior tem alterações por enviar: pergunta antes de as perder.
  await expect(page.getByText(PERDEM_SE)).toBeVisible();
  await page.getByRole('button', { name: 'Entrar mesmo assim' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(await fila(page)).toEqual([]);
  expect(await ler(page, 'dias')).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('n');
});

const PERDEM_SE = 'Há 1 alteração por enviar da conta anterior que ainda não chegou ao servidor. Se entrar com outra conta, perde-se.';

test('entrar com outra conta depois de a sessão se perder, com alterações por enviar: Cancelar não apaga nada', async ({ page }) => {
  await sessaoComPendente(page);
  await page.evaluate(() => localStorage.removeItem('ponto-sessao'));
  await page.reload().catch(() => {});
  await page.getByLabel('E-mail').fill('outra@exemplo.pt');
  await senha(page).fill('certa');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText(PERDEM_SE)).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Para enviar as alterações, entre com a conta anterior.' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('u');
  // A conta anterior entra e encontra a fila.
  await page.getByLabel('E-mail').fill('nome@exemplo.pt');
  await senha(page).fill('certa');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(await fila(page)).toHaveLength(1);
});

test('entrar com outra conta depois de a sessão se perder, sem alterações por enviar: não pergunta', async ({ page }) => {
  await comConfig(page);
  await comSessao(page);
  await page.goto('/?hoje=2026-11-27');
  await expect(page.getByRole('heading', MES)).toBeVisible();
  await marcarFerias(page, '2026-11-24');
  await page.evaluate(async () => { await (await import('/src/app.js')).estado.sincronizar(); });
  await expect.poll(() => fila(page)).toEqual([]); // enviada
  await page.evaluate(() => localStorage.removeItem('ponto-sessao'));
  await page.reload().catch(() => {});
  await page.getByLabel('E-mail').fill('outra@exemplo.pt');
  await senha(page).fill('certa');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(await ler(page, 'dias')).toEqual([]);
  expect(await dono(page)).toBe('v');
});

// A pessoa com sessão aberta (u) tem uma alteração por enviar; abre-se a ligação de outra conta (w).
async function sessaoComPendente(page) {
  await comConfig(page);
  await comSessao(page, { email: 'atual@exemplo.pt' });
  await page.goto('/?hoje=2026-11-27');
  await expect(page.getByRole('heading', MES)).toBeVisible();
  await page.evaluate(() => localStorage.setItem('falso-pendurado', '1'));
  await marcarFerias(page, '2026-11-24');
  expect(await fila(page)).toHaveLength(1);
}
// O servidor volta a responder (para a fila poder ser enviada).
const servidorResponde = (page) => page.evaluate(() => localStorage.removeItem('falso-pendurado'));
const OUTRA_CONTA = { level: 1, name: 'Esta ligação é de outra conta' };

test('ligação de outra conta com sessão aberta: pergunta; Cancelar mantém a conta e a fila', async ({ page }) => {
  await sessaoComPendente(page);
  await page.goto(`/?hoje=2026-11-27${ligacaoEmail('recovery', 'w')}`);
  await expect(page.getByRole('heading', OUTRA_CONTA)).toBeVisible();
  await expect(page.getByText('w@exemplo.pt')).toBeVisible();
  await expect(page.getByText('atual@exemplo.pt')).toBeVisible();
  await expect(page.getByText('Há 1 alteração por enviar da conta atual.')).toBeVisible();
  // Nada mudou antes de a pessoa escolher.
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).user.id).toBe('u');
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  await expect(page.getByText('A ligação do e-mail não foi usada.')).toBeVisible();
  expect(await fila(page)).toHaveLength(1);
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('u');
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).user.id).toBe('u');
  expect(await page.evaluate(() => localStorage.getItem('ponto-nova-senha'))).toBeNull();
});

test('ligação de outra conta: "Enviar e mudar de conta" envia primeiro; se falhar, só muda com confirmação', async ({ page }) => {
  await sessaoComPendente(page);
  await page.goto(`/?hoje=2026-11-27${ligacaoEmail('recovery', 'w')}`);
  await expect(page.getByText('Há 1 alteração por enviar da conta atual.')).toBeVisible();
  await servidorResponde(page);
  await page.evaluate(() => localStorage.setItem('falso-select-erro', JSON.stringify({ message: 'erro do servidor', code: '500', status: 500 })));
  await page.getByRole('button', { name: 'Enviar e mudar de conta' }).click();
  await expect(page.getByRole('alert')).toHaveText('Não foi possível enviar 1 alteração. Se mudar de conta agora, perde-se.');
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).user.id).toBe('u');
  await page.getByRole('button', { name: 'Mudar e perder as alterações' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nova palavra-passe' })).toBeVisible();
  await page.getByLabel('Nova palavra-passe').fill('uma-senha-nova');
  await confirmar(page).fill('uma-senha-nova');
  await page.getByRole('button', { name: 'Guardar palavra-passe' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(await fila(page)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('w');
});

test('ligação de outra conta: com o envio a funcionar, envia a fila e muda', async ({ page }) => {
  await sessaoComPendente(page);
  await page.goto(`/?hoje=2026-11-27${ligacaoEmail('signup', 'w')}`);
  await expect(page.getByText('Há 1 alteração por enviar da conta atual.')).toBeVisible();
  await servidorResponde(page);
  await page.getByRole('button', { name: 'Enviar e mudar de conta' }).click();
  await expect(page.getByText('Conta confirmada.')).toBeVisible();
  expect(await fila(page)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('ponto-dono'))).toBe('w');
});

test('ligação da mesma conta com sessão aberta: não pergunta e a fila fica', async ({ page }) => {
  await sessaoComPendente(page);
  await page.goto(`/?hoje=2026-11-27${ligacaoEmail('recovery', 'u')}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Nova palavra-passe' })).toBeVisible();
  await page.getByLabel('Nova palavra-passe').fill('uma-senha-nova');
  await confirmar(page).fill('uma-senha-nova');
  await page.getByRole('button', { name: 'Guardar palavra-passe' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(await fila(page)).toHaveLength(1);
});

test('ligação já usada com sessão aberta: a sessão atual não se perde', async ({ page }) => {
  await sessaoComPendente(page);
  await page.goto(`/?hoje=2026-11-27${ligacaoEmail('recovery', 'usado')}`);
  // Só muda o #: a app recarrega; o aviso só existe depois disso.
  await expect(page.getByText('A ligação para mudar a palavra-passe expirou ou já foi usada.', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).user.id).toBe('u');
  expect(await fila(page)).toHaveLength(1);
});

test('outro separador muda de conta: este para de sincronizar e recarrega na conta certa', async ({ page, context }) => {
  await sessaoComPendente(page);
  const outro = await context.newPage();
  await semRede(outro);
  await outro.goto('/?demo&hoje=2026-11-27');
  // O outro separador grava a sessão de outra conta (como o setSession de uma ligação).
  await outro.evaluate(() => localStorage.setItem('ponto-sessao', JSON.stringify({ access_token: 'falso', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'v', email: 'v@exemplo.pt' } })));
  // Este separador recarrega; a fila da conta anterior só se perde com confirmação.
  await expect(page.getByText(PERDEM_SE)).toBeVisible();
  expect(await dono(page)).toBe('u');
  await page.getByRole('button', { name: 'Entrar mesmo assim' }).click();
  await expect.poll(() => dono(page)).toBe('v');
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(await fila(page)).toEqual([]);
  // Terminar a sessão noutro separador leva este a Entrar.
  await outro.evaluate(() => localStorage.removeItem('ponto-sessao'));
  await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
});

test('sincronizar com uma sessão de outra conta não envia nada (recarrega)', async ({ page }) => {
  await sessaoComPendente(page);
  const r = await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    // Sem evento (mesmo separador): a sessão muda por baixo e a app pede para sincronizar.
    localStorage.setItem('ponto-sessao', JSON.stringify({ ...JSON.parse(localStorage.getItem('ponto-sessao')), user: { id: 'v' } }));
    estado.sync.sincronizar = async () => { throw new Error('não devia sincronizar'); };
    return estado.sincronizar().then(() => 'ok', (e) => e.message);
  }).catch(() => 'ok'); // a página recarrega a meio
  expect(r).toBe('ok');
  // Recarregou: pergunta antes de perder a fila da conta anterior.
  await expect(page.getByText(PERDEM_SE)).toBeVisible();
  expect(await fila(page).catch(() => null)).toBeNull(); // a app ainda não abriu (nada sincronizou)
  await page.getByRole('button', { name: 'Entrar mesmo assim' }).click();
  await expect.poll(() => dono(page)).toBe('v');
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
    await expect(conta.locator('form').getByRole('alert')).toHaveText('As duas palavras-passe não são iguais.');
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
    await expect(conta.getByText('Sem rede. Para mudar a palavra-passe ou apagar a conta, é preciso ligação.')).toBeVisible();
    await context.setOffline(false);
    await expect(conta.getByRole('button', { name: 'Mudar palavra-passe' })).toBeEnabled();
    await expect(conta.getByText('Sem rede. Para mudar a palavra-passe ou apagar a conta, é preciso ligação.')).toBeHidden();
  });

  test('na demonstração não há secção Conta', async ({ page }) => {
    await page.goto('/?demo&hoje=2026-11-27');
    await page.locator('a[data-secao="definicoes"]').filter({ visible: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Definições' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Conta' })).toHaveCount(0);
  });
});

test('ligação de outra conta: "Mudar e perder" pára o envio a meio; nada chega ao servidor com a sessão nova', async ({ page }) => {
  test.setTimeout(60000);
  await comConfig(page);
  await comSessao(page, { email: 'atual@exemplo.pt' });
  await page.goto('/?hoje=2026-11-27');
  await expect(page.getByRole('heading', MES)).toBeVisible();
  await page.evaluate(() => localStorage.setItem('falso-pendurado', '1'));
  await page.evaluate(async () => {
    const { estado } = await import('/src/app.js');
    const { opAnexo } = await import('/src/ui/imagem.js');
    await estado.sync.aplicar(opAnexo({ quem: 'u', blob: new Blob(['x'], { type: 'text/plain' }), nome: 'a.txt' }));
    await estado.sync.aplicar({ tabela: 'dias', tipo: 'upsert', linha: { data: '2026-11-24', tipo: 'ferias' } });
  });
  expect(await fila(page)).toHaveLength(2);
  await page.goto(`/?hoje=2026-11-27${ligacaoEmail('recovery', 'w')}`);
  await expect(page.getByText('Há 2 alterações por enviar da conta atual.')).toBeVisible();
  // O servidor responde, mas o envio do ficheiro fica pendurado.
  await page.evaluate(() => { localStorage.removeItem('falso-pendurado'); localStorage.setItem('falso-upload-pendurado', '1'); });
  await page.getByRole('button', { name: 'Enviar e mudar de conta' }).click();
  const falhou = 'Não foi possível enviar 2 alterações. Se mudar de conta agora, perdem-se.';
  await expect(page.getByRole('alert')).toHaveText(falhou, { timeout: 15000 });
  // Tentar outra vez junta-se ao envio que ainda corre (não começa outro).
  await page.getByRole('button', { name: 'Tentar enviar outra vez' }).click();
  await expect(page.getByRole('button', { name: 'Tentar enviar outra vez' })).toBeEnabled({ timeout: 15000 });
  expect((await falso(page)).pedidos.filter((p) => p.tipo === 'upload')).toHaveLength(1);

  await page.getByRole('button', { name: 'Mudar e perder as alterações' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nova palavra-passe' })).toBeVisible();
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).user.id).toBe('w');
  // O envio pendurado termina já com a sessão nova guardada: nada mais pode seguir.
  await page.evaluate(() => localStorage.removeItem('falso-upload-pendurado'));
  await page.waitForTimeout(1000);
  await page.getByLabel('Nova palavra-passe').fill('uma-senha-nova');
  await confirmar(page).fill('uma-senha-nova');
  await page.getByRole('button', { name: 'Guardar palavra-passe' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  await page.waitForTimeout(500);
  const pedidos = (await falso(page)).pedidos;
  expect(pedidos.filter((p) => p.tabela === 'dias' || p.tabela === 'anexos')).toEqual([]);
  expect(pedidos.filter((p) => p.token === 'tok-w')).toEqual([]);
  expect(pedidos.filter((p) => p.tipo === 'upload')).toHaveLength(1);
  expect(await fila(page)).toEqual([]);
});

test('outro separador grava a sessão de outra conta: Cancelar não termina essa sessão', async ({ page, context }) => {
  await sessaoComPendente(page);
  const outro = await context.newPage();
  await semRede(outro);
  await outro.goto('/?demo&hoje=2026-11-27');
  await outro.evaluate(() => localStorage.setItem('ponto-sessao', JSON.stringify({ access_token: 'tok-v', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'v', email: 'v@exemplo.pt' } })));
  await expect(page.getByText(PERDEM_SE)).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Para enviar as alterações, entre com a conta anterior.' })).toBeVisible();
  // A sessão do outro separador fica; a cópia local e a fila também.
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ponto-sessao'))).user.id).toBe('v');
  expect(await dono(page)).toBe('u');
  await page.getByLabel('E-mail').fill('nome@exemplo.pt');
  await senha(page).fill('certa');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', MES)).toBeVisible();
  expect(await fila(page)).toHaveLength(1);
});
