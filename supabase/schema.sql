-- Calendário: esquema da base de dados (Supabase).
-- Colar tudo no SQL Editor e carregar em "Run". Pode correr-se outra vez sem perder dados.
-- Não contém dados: só tabelas, regras de acesso (RLS) e triggers.
--
-- Cada linha pertence a uma pessoa (user_id) e só essa pessoa a vê ou altera.
-- Notas, versões de notas e anexos são um registo: só se acrescentam linhas,
-- nunca se alteram nem apagam (nem pela app, nem por pedidos diretos à API).

-- ---------------------------------------------------------------------------
-- Tabelas editáveis (ganha a alteração mais recente: o aparelho envia atualizado_em)
-- ---------------------------------------------------------------------------

create table if not exists public.anos (
  user_id uuid not null default auth.uid(),
  ano int not null check (ano between 2000 and 2100),
  inicio date not null,
  dias_ferias int not null default 22 check (dias_ferias >= 0),
  ferias_transitadas int not null default 0,
  valor_diario_cent int check (valor_diario_cent >= 0),
  carnaval bool not null default true,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, ano)
);

create table if not exists public.dias (
  user_id uuid not null default auth.uid(),
  data date not null,
  tipo text not null check (tipo in ('trabalho', 'ferias', 'licenca', 'feriado', 'falta')),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, data)
);

create table if not exists public.recibos (
  user_id uuid not null default auth.uid(),
  ano int not null check (ano between 2000 and 2100),
  mes int not null check (mes between 1 and 12),
  dias_pagos int not null check (dias_pagos >= 0),
  valor_cent int check (valor_cent >= 0),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, ano, mes)
);

create table if not exists public.licencas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  inicio date not null,
  fim date not null,
  descricao text not null default '',
  atualizado_em timestamptz not null default now(),
  check (fim >= inicio)
);

create table if not exists public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  data date not null,
  descricao text not null default '',
  dias int not null default 0 check (dias >= 0),
  valor_cent int not null,
  -- Sem chave estrangeira: uma licença pode ser apagada sem perder o pagamento.
  licenca_id uuid,
  atualizado_em timestamptz not null default now()
);

-- Apagar uma linha editável é marcá-la (apagado = true, com a hora em atualizado_em).
-- Assim a regra "ganha a mais recente" vale também para apagar: uma edição antiga
-- enviada depois não faz voltar uma linha apagada mais tarde. A app ignora as marcadas.
-- (Em "alter table" para também chegar a bases criadas antes desta coluna.)
alter table public.anos add column if not exists apagado bool not null default false;
alter table public.dias add column if not exists apagado bool not null default false;
alter table public.recibos add column if not exists apagado bool not null default false;
alter table public.licencas add column if not exists apagado bool not null default false;
alter table public.pagamentos add column if not exists apagado bool not null default false;

-- Concelho do ano (id de src/logica/concelhos.js, ex.: 'porto'), para o feriado municipal.
-- Sem concelho (null) não se conta feriado municipal.
alter table public.anos add column if not exists concelho text;

-- Meio dia de férias ou de falta: o resto do dia é trabalho (conta para o subsídio).
alter table public.dias add column if not exists meio bool not null default false;

-- Horário normal do ano (banco de horas a partir das notas). Sem horário (null), não se conta.
alter table public.anos add column if not exists hora_entrada time;
alter table public.anos add column if not exists hora_saida time;
-- Tempo de almoço (minutos), o valor por omissão das notas «Trabalho no almoço».
alter table public.anos add column if not exists almoco_min int check (almoco_min between 0 and 600);

-- ---------------------------------------------------------------------------
-- Tabelas só de inserção (registo)
-- ---------------------------------------------------------------------------

create table if not exists public.notas (
  id uuid primary key,                       -- gerado no aparelho
  user_id uuid not null default auth.uid(),
  criada_em timestamptz not null default now(),   -- imposta pelo servidor (trigger)
  criada_no_aparelho timestamptz,
  unique (id, user_id)                       -- alvo da chave composta abaixo
);

