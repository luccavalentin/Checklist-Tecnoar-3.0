# Módulos e telas

Mapa para achar a tela certa rápido. A **fonte única** do menu é
`src/layout/navegacao.ts` — em dúvida, leia esse arquivo, não este documento.

## Checklist (`src/paginas/`)

| Grupo | Telas | Recurso (permissão) |
| --- | --- | --- |
| Início | Visão Geral (`/visao-geral`) | — |
| Início | Atendimento (`/atendimento`: Conversas, Funil, Números, Assistente de IA, Resultados) | `atendimento` |
| Início | Tarefas da equipe (`/tarefas`: Quadro, Minhas, Fixas, Painel da gestão, Setores e equipe) | `tarefas` |
| SOS Tecnoar | Central ao vivo, Chamados, Chat Tecnoar, Mecânicos em campo, Clientes do app, Contratos e SLA, Agendamentos, Peças e serviços, Cobertura e despacho, Relatórios SOS, Configurações SOS | `sos` |
| Cadastros | Clientes, Fornecedores, Vendedores, Usuários (Funções e Cargos), Veículos, Produtos, Serviços, Status da OS, Tags | um por tela |
| Operação | 01 Recepção, 02 Ordem de Serviço, 03 Checklist Entrada, 04 Checklist Saída, 05 Saída do Pátio, Garantias e Retornos, Peças em Teste, Painel do Pátio (+ Modo TV), Minha Operação | `recepcao`, `ordens_servico`, `checklists`, `garantias`, `pecas_em_teste`, `patio`, `minha_operacao` |
| Relacionamento | CRM, Follow-up | `crm`, `follow_up` |
| Comercial | Estoque | `estoque_vendas` |
| Gestão | Financeiro, Indicadores, Performance, Checklist 5S (Abertura e Fechamento) | `financeiro`, `indicadores`, `performance`, `checklist_5s` |
| Inteligência | Tecnoar IA, Base Técnica, E-books | `tecnoar_ia`, `base_tecnica`, `ebooks` |
| Sistema | Integrações, Perfis e Permissões, Dados da Empresa, Configurações | `integracoes`, `perfis_permissoes`, `dados_empresa` |

Os números (01 a 05) marcam a ordem do caminho do veículo e **não são
decorativos**: a operação depende dessa sequência (ver
[BUSINESS_RULES.md](BUSINESS_RULES.md)).

### Três coisas que o menu não mostra `[ok]`

1. **Rota oculta.** `ROTAS_OCULTAS`, em `src/App.tsx`, tem
   `/cadastros/especialidades` ("Especialidades do mecânico", recurso
   `especialidades`): existe, é protegida por permissão e **não aparece em
   `navegacao.ts`**. Ao auditar telas, olhar os dois mapas.
2. **A central do SOS é uma tela só.** Das 11 rotas de `/sos/...`, **10
   apontam para o mesmo componente `CentralSOS`**, que escolhe a aba pelo
   `pathname`. A única com componente próprio é `/sos/chat`
   (`ChatEquipeCentral`). Para "criar a tela" de uma área do SOS, mexe-se em
   `CentralSOS`, não se cria arquivo novo.
3. **Atendimento e Tarefas também são uma tela só cada.** As cinco rotas de
   `/atendimento/...` abrem `atendimento/Atendimento.tsx` e as cinco de
   `/tarefas/...` abrem o quadro; a aba sai do `pathname`. A conversa aberta
   fica no endereço (`/atendimento?conversa=<id>`).

## App SOS (`app/src/`)

| Pasta | O quê |
| --- | --- |
| `cliente/` | abrir chamado, confirmar local, acompanhar, conversar, orçamento, histórico |
| `mecanico/` | alerta de chamado, aceitar, deslocamento, OS em campo, estoque, ponto |
| `comum/` | kit de interface compartilhado (`comum/ui.tsx`) |
| `auth/`, `sessao.tsx` | entrada e sessão |
| `ModoApp.tsx` | decide cliente ou mecânico |

Atenção: existem **dois kits de interface** no app (`comum/ui.tsx` e
`mecanico/ui.tsx`) com utilitários duplicados que já divergem — dívida
registrada em [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

## Arquivos grandes (cuidado ao editar)

`Fornecedores` ~1.355 linhas · `ConfiguracoesSOS` ~1.330 · `Clientes` ~1.087 ·
`EditorOS` ~1.039 · `DetalheChamado` · `Usuarios` · `Checklists`; no app,
`FluxoSOS`, `ChamadoCliente`, `EmServico`. Quebrar está na roadmap, mas **não
quebre por conta própria** no meio de outra tarefa.

## Criar um módulo novo

1. Rota, rótulo, ícone, `etapa` e `recurso` em `src/layout/navegacao.ts`.
2. Tela em `src/paginas/...`, montada sobre `src/componentes/ui`.
3. Registrar em `TELAS`, em `src/App.tsx`.
4. Fonte de busca em `src/busca/`, se houver busca.
5. Recurso novo de permissão exige migração (tabela `recursos`) — ver
   `supabase/migrations/20261003_financeiro_recurso_de_permissao.sql` como modelo.
