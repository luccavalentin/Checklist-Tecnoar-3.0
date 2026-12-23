# Histórico de mudanças

Nível 3: consulta rara. Para o diário de interface com mais detalhe, ver
`DESIGN.md`; para a infraestrutura, `docs/MIGRACAO-SUPABASE-VPS.md` seção 0.

## Sessão de 23/12/2026 — Checklist com a linguagem da oficina

- Tokens, títulos, botões, campos, faixa de números, vazios, tabela, toast,
  modais e menu passaram para a linguagem aprovada (ver `DESIGN_SYSTEM.md`).
- Novos `Placa`, `TrilhoOS` e `MenuAcoes`; cadastros com ações no ⋯.
- SOS aguardando no cabeçalho; Minha Operação com o vazio fora das colunas.
- Acabamento: ⋯ também em Garantias, Peças em Teste, Follow-up, Base Técnica e
  Checklist 5S; pódio da Performance refeito; vazio sem caixa dentro de painel;
  plurais corretos; legenda do login fora do logo; SOS sem pílulas.
- Tela que se explica: modo claro como padrão com botão no cabeçalho, título
  igual ao menu, caminho do veículo, um clique abre a linha, legendas fora,
  vazio com botão, busca do menu por apelido. Teste cego com 53 telas: nota
  máxima em 14 antes, 37 depois.
- Menu: item aberto vira aba laranja encostada na página e desliza entre telas; grupos
  fechados avisam o que espera dentro; gaveta do celular entra e sai pela
  borda; clique com resposta em botões, abas, linhas e menus.
- Responsividade medida de 320 a 2560 px: corrigidas Tarefas em notebook,
  Contratos em tablet, Performance, busca e caminho do veículo em 320 px.
- App SOS: só na vertical, ícone do iPhone sem transparência; situação das
  lojas em `docs/PUBLICACAO-LOJAS.md`.
- App SOS pronto para as lojas no código: aviso nativo, `/excluir-conta`,
  denúncia e permissão da Tecno IA. Migração `20261228_app_nas_lojas` e funções
  `push` e `sos-ia` publicadas em 23/12/2026; falta ligar Firebase e Apple.
- Corrigido: contadores de Peças em Teste ignoravam peça recebida e reprovada.

## Sessão de 23/12/2026 — tela de acesso nova

- **Login, recuperar senha e solicitar acesso** com palco próprio
  (`src/paginas/auth/MolduraAuth.tsx`, `acesso.css`, `CircuitoPneumatico.tsx`,
  `usePalcoVivo.ts`), aprovado pelo cliente.
- O palco acompanha o tema **inteiro**: claro com logo positivo, escuro no
  marinho #0D1C33 da folha da marca com o logo negativo.
- Ao fundo, a planta do freio a ar de um caminhão visto de cima (compressor,
  secador, reservatórios, câmaras, engate do reboque), com pulsos de ar.
- Abertura de ~2,4 s, profundidade com o mouse, piso técnico em perspectiva,
  grão fino e formulário que responde (foco, envio e erro com movimento).
- Corrigido o brilho laranja que ficava em opacidade 1 durante os 6 s de atraso
  e tingia o rodapé de marrom.
- Medido em 17 tamanhos (320 a 2560 px), três telas, claro e escuro: sem
  rolagem lateral; notebooks de 1280×720 para cima sem rolagem nenhuma.

## Sessão de 23/12/2026 — reforma tributária (IBS e CBS)

- Migração `20261224_reforma_tributaria_2027` **aplicada na VPS** (backup antes
  em `/opt/backups/supabase/antes-reforma-20261223/`). Alíquotas por vigência,
  identidade fiscal da Tecnoar, regime do cliente, CST e cClassTrib em produto e
  serviço, código da NFS-e no serviço, IBS e CBS por fora na OS e vista de
  débitos por competência.
