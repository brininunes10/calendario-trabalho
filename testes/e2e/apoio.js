// Apoio aos testes de ponta a ponta: nada sai para a rede.
// O cliente do Supabase (CDN) é substituído por um falso que aceita a palavra-passe 'certa'.

const SUPABASE_FALSO = `
const chamadas = (globalThis.__supabaseFalso = { entrar: [] });
const CHAVE = 'ponto-sessao';
function consulta() {
  const q = {
    select: () => q, order: () => q, range: () => q, eq: () => q, upsert: () => q,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    // localStorage 'falso-select-erro' = {message, code, status}: as leituras falham com esse erro.
    then: (ok, ko) => {
      // localStorage 'falso-pendurado': o servidor nunca responde.
      if (localStorage.getItem('falso-pendurado')) return new Promise(() => {});
      const erro = JSON.parse(localStorage.getItem('falso-select-erro') ?? 'null');
      return Promise.resolve(erro ? { data: null, error: erro } : { data: [], error: null }).then(ok, ko);
    },
  };
  return q;
}
export function createClient() {
  return {
    auth: {
      async getSession() {
        const s = localStorage.getItem(CHAVE);
        return { data: { session: s ? JSON.parse(s) : null }, error: null };
      },
      // 'certa' entra; 'sem-rede' simula falha de rede; 'muitas' simula limite de pedidos;
      // 'por-confirmar' simula uma conta criada sem confirmação.
      async signInWithPassword(args) {
        chamadas.entrar.push(args);
        if (args.password === 'sem-rede') return { data: {}, error: { message: 'Failed to fetch' } };
        if (args.password === 'por-confirmar') return { data: {}, error: { message: 'Email not confirmed', code: 'email_not_confirmed', status: 400 } };
        if (args.password === 'muitas') return { data: {}, error: { message: 'Request rate limit reached', status: 429 } };
        if (args.password !== 'certa') return { data: {}, error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 } };
        const session = { access_token: 'falso', user: { id: 'u', email: args.email } };
        localStorage.setItem(CHAVE, JSON.stringify(session));
        return { data: { session }, error: null };
      },
      async signOut() { localStorage.removeItem(CHAVE); return { error: null }; },
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
    },
    from: () => consulta(),
    storage: { from: () => ({}) },
  };
}
`;

export async function semRede(page) {
  await page.route(/^(?!http:\/\/localhost:4173\/)/, (route) => {
    if (route.request().url().includes('@supabase/supabase-js')) {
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
export async function comSessao(page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('sessao-posta')) return;
    sessionStorage.setItem('sessao-posta', '1');
    localStorage.setItem('ponto-sessao', JSON.stringify({ access_token: 'falso', user: { id: 'u' } }));
  });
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
