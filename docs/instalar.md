# Instalar o Calendário

Este guia explica, passo a passo, como pôr o Calendário a funcionar com uma base de dados própria no Supabase.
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

Se tiver de voltar a correr o ficheiro (por exemplo, depois de uma atualização), pode fazê-lo: os dados não se perdem. Numa base criada antes do feriado municipal, correr o ficheiro outra vez acrescenta a coluna `concelho` aos anos, vazia; cada pessoa escolhe depois o seu concelho na app (passo 8). Da mesma forma, numa base criada antes do banco de horas, acrescenta as colunas `hora_entrada` e `hora_saida` aos anos e o tipo de nota «Horas a mais».

O que este passo cria:

- as tabelas dos dias, anos, recibos, licenças, pagamentos, notas e anexos;
- regras para que cada conta só veja os seus próprios dados;
- notas, versões de notas e anexos só podem ser acrescentados, nunca alterados nem apagados;
- uma pasta privada de ficheiros chamada `anexos`.

## 3. Contas: registo com confirmação por e-mail

Qualquer pessoa com o endereço da app pode criar conta com e-mail e palavra-passe. Cada conta só vê os seus dados (as regras do passo 2 tratam disso). Quem gere o projeto Supabase consegue ver os dados de todas as contas no painel. A app diz isto no ecrã **Criar conta**.

### 3.1 Ligar os registos

1. Abra **Authentication** → **Sign In / Providers**.
2. Confirme que **Email** está ativo.
3. Ligue **Allow new users to sign up**.
4. Ligue **Confirm email**: a conta só fica ativa depois de a pessoa abrir a ligação que recebe por e-mail.
5. Em **Minimum password length** (no mesmo sítio, dentro de **Email**, ou em **Authentication** → **Policies**, conforme a versão do painel), escreva `8`. A app também pede pelo menos 8 caracteres.
6. Guarde.

### 3.2 Endereço da app

As ligações dos e-mails têm de voltar à app publicada (passo 6).

1. Abra **Authentication** → **URL Configuration**.
2. Em **Site URL**, escreva o endereço da app, `https://calendario.mealheiroapp.pt/` (com a barra no fim; já não o endereço `github.io`). Os modelos de e-mail do passo 3.4 usam este endereço.
3. Em **Redirect URLs**, carregue em **Add URL** e acrescente o mesmo endereço (`https://calendario.mealheiroapp.pt/`). O endereço antigo do GitHub Pages reencaminha para o novo, mas o Supabase tem de ter só o novo.
4. Guarde.

### 3.3 Enviar e-mails (SMTP próprio)

O envio de e-mails incluído no Supabase só chega aos membros da equipa do projeto e tem um limite muito baixo. Para as outras pessoas receberem a confirmação e a recuperação da palavra-passe, é preciso um serviço de SMTP.

No Supabase, abra **Authentication** → **Emails** → **SMTP Settings**, ligue **Enable custom SMTP** e preencha:

- **Sender email**: o endereço que aparece como remetente (tem de ser aceite pelo serviço escolhido);
- **Sender name**: `Calendário`;
- **Host**, **Port**, **Username** e **Password**: dependem do serviço (ver abaixo).

Guarde. Depois, em **Authentication** → **Rate Limits**, veja quantos e-mails por hora o projeto pode enviar e ajuste se for preciso.

**Opção A: Resend** (precisa de um domínio próprio)

1. Crie uma conta em resend.com.
2. Em **Domains**, acrescente o seu domínio e crie os registos DNS que o Resend indica. Espere até o domínio aparecer como verificado.
3. Em **API Keys**, crie uma chave só para esta app, com a permissão **Sending access** (e, se quiser, limitada a esse domínio). Assim pode revogá-la sem mexer em mais nada.
4. No Supabase:
   - **Host**: `smtp.resend.com`
   - **Port**: `465` (SSL) ou `587`
   - **Username**: `resend`
   - **Password**: a chave criada no ponto 3
   - **Sender email**: um endereço do domínio verificado, por exemplo `ponto@<seu-domínio>`

**Opção B: Brevo** (gratuito, sem domínio próprio)

