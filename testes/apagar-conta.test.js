// Edge Function apagar-conta (supabase/functions/apagar-conta/index.ts), sem Deno: o Node tira os
// tipos ao TypeScript e a função corre com um Deno e um supabase-js falsos, em memória.
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test, expect, beforeEach, afterEach } from 'vitest';

const FONTE = readFileSync(new URL('../supabase/functions/apagar-conta/index.ts', import.meta.url), 'utf8');
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const APP = 'https://calendario.mealheiroapp.pt';

// Token de acesso como o do Supabase (cabeçalho.payload.assinatura); aqui só o payload conta.
// amr: como a sessão foi aberta. Por omissão, com a palavra-passe agora mesmo.
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const agora = () => Math.floor(Date.now() / 1000);
const jwt = (sub, amr = [{ method: 'password', timestamp: agora() }]) => `${b64url({ alg: 'HS256' })}.${b64url({ sub, amr })}.assinatura`;
const T1 = jwt(U1);

let servidor;
let tratar;
let vez = 0;

// Servidor falso: tokens válidos, ficheiros no bucket, linhas por tabela, utilizadores e o registo
// de cada operação, pela ordem.
function criarServidor() {
  const s = {
    tokens: {},
    ficheiros: new Set(),
    linhas: {},
    utilizadores: new Set([U1, U2]),
    ops: [],
    falhaTabela: null,
  };
  for (const t of ['anexos', 'nota_versoes', 'notas', 'pagamentos', 'licencas', 'recibos', 'dias', 'anos']) {
    s.linhas[t] = [{ user_id: U1 }, { user_id: U1 }, { user_id: U2 }];
  }
  s.cliente = {
    auth: {
      // Como o GoTrue: token com assinatura válida (aqui: emitido por jwt()) de um utilizador que existe.
      async getUser(token) {
        let id = null;
        try { id = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub; } catch { /* token estragado */ }
        if (!id || !token.endsWith('.assinatura')) return { data: { user: null }, error: { message: 'invalid JWT', status: 401 } };
        if (!s.utilizadores.has(id)) return { data: { user: null }, error: { message: 'User from sub claim in JWT does not exist', code: 'user_not_found', status: 403 } };
        return { data: { user: { id } }, error: null };
      },
      admin: {
        async deleteUser(id) {
          s.ops.push(`deleteUser:${id}`);
          if (!s.utilizadores.has(id)) return { error: { message: 'User not found', status: 404 } };
          s.utilizadores.delete(id);
          return { error: null };
        },
      },
    },
    storage: {
      from: (bucket) => ({
        // Como o Storage: um nível de cada vez; pastas sem id.
        async list(pasta, { limit, offset }) {
          const nomes = new Map();
          for (const c of [...s.ficheiros].filter((f) => f.startsWith(`${bucket}/${pasta}/`)).sort()) {
            const resto = c.slice(`${bucket}/${pasta}/`.length);
            const [primeiro, ...mais] = resto.split('/');
            nomes.set(primeiro, mais.length ? null : 'id');
          }
          const lista = [...nomes].map(([name, id]) => ({ name, id }));
          return { data: lista.slice(offset, offset + limit), error: null };
        },
        async remove(caminhos) {
          s.ops.push(`remove:${caminhos.length}`);
          for (const c of caminhos) s.ficheiros.delete(`${bucket}/${c}`);
          return { data: [], error: null };
        },
      }),
    },
    from: (tabela) => ({
      delete: () => ({
        async eq(coluna, valor) {
          s.ops.push(`delete:${tabela}:${coluna}=${valor}`);
          if (s.falhaTabela === tabela) return { error: { message: 'falha de exemplo' } };
          s.linhas[tabela] = s.linhas[tabela].filter((l) => l[coluna] !== valor);
          return { error: null };
        },
      }),
    }),
  };
  return s;
}

beforeEach(async () => {
  servidor = criarServidor();
  globalThis.Deno = {
    env: { get: (k) => ({ SUPABASE_URL: 'https://exemplo.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico' })[k] },
    serve: (fn) => { tratar = fn; },
  };
  globalThis.__falsoSupabase = {
    createClient: (url, chave) => {
      expect(chave).toBe('chave-de-servico');
      return servidor.cliente;
    },
  };
  const js = stripTypeScriptTypes(FONTE)
    .replace(/^import \{[^}]*\} from 'npm:@supabase\/supabase-js@[\d.]+';$/m, 'const { createClient } = globalThis.__falsoSupabase;');
  expect(js).toContain('globalThis.__falsoSupabase');
  await import(`data:text/javascript;base64,${Buffer.from(`${js}\n// ${++vez}`).toString('base64')}`);
});

afterEach(() => {
  delete globalThis.Deno;
  delete globalThis.__falsoSupabase;
});

const pedir = (opcoes = {}) => tratar(new Request('https://exemplo.supabase.co/functions/v1/apagar-conta', {
  method: 'POST',
  ...opcoes,
  headers: { Origin: APP, ...(opcoes.headers ?? {}) },
}));

test('a versão do supabase-js é fixa', () => {
  expect(FONTE).toMatch(/from 'npm:@supabase\/supabase-js@\d+\.\d+\.\d+'/);
});

