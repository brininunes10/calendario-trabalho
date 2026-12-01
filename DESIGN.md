# DESIGN.md · Calendário

Decisões visuais do Calendário. Mandam sobre as skills de design. Origem: secção 11 do spec
(`docs/superpowers/specs/2026-11-27-ponto-design.md`) e as capturas aprovadas `v2-iphone-b` (telemóvel) e `v2-desktop-a` (computador).
Todo o texto visível é português de Portugal, neutro quanto ao género.

## 1. Princípios

- Claro, calmo, azulado. Sem lilás. Os dias são cartões opacos; o vidro fica só nas camadas que flutuam.
- Cada tipo de dia diz o nome ou a letra, nunca só a cor.
- Movimento curto e discreto; nada atrasa o uso.
- **Exceção à `taste-skill`**, pedida pela pessoa: vidro translúcido e degradé de fundo muito leve.

## 2. Tokens (modo claro, fonte de verdade: protótipo `mes.html`)

| Token | Valor | Uso |
|---|---|---|
| `--bg1` / `--bg2` | `#F7F9FC` / `#EDF2F9` | fundo, degradé vertical de cima para baixo |
| `--glass` | `rgba(255,255,255,.66)` | painéis, barras, folhas (com desfoque) |
| `--glass-edge` | `rgba(255,255,255,.9)` | contorno de 1 px do vidro |
| `--card` | `#FFFFFF` | dia útil, notas, listas |
| `--card-2` | `#F2F5FA` | caixas de aviso, campos |
| `--ink` | `#121722` | texto principal |
| `--ink-2` | `#556071` | texto secundário |
| `--line` | `#D5DDE8` | separadores e contornos (decorativos, sem texto) |
| `--accent` | `#1F5FD1` | hoje, pontos de nota, separador ativo, botões (texto do botão: `#FFFFFF`) |

### Tipos de dia (fundo / texto)

| Tipo | Fundo | Texto | Rótulo |
|---|---|---|---|
| Férias | `#DDF3E3` | `#1B6630` | "Férias" / F |
| Licença | `#FBE5E2` | `#9A3A2E` | "Licença" / L |
| Trabalho na licença | `#FFFFFF` com risca `#FBE5E2` | `--ink` | "Trabalho na licença" / TL |
| Feriado | `#FBEECF` | `#7E5300` | nome do feriado / Fer |
| Fim de semana | `#E9EEF5` | `#5F6A7E` | sem rótulo (a coluna diz Sáb/Dom) |
| Falta | `#ECEEF2` com risca diagonal | `#3F4654` | "Falta" / Fa |

Notas sobre os valores:

- O texto de fim de semana é `#5F6A7E`, não `#667185`: o par `#667185` / `#E9EEF5` dá apenas 4,22:1 e não cumpre 4,5:1.
- Falta: `repeating-linear-gradient(135deg, rgba(63,70,84,.10) 0 4px, transparent 4px 8px)` sobre `#ECEEF2`. A risca só reduz o contraste da base (8,16:1) de forma ligeira; fica acima de 7:1.
- Trabalho na licença: `repeating-linear-gradient(135deg, #FBE5E2 0 4px, #FFFFFF 4px 8px)`, texto `--ink`.
- Dias futuros: `opacity .62` **só em dias úteis simples** (cartão branco, 5,19:1 com a opacidade). Dias com tipo (férias, licença, feriado, fim de semana) nunca levam opacidade: caíam abaixo de 3:1.
- Hoje: contorno de 2 px em `--accent` (por dentro, `box-shadow: inset`) e número em `--accent`.
- Foco do teclado num dia: anel de 2 px em `--accent` por fora (`outline-offset: 2px`) com halo de 6 px a 25%. Nunca por dentro, para não se confundir com hoje.

## 3. Tokens (modo escuro, automático por `prefers-color-scheme`)

| Token | Valor |
|---|---|
| `--bg1` → `--bg2` | `#0E1320` → `#151B2B` |
| `--glass` | `rgba(28,34,50,.6)` |
| `--glass-edge` | `rgba(255,255,255,.08)` |
| `--card` | `#1A2030` |
| `--card-2` | `#232B3F` |
| `--ink` / `--ink-2` | `#E8ECF4` / `#A3ACBD` |
| `--line` | `#2E3750` |
| `--accent` | `#6FA0FF` (texto sobre o destaque, em botões: `#0E1320`) |

Tipos de dia no escuro: mesmas matizes, fundo a cerca de 20% de luminosidade, texto claro.