1. Crie uma conta em brevo.com.
2. Em **Senders, Domains & Dedicated IPs** → **Senders**, acrescente o e-mail que vai ser o remetente e confirme-o com a ligação que recebe.
3. Em **SMTP & API** → **SMTP**, copie o **Login** e gere uma **SMTP key**.
4. No Supabase:
   - **Host**: `smtp-relay.brevo.com`
   - **Port**: `587`
   - **Username**: o **Login** do Brevo
   - **Password**: a **SMTP key**
   - **Sender email**: o remetente confirmado no ponto 2

**Opção C: Gmail** (conta Google)

1. Na conta Google que vai enviar os e-mails, ligue a **Verificação em dois passos** (myaccount.google.com → **Segurança**). Sem ela não há palavras-passe de aplicação.
2. Em myaccount.google.com → **Segurança** → **Palavras-passe de aplicações**, crie uma para o Supabase e copie os 16 caracteres.
3. No Supabase:
   - **Host**: `smtp.gmail.com`
   - **Port**: `465`
   - **Username**: o endereço Gmail completo
   - **Password**: a palavra-passe de aplicação (não a palavra-passe normal da conta)
   - **Sender email**: o mesmo endereço Gmail

O Gmail tem limites diários de envio e mostra o endereço Gmail a quem recebe.

Nunca escreva a chave nem a palavra-passe do SMTP neste repositório.

### 3.4 Modelos de e-mail em português

Em **Authentication** → **Emails** → **Templates**, abra cada modelo, substitua o assunto e o corpo pelos de baixo e guarde.

As ligações destes modelos levam a pessoa à app (o **Site URL** do passo 3.2) e só são usadas quando ela carrega em **Continuar**. Assim, os e-mails de empresa que abrem as ligações para as verificar (por exemplo, o Microsoft 365) não as gastam antes de a pessoa lá chegar. Os modelos de origem do Supabase (com `{{ .ConfirmationURL }}`) também funcionam com a app, mas sofrem desse problema.

**Confirm signup**

Assunto:

```text
Confirme a sua conta no Calendário
```

Corpo:

```html
<h2>Confirme a sua conta</h2>
<p>Olá,</p>
<p>Recebemos um pedido para criar uma conta no Calendário com este e-mail. Para a confirmar, abra a ligação:</p>
<p><a href="{{ .SiteURL }}#token_hash={{ .TokenHash }}&type=email">Confirmar a conta</a></p>
<p>Se não foi a pessoa que fez o pedido, ignore este e-mail: a conta não fica ativa.</p>
```

**Reset password**

Assunto:

```text
Mudar a palavra-passe do Calendário
```

Corpo:

```html
<h2>Mudar a palavra-passe</h2>
<p>Olá,</p>
<p>Recebemos um pedido para mudar a palavra-passe da conta do Calendário com este e-mail. Para escolher uma nova, abra a ligação:</p>
<p><a href="{{ .SiteURL }}#token_hash={{ .TokenHash }}&type=recovery">Escolher uma palavra-passe nova</a></p>
<p>A ligação só funciona uma vez e expira ao fim de algum tempo. Se não pediu a mudança, ignore este e-mail: a palavra-passe fica igual.</p>
```

### 3.5 A sua conta

Depois de publicar a app (passo 6) e ligar o aparelho (passo 8), carregue em **Criar conta** no ecrã de entrada e confirme o e-mail. Também pode criar a conta no painel, em **Authentication** → **Users** → **Add user** → **Create new user**, com **Auto Confirm User** marcado.

### 3.6 Exportar e apagar a conta (função `apagar-conta`)

Cada pessoa pode, em **Definições** → **Conta**:

- **Exportar os meus dados**: um ficheiro ZIP com tudo o que guardou (dias, anos, recibos, licenças, pagamentos, notas com o histórico e os anexos), com um `LEIA-ME.txt` que explica o conteúdo. Não precisa de nada no servidor.
- **Apagar a minha conta**: depois de escrever a palavra-passe e confirmar, apaga os ficheiros, os dados e a conta. Para isto funcionar, é preciso publicar **uma vez** a Edge Function `apagar-conta`, que está em `supabase/functions/apagar-conta/index.ts`.

