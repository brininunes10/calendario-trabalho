# Ponto: calendário de trabalho anual (design)

Data: 27/11/2026 · Estado: aprovado

## 1. Intenção

Substituir o Excel "Cronograma de Trabalho" por uma app (PWA) instalada no iPhone e usada no computador, com os mesmos dados nos dois.
Serve três propósitos:

1. **Contar os dias** (trabalho, férias, licença, feriados) e o subsídio de alimentação, com os **mesmos totais do Excel**.
2. **Conferir o recibo**: comparar os dias que a empresa paga com os dias realmente trabalhados, mês a mês.
3. **Guardar notas datadas** (saídas antecipadas, entradas tardias, consultas, indicações da chefia) como registo de salvaguarda,
   com histórico de edições e anexos (por exemplo, a fotografia de um comprovativo de presença), para mostrar à chefia se for preciso.

Quem usa: uma só pessoa. Quem vê as exportações: a própria pessoa e, se necessário, a chefia.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Vista de ano, vista de mês e detalhe do dia, com totais por mês e por ano: dias trabalhados, férias gozadas / marcadas / por gozar,
  dias de licença, subsídio a receber, comparação com o recibo.
- Mudar o tipo de um dia com um toque; marcar intervalos ("Aplicar até…").
- Notas com hora de entrada/saída (opcional), quem autorizou ou pediu (opcional), tipo, texto e anexos; histórico de versões;
  procurar e filtrar (mês, pessoa, tipo, texto); exportar em CSV e PDF.
- Feriados nacionais e o municipal do Porto já marcados, para qualquer ano.
- Importar o Excel de 2026 sem que o ficheiro passe pelo repositório.
- Funcionar sem rede e sincronizar depois.

**Não-objetivos**
- Contar horas ou banco de horas (as horas nas notas são registo, não entram em contas).
- Partilha de dados entre pessoas e papéis (cada pessoa só vê os seus dados).
- Ler recibos automaticamente (OCR).
- Notificações.

**Anti-objetivos** (falharia mesmo que "funcione")
- Totais de 2026 diferentes do Excel.
- Uma nota (ou versão dela) que se possa apagar ou alterar sem deixar rasto.
- Dados pessoais (dias, notas, nomes, recibos, chaves, endereço do projeto) no repositório público.
- Gravar demorar ou falhar sem rede; perder o que se escreveu offline.
- Aspeto "feito por IA", colorido ou carregado.

## 3. Restrições

- Código público no GitHub, publicado no GitHub Pages. Sem servidores pagos.
- Dados no **Supabase (plano gratuito)**: base de dados, sessão por email, armazenamento de ficheiros.
- Português de Portugal em todos os textos; textos revistos com o `humanizer`.
- Antes de cada PR: testes a passar, capturas iPhone e computador, esperar por "Podes abrir".

## 4. Abordagens consideradas (onde guardar os dados)

| | Folha Google + Apps Script + Drive | **Supabase (escolhida)** | Só no aparelho |
|---|---|---|---|
| Custo | grátis | grátis | grátis |
| Sincroniza iPhone ↔ computador | sim | sim | não |
| Anexos | pasta no Drive, envio em base64 | armazenamento privado | não sincroniza |
| Histórico garantido | por convenção no script | **pela base de dados** (só se acrescenta) | — |
| Velocidade | 1 a 3 s por pedido | rápido | imediato |
| Senões | lento; token num campo | pausa após 7 dias sem uso; mais uma conta; sem folha para ver os dados | falha o requisito |

**Escolha da pessoa: Supabase.** Mitigações acordadas para os senões: pedido automático de 3 em 3 dias (GitHub Actions) para evitar a pausa;
endereço e chave pública colados em cada aparelho no primeiro arranque (não vão para o repositório); registos novos desligados depois de criar a conta.

## 5. Regras de cálculo (o coração, com testes primeiro)

### 5.1 Tipo de cada dia
Tipos guardáveis: `trabalho`, `ferias`, `licenca`, `feriado`, `falta`.
O tipo **efetivo** de um dia resolve-se por esta ordem:

1. Se houver marcação guardada para o dia → essa marcação.
2. Se o dia for antes da data de início do ano de trabalho → `fora` (não conta para nada).
3. Se for de segunda a sexta dentro de um **período de licença** registado (6, `licencas`) → `licenca`
   (mesmo que seja feriado, como no Excel).
4. Se for feriado calculado (5.2) → `feriado`.
5. Se for sábado ou domingo → `fim_de_semana`.
6. Caso contrário → `trabalho` (o dia normal; só se marcam as exceções).