| Tipo | Fundo | Texto |
|---|---|---|
| Férias | `#183A25` | `#A9E3B9` |
| Licença | `#47231F` | `#F4BDB4` |
| Feriado | `#40310C` | `#F2CE80` |
| Fim de semana | `#1F2738` | `#9CA7BC` |
| Falta | `#262B36` | `#C4CBD8` (risca `rgba(196,203,216,.10)`) |
| Trabalho na licença | `--card` `#1A2030` com risca `#47231F` | `--ink` `#E8ECF4` |

`theme-color`: `#F7F9FC` no claro, `#0E1320` no escuro (uma meta por modo).

## 4. Contraste (WCAG, mínimo 4,5:1)

Calculado com a fórmula de luminância relativa WCAG 2. Vidro composto sobre o fundo atrás (pior caso: `--bg2`).

Modo claro

| Combinação | Razão |
|---|---|
| `--ink` em `--bg1` / `--bg2` / `--card` / `--card-2` | 17,00 / 15,94 / 17,93 / 16,41 |
| `--ink` em vidro (sobre bg1 / bg2) | 17,60 / 17,28 |
| `--ink-2` em `--bg1` / `--bg2` / `--card` / `--card-2` | 6,04 / 5,66 / 6,37 / 5,83 |
| `--ink-2` em vidro (sobre bg1 / bg2) | 6,25 / 6,14 |
| `--accent` em `--bg1` / `--bg2` / `--card` / `--card-2` | 5,51 / 5,16 / 5,81 / 5,31 |
| `--accent` em vidro (sobre bg1 / bg2); separador ativo | 5,70 / 5,60 |
| `#FFFFFF` em `--accent` (botão) | 5,81 |
| Férias `#1B6630` em `#DDF3E3` | 6,02 |
| Licença `#9A3A2E` em `#FBE5E2` | 5,77 |
| Feriado `#7E5300` em `#FBEECF` | 5,84 |
| Fim de semana `#5F6A7E` em `#E9EEF5` | 4,68 |
| Falta `#3F4654` em `#ECEEF2` | 8,16 |
| Trabalho na licença (`--ink` na risca `#FBE5E2` / em `#FFFFFF`) | 14,86 / 17,93 |
| Dia útil futuro (opacidade .62) em `--bg2` | 5,19 |

Modo escuro

| Combinação | Razão |
|---|---|
| `--ink` em `--bg1` / `--bg2` / `--card` / `--card-2` | 15,66 / 14,50 / 13,71 / 11,91 |
| `--ink` em vidro (sobre bg1 / bg2) | 14,36 / 13,87 |
| `--ink-2` em `--bg1` / `--bg2` / `--card` / `--card-2` | 8,12 / 7,51 / 7,11 / 6,17 |
| `--ink-2` em vidro (sobre bg1 / bg2) | 7,44 / 7,19 |
| `--accent` em `--bg1` / `--bg2` / `--card` / `--card-2` | 7,19 / 6,66 / 6,30 / 5,47 |
| `--accent` em vidro (sobre bg1 / bg2) | 6,60 / 6,37 |
| `#0E1320` em `--accent` (botão) | 7,19 |
| Férias | 8,60 |
| Licença | 8,37 |
| Feriado | 8,37 |
| Fim de semana | 6,17 |
| Falta | 8,70 |
| Trabalho na licença (`--ink` na risca `#47231F` / em `--card`) | 11,61 / 13,71 |

`--line` e os contornos de vidro são decorativos e nunca levam texto.

## 5. Forma

- Raios: dias 12 px (10 px na grelha compacta do telemóvel), cartões 14 px, painéis 20 px, barra de separadores 24 px, botões redondos e etiquetas 999 px.
- Espaço: grelha de 4 px; intervalo entre dias 6 px (4 px no telemóvel); margem lateral 16 px.
- Alvos de toque de pelo menos 40 px (separadores e navegação) e dias com pelo menos 44 px de lado.

## 6. Tipografia

- Família: `system-ui, -apple-system, "SF Pro Text", "Segoe UI", sans-serif` (SF Pro no iPhone). Sem fontes externas.
- Números tabulares em toda a aplicação: `font-variant-numeric: tabular-nums`.
- Título de página: 28 px / 34 px de altura de linha (34 px no computador a partir de 900 px), peso 700, `letter-spacing: -0.02em`; o ano em `--ink-2` peso 500.
- Números grandes de resumo 26 px (dinheiro 22 px), peso 700. Corpo 16 px, notas 15 px, legendas e dias da semana 13 px. Campos de texto a 16 px (evita o zoom do iOS).

## 7. Vidro

