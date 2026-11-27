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

## 5. Fechar a porta a contas novas

Como a conta já existe, ninguém mais precisa de se registar.

1. Abra **Authentication** → **Sign In / Providers** (ou **Settings**).
2. Desligue **Allow new users to sign up**.
3. Guarde.
4. Deixe o fornecedor **Email** ativo: sem ele a sua conta deixa de entrar.

## 6. Publicar no GitHub Pages

1. No GitHub, abra o repositório e vá a **Settings** → **Pages**.
2. Em **Source**, escolha **Deploy from a branch**.
3. Escolha o ramo `main` e a pasta `/ (root)`. Carregue em **Save**.
4. Ao fim de alguns minutos aparece o endereço da app, algo como `https://<utilizador>.github.io/<repositório>/`.

## 7. Manter o projeto ativo

Um projeto gratuito do Supabase entra em pausa se ficar uma semana sem uso. Para o evitar, o repositório tem um pedido automático (`.github/workflows/manter-ativo.yml`) que faz uma consulta pequena ao projeto a cada 3 dias. Precisa do endereço e da chave pública, guardados como segredos do GitHub (nunca no código).

1. No GitHub, abra o repositório e vá a **Settings** → **Secrets and variables** → **Actions**.
2. Carregue em **New repository secret** e crie:
   - `SUPABASE_URL`, com o endereço do projeto (passo 4);
   - `SUPABASE_ANON_KEY`, com a chave pública (`anon` ou `sb_publishable_…`).
3. Para experimentar já, abra **Actions** → **Manter o Supabase ativo** → **Run workflow**. Deve terminar com um visto verde.

Se o pedido falhar (segredos errados, projeto em pausa), o GitHub mostra-o a vermelho em **Actions** e envia um email.

O GitHub desliga os pedidos automáticos de um repositório que fique 60 dias sem commits e envia um email a avisar. Quando receber esse email, abra **Actions** → **Manter o Supabase ativo** e carregue em **Enable workflow** (ou faça um commit qualquer).

## 8. Ligar cada aparelho

Isto faz-se uma vez em cada aparelho (iPhone, computador, …).

1. Abra a app no navegador, no endereço do passo 6.
2. No ecrã **Ligar ao Supabase**, cole o endereço e a chave pública do passo 4. Ficam guardados só neste aparelho.
   Em alternativa, abra uma ligação de configuração, que já traz os dois: o endereço da app seguido de `#config=…`. A app guarda os dados e tira-os logo da barra de endereço. Não partilhe essa ligação em sítios públicos.
3. Escreva o email e a palavra-passe criados no passo 3 e carregue em **Entrar**.
4. Se o aparelho perguntar, aceite guardar a palavra-passe.
5. No iPhone, abra a app no **Safari** e use **Partilhar** → **Adicionar ao ecrã principal**. A partir daí abre como uma app, também sem rede.

Para mudar a palavra-passe, volte a **Authentication** → **Users** no Supabase, abra a conta e defina uma nova. A app não tem ecrã para isso.

## 9. Depois de publicar: verificar uma vez

Os leitores que vêm da CDN (o supabase-js e, para importar, o SheetJS) só se podem testar na app publicada. Depois de cada publicação que mexa nestes ficheiros, e antes de dar o trabalho por fechado:

1. **Importar um Excel de teste.** Em **Definições** → **Importar Excel**, escolha um calendário inventado (sem dados reais). Deve aparecer o resumo do que vai ser gravado. Carregue em **Cancelar**, ou confirme e depois corrija à mão.
2. **Abrir sem rede.** Com a app já aberta uma vez com rede, ligue o modo de avião e feche e volte a abrir a app (no iPhone, a partir do ecrã principal). Deve abrir no mês, com os dados do aparelho e o aviso **Sem rede: sincronização em pausa**, e não no ecrã **Ligar ao Supabase** nem em branco.
3. **Voltar à rede.** Desligue o modo de avião. O aviso desaparece e as alterações feitas sem rede são enviadas.

## Se algo correr mal

- **"E-mail ou palavra-passe errados":** confirme o e-mail e a palavra-passe criados no passo 3. Se não se lembra da palavra-passe, defina outra em **Authentication** → **Users**.
- **"A conta ainda não está confirmada":** a conta foi criada sem **Auto Confirm User**. Em **Authentication** → **Users**, abra a conta e confirme-a, ou crie-a de novo com essa opção marcada.
- **"Signups not allowed":** os registos estão desligados (passo 5) e a app não regista contas. Crie a conta no painel (passo 3).