**Trabalho na licença**: um dia marcado `trabalho` que caia num dia útil de um período de licença mostra-se como
"Trabalho na licença" (trabalho com risca rosa). Não é um tipo guardado: deriva da marcação e do período.
Conta como dia trabalhado e para o subsídio (como no Excel) e é também contado à parte.

Qualquer tipo pode ser posto em qualquer dia (ex.: licença num feriado; trabalho num sábado).
`falta` = ausência sem subsídio (não existiu no Excel; fica disponível).

### 5.2 Feriados (calculados para qualquer ano)
1/1, Sexta-feira Santa (Páscoa − 2), Páscoa (domingo), 25/4, 1/5, Corpo de Deus (Páscoa + 60), 10/6,
15/8, 5/10, 1/11, 1/12, 8/12, 25/12. **Carnaval** (Páscoa − 47) como "tolerância", ligado por omissão e desligável por ano.
**Feriado municipal** (decisão de 30/11/2026): o do concelho escolhido para o ano (`anos.concelho`), a partir da lista dos 308 concelhos
em `src/logica/concelhos.js` (dia fixo, ligado à Páscoa ou "primeira segunda-feira a partir de…"). Sem concelho, não há feriado municipal.
Teste: em 2026, com o concelho Porto (24/6, São João), dá os 15 dias de feriado marcados no Excel.

### 5.3 Totais
- **Dias trabalhados** (mês/ano) = dias com tipo efetivo `trabalho`. Mostrados como "até hoje" e "previsto" (o mês/ano inteiro).
- **Subsídio** = dias trabalhados × valor diário do ano (ex.: 6,00 €). Contas em cêntimos inteiros.
- **Dias úteis do calendário** (o que a empresa paga, segundo os recibos analisados) = dias de segunda a sexta,
  sem feriados (Carnaval incluído se ligado), a partir da data de início. Não desconta férias, licença nem faltas.
- **Férias**: direito do ano (primeiro ano: valor escrito à mão; nos seguintes: 22) + transitadas do ano anterior (`anos.ferias_transitadas`,
  preenchido automaticamente no primeiro acesso ao ano novo com o "por gozar" do ano anterior, e editável à mão).
  Gozadas = dias `ferias` até hoje; marcadas = dias `ferias` futuros; por gozar = direito + transitadas − gozadas − marcadas.
  As transitadas são gastas primeiro; aviso "usar até 30/4". *Decisão de quem constrói (a confirmar):* depois de 30/4 continuam a contar e o aviso passa a "prazo ultrapassado"; não se perdem sozinhas.
- **Licença** = dias com tipo `licenca` (incluindo os que calham em feriados).
- **Trabalhados na licença** = dias "Trabalho na licença" (5.1). Comparados com os **pagamentos à parte** registados
  (dias e valor pagos, com documento): diferença em dias e em euros, como nos recibos.
- *Decisão de quem constrói:* a comparação com o recibo mensal usa os dias trabalhados **sem** os trabalhados na licença
  (esses comparam-se com os pagamentos à parte), para não contar o mesmo dia duas vezes.
- **Comparação com o recibo** (mesmo mês): dias pagos (escritos à mão) − dias trabalhados = diferença em dias.
  Diferença em euros = valor do recibo − subsídio calculado (dinheiro real); se o valor do recibo não for escrito, usa dias pagos × valor diário.
  Mostrada sem juízo: "pago a mais: pode vir a ser descontado" / "pago a menos". Sem recibo registado: mostra o previsto
  (dias úteis) e a diferença prevista.

### 5.4 Valores de teste
Os valores reais (totais por mês do Excel de 2026 e dos recibos) **não estão no repositório**: ficam no teste privado
(`testes/privado/`, fora do git), que lê o Excel verdadeiro e confirma os totais do ano. Os testes do repositório usam um calendário
inventado com o mesmo formato (dias de trabalho, férias, licença, um período de licença com dias trabalhados, feriados e recibos de exemplo).

## 6. Dados (Supabase)

Todas as tabelas têm `user_id` e regras de acesso (RLS) "só o próprio".

- **`anos`**: `ano`, `inicio` (data), `dias_ferias`, `ferias_transitadas`, `valor_diario_cent`, `carnaval` (bool), `concelho` (texto, opcional). Editável.
  Um ano sem linha é criado ao ser aberto pela primeira vez: início 1/1, 22 dias de férias, valor diário, Carnaval e concelho copiados do ano anterior,
  transitadas = por gozar do ano anterior.