- Blindagem: colunas fiscais só o banco escreve, apuração fechada para contas
  logadas, débitos e alíquotas exigem `fiscal:visualizar`, formatos conferidos
  por restrição, data fiscal no horário de Brasília.
- Telas: Identidade Fiscal (`/sistema/identidade-fiscal`), Débitos de IBS e CBS
  (`/gestao/debitos-fiscais`), destaque na aba Pagamento da OS e campos fiscais
  nos cadastros de cliente, produto e serviço.
- `src/tipos/supabase.ts` **não** foi regerado: ele é também o esqueleto dos
  testes de banco. Os campos fiscais têm tipos à mão em `src/tipos/fiscal.ts`.
- Testes: `teste-fiscal.mjs` (32 etapas, entra no `npm test`) e percurso
  `scripts/banco-local/percorrer_fiscal.py` (9 etapas).
- Segunda parte (`20261225_fiscal_recalculo_e_pendencias`): cadastrar ou alterar
  alíquota recalcula as OS do período ainda não pagas; painel "O que falta
  preencher" na Identidade Fiscal (`fiscal_pendencias()`); editor de alíquotas
  com fonte obrigatória; IBS e CBS no documento e no PDF da OS, por fora do
  Total geral, só quando apurados.
- Acabamento: "Ver quais" no painel abre Clientes, Peças ou Serviços já
  filtrados por `?fiscal=pendente` (chip "Sem dado fiscal"); manual do usuário
  ganhou a seção da reforma; editor de alíquota passou a preencher os valores
  antes da pintura (com `useEffect`, digitação rápida podia ser apagada).
- Terceira parte (`20261227_fiscal_regime_e_classificacao`): o cálculo respeita o
  regime da Tecnoar e a classificação de cada item; quadro "Classificações
  tributárias" na Identidade Fiscal; opção do Simples por fora do DAS; a OS diz
  por que não apurou. Corrigido: OS aberta em dezembro e encerrada em janeiro não
  recalculava, e o destaque dos itens não somava o da OS quando havia desconto.
  Testes: `teste-fiscal.mjs` com 50 etapas e `percorrer_fiscal.py` com 17.

## Sessão de 21/12/2026

- **Visual do Checklist** refeito sobre protótipo aprovado pelo cliente: tokens em
  `theme.css`, componentes de `ui/`, menu azul-marinho, barra de atalhos no
  celular (`BarraAtalhos.tsx`), Visão Geral, Central SOS e limpeza de ~94 telas.
- **Tarefas da equipe** (`src/paginas/tarefas/`, `20261221`): o Kanban de demandas.
- **Atendimento** (`src/paginas/atendimento/`, `20261222`, funções
  `atendimento-*`): WhatsApp com vários números, por setor e particular, IA,
  funil, plantão e resultados.
- **Mapa do SOS claro** (`src/sos/baseMapa.ts`, `RotaMapa.tsx`) na central e no
  app do cliente; o app do mecânico segue com mapa escuro.
- **Ambiente local de teste** (`scripts/banco-local/`) e testes novos em
  `scripts/testes-checklist/`.

## Trabalho anterior, no mesmo commit (árvore de 31/10/2026)

Cerca de **80 caminhos sujos** (a contagem exata está no checkpoint automático
de [SESSION_HANDOFF.md](SESSION_HANDOFF.md)). Conteúdo resumido:

- **Migrações novas** (8): `20261002_sos_cobertura_80km`,
  `20261003_financeiro_recurso_de_permissao`,
  `20261004_garantir_cliente_veiculo_sem_ambiguidade`,
  `20261005_saida_patio_sem_ambiguidade`, `20261006_sos_reserva_atomica`,
  `20261007_sos_orcamento_versionado`, `20261008_notificacoes_sem_emoji`,
  `20261009_conversa_completa`. Mais
  `supabase/aplicar-no-banco/cobertura-80km-e-correcoes.sql` e
  `supabase/historico-producao/JA-APLICADAS.json`.