test('nunca lê o corpo nem parâmetros do pedido (o id vem só da sessão)', () => {
  const codigo = FONTE.replace(/^\s*\/\/.*$/gm, '');
  expect(codigo).not.toMatch(/\.(json|text|formData|arrayBuffer|blob)\s*\(/);
  expect(codigo).not.toMatch(/\.body\b|searchParams|user_id['"]?\s*\]/);
  expect(codigo).toMatch(/auth\.getUser\(token\)/);
});

test('OPTIONS responde com CORS para a app, o GitHub Pages e os testes locais', async () => {
  for (const origem of [APP, 'https://alguem.github.io', 'http://localhost:4173']) {
    const r = await tratar(new Request('https://x/apagar-conta', { method: 'OPTIONS', headers: { Origin: origem } }));
    expect(r.status).toBe(204);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(origem);
    expect(r.headers.get('Access-Control-Allow-Headers')).toContain('authorization');
  }
  const r = await tratar(new Request('https://x/apagar-conta', { method: 'OPTIONS', headers: { Origin: 'https://malicioso.example' } }));
  expect(r.headers.get('Access-Control-Allow-Origin')).toBe(APP);
});

test('sem sessão ou com um token inválido: 401 e nada apagado', async () => {
  expect((await pedir()).status).toBe(401);
  expect((await pedir({ headers: { Authorization: 'Bearer chave-publica' } })).status).toBe(401);
  expect(servidor.ops).toEqual([]);
  expect((await tratar(new Request('https://x', { method: 'GET' }))).status).toBe(405);
});

test('apaga só a conta da sessão, mesmo que o corpo diga outra; ficheiros, tabelas e por fim o utilizador', async () => {
  for (let i = 0; i < 250; i++) servidor.ficheiros.add(`anexos/${U1}/${String(i).padStart(3, '0')}.jpg`);
  servidor.ficheiros.add(`anexos/${U1}/sub/antigo.pdf`);
  servidor.ficheiros.add(`anexos/${U2}/dela.pdf`);
  const r = await pedir({ headers: { Authorization: `Bearer ${T1}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: U2 }) });
  expect(r.status).toBe(200);
  expect(r.headers.get('Access-Control-Allow-Origin')).toBe(APP);
  expect(await r.json()).toEqual({ apagada: true, ficheiros: 251 });
  expect([...servidor.ficheiros]).toEqual([`anexos/${U2}/dela.pdf`]);
  for (const linhas of Object.values(servidor.linhas)) expect(linhas).toEqual([{ user_id: U2 }]);
  expect([...servidor.utilizadores]).toEqual([U2]);
  expect(servidor.ops.filter((o) => !o.startsWith('remove'))).toEqual([
    ...['anexos', 'nota_versoes', 'notas', 'pagamentos', 'licencas', 'recibos', 'dias', 'anos'].map((t) => `delete:${t}:user_id=${U1}`),
    `deleteUser:${U1}`,
  ]);
  // Os ficheiros saem antes das linhas, em lotes de 100.
  expect(servidor.ops.slice(0, 3)).toEqual(['remove:100', 'remove:100', 'remove:51']);
});

test('depois de apagada, o mesmo token já não serve: 401 e nada mais se mexe', async () => {
  const cabecalhos = { Authorization: `Bearer ${T1}` };
  expect((await pedir({ headers: cabecalhos })).status).toBe(200);
  const antes = servidor.ops.length;
  expect((await pedir({ headers: cabecalhos })).status).toBe(401);
  expect(servidor.ops).toHaveLength(antes);
});

test('exige uma sessão aberta com a palavra-passe há menos de 5 minutos (um token roubado não chega)', async () => {
  const tentar = async (token) => {
    const r = await pedir({ headers: { Authorization: `Bearer ${token}` } });
    return { status: r.status, corpo: await r.json() };
  };
  // Sessão antiga (renovada) sem amr, com amr de outro método ou com a palavra-passe há 10 minutos.
  for (const token of [jwt(U1, null), jwt(U1, []), jwt(U1, [{ method: 'otp', timestamp: agora() }]), jwt(U1, [{ method: 'password', timestamp: agora() - 600 }])]) {
    expect(await tentar(token)).toEqual({ status: 403, corpo: { erro: 'confirme outra vez a palavra-passe', codigo: 'reautenticar' } });
  }
  expect(servidor.ops).toEqual([]);
  expect(servidor.utilizadores.has(U1)).toBe(true);
  // Palavra-passe há 1 minuto (e um método anterior, de outra entrada): serve.
  expect((await tentar(jwt(U1, [{ method: 'otp', timestamp: agora() - 7200 }, { method: 'password', timestamp: agora() - 60 }]))).status).toBe(200);
});

test('um erro a meio responde 500 e não apaga o utilizador (repetir completa)', async () => {
  servidor.falhaTabela = 'notas';
  const r = await pedir({ headers: { Authorization: `Bearer ${T1}` } });
  expect(r.status).toBe(500);
  expect(servidor.ops.some((o) => o.startsWith('deleteUser'))).toBe(false);
  expect(servidor.utilizadores.has(U1)).toBe(true);
  servidor.falhaTabela = null;
  expect((await pedir({ headers: { Authorization: `Bearer ${T1}` } })).status).toBe(200);
  expect(servidor.utilizadores.has(U1)).toBe(false);
});
