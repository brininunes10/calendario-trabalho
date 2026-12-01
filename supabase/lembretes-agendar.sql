-- Lembretes: chamar a Edge Function "lembretes" de hora a hora (ela só envia às 19:00 de Lisboa,
-- também na mudança de hora). Correr uma vez no SQL Editor, depois de publicar a função.
-- Substitua <ENDERECO-DO-PROJETO> (ex.: https://abcdefgh.supabase.co) e <SEGREDO> (uma frase longa e
-- aleatória; a função lê-a do Vault com o nome LEMBRETES_SEGREDO). Ver docs/instalar.md, passo 3.7.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- O segredo fica no Vault (cifrado), não no texto da tarefa.
select vault.create_secret('<SEGREDO>', 'LEMBRETES_SEGREDO', 'Cabeçalho x-lembretes-segredo da função lembretes');

select cron.schedule(
  'lembretes',
  '0 * * * *',
  $$
  select net.http_post(
    url := '<ENDERECO-DO-PROJETO>/functions/v1/lembretes',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-lembretes-segredo', (select decrypted_secret from vault.decrypted_secrets where name = 'LEMBRETES_SEGREDO')
    ),
    body := '{}'::jsonb
  );
  $$
);
