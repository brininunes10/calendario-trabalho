// Apoio aos testes de ponta a ponta: nada sai para a rede.
// O cliente do Supabase (CDN) é substituído por um falso que aceita a palavra-passe 'certa'.

import { readFileSync } from 'node:fs';

const SUPABASE_FALSO = `
const chamadas = (globalThis.__supabaseFalso = { clientes: [], entrar: [], renovar: 0, registos: [], recuperar: [], novaSenha: [], ligacoes: [], verificacoes: [], pedidos: [], funcoes: [], transferencias: [], verificarConta: 0, opcoes: null });
const CHAVE = 'ponto-sessao';
// Sem rede: o navegador está offline, ou localStorage 'falso-refresh' = 'rede' (a rede falha
// apesar de navigator.onLine dizer que há).
const semRede = () => !navigator.onLine || localStorage.getItem('falso-refresh') === 'rede';
const erroDeRede = () => Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 });
// Resposta de uma consulta, como o PostgREST: sem rede, o fetch falha; sem sessão vai a chave
// pública (anon), que as tabelas recusam.
// localStorage 'falso-tabelas' = { tabela: [linhas] }: o que o servidor tem (por omissão, nada).
async function responder(auth, tabela) {
  // localStorage 'falso-pendurado': o servidor nunca responde.
  if (localStorage.getItem('falso-pendurado')) return new Promise(() => {});
  if (semRede()) return { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } };
  const { data } = await auth.getSession();
  if (!data.session) return { data: null, error: { message: 'permission denied for table anos', code: '42501' } };
  // localStorage 'falso-select-erro' = {message, code, status}: os pedidos falham com esse erro.
  const erro = JSON.parse(localStorage.getItem('falso-select-erro') ?? 'null');
  if (erro) return { data: null, error: erro };
  const tabelas = JSON.parse(localStorage.getItem('falso-tabelas') ?? '{}');
  return { data: tabelas[tabela] ?? [], error: null };
}
// Cada escrita no servidor fica registada com o token da sessão guardada nesse momento (o que o
// supabase-js mandaria): chamadas.pedidos = [{ tipo: 'upsert' | 'upload', tabela, token }].
const tokenAgora = () => JSON.parse(localStorage.getItem(CHAVE) ?? 'null')?.access_token ?? null;
function consulta(auth, tabela) {
  const q = {
    select: () => q, order: () => q, range: () => q, eq: () => q,
    upsert: () => { chamadas.pedidos.push({ tipo: 'upsert', tabela, token: tokenAgora() }); return q; },
    maybeSingle: () => responder(auth, tabela).then((r) => (r.error ? r : { data: null, error: null })),
    then: (ok, ko) => responder(auth, tabela).then(ok, ko),
  };
  return q;
}
const erroApi = (message, code, status) => Object.assign(new Error(message), { name: 'AuthApiError', code, status });
// persistSession: false (cliente temporário da app para verificar ligações): a sessão fica só em
// memória e nunca toca no localStorage.
export function createClient(url, chave, opcoes) {
  const emMemoria = opcoes?.auth?.persistSession === false;
  if (!emMemoria) chamadas.clientes.push({ url, chave });
  if (!emMemoria) chamadas.opcoes = opcoes ?? null;
  let memoria = null;
  const store = {
    getItem: (k) => (emMemoria ? memoria : localStorage.getItem(k)),
    setItem: (k, v) => { if (emMemoria) memoria = v; else localStorage.setItem(k, v); },
    removeItem: (k) => { if (emMemoria) memoria = null; else localStorage.removeItem(k); },
  };
  // Sessão nova de uma conta (como o servidor a dá ao entrar, registar ou abrir uma ligação de email).
  // O access_token diz de quem é (como o 'sub' de um JWT): 'tok-<id>'.
  function sessaoDe(id, email) {
    const session = { access_token: 'tok-' + id, refresh_token: 'r-' + id, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id, email } };
    store.setItem(CHAVE, JSON.stringify(session));
    return session;
  }
  const auth = {
    // Sessão com expires_at no passado: renova-se como o supabase-js. Sem rede, devolve
    // session: null com um AuthRetryableFetchError e não apaga a sessão guardada.
    // localStorage 'falso-refresh' = 'recusa': o servidor recusa a renovação e a sessão é apagada.
    async getSession() {
      const s = JSON.parse(store.getItem(CHAVE) ?? 'null');
      if (!s) return { data: { session: null }, error: null };
      if (!s.expires_at || s.expires_at * 1000 > Date.now()) return { data: { session: s }, error: null };
      if (semRede()) return { data: { session: null }, error: erroDeRede() };
      if (localStorage.getItem('falso-refresh') === 'recusa') {
        store.removeItem(CHAVE);
        const erro = Object.assign(new Error('Invalid Refresh Token: Refresh Token Not Found'), { name: 'AuthApiError', status: 400, code: 'refresh_token_not_found' });
        return { data: { session: null }, error: erro };
      }
      chamadas.renovar++;
      const nova = { ...s, access_token: 'falso-renovado', expires_at: Math.floor(Date.now() / 1000) + 3600 };
      store.setItem(CHAVE, JSON.stringify(nova));
      return { data: { session: nova }, error: null };
    },
    // 'certa' entra; 'sem-rede' simula falha de rede; 'muitas' simula limite de pedidos;
    // 'por-confirmar' simula uma conta criada sem confirmação.
    async signInWithPassword(args) {
      chamadas.entrar.push(args);
      if (args.password === 'chave-errada') return { data: {}, error: { message: 'Invalid API key', status: 401 } };
      if (args.password === 'sem-rede') return { data: {}, error: { message: 'Failed to fetch' } };
      if (args.password === 'por-confirmar') return { data: {}, error: { message: 'Email not confirmed', code: 'email_not_confirmed', status: 400 } };
      if (args.password === 'muitas') return { data: {}, error: { message: 'Request rate limit reached', status: 429 } };
      if (args.password !== 'certa') return { data: {}, error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 } };
      // O cliente só em memória (confirmar a palavra-passe) recebe uma sessão própria: 'falso-temp'.
      const session = { access_token: emMemoria ? 'falso-temp' : 'falso', user: { id: args.email === 'outra@exemplo.pt' ? 'v' : 'u', email: args.email } };
      store.setItem(CHAVE, JSON.stringify(session));
      return { data: { user: session.user, session }, error: null };
    },
    // Criar conta. Por omissão o servidor pede confirmação por email (sem sessão);
    // localStorage 'falso-confirmar' = 'desligada' devolve logo a sessão (conta 'n').
    // E-mails especiais: existe@ (já registado), escondida@ (já registado, resposta disfarçada),
    // muitos@ (limite de emails), sem-rede@ (falha de rede), fechado@ (registos desligados);
    // palavra-passe 'fraca1234' (o servidor acha-a fraca).
    async signUp(args) {
      chamadas.registos.push(args);
      const { email, password } = args;
      if (semRede() || email === 'sem-rede@exemplo.pt') return { data: { user: null, session: null }, error: erroDeRede() };
      if (email === 'existe@exemplo.pt') return { data: { user: null, session: null }, error: erroApi('User already registered', 'user_already_exists', 422) };
      if (email === 'fechado@exemplo.pt') return { data: { user: null, session: null }, error: erroApi('Signups not allowed for this instance', 'signup_disabled', 422) };
      if (email === 'muitos@exemplo.pt') return { data: { user: null, session: null }, error: erroApi('email rate limit exceeded', 'over_email_send_rate_limit', 429) };
      if (password === 'fraca1234') return { data: { user: null, session: null }, error: erroApi('Password is known to be weak and easy to guess, please choose a different one.', 'weak_password', 422) };
      if (email === 'escondida@exemplo.pt') return { data: { user: { id: 'x', email, identities: [] }, session: null }, error: null };
      const user = { id: 'n', email, identities: [{ id: 'i' }] };
      if (localStorage.getItem('falso-confirmar') === 'desligada') return { data: { user, session: sessaoDe('n', email) }, error: null };
      return { data: { user, session: null }, error: null };
    },
    // Pedir a ligação para mudar a palavra-passe: responde sempre que sim (exceto rede e limite).
    async resetPasswordForEmail(email, opcoes) {
      chamadas.recuperar.push({ email, opcoes });
      if (semRede() || email === 'sem-rede@exemplo.pt') return { data: null, error: erroDeRede() };
      if (email === 'muitos@exemplo.pt') return { data: null, error: erroApi('email rate limit exceeded', 'over_email_send_rate_limit', 429) };
      return { data: {}, error: null };
    },
    // Mudar a palavra-passe da sessão. 'mesma-senha' é a atual; 'fraca1234' é fraca.
    async updateUser(atributos) {
      chamadas.novaSenha.push(atributos);
      if (semRede()) return { data: { user: null }, error: erroDeRede() };
      const s = JSON.parse(store.getItem(CHAVE) ?? 'null');
      if (!s) return { data: { user: null }, error: Object.assign(new Error('Auth session missing!'), { name: 'AuthSessionMissingError', status: 400 }) };
      if (atributos.password === 'mesma-senha') return { data: { user: null }, error: erroApi('New password should be different from the old password.', 'same_password', 422) };
      if (atributos.password === 'fraca1234') return { data: { user: null }, error: erroApi('Password is known to be weak and easy to guess, please choose a different one.', 'weak_password', 422) };
      return { data: { user: s.user }, error: null };
    },
    // Tokens de uma ligação de email (#access_token=tok-<id>&refresh_token=…): entra como <id>.
    // 'tok-usado' (ou outro sem o prefixo) é recusado como um refresh token já usado.
    async setSession({ access_token, refresh_token }) {
      chamadas.ligacoes.push({ access_token, refresh_token });
      if (semRede()) return { data: { session: null, user: null }, error: erroDeRede() };
      if (!/^tok-/.test(access_token ?? '') || access_token === 'tok-usado' || !refresh_token) {
        return { data: { session: null, user: null }, error: erroApi('Invalid Refresh Token: Already Used', 'refresh_token_already_used', 400) };
      }
      const id = access_token.slice(4);
      const session = sessaoDe(id, id + '@exemplo.pt');
      return { data: { session, user: session.user }, error: null };
    },
    // Ligação com token_hash (#token_hash=hash-<id>&type=…): verifyOtp entra como <id>.
    // 'hash-usado' já foi usado ou expirou.
    async verifyOtp(args) {
      chamadas.verificacoes.push(args);
      if (semRede()) return { data: { session: null, user: null }, error: erroDeRede() };
      if (!/^hash-/.test(args.token_hash ?? '') || args.token_hash === 'hash-usado') {
        return { data: { session: null, user: null }, error: erroApi('Email link is invalid or has expired', 'otp_expired', 403) };
      }
      const id = args.token_hash.slice(5);
      const session = sessaoDe(id, id + '@exemplo.pt');
      return { data: { session, user: session.user }, error: null };
    },
    async signOut() { store.removeItem(CHAVE); return { error: null }; },
    // O utilizador da sessão, perguntado ao servidor. localStorage 'falso-conta-apagada': a conta já
    // não existe (o token ainda é válido, mas o servidor responde que o utilizador não existe).
    async getUser() {
      chamadas.verificarConta++;
      if (semRede()) return { data: { user: null }, error: erroDeRede() };
      if (localStorage.getItem('falso-conta-apagada')) return { data: { user: null }, error: erroApi('User from sub claim in JWT does not exist', 'user_not_found', 403) };
      const s = JSON.parse(store.getItem(CHAVE) ?? 'null');
      return s ? { data: { user: s.user }, error: null } : { data: { user: null }, error: Object.assign(new Error('Auth session missing!'), { name: 'AuthSessionMissingError', status: 400 }) };
    },
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
  };
  // Storage: localStorage 'falso-upload-pendurado' segura o envio até ser apagado.
  // localStorage 'falso-ficheiros' = { caminho: texto }: os ficheiros que o servidor tem.
  const storage = {
    from: () => ({
      async upload() {
        chamadas.pedidos.push({ tipo: 'upload', tabela: 'storage', token: tokenAgora() });
        while (localStorage.getItem('falso-upload-pendurado')) await new Promise((r) => { setTimeout(r, 50); });
        return { data: {}, error: null };
      },
      async download(caminho) {
        chamadas.transferencias.push(caminho);
        if (semRede()) return { data: null, error: Object.assign(new Error('Failed to fetch'), { name: 'StorageUnknownError' }) };
        const texto = JSON.parse(localStorage.getItem('falso-ficheiros') ?? '{}')[caminho];
        if (texto == null) return { data: null, error: Object.assign(new Error('Object not found'), { name: 'StorageApiError', status: 400, statusCode: '404' }) };
        return { data: new Blob([texto]), error: null };
      },
    }),
  };
  // Edge Functions: cada chamada fica registada com o token da sessão (o que o supabase-js mandaria)
  // (o do cabeçalho Authorization, se a app o passar) e o corpo. localStorage 'falso-funcao' = 'erro'
  // (500), 'ausente' (404), 'reautenticar' (403), 'pendurada' (não responde), 'rede' (a resposta não
  // chega) ou 'apagada-sem-resposta' (apaga a conta, mas a resposta não chega).
  const functions = {
    async invoke(nome, opcoes = {}) {
      const token = String(opcoes.headers?.Authorization ?? '').replace(/^Bearer /, '') || tokenAgora();
      chamadas.funcoes.push({ nome, token, corpo: opcoes.body ?? null });
      const modo = localStorage.getItem('falso-funcao');
      if (modo === 'pendurada') return new Promise(() => {});
      if (modo === 'apagada-sem-resposta') localStorage.setItem('falso-conta-apagada', '1');
      if (semRede() || modo === 'rede' || modo === 'apagada-sem-resposta') return { data: null, error: Object.assign(new Error('Failed to send a request to the Edge Function'), { name: 'FunctionsFetchError' }) };
      if (['erro', 'ausente', 'reautenticar'].includes(modo)) {
        const status = { erro: 500, ausente: 404, reautenticar: 403 }[modo];
        return { data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { name: 'FunctionsHttpError', context: { status } }) };
      }
      return { data: { apagada: true }, error: null };
    },
  };
  return { auth, from: (t) => consulta(auth, t), storage, functions };
}
`;

