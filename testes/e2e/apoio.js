// Apoio aos testes de ponta a ponta: nada sai para a rede.
// O cliente do Supabase (CDN) é substituído por um falso que aceita a palavra-passe 'certa'.

const SUPABASE_FALSO = `
const chamadas = (globalThis.__supabaseFalso = { entrar: [], renovar: 0 });
const CHAVE = 'ponto-sessao';
// Sem rede: o navegador está offline, ou localStorage 'falso-refresh' = 'rede' (a rede falha
// apesar de navigator.onLine dizer que há).
const semRede = () => !navigator.onLine || localStorage.getItem('falso-refresh') === 'rede';
const erroDeRede = () => Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 });
// Resposta de uma consulta, como o PostgREST: sem rede, o fetch falha; sem sessão vai a chave
// pública (anon), que as tabelas recusam.
async function responder(auth) {
  // localStorage 'falso-pendurado': o servidor nunca responde.
  if (localStorage.getItem('falso-pendurado')) return new Promise(() => {});
  if (semRede()) return { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } };
  const { data } = await auth.getSession();
  if (!data.session) return { data: null, error: { message: 'permission denied for table anos', code: '42501' } };
  // localStorage 'falso-select-erro' = {message, code, status}: os pedidos falham com esse erro.
  const erro = JSON.parse(localStorage.getItem('falso-select-erro') ?? 'null');
  return erro ? { data: null, error: erro } : { data: [], error: null };
}
function consulta(auth) {
  const q = {
    select: () => q, order: () => q, range: () => q, eq: () => q, upsert: () => q,
    maybeSingle: () => responder(auth).then((r) => (r.error ? r : { data: null, error: null })),
    then: (ok, ko) => responder(auth).then(ok, ko),
  };
  return q;
}
export function createClient() {
  const auth = {
    // Sessão com expires_at no passado: renova-se como o supabase-js. Sem rede, devolve
    // session: null com um AuthRetryableFetchError e não apaga a sessão guardada.
    // localStorage 'falso-refresh' = 'recusa': o servidor recusa a renovação e a sessão é apagada.
    async getSession() {
      const s = JSON.parse(localStorage.getItem(CHAVE) ?? 'null');
      if (!s) return { data: { session: null }, error: null };
      if (!s.expires_at || s.expires_at * 1000 > Date.now()) return { data: { session: s }, error: null };
      if (semRede()) return { data: { session: null }, error: erroDeRede() };
      if (localStorage.getItem('falso-refresh') === 'recusa') {
        localStorage.removeItem(CHAVE);
        const erro = Object.assign(new Error('Invalid Refresh Token: Refresh Token Not Found'), { name: 'AuthApiError', status: 400, code: 'refresh_token_not_found' });
        return { data: { session: null }, error: erro };
      }
      chamadas.renovar++;
      const nova = { ...s, access_token: 'falso-renovado', expires_at: Math.floor(Date.now() / 1000) + 3600 };
      localStorage.setItem(CHAVE, JSON.stringify(nova));
      return { data: { session: nova }, error: null };
    },
    // 'certa' entra; 'sem-rede' simula falha de rede; 'muitas' simula limite de pedidos;
    // 'por-confirmar' simula uma conta criada sem confirmação.
    async signInWithPassword(args) {
      chamadas.entrar.push(args);
      if (args.password === 'sem-rede') return { data: {}, error: { message: 'Failed to fetch' } };
      if (args.password === 'por-confirmar') return { data: {}, error: { message: 'Email not confirmed', code: 'email_not_confirmed', status: 400 } };
      if (args.password === 'muitas') return { data: {}, error: { message: 'Request rate limit reached', status: 429 } };
      if (args.password !== 'certa') return { data: {}, error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 } };
      const session = { access_token: 'falso', user: { id: args.email === 'outra@exemplo.pt' ? 'v' : 'u', email: args.email } };
      localStorage.setItem(CHAVE, JSON.stringify(session));
      return { data: { session }, error: null };
    },
    async signOut() { localStorage.removeItem(CHAVE); return { error: null }; },
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
  };
  return { auth, from: () => consulta(auth), storage: { from: () => ({}) } };
}
`;

// alvo: page (por omissão) ou context. Com o service worker ligado, só o context apanha os
// pedidos que ele faz.
export async function semRede(alvo, { atrasoSupabaseMs = 0 } = {}) {
  await alvo.route(/^(?!http:\/\/localhost:4173\/)/, async (route) => {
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

export async function comConfig(page, c = CONFIG) {
  await page.addInitScript((v) => localStorage.setItem('ponto-config', v), JSON.stringify(c));
}

// Sessão já iniciada (só na primeira abertura: um reload não a repõe).
// expirada: o token de acesso já passou da hora (expires_at no passado); id: o user_id.
export async function comSessao(page, { expirada = false, id = 'u' } = {}) {
  await page.addInitScript(({ expirada, id }) => {
    if (sessionStorage.getItem('sessao-posta')) return;
    sessionStorage.setItem('sessao-posta', '1');
    const expires_at = Math.floor(Date.now() / 1000) + (expirada ? -60 : 3600);
    localStorage.setItem('ponto-sessao', JSON.stringify({ access_token: 'falso', refresh_token: 'r', expires_at, user: { id } }));
  }, { expirada, id });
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