Antes de publicar a função, corra outra vez o `supabase/schema.sql` (passo 2), se a base foi criada antes desta versão. Liga cada linha à conta (`auth.users`) com «apagar em cascata». Assim, apagar a conta apaga as linhas na mesma operação, e um envio atrasado de outro aparelho (o token ainda vale até uma hora) já não cria linhas sem dono. Os ficheiros enviados nesse intervalo podem ainda ficar: aparecem em **Storage** → **anexos** como uma pasta com o id de uma conta que já não existe, e podem apagar-se aí.

As regras do passo 2 não deixam a app apagar notas, anexos nem ficheiros. A função corre no Supabase com a chave de serviço (`service_role`), que o Supabase lhe dá sozinho: não é preciso copiar nenhuma chave, e a chave de serviço nunca vai para a app nem para este repositório. A função só apaga a conta de quem a chama (pela sessão), nunca outra. E só aceita uma sessão aberta com a palavra-passe há menos de 5 minutos (a app abre-a ao pedir a palavra-passe): um token copiado de um aparelho não chega para apagar a conta.

**Publicar pelo painel**

1. Abra **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Dê o nome `apagar-conta` (exatamente assim).
3. Apague o exemplo, cole todo o conteúdo de `supabase/functions/apagar-conta/index.ts` e carregue em **Deploy function**.
4. **Verify JWT** (ou **Enforce JWT verification**) pode ficar como está: a função confirma a sessão por si. Se a app responder «A sessão terminou» logo à primeira tentativa, desligue esta opção (acontece em projetos com as chaves de assinatura JWT novas do Supabase).