// alvo: page (por omissão) ou context. Com o service worker ligado, só o context apanha os
// pedidos que ele faz.
// fflate (ZIP de «Exportar os meus dados») servido a partir do node_modules.
const FFLATE = readFileSync(new URL('../../node_modules/fflate/esm/browser.js', import.meta.url), 'utf8');

export async function semRede(alvo, { atrasoSupabaseMs = 0 } = {}) {
  await alvo.route(/^(?!http:\/\/localhost:4173\/)/, async (route) => {
    if (/cdn\.jsdelivr\.net\/npm\/fflate@\d+\.\d+\.\d+\//.test(route.request().url())) {
      return route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FFLATE });
    }
    if (route.request().url().includes('@supabase/supabase-js')) {
      if (atrasoSupabaseMs) await new Promise((r) => setTimeout(r, atrasoSupabaseMs));
      return route.fulfill({
        status: 200,
        contentType: 'text/javascript',
        headers: { 'access-control-allow-origin': '*' },
        body: SUPABASE_FALSO,
      });
    }
    return route.abort();
  });
}

export const CONFIG = { url: 'https://exemplo.supabase.co', chave: 'chave-publica-de-exemplo' };
export const configB64 = (c = CONFIG) => Buffer.from(JSON.stringify(c)).toString('base64');