- **Interface**: `src/componentes/ui/PopupSistema.tsx` + `popup-sistema.css`
  (novos), ajustes em `Sobreposicoes.tsx`, `AlertaSOS.tsx`, `BuscaGlobal.tsx`,
  `ConviteInstalacao.tsx`, `NotificacoesDoAparelho.tsx`, `CabecalhoOS.tsx`,
  `ConfiguracoesSOS.tsx`, `main.tsx` dos dois apps.
- **Ferramentas e scripts** (novos): `ferramentas/omie-estoque/`,
  `scripts/banco/`, `scripts/testes-checklist/`, auxiliares em
  `scripts/testes-sos/`.
- **Documentação e design** (novos): `docs/produtos-sos/`, `design/telas/`,
  `design/conceitos-3d/`, `design/sos-emblema.png`, duas artes em
  `app/public/sos/mobile-3d/`.
- `.gitignore` (resta só o bloco da ferramenta Omie; o da memória foi
  commitado), `package.json`, `DESIGN.md`,
  `supabase/migrations/20260902_financeiro.sql`.
- `tmp/` com ~30 scripts de verificação visual (descartáveis).

**18 arquivos modificados, 825 inserções, 122 remoções** segundo `git diff --stat`.

## Commits (mais recente primeiro)

| Commit | O quê |
| --- | --- |
| `ab41f16` | **memória persistente do projeto**: `CLAUDE.md`, 17 documentos em `docs/memoria/`, 4 hooks, 5 comandos e o auditor — 32 arquivos, 2.175 linhas |
| `97259c6` | esqueleto do banco de teste ganha realtime e mime types do bucket |
| `144560d` | e-mails de conta com a identidade Tecnoar |
| `4b741ed` | plano e diário da migração do Supabase para a VPS |
| `9a2fc05` | cabeçalho da Visão Geral, alvo de toque e fundo do acesso |
| `add40ed` | tela de cobertura e despacho na central |
| `3a0f54a` | chat humano e refino da interface dos aplicativos |
| `14e65c3` | painel compactado, ação de novo chamado centralizada |
| `96abc01` | identidade corrigida e elementos 3D completos nos aplicativos |
| `4f6c8cf` | peças 3D na folha de status do mecânico |
| `ec3cf05` | aviso de notificações removido do início do mecânico |
| `26997d3` | `fetchpriority` repassado ao DOM das imagens |
| `c50268c` | ícones regenerados e elementos 3D do cliente completos |
| `cb60c96` | peças 3D destacadas nos temas claro e escuro |
| `9137671` | experiência 3D unificada entre cliente e mecânico |
| `0383852` | migrações do despacho em ondas num arquivo só |

O commit que ajustou estes documentos para registrar `ab41f16` **não aparece na
tabela de propósito**: escrever o próprio hash exigiria mais um commit, e assim
sem fim. `git log --oneline -3` mostra.

Para o histórico completo: `git log --oneline`.

## Marcos anteriores

| Data | Marco |
| --- | --- |
| 25–26/10/2026 | Pilha Supabase de pé na VPS, banco copiado e conferido, prova de ponta a ponta pelos dois aplicativos |
| 24/10/2026 | Refinamento premium do 3D; identidade na versão do mecânico |
| 22/10/2026 | Cliente autoriza a identidade 3D e entrega os arquivos oficiais de marca |
| 01–02/10/2026 | Motor de ondas e cobertura de 80 km com bases/filiais |
| 30/09/2026 | Ofertas e política de despacho |
| 13/09/2026 | Auditoria do sistema (`docs/AUDITORIA-2026-09-13.md`) |
| 12/09/2026 | SOS Tecnoar entra no banco (`20260912_sos_tecnoar.sql`) |
| 02/09/2026 | Primeira migração do histórico versionado (`20260902_financeiro.sql`) |