**Ou pela linha de comandos** (com a [Supabase CLI](https://supabase.com/docs/guides/cli) e o projeto ligado com `supabase link`):

```sh
supabase functions deploy apagar-conta
```

Se publicar a app noutro endereço que não `https://calendario.mealheiroapp.pt`, um `github.io` ou `localhost`, acrescente-o em **Edge Functions** → **Secrets** como `APP_ORIGENS` (vários separados por vírgulas, por exemplo `https://calendario.exemplo.pt`). Sem isto, o navegador recusa a resposta.

Depois de publicar, já não é preciso apagar contas à mão: a pessoa fá-lo na app. Se a função não estiver publicada, a app diz «O servidor desta app ainda não tem a função para apagar contas» e não apaga nada.

**À mão (se a função não estiver publicada ou falhar)**

1. Abra **Authentication** → **Users**, encontre a conta pelo e-mail e copie o **User UID** (algo como `12345678-…`).
2. Abra o **SQL Editor** e corra o seguinte, com o UID no lugar de `<id>`. Apaga os dados da pessoa em todas as tabelas (as regras da app impedem apagar notas e anexos, mas o SQL Editor tem permissão para isso):

   ```sql
   begin;
   delete from public.anexos       where user_id = '<id>';
   delete from public.nota_versoes where user_id = '<id>';
   delete from public.notas        where user_id = '<id>';
   delete from public.pagamentos   where user_id = '<id>';
   delete from public.licencas     where user_id = '<id>';
   delete from public.recibos      where user_id = '<id>';
   delete from public.dias         where user_id = '<id>';
   delete from public.anos         where user_id = '<id>';
   commit;
   ```

3. Abra **Storage** → **anexos**, selecione a pasta com o nome `<id>` e apague-a (são os ficheiros anexados pela pessoa).
4. Volte a **Authentication** → **Users**, abra o menu da conta (⋯) e escolha **Delete user**.

Se apagar só o utilizador (ponto 4), as linhas e os ficheiros ficam nas tabelas e no Storage. Por isso, faça os pontos 2 e 3 primeiro.

### 3.7 Lembretes (função `lembretes`), opcional

Notificações às 19:00 no aparelho de cada pessoa: o recibo do mês anterior por registar, as férias do ano anterior a acabar (1 e 20 de abril) e as férias a começar (na véspera). Cada pessoa ativa-as em **Definições** → **Lembretes**; no iPhone só funcionam com a app instalada no ecrã principal (iOS 16.4 ou mais recente). Sem este passo, a secção não serve de nada: deixe `vapid` vazio em `config.js` para a esconder.

1. **Chaves das notificações (VAPID).** Num computador com o Node.js: `npx web-push generate-vapid-keys`. A **pública** vai para `vapid` em `config.js`. A **privada** nunca vai para o repositório.
2. **Publicar a função** `supabase/functions/lembretes` (os ficheiros `index.ts` e `regras.js`), como no passo 3.6, com **Verify JWT desligado** (a tarefa agendada não tem sessão; a função confere ela própria quem chama).
3. **Chaves no Vault** (SQL Editor; ficam cifradas e só a função as lê, pela função SQL `lembretes_segredos` do `schema.sql`):
   `select vault.create_secret('<chave pública>', 'VAPID_PUBLICA');`, `select vault.create_secret('<chave privada>', 'VAPID_PRIVADA');` e `select vault.create_secret('mailto:suporte@exemplo.pt', 'VAPID_CONTACTO');`. (Também podem ir para Edge Functions → Secrets, com os mesmos nomes.)
4. **Tarefa de hora a hora:** no SQL Editor, corra `supabase/lembretes-agendar.sql`, com o endereço do projeto e uma frase longa e aleatória no lugar de `<SEGREDO>` (fica no Vault como `LEMBRETES_SEGREDO`).
5. **Experimentar:** na app, ative os lembretes e toque em **Enviar um teste**.

## 4. Copiar o endereço e a chave pública

1. Abra **Project Settings** → **API** (ou **Data API** e **API Keys**).
2. Copie o **Project URL** (algo como `https://xxxxxxxx.supabase.co`).
3. Copie a chave pública. Nos projetos mais recentes chama-se **Publishable key** e começa por `sb_publishable_`; nos mais antigos chama-se **anon** / **public**. Qualquer uma serve.

A chave pública (`anon` ou `sb_publishable_…`) pode ficar no telemóvel. A chave `service_role` (ou **Secret key**, `sb_secret_…`) é secreta: nunca a copie para a app nem para o repositório.

## 5. Ligação de configuração para outras pessoas

O projeto por omissão está definido no ficheiro `config.js`, na raiz do repositório (`CONFIG_PADRAO`, com o endereço e a chave). Nele só pode estar a chave **publicável** (`sb_publishable_…`), nunca a chave secreta nem a `service_role`. Quem abre o endereço simples da app liga-se a esse projeto, sem mais nada a fazer.

A ligação de configuração (o endereço da app seguido de `#config=…`) passa a ser opcional: serve para ligar um aparelho a outro projeto. A configuração guardada no aparelho tem sempre prioridade sobre o `config.js`. A chave pública pode ser partilhada com quem vai usar a app, mas não a ponha em sítios públicos.

Se alguém abrir a ligação de um e-mail (confirmar a conta ou mudar a palavra-passe) num navegador que ainda não tem a configuração, a app usa o projeto do `config.js` (se estiver vazio, pede primeiro a ligação ao Supabase). Se o endereço e a chave forem escritos nesse separador, ou a ligação de configuração for aberta nesse mesmo separador, a app continua a seguir (dentro de uma hora). Se o separador fechar, a ligação do e-mail esquece-se e é preciso pedir outra.

Se a ligação for de outra conta que não a da sessão aberta no aparelho, a app pergunta antes de mudar de conta e deixa enviar primeiro as alterações por enviar.

## 6. Publicar no GitHub Pages

1. No GitHub, abra o repositório e vá a **Settings** → **Pages**.
2. Em **Source**, escolha **Deploy from a branch**.
3. Escolha o ramo `main` e a pasta `/ (root)`. Carregue em **Save**.
4. Ao fim de alguns minutos aparece o endereço da app, `https://calendario.mealheiroapp.pt/` (o ficheiro `CNAME` do repositório já aponta para ele; o endereço antigo `github.io` reencaminha para este).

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
2. Com o projeto definido no `config.js` (passo 5), a app abre logo no ecrã de entrada e este passo não é preciso. Só para outro projeto: no ecrã **Ligar ao Supabase** (ou em **Mudar ligação**), cole o endereço e a chave pública do passo 4; ficam guardados só neste aparelho.
   Em alternativa, abra uma ligação de configuração, que já traz os dois: o endereço da app seguido de `#config=…`. A app guarda os dados e tira-os logo da barra de endereço. Não partilhe essa ligação em sítios públicos.
3. Entre com o e-mail e a palavra-passe ou, se ainda não tem conta, carregue em **Criar conta** e confirme o e-mail.
4. Se o aparelho perguntar, aceite guardar a palavra-passe.
5. No iPhone, abra a app no **Safari** e use **Partilhar** → **Adicionar ao ecrã principal**. A partir daí abre como uma app, também sem rede.
6. Em **Definições**, no bloco do ano, escolha o **Concelho (feriado municipal)**, o do sítio onde trabalha, e carregue em **Guardar**. Assim o feriado municipal conta como feriado. Enquanto não escolher, o resumo do mês lembra-o. Os anos seguintes ficam com o mesmo concelho. Para o banco de horas, escreva também o **Horário normal** (entrada e saída); os anos seguintes ficam com o mesmo horário.

Para mudar a palavra-passe, abra **Definições** → **Conta** → **Mudar palavra-passe** (precisa de rede). Se a esqueceu, use **Esqueci-me da palavra-passe** no ecrã de entrada.

Em **Definições** → **Conta** também se exportam os dados (**Exportar os meus dados**, funciona sem rede com a cópia do aparelho) e se apaga a conta (**Apagar a minha conta**, precisa de rede e da função do passo 3.6).

## 9. Depois de publicar: verificar uma vez

Os leitores que vêm da CDN (o supabase-js e, para importar, o SheetJS) só se podem testar na app publicada. Depois de cada publicação que mexa nestes ficheiros, e antes de dar o trabalho por fechado:

1. **Importar um Excel de teste.** Em **Definições** → **Importar Excel**, escolha um calendário inventado (sem dados reais). Deve aparecer o resumo do que vai ser gravado. Carregue em **Cancelar**, ou confirme e depois corrija à mão.
2. **Abrir sem rede.** Com a app já aberta uma vez com rede, ligue o modo de avião e feche e volte a abrir a app (no iPhone, a partir do ecrã principal). Deve abrir no mês, com os dados do aparelho e o aviso **Sem rede: sincronização em pausa**, e não no ecrã **Ligar ao Supabase** nem em branco.
3. **Voltar à rede.** Desligue o modo de avião. O aviso desaparece e as alterações feitas sem rede são enviadas.
4. **Exportar.** Em **Definições** → **Conta**, carregue em **Exportar os meus dados**. Deve transferir (ou, no iPhone, oferecer para partilhar) `calendario-dados-AAAA-MM-DD.zip`. O compressor (fflate) vem da CDN na primeira exportação; depois fica guardado e serve também sem rede.
5. **Apagar uma conta (opcional, com uma conta de teste).** Crie uma conta de teste, junte um anexo, e apague-a em **Definições** → **Conta** → **Apagar a minha conta**. Deve voltar ao ecrã de entrada com «A sua conta foi apagada.», e a conta, as linhas e a pasta em **Storage** → **anexos** devem desaparecer no painel.

Os anos guardados antes do feriado municipal não têm concelho até se escolher um em **Definições**; até lá, os totais contam esse dia como dia de trabalho.

## Se algo correr mal

- **"E-mail ou palavra-passe errados":** confirme o e-mail. Se não se lembra da palavra-passe, use **Esqueci-me da palavra-passe**.
- **"A conta ainda não está confirmada":** a pessoa ainda não abriu a ligação do e-mail de confirmação. Se o e-mail não chegou, veja a pasta de spam e as **SMTP Settings** (passo 3.3). Também pode confirmar a conta à mão em **Authentication** → **Users**.
- **"Neste momento não é possível criar contas":** **Allow new users to sign up** está desligado (passo 3.1).
- **"O servidor ainda não consegue enviar e-mails para este endereço":** falta o SMTP próprio (passo 3.3).
- **Os e-mails não chegam:** em **Authentication** → **Logs** (ou **Logs** → **Auth**) aparece o erro do SMTP. Confirme o remetente, a porta e a palavra-passe ou chave.
- **A ligação do e-mail abre outra página ou dá erro de endereço:** confirme **Site URL** e **Redirect URLs** (passo 3.2).
- **"A ligação do e-mail expirou ou já foi usada" logo à primeira:** o e-mail da pessoa (muitas vezes de empresa) abriu a ligação para a verificar. Confirme que os modelos são os do passo 3.4 (com `token_hash`), não os de origem.