// Sem projeto por omissão (config.js vazio): o ecrã «Ligar ao Supabase» aparece à primeira abertura.
export async function semConfigPadrao(page) {
  await page.route('**/config.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: "export const CONFIG_PADRAO = { url: '', chave: '' };",
  }));
}

export async function comConfig(page, c = CONFIG) {
  await page.addInitScript((v) => localStorage.setItem('ponto-config', v), JSON.stringify(c));
}

// Sessão já iniciada (só na primeira abertura: um reload não a repõe).
// expirada: o token de acesso já passou da hora (expires_at no passado); id: o user_id.
export async function comSessao(page, { expirada = false, id = 'u', email } = {}) {
  await page.addInitScript(({ expirada, id, email }) => {
    if (sessionStorage.getItem('sessao-posta')) return;
    sessionStorage.setItem('sessao-posta', '1');
    const expires_at = Math.floor(Date.now() / 1000) + (expirada ? -60 : 3600);
    localStorage.setItem('ponto-sessao', JSON.stringify({ access_token: 'falso', refresh_token: 'r', expires_at, user: { id, ...(email ? { email } : {}) } }));
  }, { expirada, id, email });
}

// O token de acesso passa da hora (como uma hora depois de entrar).
export async function expirarSessao(page) {
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('ponto-sessao'));
    localStorage.setItem('ponto-sessao', JSON.stringify({ ...s, expires_at: Math.floor(Date.now() / 1000) - 60 }));
  });
}

