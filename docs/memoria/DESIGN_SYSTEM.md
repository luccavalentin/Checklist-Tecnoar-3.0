# Sistema visual

**`DESIGN.md` é a fonte da verdade** e traz o diário das decisões de interface,
com data. Aqui ficam os pontos que não se descobre lendo código.

## Marca

- Três versões oficiais em `public/brand/`: `tecnoar-negativo.svg` (fundo
  escuro), `tecnoar-positivo.svg` (fundo claro), `tecnoar-mono.svg`.
- `<Logo>` (`src/componentes/marca/`) escolhe sozinho pelo tema.
- Preservar proporção, desenho e cores. **Não** criar símbolo reduzido
  alternativo, recolorir, nem substituir por texto, iniciais ou arte gerada.
- Referência de marca entregue pelo cliente em 22/10/2026: `LOGOS TECNOAR.pdf`
  e `.cdr`.

## Cor — **são duas paletas, uma por produto** `[ok]`

Isto já foi confundido com erro de documentação. Não é:

| Produto | Onde está | Navy | Laranja | Ciano |
| --- | --- | --- | --- | --- |
| **Checklist** | `src/styles/theme.css` (`--c-surface`, `--c-accent`, `--c-cyan`) | `#081830` | `#fc6400` | `#00a8e8` |
| **App SOS** | CSS e TSX de `app/src/**` | `#0D1C33` | `#FF6600` | `#00AFEF` |

O `README.md` descreve a do Checklist; o `DESIGN.md`, a do SOS. **Ao mexer em
cor, confira em qual dos dois produtos você está.**

### Paleta completa do app SOS (`DESIGN.md`)

| Papel | Valor |
| --- | --- |
| Navy principal, cabeçalho, tema escuro | `#0D1C33` |
| Azul institucional | `#002061` |
| Ciano da marca, indicadores, foco | `#00AFEF` |
| Laranja da marca e ação SOS | `#FF6600` |
| Fundo claro do início | `#F5F7FB` |
| Superfície escura do cliente | `#162A45` |
| Texto secundário escuro | `#C4D3E5` |

Variantes escuras para texto pequeno sobre branco: `#006895`, `#AD4300`.
**Ciano e laranja puros não servem para texto pequeno em fundo branco.**
Estado operacional mantém cor semântica e **nunca** é comunicado só pela cor.

Tokens do Checklist em `src/styles/theme.css` (Tailwind v4, sem
`tailwind.config.js`).

### Checklist: visual de 21/12/2026

- Menu lateral marinho nos dois temas (`--c-menu*`); laranja só na ação
  principal da tela e em contador; ciano para seleção e link.
- Indicadores em faixa única (`GradeMetricas` + `Metrica`), não em cartões soltos.
  Situação é ponto colorido + texto (`Selo`), nunca pílula preenchida.
- Raios de 4 a 8 px e nenhuma sombra em repouso; sombra só no que flutua.
- WhatsApp sempre com o símbolo oficial (`marca/IconeWhatsApp.tsx`; `oficial` = verde).
- Celular: `BarraAtalhos` fixa embaixo; alvo de toque de 40 px para cima.

### Checklist: linguagem da oficina (23/12/2026)

Aprovada pelo Lucca a partir do protótipo "Checklist Tecnoar, nova linguagem
visual". Regra-mãe: nada com cara de sistema gerado (skills `frontend-design`,
`unslop`, `emil-design-eng`).

