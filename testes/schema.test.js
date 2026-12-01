import { test, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

// Esquema sob teste. Antes dele, imita-se o mínimo do Supabase:
// papéis, auth.uid(), esquema storage e as permissões por omissão.
const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');

const STUBS = `
create role authenticated nologin;
create role anon nologin;
create role service_role nologin;

-- Vault (só a vista das chaves decifradas, para a função lembretes_segredos).
create schema vault;
create table vault.decrypted_secrets (name text primary key, decrypted_secret text);

create schema auth;
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('teste.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
-- Contas (A e B; C é criada e apagada num teste).
create table auth.users (id uuid primary key);
insert into auth.users (id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
grant execute on function auth.uid() to authenticated, anon;

create schema storage;
create table storage.buckets (id text primary key, name text, public bool);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text, name text, owner uuid default auth.uid()
);
create function storage.foldername(name text) returns text[] language sql immutable
  as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated, anon;
grant all on storage.objects, storage.buckets to authenticated, anon;

-- Como no Supabase: tudo o que se cria em public fica com todas as permissões para estes papéis.
grant usage on schema public to authenticated, anon;
alter default privileges in schema public grant all on tables to authenticated, anon;
alter default privileges in schema public grant all on functions to authenticated, anon;
alter default privileges in schema public grant all on sequences to authenticated, anon;
`;

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
let db;

// Corre `fn` como utilizador autenticado `uid` e volta sempre ao papel original.
async function como(uid, fn) {
  await db.exec(`set role authenticated; set teste.uid = '${uid}';`);
  try { return await fn(); }
  finally { await db.exec(`reset role; reset teste.uid;`); }
}
const q = (sql, params) => db.query(sql, params).then((r) => r.rows);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
});

test('aplica o esquema', async () => {
  await db.exec(schema);
});

test('só vê as próprias linhas', async () => {
  await como(A, () => q(`insert into dias (data, tipo, atualizado_em) values ('2026-03-02', 'ferias', now())`));
  expect(await como(A, () => q(`select * from dias`))).toHaveLength(1);
  expect(await como(B, () => q(`select * from dias`))).toHaveLength(0);
  const [linha] = await como(A, () => q(`select user_id from dias`));
  expect(linha.user_id).toBe(A);
});

test('não se pode inserir em nome de outra pessoa', async () => {
  await expect(como(B, () => q(`insert into dias (user_id, data, tipo) values ($1, '2026-03-03', 'falta')`, [A])))
    .rejects.toThrow(/row-level security/);
});

test('dias só aceita tipos guardáveis', async () => {
  await expect(como(A, () => q(`insert into dias (data, tipo) values ('2026-03-04', 'fim_de_semana')`)))
    .rejects.toThrow(/check constraint/);
});

test('dias aceita upsert; apagar é marcar e delete é recusado', async () => {
  const upsert = (tipo) => q(
    `insert into dias (data, tipo, atualizado_em) values ('2026-03-05', $1, now())
     on conflict (user_id, data) do update set tipo = excluded.tipo, atualizado_em = excluded.atualizado_em`, [tipo]);
  await como(A, async () => {
    await upsert('ferias');
    await upsert('falta');
    expect(await q(`select tipo from dias where data = '2026-03-05'`)).toEqual([{ tipo: 'falta' }]);
    expect(await q(`select apagado from dias where data = '2026-03-05'`)).toEqual([{ apagado: false }]);
    await q(`update dias set apagado = true, atualizado_em = now() where data = '2026-03-05'`);
    expect(await q(`select apagado from dias where data = '2026-03-05'`)).toEqual([{ apagado: true }]);
    await expect(q(`delete from dias where data = '2026-03-05'`)).rejects.toThrow(/permission denied/);
  });
  // B não apaga nem altera as linhas de A
  await expect(como(B, () => q(`delete from dias`))).rejects.toThrow(/permission denied/);
  await como(B, () => q(`update dias set tipo = 'falta'`));
  expect(await como(A, () => q(`select data::text, tipo, apagado from dias order by data`))).toEqual([
    { data: '2026-03-02', tipo: 'ferias', apagado: false },
    { data: '2026-03-05', tipo: 'falta', apagado: true },
  ]);
});

test('ninguém pode esvaziar tabelas com truncate', async () => {
  await expect(como(A, () => q(`truncate dias`))).rejects.toThrow(/permission denied/);
});