create table if not exists public.nota_versoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  nota_id uuid not null,
  versao int not null default 1,             -- imposta pelo servidor (trigger)
  data date not null,
  tipo text not null check (tipo in ('saida_antecipada', 'entrada_tardia', 'consulta', 'indicacao_chefia', 'outro', 'horas_a_mais', 'almoco')),
  hora_entrada time,
  hora_saida time,
  pessoa text,
  texto text not null default '',
  arquivada bool not null default false,
  anexos_ocultos uuid[] not null default '{}',
  criada_em timestamptz not null default now(),   -- imposta pelo servidor (trigger)
  criada_no_aparelho timestamptz,
  unique (nota_id, versao),
  unique (id, nota_id, user_id),             -- alvo da chave composta dos anexos
  -- A versão tem de pertencer à mesma pessoa que a nota.
  foreign key (nota_id, user_id) references public.notas (id, user_id)
);

-- Tipos "horas_a_mais" e "almoco" (banco de horas): a regra é refeita para chegar também a bases criadas antes.
-- minutos: o tempo de trabalho no almoço (só nas notas desse tipo).
alter table public.nota_versoes add column if not exists minutos int check (minutos between 1 and 600);
alter table public.nota_versoes drop constraint if exists nota_versoes_tipo_check;
alter table public.nota_versoes add constraint nota_versoes_tipo_check
  check (tipo in ('saida_antecipada', 'entrada_tardia', 'consulta', 'indicacao_chefia', 'outro', 'horas_a_mais', 'almoco'));

create table if not exists public.anexos (
  id uuid primary key,                       -- gerado no aparelho
  user_id uuid not null default auth.uid(),
  nota_id uuid,
  versao_id uuid,                            -- id da versão (nota_versoes.id) em que foi acrescentado
  recibo_ano int,
  recibo_mes int check (recibo_mes between 1 and 12),
  licenca_id uuid,                           -- sem chave estrangeira: a licença pode ser apagada
  pagamento_id uuid,                         -- idem
  caminho text not null,
  nome text not null,
  tipo_mime text not null,
  tamanho int not null check (tamanho >= 0),
  criado_em timestamptz not null default now(),   -- imposta pelo servidor (trigger)
  criado_no_aparelho timestamptz,
  foreign key (nota_id, user_id) references public.notas (id, user_id),
  -- A versão tem de ser dessa nota e da mesma pessoa. Usa-se o id (gerado no
  -- aparelho) e não o número, que só o servidor conhece.
  foreign key (versao_id, nota_id, user_id) references public.nota_versoes (id, nota_id, user_id),
  -- Pertence a exatamente uma coisa: nota (+ versao_id), recibo (ano + mês), licença ou pagamento.
  check (num_nonnulls(nota_id, recibo_ano, licenca_id, pagamento_id) = 1),
  check ((nota_id is null) = (versao_id is null)),
  check ((recibo_ano is null) = (recibo_mes is null)),
  -- O ficheiro fica na pasta da própria pessoa: <user_id>/<uuid>.<extensão>
  -- (sem o nome original, que fica em "nome": o Storage recusa acentos no caminho)
  check (split_part(caminho, '/', 1) = user_id::text)
);

-- Índices para as chaves estrangeiras (sugestão do verificador do Supabase).
create index if not exists nota_versoes_nota_user_idx on public.nota_versoes (nota_id, user_id);
create index if not exists anexos_nota_user_idx on public.anexos (nota_id, user_id);
create index if not exists anexos_versao_nota_user_idx on public.anexos (versao_id, nota_id, user_id);

