# Instalar o Ponto

Este guia explica, passo a passo, como pôr o Ponto a funcionar com uma base de dados própria no Supabase.
Só é preciso fazer isto uma vez. Demora cerca de 20 minutos.

Nunca escreva neste repositório o endereço do projeto, a chave nem qualquer dado pessoal.

## 1. Criar o projeto no Supabase

1. Entre em supabase.com e crie uma conta (ou entre na que já tem).
2. Carregue em **New project**.
3. Dê um nome ao projeto, por exemplo `ponto`.
4. Escolha uma palavra-passe forte para a base de dados e guarde-a num gestor de palavras-passe.
5. Em **Region**, escolha uma região da União Europeia (por exemplo, Frankfurt ou Irlanda).
6. Carregue em **Create new project** e espere que fique pronto.

## 2. Criar as tabelas

1. No menu da esquerda, abra o **SQL Editor**.
2. Abra o ficheiro `supabase/schema.sql` deste repositório e copie todo o conteúdo.
3. Cole no SQL Editor e carregue em **Run**.
4. Deve aparecer "Success. No rows returned".

Se tiver de voltar a correr o ficheiro (por exemplo, depois de uma atualização), pode fazê-lo: os dados não se perdem.

O que este passo cria:

- as tabelas dos dias, anos, recibos, licenças, pagamentos, notas e anexos;
- regras para que cada conta só veja os seus próprios dados;
- notas, versões de notas e anexos só podem ser acrescentados, nunca alterados nem apagados;
- uma pasta privada de ficheiros chamada `anexos`.

## 3. Entrar com um código de 6 dígitos

O Ponto entra com um código enviado por email, e não com uma ligação. No iPhone, a app instalada não partilha a sessão com o Safari, por isso uma ligação não funcionaria.

1. No menu da esquerda, abra **Authentication** e depois **Sign In / Providers**.
2. Confirme que **Email** está ativo.
3. Em **Email OTP Length** (comprimento do código), escolha `6`.
4. Abra **Authentication** → **Emails** (ou **Email Templates**) → **Magic Link**.
5. Substitua o texto do email por um que mostre o código, por exemplo:

   ```html
   <h2>Código de entrada no Ponto</h2>
   <p>O seu código é: <strong>{{ .Token }}</strong></p>
   <p>Se não pediu este código, ignore este email.</p>
   ```

   O importante é ter `{{ .Token }}` e não ter `{{ .ConfirmationURL }}`.
6. Faça o mesmo no modelo **Confirm signup**, para o primeiro email também trazer o código.
7. Guarde.

## 4. Copiar o endereço e a chave pública

1. Abra **Project Settings** → **API** (ou **Data API** e **API Keys**).
2. Copie o **Project URL** (algo como `https://xxxxxxxx.supabase.co`).
3. Copie a chave pública. Nos projetos mais recentes chama-se **Publishable key** e começa por `sb_publishable_`; nos mais antigos chama-se **anon** / **public**. Qualquer uma serve.

A chave pública (`anon` ou `sb_publishable_…`) pode ficar no telemóvel. A chave `service_role` (ou **Secret key**, `sb_secret_…`) é secreta: nunca a copie para a app nem para o repositório.

## 5. Criar a sua conta

1. Abra o Ponto no navegador ou no iPhone. Se a app ainda não estiver publicada, faça primeiro o passo 8 e volte aqui.
2. No ecrã **Ligar ao Supabase**, cole o endereço e a chave do passo anterior.
3. Escreva o seu email e carregue em **Enviar código**.
4. Escreva o código de 6 dígitos que chegou por email.

A partir daqui, a conta existe e os dados ficam guardados no seu projeto.

## 6. Fechar a porta a contas novas

Depois de criar a sua conta, ninguém mais precisa de se registar.

1. Abra **Authentication** → **Sign In / Providers** (ou **Settings**).
2. Desligue **Allow new users to sign up**.
3. Guarde.

Pode continuar a entrar com a sua conta como antes.

## 7. Segredos no GitHub (pedido automático)

Um projeto gratuito do Supabase entra em pausa se ficar uma semana sem uso. Para o evitar, o repositório faz um pedido automático a cada 3 dias. Para isso precisa do endereço e da chave, guardados como segredos (nunca no código).

1. No GitHub, abra o repositório e vá a **Settings** → **Secrets and variables** → **Actions**.
2. Carregue em **New repository secret** e crie:
   - `SUPABASE_URL`, com o endereço do projeto;
   - `SUPABASE_ANON_KEY`, com a chave pública (`anon` ou `sb_publishable_…`).

## 8. Publicar a app (GitHub Pages)

1. No GitHub, abra **Settings** → **Pages**.
2. Em **Source**, escolha **Deploy from a branch**.
3. Escolha o ramo `main` e a pasta `/ (root)`. Guarde.
4. Ao fim de alguns minutos aparece o endereço da app. Abra-o no iPhone, no Safari, e use **Partilhar** → **Adicionar ao ecrã principal**.

## Se algo correr mal

- **Não chega o código:** veja a pasta de spam. O Supabase gratuito envia poucos emails por hora; espere alguns minutos e tente outra vez.
- **Chega uma ligação em vez de um código:** volte ao passo 3 e confirme que o modelo do email tem `{{ .Token }}`.
- **"Signups not allowed":** os registos já estão desligados (passo 6). Volte a ligá-los só enquanto cria a conta.