const N1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const novaVersao = (id, extra = {}) => q(
  `insert into nota_versoes (id, nota_id, versao, data, tipo, texto, criada_em, criada_no_aparelho)
   values (coalesce($1::uuid, gen_random_uuid()), $2, 1, '2026-03-02', 'consulta', $3, $4, now())
   on conflict (id) do nothing returning *`,
  [id, extra.nota ?? N1, extra.texto ?? 'texto', extra.criada ?? '2000-01-01T00:00:00Z']);

test('criada_em é a do servidor', async () => {
  const [nota] = await como(A, () => q(
    `insert into notas (id, criada_em, criada_no_aparelho) values ($1, '2000-01-01', '2026-03-02T10:00:00Z') returning *`, [N1]));
  expect(nota.criada_em.getFullYear()).toBeGreaterThanOrEqual(2026);
  expect(nota.criada_no_aparelho.toISOString()).toBe('2026-03-02T10:00:00.000Z');
  const [v] = await como(A, () => novaVersao(null));
  expect(v.criada_em.getFullYear()).toBeGreaterThanOrEqual(2026);
});

test('versao atribuída pelo servidor', async () => {
  await como(A, () => novaVersao(null, { texto: 'segunda' }));
  const linhas = await como(A, () => q(`select versao, texto from nota_versoes where nota_id = $1 order by versao`, [N1]));
  expect(linhas.map((l) => l.versao)).toEqual([1, 2]);
  expect(linhas[1].texto).toBe('segunda');
});

test('reenviar a mesma versão (mesmo id) não cria outra', async () => {
  const id = 'bbbbbbbb-0000-4000-8000-000000000001';
  await como(A, async () => {
    const primeira = await novaVersao(id, { texto: 'fila' });
    const repetida = await novaVersao(id, { texto: 'fila' });
    expect(primeira).toHaveLength(1);
    expect(repetida).toHaveLength(0);
    await q(`insert into nota_versoes (id, nota_id, data, tipo) values ($1, $2, '2026-03-02', 'consulta') on conflict do nothing`, [id, N1]);
    await q(`insert into notas (id) values ($1) on conflict do nothing`, [N1]);
    expect(await q(`select * from nota_versoes where id = $1`, [id])).toHaveLength(1);
    expect(await q(`select versao from nota_versoes where nota_id = $1 order by versao`, [N1])).toEqual([{ versao: 1 }, { versao: 2 }, { versao: 3 }]);
    expect(await q(`select * from notas`)).toHaveLength(1);
  });
});

test('nota_versoes não aceita update nem delete', async () => {
  await como(A, async () => {
    await expect(q(`update nota_versoes set texto = 'mudado'`)).rejects.toThrow(/permission denied/);
    await expect(q(`delete from nota_versoes`)).rejects.toThrow(/permission denied/);
    await expect(q(`update notas set criada_em = now()`)).rejects.toThrow(/permission denied/);
    await expect(q(`delete from notas`)).rejects.toThrow(/permission denied/);
    await expect(q(`truncate nota_versoes`)).rejects.toThrow(/permission denied/);
  });
});

test('outra pessoa não vê nem acrescenta versões às notas de A', async () => {
  expect(await como(B, () => q(`select * from notas`))).toHaveLength(0);
  expect(await como(B, () => q(`select * from nota_versoes`))).toHaveLength(0);
  await expect(como(B, () => novaVersao(null))).rejects.toThrow(/nota inexistente/);
  await expect(como(B, () => q(`insert into nota_versoes (user_id, nota_id, data, tipo) values ($1, $2, '2026-03-02', 'outro')`, [A, N1])))
    .rejects.toThrow(/nota inexistente|row-level security/);
});

const V3 = 'bbbbbbbb-0000-4000-8000-000000000001'; // versão 3 de N1 (teste do reenvio)
const N2 = 'aaaaaaaa-0000-4000-8000-000000000002';

test('upsert com do update em nota_versoes é recusado', async () => {
  await como(A, async () => {
    await expect(q(`insert into nota_versoes (id, nota_id, data, tipo, texto) values ($1, $2, '2026-03-02', 'consulta', 'novo')
                    on conflict (id) do update set texto = excluded.texto`, [V3, N1])).rejects.toThrow(/permission denied/);
    expect(await q(`select texto from nota_versoes where id = $1`, [V3])).toEqual([{ texto: 'fila' }]);
  });
});