-- Cada linha é de uma conta que existe: apagar a conta (auth.users) apaga as suas linhas em todas as
-- tabelas, na mesma transação. E um envio atrasado (o token de acesso ainda vale até expirar, até uma
-- hora depois) falha em vez de criar linhas sem dono. "not valid": bases antigas com linhas de contas
-- já apagadas à mão aceitam a regra na mesma (só vale para linhas novas e para apagar).
do $$
declare
  t text;
begin
  foreach t in array array['anos', 'dias', 'recibos', 'licencas', 'pagamentos', 'notas', 'nota_versoes', 'anexos'] loop
    if not exists (select 1 from pg_constraint where conname = t || '_user_fk' and conrelid = format('public.%I', t)::regclass) then
      execute format('alter table public.%I add constraint %I foreign key (user_id) references auth.users (id) on delete cascade not valid', t, t || '_user_fk');
    end if;
  end loop;
end $$;
-- Índices para apagar em cascata sem ler a tabela toda (nas outras, a chave primária já começa por user_id).
create index if not exists licencas_user_idx on public.licencas (user_id);
create index if not exists pagamentos_user_idx on public.pagamentos (user_id);
create index if not exists notas_user_idx on public.notas (user_id);
create index if not exists nota_versoes_user_idx on public.nota_versoes (user_id);
create index if not exists anexos_user_idx on public.anexos (user_id);

-- ---------------------------------------------------------------------------
-- Triggers: hora do servidor e número da versão
-- ---------------------------------------------------------------------------
-- Correm com os direitos de quem insere (security invoker). Chega: a chave
-- composta (nota_id, user_id) garante que todas as versões de uma nota são da
-- mesma pessoa, por isso o RLS deixa ver todas ao calcular o máximo.

create or replace function public.ponto_hora_servidor() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'anexos' then
    new.criado_em := now();
  else
    new.criada_em := now();
  end if;
  return new;
end $$;

create or replace function public.ponto_nova_versao() returns trigger
language plpgsql set search_path = public as $$
begin
  new.criada_em := now();
  -- A nota tem de existir e ser da própria pessoa (o RLS só deixa ver as suas).
  -- Verifica-se já aqui para o erro ser claro, antes do cálculo da versão.
  if not exists (select 1 from public.notas n where n.id = new.nota_id) then
    raise exception 'nota inexistente: %', new.nota_id using errcode = 'foreign_key_violation';
  end if;
  -- Duas versões da mesma nota ao mesmo tempo esperam uma pela outra.
  perform pg_advisory_xact_lock(hashtext(new.nota_id::text));
  select coalesce(max(v.versao), 0) + 1 into new.versao
    from public.nota_versoes v where v.nota_id = new.nota_id;
  return new;
end $$;

drop trigger if exists hora_servidor on public.notas;
create trigger hora_servidor before insert on public.notas
  for each row execute function public.ponto_hora_servidor();

drop trigger if exists hora_servidor on public.anexos;
create trigger hora_servidor before insert on public.anexos
  for each row execute function public.ponto_hora_servidor();

drop trigger if exists nova_versao on public.nota_versoes;
create trigger nova_versao before insert on public.nota_versoes
  for each row execute function public.ponto_nova_versao();

revoke all on function public.ponto_hora_servidor() from public, anon, authenticated;
revoke all on function public.ponto_nova_versao() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Permissões e regras de acesso (RLS)
-- ---------------------------------------------------------------------------
-- O Supabase dá, por omissão, todas as permissões aos papéis anon e authenticated.
-- Aqui tiram-se todas e devolve-se só o necessário. TRUNCATE nunca: ignora o RLS.

do $$
declare
  t text;
