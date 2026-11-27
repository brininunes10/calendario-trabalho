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

## 3. Criar a conta de entrada

O Ponto entra com email e palavra-passe. A app não tem registo: a conta cria-se uma só vez, no painel do Supabase.

1. No menu da esquerda, abra **Authentication** e depois **Sign In / Providers**.
2. Confirme que **Email** está ativo (deixe-o ativo).
3. Abra **Authentication** → **Users**.
4. Carregue em **Add user** e depois em **Create new user**.
5. Escreva o seu email e uma palavra-passe forte.
6. Marque **Auto Confirm User** (assim não é preciso confirmar por email).
7. Carregue em **Create user**.
8. Guarde a palavra-passe num gestor de palavras-passe (por exemplo, o das Palavras-passe do iPhone).

## 4. Copiar o endereço e a chave pública

1. Abra **Project Settings** → **API** (ou **Data API** e **API Keys**).
2. Copie o **Project URL** (algo como `https://xxxxxxxx.supabase.co`).
3. Copie a chave pública. Nos projetos mais recentes chama-se **Publishable key** e começa por `sb_publishable_`; nos mais antigos chama-se **anon** / **public**. Qualquer uma serve.

A chave pública (`anon` ou `sb_publishable_…`) pode ficar no telemóvel. A chave `service_role` (ou **Secret key**, `sb_secret_…`) é secreta: nunca a copie para a app nem para o repositório.

## 5. Entrar na app

1. Abra o Ponto no navegador ou no iPhone. Se a app ainda não estiver publicada, faça primeiro o passo 8 e volte aqui.
2. No ecrã **Ligar ao Supabase**, cole o endereço e a chave do passo anterior.
3. Escreva o email e a palavra-passe criados no passo 3 e carregue em **Entrar**.
4. Se o iPhone perguntar, aceite guardar a palavra-passe.

Para mudar a palavra-passe, volte a **Authentication** → **Users**, abra a conta e defina uma nova. A app não tem ecrã para isso.

## 6. Fechar a porta a contas novas

Como a conta já existe, ninguém mais precisa de se registar.

1. Abra **Authentication** → **Sign In / Providers** (ou **Settings**).
2. Desligue **Allow new users to sign up**.
3. Guarde.
4. Deixe o fornecedor **Email** ativo: sem ele a sua conta deixa de entrar.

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

- **"Email ou palavra-passe errados":** confirme o email e a palavra-passe criados no passo 3. Se não se lembra da palavra-passe, defina outra em **Authentication** → **Users**.
- **"Email not confirmed":** a conta foi criada sem **Auto Confirm User**. Em **Authentication** → **Users**, abra a conta e confirme-a, ou crie-a de novo com essa opção marcada.
- **"Signups not allowed":** os registos estão desligados (passo 6) e a app não regista contas. Crie a conta no painel (passo 3).