test('anexo de nota: só na própria nota e com uma versão dessa nota', async () => {
  const anexo = (nota, versao, uid) => q(
    `insert into anexos (id, nota_id, versao_id, caminho, nome, tipo_mime, tamanho)
     values (gen_random_uuid(), $1, $2, $3 || '/x-a.jpg', 'a.jpg', 'image/jpeg', 1)`, [nota, versao, uid]);
  // B não acrescenta anexos à nota de A (nem com a própria pasta, nem fingindo ser A)
  await expect(como(B, () => anexo(N1, V3, B))).rejects.toThrow(/foreign key/);
  await expect(como(B, () => q(`insert into anexos (id, user_id, nota_id, versao_id, caminho, nome, tipo_mime, tamanho)
     values (gen_random_uuid(), $1, $2, $3, $4, 'a.jpg', 'image/jpeg', 1)`, [A, N1, V3, `${A}/x-a.jpg`]))).rejects.toThrow(/row-level security/);
  await como(A, async () => {
    await q(`insert into notas (id) values ($1)`, [N2]);
    // versão de outra nota
    await expect(anexo(N2, V3, A)).rejects.toThrow(/foreign key/);
    // versão que não existe
    await expect(anexo(N1, gen(), A)).rejects.toThrow(/foreign key/);
    // nota sem versão
    await expect(anexo(N1, null, A)).rejects.toThrow(/check constraint/);
  });
});
const gen = () => crypto.randomUUID();

test('anexos só inserção', async () => {
  const id = 'cccccccc-0000-4000-8000-000000000001';
  const inserir = () => q(
    `insert into anexos (id, nota_id, versao_id, caminho, nome, tipo_mime, tamanho, criado_em, criado_no_aparelho)
     values ($1, $2, $4, $3, 'baixa.pdf', 'application/pdf', 1234, '2000-01-01', now()) on conflict (id) do nothing returning *`,
    [id, N1, `${A}/${id}.pdf`, V3]);
  await como(A, async () => {
    const [a] = await inserir();
    expect(a.criado_em.getFullYear()).toBeGreaterThanOrEqual(2026);
    expect(await inserir()).toHaveLength(0);
    expect(await q(`select * from anexos`)).toHaveLength(1);
    await expect(q(`update anexos set nome = 'x'`)).rejects.toThrow(/permission denied/);
    await expect(q(`delete from anexos`)).rejects.toThrow(/permission denied/);
    // caminho tem de ficar na pasta da própria pessoa
    await expect(q(`insert into anexos (id, recibo_ano, recibo_mes, caminho, nome, tipo_mime, tamanho)
                    values (gen_random_uuid(), 2026, 3, $1, 'r.pdf', 'application/pdf', 1)`, [`${B}/x-r.pdf`])).rejects.toThrow(/check constraint/);
  });
  expect(await como(B, () => q(`select * from anexos`))).toHaveLength(0);
});

test('anon não lê nada', async () => {
  await db.exec(`set role anon`);
  try {
    await expect(q(`select * from dias`)).rejects.toThrow(/permission denied/);
    await expect(q(`select * from nota_versoes`)).rejects.toThrow(/permission denied/);
  } finally { await db.exec(`reset role`); }
});

test('tabelas editáveis: cada pessoa só mexe nas suas', async () => {
  await como(A, async () => {
    await q(`insert into anos (ano, inicio, dias_ferias, ferias_transitadas, valor_diario_cent, carnaval, atualizado_em)
             values (2026, '2026-03-02', 22, 0, 5345, true, now())`);
    await q(`insert into recibos (ano, mes, dias_pagos, valor_cent) values (2026, 3, 22, 120000)`);
    const [l] = await q(`insert into licencas (id, inicio, fim, descricao) values (gen_random_uuid(), '2026-05-04', '2026-05-29', 'x') returning id`);
    await q(`insert into pagamentos (id, data, descricao, dias, valor_cent, licenca_id) values (gen_random_uuid(), '2026-06-01', 'y', 3, 1000, $1)`, [l.id]);
    await q(`update recibos set dias_pagos = 21 where ano = 2026 and mes = 3`);
    await expect(q(`insert into recibos (ano, mes, dias_pagos) values (2026, 13, 1)`)).rejects.toThrow(/check constraint/);
  });
  await como(B, async () => {
    for (const t of ['anos', 'recibos', 'licencas', 'pagamentos']) expect(await q(`select * from ${t}`)).toHaveLength(0);
  });
  await como(A, async () => {
    expect(await q(`select dias_pagos from recibos`)).toEqual([{ dias_pagos: 21 }]);
    for (const t of ['anos', 'recibos', 'licencas', 'pagamentos']) {
      await expect(q(`delete from ${t}`)).rejects.toThrow(/permission denied/);
      await q(`update ${t} set apagado = true`);
      expect(await q(`select apagado from ${t}`)).toEqual([{ apagado: true }]);
    }
  });
});