- **`licencas`**: `id`, `inicio`, `fim`, `descricao`, `atualizado_em`. Editável. Comprovativo em `anexos`.
- **`pagamentos`** (pagamentos à parte): `id`, `data`, `descricao`, `dias`, `valor_cent`, `licenca_id` opcional, `atualizado_em`.
  Editável. Documento em `anexos`.
- **`dias`**: `data` (chave com user_id), `tipo`, `atualizado_em`. Editável e apagável (apagar = voltar ao tipo por omissão). Sem histórico.
- **`recibos`**: `ano`, `mes`, `dias_pagos`, `valor_cent` (opcional), `atualizado_em`. Editável. Os anexos do recibo ficam em `anexos`
  (vários possíveis, lado a lado; o mais recente é o que se mostra primeiro).
- **`notas`**: `id` (uuid gerado no aparelho), `criada_em` (hora do servidor), `criada_no_aparelho`. **Só inserção.**
- **`nota_versoes`**: `nota_id`, `versao` (1, 2, …), `data` (o dia a que a nota se refere; pode mudar numa edição), `tipo`, `hora_entrada`, `hora_saida`, `pessoa`, `texto`, `arquivada`,
  `criada_em` (hora do servidor), `criada_no_aparelho`. `anexos_ocultos` (lista de ids), **Só inserção**: editar, mudar o dia, esconder um anexo ou arquivar = nova versão.
  Não há regra de UPDATE nem DELETE. A versão atual é a de número mais alto; filtros por mês usam o `data` da versão atual.
- **`anexos`**: `id`, `nota_id` + `versao` em que foi acrescentado (ou `recibo_ano` + `recibo_mes`, ou `licenca_id`, ou `pagamento_id`), `caminho`, `nome`, `tipo_mime`, `tamanho`, `criado_em`. Só inserção.
  Ficheiros num bucket privado `anexos/<user_id>/…`, com regras de inserir e ler (sem apagar nem substituir). Visualização por ligação temporária.
- A hora do servidor (`criada_em`) é imposta por um *trigger*, não pelo aparelho. Guarda-se também a hora do aparelho, porque uma nota escrita
  offline só chega ao servidor mais tarde; quando diferem mais de 5 minutos, o histórico mostra as duas.
- Tipos de nota: Saída antecipada, Entrada tardia, Consulta, Indicação da chefia, Outro.
- O esquema (SQL com tabelas, regras e trigger) fica no repositório em `supabase/schema.sql`, sem dados.

## 7. Sessão, configuração e privacidade

- Primeiro arranque: ecrã "Ligar ao Supabase" pede o endereço do projeto e a chave pública; ficam no aparelho (localStorage).
  Alternativa: uma ligação de configuração com os dois valores no fragmento `#` (nunca vai para o servidor nem para o repositório).
- Entrada com **email e palavra-passe** (`signInWithPassword`), sem registo na app: a conta cria-se no painel do Supabase. O Supabase deixou de permitir editar os modelos de email sem SMTP próprio, por isso o código de 6 dígitos não pode ser enviado.
- (Substituído por 7.1: registos abertos com confirmação por email.)
- `.gitignore` exclui `*.xlsx`, `*.pdf`, qualquer ficheiro de dados e a pasta de testes privados.
- Pedido automático a cada 3 dias (GitHub Actions, com endereço e chave nos segredos do repositório) para o projeto não entrar em pausa.

### 7.1 Várias pessoas (decisão de 30/11/2026)

A pessoa decidiu abrir a app a colegas: **qualquer pessoa pode criar conta** com email e palavra-passe.
- Ecrã de entrada com três modos: **Entrar**, **Criar conta** (`signUp`, com confirmação por email) e **Esqueci-me da palavra-passe**
  (`resetPasswordForEmail`). A ligação de recuperação abre a app no modo **Nova palavra-passe** (`updateUser`).
- **Definições → Conta:** mostrar o email da sessão e **Mudar palavra-passe**.
- Os emails saem por um serviço SMTP próprio configurado no Supabase (o envio incluído só chega à equipa do projeto);
  modelos de email em português.
- Aviso claro no ecrã **Criar conta**: os dados ficam no projeto Supabase de quem gere a app, que os consegue ver no painel;
  pode exportar ou apagar a sua conta nas Definições.
- **Definições → Conta → Exportar os meus dados** (decisão de 30/11/2026): um ZIP `calendario-dados-AAAA-MM-DD.zip` com
  `dados.json` (todas as linhas da pessoa em todas as tabelas, também as marcadas como apagadas, o histórico completo das notas e a
  descrição dos anexos; `exportado_em`, versão da app e `anexos_em_falta`), os ficheiros em `anexos/<nome original>` e um
  `LEIA-ME.txt` em português. Com rede lê tudo do servidor no momento; sem rede exporta a cópia do aparelho e diz que pode não
  ter tudo. O compressor (fflate, versão fixa na CDN) só se carrega ao exportar. No iPhone, transferência direta ou folha de partilha.