- Chão de concreto (`--c-canvas` #eceff3) e fichas brancas separadas por risco.
- Títulos de página em Archivo estreita (`estreita`, 84%); a regra fora das
  camadas em `theme.css` vale para todo `main h1.font-display`.
- `Placa` (`ui/Placa.tsx`) desenha a placa Mercosul; é a mesma do SOS.
- `TrilhoOS` (`ui/TrilhoOS.tsx`): um segmento por status cadastrado, na ordem
  do cadastro; cor vem do tom do status. Lista de OS e cabeçalho da OS.
- `GradeMetricas` é `linha` por padrão (número e rótulo lado a lado); `faixa`
  só onde o número decide o dia: Visão geral, Financeiro, Relatórios do SOS.
- Ações de linha no `MenuAcoes` (⋯); perigosas no fim, em vermelho; com uma
  ação só, fica botão direto.
- Vazio, erro e carregando são uma linha dentro da lista, alinhada à
  esquerda; a `Tabela` mantém o cabeçalho à vista.
- Aviso `info` é legenda sem caixa; toast é ficha marinho sem faixa lateral.
- SOS aguardando fica no cabeçalho (`IndicadorSOS`), não flutua sobre a tela.
- Menu: ordem pelo uso do dia (`ORDEM_GRUPOS` em `BarraLateral.tsx`), sem o
  "01" na frente dos passos; contagem em texto, não pastilha laranja.
- Nunca caixa dentro de caixa: estado vazio dentro de `Painel` (`data-painel`)
  perde borda e fundo sozinho.
- Laranja não marca seleção: escolhido é neutro ou ciano. "Ao vivo" e
  "N aguardando" são ponto + texto, sem pílula.
- Quantidade em texto passa por `plural()` (`lib/formatos.ts`), nunca "(s)".
- Pódio da Performance só aparece com ponto lançado; sem ponto, "—" e não 0,0.
- Botão encolhe 3% ao pressionar; menus abrem da origem em 140 ms.

### Checklist: a tela se explica sozinha (23/12/2026)

Pedido do Lucca: entender onde está e o que fazer **sem legenda** do tipo
"esta tela faz isso".

- **Claro é o padrão.** Sol/lua no cabeçalho alterna e grava em `usuarios.tema`
  (`useTrocarTema`); no celular fica no menu da conta. O tema gravado na conta
  vence o do aparelho.
- **Título = nome do menu**, com o mesmo ícone (`TituloPagina`, em
  `ui/Painel.tsx`). Renomeou o menu, renomeia o título.
- Só **um** item aceso no menu, e ele rola até ficar à vista.
- `FluxoOficina`: caminho do veículo (Recepção até Saída do Pátio), só nas
  cinco telas desse caminho.
- **Clicável parece clicável:** linha que abre tem seta e abre com um clique
  (`aoClicarLinha`; duplo clique não existe mais). Número que filtra fica na
  faixa e o ativo é sublinhado; número só de leitura é texto solto.
- **Um botão laranja por tela**, o da primeira ação. Vazio traz o botão que o
  resolve, quando existe.
- Texto só para o que o desenho não diz: consequência, prazo, motivo do erro.

### Checklist: menu e resposta ao clique (23/12/2026)

- **Item aberto é uma aba laranja** (`--c-menu-aba`) com texto marinho, nos
  dois temas, encostada na página; pedido do Lucca, para contrastar. É uma peça só, que anda até a tela escolhida (`useMarcador`, em
  `ui/`); a mesma peça marca as `Abas` e a barra do celular, em laranja.
- Grupo fechado mostra só a tela em uso e a contagem do que espera lá dentro.
  O grupo que abriu sozinho fecha ao sair dele e não é gravado como escolha.
- Subitens pendurados num fio que desce do ícone de cima; sem barra de rolagem,
  a ponta esmaece do lado em que há mais itens. Recolhido, o nome aparece na
  hora ao lado do ícone.
- Clique: botão e item de menu encolhem de 2 a 5%, linha e número escurecem,
  ícone da barra do celular afunda. Curvas `--ease-out` e `--ease-gaveta`.
- **Armadilha do Tailwind 4:** `scale-*`, `rotate-*` e `translate-*` são
  propriedades próprias. `transition-[…,transform]` não anima nenhuma delas;
  escrever `transition-[…,scale]`.
- Animação de saída precisa de `@keyframes` com nome próprio: repetir o nome da
  entrada com `reverse` faz a peça sumir de uma vez.

### Telas de acesso (23/12/2026)

- Palco por tema: claro em `--c-canvas` com logo positivo; escuro em
  `#0D1C33` (não o `--c-menu` escuro, #081120) com logo negativo. Variáveis
  `--palco-*` em `src/paginas/auth/acesso.css`.
- Ciano e laranja só como luz fraca: fortes, viram petróleo e marrom.
- Camadas: lavagens, piso em perspectiva, malha sob o ponteiro, planta do
  freio a ar (deitada em tela larga, em pé em retrato), grão. Todas
  `aria-hidden`, sem toque.
- O conteúdo (logo, cartão, formulário) nunca se move: só as camadas do fundo.
  Alvo de clique que anda sozinho atrapalha a mira e trava os percursos de teste.

## Tipografia

App SOS: **Geist** e **Geist Mono** locais em `app/public/fonts`, declaradas em
`tecnoar-fonts.css`; `app/index.html` antecipa o latin. Licença em `OFL.txt` e
proveniência em `SOURCES.md`. Mono só onde largura fixa ajuda; tempo, distância
e valores podem usar algarismos tabulares. **O Checklist preserva a tipografia
que já tem.** Ícones: Lucide React, com rótulo visível ou nome acessível.

## Arte 3D

- Produção em `app/public/sos/kit-3d`. **`app/src/comum/kit3d.ts` é a única
  porta**: nenhum caminho de imagem escrito solto numa tela.
- Toda peça usa a mesma montagem: alumínio usinado, verniz laranja `#ff6600`,
  fio de luz ciano `#00afef`, luz principal no alto à esquerda. **Peça nova
  repete material, luz e ângulo.** Não gerar texto dentro das imagens.
- **Tamanho manda no formato.** Peça detalhada abaixo de ~28 px vira borrão: a
  estrela é 3D na avaliação (46 px) e de traço nas listas. O grupo de abas e
  atalhos foi desenhado para ler a 24 px (silhueta grossa, poucas partes, muito
  contraste) — peça de grupo detalhado não serve de aba, e vice-versa.
- Peça fora de foco recua (`saturate` baixo, opacidade menor); a escolhida
  acende e cresce um fio.
- Toda peça pequena entra por `comum/Arte.tsx`, que **cai no ícone de traço** se
  o arquivo não carregar. Nenhuma tela fica com buraco.
- Arte decorativa: `alt` vazio, `aria-hidden`, `onError` que a esconde, e **não
  captura toque**.
- **O SOS continua um botão HTML.** "SOS TECNOAR" é texto por cima da peça e o
  CSS tem aro laranja de reserva atrás: se a imagem não carregar, o alvo segue
  redondo, legível e tocável. **Pedido de socorro não depende de um arquivo.**

## Composição

Superfícies sólidas, raios de 12 a 16 px, sombras suaves com deslocamento.
Folhas inferiores e navegação têm raio maior. Alvos principais amplos;
**não reduzir o SOS para acomodar decoração**. Em tela compacta, reduzir
primeiro a altura da frota e os espaços auxiliares. Usar as safe areas.

O acompanhamento conserva mapa Leaflet, rota, pinos e dados reais. **Nunca
substituir o mapa por imagem nem inventar ETA, distância, disponibilidade ou
avaliação para preencher a composição.**

CSS por área: `cliente/inicio/inicio-premium.css`, `botaoSOS.css`,
`cliente/chamado/avaliacao.css`, `acompanhamento-premium.css`,
`comum/experiencia.css`, `comum/botoes-3d.css`, `mecanico/mecanico3d.css`.
No Checklist: `src/componentes/ui/popup-sistema.css` e `Sobreposicoes.tsx`.

## Movimento

| O quê | Duração |
| --- | --- |
| Ações | 120 a 180 ms |
| Folhas e cabeçalhos | 180 a 280 ms |
| Entrada da frota inicial | 680 ms |
| Respiro do botão SOS | 3,4 s em laço, duas ondas (laranja e ciano) |
| Estrelas da avaliação | entram uma a uma, 60 ms entre elas |
| Abertura das telas de acesso | ~2,4 s, uma vez; depois só respiro, piso e pulsos lentos |

Curvas: `cubic-bezier(.23,1,.32,1)` e `cubic-bezier(.32,.72,0,1)`.

Pulso rápido no SOS é brinquedo; o que transmite prontidão é a batida calma de
um equipamento ligado. **Não** animar imagem decorativa em laço. **Não** animar
a posição do mecânico sem dado real. Respeitar `prefers-reduced-motion`:
remover entradas e deixar transições praticamente imediatas.

## PWA e ícones

Checklist e SOS têm configurações PWA **distintas**. O SOS inclui WebP e WOFF2
no precache: fonte e arte não devem exigir serviço externo depois de instaladas.
**Preservar a atualização por confirmação** para não trocar de versão no meio de
um chamado. Favicon do Checklist em `public/favicon-tecnoar-oficial.svg` mais
PNG de 32, 64 e 180 px.