test('anos: concelho opcional (texto), só para a própria pessoa', async () => {
  await como(A, async () => {
    await q(`insert into anos (ano, inicio, concelho) values (2027, '2027-01-01', 'porto')`);
    await q(`insert into anos (ano, inicio) values (2028, '2028-01-01')`);
    expect(await q(`select ano, concelho from anos where ano > 2026 order by ano`)).toEqual([
      { ano: 2027, concelho: 'porto' }, { ano: 2028, concelho: null },
    ]);
    await q(`update anos set concelho = 'lisboa' where ano = 2028`);
    expect(await q(`select concelho from anos where ano = 2028`)).toEqual([{ concelho: 'lisboa' }]);
  });
  await como(B, async () => expect(await q(`select * from anos where ano > 2026`)).toHaveLength(0));
});

test('base antiga, sem a coluna concelho: o esquema acrescenta-a sem perder linhas', async () => {
  const velha = new PGlite();
  await velha.exec(STUBS);
  await velha.exec(`create table public.anos (
    user_id uuid not null, ano int not null, inicio date not null, dias_ferias int not null default 22,
    ferias_transitadas int not null default 0, valor_diario_cent int, carnaval bool not null default true,
    atualizado_em timestamptz not null default now(), primary key (user_id, ano));
    insert into public.anos (user_id, ano, inicio) values ('${A}', 2026, '2026-03-02');`);
  await velha.exec(schema);
  expect((await velha.query(`select ano, concelho from public.anos`)).rows).toEqual([{ ano: 2026, concelho: null }]);
  await velha.close();
});

test('bucket anexos é privado e só se escreve e lê na própria pasta', async () => {
  expect(await q(`select id, public from storage.buckets where id = 'anexos'`)).toEqual([{ id: 'anexos', public: false }]);
  await como(A, async () => {
    await q(`insert into storage.objects (bucket_id, name) values ('anexos', $1)`, [`${A}/u-a.pdf`]);
    await expect(q(`insert into storage.objects (bucket_id, name) values ('anexos', $1)`, [`${B}/u-b.pdf`])).rejects.toThrow(/row-level security/);
    await expect(q(`insert into storage.objects (bucket_id, name) values ('outro', $1)`, [`${A}/u-c.pdf`])).rejects.toThrow(/row-level security/);
    expect(await q(`select name from storage.objects`)).toHaveLength(1);
    // sem regras de update/delete: nada muda
    await q(`update storage.objects set name = 'x'`);
    await q(`delete from storage.objects`);
    expect(await q(`select name from storage.objects`)).toEqual([{ name: `${A}/u-a.pdf` }]);
  });
  expect(await como(B, () => q(`select * from storage.objects`))).toHaveLength(0);
});

test('o esquema pode correr outra vez sem erro', async () => {
  await db.exec(schema);
  expect(await como(A, () => q(`select versao from nota_versoes where nota_id = $1`, [N1]))).toHaveLength(3);
});