- **Definições → Conta → Apagar a minha conta**: explica o que se apaga, recomenda exportar (com o botão ali), pede a palavra-passe
  (verificada outra vez com `signInWithPassword`, num cliente só em memória: protege um telemóvel desbloqueado emprestado) e
  «Percebo que isto não se pode desfazer». Precisa de rede. Avisa se há alterações por enviar (perdem-se). Chama a Edge Function
  `apagar-conta` (`supabase/functions/apagar-conta/index.ts`), que identifica a pessoa só pelo token da sessão e, com a chave de
  serviço, apaga os ficheiros em `anexos/<user_id>/`, as linhas de todas as tabelas (por ordem das chaves estrangeiras) e o
  utilizador; pode repetir-se. Com sucesso, a app apaga a cópia local, termina a sessão e mostra «A sua conta foi apagada.» no
  ecrã de entrada; com erro, não apaga nada no aparelho. A função só aceita o token da sessão acabada de abrir com a palavra-passe (`amr` com `password` há menos de 5 minutos):
  um token roubado não basta. Se a resposta se perder, a app pergunta ao servidor (`getUser`) se a conta ainda existe e, se não
  existir, trata-a como apagada. O esquema liga cada tabela a `auth.users` com `on delete cascade` (`not valid`): apagar o
  utilizador apaga as linhas, e um envio atrasado com um token ainda válido falha em vez de criar linhas sem dono. A app continua
  sem DELETE nas tabelas. A exportação monta o ZIP em fluxo (cada anexo entra logo e é largado), para caber na memória do iPhone.
- Isolamento: as regras de acesso já existentes (cada linha só para `auth.uid()`) separam as pessoas; nada muda no esquema.
- Alternativas consideradas: só por convite (contas criadas no painel; sem email) e limitar ao domínio da empresa — a pessoa preferiu registo aberto.

## 8. Funcionar sem rede

- A app guarda uma cópia local dos dados (IndexedDB) e mostra sempre essa cópia: abrir e gravar são imediatos.
- Cada alteração entra numa fila local e é enviada quando houver rede (ao abrir, ao voltar à app, ao recuperar a ligação).
  Indicador discreto: "3 alterações por enviar".
- Conflitos: dias, anos e recibos → ganha a alteração mais recente (`atualizado_em`). Notas → nunca há conflito (só se acrescentam versões;
  duas edições offline da mesma nota ficam como duas versões, ordenadas pela hora do aparelho).
- Anexos ficam na fila (IndexedDB) até serem enviados. Fotografias reduzidas no aparelho antes de enviar (lado maior 2000 px, JPEG);
  PDFs até 10 MB.
- Um *service worker* guarda a app (HTML, CSS, JS, ícones) para abrir sem rede.

## 9. Ecrãs

Navegação: barra inferior no iPhone (Mês · Ano · Notas · Definições), barra lateral no computador. Abre no mês atual.

- **Mês**
  - iPhone (versão B): cartão de vidro com trabalhados / dias úteis / pagos no recibo, subsídio e a frase da comparação;
    por baixo a grelha compacta (só o número; o tipo pela cor; ponto azul = tem nota); depois as notas do mês.
  - Computador (versão A): grelha grande com o nome do tipo em cada dia; à direita o resumo do mês, as notas do mês e o resumo do ano.
  - No cartão do resumo: "Registar recibo" (dias pagos, valor, anexo opcional).
- **Detalhe do dia**: folha que sobe de baixo (iPhone) / painel à direita (computador). Botões grandes com os tipos (um toque muda),
  "Aplicar até…" (marca os dias úteis até à data escolhida, sem mexer em fins de semana nem feriados), "Repor" (volta ao tipo por omissão),
  notas do dia e "Nova nota".
- **Nota (criar/editar)**: tipo, dia, hora de entrada, hora de saída, quem autorizou ou pediu (com sugestões dos nomes já usados), texto, anexos
  (câmara, fotografias, ficheiros). Mostra "criada a …" e, se editada, "N versões" com o histórico completo. Arquivar em vez de apagar.
- **Ano**: os 12 meses em miniatura (cores dos tipos), totais do ano e uma tabela mês a mês: trabalhados, dias úteis, pagos, diferença, subsídio.
- **Notas**: pesquisa por texto, filtros por mês, pessoa e tipo, "mostrar arquivadas"; exportar **CSV** (UTF-8 com BOM, separador `;`,
  para abrir no Excel português) e **PDF** (página de impressão do browser com cabeçalho do período e filtros; opção de incluir o histórico
  completo e a comparação com o recibo; os anexos aparecem como lista com nome e data).
