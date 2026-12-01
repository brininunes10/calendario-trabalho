# Calendário

O Calendário é uma app para o telemóvel e para o computador que substitui o calendário de trabalho em Excel. Mostra cada mês com os dias de trabalho, férias, licenças, feriados e faltas, conta o subsídio de alimentação e as férias por gozar, compara com os recibos e guarda notas com anexos. Funciona sem rede e sincroniza quando a rede volta.

## Como usar

A app está em **https://calendario.mealheiroapp.pt/**. O endereço antigo do GitHub Pages (`github.io`) reencaminha para este.

Siga o guia [docs/instalar.md](docs/instalar.md): criar o projeto no Supabase, publicar a app e ligar cada aparelho.

Os feriados nacionais são calculados para qualquer ano. O feriado municipal depende do concelho onde se trabalha: escolha-o em **Definições** → **Ano** → **Concelho (feriado municipal)**. A lista tem os 308 concelhos, com o feriado de cada um; o ano seguinte fica com o mesmo concelho. Sem concelho, não se conta feriado municipal.

Várias pessoas podem usar a mesma instalação: cada uma cria a sua conta na app (com confirmação por e-mail), pode recuperar a palavra-passe se a esquecer e mudá-la nas Definições. Cada conta só vê os seus dados. Num aparelho partilhado, ao entrar com outra conta, a cópia local da anterior é apagada.

**Meio dia de férias ou de falta:** na folha do dia, depois de escolher Férias ou Falta, marque **Só meio dia**. O dia conta como meio dia desse tipo e como dia trabalhado (com subsídio de alimentação); na grelha fica com meia célula na cor do tipo e a letra «½».

**Lembretes:** em **Definições** → **Lembretes**, cada aparelho pode receber notificações às 19:00: o recibo do mês anterior por registar (no dia escolhido e 5 dias depois), as férias do ano anterior a acabar (1 e 20 de abril) e as férias a começar (na véspera). No iPhone, só com a app instalada no ecrã principal. A Edge Function `supabase/functions/lembretes` envia-as; instalar: [docs/instalar.md](docs/instalar.md), passo 3.7.

**Férias e licenças no calendário do telemóvel:** no ecrã **Ano**, "Descarregar férias e licenças (.ics)" gera um ficheiro com as férias desse ano (os dias seguidos num só evento, mesmo com fins de semana e feriados pelo meio; meios dias à parte) e as licenças. Abra-o no iPhone para o juntar ao Calendário, ou importe-o no Google Calendar ou no Outlook.

O **banco de horas** compara as horas das notas com o horário normal de cada ano (**Definições** → **Ano** → **Horário normal**): saídas antecipadas e entradas tardias descontam, notas do tipo **Horas a mais** somam, tal como as notas **Trabalho no almoço** (o tempo que se escreve, por omissão o almoço do ano em **Horário normal**; na folha do dia há o atalho **Trabalhei no almoço**) e as consultas ficam numa linha à parte, sem descontar. O saldo aparece no resumo do mês e do ano. Sem horário, não se conta.

Em **Definições** → **Conta**, cada pessoa pode **exportar os seus dados** (um ZIP com `dados.json`, os anexos e um `LEIA-ME.txt`; sem rede, exporta a cópia do aparelho) e **apagar a sua conta** (com a palavra-passe; apaga os dados, os ficheiros e a conta no servidor, através da Edge Function `supabase/functions/apagar-conta`, publicada uma vez: [docs/instalar.md](docs/instalar.md), passo 3.6).

## Privacidade

- Este repositório não tem dados pessoais nem chaves secretas: só o endereço do projeto e a chave publicável (pública por desenho), em `config.js`.
- O aviso de privacidade para quem usa a app está em [`privacidade.html`](https://calendario.mealheiroapp.pt/privacidade.html), ligado a partir de **Criar conta** e de **Definições** → **Sobre**. O contacto (`contacto` em `config.js`) é o mesmo de **Comentários e sugestões**.
- Os dados ficam no projeto Supabase de quem gere a app (região da UE), com regras que só deixam cada conta ver os seus. Quem gere o projeto tem acesso técnico ao painel; pode exportar-se ou apagar-se a conta nas Definições.
- A Edge Function `apagar-conta` usa a chave de serviço que o Supabase lhe dá no servidor; essa chave nunca está na app nem no repositório. A função só apaga a conta da sessão que a chama.
- O projeto por omissão está definido em `config.js` (só a chave publicável, `sb_publishable_…`; nunca a secreta nem a `service_role`), por isso o endereço simples da app funciona sem mais nada. A ligação `#config=…` é opcional, para um projeto diferente; o que ficar guardado no aparelho tem prioridade.
- Os testes usam apenas dados inventados.

## Desenvolvimento

É preciso o Node.js 22 ou mais recente.

```sh
npm install
npm test        # testes da lógica (Vitest)
npm run e2e     # testes no browser (Playwright, iPhone 15 emulado e computador)
npm run serve   # serve a app em http://localhost:4173
```

Para ver a app sem Supabase, com dados de exemplo e um dia fixo:
`http://localhost:4173/?demo&hoje=2026-11-27` (o formato é `?demo&hoje=AAAA-MM-DD`).

### Service worker

O `sw.js` vai primeiro à rede e só usa a cópia guardada quando não há rede (ou a rede demora mais de 3 segundos a abrir a app). Por isso, uma publicação nova chega sozinha. Só é preciso mudar `VERSAO` no `sw.js` se o próprio service worker mudar de forma que obrigue a deitar fora a cache antiga.

### Ler o Excel (SheetJS)

A importação do Excel usa o SheetJS 0.18.5, carregado do jsDelivr. A versão 0.20.x não está no npm nem no jsDelivr. A 0.18.5 tem falhas conhecidas com ficheiros maliciosos, por isso corre dentro de um Worker separado, que é terminado depois de responder. Só lê o Excel da própria pessoa, no aparelho dela.

## Licença

Sem licença definida.