- Só em barras, painéis e folhas: barra de separadores, botões de navegação, painel de resumo, barra lateral, folhas.
- `backdrop-filter: blur(18–24px) saturate(160–180%)` com o prefixo `-webkit-`. Dias e notas são cartões brancos opacos, sem desfoque.
- `prefers-reduced-transparency: reduce` → vidro opaco (`--card`), sem desfoque.

## 8. Movimento

- Folhas a abrir e fechar: 220–280 ms, `ease-out`, deslocação curta.
- Toque num dia: `transform: scale(.96)` em 100 ms.
- Mudar de mês (setas ou ← →): a grelha nova entra 12 px do lado da seta, com opacidade, em 180 ms `ease-out`. Só no primeiro desenho do mês.
- Um dia que muda de tipo (gravar ou sincronizar): escala de .9 e opacidade .55 até ao normal, em 200 ms; um redesenho a meio continua a animação.
- "Descartar as alterações?" desce 6 px e aparece em 160 ms; as mensagens de estado ("Guardado", "Exportado"…) aparecem em 200 ms (só opacidade).
- Importação do Excel feita: um visto verde que se desenha (420 ms). É o único momento de "festa" da app.
- Nunca animam: trocar de separador, o ecrã Ano, os números do resumo e a lista de notas ao filtrar (usam-se muitas vezes ou são para ler).
- `prefers-reduced-motion: reduce` → sem deslocações nem escalas; só mudanças de opacidade instantâneas.
- Sem animações de entrada na carga, nada que atrase a leitura.
- Exceção: a página `privacidade.html` (fora da app) tem as animações da página de privacidade do Mealheiro (secções a entrar ao deslizar, barra de leitura, vistos a desenhar-se, pontos no caminho dos dados), com tudo parado em `prefers-reduced-motion: reduce`. Pedido de 30/11/2026.

## 9. Componentes

- **Dia do mês**: cartão com número (16 px, peso 600) e, no computador, rótulo do tipo (11–12 px, peso 600). No telemóvel o rótulo vai na folha do dia e, por baixo do número, a letra do tipo (F, L, TL, Fer, Fa; 11 px, peso 600, na cor do texto do tipo, a 4 px do fundo do cartão). Trabalho e fim de semana não levam letra (a coluna diz Sáb/Dom). Assim o tipo nunca depende só da cor (WCAG 1.4.1). Calendário azul de 7 px no canto = tem nota.
- Ecrãs com menos de 360 px: intervalo de 3 px e os dias deixam de ser quadrados (44 px de altura, a largura que couber), para a grelha não passar da margem.
- **Resumo do mês**: painel de vidro com três números (trabalhados, dias úteis, pagos no recibo), subsídio em euros e caixa de diferença em `--card-2`.
- **Navegação**: telemóvel, barra de 4 separadores em vidro (Mês, Ano, Notas, Definições; ativo em `--accent` sobre branco 85%) fixa em baixo, com safe area; computador (≥ 900 px), barra lateral de 232 px à esquerda e painel de detalhe de 340 px à direita.
- **Meio dia** (férias ou falta): a metade de cima, cortada na diagonal (135°), na cor do tipo e a outra metade em `--card` com contorno `--line`; a letra leva «½» (½F, ½Fa) e o nome é "Meio dia de férias/falta". Na legenda, "½ Meio dia".
- **Legenda**: no telemóvel, etiqueta de 22 × 18 px (raio 5 px) na cor do tipo com a mesma letra dos dias, seguida do nome ("F Férias"); no computador, quadradinho de 12 px com o nome. Contorno `--line` (também no escuro).
- **Notas do mês**: no máximo 8 cartões (os mais recentes, por ordem do calendário) e, se houver mais, o botão "Ver as N notas de …" que abre Notas com esse mês. O texto do cartão mostra até 3 linhas (com as quebras de linha); o texto completo está no editor.
- **Folhas com formulário**: com alterações por guardar, Esc, tocar fora, arrastar ou o botão Fechar mostram "Descartar as alterações?" por baixo do título, com [Descartar] e [Continuar a editar] (o foco vai para Continuar).
- **Avisos** (ano sem definições, férias transitadas): fundo `--card-2`, sem risca lateral.

## 10. iPhone e PWA

`viewport-fit=cover`, `env(safe-area-inset-*)`, `100dvh`, `-webkit-tap-highlight-color: transparent`, `touch-action: manipulation` nos botões, `hover` só em `(hover:hover) and (pointer:fine)`, manifest e ícone "Calendário": fundo `--accent` (#1F5FD1) com a grelha do mês em branco translúcido, o dia de hoje em branco e o ponto de nota (dentro da zona segura dos ícones "maskable").