- **Definições**: ligação ao Supabase e sessão; por ano: data de início, dias de férias, férias transitadas, valor diário, concelho (feriado municipal), Carnaval;
  **Licenças** (períodos oficiais com comprovativo) e **Pagamentos à parte**; "Importar Excel".
- Resumo do mês/ano: quando houver, linha "N dias trabalhados durante a licença · pagos à parte: M".

## 10. Importar o Excel

- Botão nas Definições. O ficheiro é lido **no browser** (SheetJS, carregado só nesse momento a partir de uma CDN, versão fixa).
- Cada folha com nome de ano (`2026`, `2027`) é lida pela estrutura do Excel: os meses estão nas linhas 2 a 25, duas linhas por mês
  (linha par com o nome do mês na coluna A e as letras; linha ímpar com os números dos dias), colunas B a AL alinhadas com Seg…Dom
  (linha 1). Colunas AM–AO têm fórmulas e são ignoradas; a linha 28 é a legenda. Não há células fundidas na grelha dos dias.
- `V` → trabalho, `X` → férias, `L` → licença (os períodos de licença não vêm do Excel: registam-se a partir do comprovativo); células vazias ficam com o tipo por omissão. Guarda-se cada dia com letra.
  Verificado no Excel real: os dias úteis em branco são só os anteriores à data de início, e os feriados não têm letra (exceto os que
  caem na licença, marcados `L`). Com a data de início e os feriados calculados, a regra 5.1 reproduz os totais do Excel.
- Antes de gravar mostra o resumo (ex.: "2026: 200 trabalho, 10 férias, 5 licença · 1200,00 €") e só grava depois de confirmar.
  Pode repetir-se sem duplicar (escreve por data).
- A importação pergunta pela data de início, dias de férias e valor diário do ano, se ainda não existirem.

## 11. Aparência

Decisões completas no `DESIGN.md` (tokens, componentes, movimento). Resumo:
- Fundo branco-azulado (`#F7F9FC` → `#EDF2F9`), painéis em vidro branco translúcido (desfoque só em barras, painéis e folhas; os dias são
  cartões brancos opacos), texto quase preto `#121722`, texto secundário `#556071`, destaque azul `#1F5FD1` (hoje, pontos de nota,
  separador ativo, botões). Sem lilás.
- Tipos: férias verde-menta, licença rosa-pêssego, trabalho na licença branco com risca rosa-pêssego, feriado âmbar, fim de semana cinzento-azulado, falta cinzento com risca; cada tipo
  com nome ou letra, nunca só a cor.
- Letra do sistema (SF Pro no iPhone), números tabulares.
- Modo escuro automático; `prefers-reduced-transparency` → painéis opacos; `prefers-reduced-motion` → sem deslocações.
- Animações subtis (folhas 220–280 ms, toque 100 ms), nada que atrase o uso.
- iPhone: `viewport-fit=cover`, safe areas, `100dvh`, campos a 16 px, sem flash de toque, `theme-color` por modo, manifest e ícone "Ponto".
- Exceção à `taste-skill` declarada pela pessoa: vidro translúcido e degradé de fundo muito leve.

## 12. Técnica

- HTML, CSS e JavaScript (módulos ES) sem framework e sem passo de compilação; cliente Supabase JS numa versão fixa via CDN.
- Lógica (feriados, tipo efetivo, totais, comparação, importação) em módulos puros, testados com **Vitest**.
- Testes e privacidade: o calendário real de 2026 (datas de férias e licença) **não entra no repositório**. Os testes no repositório usam
  um calendário sintético e Excels sintéticos gerados no próprio teste, e verificam as regras de 5.1 a 5.3.
  Um teste extra lê o Excel real se existir em `testes/privado/` (pasta no `.gitignore`) e confirma os totais do ano; no CI fica saltado.
- Capturas e testes de ponta a ponta com **Playwright** (iPhone 15 e 1440×900), com dados de demonstração.
- Publicação no GitHub Pages a partir do ramo principal.

## 13. O que fica para quem constrói

- O `DESIGN.md` é escrito por mim no primeiro passo do plano (tokens, componentes, movimento), a partir da secção 11 e das capturas aprovadas.
- Estrutura de pastas e nomes de módulos.
- Pormenores do *service worker* e da fila offline.
- Ícone (desenho simples, coerente com o DESIGN.md).
- Textos finais (passam pelo `humanizer`).
- Ordem de implementação (o plano).