// localStorage 'falso-refresh': 'rede' (a renovação falha por rede) ou 'recusa' (o servidor recusa).
export async function comRenovacao(page, modo) {
  await page.addInitScript((v) => localStorage.setItem('falso-refresh', v), modo);
}

export async function comErroNasLeituras(page, erro) {
  await page.addInitScript((v) => localStorage.setItem('falso-select-erro', v), JSON.stringify(erro));
}

// Todos os campos com letra de pelo menos 16 px (senão o iOS amplia a página).
export async function tamanhosDosCampos(page) {
  return page.$$eval('input, textarea, select', (els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
}

// O servidor nunca responde (a primeira leitura fica pendurada).
export async function comServidorPendurado(page) {
  await page.addInitScript(() => localStorage.setItem('falso-pendurado', '1'));
}

// O servidor cria contas sem pedir confirmação (devolve logo a sessão).
export async function semConfirmacao(page) {
  await page.addInitScript(() => localStorage.setItem('falso-confirmar', 'desligada'));
}

// Fragmento de uma ligação de email do Supabase (fluxo implícito).
// Ligação com token_hash (modelos de e-mail do docs/instalar.md).
export const ligacaoHash = (tipo, id = 'w') => `#token_hash=hash-${id}&type=${tipo}`;
export const ligacaoEmail = (tipo, id = 'w') => `#access_token=tok-${id}&expires_at=9999999999&expires_in=3600&refresh_token=r-${id}&token_type=bearer&type=${tipo}`;