begin
  -- Editáveis: ler, inserir e alterar as próprias linhas. Sem DELETE: apagar é marcar
  -- (coluna apagado); apagar de vez a marca faria voltar uma edição mais antiga.
  foreach t in array array['anos', 'dias', 'recibos', 'licencas', 'pagamentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('drop policy if exists ler on public.%I', t);
    execute format('drop policy if exists inserir on public.%I', t);
    execute format('drop policy if exists alterar on public.%I', t);
    execute format('drop policy if exists apagar on public.%I', t);
    execute format('create policy ler on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy inserir on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy alterar on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;

  -- Só inserção: ler e inserir as próprias linhas. Sem UPDATE, DELETE nem TRUNCATE.
  -- Reenviar a mesma linha (mesmo id) com "on conflict do nothing" não cria outra.
  foreach t in array array['notas', 'nota_versoes', 'anexos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert on public.%I to authenticated', t);
    execute format('drop policy if exists ler on public.%I', t);
    execute format('drop policy if exists inserir on public.%I', t);
    execute format('create policy ler on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy inserir on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Ficheiros: bucket privado "anexos", caminho <user_id>/<uuid>.<extensão>
-- ---------------------------------------------------------------------------
-- Só regras de inserir e ler, na própria pasta. Sem substituir nem apagar.

insert into storage.buckets (id, name, public) values ('anexos', 'anexos', false)
  on conflict do nothing;

drop policy if exists ponto_anexos_inserir on storage.objects;
create policy ponto_anexos_inserir on storage.objects for insert to authenticated
  with check (bucket_id = 'anexos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists ponto_anexos_ler on storage.objects;
create policy ponto_anexos_ler on storage.objects for select to authenticated
  using (bucket_id = 'anexos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- Lembretes (notificações): uma inscrição por aparelho, criada na app (Definições → Lembretes).
-- A Edge Function "lembretes" lê-as com a chave de serviço e manda as notificações às 19:00.
-- O endpoint e as chaves são do serviço de notificações do navegador (Apple, Google, Mozilla).
-- ---------------------------------------------------------------------------

create table if not exists public.lembretes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  recibo bool not null default true,
  recibo_dia int not null default 20 check (recibo_dia between 1 and 28),
  transitadas bool not null default true,
  ferias bool not null default true,
  criado_em timestamptz not null default now(),
  unique (user_id, endpoint)
);
create index if not exists lembretes_user_idx on public.lembretes (user_id);

-- Que lembrete já foi enviado a que inscrição (para não repetir). Só a Edge Function lhe mexe.
create table if not exists public.lembretes_enviados (
  lembrete_id uuid not null references public.lembretes (id) on delete cascade,
  chave text not null,
  enviado_em timestamptz not null default now(),
  primary key (lembrete_id, chave)
);

alter table public.lembretes enable row level security;
revoke all on public.lembretes from public, anon, authenticated;
grant select, insert, update, delete on public.lembretes to authenticated;
drop policy if exists ler on public.lembretes;
drop policy if exists inserir on public.lembretes;
drop policy if exists alterar on public.lembretes;
drop policy if exists apagar on public.lembretes;
create policy ler on public.lembretes for select to authenticated using (user_id = (select auth.uid()));
create policy inserir on public.lembretes for insert to authenticated with check (user_id = (select auth.uid()));
create policy alterar on public.lembretes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy apagar on public.lembretes for delete to authenticated using (user_id = (select auth.uid()));

alter table public.lembretes_enviados enable row level security;
revoke all on public.lembretes_enviados from public, anon, authenticated;

-- Chaves da função "lembretes" guardadas no Vault (VAPID_PUBLICA, VAPID_PRIVADA, VAPID_CONTACTO,
-- LEMBRETES_SEGREDO). Só a chave de serviço (a função) as pode ler.
create or replace function public.lembretes_segredos()
returns table (nome text, valor text)
language sql
security definer
set search_path = ''
as $$
  select name::text, decrypted_secret::text from vault.decrypted_secrets
  where name in ('VAPID_PUBLICA', 'VAPID_PRIVADA', 'VAPID_CONTACTO', 'LEMBRETES_SEGREDO');
$$;
revoke all on function public.lembretes_segredos() from public, anon, authenticated;
grant execute on function public.lembretes_segredos() to service_role;