test('apagar o utilizador apaga as suas linhas em todas as tabelas (cascata) e nada mais', async () => {
  const C = '33333333-3333-4333-8333-333333333333';
  const NC = 'dddddddd-0000-4000-8000-000000000001';
  const VC = 'dddddddd-0000-4000-8000-000000000002';
  await q(`insert into auth.users (id) values ($1)`, [C]);
  const tabelas = ['anos', 'dias', 'recibos', 'licencas', 'pagamentos', 'notas', 'nota_versoes', 'anexos'];
  const contar = async (uid) => Object.fromEntries(await Promise.all(tabelas.map(async (t) => [t, (await q(`select count(*)::int n from public.${t} where user_id = $1`, [uid]))[0].n])));
  const antesA = await contar(A);
  await como(C, async () => {
    await q(`insert into anos (ano, inicio) values (2026, '2026-01-01')`);
    await q(`insert into dias (data, tipo) values ('2026-03-02', 'ferias')`);
    await q(`insert into recibos (ano, mes, dias_pagos) values (2026, 3, 20)`);
    await q(`insert into licencas (inicio, fim) values ('2026-05-04', '2026-05-08')`);
    await q(`insert into pagamentos (data, valor_cent) values ('2026-06-01', 1200)`);
    await q(`insert into notas (id) values ($1)`, [NC]);
    await q(`insert into nota_versoes (id, nota_id, data, tipo) values ($1, $2, '2026-03-02', 'outro')`, [VC, NC]);
    await q(`insert into anexos (id, nota_id, versao_id, caminho, nome, tipo_mime, tamanho) values (gen_random_uuid(), $1, $2, $3, 'a.pdf', 'application/pdf', 1)`, [NC, VC, `${C}/x.pdf`]);
  });
  expect(Object.values(await contar(C))).toEqual(tabelas.map(() => 1));
  await q(`delete from auth.users where id = $1`, [C]);
  expect(Object.values(await contar(C))).toEqual(tabelas.map(() => 0));
  expect(await contar(A)).toEqual(antesA);

  // O token de acesso ainda é válido até expirar: um envio atrasado já não cria linhas sem dono.
  await expect(como(C, () => q(`insert into dias (data, tipo) values ('2026-03-03', 'falta')`))).rejects.toThrow(/foreign key/);
  await expect(como(C, () => q(`insert into notas (id) values (gen_random_uuid())`))).rejects.toThrow(/foreign key/);
});

test('base com linhas de uma conta já apagada à mão: o esquema corre na mesma e não as perde', async () => {
  const velha = new PGlite();
  await velha.exec(STUBS);
  await velha.exec(`create table public.dias (user_id uuid not null, data date not null, tipo text not null,
    atualizado_em timestamptz not null default now(), primary key (user_id, data));
    insert into public.dias (user_id, data, tipo) values ('44444444-4444-4444-8444-444444444444', '2026-03-02', 'ferias');`);
  await velha.exec(schema);
  await velha.exec(schema);
  expect((await velha.query(`select count(*)::int n from public.dias`)).rows).toEqual([{ n: 1 }]);
  expect((await velha.query(`select conname from pg_constraint where conname = 'dias_user_fk'`)).rows).toHaveLength(1);
  await velha.close();
});

test('lembretes: cada conta só vê as suas inscrições; as chaves do Vault só a função de serviço lê', async () => {
  const A = '11111111-1111-4111-8111-111111111111';
  const B = '22222222-2222-4222-8222-222222222222';
  await db.exec(`insert into vault.decrypted_secrets values ('VAPID_PRIVADA', 'segredo'), ('OUTRA', 'x') on conflict do nothing`);
  const como = async (uid, sql) => {
    await db.exec(`set role authenticated; select set_config('teste.uid', '${uid}', false);`);
    try { return await db.query(sql); } finally { await db.exec('reset role'); }
  };
  await como(A, `insert into public.lembretes (endpoint, p256dh, auth) values ('https://push/a', 'p', 'a')`);
  expect((await como(B, 'select * from public.lembretes')).rows).toHaveLength(0);
  expect((await como(A, 'select recibo, recibo_dia, transitadas, ferias from public.lembretes')).rows).toEqual([{ recibo: true, recibo_dia: 20, transitadas: true, ferias: true }]);
  await expect(como(A, `insert into public.lembretes (user_id, endpoint, p256dh, auth) values ('${B}', 'https://push/b', 'p', 'a')`)).rejects.toThrow();
  await expect(como(A, 'select * from public.lembretes_enviados')).rejects.toThrow();
  await expect(como(A, 'select * from public.lembretes_segredos()')).rejects.toThrow();
  await db.exec('set role service_role');
  try {
    expect((await db.query('select * from public.lembretes_segredos()')).rows).toEqual([{ nome: 'VAPID_PRIVADA', valor: 'segredo' }]);
  } finally { await db.exec('reset role'); }
});
